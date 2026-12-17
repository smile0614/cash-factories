// Профиль: проверка даты рождения, возраст, знаки зодиака, ключевые слова.
import { makeDate, ymd, parseYmd, diffDays, MONTHS_GEN, plural } from './dates.js';

export const MIN_BIRTH_YEAR = 1900;

/**
 * Проверка даты рождения. Принимает 'YYYY-MM-DD' (из <input type=date>) и 'ДД.ММ.ГГГГ'.
 * @returns {{ok:true, value:string} | {ok:false, error:string}}
 */
export function validateBirthDate(input, today = new Date()) {
  const s = String(input ?? '').trim();
  if (!s) return { ok: false, error: 'Укажите дату рождения.' };
  let y, m, d;
  let mm;
  if ((mm = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) [y, m, d] = [+mm[1], +mm[2], +mm[3]];
  else if ((mm = /^(\d{1,2})[.\/](\d{1,2})[.\/](\d{4})$/.exec(s))) [d, m, y] = [+mm[1], +mm[2], +mm[3]];
  else return { ok: false, error: 'Не удалось распознать дату. Формат: ДД.ММ.ГГГГ.' };
  if (m < 1 || m > 12) return { ok: false, error: `Месяца с номером ${m} не существует.` };
  const date = makeDate(y, m, d);
  if (!date) return { ok: false, error: `Такой даты не существует: ${d} ${MONTHS_GEN[m - 1]} ${y}.` };
  if (y < MIN_BIRTH_YEAR) return { ok: false, error: `Год рождения не может быть раньше ${MIN_BIRTH_YEAR}.` };
  const value = ymd(date);
  if (value > ymd(today)) return { ok: false, error: 'Дата рождения не может быть в будущем.' };
  return { ok: true, value };
}

function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }

/** День рождения в указанном году; для 29 февраля в невисокосный год — 28 февраля. */
export function birthdayInYear(birth, year) {
  const b = parseYmd(birth);
  let m = b.getMonth() + 1, d = b.getDate();
  if (m === 2 && d === 29 && !isLeap(year)) d = 28;
  return ymd(makeDate(year, m, d));
}

/**
 * Возраст на дату today ('YYYY-MM-DD').
 * @returns {{years:number, daysLived:number, isBirthday:boolean, nextBirthday:string, daysToBirthday:number, nextAge:number}}
 */
export function calcAge(birth, today) {
  const t = parseYmd(today);
  const b = parseYmd(birth);
  const thisYear = birthdayInYear(birth, t.getFullYear());
  let years = t.getFullYear() - b.getFullYear();
  if (today < thisYear) years -= 1;
  const next = today <= thisYear ? thisYear : birthdayInYear(birth, t.getFullYear() + 1);
  return {
    years,
    daysLived: diffDays(birth, today),
    isBirthday: today === thisYear,
    nextBirthday: next,
    daysToBirthday: diffDays(today, next),
    nextAge: years + (today === thisYear ? 0 : 1),
  };
}

export function formatAge(years) { return `${years} ${plural(years, 'год', 'года', 'лет')}`; }

// Тропический зодиак, распространённые в русскоязычных источниках границы.
export const ZODIAC = [
  { id: 'capricorn', name: 'Козерог', symbol: '♑', element: 'earth', from: [12, 22], to: [1, 19] },
  { id: 'aquarius', name: 'Водолей', symbol: '♒', element: 'air', from: [1, 20], to: [2, 18] },
  { id: 'pisces', name: 'Рыбы', symbol: '♓', element: 'water', from: [2, 19], to: [3, 20] },
  { id: 'aries', name: 'Овен', symbol: '♈', element: 'fire', from: [3, 21], to: [4, 19] },
  { id: 'taurus', name: 'Телец', symbol: '♉', element: 'earth', from: [4, 20], to: [5, 20] },
  { id: 'gemini', name: 'Близнецы', symbol: '♊', element: 'air', from: [5, 21], to: [6, 20] },
  { id: 'cancer', name: 'Рак', symbol: '♋', element: 'water', from: [6, 21], to: [7, 22] },
  { id: 'leo', name: 'Лев', symbol: '♌', element: 'fire', from: [7, 23], to: [8, 22] },
  { id: 'virgo', name: 'Дева', symbol: '♍', element: 'earth', from: [8, 23], to: [9, 22] },
  { id: 'libra', name: 'Весы', symbol: '♎', element: 'air', from: [9, 23], to: [10, 22] },
  { id: 'scorpio', name: 'Скорпион', symbol: '♏', element: 'water', from: [10, 23], to: [11, 21] },
  { id: 'sagittarius', name: 'Стрелец', symbol: '♐', element: 'fire', from: [11, 22], to: [12, 21] },
];
export const ELEMENTS = { fire: 'огонь', earth: 'земля', air: 'воздух', water: 'вода' };

