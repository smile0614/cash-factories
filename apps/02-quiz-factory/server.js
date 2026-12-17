// «Фабрика опросников» — API. Все маршруты под /api/02-quiz-factory/…
// Состояние: data/02-quiz-factory/{db.json, adaptation.json, materials/*.json, topics-*.json}
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createWiki, WIKIS, USER_AGENT, MATERIALS_SCHEMA } from './lib/wiki.js';
import { createPipeline, STAGES, validateQuestion } from './lib/pipeline.js';
import { TEMPLATES, MECHANICS, QUIZ_THEMES } from './lib/generator.js';
import { scoreAnswer, pointsFor } from './lib/scoring.js';
import {
  DEFAULT_PARAMS, PARAM_LABELS, defaultState, defaultWeights, difficultyOf, updateRatings, pickNext,
  adjustWeight, questionRating, suspicious, expected,
} from './lib/adapt.js';

const uid = (p = '') => p + crypto.randomBytes(5).toString('hex');
const now = () => new Date().toISOString();
const clip = (s, n = 70) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const labelOf = q => clip(String(q.context || `${q.prompt} ${q.options?.[0]?.text || ''}`).replace(/^«|»$/g, ''), 90);
const FACT_FIELDS = ['prompt', 'context', 'options', 'targets', 'answer'];
const QUESTION_STATUS = { generated: 'создан', edited: 'отредактирован — требует проверки', approved: 'проверен', rejected: 'отклонён' };
const QUIZ_STATUS = { draft: 'черновик', review: 'на проверке', ready: 'готов к публикации' };

