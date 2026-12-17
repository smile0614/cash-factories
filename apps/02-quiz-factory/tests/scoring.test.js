import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreAnswer, orderScore, pointsFor, normalizeText } from '../lib/scoring.js';

test('выбор ответа: 1 или 0', () => {
  const q = { type: 'choice', answer: 'b' };
  assert.equal(scoreAnswer(q, { optionId: 'b' }).score, 1);
  assert.equal(scoreAnswer(q, { optionId: 'a' }).score, 0);
  assert.equal(scoreAnswer(q, {}).score, 0);
});

test('хронология: частичный балл по парам', () => {
  assert.equal(orderScore(['a', 'b', 'c', 'd'], ['a', 'b', 'c', 'd']), 1);
  assert.equal(orderScore(['a', 'b', 'c', 'd'], ['d', 'c', 'b', 'a']), 0);
  assert.equal(orderScore(['a', 'b', 'c', 'd'], ['b', 'a', 'c', 'd']), 5 / 6);
  const r = scoreAnswer({ type: 'order', answer: ['a', 'b', 'c'] }, { order: ['a', 'c', 'b'] });
  assert.equal(r.partial, true);
});

test('сопоставление: доля верных пар', () => {
  const q = { type: 'match', answer: { a: 't1', b: 't2', c: 't3', d: 't4' } };
  assert.equal(scoreAnswer(q, { pairs: { a: 't1', b: 't2', c: 't4', d: 't3' } }).score, 0.5);
});

test('ввод года: точно — 1, ошибка на год — 0.5, иначе 0', () => {
  const q = { type: 'typein', answer: { accepted: ['1909'], numeric: true, tolerance: 1 } };
  assert.equal(scoreAnswer(q, { text: ' 1909 ' }).score, 1);
  assert.equal(scoreAnswer(q, { text: '1910' }).score, 0.5);
  assert.equal(scoreAnswer(q, { text: '1915' }).score, 0);
  assert.equal(scoreAnswer(q, { text: '' }).score, 0);
});

test('текстовый ввод нормализуется', () => {
  assert.equal(normalizeText('  «Ёлка»!  '), 'елка');
  assert.equal(scoreAnswer({ type: 'typein', answer: { accepted: ['Рига'] } }, { text: 'рига' }).score, 1);
});

test('очки зависят от сложности', () => {
  assert.equal(pointsFor(1, 900), 100);
  assert.equal(pointsFor(1, 1000), 125);
  assert.equal(pointsFor(0.5, 1200), 75);
});
