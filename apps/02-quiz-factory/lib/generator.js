// Построение вопросов из фактов и медиа + сборка пяти разных опросников.
// Всё детерминировано (seed), чтобы повторная генерация из тех же материалов давала тот же результат
// и чтобы влияние весов шаблонов было видно «в чистом виде».
import { blankOut, displayTitle, norm } from './facts.js';
import { isContentImage } from './images.js';

export const TEMPLATES = {
  cloze_year:    { label: 'Пропущенный год',       mechanic: 'choice',    media: false, prior: 1000, about: 'Предложение из статьи, год заменён пропуском; неверные варианты — другие годы из статьи или соседние годы.' },
  cloze_number:  { label: 'Пропущенное число',     mechanic: 'choice',    media: false, prior: 1080, about: 'Число из статьи заменено пропуском; неверные варианты получены масштабированием (×0.5, ×1.5, ×2…).' },
  term_cloze:    { label: 'Пропущенное имя/название', mechanic: 'choice', media: false, prior: 1060, about: 'В предложении спрятано упоминание связанной статьи; варианты — другие связанные статьи.' },
  true_false:    { label: 'Правда или вымысел',    mechanic: 'truefalse', media: false, prior: 960,  about: 'Предложение из статьи; в половине случаев год или число в нём искажены.' },
  typein_year:   { label: 'Впишите год',           mechanic: 'typein',    media: false, prior: 1200, about: 'Год нужно ввести самостоятельно. Точный ответ — полный балл, ошибка на 1 год — половина.' },
  chronology:    { label: 'Хронология',            mechanic: 'order',     media: false, prior: 1150, about: 'Четыре события из статьи с разными годами; балл — доля верно упорядоченных пар.' },
  match_desc:    { label: 'Сопоставление',         mechanic: 'match',     media: false, prior: 1050, about: 'Связанные статьи нужно сопоставить с их краткими описаниями из Википедии/Викиданных.' },
  image_related: { label: 'Угадай по картинке',    mechanic: 'choice',    media: true,  prior: 1050, about: 'Иллюстрация из связанной статьи; нужно узнать, кто или что изображено.' },
  image_pick:    { label: 'Найди иллюстрацию',     mechanic: 'choice',    media: true,  prior: 1000, about: 'Четыре картинки: одна из статьи о теме, три — из связанных статей.' },
  image_caption: { label: 'Подпись к изображению', mechanic: 'choice',    media: true,  prior: 1100, about: 'Изображение из статьи о теме; нужно выбрать его подпись из описаний Commons.' },
};

export const MECHANICS = {
  choice: 'Выбор ответа', truefalse: 'Правда / вымысел', typein: 'Ввод ответа', order: 'Упорядочивание', match: 'Сопоставление',
};

export const QUIZ_THEMES = [
  { key: 'essentials', title: 'Главное о теме',     emoji: '🎯', description: 'Ключевые факты статьи: годы, числа, имена — и пара картинок.', templates: ['cloze_year', 'cloze_number', 'term_cloze', 'true_false', 'image_related'] },
  { key: 'pictures',   title: 'Угадай по картинке', emoji: '🖼️', description: 'Иллюстрации из статьи и связанных с ней материалов.',           templates: ['image_related', 'image_pick', 'image_caption'] },
  { key: 'timeline',   title: 'Машина времени',     emoji: '⏳', description: 'Даты и порядок событий: выберите, впишите, расставьте.',        templates: ['chronology', 'typein_year', 'cloze_year'] },
  { key: 'truth',      title: 'Правда или вымысел', emoji: '🃏', description: 'Утверждения из статьи — часть из них коварно искажена.',        templates: ['true_false'], fallback: ['cloze_year', 'cloze_number'] },
  { key: 'links',      title: 'Связи и соседи',     emoji: '🧩', description: 'Люди, места и понятия вокруг темы.',                             templates: ['match_desc', 'term_cloze', 'image_related'] },
];

