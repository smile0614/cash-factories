import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import setup, { normalizeItems } from '../server.js';
import { jsonStore, truncate } from '../../../server/lib/index.js';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('нормализация: дубликаты, небезопасные ссылки, темы, id', () => {
  const feed = { id: 'f', name: 'Лента', topic: 'science', lang: 'ru' };
  const raw = [
    { title: 'Учёные открыли новую планету', link: 'https://a/1', description: 'Телескоп', published: '2026-12-17T10:00:00Z', categories: [], feed },
    { title: 'Учёные открыли новую планету', link: 'https://a/2', published: '2026-12-17T09:00:00Z', categories: [], feed },
    { title: 'Опасная ссылка', link: 'javascript:alert(1)', categories: [], feed },
    { title: 'Другая', link: 'https://a/1', categories: [], feed },
  ];
  const out = normalizeItems(raw, { f: feed }, { truncate });
  assert.equal(out.length, 1);
  assert.equal(out[0].topics[0], 'science');
  assert.match(out[0].id, /^[0-9a-f]{12}$/);
  assert.equal(out[0].source, 'Лента');
});

async function makeServer(fetchFeeds) {
  const routes = {};
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cal01-'));
  await setup({ route: (m, p, h) => { routes[`${m} ${p}`] = h; }, utils: { fetchFeeds, jsonStore, truncate }, dataDir, appDir, log: () => {} });
  return { routes, dataDir };
}

test('API: частичная недоступность источников видна в статусе', async () => {
  const { routes, dataDir } = await makeServer(async (feeds) => ({
    items: [{ title: 'Хоккей: матч КХЛ', link: 'https://x/1', categories: [], published: new Date().toISOString(), feed: feeds[0] }],
    status: feeds.map((f, i) => (i === 0 ? { name: f.name, url: f.url, ok: true, count: 1 } : { name: f.name, url: f.url, ok: false, count: 0, error: 'таймаут' })),
  }));
  const r = await routes['GET /news']({ query: {} });
  assert.equal(r.items.length, 1);
  assert.equal(r.okCount, 1);
  assert.ok(r.sources.filter(s => !s.ok).every(s => s.error));
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('API: имитация сбоя всех источников → 502 и понятная ошибка, без выдуманных новостей', async () => {
  let called = 0;
  const { routes, dataDir } = await makeServer(async (feeds) => { called++; return { items: [], status: feeds.map(f => ({ name: f.name, url: f.url, ok: true, count: 0 })) }; });
  const r = await routes['GET /news']({ query: { fail: 'all' } });
  assert.equal(r.status, 502);
  assert.deepEqual(r.json.items, []);
  assert.match(r.json.error, /недоступны/);
  assert.ok(r.json.sources.every(s => !s.ok && s.simulated));
  fs.rmSync(dataDir, { recursive: true, force: true });
});
