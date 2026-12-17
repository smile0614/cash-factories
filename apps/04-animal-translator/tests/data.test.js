// Целостность базы знаний: каждое правило опирается на существующие признаки, контексты и источники.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSeed } from '../lib/db.js';
import { compileVocabulary } from '../lib/parser.js';
import { normalizeDoi } from '../lib/crossref.js';

const SEED = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const seed = readSeed(SEED);
const feat = Object.fromEntries(seed.vocabulary.features.map(f => [f.id, f]));
const src = Object.fromEntries(seed.sources.map(s => [s.id, s]));
const ctx = Object.fromEntries(seed.contexts.map(c => [c.id, c]));

test('не меньше трёх видов, у каждого есть правила и источники', () => {
  assert.ok(seed.species.length >= 3);
  for (const sp of seed.species) {
    const rules = seed.rules.filter(r => r.species === sp.id);
    const sources = seed.sources.filter(s => s.species === sp.id);
    assert.ok(rules.length >= 6, `${sp.id}: мало правил (${rules.length})`);
    assert.ok(sources.length >= 5, `${sp.id}: мало источников (${sources.length})`);
  }
});

test('идентификаторы уникальны', () => {
  for (const list of [seed.rules, seed.sources, seed.vocabulary.features, seed.contexts, seed.species]) {
    const ids = list.map(x => x.id);
    assert.equal(new Set(ids).size, ids.length);
  }
  const dois = seed.sources.map(s => s.doi.toLowerCase());
  assert.equal(new Set(dois).size, dois.length, 'дублируются DOI');
});

test('каждый источник: корректный DOI, метаданные Crossref, своё резюме и ограничения', () => {
  for (const s of seed.sources) {
    assert.ok(normalizeDoi(s.doi), `${s.id}: DOI`);
    assert.ok(s.title && s.authors?.length && s.year && s.journal, `${s.id}: нет метаданных (запустите verify-sources --fill)`);
    assert.ok(s.summary?.length > 40, `${s.id}: summary`);
    assert.ok(s.limitations?.length > 20, `${s.id}: limitations`);
    assert.equal(s.verified?.by, 'Crossref', `${s.id}: не помечен как проверенный`);
  }
});

test('правила ссылаются на существующие признаки своего вида, контексты и источники', () => {
  for (const r of seed.rules) {
    assert.ok(['strong', 'moderate', 'weak'].includes(r.evidence), r.id);
    assert.ok(r.key.length >= 1, `${r.id}: нет ключевых признаков`);
    assert.ok((r.minKeys || 1) <= r.key.length, `${r.id}: minKeys больше числа ключевых признаков`);
    for (const f of [...r.key, ...r.supporting, ...r.contra]) {
      assert.ok(feat[f], `${r.id}: неизвестный признак ${f}`);
      assert.ok(feat[f].species.includes(r.species), `${r.id}: признак ${f} не описан для вида ${r.species}`);
    }
    const sp = seed.species.find(s => s.id === r.species);
    for (const [c, factor] of Object.entries(r.contexts)) {
      assert.ok(ctx[c], `${r.id}: неизвестный контекст ${c}`);
      assert.ok(sp.contexts.includes(c), `${r.id}: контекст ${c} не входит в список вида`);
      assert.ok(factor >= 0.5 && factor <= 1.3, `${r.id}: множитель контекста ${factor} вне 0.5–1.3`);
    }
    assert.ok(r.sources.length >= 1, `${r.id}: без источников`);
    for (const l of r.sources) {
      assert.ok(src[l.id], `${r.id}: нет источника ${l.id}`);
      assert.equal(src[l.id].species, r.species, `${r.id}: источник ${l.id} про другой вид`);
      assert.ok(l.claim?.length > 15, `${r.id}/${l.id}: не указано, что подтверждает источник`);
    }
  }
});

test('сильные данные — только при нескольких источниках', () => {
  for (const r of seed.rules.filter(x => x.evidence === 'strong')) assert.ok(r.sources.length >= 2, r.id);
});

test('ключевые слова словаря компилируются в регулярные выражения', () => {
  assert.doesNotThrow(() => compileVocabulary({ features: seed.vocabulary.features, contexts: seed.contexts, groupWords: seed.vocabulary.groupWords }));
});

test('отчёт verify-sources: все источники подтверждены', () => {
  const rep = JSON.parse(fs.readFileSync(path.join(SEED, 'sources-verification.json'), 'utf8'));
  assert.equal(rep.total, seed.sources.length);
  assert.equal(rep.failed, 0);
});
