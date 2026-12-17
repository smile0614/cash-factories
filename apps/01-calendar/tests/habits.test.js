import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toggleCheck, isDone, currentStreak, bestStreak, history, removeHabitChecks, dayProgress, validateHabitName, completionRate } from '../public/lib/habits.js';

const T = '2026-12-17';

function marks(id, dates) {
  let c = {};
  for (const d of dates) c = toggleCheck(c, d, id, T, 1);
  return c;
}

test('отметка относится к выбранному дню и переключается', () => {
  let c = toggleCheck({}, '2026-12-15', 'a', T);
  assert.equal(isDone(c, '2026-12-15', 'a'), true);
  assert.equal(isDone(c, T, 'a'), false, 'другие дни не затронуты');
  c = toggleCheck(c, '2026-12-15', 'a', T);
  assert.deepEqual(c, {}, 'повторное нажатие снимает отметку, пустые дни удаляются');
});

test('будущий день отметить нельзя', () => {
  assert.throws(() => toggleCheck({}, '2026-12-18', 'a', T), /будущий/);
});

test('исходный объект не меняется', () => {
  const c = marks('a', ['2026-12-16']);
  const copy = JSON.stringify(c);
  toggleCheck(c, '2026-12-16', 'b', T);
  assert.equal(JSON.stringify(c), copy);
});

test('серии: текущая (в т.ч. если сегодня ещё не отмечено) и лучшая', () => {
  const c = marks('a', ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-14', '2026-12-15', '2026-12-16']);
  assert.deepEqual(currentStreak(c, 'a', T), { length: 3, includesEnd: false });
  const c2 = toggleCheck(c, T, 'a', T);
  assert.deepEqual(currentStreak(c2, 'a', T), { length: 4, includesEnd: true });
  assert.equal(currentStreak(c, 'a', '2026-12-13').length, 3, 'на 13-е: 10–12 подряд');
  assert.equal(bestStreak(c, 'a'), 3);
  assert.equal(bestStreak(c2, 'a'), 4);
  assert.equal(currentStreak(c, 'b', T).length, 0);
});

test('история за N дней и процент выполнения', () => {
  const habit = { id: 'a', createdAt: '2026-12-14' };
  const c = marks('a', ['2026-12-14', '2026-12-16']);
  const h = history(c, habit, T, 5, T);
  assert.deepEqual(h.map(x => x.date), ['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17']);
  assert.deepEqual(h.map(x => x.done), [false, true, false, true, false]);
  assert.equal(h[0].beforeCreated, true);
  assert.equal(completionRate(c, habit, T, 5, T), 2 / 4);
  const f = history(c, habit, '2026-12-19', 3, T);
  assert.deepEqual(f.map(x => x.future), [false, true, true]);
});

test('удаление привычки удаляет её отметки, не трогая другие', () => {
  let c = marks('a', ['2026-12-16', T]);
  c = toggleCheck(c, T, 'b', T);
  const r = removeHabitChecks(c, 'a');
  assert.deepEqual(Object.keys(r), [T]);
  assert.equal(isDone(r, T, 'b'), true);
});

test('прогресс дня учитывает только существовавшие привычки', () => {
  const habits = [{ id: 'a', createdAt: '2026-12-01' }, { id: 'b', createdAt: T }];
  const c = marks('a', ['2026-12-16']);
  assert.deepEqual(dayProgress(c, habits, '2026-12-16'), { done: 1, total: 1 });
  assert.deepEqual(dayProgress(c, habits, T), { done: 0, total: 2 });
});

test('название привычки: пустое, длинное, дубликат', () => {
  const habits = [{ id: 'a', name: 'Прогулка' }];
  assert.equal(validateHabitName('  ', habits).ok, false);
  assert.equal(validateHabitName('x'.repeat(41), habits).ok, false);
  assert.equal(validateHabitName('прогулка', habits).ok, false);
  assert.equal(validateHabitName('Прогулка', habits, 'a').ok, true, 'переименование в то же имя');
  assert.deepEqual(validateHabitName('  Чтение   книг ', habits), { ok: true, value: 'Чтение книг' });
});
