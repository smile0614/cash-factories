import { test } from 'node:test';
import assert from 'node:assert/strict';
import { horoscopeFor, affirmationFor, TAROT, tarotDraw, MAX_REDRAWS, rollDie, addRoll, MAX_ROLLS, seededRandom } from '../public/lib/fun.js';

test('гороскоп детерминирован для знака и даты и зависит от них', () => {
  const a = horoscopeFor('leo', '2026-12-17');
  assert.deepEqual(horoscopeFor('leo', '2026-12-17'), a);
  assert.equal(a.text.length, 4);
  assert.ok(a.ratings.every(r => r.value >= 1 && r.value <= 5));
  const variants = new Set(['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'].map(d => horoscopeFor('leo', d).text.join()));
  assert.ok(variants.size >= 3, 'разные дни дают разные тексты');
  assert.notDeepEqual(horoscopeFor('virgo', '2026-12-17').text, a.text);
  assert.throws(() => horoscopeFor('dragon', '2026-12-17'));
});

test('установка дня детерминирована', () => {
  assert.equal(affirmationFor('2026-12-17', 'leo'), affirmationFor('2026-12-17', 'leo'));
});

test('22 старших аркана с прямым и перевёрнутым значением', () => {
  assert.equal(TAROT.length, 22);
  assert.ok(TAROT.every((c, i) => c.id === i && c.upright && c.reversed && c.name));
});

test('Таро: карта закрепляется за днём, перетягивание ограничено и пишется в историю', () => {
  const rand = seededRandom(42);
  let { tarot, entry } = tarotDraw({}, '2026-12-17', { rand, now: 1 });
  assert.ok(TAROT[entry.cardId]);
  assert.throws(() => tarotDraw(tarot, '2026-12-17', { rand }), /уже вытянута/);
  assert.throws(() => tarotDraw({}, '2026-12-17', { rand, redraw: true }), /Сначала/);
  const first = entry.cardId;
  ({ tarot, entry } = tarotDraw(tarot, '2026-12-17', { rand, now: 2, redraw: true }));
  assert.notEqual(entry.cardId, first, 'перетянутая карта отличается от текущей');
  assert.equal(entry.redraws, 1);
  assert.equal(entry.history[0].cardId, first);
  for (let i = 1; i < MAX_REDRAWS; i++) ({ tarot } = tarotDraw(tarot, '2026-12-17', { rand, redraw: true }));
  assert.throws(() => tarotDraw(tarot, '2026-12-17', { rand, redraw: true }), /Лимит/);
  assert.equal(tarot['2026-12-17'].history.length, MAX_REDRAWS);
  assert.ok(tarotDraw(tarot, '2026-12-18', { rand }).entry, 'другой день — своя карта');
});

test('кубик: значения в диапазоне, все грани выпадают, история ограничена', () => {
  const rand = seededRandom('dice');
  for (const sides of [4, 6, 8, 10, 12, 20]) {
    const seen = new Set();
    for (let i = 0; i < 2000; i++) {
      const v = rollDie(sides, rand);
      assert.ok(v >= 1 && v <= sides);
      seen.add(v);
    }
    assert.equal(seen.size, sides);
  }
  assert.throws(() => rollDie(7));
  let rolls = [];
  for (let i = 0; i < 40; i++) rolls = addRoll(rolls, { value: 1, sides: 6, at: i });
  assert.equal(rolls.length, MAX_ROLLS);
  assert.equal(rolls[0].at, 39, 'новые броски сверху');
});

test('кубик с настоящим случаем (crypto) работает', () => {
  const v = rollDie(20);
  assert.ok(v >= 1 && v <= 20);
});
