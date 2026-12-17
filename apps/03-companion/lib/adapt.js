// Адаптация стиля общения: ограниченные параметры + веса тем, изменяемые явной и неявной обратной связью.
// Ядро личности (биография, ценности, мнения, ирония, готовность спорить) сюда не входит и не меняется.
import { clamp, round2 } from './text.js';

export const PARAMS = {
  verbosity: { label: 'Подробность ответов', def: 0.5, min: 0.15, max: 0.9, low: 'коротко', high: 'развёрнуто' },
  humor: { label: 'Юмор и ирония', def: 0.5, min: 0.2, max: 0.85, low: 'серьёзно', high: 'много шуток', note: 'ниже 0.2 не опускается: ирония — черта характера' },
  initiative: { label: 'Инициатива (сама поднимает темы)', def: 0.55, min: 0.15, max: 0.9, low: 'в основном отвечает', high: 'часто рассказывает сама' },
  questions: { label: 'Встречные вопросы', def: 0.5, min: 0.05, max: 0.85, low: 'почти не спрашивает', high: 'часто спрашивает' },
  emoji: { label: 'Эмодзи', def: 0.35, min: 0, max: 0.8, low: 'без эмодзи', high: 'часто' },
  formality: { label: 'Формальность (на «вы»)', def: 0, min: 0, max: 1, low: 'на «ты»', high: 'на «вы»' },
};

export const TOPICS = {
  life: { label: 'Её жизнь и друзья', def: 1 },
  work: { label: 'Мастерская и реставрация', def: 1 },
  books: { label: 'Книги и находки', def: 1 },
  city: { label: 'Петербург', def: 1 },
  swim: { label: 'Зимнее плавание', def: 1 },
  cat: { label: 'Кот Корик', def: 1 },
  news: { label: 'Новости', def: 1 },
  user: { label: 'Расспросы о собеседнике', def: 1 },
};
export const TOPIC_MIN = 0.3, TOPIC_MAX = 2.0;

export const LOCKED_CORE = [
  'биография, город, профессия и друзья',
  'ценности и мнения — продолжает спорить, если не согласна',
  'честное «не знаю» вместо выдумки',
  'ирония не опускается ниже 0.2',
  'осторожная эмпатия: не утверждает, что знает чувства собеседника',
];

export function defaultAdaptation() {
  return {
    params: Object.fromEntries(Object.entries(PARAMS).map(([k, p]) => [k, p.def])),
    topics: Object.fromEntries(Object.entries(TOPICS).map(([k, p]) => [k, p.def])),
    log: [],
    signals: { feedbackUp: 0, feedbackDown: 0, commands: 0, implicit: 0, userMessages: 0, avgLen: 0 },
    recentLens: [],
  };
}

function setParam(ad, key, value, signal, reason, now) {
  const p = PARAMS[key];
  const from = ad.params[key];
  const to = round2(clamp(value, p.min, p.max));
  if (Math.abs(to - from) < 0.005) {
    if (value !== from) ad.log.push({ at: now, signal, param: key, label: p.label, from, to: from, reason: `${reason} — уже на границе (${p.min}…${p.max})`, bounded: true });
    return null;
  }
  ad.params[key] = to;
  const entry = { at: now, signal, param: key, label: p.label, from, to, reason, bounded: to !== round2(value) };
  ad.log.push(entry);
  trim(ad);
  return entry;
}
function setTopic(ad, key, value, signal, reason, now) {
  if (!TOPICS[key]) return null;
  const from = ad.topics[key];
  const to = round2(clamp(value, TOPIC_MIN, TOPIC_MAX));
  if (Math.abs(to - from) < 0.005) return null;
  ad.topics[key] = to;
  const entry = { at: now, signal, param: `topic:${key}`, label: `Тема: ${TOPICS[key].label}`, from, to, reason, bounded: to !== round2(value) };
  ad.log.push(entry);
  trim(ad);
  return entry;
}
function trim(ad) { if (ad.log.length > 120) ad.log.splice(0, ad.log.length - 120); }

const CMD = {
  shorter: [['verbosity', -0.2, 'попросили «короче»']],
  longer: [['verbosity', +0.2, 'попросили «подробнее»']],
  fewer_questions: [['questions', -0.25, 'попросили меньше вопросов']],
  more_questions: [['questions', +0.2, 'попросили спрашивать больше']],
  no_emoji: [['emoji', -1, 'попросили без эмодзи']],
  more_emoji: [['emoji', +0.25, 'попросили больше эмодзи']],
  more_humor: [['humor', +0.2, 'попросили больше юмора']],
  less_humor: [['humor', -0.2, 'попросили серьёзнее']],
  formal: [['formality', +1, 'попросили обращаться на «вы»']],
  informal: [['formality', -1, 'предложили перейти на «ты»']],
  less_initiative: [['initiative', -0.2, 'попросили меньше рассказывать о себе']],
  more_initiative: [['initiative', +0.2, 'попросили больше рассказывать о себе']],
};

/** Явные команды из текста. */
export function applyCommands(ad, commands, now) {
  const changes = [];
  for (const c of commands) {
    for (const [k, d, why] of CMD[c] || []) {
      const e = setParam(ad, k, ad.params[k] + d, 'команда в чате', why, now);
      if (e) changes.push(e);
      else changes.push({ param: k, label: PARAMS[k].label, from: ad.params[k], to: ad.params[k], reason: why, bounded: true, signal: 'команда в чате' });
    }
    ad.signals.commands++;
  }
  return changes;
}