// ---------- детерминированный генератор случайных чисел ----------
export function hashString(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function rngFrom(seed) {
  let a = typeof seed === 'number' ? seed : hashString(String(seed));
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffle(arr, rng) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---------- дистракторы ----------
export function yearDistractors(year, otherYears = [], rng = Math.random, maxYear = new Date().getFullYear()) {
  const picks = [];
  const pool = shuffle([...new Set(otherYears)].filter(y => y !== year && Math.abs(y - year) <= 40 && Math.abs(y - year) >= 1), rng);
  for (const y of pool) { if (picks.length >= 2) break; picks.push(y); }
  for (const off of shuffle([-12, -7, -5, -3, -2, -1, 1, 2, 3, 4, 6, 9, 11], rng)) {
    if (picks.length >= 3) break;
    const y = year + off;
    if (y <= maxYear && y !== year && !picks.includes(y)) picks.push(y);
  }
  return picks.slice(0, 3);
}

function roundLike(v, original) {
  if (!Number.isInteger(original)) return Math.round(v * 10) / 10;
  if (original >= 1000) { const p = Math.pow(10, Math.max(0, String(Math.round(original)).length - 2)); return Math.max(1, Math.round(v / p) * p); }
  if (original >= 100) return Math.round(v / 5) * 5 || Math.round(v);
  return Math.max(1, Math.round(v));
}

export function formatNumberLike(v, originalText) {
  const decimalComma = /\d,\d/.test(originalText);
  const grouped = /\d[   ]\d{3}/.test(originalText);
  let s = Number.isInteger(v) ? String(v) : String(v).replace('.', decimalComma ? ',' : '.');
  if (grouped || (Number.isInteger(v) && v >= 10000)) s = s.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return s;
}

export function numberDistractors(value, originalText, rng = Math.random) {
  const out = [];
  for (const f of shuffle([0.5, 0.75, 1.25, 1.5, 2, 3, 0.6, 1.8], rng)) {
    if (out.length >= 3) break;
    let v = roundLike(value * f, value);
    if (v === value) v = value + (f > 1 ? 1 : -1) * Math.max(1, Math.round(value * 0.2));
    if (v > 0 && v !== value && !out.includes(v)) out.push(v);
  }
  let k = 2;
  while (out.length < 3) { const v = value + k++; if (!out.includes(v)) out.push(v); }
  return out.map(v => formatNumberLike(v, originalText));
}

// ---------- вспомогательные ----------
const short = (s, n = 150) => { s = String(s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
const letters = ['a', 'b', 'c', 'd', 'e', 'f'];

function textSource(m, fact) {
  return { kind: 'text', article: m.title, url: m.oldidUrl || m.url, revid: m.revid || null, section: fact.section, snippet: fact.sentence };
}
function imageSource(img, article, articleUrl) {
  return { kind: 'image', file: img.file, url: img.thumb || img.url, descriptionUrl: img.descriptionUrl, license: img.license || 'неизвестно', licenseUrl: img.licenseUrl || '', author: img.author || 'неизвестен', article, articleUrl };
}
function articleSource(r) {
  return { kind: 'article', article: r.title, url: r.url, snippet: r.description || short(r.extract || '', 200) };
}
function mediaOf(img) {
  return { kind: 'image', url: img.thumb || img.url, file: img.file, license: img.license || 'неизвестно', author: img.author || 'неизвестен', descriptionUrl: img.descriptionUrl, width: img.width || null, height: img.height || null };
}
function choiceOptions(correctText, wrongTexts, rng) {
  const all = shuffle([{ text: String(correctText), ok: true }, ...wrongTexts.map(t => ({ text: String(t), ok: false }))], rng);
  const options = all.map((o, i) => ({ id: letters[i], text: o.text }));
  return { options, answer: options[all.findIndex(o => o.ok)].id };
}
const personLike = t => /^[^,()]+,\s*[^,]+$/.test(String(t)) && !/\d/.test(t);
const descHead = d => norm(String(d || '').split(/[\s,]+/)[0] || '');

/** Подобрать «похожие» связанные статьи для вариантов ответа: тот же тип (персона/не персона), похожее описание. */
export function similarRelated(target, related, count, rng) {
  const others = related.filter(r => r.title !== target.title && norm(displayTitle(r.title)) !== norm(displayTitle(target.title)));
  const scored = others.map(r => ({ r, s: (personLike(r.title) === personLike(target.title) ? 2 : 0) + (descHead(r.description) && descHead(r.description) === descHead(target.description) ? 1.5 : 0) + (r.source === target.source ? 0.5 : 0) + rng() }));
  scored.sort((a, b) => b.s - a.s);
  const seen = new Set([norm(displayTitle(target.title))]);
  const out = [];
  for (const { r } of scored) {
    const d = norm(displayTitle(r.title));
    if (seen.has(d)) continue;
    seen.add(d); out.push(r);
    if (out.length >= count) break;
  }
  return out;
}

// ---------- кандидаты по шаблонам ----------
/**
 * @param {object} m материалы (см. wiki.js)
 * @param {object[]} facts факты из extractFacts
 * @returns {Record<string, object[]>} кандидаты по шаблонам
 */
export function buildCandidates(m, facts, { seed = m.title + ':' + (m.revid || '') } = {}) {
  const rng = rngFrom(seed);
  const out = Object.fromEntries(Object.keys(TEMPLATES).map(k => [k, []]));
  const topic = displayTitle(m.title);
  const yearFacts = facts.filter(f => f.kind === 'year');
  const allYears = yearFacts.map(f => f.value);
  const maxYear = new Date().getFullYear();

  for (const f of facts) {
    const src = [textSource(m, f)];
    const fk = [f.id, 's:' + hashString(f.sentence)];
    if (f.kind === 'year') {
      const d = yearDistractors(f.value, allYears, rng, maxYear);
      if (d.length === 3) {
        const { options, answer } = choiceOptions(f.valueText, d, rng);
        out.cloze_year.push({ template: 'cloze_year', type: 'choice', factIds: fk, quality: f.quality - (f.ambiguity > 2 ? 0.2 : 0),
          prompt: 'Какой год пропущен в предложении?', context: `«${blankOut(f)}»`, options, answer,
          explanation: `В статье «${m.title}» (раздел «${f.section}»): «${f.sentence}»`, sources: src });
      }
      out.typein_year.push({ template: 'typein_year', type: 'typein', factIds: fk, quality: f.quality - 0.1 - (f.ambiguity > 1 ? 0.2 : 0),
        prompt: 'Впишите год, пропущенный в предложении.', context: `«${blankOut(f)}»`, options: [],
        answer: { accepted: [f.valueText], numeric: true, tolerance: 1 },
        explanation: `Правильный ответ — ${f.valueText}. Источник: «${f.sentence}»`, sources: src });
    }
    if (f.kind === 'number') {
      const d = numberDistractors(f.value, f.valueText, rng);
      const { options, answer } = choiceOptions(f.valueText.replace(/[  ]/g, ' '), d, rng);
      out.cloze_number.push({ template: 'cloze_number', type: 'choice', factIds: fk, quality: f.quality - 0.1,
        prompt: 'Какое число пропущено в предложении?', context: `«${blankOut(f)}»`, options, answer,
        explanation: `В статье «${m.title}»: «${f.sentence}»`, sources: src });
    }
    if (f.kind === 'year' || f.kind === 'number') {
      const lie = rng() < 0.5;
      let statement = f.sentence, note = '';
      if (lie) {
        const fake = f.kind === 'year' ? String(yearDistractors(f.value, [], rng, maxYear)[0]) : numberDistractors(f.value, f.valueText, rng)[0];
        statement = blankOut(f, fake);
        note = `Вымысел: в статье указано ${f.valueText}, а не ${fake}. `;
      }
      out.true_false.push({ template: 'true_false', type: 'truefalse', factIds: fk, quality: f.quality,
        prompt: 'Правда или вымысел?', context: `«${statement}»`,
        options: [{ id: 'true', text: 'Правда' }, { id: 'false', text: 'Вымысел' }], answer: lie ? 'false' : 'true',
        explanation: `${note || 'Правда — так написано в статье. '}Источник: «${f.sentence}»`, sources: src });
    }
    if (f.kind === 'entity') {
      const target = (m.related || []).find(r => r.title === f.relatedTitle);
      if (target) {
        const alts = similarRelated(target, m.related, 3, rng);
        if (alts.length === 3) {
          const { options, answer } = choiceOptions(displayTitle(target.title), alts.map(a => displayTitle(a.title)), rng);
          out.term_cloze.push({ template: 'term_cloze', type: 'choice', factIds: fk, quality: f.quality - 0.15,
            prompt: 'Какое имя или название пропущено?', context: `«${blankOut(f)}»`, options, answer,
            explanation: `В оригинале: «${f.sentence}». «${displayTitle(target.title)}» — ${target.description || 'связанная статья'}.`,
            sources: [...src, articleSource(target)] });
        }
      }
    }
  }

  // Хронология: наборы по 4 события с разными годами (по возможности разнесёнными)
  const byYear = new Map();
  for (const f of [...yearFacts].sort((a, b) => b.quality - a.quality)) if (!byYear.has(f.value) && f.ambiguity === 1) byYear.set(f.value, f);
  const distinct = [...byYear.values()].sort((a, b) => a.value - b.value);
  const sets = Math.min(3, Math.floor(distinct.length / 4));
  for (let s = 0; s < sets; s++) {
    const pick = [0, 1, 2, 3].map(i => distinct[Math.min(distinct.length - 1, s + i * Math.floor(distinct.length / 4))]);
    if (new Set(pick.map(p => p.value)).size < 4) continue;
    const ids = shuffle(letters.slice(0, 4), rng);
    const items = pick.map((f, i) => ({ id: ids[i], text: short(blankOut(f, '…'), 160), year: f.value }));
    const shown = shuffle(items, rng);
    if (shown.every((it, i) => it.id === items[i].id)) shown.reverse();
    out.chronology.push({ template: 'chronology', type: 'order', factIds: pick.flatMap(p => [p.id, 's:' + hashString(p.sentence)]), quality: pick.reduce((a, f) => a + f.quality, 0) / 4,
      prompt: 'Расставьте события в хронологическом порядке — от раннего к позднему.', context: '',
      options: shown.map(({ id, text }) => ({ id, text })), answer: items.map(i => i.id),
      explanation: pick.map(f => `${f.valueText} — ${short(f.sentence, 110)}`).join('\n'), sources: pick.map(f => textSource(m, f)) });
  }

  const related = (m.related || []).filter(r => r.title && norm(displayTitle(r.title)) !== norm(topic))
    .map(r => (r.image && !isContentImage(r.image) ? { ...r, image: null } : r)); // защита и для старого кэша

  // Сопоставление: статьи ↔ краткие описания
  const withDesc = related.filter(r => r.description && r.description.length >= 6 && r.description.length <= 120 && !norm(r.description).includes(norm(displayTitle(r.title))));
  const uniqDesc = []; const seenD = new Set();
  const seenT = new Set();
  for (const r of shuffle(withDesc, rng)) {
    const k = norm(r.description), t = norm(displayTitle(r.title));
    if (!seenD.has(k) && !seenT.has(t)) { seenD.add(k); seenT.add(t); uniqDesc.push(r); }
  }
  for (let s = 0; s + 4 <= uniqDesc.length && s < 12; s += 4) {
    const group = uniqDesc.slice(s, s + 4);
    const left = group.map((r, i) => ({ id: letters[i], text: displayTitle(r.title) }));
    const tids = shuffle(['t1', 't2', 't3', 't4'], rng);
    const targets = shuffle(group.map((r, i) => ({ id: tids[i], text: r.description, _for: letters[i] })), rng);
    const answer = Object.fromEntries(targets.map(t => [t._for, t.id]));
    out.match_desc.push({ template: 'match_desc', type: 'match', factIds: group.map(r => 'rel:' + r.title), quality: 0.9,
      prompt: `Сопоставьте статьи, связанные с темой «${topic}», с их описаниями.`, context: '',
      options: left, targets: targets.map(({ id, text }) => ({ id, text })), answer,
      explanation: group.map(r => `${displayTitle(r.title)} — ${r.description}`).join('\n'), sources: group.map(articleSource) });
  }

  // Угадай по картинке: изображение из связанной статьи
  const relWithImg = related.filter(r => r.image && r.image.thumb);
  for (const r of relWithImg.slice(0, 10)) {
    const alts = similarRelated(r, related, 3, rng);
    if (alts.length < 3) continue;
    const { options, answer } = choiceOptions(displayTitle(r.title), alts.map(a => displayTitle(a.title)), rng);
    const person = personLike(r.title);
    out.image_related.push({ template: 'image_related', type: 'choice', factIds: ['img:' + r.image.file], quality: 0.85 + (r.source === 'morelike' ? 0.1 : 0) + (person ? 0.1 : 0),
      prompt: person ? `Кто изображён на этой иллюстрации? Подсказка: человек связан с темой «${topic}».` : `Что изображено на этой иллюстрации? Подсказка: это связано с темой «${topic}».`,
      context: '', media: mediaOf(r.image), options, answer,
      explanation: `Иллюстрация из статьи «${r.title}»${r.description ? ` — ${r.description}` : ''}.`,
      sources: [imageSource(r.image, r.title, r.url), articleSource(r)] });
  }

  // Найди иллюстрацию: одна картинка из статьи о теме + три из связанных
  const topicImgs = (m.images || []).filter(i => i.thumb && isContentImage(i));
  // «Найди иллюстрацию» имеет смысл, только если у темы есть хотя бы 2 содержательных изображения;
  // иначе картиночный опросник строится на иллюстрациях связанных статей («Кто/что на фото?»)
  for (const img of topicImgs.length >= 2 ? topicImgs.slice(0, 4) : []) {
    const decoys = shuffle(relWithImg, rng).slice(0, 3);
    if (decoys.length < 3) break;
    const items = shuffle([{ ok: true, img, article: m.title, url: m.url }, ...decoys.map(d => ({ ok: false, img: d.image, article: d.title, url: d.url }))], rng);
    const options = items.map((it, i) => ({ id: letters[i], text: `Вариант ${'АБВГ'[i]}`, media: mediaOf(it.img) }));
    out.image_pick.push({ template: 'image_pick', type: 'choice', factIds: ['img:' + img.file], quality: 0.9,
      prompt: `Какая из этих иллюстраций взята из статьи «${topic}»?`, context: '', options, answer: options[items.findIndex(i => i.ok)].id,
      explanation: `Верная иллюстрация — «${img.description || img.name || img.file}» из статьи «${m.title}». Остальные: ${decoys.map(d => `«${d.title}»`).join(', ')}.`,
      sources: items.map(it => imageSource(it.img, it.article, it.url)) });
  }

  // Подпись к изображению
  const captioned = topicImgs.filter(i => i.description && i.description.length >= 8 && i.description.length <= 160);
  const uniqCap = []; const seenC = new Set();
  for (const i of captioned) { const k = norm(i.description); if (!seenC.has(k)) { seenC.add(k); uniqCap.push(i); } }
  if (uniqCap.length >= 4) {
    for (const img of uniqCap.slice(0, 4)) {
      const wrong = shuffle(uniqCap.filter(o => o !== img), rng).slice(0, 3).map(o => short(o.description, 110));
      const { options, answer } = choiceOptions(short(img.description, 110), wrong, rng);
      out.image_caption.push({ template: 'image_caption', type: 'choice', factIds: ['cap:' + img.file], quality: 0.8,
        prompt: `Какая подпись относится к этому изображению из статьи «${topic}»?`, context: '', media: mediaOf(img), options, answer,
        explanation: `Описание файла на Wikimedia Commons: «${img.description}».`, sources: [imageSource(img, m.title, m.url)] });
    }
  }

  for (const k of Object.keys(out)) out[k].sort((a, b) => b.quality - a.quality);
  return out;
}

/**
 * Сборка пяти опросников. Число вопросов каждого шаблона внутри опросника распределяется
 * пропорционально весам шаблонов (метод д'Ондта), шаблоны с весом ниже порога исключаются.
 * @returns {{quizzes:object[], allocation:object[], excluded:string[]}}
 */
export function assembleQuizzes(candidates, { weights = {}, excludeBelow = 0.35, size = 8, minSize = 3, themes = QUIZ_THEMES } = {}) {
  const usedCand = new Set();
  const usedFacts = new Set();
  const w = t => (weights[t] ?? 1);
  const excluded = Object.keys(TEMPLATES).filter(t => w(t) < excludeBelow);
  const cursor = {};
  const keyOf = c => c.template + '|' + c.factIds.join(',') + '|' + (c.context || c.prompt);

  function take(t, strict) {
    const list = candidates[t] || [];
    for (const c of list) {
      const k = keyOf(c);
      if (usedCand.has(k)) continue;
      if (strict && c.factIds.some(f => usedFacts.has(f))) continue;
      usedCand.add(k); c.factIds.forEach(f => usedFacts.add(f));
      cursor[t] = (cursor[t] || 0) + 1;
      return c;
    }
    return null;
  }
  const hasAvail = t => (candidates[t] || []).some(c => !usedCand.has(keyOf(c)));

  const quizzes = [];
  const allocation = [];
  for (const theme of themes) {
    let pool = theme.templates.filter(t => hasAvail(t));
    let active = pool.filter(t => w(t) >= excludeBelow);
    const notes = [];
    if (!active.length && pool.length) { active = pool; notes.push('Все шаблоны темы ниже порога веса — использованы как есть.'); }
    const counts = {};
    const questions = [];
    const blocked = new Set();
    while (questions.length < size) {
      let best = null, bestScore = -1;
      for (const t of active) {
        if (blocked.has(t)) continue;
        const s = w(t) / (1 + (counts[t] || 0));
        if (s > bestScore) { best = t; bestScore = s; }
      }
      if (!best) break;
      const c = take(best, true) || take(best, false);
      if (!c) { blocked.add(best); continue; }
      counts[best] = (counts[best] || 0) + 1;
      questions.push(c);
    }
    if (questions.length < minSize) {
      const extra = [...(theme.fallback || []), ...Object.keys(TEMPLATES)].filter(t => !excluded.includes(t));
      for (const t of extra) {
        while (questions.length < minSize) {
          const c = take(t, false);
          if (!c) break;
          counts[t] = (counts[t] || 0) + 1;
          questions.push(c);
          notes.push(`Не хватило материала для темы — добавлен вопрос шаблона «${TEMPLATES[t].label}».`);
        }
      }
    }
    questions.sort((a, b) => TEMPLATES[a.template].prior - TEMPLATES[b.template].prior);
    quizzes.push({ theme: theme.key, title: theme.title, emoji: theme.emoji, description: theme.description, questions });
    allocation.push({ theme: theme.key, title: theme.title, counts, notes });
  }
  return { quizzes, allocation, excluded };
}
