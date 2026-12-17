// Текстовые помощники: нормализация, поиск по основам слов, выбор шаблонов, обращение на «ты/вы».

/** Нижний регистр, ё → е, схлопнутые пробелы. */
export const norm = (s) => String(s ?? '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();

const L = '\\p{L}';
/**
 * Регулярка «слово начинается с …» с учётом кириллицы (\b в JS не работает с кириллицей).
 * Шаблон — фрагмент регулярного выражения; совпадение должно начинаться на границе слова.
 */
export function stemRe(pattern, flags = 'u') {
  return new RegExp(`(?<![${L}])(?:${pattern})`, flags);
}
/** Целое слово/фраза: границы слева и справа. */
export function wordRe(pattern, flags = 'u') {
  return new RegExp(`(?<![${L}])(?:${pattern})(?![${L}])`, flags);
}
export function hasStem(text, patterns) {
  return patterns.some((p) => stemRe(p).test(text));
}
export function hasWord(text, patterns) {
  return patterns.some((p) => wordRe(p).test(text));
}

export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const round2 = (x) => Math.round(x * 100) / 100;
export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Детерминированный генератор (mulberry32) — для воспроизводимых тестов. */
export function makeRng(seed = Date.now()) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Выбрать вариант, избегая недавно использованных (recent — массив ключей, мутируется).
 * @template T
 * @param {T[]} arr
 * @param {() => number} rng
 * @param {{recent?: string[], key?: string}} [o]
 * @returns {T}
 */
export function pick(arr, rng = Math.random, { recent, key = '' } = {}) {
  if (!arr || !arr.length) return undefined;
  let pool = arr.map((v, i) => i);
  if (recent) {
    const fresh = pool.filter((i) => !recent.includes(`${key}#${i}`));
    if (fresh.length) pool = fresh;
  }
  const i = pool[Math.floor(rng() * pool.length) % pool.length];
  if (recent) {
    recent.push(`${key}#${i}`);
    if (recent.length > 60) recent.splice(0, recent.length - 60);
  }
  return arr[i];
}

/**
 * Обращение: в шаблонах пишем {ты|вы}, {тебе|вам}, {расскажи|расскажите}.
 * formal=true выбирает правую часть. Конструкции без «|» не трогаем.
 */
export function addr(s, formal) {
  return String(s).replace(/\{([^{}|]*)\|([^{}]*)\}/g, (_, a, b) => (formal ? b : a));
}

/** Разбить на предложения (с сохранением знаков). */
export function splitSentences(s) {
  // конец предложения — знак препинания, затем пробел и заглавная буква/кавычка/цифра/эмодзи («Фонтанка.ру» не режем)
  // эмодзи после точки остаётся с предыдущим предложением
  return String(s).split(/(?<=[.!?…][»")]?(?:\s\p{Extended_Pictographic}\uFE0F?)?)\s+(?=[«"(A-ZА-ЯЁ0-9])/u).map((x) => x.trim()).filter(Boolean);
}

export function countSentences(s) {
  return splitSentences(s).length;
}

/** Обрезать фразу пользователя для цитирования: без хвостовой пунктуации, не длиннее n слов. */
export function clipPhrase(s, maxWords = 6) {
  const words = String(s).replace(/[.!?…;:]+.*$/s, '').split(/\s+/).filter(Boolean);
  return words.slice(0, maxWords).join(' ').replace(/[,—-]+$/, '').trim();
}

const PROPER = /^(Лёш|Леш|Даш|Нин|Тимур|Корик|Корректор|Петербург|Питер|Петроград|Нев|Вар|Эрмитаж|Москв|Мы с |Новосибирск|Сименон|Мегрэ)/u;
/** Строчная первая буква, если это не имя собственное. */
export function lowerFirst(s) {
  if (!s || PROPER.test(s)) return s;
  return s[0].toLowerCase() + s.slice(1);
}
export const quote = (v) => (/^«/.test(String(v)) ? String(v) : `«${v}»`);
/** Первое предложение текста. */
export function firstSentence(s) { return splitSentences(s)[0] || s; }

export function plural(n, one, few, many) {
  const n10 = n % 10, n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return one;
  if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return few;
  return many;
}

/** Короткий id. */
export function uid(prefix = '') {
  return prefix + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
}

/** Простой стабильный хеш строки (для id новостей). */
export function hash(s) {
  let h = 2166136261;
  for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

/** Час и день недели в часовом поясе персонажа. */
export function localParts(ts, timeZone = 'Europe/Moscow') {
  const f = new Intl.DateTimeFormat('ru-RU', { timeZone, hour: 'numeric', hourCycle: 'h23', weekday: 'short' });
  const parts = Object.fromEntries(f.formatToParts(new Date(ts)).map((p) => [p.type, p.value]));
  return { hour: Number(parts.hour), weekday: parts.weekday };
}

export function dayPhase(hour) {
  if (hour >= 5 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 18) return 'day';
  if (hour >= 18 && hour < 23) return 'evening';
  return 'night';
}
