// Ранжирование новостей и адаптация по действиям пользователя.
//
// Итоговый балл новости = интересы профиля + свои слова/город + выученные веса (темы, источники, слова) + свежесть.
// Выученные веса НЕ хранятся отдельно: они каждый раз вычисляются из журнала сигналов (отметки и переходы).
// Поэтому любую отметку можно отменить, а сброс адаптации = очистка журнала.
import { tokenize, TOPIC_BY_ID, topicLabel } from './topics.js';

export const DEFAULT_PARAMS = Object.freeze({
  interestPrimary: 3,      // основная тема новости входит в интересы
  interestSecondary: 1.5,  // в интересы входит только дополнительная тема
  customKeyword: 2,        // за каждое своё ключевое слово в заголовке/описании
  customKeywordMax: 4,     // потолок за свои слова
  city: 1.5,               // упоминание города из профиля
  topicStep: 0.5,          // шаг веса темы за «интересно»/«не интересно» (доп. темы — половина шага)
  sourceStep: 0.3,         // шаг веса источника
  keywordStep: 0.2,        // шаг веса слова из заголовка
  keywordsPerMark: 5,      // сколько слов заголовка учитывать за одну отметку
  openFactor: 0.2,         // переход по ссылке = 0.2 от «интересно»
  topicClamp: 3,           // вес темы ограничен ±3
  sourceClamp: 2,          // вес источника ограничен ±2
  keywordClamp: 1,         // вес одного слова ограничен ±1
  keywordsTotalClamp: 2,   // вклад всех слов в одну новость ограничен ±2
  freshMax: 1.5,           // бонус только что вышедшей новости
  freshHalfLifeH: 8,       // каждые 8 часов бонус свежести уменьшается вдвое
});

export const PARAM_INFO = [
  ['interestPrimary', 'Основная тема новости — в ваших интересах'],
  ['interestSecondary', 'В интересах только дополнительная тема'],
  ['customKeyword', 'Своё ключевое слово найдено (за каждое)'],
  ['customKeywordMax', 'Максимум за свои слова'],
  ['city', 'Упомянут ваш город'],
  ['topicStep', 'Шаг веса темы за отметку'],
  ['sourceStep', 'Шаг веса источника за отметку'],
  ['keywordStep', 'Шаг веса слова за отметку'],
  ['openFactor', 'Переход по ссылке (доля от «интересно»)'],
  ['topicClamp', 'Граница веса темы (±)'],
  ['sourceClamp', 'Граница веса источника (±)'],
  ['keywordClamp', 'Граница веса слова (±)'],
  ['keywordsTotalClamp', 'Граница вклада слов в одну новость (±)'],
  ['freshMax', 'Бонус свежести (только что вышла)'],
  ['freshHalfLifeH', 'Период полураспада свежести, ч'],
];

const STOP = new Set(('такие такой такая такое таких таким свои своим своими всем всеми чего чему кого кому нему ними него неё нее сказал сказала считает рассказали объяснил объяснила назван могут стали будут будет более самый самая самые самых много мало этот этом эта эти этой этого этих были было будет будут более после перед через также который которые которых которая которого когда может могут если чтобы свой своих своей своем только теперь года году годы время россии россия заявил заявила заявили сообщил сообщила сообщили рассказал рассказала назвал назвала назвали стало стал стала стали новый новая новые новых новое против около менее почти всех всего весь между млрд тысяч человек день дней одна один одно очень снова пока уже ещё еще можно нужно нельзя будто хочет хотят решил решила решили получил получила получили начал начала начали стоит заявление проект сегодня завтра вчера появился появилась появились впервые ряде из-за под над при для что как это так где все его ее её они она оно мы вы with from that this have after over about into will says said their than what more first last been were being amid could would should years year'
).split(/\s+/));

/** Грубая основа слова: отбрасываем окончание, чтобы «сетчатки» и «сетчатку» совпали. */
export function stem(word) {
  if (word.length > 7) return word.slice(0, 6);
  if (word.length >= 5) return word.slice(0, word.length - 1);
  return word;
}

/** Ключевые слова заголовка для обучения: до n значимых слов (≥ 4 букв, не стоп-слова, не числа). */
export function itemKeywords(title, n = DEFAULT_PARAMS.keywordsPerMark) {
  const seen = new Set();
  const out = [];
  for (const w of tokenize(title)) {
    if (w.length < 4 || STOP.has(w) || /^\d+$/.test(w) || w.includes('-')) continue;
    const s = stem(w);
    if (seen.has(s)) continue;
    seen.add(s);
    out.push({ s, w });
    if (out.length >= n) break;
  }
  return out;
}

