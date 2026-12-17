// Состояние приложения в localStorage: версия схемы, значения по умолчанию, безопасная миграция.
import { isYmd } from './dates.js';
import { TOPIC_BY_ID } from './topics.js';
import { TAROT, DICE_SIDES, MAX_ROLLS } from './fun.js';
import { ZODIAC } from './profile.js';

export const STORAGE_KEY = 'cf.01-calendar.state';
export const SCHEMA_VERSION = 1;

export function defaultState() {
  return {
    version: SCHEMA_VERSION,
    profile: { name: '', birthDate: '', city: '', interests: [], keywords: [] },
    habits: [],
    checks: {},
    tarot: {},
    dice: { sides: 6, rolls: [] },
    horoscope: { sign: '', opened: [] },
    news: { signals: [], adaptive: true, interestLog: [] },
  };
}

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const arr = (v) => (Array.isArray(v) ? v : []);

/**
 * Привести любые сохранённые данные к текущей схеме. Неизвестное/битое отбрасывается,
 * недостающее берётся из значений по умолчанию — приложение не падает на старых или испорченных данных.
 * Версия 0 (прототип без поля version) хранила отметки внутри привычек: habits[].done = ['YYYY-MM-DD', …].
 */
export function migrate(raw) {
  const def = defaultState();
  if (!isObj(raw)) return def;
  const out = def;

  const p = isObj(raw.profile) ? raw.profile : {};
  out.profile = {
    name: str(p.name, 60),
    birthDate: isYmd(p.birthDate) ? p.birthDate : '',
    city: str(p.city, 60),
    interests: [...new Set(arr(p.interests).filter(t => TOPIC_BY_ID[t]))],
    keywords: [...new Set(arr(p.keywords).filter(k => typeof k === 'string' && k.trim()).map(k => k.trim().toLowerCase().slice(0, 30)))].slice(0, 15),
  };

  const checks = {};
  for (const h of arr(raw.habits)) {
    if (!isObj(h) || typeof h.id !== 'string' || !str(h.name).trim()) continue;
    out.habits.push({ id: h.id, name: str(h.name, 40).trim(), emoji: str(h.emoji, 8) || '✅', createdAt: isYmd(h.createdAt) ? h.createdAt : '' });
    if (Array.isArray(h.done)) for (const d of h.done) if (isYmd(d)) (checks[d] ||= {})[h.id] = 1; // v0
  }
  const ids = new Set(out.habits.map(h => h.id));
  if (isObj(raw.checks)) {
    for (const [d, day] of Object.entries(raw.checks)) {
      if (!isYmd(d) || !isObj(day)) continue;
      for (const [id, v] of Object.entries(day)) if (ids.has(id) && v) (checks[d] ||= {})[id] = typeof v === 'number' ? v : 1;
    }
  }
  out.checks = checks;
  // Дата начала привычки — самая ранняя из даты создания и первой отметки.
  for (const h of out.habits) {
    const first = Object.keys(checks).filter(d => checks[d][h.id]).sort()[0];
    if (!h.createdAt || (first && first < h.createdAt)) h.createdAt = first || new Date().toISOString().slice(0, 10);
  }

  if (isObj(raw.tarot)) {
    const validCard = (c) => Number.isInteger(c?.cardId) && TAROT[c.cardId];
    for (const [d, e] of Object.entries(raw.tarot)) {
      if (!isYmd(d) || !validCard(e)) continue;
      out.tarot[d] = {
        cardId: e.cardId, reversed: Boolean(e.reversed), at: Number(e.at) || 0,
        redraws: Math.max(0, Math.min(9, Number(e.redraws) || 0)),
        history: arr(e.history).filter(validCard).map(x => ({ cardId: x.cardId, reversed: Boolean(x.reversed), at: Number(x.at) || 0 })),
      };
    }
  }

  if (isObj(raw.dice)) {
    out.dice.sides = DICE_SIDES.includes(raw.dice.sides) ? raw.dice.sides : 6;
    out.dice.rolls = arr(raw.dice.rolls)
      .filter(r => isObj(r) && DICE_SIDES.includes(r.sides) && Number.isInteger(r.value) && r.value >= 1 && r.value <= r.sides)
      .map(r => ({ value: r.value, sides: r.sides, at: Number(r.at) || 0, date: isYmd(r.date) ? r.date : '' }))
      .slice(0, MAX_ROLLS);
  }

  if (isObj(raw.horoscope)) {
    out.horoscope.sign = ZODIAC.some(z => z.id === raw.horoscope.sign) ? raw.horoscope.sign : '';
    out.horoscope.opened = arr(raw.horoscope.opened).filter(x => typeof x === 'string').slice(-120);
  }

  if (isObj(raw.news)) {
    out.news.adaptive = raw.news.adaptive !== false;
    out.news.signals = arr(raw.news.signals)
      .filter(s => isObj(s) && ['up', 'down', 'open'].includes(s.type) && typeof s.itemId === 'string')
      .map(s => ({
        id: str(s.id, 200) || `${s.type}-${s.itemId}-${s.at}`, type: s.type, itemId: s.itemId, title: str(s.title, 300),
        source: str(s.source, 60), sourceName: str(s.sourceName, 80), at: Number(s.at) || 0,
        topics: arr(s.topics).filter(t => TOPIC_BY_ID[t]).slice(0, 3),
        keywords: arr(s.keywords).filter(k => isObj(k) && typeof k.s === 'string').map(k => ({ s: k.s, w: str(k.w, 40) || k.s })).slice(0, 5),
      }))
      .slice(-400);
    out.news.interestLog = arr(raw.news.interestLog).filter(isObj).slice(-50);
  }
  return out;
}

export function loadState(storage = globalThis.localStorage) {
  let raw = null;
  try {
    raw = storage?.getItem(STORAGE_KEY);
    return { state: migrate(raw ? JSON.parse(raw) : null), error: null };
  } catch (e) {
    // Испорченную копию не теряем: откладываем под отдельным ключом.
    try { if (raw) storage.setItem(`${STORAGE_KEY}.corrupt`, raw); } catch { /* ignore */ }
    return { state: defaultState(), error: `Не удалось прочитать сохранённые данные (${e.message}). Копия сохранена под ключом ${STORAGE_KEY}.corrupt, начинаем с чистого листа.` };
  }
}

export function saveState(state, storage = globalThis.localStorage) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return null;
  } catch (e) {
    return `Не удалось сохранить данные: ${e.message}`;
  }
}
