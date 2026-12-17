import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { extractFacts } from '../lib/facts.js';
import { buildCandidates, assembleQuizzes, yearDistractors, numberDistractors, rngFrom, TEMPLATES } from '../lib/generator.js';
import { validateQuestion, mediaUrlsOf } from '../lib/pipeline.js';

const sample = JSON.parse(fs.readFileSync(new URL('../data/sample/materials.json', import.meta.url), 'utf8'));

test('дистракторы годов: три разных, не совпадают с ответом', () => {
  const d = yearDistractors(1909, [1908, 1910, 1912, 1850], rngFrom('x'));
  assert.equal(d.length, 3);
  assert.equal(new Set(d).size, 3);
  assert.ok(!d.includes(1909));
  assert.ok(!d.includes(1850), 'слишком далёкий год не берём');
});

test('дистракторы чисел сохраняют формат', () => {
  const d = numberDistractors(12406, '12 406', rngFrom('y'));
  assert.equal(d.length, 3);
  for (const x of d) assert.match(x, /^\d{1,3}(\u00a0\d{3})*$/);
});

test('офлайн-пример: 5 опросников, ≥2 механики, есть медиа, все вопросы валидны и со ссылками на источник', () => {
  const { facts } = extractFacts(sample);
  const cands = buildCandidates(sample, facts);
  const { quizzes } = assembleQuizzes(cands, {});
  assert.equal(quizzes.length, 5);
  const all = quizzes.flatMap(q => q.questions);
  const mechanics = new Set(all.map(q => TEMPLATES[q.template].mechanic));
  assert.ok(mechanics.size >= 2);
  assert.ok(all.some(q => mediaUrlsOf(q).length > 0), 'есть вопросы с картинками');
  for (const q of quizzes) assert.ok(q.questions.length >= 3, `${q.title}: мало вопросов`);
  for (const q of all) {
    assert.deepEqual(validateQuestion(q, sample.extract), [], `${q.template}: ${q.context || q.prompt}`);
    assert.ok(q.sources.every(s => s.url));
  }
  // темы различаются по составу шаблонов
  const sigs = quizzes.map(q => [...new Set(q.questions.map(x => x.template))].sort().join(','));
  assert.equal(new Set(sigs).size, 5);
});

test('генерация детерминирована', () => {
  const { facts } = extractFacts(sample);
  const a = assembleQuizzes(buildCandidates(sample, facts), {});
  const b = assembleQuizzes(buildCandidates(sample, facts), {});
  assert.deepEqual(a.quizzes.map(q => q.questions.map(x => x.context + x.answer)), b.quizzes.map(q => q.questions.map(x => x.context + x.answer)));
});

test('веса шаблонов меняют состав: шаблон ниже порога исключается, сниженный — реже', () => {
  const { facts } = extractFacts(sample);
  const base = assembleQuizzes(buildCandidates(sample, facts), {});
  const count = (r, t) => r.quizzes.flatMap(q => q.questions).filter(q => q.template === t).length;
  const lowered = assembleQuizzes(buildCandidates(sample, facts), { weights: { typein_year: 0.5 } });
  assert.ok(count(lowered, 'typein_year') < count(base, 'typein_year'));
  const excluded = assembleQuizzes(buildCandidates(sample, facts), { weights: { typein_year: 0.2 }, excludeBelow: 0.35 });
  assert.equal(count(excluded, 'typein_year'), 0);
  assert.ok(excluded.excluded.includes('typein_year'));
});
