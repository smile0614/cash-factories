import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { nonContentReason } from '../lib/images.js';
import { extractFacts } from '../lib/facts.js';
import { buildCandidates } from '../lib/generator.js';

const sample = JSON.parse(fs.readFileSync(new URL('../data/sample/materials.json', import.meta.url), 'utf8'));

test('значки, логотипы и мелкие картинки — не материал темы', () => {
  const ok = { mime: 'image/jpeg', origWidth: 800, origHeight: 600 };
  assert.ok(nonContentReason({ ...ok, file: 'Файл:Feat lists.png', mime: 'image/png' }));
  assert.ok(nonContentReason({ ...ok, file: 'File:Wikipedia-logo-v2.png' }));
  assert.ok(nonContentReason({ ...ok, file: 'File:Edit-clear.svg', mime: 'image/svg+xml' }));
  assert.ok(nonContentReason({ ...ok, file: 'File:x.png', origWidth: 100, origHeight: 90 }));
  assert.ok(nonContentReason({ ...ok, file: 'File:x.png', description: 'Icon for featured lists in ru-wiki' }));
  assert.equal(nonContentReason({ ...ok, file: 'File:Russo-balt s24-55 ralli monte-karlo 1.jpg' }), null);
  assert.equal(nonContentReason({ ...ok, file: 'File:Iconostasis Kizhi.jpg' }), null);
});

test('значок статьи не попадает в вопросы; без 2 картинок темы нет «Найди иллюстрацию»', () => {
  const icon = { file: 'Файл:Feat lists.png', name: 'Feat lists', thumb: 'https://upload.wikimedia.org/feat.png', mime: 'image/png', width: 480, height: 480, origWidth: 480, origHeight: 480, description: 'Icon for featured lists in ru-wiki', license: 'PD', author: 'x', descriptionUrl: 'https://commons.wikimedia.org/wiki/File:Feat_lists.png' };
  const m = { ...sample, images: [icon] };
  const c = buildCandidates(m, extractFacts(m).facts);
  const all = Object.values(c).flat();
  assert.equal(c.image_pick.length, 0);
  assert.ok(c.image_related.length > 0, 'картиночные вопросы строятся по связанным статьям');
  assert.ok(!JSON.stringify(all).includes('feat.png'));
});
