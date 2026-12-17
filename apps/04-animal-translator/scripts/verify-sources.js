#!/usr/bin/env node
// Перепроверка всех источников базы знаний через Crossref.
//
//   node apps/04-animal-translator/scripts/verify-sources.js          — сверить data/sources.json с Crossref
//   node apps/04-animal-translator/scripts/verify-sources.js --fill   — (пере)записать метаданные из Crossref в sources.json
//
// Для каждого DOI сравниваются название, год, наличие первого автора и журнал.
// Итог сохраняется в data/sources-verification.json (его показывает интерфейс), код выхода 1 при расхождениях.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchCrossref, compareWithCrossref, normalizeDoi } from '../lib/crossref.js';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCES = path.join(APP, 'data', 'sources.json');
const REPORT = path.join(APP, 'data', 'sources-verification.json');
const fill = process.argv.includes('--fill');

const sources = JSON.parse(fs.readFileSync(SOURCES, 'utf8'));
const results = [];
let failed = 0;

for (const s of sources) {
  const doi = normalizeDoi(s.doi);
  if (!doi) { results.push({ id: s.id, doi: s.doi, ok: false, issues: ['некорректный DOI'] }); failed++; continue; }
  const r = await fetchCrossref(doi);
  if (!r.ok) {
    results.push({ id: s.id, doi, ok: false, issues: [r.error] });
    failed++;
    console.log(`✗ ${s.id.padEnd(20)} ${doi} — ${r.error}`);
  } else {
    if (fill) Object.assign(s, {
      title: r.work.title, authors: r.work.authors, year: r.work.year, journal: r.work.journal,
      volume: r.work.volume, issue: r.work.issue, pages: r.work.pages, url: r.work.url,
    });
    const issues = compareWithCrossref(s, r.work);
    const ok = issues.length === 0;
    if (!ok) failed++;
    results.push({ id: s.id, doi, ok, issues, crossref: { title: r.work.title, year: r.work.year, firstAuthor: r.work.authors[0] || '', journal: r.work.journal } });
    console.log(`${ok ? '✓' : '✗'} ${s.id.padEnd(20)} ${String(r.work.year)} ${(r.work.authors[0] || '').split(',')[0].padEnd(18)} ${r.work.title.slice(0, 70)}${ok ? '' : '\n    ' + issues.join('\n    ')}`);
  }
  await new Promise(res => setTimeout(res, 400)); // вежливо к Crossref
}

if (fill) {
  const checkedAt = new Date().toISOString();
  for (const s of sources) {
    const r = results.find(x => x.id === s.id);
    if (r?.ok) s.verified = { by: 'Crossref', at: checkedAt.slice(0, 10) };
  }
  fs.writeFileSync(SOURCES, JSON.stringify(sources, null, 2) + '\n');
  console.log(`\nМетаданные записаны в ${path.relative(process.cwd(), SOURCES)}`);
}

const report = { checkedAt: new Date().toISOString(), total: sources.length, ok: sources.length - failed, failed, results };
fs.writeFileSync(REPORT, JSON.stringify(report, null, 2) + '\n');
console.log(`\nИтого: ${report.ok}/${report.total} источников подтверждены Crossref${failed ? `, расхождений: ${failed}` : ''}.`);
process.exit(failed ? 1 : 0);