/**
 * 👍/👎 на сообщение персонажа. Сдвигаем параметры в сторону (или против) признаков этого сообщения.
 * meta: { topic, length: 'short'|'medium'|'long', hasQuestion, hasJoke, emojiCount, initiated }
 */
export function applyFeedback(ad, meta, value, now) {
  const sign = value === 'up' ? 1 : -1;
  const sig = value === 'up' ? '👍 на сообщение' : '👎 на сообщение';
  const changes = [];
  const push = (e) => e && changes.push(e);
  if (value === 'up') ad.signals.feedbackUp++; else ad.signals.feedbackDown++;
  if (meta.topic && TOPICS[meta.topic]) push(setTopic(ad, meta.topic, ad.topics[meta.topic] + sign * 0.2, sig, `${sign > 0 ? 'понравился' : 'не понравился'} ответ на тему «${TOPICS[meta.topic].label}»`, now));
  if (meta.length === 'long') push(setParam(ad, 'verbosity', ad.params.verbosity + sign * 0.06, sig, `${sign > 0 ? 'понравился' : 'не понравился'} длинный ответ`, now));
  if (meta.length === 'short') push(setParam(ad, 'verbosity', ad.params.verbosity - sign * 0.06, sig, `${sign > 0 ? 'понравился' : 'не понравился'} короткий ответ`, now));
  if (meta.hasJoke) push(setParam(ad, 'humor', ad.params.humor + sign * 0.06, sig, `в ответе была шутка`, now));
  if (meta.emojiCount > 0) push(setParam(ad, 'emoji', ad.params.emoji + sign * 0.06, sig, `в ответе были эмодзи`, now));
  if (meta.initiated) push(setParam(ad, 'initiative', ad.params.initiative + sign * 0.06, sig, `Варя сама подняла тему`, now));
  if (meta.hasQuestion) push(setParam(ad, 'questions', ad.params.questions + sign * 0.04, sig, `в ответе был встречный вопрос`, now));
  return changes;
}

/**
 * Неявные сигналы после реплики пользователя:
 *  — длина реплик: устойчиво короткие → чуть короче отвечаем, длинные → подробнее;
 *  — вовлечённость в тему, которую подняла Варя: развёрнутый ответ → вес темы растёт, сухой — падает.
 */
export function applyImplicit(ad, { len, topics = [], prevAssistantMeta = null, isQuestion = false }, now) {
  const changes = [];
  const push = (e) => e && changes.push(e);
  ad.signals.userMessages++;
  ad.recentLens = [...(ad.recentLens || []), len].slice(-5);
  const avg = ad.recentLens.reduce((a, b) => a + b, 0) / ad.recentLens.length;
  ad.signals.avgLen = Math.round(avg);
  if (ad.recentLens.length >= 3 && ad.signals.userMessages % 3 === 0) {
    if (avg < 25) push(setParam(ad, 'verbosity', ad.params.verbosity - 0.04, 'неявный: длина реплик', `последние реплики короткие (в среднем ${Math.round(avg)} симв.)`, now));
    else if (avg > 160) push(setParam(ad, 'verbosity', ad.params.verbosity + 0.04, 'неявный: длина реплик', `последние реплики длинные (в среднем ${Math.round(avg)} симв.)`, now));
  }
  if (prevAssistantMeta?.initiated && prevAssistantMeta.topic && TOPICS[prevAssistantMeta.topic]) {
    const tk = prevAssistantMeta.topic;
    const engaged = topics.includes(tk) || isQuestion || len > 60;
    const ignored = len < 15 && !isQuestion && !topics.includes(tk);
    if (engaged) push(setTopic(ad, tk, ad.topics[tk] + 0.1, 'неявный: вовлечённость', `развёрнуто ответили на тему «${TOPICS[tk].label}», которую подняла Варя`, now));
    else if (ignored) push(setTopic(ad, tk, ad.topics[tk] - 0.08, 'неявный: вовлечённость', `тему «${TOPICS[tk].label}» поддержали сухо`, now));
  }
  // упоминание темы самим пользователем — небольшой плюс
  for (const tk of topics) if (TOPICS[tk] && tk !== prevAssistantMeta?.topic) push(setTopic(ad, tk, ad.topics[tk] + 0.04, 'неявный: темы собеседника', `собеседник сам заговорил о теме «${TOPICS[tk].label}»`, now));
  if (changes.length) ad.signals.implicit += changes.length;
  return changes;
}

export function effectiveStyle(ad, moodMod) {
  const out = {};
  for (const [k, p] of Object.entries(PARAMS)) {
    const base = ad.params[k];
    const mod = k === 'formality' ? 0 : (moodMod[k] || 0);
    out[k] = round2(clamp(base + mod, Math.max(0, p.min - 0.1), Math.min(1, p.max + 0.1)));
  }
  out.formal = ad.params.formality >= 0.5;
  out.maxSentences = Math.max(2, Math.round(1 + out.verbosity * 7));
  return out;
}

export function adaptationView(ad) {
  return {
    params: Object.entries(PARAMS).map(([k, p]) => ({ key: k, label: p.label, value: ad.params[k], def: p.def, min: p.min, max: p.max, low: p.low, high: p.high, note: p.note || null, changed: Math.abs(ad.params[k] - p.def) > 0.004 })),
    topics: Object.entries(TOPICS).map(([k, p]) => ({ key: k, label: p.label, value: ad.topics[k], def: p.def, min: TOPIC_MIN, max: TOPIC_MAX, changed: Math.abs(ad.topics[k] - p.def) > 0.004 })),
    log: ad.log.slice(-40).reverse(),
    signals: ad.signals,
    locked: LOCKED_CORE,
  };
}