export default function setup({ route, utils, dataDir, appDir, log }) {
  const { HttpError, fetchJson, jsonStore } = utils;
  const cacheDir = path.join(dataDir, 'cache');
  fs.mkdirSync(cacheDir, { recursive: true });
  const diskCache = {
    get(key) { try { return JSON.parse(fs.readFileSync(path.join(cacheDir, key + '.json'), 'utf8')); } catch { return null; } },
    set(key, v) { try { fs.writeFileSync(path.join(cacheDir, key + '.json'), JSON.stringify(v)); } catch { /* кэш необязателен */ } },
  };
  const wiki = createWiki({ fetchJson, HttpError, diskCache });
  const db = jsonStore(path.join(dataDir, 'db.json'), () => ({ topics: {}, quizzes: {}, jobs: {}, runs: {} }));
  const adapt = jsonStore(path.join(dataDir, 'adaptation.json'), defaultState);
  const matDir = path.join(dataDir, 'materials');
  fs.mkdirSync(matDir, { recursive: true });
  const sampleDir = path.join(appDir, 'data', 'sample');
  const sampleFile = path.join(sampleDir, 'materials.json');
  const jobs = new Map(); // id -> job (с промежуточным контекстом)

  // ---------- адаптация: хранилище ----------
  function A() {
    const s = adapt.get();
    s.params = { ...DEFAULT_PARAMS, ...(s.params || {}) };
    s.templateWeights = { ...defaultWeights(), ...(s.templateWeights || {}) };
    s.questionStats ||= {}; s.players ||= {}; s.events ||= [];
    return s;
  }
  function logEvent(s, type, text, data = {}) {
    s.events.unshift({ at: now(), type, text, ...data });
    s.events = s.events.slice(0, 200);
  }
  function feedbackWeight(template, action, why) {
    const s = A();
    const before = s.templateWeights[template] ?? 1;
    const after = adjustWeight(before, action, s.params);
    s.templateWeights[template] = after;
    if (after !== before) {
      const ex = after < s.params.excludeBelow && before >= s.params.excludeBelow ? ' Шаблон опустился ниже порога и не будет использоваться в следующих генерациях.' : '';
      logEvent(s, 'weight', `${why}: вес шаблона «${TEMPLATES[template]?.label || template}» ${before.toFixed(2)} → ${after.toFixed(2)}.${ex}`, { template, before, after });
    }
    adapt.set(s);
  }

  // ---------- материалы ----------
  function sampleMaterials() {
    if (!fs.existsSync(sampleFile)) throw new HttpError(404, 'Кэшированный пример не найден');
    return JSON.parse(fs.readFileSync(sampleFile, 'utf8'));
  }
  const matFile = (w, t) => path.join(matDir, `${w}-${crypto.createHash('sha1').update(t).digest('hex').slice(0, 16)}.json`);
  async function loadMaterials({ wiki: w, title, sample }, { refresh = false } = {}) {
    if (sample) return sampleMaterials();
    const f = matFile(w, title);
    if (!refresh && fs.existsSync(f)) {
      const cached = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (cached.schema === MATERIALS_SCHEMA && Date.now() - new Date(cached.fetchedAt).getTime() < 6 * 3600 * 1000) return cached;
    }
    const m = await wiki.materials(w, title);
    fs.writeFileSync(f, JSON.stringify(m));
    if (m.title !== title) fs.writeFileSync(matFile(w, m.title), JSON.stringify(m));
    return m;
  }

  async function checkMedia(url) {
    if (url.startsWith('sample-media/')) {
      if (!fs.existsSync(path.join(sampleDir, 'media', path.basename(url)))) throw new Error(`нет файла ${url}`);
      return true;
    }
    const res = await fetch(url, { method: 'HEAD', headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(9000) })
      .catch(e => { throw new Error(`${new URL(url).host}: ${e.name === 'TimeoutError' ? 'таймаут' : e.cause?.code || e.message}`); });
    if (res.status === 429) return 'throttled';
    if (!res.ok) throw new Error(`${new URL(url).host}: HTTP ${res.status}`);
    if (!/^image\//.test(res.headers.get('content-type') || '')) throw new Error('не изображение');
    return true;
  }

  // ---------- популярность ----------
  const topicsFile = w => path.join(dataDir, `topics-${w}.json`);
  function cachedPopularity(w, title) {
    try {
      const t = JSON.parse(fs.readFileSync(topicsFile(w), 'utf8'));
      const it = t.items.find(i => i.title === title || i.title === title.replace(/_/g, ' '));
      return it ? { views: it.views, rank: it.rank, date: it.date, why: it.why, kind: it.kind, ratio: it.ratio, avgBefore: it.avgBefore, source: t.source } : null;
    } catch { return null; }
  }
  const topicKey = t => `${t.sample ? 'sample' : t.wiki}:${t.title}`;

  // ---------- сохранение результата генерации ----------
  function saveResult(job) {
    const m = job.ctx.materials;
    const topic = { wiki: m.wiki, title: m.title, url: m.url, revid: m.revid, oldidUrl: m.oldidUrl, sample: Boolean(m.sample) };
    const key = topicKey(topic);
    const at = now();
    const quizIds = [];
    db.update(d => {
      for (const qz of job.ctx.assembly.quizzes) {
        const id = uid('qz_');
        d.quizzes[id] = {
          id, topicKey: key, topic, generationId: job.id, theme: qz.theme, title: qz.title, emoji: qz.emoji, description: qz.description,
          status: 'draft', createdAt: at, updatedAt: at, statusHistory: [{ at, to: 'draft', note: 'Создан генератором' }],
          weightsAtGeneration: job.weights, allocation: job.allocation.find(a => a.theme === qz.theme),
          questions: qz.questions.map(q => ({
            id: uid('q_'), template: q.template, type: q.type, prompt: q.prompt, context: q.context || '', options: q.options, targets: q.targets,
            answer: q.answer, explanation: q.explanation, media: q.media || null, sources: q.sources, factIds: q.factIds, quality: q.quality,
            status: 'generated', version: 1, createdAt: at, editedAt: null, history: [{ at, action: 'created', note: `Шаблон «${TEMPLATES[q.template].label}»` }],
          })),
        };
        quizIds.push(id);
      }
      const prev = d.topics[key] || { generations: [] };
      d.topics[key] = { ...prev, key, ...topic, popularity: job.popularity || prev.popularity || null, updatedAt: at,
        generations: [{ jobId: job.id, at, quizIds, revid: m.revid, warnings: job.warnings }, ...(prev.generations || [])].slice(0, 20) };
    });
    return { quizIds, topicKey: key };
  }

  function jobSummary(job) {
    const { ctx, ...rest } = job;
    return { ...rest, materialsTitle: ctx?.materials?.title, candidates: ctx?.candidates || null };
  }
  const pipeline = createPipeline({
    loadMaterials: t => loadMaterials(t),
    checkMedia,
    getAdaptation: () => A(),
    saveResult,
    onUpdate: job => { db.get().jobs[job.id] = jobSummary(job); },
  });

  // ---------- представления ----------
  function quizSummary(q, stats) {
    const active = q.questions.filter(x => x.status !== 'rejected');
    const counts = Object.fromEntries(Object.keys(QUESTION_STATUS).map(k => [k, q.questions.filter(x => x.status === k).length]));
    const mechanics = [...new Set(active.map(x => TEMPLATES[x.template]?.mechanic))];
    return {
      id: q.id, title: q.title, emoji: q.emoji, description: q.description, theme: q.theme, status: q.status, statusLabel: QUIZ_STATUS[q.status],
      topic: q.topic, topicKey: q.topicKey, generationId: q.generationId, createdAt: q.createdAt, updatedAt: q.updatedAt,
      total: q.questions.length, active: active.length, counts, mechanics: mechanics.map(k => ({ key: k, label: MECHANICS[k] })),
      media: active.filter(x => x.media || x.options?.some(o => o.media)).length,
      edited: q.questions.some(x => x.version > 1), plays: Object.values(db.get().runs).filter(r => r.quizId === q.id && r.finished).length,
      cover: active.find(x => x.media)?.media?.url || null,
    };
  }
  function questionView(q, s) {
    const stat = s.questionStats[q.id];
    const rating = questionRating(q, s.questionStats);
    return {
      ...q, statusLabel: QUESTION_STATUS[q.status], templateLabel: TEMPLATES[q.template]?.label, mechanic: TEMPLATES[q.template]?.mechanic,
      mechanicLabel: MECHANICS[TEMPLATES[q.template]?.mechanic], about: TEMPLATES[q.template]?.about,
      rating, prior: TEMPLATES[q.template]?.prior, difficulty: difficultyOf(rating),
      stats: stat ? { attempts: stat.attempts, scoreSum: stat.scoreSum, accuracy: Math.round(100 * stat.scoreSum / stat.attempts) } : null,
      flag: suspicious(stat, s.params),
    };
  }
  function getQuiz(id) {
    const q = db.get().quizzes[id];
    if (!q) throw new HttpError(404, 'Опросник не найден');
    return q;
  }

  // ================= МАРШРУТЫ =================
  route('GET', '/meta', () => ({
    wikis: Object.entries(WIKIS).map(([k, v]) => ({ key: k, label: v.label })), stages: STAGES,
    templates: Object.entries(TEMPLATES).map(([k, v]) => ({ key: k, ...v, mechanicLabel: MECHANICS[v.mechanic] })),
    themes: QUIZ_THEMES, questionStatus: QUESTION_STATUS, quizStatus: QUIZ_STATUS, sampleAvailable: fs.existsSync(sampleFile),
  }));

  route('GET', '/topics', async ({ query }) => {
    const w = WIKIS[query.wiki] ? query.wiki : 'ru';
    const f = topicsFile(w);
    if (!query.refresh && fs.existsSync(f)) {
      const cached = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (Date.now() - new Date(cached.fetchedAt).getTime() < 60 * 60 * 1000) return cached;
    }
    const t = await wiki.topics(w);
    const out = { ...t, fetchedAt: now() };
    fs.writeFileSync(f, JSON.stringify(out));
    return out;
  });

  route('GET', '/sample', () => {
    const m = sampleMaterials();
    return { title: m.title, wiki: m.wiki, sample: true, popularity: m.popularity || null, fetchedAt: m.fetchedAt, description: m.description };
  });

  route('GET', '/search', async ({ query }) => {
    const q = String(query.q || '').trim();
    if (q.length < 2) return { items: [] };
    return { items: await wiki.search(WIKIS[query.wiki] ? query.wiki : 'ru', q) };
  });

  route('GET', '/materials', async ({ query }) => {
    const sample = query.sample === '1';
    const w = WIKIS[query.wiki] ? query.wiki : 'ru';
    const title = String(query.title || '').trim();
    if (!sample && !title) throw new HttpError(400, 'Не указана тема');
    const m = await loadMaterials({ wiki: w, title, sample }, { refresh: query.refresh === '1' });
    const popularity = sample ? m.popularity || null : cachedPopularity(w, m.title);
    const t = db.get().topics[topicKey({ wiki: m.wiki, title: m.title, sample })];
    return { ...m, popularity, generations: t?.generations || [] };
  });

  route('GET', '/sample-media/:file', ({ params }) => {
    const f = path.join(sampleDir, 'media', path.basename(params.file));
    if (!fs.existsSync(f)) throw new HttpError(404, 'Нет файла');
    const ext = path.extname(f).toLowerCase();
    return { status: 200, text: fs.readFileSync(f), contentType: ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg' };
  });

  // ---------- генерация ----------
  route('POST', '/generate', ({ body = {} }) => {
    const sample = Boolean(body.sample);
    const w = WIKIS[body.wiki] ? body.wiki : 'ru';
    const title = String(body.title || '').trim();
    if (!sample && !title) throw new HttpError(400, 'Не указана тема');
    const simulateFail = STAGES.some(s => s.key === body.simulateFail) ? body.simulateFail : null;
    const job = pipeline.newJob({ id: uid('job_'), topic: { wiki: w, title, sample }, simulateFail });
    job.popularity = sample ? null : cachedPopularity(w, title);
    jobs.set(job.id, job);
    db.get().jobs[job.id] = jobSummary(job);
    pipeline.run(job).then(() => db.set(db.get())).catch(e => log('pipeline crash', e));
    return { jobId: job.id, job: jobSummary(job) };
  });

  route('GET', '/jobs/:id', ({ params }) => {
    const job = jobs.get(params.id);
    if (job) return jobSummary(job);
    const saved = db.get().jobs[params.id];
    if (!saved) throw new HttpError(404, 'Задача генерации не найдена');
    return saved;
  });

  route('POST', '/jobs/:id/retry', ({ params }) => {
    const job = jobs.get(params.id);
    if (!job) throw new HttpError(410, 'Промежуточные данные задачи потеряны (сервер перезапускался) — запустите генерацию заново');
    if (job.status !== 'failed') throw new HttpError(409, 'Задача не в состоянии ошибки');
    pipeline.retry(job);
    pipeline.run(job).then(() => db.set(db.get())).catch(e => log('pipeline crash', e));
    return jobSummary(job);
  });

  // ---------- опросники (редактор) ----------
  route('GET', '/quizzes', ({ query }) => {
    const s = A();
    let list = Object.values(db.get().quizzes);
    if (query.topic) list = list.filter(q => q.topicKey === query.topic);
    if (query.status) list = list.filter(q => q.status === query.status);
    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || QUIZ_THEMES.findIndex(t => t.key === a.theme) - QUIZ_THEMES.findIndex(t => t.key === b.theme));
    return { items: list.map(q => quizSummary(q, s)) };
  });

  route('GET', '/topics/saved', () => ({
    items: Object.values(db.get().topics).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(t => ({ ...t, quizCount: Object.values(db.get().quizzes).filter(q => q.topicKey === t.key).length })),
  }));

  route('GET', '/quizzes/:id', ({ params }) => {
    const q = getQuiz(params.id);
    const s = A();
    const job = db.get().jobs[q.generationId];
    return { ...quizSummary(q, s), statusHistory: q.statusHistory, allocation: q.allocation, weightsAtGeneration: q.weightsAtGeneration,
      generation: job ? { id: job.id, stages: job.stages, warnings: job.warnings, createdAt: job.createdAt } : null,
      questions: q.questions.map(x => questionView(x, s)) };
  });

  function setQuizStatus(q, to, note) {
    if (q.status === to) return;
    q.statusHistory.push({ at: now(), from: q.status, to, note });
    q.status = to; q.updatedAt = now();
  }

  route('PUT', '/quizzes/:id/questions/:qid', ({ params, body = {} }) => {
    const quiz = getQuiz(params.id);
    const q = quiz.questions.find(x => x.id === params.qid);
    if (!q) throw new HttpError(404, 'Вопрос не найден');
    const next = { ...q };
    for (const k of [...FACT_FIELDS, 'explanation']) if (k in body) next[k] = body[k];
    if (typeof next.prompt !== 'string' || typeof next.explanation !== 'string' || typeof (next.context ?? '') !== 'string') throw new HttpError(400, 'Некорректные поля');
    if (Array.isArray(next.options)) next.options = next.options.map((o, i) => ({ ...(q.options?.find(x => x.id === o.id) || {}), id: String(o.id || 'o' + i), text: String(o.text ?? '').trim() }));
    if (next.type === 'typein' && next.answer) next.answer = { ...q.answer, accepted: (next.answer.accepted || []).map(a => String(a).trim()).filter(Boolean) };
    const problems = validateQuestion(next).filter(p => !/цитата/.test(p));
    if (problems.length) throw new HttpError(400, 'Вопрос не сохранён: ' + problems.join(', '), { problems });
    const changed = [...FACT_FIELDS, 'explanation'].filter(k => JSON.stringify(q[k] ?? null) !== JSON.stringify(next[k] ?? null));
    if (!changed.length) return { ok: true, unchanged: true, question: questionView(q, A()) };
    const factChanged = changed.filter(k => FACT_FIELDS.includes(k));
    const before = Object.fromEntries(changed.map(k => [k, q[k]]));
    Object.assign(q, next, { version: q.version + 1, editedAt: now(), status: 'edited' });
    q.history.push({ at: now(), action: 'edited', fields: changed, before, note: factChanged.length ? 'Изменены поля с фактами — требуется проверка' : 'Изменено пояснение' });
    if (quiz.status === 'ready') setQuizStatus(quiz, 'review', `Вопрос изменён после готовности: «${clip(q.prompt, 50)}»`);
    quiz.updatedAt = now();
    db.set(db.get());
    if (factChanged.length) {
      const s = A();
      if (s.questionStats[q.id]) {
        logEvent(s, 'difficulty', `Вопрос «${labelOf(q)}» исправлен редактором — его рейтинг сложности сброшен к начальному (${TEMPLATES[q.template].prior}).`, { qid: q.id });
        delete s.questionStats[q.id];
        adapt.set(s);
      }
      feedbackWeight(q.template, 'edit', `Редактор исправил вопрос («${changed.join(', ')}»)`);
    }
    return { ok: true, changed, question: questionView(q, A()) };
  });

  route('POST', '/quizzes/:id/questions/:qid/review', ({ params, body = {} }) => {
    const quiz = getQuiz(params.id);
    const q = quiz.questions.find(x => x.id === params.qid);
    if (!q) throw new HttpError(404, 'Вопрос не найден');
    const action = body.action;
    const reason = String(body.reason || '').slice(0, 300);
    if (action === 'approve') {
      const wasUntouched = q.status === 'generated' && q.version === 1;
      q.status = 'approved';
      q.history.push({ at: now(), action: 'approved', note: wasUntouched ? 'Подтверждён без правок' : 'Правка проверена редактором' });
      db.set(db.get());
      if (wasUntouched) feedbackWeight(q.template, 'approve', 'Редактор подтвердил вопрос без правок');
    } else if (action === 'reject') {
      q.status = 'rejected'; q.rejectReason = reason || 'плохой вопрос';
      q.history.push({ at: now(), action: 'rejected', note: q.rejectReason });
      if (quiz.status === 'ready') setQuizStatus(quiz, 'review', 'Вопрос отклонён');
      db.set(db.get());
      feedbackWeight(q.template, 'reject', `Редактор отклонил вопрос («${q.rejectReason}»)`);
    } else if (action === 'restore') {
      q.status = q.version > 1 ? 'edited' : 'generated'; q.rejectReason = null;
      q.history.push({ at: now(), action: 'restored' });
      db.set(db.get());
    } else throw new HttpError(400, 'Неизвестное действие');
    quiz.updatedAt = now();
    db.set(db.get());
    return { ok: true, question: questionView(q, A()), quiz: quizSummary(quiz, A()) };
  });

  route('POST', '/quizzes/:id/approve-all', ({ params }) => {
    const quiz = getQuiz(params.id);
    let n = 0;
    for (const q of quiz.questions) if (q.status === 'generated' || q.status === 'edited') { q.status = 'approved'; q.history.push({ at: now(), action: 'approved', note: 'Массовое подтверждение' }); n++; }
    quiz.updatedAt = now();
    db.set(db.get());
    return { ok: true, approved: n };
  });

  route('POST', '/quizzes/:id/status', ({ params, body = {} }) => {
    const quiz = getQuiz(params.id);
    const to = body.status;
    if (!QUIZ_STATUS[to]) throw new HttpError(400, 'Неизвестный статус');
    if (to === 'ready') {
      const active = quiz.questions.filter(q => q.status !== 'rejected');
      const pending = active.filter(q => q.status !== 'approved');
      if (active.length < 3) throw new HttpError(409, 'Для публикации нужно минимум 3 неотклонённых вопроса');
      if (pending.length) throw new HttpError(409, `Сначала проверьте вопросы: ${pending.length} ещё не подтверждены`, { pending: pending.map(p => p.id) });
    }
    setQuizStatus(quiz, to, body.note || '');
    db.set(db.get());
    return quizSummary(quiz, A());
  });

  // ---------- прохождение ----------
  function playerQuestion(q, run, s) {
    const rating = questionRating(q, s.questionStats);
    return {
      id: q.id, type: q.type, template: q.template, templateLabel: TEMPLATES[q.template].label, mechanicLabel: MECHANICS[q.type === 'truefalse' ? 'truefalse' : TEMPLATES[q.template].mechanic],
      prompt: q.prompt, context: q.context, media: q.media, options: (q.options || []).map(o => ({ id: o.id, text: o.text, media: o.media || null })),
      targets: q.targets ? q.targets.map(t => ({ id: t.id, text: t.text })) : undefined,
      difficulty: difficultyOf(rating), rating, chance: Math.round(100 * expected(run.playerRating, rating)), version: q.version,
    };
  }
  function correctDisplay(q) {
    switch (q.type) {
      case 'choice': case 'truefalse': { const o = q.options.find(x => x.id === q.answer); return o?.media ? `${o.text} (иллюстрация)` : o?.text; }
      case 'order': return q.answer.map((id, i) => `${i + 1}. ${q.options.find(o => o.id === id)?.text}`).join('\n');
      case 'match': return q.options.map(o => `${o.text} — ${q.targets.find(t => t.id === q.answer[o.id])?.text}`).join('\n');
      case 'typein': return q.answer.accepted.join(' / ');
      default: return '';
    }
  }

  route('POST', '/play/:quizId/start', ({ params, body = {} }) => {
    const quiz = getQuiz(params.quizId);
    const s = A();
    const pool = quiz.questions.filter(q => q.status !== 'rejected').map(q => JSON.parse(JSON.stringify(q)));
    if (!pool.length) throw new HttpError(409, 'В опроснике нет активных вопросов');
    const playerId = String(body.playerId || 'anon').slice(0, 40);
    const player = s.players[playerId] || { rating: s.params.startPlayerRating, runs: 0, answers: 0 };
    s.players[playerId] = player; adapt.set(s);
    const total = Math.min(pool.length, Math.max(1, Math.round(s.params.questionsPerRun)));
    const run = {
      id: uid('run_'), quizId: quiz.id, quizTitle: quiz.title, emoji: quiz.emoji, topic: quiz.topic, quizStatus: quiz.status, playerId,
      startedAt: now(), playerRatingStart: player.rating, playerRating: player.rating, total, pool, asked: [], answers: [], finished: false,
      forced: body.include && pool.some(q => q.id === body.include) ? body.include : null,
    };
    const first = run.forced ? { ...pool.find(q => q.id === run.forced) } : pickNext(pool.map(q => ({ id: q.id, rating: questionRating(q, s.questionStats) })), [], run.playerRating, s.params.targetSuccess);
    run.current = first.id;
    db.update(d => {
      d.runs[run.id] = run;
      const ids = Object.keys(d.runs);
      if (ids.length > 300) for (const id of ids.slice(0, ids.length - 300)) delete d.runs[id];
    });
    return {
      runId: run.id, quiz: { id: quiz.id, title: quiz.title, emoji: quiz.emoji, description: quiz.description, status: quiz.status, statusLabel: QUIZ_STATUS[quiz.status], topic: quiz.topic },
      total, poolSize: pool.length, index: 0, player: { rating: run.playerRating }, targetSuccess: s.params.targetSuccess,
      question: playerQuestion(pool.find(q => q.id === first.id), run, s), forced: Boolean(run.forced),
    };
  });

  route('POST', '/runs/:id/answer', ({ params, body = {} }) => {
    const run = db.get().runs[params.id];
    if (!run) throw new HttpError(404, 'Прохождение не найдено');
    if (run.finished) throw new HttpError(409, 'Прохождение уже завершено');
    if (body.questionId !== run.current) throw new HttpError(409, 'Ответ не на текущий вопрос');
    const q = run.pool.find(x => x.id === run.current);
    const s = A();
    const r = scoreAnswer(q, body.response || {});
    const qRating = questionRating(q, s.questionStats);
    const upd = updateRatings(run.playerRating, qRating, r.score, s.params);
    const points = pointsFor(r.score, qRating);

    // статистика вопроса (сложность меняется, сам вопрос — нет)
    const live = db.get().quizzes[run.quizId]?.questions.find(x => x.id === q.id);
    const sameVersion = live && live.version === q.version;
    let difficultyNote = null;
    if (sameVersion) {
      const st = s.questionStats[q.id] || { rating: qRating, attempts: 0, scoreSum: 0, template: q.template, quizId: run.quizId, label: labelOf(q), history: [] };
      const beforeLabel = difficultyOf(st.rating).label;
      st.attempts++; st.scoreSum += r.score;
      st.history.unshift({ at: now(), score: r.score, before: st.rating, after: upd.question });
      st.history = st.history.slice(0, 20);
      st.rating = upd.question;
      s.questionStats[q.id] = st;
      const afterLabel = difficultyOf(st.rating).label;
      if (afterLabel !== beforeLabel) {
        difficultyNote = `Вопрос стал «${afterLabel}» (был «${beforeLabel}») после ${st.attempts} ответ(ов), из них верных ${Math.round(st.scoreSum * 10) / 10}.`;
        logEvent(s, 'difficulty', `Вопрос «${st.label}» стал «${afterLabel}» после ${st.attempts} ответ(ов), верных ${Math.round(st.scoreSum * 10) / 10}: рейтинг ${upd.question}.`, { qid: q.id });
      }
      const flag = suspicious(st, s.params);
      if (flag && !st.flagged) { st.flagged = true; logEvent(s, 'flag', `Вопрос «${st.label}» помечен для редактора: ${flag} Факты не изменены.`, { qid: q.id }); }
    }
    const before = run.playerRating;
    run.playerRating = upd.player;
    run.asked.push(q.id);
    run.answers.push({ questionId: q.id, version: q.version, template: q.template, response: body.response || {}, ...r, points, expected: Math.round(upd.expected * 100), ratingBefore: qRating, at: now() });

    let next = null;
    if (run.asked.length < run.total) {
      const cand = pickNext(run.pool.map(x => ({ id: x.id, rating: questionRating(x, s.questionStats) })), run.asked, run.playerRating, s.params.targetSuccess);
      if (cand) { run.current = cand.id; next = playerQuestion(run.pool.find(x => x.id === cand.id), run, s); }
    }
    const player = s.players[run.playerId] || { rating: run.playerRatingStart, runs: 0, answers: 0 };
    player.rating = run.playerRating; player.answers++; player.lastAt = now();
    s.players[run.playerId] = player;
    if (!next) {
      run.finished = true; run.finishedAt = now(); run.current = null; player.runs++;
      const sc = run.answers.reduce((a, x) => a + x.score, 0);
      logEvent(s, 'player', `Прохождение «${run.quizTitle}»: ${Math.round(sc * 10) / 10} из ${run.answers.length}, рейтинг игрока ${run.playerRatingStart} → ${run.playerRating}.`, { runId: run.id });
    }
    adapt.set(s);
    db.set(db.get());
    return {
      result: { ...r, points, correctAnswer: correctDisplay(q), answer: q.answer, explanation: q.explanation, sources: q.sources, difficultyNote, expected: Math.round(upd.expected * 100) },
      player: { rating: run.playerRating, delta: run.playerRating - before },
      index: run.asked.length, total: run.total, next, finished: run.finished,
    };
  });

  route('GET', '/runs/:id', ({ params }) => {
    const run = db.get().runs[params.id];
    if (!run) throw new HttpError(404, 'Прохождение не найдено');
    const sc = run.answers.reduce((a, x) => a + x.score, 0);
    return {
      id: run.id, quizId: run.quizId, quizTitle: run.quizTitle, emoji: run.emoji, topic: run.topic, finished: run.finished, startedAt: run.startedAt, finishedAt: run.finishedAt,
      score: Math.round(sc * 100) / 100, count: run.answers.length, percent: run.answers.length ? Math.round(100 * sc / run.answers.length) : 0,
      points: run.answers.reduce((a, x) => a + x.points, 0), playerRatingStart: run.playerRatingStart, playerRating: run.playerRating,
      answers: run.answers.map(a => {
        const q = run.pool.find(x => x.id === a.questionId);
        return { ...a, prompt: q.prompt, context: q.context, type: q.type, templateLabel: TEMPLATES[q.template].label, correctAnswer: correctDisplay(q), explanation: q.explanation, sources: q.sources, media: q.media };
      }),
    };
  });

  route('GET', '/runs', ({ query }) => ({
    items: Object.values(db.get().runs).filter(r => r.finished && (!query.player || r.playerId === query.player)).sort((a, b) => b.finishedAt.localeCompare(a.finishedAt)).slice(0, 20)
      .map(r => ({ id: r.id, quizId: r.quizId, quizTitle: r.quizTitle, emoji: r.emoji, finishedAt: r.finishedAt, score: r.answers.reduce((a, x) => a + x.score, 0), count: r.answers.length })),
  }));

  // ---------- адаптация ----------
  route('GET', '/adaptation', () => {
    const s = A();
    const quizzes = db.get().quizzes;
    const qIndex = new Map();
    for (const qz of Object.values(quizzes)) for (const q of qz.questions) qIndex.set(q.id, { quiz: qz, q });
    const stats = Object.entries(s.questionStats).map(([id, st]) => {
      const ref = qIndex.get(id);
      const prior = TEMPLATES[st.template]?.prior ?? 1000;
      return { id, quizId: st.quizId, quizTitle: ref?.quiz.title, topic: ref?.quiz.topic?.title, label: st.label, template: st.template, templateLabel: TEMPLATES[st.template]?.label,
        prior, rating: st.rating, delta: st.rating - prior, attempts: st.attempts, accuracy: Math.round(100 * st.scoreSum / st.attempts),
        difficulty: difficultyOf(st.rating), priorDifficulty: difficultyOf(prior), flag: suspicious(st, s.params) };
    }).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
    const weights = Object.entries(TEMPLATES).map(([k, v]) => ({ key: k, label: v.label, mechanic: MECHANICS[v.mechanic], about: v.about, weight: s.templateWeights[k] ?? 1, default: 1, excluded: (s.templateWeights[k] ?? 1) < s.params.excludeBelow }));
    const players = Object.entries(s.players).map(([id, p]) => ({ id, ...p, delta: p.rating - s.params.startPlayerRating }));
    return {
      params: Object.entries(DEFAULT_PARAMS).map(([k, d]) => ({ key: k, label: PARAM_LABELS[k], value: s.params[k], default: d, changed: s.params[k] !== d })),
      weights, stats: stats.slice(0, 60), players, events: s.events.slice(0, 60), resetAt: s.resetAt,
      signals: {
        answers: Object.values(s.questionStats).reduce((a, x) => a + x.attempts, 0), questionsWithStats: stats.length, players: players.length,
        editorEvents: s.events.filter(e => e.type === 'weight').length, flagged: stats.filter(x => x.flag).length,
      },
    };
  });

  const EDITABLE = { targetSuccess: [0.3, 0.9], questionsPerRun: [3, 12], kQuestion: [4, 96], kPlayer: [4, 128], excludeBelow: [0.2, 0.9] };
  route('PUT', '/adaptation/params', ({ body = {} }) => {
    const s = A();
    const changes = [];
    for (const [k, [lo, hi]] of Object.entries(EDITABLE)) {
      if (!(k in body)) continue;
      const v = Number(body[k]);
      if (!Number.isFinite(v) || v < lo || v > hi) throw new HttpError(400, `«${PARAM_LABELS[k]}» должен быть от ${lo} до ${hi}`);
      const val = k === 'questionsPerRun' ? Math.round(v) : v;
      if (s.params[k] !== val) { changes.push(`${PARAM_LABELS[k]}: ${s.params[k]} → ${val}`); s.params[k] = val; }
    }
    if (changes.length) logEvent(s, 'params', 'Параметры изменены вручную: ' + changes.join('; '));
    adapt.set(s);
    return { ok: true, changes };
  });

  route('POST', '/adaptation/reset', ({ body = {} }) => {
    const scope = body.scope || 'all';
    const s = A();
    if (scope === 'weights') { s.templateWeights = defaultWeights(); logEvent(s, 'reset', 'Веса шаблонов сброшены к 1.00'); adapt.set(s); }
    else if (scope === 'ratings') { s.questionStats = {}; s.players = {}; logEvent(s, 'reset', 'Рейтинги вопросов и игроков сброшены'); adapt.set(s); }
    else { const fresh = defaultState(); logEvent(fresh, 'reset', 'Все параметры адаптации сброшены к начальным'); adapt.set(fresh); }
    return { ok: true, scope };
  });

  route('GET', '/health', () => ({ ok: true, quizzes: Object.keys(db.get().quizzes).length, sample: fs.existsSync(sampleFile) }));
}
