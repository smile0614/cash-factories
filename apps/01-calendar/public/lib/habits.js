// Привычки и отметки. Отметки хранятся по дням: checks['2026-12-17'] = { habitId: timestamp }.
import { addDays, diffDays } from './dates.js';

export const MAX_HABITS = 20;
export const HABIT_EMOJI = ['✅', '💧', '🚶', '📚', '🧘', '🏃', '🥗', '😴', '🎸', '🧹', '💊', '🌱', '✍️', '🇬🇧'];

export function validateHabitName(name, habits = [], excludeId = null) {
  const n = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (!n) return { ok: false, error: 'Введите название привычки.' };
  if (n.length > 40) return { ok: false, error: 'Название длиннее 40 символов.' };
  if (habits.some(h => h.id !== excludeId && h.name.toLowerCase() === n.toLowerCase())) return { ok: false, error: 'Такая привычка уже есть.' };
  if (!excludeId && habits.length >= MAX_HABITS) return { ok: false, error: `Не больше ${MAX_HABITS} привычек.` };
  return { ok: true, value: n };
}

export function createHabit(name, emoji, createdAt, id) {
  return { id: id || `h${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name, emoji: emoji || '✅', createdAt };
}

/** Отмечать можно только сегодня и прошлые дни. */
export function canMark(date, today) { return date <= today; }

export function isDone(checks, date, habitId) { return Boolean(checks[date]?.[habitId]); }

/** Переключить отметку. Возвращает новый объект checks (исходный не меняется). */
export function toggleCheck(checks, date, habitId, today, now = Date.now()) {
  if (!canMark(date, today)) throw new Error('Нельзя отметить будущий день');
  const day = { ...(checks[date] || {}) };
  if (day[habitId]) delete day[habitId]; else day[habitId] = now;
  const next = { ...checks };
  if (Object.keys(day).length) next[date] = day; else delete next[date];
  return next;
}

/** Удалить все отметки привычки. */
export function removeHabitChecks(checks, habitId) {
  const next = {};
  for (const [date, day] of Object.entries(checks)) {
    const { [habitId]: _, ...rest } = day;
    if (Object.keys(rest).length) next[date] = rest;
  }
  return next;
}

/**
 * Текущая серия на дату end: если end отмечен — считаем от него, иначе от предыдущего дня
 * (серия ещё не прервана, сегодня можно успеть отметить).
 */
export function currentStreak(checks, habitId, end) {
  let d = isDone(checks, end, habitId) ? end : addDays(end, -1);
  const includesEnd = d === end;
  let n = 0;
  while (isDone(checks, d, habitId)) { n++; d = addDays(d, -1); }
  return { length: n, includesEnd };
}

/** Лучшая серия за всё время. */
export function bestStreak(checks, habitId) {
  const dates = Object.keys(checks).filter(d => checks[d][habitId]).sort();
  let best = 0, cur = 0, prev = null;
  for (const d of dates) {
    cur = prev && diffDays(prev, d) === 1 ? cur + 1 : 1;
    best = Math.max(best, cur);
    prev = d;
  }
  return best;
}

export function totalDone(checks, habitId) {
  return Object.values(checks).filter(day => day[habitId]).length;
}

/** Последние n дней, заканчивая end: [{date, done, beforeCreated, future}] */
export function history(checks, habit, end, n, today) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const date = addDays(end, -i);
    out.push({ date, done: isDone(checks, date, habit.id), beforeCreated: date < habit.createdAt, future: today ? date > today : false });
  }
  return out;
}

/** Доля выполненных дней за n дней до end (дни до создания привычки и будущие не учитываются). */
export function completionRate(checks, habit, end, n, today) {
  const days = history(checks, habit, end, n, today).filter(d => !d.beforeCreated && !d.future);
  if (!days.length) return null;
  return days.filter(d => d.done).length / days.length;
}

/** Сколько привычек выполнено в день. Учитываются привычки, созданные не позже этого дня или уже отмеченные. */
export function dayProgress(checks, habits, date) {
  const relevant = habits.filter(h => h.createdAt <= date || isDone(checks, date, h.id));
  return { done: relevant.filter(h => isDone(checks, date, h.id)).length, total: relevant.length };
}
