import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateBirthDate, calcAge, westernZodiac, chineseZodiac, validateKeyword } from '../public/lib/profile.js';

const today = new Date(2026, 11, 17, 12); // 17 декабря 2026

test('дата рождения: корректные форматы', () => {
  assert.deepEqual(validateBirthDate('1990-05-04', today), { ok: true, value: '1990-05-04' });
  assert.deepEqual(validateBirthDate('04.05.1990', today), { ok: true, value: '1990-05-04' });
  assert.equal(validateBirthDate('2026-12-17', today).ok, true, 'сегодняшняя дата допустима');
  assert.equal(validateBirthDate('2000-02-29', today).ok, true, '29 февраля високосного года');
});

test('дата рождения: ошибки с понятным текстом', () => {
  assert.match(validateBirthDate('', today).error, /Укажите/);
  assert.match(validateBirthDate('2026-12-18', today).error, /будущем/);
  assert.match(validateBirthDate('1899-12-31', today).error, /1900/);
  assert.match(validateBirthDate('31.02.2001', today).error, /не существует/);
  assert.match(validateBirthDate('2001-02-29', today).error, /не существует/);
  assert.match(validateBirthDate('2001-13-01', today).error, /Месяца/);
  assert.match(validateBirthDate('вчера', today).error, /распознать/);
});

test('возраст: до, в день и после дня рождения', () => {
  assert.equal(calcAge('1990-12-18', '2026-12-17').years, 35);
  const b = calcAge('1990-12-17', '2026-12-17');
  assert.equal(b.years, 36);
  assert.equal(b.isBirthday, true);
  assert.equal(b.daysToBirthday, 0);
  const a = calcAge('1990-12-16', '2026-12-17');
  assert.equal(a.years, 36);
  assert.equal(a.nextBirthday, '2027-12-16');
  assert.equal(a.daysToBirthday, 364);
  assert.equal(calcAge('2026-12-17', '2026-12-17').years, 0);
});

test('возраст: родившиеся 29 февраля празднуют 28-го в невисокосный год', () => {
  assert.equal(calcAge('2000-02-29', '2027-02-27').years, 26);
  const r = calcAge('2000-02-29', '2027-02-28');
  assert.equal(r.years, 27);
  assert.equal(r.isBirthday, true);
  assert.equal(calcAge('2000-02-29', '2028-02-29').isBirthday, true);
});

test('знак зодиака на границах', () => {
  const cases = { '2000-03-20': 'pisces', '2000-03-21': 'aries', '2000-12-21': 'sagittarius', '2000-12-22': 'capricorn', '2001-01-19': 'capricorn', '2001-01-20': 'aquarius', '2000-07-23': 'leo', '2000-02-18': 'aquarius', '2000-02-19': 'pisces' };
  for (const [d, id] of Object.entries(cases)) assert.equal(westernZodiac(d).id, id, d);
});

test('восточный календарь', () => {
  assert.equal(chineseZodiac('2024-06-01').animal, 'Дракон');
  assert.equal(chineseZodiac('2024-06-01').element, 'дерево');
  assert.equal(chineseZodiac('1900-06-01').animal, 'Крыса');
  const jan = chineseZodiac('2024-01-15');
  assert.equal(jan.uncertain, true);
  assert.equal(jan.alt, 'Кролик');
});

test('свои ключевые слова', () => {
  assert.deepEqual(validateKeyword('  Шахматы ', []), { ok: true, value: 'шахматы' });
  assert.equal(validateKeyword('ёж', []).value, 'еж');
  assert.equal(validateKeyword('a', []).ok, false);
  assert.equal(validateKeyword('шахматы', ['шахматы']).ok, false);
  assert.equal(validateKeyword('!!!', []).ok, false);
});
