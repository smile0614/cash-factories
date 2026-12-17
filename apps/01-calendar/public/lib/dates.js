// Работа с датами в «календарном» виде: ключ дня — строка 'YYYY-MM-DD' в локальном времени.
// Модуль чистый (без DOM), используется и в браузере, и в node-тестах.

export const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
export const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
export const WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
export const WEEKDAYS = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];

export const pad = (n) => String(n).padStart(2, '0');

/** Date → 'YYYY-MM-DD' (локальная дата). */
export function ymd(d) {
  return `${String(d.getFullYear()).padStart(4, '0')}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Собрать Date из частей без «магии» двузначных годов (new Date(99,…) = 1999). null, если такой даты нет. */
export function makeDate(y, m, d) {
  if (![y, m, d].every(Number.isInteger)) return null;
  const dt = new Date(2000, 0, 1, 12, 0, 0);
  dt.setFullYear(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}

/** 'YYYY-MM-DD' → Date (полдень локального времени) или null. */
export function parseYmd(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s ?? ''));
  return m ? makeDate(+m[1], +m[2], +m[3]) : null;
}

export function isYmd(s) { return parseYmd(s) !== null; }

/** Номер дня по UTC — для разницы в днях без ошибок перехода на летнее время. */
function dayNumber(s) {
  const d = parseYmd(s);
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
}

export function diffDays(from, to) { return dayNumber(to) - dayNumber(from); }

export function addDays(s, n) {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

export function todayYmd(now = new Date()) { return ymd(now); }

/** Понедельник = 0 … воскресенье = 6 */
export function weekdayIndex(s) { return (parseYmd(s).getDay() + 6) % 7; }

/** Сетка месяца на 6 недель, неделя с понедельника. month: 0..11 */
export function monthGrid(year, month) {
  const first = makeDate(year, month + 1, 1);
  const shift = (first.getDay() + 6) % 7;
  const start = ymd(first);
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const date = addDays(start, i - shift);
    const d = parseYmd(date);
    cells.push({ date, day: d.getDate(), inMonth: d.getMonth() === month });
  }
  return cells;
}

export function dayOfYear(s) {
  const d = parseYmd(s);
  return diffDays(`${String(d.getFullYear()).padStart(4, '0')}-01-01`, s) + 1;
}

/** '17 декабря 2026' / с днём недели */
export function formatDay(s, { weekday = false, year = true } = {}) {
  const d = parseYmd(s);
  if (!d) return '';
  let out = `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
  if (year) out += ` ${d.getFullYear()}`;
  if (weekday) out = `${WEEKDAYS[weekdayIndex(s)]}, ${out}`;
  return out;
}

/** Русское склонение: plural(5, 'день', 'дня', 'дней') → 'дней' */
export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}

/** «сегодня», «вчера», «завтра», «через 3 дня», «5 дней назад» */
export function relativeDay(date, today) {
  const n = diffDays(today, date);
  if (n === 0) return 'сегодня';
  if (n === -1) return 'вчера';
  if (n === 1) return 'завтра';
  const abs = Math.abs(n);
  const w = `${abs} ${plural(abs, 'день', 'дня', 'дней')}`;
  return n > 0 ? `через ${w}` : `${w} назад`;
}

/** «5 мин назад», «3 ч назад», «вчера в 14:05», '12 декабря' — для новостей. */
export function timeAgo(iso, now = new Date()) {
  if (!iso) return 'без даты';
  const t = new Date(iso);
  if (isNaN(t)) return 'без даты';
  const min = Math.round((now - t) / 60000);
  if (min < 1) return 'только что';
  if (min < 60) return `${min} мин назад`;
  const h = Math.floor(min / 60);
  if (h < 24 && ymd(t) === ymd(now)) return `${h} ч назад`;
  const hm = `${pad(t.getHours())}:${pad(t.getMinutes())}`;
  if (diffDays(ymd(t), ymd(now)) === 1) return `вчера в ${hm}`;
  return `${t.getDate()} ${MONTHS_GEN[t.getMonth()]}, ${hm}`;
}