export function zodiacById(id) { return ZODIAC.find(z => z.id === id) || null; }

export function westernZodiac(date) {
  const d = parseYmd(date);
  if (!d) return null;
  const key = (d.getMonth() + 1) * 100 + d.getDate();
  for (const z of ZODIAC) {
    const from = z.from[0] * 100 + z.from[1], to = z.to[0] * 100 + z.to[1];
    if (from <= to ? key >= from && key <= to : key >= from || key <= to) return z;
  }
  return null;
}

export function zodiacRange(z) {
  return `${z.from[1]} ${MONTHS_GEN[z.from[0] - 1]} — ${z.to[1]} ${MONTHS_GEN[z.to[0] - 1]}`;
}

const CN_ANIMALS = ['Крыса', 'Бык', 'Тигр', 'Кролик', 'Дракон', 'Змея', 'Лошадь', 'Коза', 'Обезьяна', 'Петух', 'Собака', 'Свинья'];
const CN_EMOJI = ['🐀', '🐂', '🐅', '🐇', '🐉', '🐍', '🐎', '🐐', '🐒', '🐓', '🐕', '🐖'];
const CN_ELEMENTS = ['металл', 'металл', 'вода', 'вода', 'дерево', 'дерево', 'огонь', 'огонь', 'земля', 'земля'];

/**
 * Восточный (китайский) знак по году. Китайский Новый год «плавает» (21 января — 20 февраля),
 * поэтому для дат до 20 февраля возвращаем флаг uncertain и знак предыдущего года как альтернативу.
 */
export function chineseZodiac(date) {
  const d = parseYmd(date);
  if (!d) return null;
  const y = d.getFullYear();
  const idx = (n) => ((n - 1900) % 12 + 12) % 12;
  const res = { animal: CN_ANIMALS[idx(y)], emoji: CN_EMOJI[idx(y)], element: CN_ELEMENTS[((y % 10) + 10) % 10], uncertain: false, alt: null };
  const md = (d.getMonth() + 1) * 100 + d.getDate();
  if (md <= 220) { res.uncertain = true; res.alt = CN_ANIMALS[idx(y - 1)]; }
  return res;
}

export const MAX_KEYWORDS = 15;

/** Нормализация и проверка своего ключевого слова для новостей. */
export function validateKeyword(raw, existing = []) {
  const k = String(raw ?? '').trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
  if (k.length < 2) return { ok: false, error: 'Слово слишком короткое (минимум 2 символа).' };
  if (k.length > 30) return { ok: false, error: 'Слишком длинно (максимум 30 символов).' };
  if (!/[\p{L}\p{N}]/u.test(k)) return { ok: false, error: 'Нужны буквы или цифры.' };
  if (existing.includes(k)) return { ok: false, error: 'Такое слово уже есть.' };
  if (existing.length >= MAX_KEYWORDS) return { ok: false, error: `Не больше ${MAX_KEYWORDS} слов.` };
  return { ok: true, value: k };
}

export function greeting(now = new Date()) {
  const h = now.getHours();
  if (h < 5) return 'Доброй ночи';
  if (h < 12) return 'Доброе утро';
  if (h < 18) return 'Добрый день';
  return 'Добрый вечер';
}
