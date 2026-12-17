// Сквозные сценарии на настоящей SQLite во временном каталоге; Crossref подменён (тесты без сети).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createService } from '../lib/service.js';

const SEED = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'animal-translator-'));

const fakeWorks = {
  '10.1016/j.cub.2019.08.036': { DOI: '10.1016/j.cub.2019.08.036', title: ['Attachment bonds between domestic cats and humans'], author: [{ family: 'Vitale', given: 'Kristyn R.' }], issued: { 'date-parts': [[2019]] }, 'container-title': ['Current Biology'] },
  '10.1000/unrelated': { DOI: '10.1000/unrelated', title: ['A study of soil bacteria'], author: [{ family: 'Doe', given: 'J.' }], issued: { 'date-parts': [[2020]] }, 'container-title': ['Soil Journal'] },
  '10.1000/cats2': { DOI: '10.1000/cats2', title: ['Another feline study'], author: [{ family: 'Roe', given: 'R.' }], issued: { 'date-parts': [[2021]] }, 'container-title': ['J'] },
  '10.1000/cats3': { DOI: '10.1000/cats3', title: ['Third cat study'], author: [{ family: 'Poe', given: 'P.' }], issued: { 'date-parts': [[2022]] }, 'container-title': ['J'] },
};
const fetchImpl = async url => {
  const doi = decodeURIComponent(url.split('/works/')[1]);
  const w = fakeWorks[doi];
  return w ? new Response(JSON.stringify({ message: w }), { status: 200 }) : new Response('{}', { status: 404 });
};

let svc = createService({ dataDir: tmp, seedDir: SEED, fetchImpl });
after(() => { svc.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const situation = { species: 'cat', text: 'Медленно моргает, когда я её глажу' };

test('первый запуск заполняет базу из JSON', () => {
  const b = svc.bootstrap();
  assert.equal(b.species.length, 4);
  assert.ok(b.species.every(s => s.ruleCount > 0 && s.sourceCount > 0));
  assert.equal(b.verification.failed, 0);
});

test('трактовка сохраняется в истории запросов', () => {
  const r = svc.interpret(situation);
  assert.equal(r.status, 'ok');
  assert.equal(r.top.rule.sources[0].id, 'humphrey2020');
  assert.equal(svc.bootstrap().summary.queries.total, 1);
});

test('отзыв меняет вес, пишет журнал «до → после» и сохраняется после перезапуска', () => {
  const res = svc.feedback({ ...situation, ruleId: 'cat.slow_blink', verdict: 'fit' });
  assert.equal(res.changes[0].before, 1);
  assert.equal(res.changes[0].after, 1.04);
  assert.ok(res.confidence.after > res.confidence.before);
  const log = svc.adaptationState().log;
  assert.equal(log[0].kind, 'feedback');
  assert.match(log.map(l => l.reason).join(' '), /подходит/);

  svc.close();
  svc = createService({ dataDir: tmp, seedDir: SEED, fetchImpl });
  const st = svc.adaptationState();
  assert.equal(st.rules.find(r => r.id === 'cat.slow_blink').weight, 1.04);
  assert.equal(svc.interpret(situation).top.breakdown.adaptation.weight, 1.04);
});

test('отзыв к правилу другого вида или к несвязанному правилу отклоняется', () => {
  assert.throws(() => svc.feedback({ ...situation, ruleId: 'dog.play_bow', verdict: 'fit' }), /другому виду/);
  assert.throws(() => svc.feedback({ ...situation, ruleId: 'cat.pain', verdict: 'fit' }), /не связано/);
  assert.throws(() => svc.feedback({ ...situation, ruleId: 'cat.slow_blink', verdict: 'maybe' }), /verdict/);
});

test('источник: проверка DOI, усиление с лимитом, без упоминания вида — без усиления', async () => {
  await assert.rejects(svc.addSource({ ruleId: 'cat.tail_up', doi: 'не doi', claim: 'какое-то утверждение' }), /корректный DOI/);
  await assert.rejects(svc.addSource({ ruleId: 'cat.tail_up', doi: '10.1000/missing', claim: 'какое-то утверждение' }), /не найден/);

  const a = await svc.addSource({ ruleId: 'cat.tail_up', doi: 'https://doi.org/10.1016/j.cub.2019.08.036', claim: 'Кошки привязываются к людям' });
  assert.equal(a.bonus, 0.05);
  await assert.rejects(svc.addSource({ ruleId: 'cat.tail_up', doi: '10.1016/j.cub.2019.08.036', claim: 'Повтор того же DOI' }), /уже привязан/);

  const u = await svc.addSource({ ruleId: 'cat.tail_up', doi: '10.1000/unrelated', claim: 'Источник не про кошек' });
  assert.equal(u.bonus, 0);

  await svc.addSource({ ruleId: 'cat.tail_up', doi: '10.1000/cats2', claim: 'Второй источник про кошек' });
  const c3 = await svc.addSource({ ruleId: 'cat.tail_up', doi: '10.1000/cats3', claim: 'Третий источник про кошек' });
  assert.equal(c3.bonus, 0, 'лимит +0.10 уже исчерпан');
  assert.equal(c3.sourceBonus.after, 0.1);

  const r = svc.interpret({ species: 'cat', features: ['tail_up'] });
  assert.equal(r.top.breakdown.adaptation.sourceBonus, 0.1);
  assert.ok(r.top.rule.sources.some(s => s.linkOrigin === 'user'));
  assert.equal(r.top.rule.evidence, 'moderate', 'уровень доказательности не меняется');

  // отвязка пересчитывает бонус
  svc.removeSource('cat.tail_up', a.sourceId);
  assert.equal(svc.store.adaptation().bonus['cat.tail_up'], 0.1); // cats2 + cats3 по 0.05
});

test('сброс адаптации: веса и источники исходные, отзывы в архиве, журнал сохранён', () => {
  const r = svc.reset({ mode: 'weights' });
  assert.ok(r.counts.weights >= 1);
  const st = svc.adaptationState();
  assert.equal(st.rules.filter(x => x.changed).length, 0);
  assert.equal(st.summary.userSources, 0);
  assert.ok(st.summary.feedback.archived >= 1);
  assert.equal(st.log[0].kind, 'reset');
  assert.ok(st.log.length > 1, 'журнал до сброса сохранён');
  assert.equal(svc.interpret(situation).top.breakdown.adaptation.factor, 1);
});

test('полный сброс очищает историю', () => {
  svc.reset({ mode: 'all' });
  const st = svc.adaptationState();
  assert.equal(st.summary.feedback.archived, 0);
  assert.equal(st.summary.queries.total, 0);
  assert.equal(st.log.length, 1);
});
