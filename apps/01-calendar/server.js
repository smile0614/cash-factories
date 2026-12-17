// Сервер приложения «Личный календарь и новости».
// Задача сервера одна: собрать реальные RSS-ленты, нормализовать и классифицировать новости по темам.
// Ранжирование и адаптация — в браузере (public/lib/ranking.js), личные данные на сервер не отправляются.
//
//   GET /api/01-calendar/news            — подборка (кэш 10 минут)
//   GET /api/01-calendar/news?refresh=1  — принудительно обновить (не чаще раза в 30 секунд)
//   GET /api/01-calendar/news?fail=all   — ИМИТАЦИЯ недоступности (all или id через запятую) для проверки состояний ошибки
//   GET /api/01-calendar/sources         — список источников
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { classify } from './public/lib/topics.js';

const TTL_MS = 10 * 60 * 1000;
const MIN_REFRESH_MS = 30 * 1000;
const PER_FEED = 25;

const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');

export function normalizeItems(rawItems, feedsById, { now = Date.now(), truncate = (s, n) => s.slice(0, n) } = {}) {
  const seenLinks = new Set(), seenTitles = new Set();
  const perFeed = {};
  const out = [];
  const sorted = [...rawItems].sort((a, b) => (Date.parse(b.published || 0) || 0) - (Date.parse(a.published || 0) || 0));
  for (const it of sorted) {
    const feed = feedsById[it.feed?.id] || it.feed || {};
    const link = safeUrl(it.link);
    const titleKey = it.title.toLowerCase().replace(/\s+/g, ' ').trim();
    if (!link || seenLinks.has(link) || seenTitles.has(titleKey)) continue;
    if ((perFeed[feed.id] = (perFeed[feed.id] || 0) + 1) > PER_FEED) continue;
    seenLinks.add(link);
    seenTitles.add(titleKey);
    let published = it.published;
    if (published && Date.parse(published) > now + 3600e3) published = new Date(now).toISOString(); // даты «из будущего»
    const { topics, matched } = classify(it, feed.topic);
    out.push({
      id: crypto.createHash('sha1').update(link).digest('hex').slice(0, 12),
      title: it.title,
      link,
      description: truncate(it.description && it.description !== it.title ? it.description : '', 240),
      published: published || null,
      source: feed.name || it.source,
      sourceId: feed.id || 'unknown',
      lang: feed.lang || 'ru',
      image: safeUrl(it.image),
      categories: (it.categories || []).slice(0, 4).map(c => c.replace(/^[-\s]+/, '')),
      topics,
      topicWords: (matched[topics[0]] || []).slice(0, 4),
    });
  }
  return out;
}

export default function setup({ route, utils, dataDir, appDir, log }) {
  const feeds = JSON.parse(fs.readFileSync(path.join(appDir, 'feeds.json'), 'utf8'));
  const feedsById = Object.fromEntries(feeds.map(f => [f.id, f]));
  // Последняя удачная подборка — на случай, если позже все источники окажутся недоступны (после перезапуска тоже).
  const snapshot = utils.jsonStore(path.join(dataDir, 'news-snapshot.json'), () => null);
  let memo = null;      // { at, payload }
  let inflight = null;

  const publicFeed = (f) => ({ id: f.id, name: f.name, homepage: f.homepage, topic: f.topic, lang: f.lang });

  async function collect({ force = false, fail = [] } = {}) {
    const failSet = new Set(fail.includes('all') ? feeds.map(f => f.id) : fail);
    const live = feeds.filter(f => !failSet.has(f.id));
    const res = await utils.fetchFeeds(live, { timeoutMs: 9000, cacheTtlMs: force ? 0 : TTL_MS });
    const statusById = Object.fromEntries(res.status.map((s, i) => [live[i].id, s]));
    const sources = feeds.map(f => {
      if (failSet.has(f.id)) return { ...publicFeed(f), ok: false, count: 0, simulated: true, error: 'Имитация недоступности (параметр fail)' };
      const s = statusById[f.id];
      return { ...publicFeed(f), ok: s.ok, count: 0, raw: s.count, error: s.ok ? undefined : s.error };
    });
    const items = normalizeItems(res.items, feedsById, { truncate: utils.truncate });
    for (const s of sources) s.count = items.filter(i => i.sourceId === s.id).length;
    for (const s of sources) if (s.ok && s.raw === 0) { s.ok = false; s.error = 'Лента пуста или формат не распознан'; }
    sources.forEach(s => delete s.raw);
    const okCount = sources.filter(s => s.ok).length;
    const payload = { fetchedAt: new Date().toISOString(), okCount, total: feeds.length, sources, items, simulated: failSet.size > 0 };
    const failed = sources.filter(s => !s.ok);
    if (failed.length) log(`news: недоступны ${failed.map(s => `${s.name} (${s.error})`).join('; ')}`);
    if (!items.length) {
      payload.error = okCount ? 'Источники ответили, но новостей в лентах нет.' : 'Все источники новостей сейчас недоступны.';
      const snap = !failSet.size && snapshot.get();
      if (snap?.items?.length) {
        payload.items = snap.items;
        payload.stale = { savedAt: snap.fetchedAt };
      }
    } else if (!failSet.size) {
      snapshot.set({ fetchedAt: payload.fetchedAt, items });
    }
    return payload;
  }

  route('GET', '/news', async (req) => {
    const force = req.query.refresh === '1';
    const fail = String(req.query.fail || '').split(',').map(s => s.trim()).filter(Boolean);
    let payload, cached = false, throttled = false;
    if (fail.length) {
      payload = await collect({ fail });
    } else if (memo && !force && Date.now() - memo.at < TTL_MS) {
      payload = memo.payload; cached = true;
    } else if (memo && force && Date.now() - memo.at < MIN_REFRESH_MS) {
      payload = memo.payload; cached = true; throttled = true;
    } else {
      inflight ||= collect({ force }).finally(() => { inflight = null; });
      payload = await inflight;
      if (payload.items.length && !payload.stale) memo = { at: Date.now(), payload };
    }
    const body = { ...payload, cached, throttled, nextRefreshAt: memo ? new Date(memo.at + TTL_MS).toISOString() : null };
    return payload.items.length ? body : { status: 502, json: body };
  });

  route('GET', '/sources', () => ({ sources: feeds.map(publicFeed) }));
}
