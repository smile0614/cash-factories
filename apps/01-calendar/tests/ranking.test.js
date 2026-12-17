import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankItems, scoreItem, learnWeights, applyVote, applyOpen, votesMap, itemKeywords, textHasKeyword, topDifference, DEFAULT_PARAMS } from '../public/lib/ranking.js';

const NOW = Date.parse('2026-12-17T12:00:00Z');
const h = (hours) => new Date(NOW - hours * 3600e3).toISOString();
const items = [
  { id: 'sport1', title: 'Сборная выиграла матч чемпионата', topics: ['sport'], sourceId: 'champ', source: 'Чемпионат', published: h(1) },
  { id: 'sci1', title: 'Учёные нашли новый вид динозавров', topics: ['science'], sourceId: 'n1', source: 'N+1', published: h(5) },
  { id: 'sci2', title: 'Телескоп увидел далёкую галактику', topics: ['science', 'tech'], sourceId: 'ns', source: 'Naked Science', published: h(2) },
  { id: 'pol1', title: 'Парламент принял закон о бюджете', topics: ['politics', 'economy'], sourceId: 'tass', source: 'ТАСС', published: h(0.5) },
  { id: 'kzn', title: 'В Казани открыли новую станцию метро', topics: ['society'], sourceId: 'tass', source: 'ТАСС', published: h(3) },
];
const ctx = (over = {}) => ({ interests: [], keywords: [], city: '', weights: learnWeights([]), adaptive: true, now: NOW, ...over });

test('без интересов порядок определяет свежесть', () => {
  assert.deepEqual(rankItems(items, ctx()).map(i => i.id), ['pol1', 'sport1', 'sci2', 'kzn', 'sci1']);
});

test('свежесть убывает вдвое за период полураспада', () => {
  const f0 = scoreItem({ ...items[0], published: h(0) }, ctx()).score;
  const f8 = scoreItem({ ...items[0], published: h(DEFAULT_PARAMS.freshHalfLifeH) }, ctx()).score;
  assert.equal(f0, DEFAULT_PARAMS.freshMax);
  assert.equal(f8, DEFAULT_PARAMS.freshMax / 2);
});

test('интересы поднимают свои темы и это видно в объяснении', () => {
  const r = rankItems(items, ctx({ interests: ['science'] }));
  assert.deepEqual(r.slice(0, 2).map(i => i.id), ['sci2', 'sci1']);
  const part = r[0].parts.find(p => p.kind === 'interest');
  assert.equal(part.value, DEFAULT_PARAMS.interestPrimary);
  assert.match(part.label, /Наука/);
  const sec = scoreItem(items[2], ctx({ interests: ['tech'] })).parts.find(p => p.kind === 'interest');
  assert.equal(sec.value, DEFAULT_PARAMS.interestSecondary, 'дополнительная тема даёт меньший бонус');
});

test('свои слова и город', () => {
  assert.equal(textHasKeyword('В Казани открыли метро', 'казань'), true);
  assert.equal(textHasKeyword('Ракета стартовала', 'рак'), false, 'короткое слово — только целиком');
  assert.equal(textHasKeyword('диагностика рака', 'рак'), false);
  assert.equal(textHasKeyword('новый рак кожи', 'рак'), true);
  assert.equal(textHasKeyword('Матч ЦСКА', 'цска'), true);
  const s = scoreItem(items[4], ctx({ city: 'Казань' }));
  assert.ok(s.parts.some(p => p.kind === 'city' && p.value === DEFAULT_PARAMS.city));
  const k = scoreItem(items[1], ctx({ keywords: ['динозавр', 'учёные'] }));
  assert.equal(k.parts.find(p => p.kind === 'keyword').value, DEFAULT_PARAMS.customKeywordMax);
});

test('«интересно» повышает вес темы, источника и слов — и поднимает похожие новости', () => {
  const before = rankItems(items, ctx());
  const { signals } = applyVote([], items[1], 'up', NOW); // Наука, N+1
  const W = learnWeights(signals);
  assert.equal(W.topics.science.w, DEFAULT_PARAMS.topicStep);
  assert.equal(W.sources.n1.w, DEFAULT_PARAMS.sourceStep);
  assert.ok(Object.keys(W.keywords).length > 0);
  const after = rankItems(items, ctx({ weights: W }));
  assert.ok(after.findIndex(i => i.id === 'sci2') < before.findIndex(i => i.id === 'sci2'), 'другая научная новость поднялась');
  const why = after.find(i => i.id === 'sci2').parts.find(p => p.kind === 'topicWeight');
  assert.equal(why.value, DEFAULT_PARAMS.topicStep);
});

test('отметка: повтор снимает, другая кнопка заменяет', () => {
  let r = applyVote([], items[0], 'up', 1);
  assert.equal(r.action, 'added');
  r = applyVote(r.signals, items[0], 'down', 2);
  assert.equal(r.action, 'replaced');
  assert.deepEqual(votesMap(r.signals), { sport1: 'down' });
  assert.equal(learnWeights(r.signals).topics.sport.w, -DEFAULT_PARAMS.topicStep);
  r = applyVote(r.signals, items[0], 'down', 3);
  assert.equal(r.action, 'removed');
  assert.deepEqual(r.signals, []);
});

test('веса ограничены сверху и снизу', () => {
  let s = [];
  for (let i = 0; i < 20; i++) s = applyVote(s, { ...items[0], id: `x${i}` }, 'down', i).signals;
  const W = learnWeights(s);
  assert.equal(W.topics.sport.w, -DEFAULT_PARAMS.topicClamp);
  assert.equal(W.sources.champ.w, -DEFAULT_PARAMS.sourceClamp);
  assert.ok(Object.values(W.keywords).every(k => k.w >= -DEFAULT_PARAMS.keywordClamp));
  const sc = scoreItem(items[0], ctx({ weights: W }));
  assert.ok(sc.parts.find(p => p.kind === 'keywordWeight').value >= -DEFAULT_PARAMS.keywordsTotalClamp);
});

test('переход по ссылке — слабый сигнал, один раз на новость', () => {
  let s = applyOpen([], items[1], 1);
  s = applyOpen(s, items[1], 2);
  assert.equal(s.length, 1);
  assert.equal(learnWeights(s).topics.science.w, DEFAULT_PARAMS.topicStep * DEFAULT_PARAMS.openFactor);
});

test('выключенная адаптация игнорирует веса; сброс = пустой журнал', () => {
  const { signals } = applyVote([], items[0], 'up', 1);
  const W = learnWeights(signals);
  const on = scoreItem(items[0], ctx({ weights: W }));
  const off = scoreItem(items[0], ctx({ weights: W, adaptive: false }));
  assert.ok(on.score > off.score);
  assert.ok(!off.parts.some(p => p.kind.endsWith('Weight')));
  assert.deepEqual(learnWeights([]), { topics: {}, sources: {}, keywords: {} });
});

test('ключевые слова заголовка без стоп-слов и чисел', () => {
  const k = itemKeywords('В 2026 году учёные заявили о новом открытии динозавров').map(x => x.w);
  assert.ok(!k.includes('году') && !k.includes('2026') && !k.includes('заявили'));
  assert.ok(k.includes('динозавров'));
});

test('topDifference показывает, что изменилось в первой десятке', () => {
  const a = [{ id: 1 }, { id: 2 }, { id: 3 }];
  const b = [{ id: 1 }, { id: 3 }, { id: 4 }];
  assert.deepEqual(topDifference(a, b, 2).map(x => x.id), [2]);
});