const clamp = (v, lim) => Math.max(-lim, Math.min(lim, v));
const round = (v) => Math.round(v * 100) / 100;

/** Последний голос по каждой новости: { itemId: 'up'|'down' } */
export function votesMap(signals) {
  const m = {};
  for (const s of signals) if (s.type === 'up' || s.type === 'down') m[s.itemId] = s.type;
  return m;
}

/**
 * Применить отметку. Повторное нажатие той же кнопки отменяет отметку; другая кнопка — заменяет.
 * @returns {{signals:any[], action:'added'|'removed'|'replaced', signal?:any}}
 */
export function applyVote(signals, item, vote, now = Date.now()) {
  const prev = signals.find(s => (s.type === 'up' || s.type === 'down') && s.itemId === item.id);
  const rest = signals.filter(s => s !== prev);
  if (prev && prev.type === vote) return { signals: rest, action: 'removed', signal: prev };
  const signal = makeSignal(vote, item, now);
  return { signals: [...rest, signal], action: prev ? 'replaced' : 'added', signal };
}

/** Переход по ссылке — слабый положительный сигнал, учитывается один раз на новость. */
export function applyOpen(signals, item, now = Date.now()) {
  if (signals.some(s => s.type === 'open' && s.itemId === item.id)) return signals;
  return [...signals, makeSignal('open', item, now)];
}

function makeSignal(type, item, now) {
  return {
    id: `${type}-${item.id}-${now}`,
    type,
    itemId: item.id,
    title: item.title,
    source: item.sourceId,
    sourceName: item.source,
    topics: (item.topics || []).slice(0, 3),
    keywords: itemKeywords(item.title),
    at: now,
  };
}

/** Журнал хранит не больше max сигналов (старые вытесняются). */
export function trimSignals(signals, max = 400) {
  return signals.length > max ? signals.slice(signals.length - max) : signals;
}

/**
 * Вычислить веса из журнала сигналов. Каждый шаг ограничивается границей (clamp) сразу,
 * поэтому порядок сигналов важен так же, как при «живом» обучении.
 */
export function learnWeights(signals, params = DEFAULT_PARAMS) {
  const W = { topics: {}, sources: {}, keywords: {} };
  const bump = (map, key, delta, lim, s, label) => {
    const e = map[key] || (map[key] = { w: 0, up: 0, down: 0, open: 0, label: label ?? key, titles: [] });
    e.w = round(clamp(e.w + delta, lim));
    e[s.type] += 1;
    if (s.type !== 'open' && e.titles.length < 5) e.titles.push(s.title);
  };
  const ordered = [...signals].sort((a, b) => a.at - b.at);
  for (const s of ordered) {
    const sign = s.type === 'up' ? 1 : s.type === 'down' ? -1 : s.type === 'open' ? params.openFactor : 0;
    if (!sign) continue;
    (s.topics || []).forEach((t, i) => bump(W.topics, t, params.topicStep * (i === 0 ? 1 : 0.5) * sign, params.topicClamp, s, topicLabel(t)));
    if (s.source) bump(W.sources, s.source, params.sourceStep * sign, params.sourceClamp, s, s.sourceName);
    (s.keywords || []).slice(0, params.keywordsPerMark).forEach(k => bump(W.keywords, k.s, params.keywordStep * sign, params.keywordClamp, s, k.w));
  }
  return W;
}

/** Изменения весов, которые даст один сигнал (для подсказки после отметки). */
export function describeSignalEffect(signal, params = DEFAULT_PARAMS) {
  const sign = signal.type === 'up' ? 1 : signal.type === 'down' ? -1 : params.openFactor;
  const fmt = (v) => (v > 0 ? '+' : '−') + Math.abs(round(v));
  const out = [];
  (signal.topics || []).forEach((t, i) => out.push(`тема «${topicLabel(t)}» ${fmt(params.topicStep * (i === 0 ? 1 : 0.5) * sign)}`));
  if (signal.source) out.push(`источник «${signal.sourceName}» ${fmt(params.sourceStep * sign)}`);
  const kw = (signal.keywords || []).map(k => k.w);
  if (kw.length) out.push(`слова ${kw.map(w => `«${w}»`).join(', ')} ${fmt(params.keywordStep * sign)}`);
  return out;
}

function normalizeText(s) { return String(s || '').toLowerCase().replace(/ё/g, 'е'); }

