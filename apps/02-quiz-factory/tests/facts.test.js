import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitSentences, findYears, findNumbers, findEntities, parseSections, extractFacts, blankOut, displayTitle } from '../lib/facts.js';

test('splitSentences не режет инициалы и сокращения', () => {
  const s = splitSentences('В 1908 году по решению М. В. Шидловского был создан отдел. Его возглавил И. А. Фрязиновский. Завод им. Ленина работал в г. Москве.');
  assert.equal(s.length, 3);
  assert.match(s[0], /Шидловского был создан отдел\.$/);
});

test('splitSentences чинит пропущенный пробел после точки', () => {
  const s = splitSentences('Выпущено около 500 машин за 7 лет.Осенью 1915 года завод эвакуировали.');
  assert.equal(s.length, 2);
});

test('findYears: год с контекстом, без диапазонов и скобок-перечней', () => {
  assert.deepEqual(findYears('В 1909 году начали производство.').map(y => y.value), [1909]);
  assert.deepEqual(findYears('Броневики выпускали в 1914—1919 годах.'), []);
  assert.deepEqual(findYears('Секретарь ЦК (1917), член Оргбюро.'), []);
  assert.deepEqual(findYears('In 1908, the company was founded.').map(y => y.value), [1908]);
  assert.deepEqual(findYears('Пробег длиной 1500 км прошёл успешно.'), []);
});

test('findNumbers: числа с единицами, без дат и порядковых', () => {
  const n = findNumbers('Модель стоила 7800 рублей, выпущено 12 406 экземпляров, награждён орденом 3-й степени 26 мая.');
  assert.deepEqual(n.map(x => x.value), [7800, 12406]);
});

test('findEntities учитывает падежи и пропускает саму тему', () => {
  const e = findEntities('Завод перевели из Риги в Москву, где работал Руссо-Балт.', ['Рига', 'Москва', 'Руссо-Балт'], 'Руссо-Балт');
  assert.deepEqual(e.map(x => x.value).sort(), ['Москва', 'Рига']);
});

test('displayTitle переставляет «Фамилия, Имя» и убирает уточнение', () => {
  assert.equal(displayTitle('Нагель, Андрей Платонович'), 'Андрей Платонович Нагель');
  assert.equal(displayTitle('Меркурий (планета)'), 'Меркурий');
});

test('parseSections помечает служебные разделы', () => {
  const s = parseSections('Вступление.\n\n== История ==\nТекст.\n== Примечания ==\n1. ref');
  assert.equal(s.find(x => x.heading === 'Примечания').skipped, true);
  assert.equal(s.find(x => x.heading === 'История').skipped, false);
});

test('extractFacts находит годы и числа, blankOut прячет значение', () => {
  const r = extractFacts({ title: 'Тест', extract: 'Компания основана в 1908 году в Риге. За первый год она выпустила 120 автомобилей и продала их по всей стране.\n== Примечания ==\nВ 1999 году — ссылка.', related: [] });
  const years = r.facts.filter(f => f.kind === 'year');
  assert.deepEqual(years.map(f => f.value), [1908]);
  assert.ok(r.facts.some(f => f.kind === 'number' && f.value === 120));
  assert.equal(blankOut(years[0]), 'Компания основана в ____ году в Риге.');
});
