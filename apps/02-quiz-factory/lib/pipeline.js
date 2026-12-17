// Конвейер генерации с явными этапами. Каждый этап сохраняет промежуточный результат в job.ctx,
// поэтому при сбое повтор начинается с упавшего этапа, а не с нуля.
import { extractFacts } from './facts.js';
import { buildCandidates, assembleQuizzes, TEMPLATES } from './generator.js';

export const STAGES = [
  { key: 'materials', label: 'Загрузка материалов' },
  { key: 'facts', label: 'Извлечение фактов' },
  { key: 'questions', label: 'Построение вопросов' },
  { key: 'media', label: 'Загрузка медиа' },
  { key: 'verify', label: 'Проверка' },
];

const MIN_QUESTIONS = 3;

/** Все URL медиа, на которые опираются вопросы. */
export function mediaUrlsOf(q) {
  const out = [];
  if (q.media?.url) out.push(q.media.url);
  for (const o of q.options || []) if (o.media?.url) out.push(o.media.url);
  return out;
}

/** Структурная проверка вопроса. Возвращает список проблем (пустой — всё в порядке). */
export function validateQuestion(q, materialsText = '') {
  const problems = [];
  if (!q.prompt || !String(q.prompt).trim()) problems.push('пустая формулировка');
  if (!q.sources?.length) problems.push('нет ссылки на источник');
  for (const s of q.sources || []) {
    if (!s.url) problems.push('у источника нет URL');
    if (s.kind === 'text' && materialsText && !materialsText.replace(/\s+/g, ' ').includes(String(s.snippet).replace(/\s+/g, ' ').slice(0, 80))) problems.push('цитата не найдена в тексте статьи');
    if (s.kind === 'image' && (!s.license || !s.descriptionUrl)) problems.push('у изображения нет лицензии или страницы файла');
  }
  const ids = (q.options || []).map(o => o.id);
  const texts = (q.options || []).map(o => String(o.text || '').trim().toLowerCase());
  switch (q.type) {
    case 'choice':
    case 'truefalse':
      if (ids.length < 2) problems.push('меньше двух вариантов');
      if (!ids.includes(q.answer)) problems.push('правильный ответ не среди вариантов');
      if (!(q.options || []).some(o => o.media) && new Set(texts).size !== texts.length) problems.push('повторяющиеся варианты');
      if (texts.some(t => !t)) problems.push('пустой вариант');
      break;
    case 'order':
      if (ids.length < 3) problems.push('меньше трёх элементов');
      if (!Array.isArray(q.answer) || q.answer.length !== ids.length || q.answer.some(a => !ids.includes(a))) problems.push('порядок не совпадает с элементами');
      break;
    case 'match': {
      const tids = (q.targets || []).map(t => t.id);
      const vals = Object.values(q.answer || {});
      if (ids.length < 2) problems.push('меньше двух пар');
      if (ids.some(id => !tids.includes(q.answer?.[id])) || new Set(vals).size !== vals.length) problems.push('пары заданы неверно');
      break;
    }
    case 'typein':
      if (!q.answer?.accepted?.length || q.answer.accepted.some(a => !String(a).trim())) problems.push('нет допустимого ответа');
      break;
    default: problems.push('неизвестная механика');
  }
  return [...new Set(problems)];
}

/**
 * @param {{loadMaterials:Function, checkMedia:Function, getAdaptation:Function, saveResult:Function, onUpdate:Function}} deps
 */
