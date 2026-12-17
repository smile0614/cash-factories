import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createPipeline, validateQuestion } from '../lib/pipeline.js';
import { defaultState } from '../lib/adapt.js';
import { explainPopularity, isQuizzableTitle } from '../lib/wiki.js';

const sample = JSON.parse(fs.readFileSync(new URL('../data/sample/materials.json', import.meta.url), 'utf8'));

function makePipeline({ mediaFails = false } = {}) {
  const saved = [];
  const p = createPipeline({
    loadMaterials: async () => sample,
    checkMedia: async () => { if (mediaFails) throw new Error('HTTP 503'); return true; },
    getAdaptation: () => defaultState(),
    saveResult: async job => { saved.push(job); return { quizIds: job.ctx.assembly.quizzes.map((_, i) => 'q' + i) }; },
    onUpdate: () => {},
  });
  return { p, saved };
}

test('конвейер проходит все 5 этапов', async () => {
  const { p, saved } = makePipeline();
  const job = p.newJob({ id: 'j1', topic: { sample: true } });
  await p.run(job);
  assert.equal(job.status, 'done');
  assert.deepEqual(job.stages.map(s => s.status), ['done', 'done', 'done', 'done', 'done']);
  assert.equal(saved.length, 1);
  assert.equal(job.result.quizIds.length, 5);
});

test('сбой этапа: видно, какой этап упал; повтор начинается с него', async () => {
  const { p } = makePipeline();
  const job = p.newJob({ id: 'j2', topic: { sample: true }, simulateFail: 'questions' });
  await p.run(job);
  assert.equal(job.status, 'failed');
  assert.equal(job.failedStage, 'questions');
  assert.match(job.error, /Построение вопросов/);
  assert.deepEqual(job.stages.map(s => s.status), ['done', 'done', 'failed', 'pending', 'pending']);
  const factsBefore = job.ctx.facts;
  p.retry(job);
  await p.run(job);
  assert.equal(job.status, 'done');
  assert.equal(job.ctx.facts, factsBefore, 'извлечённые факты переиспользованы');
  assert.equal(job.attempts, 2);
});

test('недоступные изображения — ошибка этапа «Загрузка медиа»', async () => {
  const { p } = makePipeline({ mediaFails: true });
  const job = p.newJob({ id: 'j3', topic: { sample: true } });
  await p.run(job);
  assert.equal(job.failedStage, 'media');
  assert.match(job.error, /изображений/);
});

test('validateQuestion ловит ошибки редактора', () => {
  const base = { prompt: 'Вопрос', type: 'choice', options: [{ id: 'a', text: '1' }, { id: 'b', text: '2' }], answer: 'a', sources: [{ kind: 'text', url: 'https://x', snippet: 's' }] };
  assert.deepEqual(validateQuestion(base), []);
  assert.ok(validateQuestion({ ...base, answer: 'z' }).length);
  assert.ok(validateQuestion({ ...base, options: [{ id: 'a', text: '1' }, { id: 'b', text: '1' }] }).length);
  assert.ok(validateQuestion({ ...base, sources: [] }).length);
});

test('популярность: всплеск, новичок в топе, стабильность', () => {
  const s = (vals, today) => [...vals.map((v, i) => ({ date: `2026120${i + 1}`, views: v, floor: 900 })), { date: '20261209', views: today, floor: null }];
  assert.equal(explainPopularity(s([1000, 1100, 900], 9000), 9000).kind, 'spike');
  assert.equal(explainPopularity(s([null, null, null], 20000), 20000).kind, 'new');
  assert.equal(explainPopularity(s([5000, 5200, 4800], 5100), 5100).kind, 'steady');
  assert.match(explainPopularity(s([null, 1000, 1000], 9000), 9000).why, /не менее/);
});

test('служебные страницы и списки не считаются темами', () => {
  for (const t of ['Заглавная_страница', 'Служебная:Поиск', 'Special:Search', 'Файл:X.png', 'Список_умерших_в_2026_году', '-']) assert.equal(isQuizzableTitle(t), false, t);
  assert.equal(isQuizzableTitle('Руссо-Балт'), true);
});
