import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expected, updateRatings, pickNext, adjustWeight, difficultyOf, suspicious, DEFAULT_PARAMS } from '../lib/adapt.js';

test('Эло: неверный ответ повышает рейтинг вопроса, верный — понижает', () => {
  const wrong = updateRatings(1000, 1000, 0);
  assert.ok(wrong.question > 1000 && wrong.player < 1000);
  const right = updateRatings(1000, 1000, 1);
  assert.ok(right.question < 1000 && right.player > 1000);
  assert.equal(expected(1000, 1000), 0.5);
});

test('после серии ошибок вопрос становится «сложным» (5 ответов, 1 верный)', () => {
  let rq = 1050;
  for (let i = 0; i < 5; i++) rq = updateRatings(1000, rq, i === 0 ? 1 : 0, DEFAULT_PARAMS).question;
  assert.equal(difficultyOf(rq).label, 'сложный');
});

test('выбор следующего вопроса: ближе всего к целевой вероятности', () => {
  const pool = [{ id: 'easy', rating: 800 }, { id: 'mid', rating: 1000 }, { id: 'hard', rating: 1300 }];
  assert.equal(pickNext(pool, [], 1100, 0.65).id, 'mid');
  assert.equal(pickNext(pool, [], 1500, 0.65).id, 'hard');
  assert.equal(pickNext(pool, ['mid'], 900, 0.65).id, 'easy');
  assert.equal(pickNext(pool, ['easy', 'mid', 'hard'], 1000), null);
});

test('веса шаблонов: отклонение уменьшает, есть границы', () => {
  assert.equal(adjustWeight(1, 'reject'), 0.8);
  assert.equal(adjustWeight(1, 'edit'), 0.9);
  assert.equal(adjustWeight(1, 'approve'), 1.03);
  let w = 1;
  for (let i = 0; i < 20; i++) w = adjustWeight(w, 'reject');
  assert.equal(w, DEFAULT_PARAMS.minWeight);
  assert.equal(adjustWeight(1.49, 'approve'), DEFAULT_PARAMS.maxWeight);
});

test('подозрительный вопрос — сигнал редактору, только после достаточного числа ответов', () => {
  assert.equal(suspicious({ attempts: 3, scoreSum: 0 }), null);
  assert.match(suspicious({ attempts: 6, scoreSum: 0 }), /проверьте/);
});