/** Найдено ли своё слово/фраза: короткие слова — целиком, длинные — по основе (начало слова). */
export function textHasKeyword(text, kw) {
  const t = normalizeText(text);
  const k = normalizeText(kw).trim();
  if (!k) return false;
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = k.includes(' ') || k.length <= 4 ? `${esc(k)}(?![\\p{L}\\p{N}])` : esc(stem(k));
  return new RegExp(`(?<![\\p{L}\\p{N}])${pattern}`, 'u').test(t);
}

/**
 * Балл новости и его составляющие.
 * @param {{id:string,title:string,description?:string,topics:string[],sourceId:string,source:string,published?:string}} item
 * @param {{interests:string[], keywords:string[], city?:string, weights:any, adaptive:boolean, now:number, params?:any}} ctx
 */
export function scoreItem(item, ctx) {
  const p = ctx.params || DEFAULT_PARAMS;
  const parts = [];
  const topics = item.topics || [];
  const interests = new Set(ctx.interests || []);
  if (topics[0] && interests.has(topics[0])) {
    parts.push({ kind: 'interest', label: `тема «${topicLabel(topics[0])}»: ваш интерес`, value: p.interestPrimary });
  } else {
    const sec = topics.slice(1).find(t => interests.has(t));
    if (sec) parts.push({ kind: 'interest', label: `доп. тема «${topicLabel(sec)}»: ваш интерес`, value: p.interestSecondary });
  }
  const text = `${item.title} ${item.description || ''}`;
  const kwHits = (ctx.keywords || []).filter(k => textHasKeyword(text, k));
  if (kwHits.length) {
    parts.push({ kind: 'keyword', label: `ваши слова ${kwHits.map(k => `«${k}»`).join(', ')}`, value: Math.min(p.customKeywordMax, kwHits.length * p.customKeyword) });
  }
  if (ctx.city && textHasKeyword(text, ctx.city)) parts.push({ kind: 'city', label: `ваш город «${ctx.city}»`, value: p.city });

  if (ctx.adaptive && ctx.weights) {
    const W = ctx.weights;
    let tSum = 0;
    const tNames = [];
    topics.forEach((t, i) => {
      const w = W.topics[t]?.w || 0;
      if (!w) return;
      tSum += i === 0 ? w : w / 2;
      tNames.push(topicLabel(t));
    });
    tSum = round(clamp(tSum, p.topicClamp));
    if (tSum) parts.push({ kind: 'topicWeight', label: `тема ${tNames.map(n => `«${n}»`).join(', ')} по вашим отметкам`, value: tSum });
    const sw = W.sources[item.sourceId]?.w || 0;
    if (sw) parts.push({ kind: 'sourceWeight', label: `источник «${item.source}» по вашим отметкам`, value: sw });
    let kSum = 0;
    const kNames = [];
    for (const k of itemKeywords(item.title, 12)) {
      const w = W.keywords[k.s]?.w || 0;
      if (w) { kSum += w; kNames.push(k.w); }
    }
    kSum = round(clamp(kSum, p.keywordsTotalClamp));
    if (kSum) parts.push({ kind: 'keywordWeight', label: `слова ${kNames.slice(0, 3).map(w => `«${w}»`).join(', ')} по отметкам`, value: kSum });
  }

  if (item.published) {
    const ageH = Math.max(0, (ctx.now - Date.parse(item.published)) / 3.6e6);
    const f = round(p.freshMax * Math.pow(0.5, ageH / p.freshHalfLifeH));
    if (f >= 0.05) parts.push({ kind: 'fresh', label: 'свежесть', value: f });
  }
  const score = round(parts.reduce((a, x) => a + x.value, 0));
  return { score, parts };
}

/** Отсортировать новости по баллу (при равенстве — более свежие выше). */
export function rankItems(items, ctx) {
  return items
    .map(it => ({ ...it, ...scoreItem(it, ctx) }))
    .sort((a, b) => b.score - a.score || (Date.parse(b.published || 0) || 0) - (Date.parse(a.published || 0) || 0));
}

/** Какие новости из первых n списка a отсутствуют в первых n списка b. */
export function topDifference(a, b, n = 10) {
  const bIds = new Set(b.slice(0, n).map(x => x.id));
  return a.slice(0, n).filter(x => !bIds.has(x.id));
}

export function formatValue(v) {
  const r = round(v);
  return (r > 0 ? '+' : r < 0 ? '−' : '') + String(Math.abs(r)).replace('.', ',');
}

export { TOPIC_BY_ID };