export function createPipeline(deps) {
  const stageImpl = {
    async materials(job) {
      const m = await deps.loadMaterials(job.topic);
      job.ctx.materials = m;
      return `«${m.title}», ревизия ${m.revid}: ${m.extract.length.toLocaleString('ru-RU')} симв. текста, ${m.images.length} изобр., ${m.related.length} связанных статей${m.sample ? ' (кэшированный пример)' : ''}`;
    },
    async facts(job) {
      const r = extractFacts(job.ctx.materials);
      if (r.facts.length < 4) throw new Error(`Найдено слишком мало фактов (${r.facts.length}) — статья не подходит для викторины`);
      job.ctx.facts = r.facts;
      const by = k => r.facts.filter(f => f.kind === k).length;
      return `${r.facts.length} фактов из ${r.sentences} предложений: годы — ${by('year')}, числа — ${by('number')}, упоминания связанных статей — ${by('entity')}`;
    },
    async questions(job) {
      const { params, templateWeights } = deps.getAdaptation();
      const candidates = buildCandidates(job.ctx.materials, job.ctx.facts);
      const assembly = assembleQuizzes(candidates, { weights: templateWeights, excludeBelow: params.excludeBelow });
      job.ctx.candidates = Object.fromEntries(Object.entries(candidates).map(([k, v]) => [k, v.length]));
      job.ctx.assembly = assembly;
      job.weights = { ...templateWeights };
      job.allocation = assembly.allocation;
      job.excluded = assembly.excluded;
      const total = assembly.quizzes.reduce((a, q) => a + q.questions.length, 0);
      if (total === 0) throw new Error('Не удалось построить ни одного вопроса');
      const ex = assembly.excluded.length ? `; исключены по весу: ${assembly.excluded.map(t => TEMPLATES[t].label).join(', ')}` : '';
      return `${total} вопросов в 5 опросниках (кандидатов: ${Object.values(job.ctx.candidates).reduce((a, b) => a + b, 0)})${ex}`;
    },
    async media(job) {
      const urls = [...new Set(job.ctx.assembly.quizzes.flatMap(q => q.questions.flatMap(mediaUrlsOf)))];
      if (!urls.length) { job.warnings.push('В вопросах нет изображений — у темы не нашлось свободных иллюстраций.'); return 'Изображений нет'; }
      const results = [];
      for (let i = 0; i < urls.length; i += 4) { // не больше 4 запросов одновременно — бережём лимиты Wikimedia
        results.push(...await Promise.all(urls.slice(i, i + 4).map(async u => [u, await deps.checkMedia(u).then(r => (r === 'throttled' ? 'throttled' : null), e => e.message || String(e))])));
      }
      const throttled = results.filter(([, e]) => e === 'throttled').length;
      const failed = results.filter(([, e]) => e && e !== 'throttled');
      if (failed.length && failed.length / urls.length > 0.5) {
        throw new Error(`Не загрузилось ${failed.length} из ${urls.length} изображений (например: ${failed[0][1]})`);
      }
      const bad = new Set(failed.map(([u]) => u));
      let dropped = 0;
      for (const quiz of job.ctx.assembly.quizzes) {
        const before = quiz.questions.length;
        quiz.questions = quiz.questions.filter(q => !mediaUrlsOf(q).some(u => bad.has(u)));
        dropped += before - quiz.questions.length;
      }
      if (dropped) job.warnings.push(`Убрано ${dropped} вопрос(ов) с недоступными изображениями.`);
      if (throttled) job.warnings.push(`${throttled} изобр. не удалось проверить из-за лимита запросов Wikimedia — они оставлены, при сбое показа в плеере будет кнопка «Повторить».`);
      return `Проверено изображений: ${urls.length}, доступно: ${urls.length - failed.length - throttled}${throttled ? `, не проверено (лимит): ${throttled}` : ''}`;
    },
    async verify(job) {
      const text = job.ctx.materials.extract;
      const report = [];
      let removed = 0;
      for (const quiz of job.ctx.assembly.quizzes) {
        quiz.questions = quiz.questions.filter(q => {
          const p = validateQuestion(q, text);
          if (p.length) { removed++; report.push(`«${quiz.title}»: вопрос «${String(q.context || q.prompt).slice(0, 60)}…» убран — ${p.join(', ')}`); }
          return !p.length;
        });
        if (quiz.questions.length < MIN_QUESTIONS) job.warnings.push(`Опросник «${quiz.title}» получился коротким: ${quiz.questions.length} вопр.`);
      }
      const nonEmpty = job.ctx.assembly.quizzes.filter(q => q.questions.length > 0);
      if (nonEmpty.length < 5) throw new Error(`Удалось собрать только ${nonEmpty.length} из 5 опросников — мало материала в статье`);
      const mechanics = new Set(nonEmpty.flatMap(q => q.questions.map(x => TEMPLATES[x.template].mechanic)));
      if (mechanics.size < 2) throw new Error('Получилась только одна механика вопросов — нужно минимум две');
      const withMedia = nonEmpty.flatMap(q => q.questions).filter(q => mediaUrlsOf(q).length).length;
      if (!withMedia) job.warnings.push('Нет вопросов с изображениями.');
      job.report = report;
      const saved = await deps.saveResult(job);
      job.result = saved;
      return `Проверка пройдена: ${mechanics.size} механик(и), вопросов с медиа — ${withMedia}${removed ? `, отбраковано ${removed}` : ''}`;
    },
  };

  async function run(job) {
    job.status = 'running';
    job.error = null;
    const startIdx = Math.max(0, STAGES.findIndex(s => s.key === (job.resumeFrom || 'materials')));
    for (let i = startIdx; i < STAGES.length; i++) {
      const st = job.stages[i];
      st.status = 'running'; st.startedAt = new Date().toISOString(); st.error = null;
      deps.onUpdate(job);
      try {
        if (job.simulateFail === st.key && !job.simulated) {
          job.simulated = true;
          await new Promise(r => setTimeout(r, 400));
          throw new Error(`Имитация сбоя на этапе «${st.label}» (включена для проверки). Нажмите «Повторить».`);
        }
        st.message = await stageImpl[st.key](job);
        st.status = 'done'; st.finishedAt = new Date().toISOString();
      } catch (e) {
        st.status = 'failed'; st.error = e.message || String(e); st.finishedAt = new Date().toISOString();
        job.status = 'failed'; job.failedStage = st.key; job.error = `Этап «${st.label}» не завершился: ${st.error}`;
        deps.onUpdate(job);
        return job;
      }
      deps.onUpdate(job);
    }
    job.status = 'done'; job.failedStage = null; job.finishedAt = new Date().toISOString();
    deps.onUpdate(job);
    return job;
  }

  function newJob({ id, topic, simulateFail = null }) {
    return {
      id, topic, simulateFail, simulated: false, status: 'queued', createdAt: new Date().toISOString(), resumeFrom: 'materials',
      stages: STAGES.map(s => ({ key: s.key, label: s.label, status: 'pending', message: '', error: null })), warnings: [], ctx: {}, attempts: 1,
    };
  }

  function retry(job) {
    if (job.status !== 'failed') return job;
    job.resumeFrom = job.failedStage;
    job.attempts++;
    for (const s of job.stages.slice(STAGES.findIndex(x => x.key === job.failedStage))) { s.status = 'pending'; s.error = null; s.message = ''; }
    return job;
  }

  return { run, newJob, retry };
}
