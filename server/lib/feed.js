// Разбор RSS 2.0 / Atom без зависимостей. Достаточно для новостных лент.
import { fetchText } from './http.js';
import { stripHtml, decodeEntities } from './text.js';

function tag(block, name) {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim() : '';
}
function attr(block, name, attrName) {
  const m = block.match(new RegExp(`<${name}\\b[^>]*\\b${attrName}=["']([^"']+)["'][^>]*>`, 'i'));
  return m ? decodeEntities(m[1]) : '';
}

/**
 * @param {string} xml
 * @param {{source?:string}} [opts]
 * @returns {{title:string, link:string, description:string, published:string|null, source:string, image:string, categories:string[]}[]}
 */
export function parseFeed(xml, { source = '' } = {}) {
  const channelTitle = stripHtml(tag(xml.split(/<item[\s>]|<entry[\s>]/i)[0], 'title')) || source;
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  return blocks.map(b => {
    const isAtom = /^<entry/i.test(b);
    let link = isAtom ? (attr(b, 'link[^>]*rel=["\']alternate["\']', 'href') || attr(b, 'link', 'href')) : stripHtml(tag(b, 'link'));
    if (!link) link = stripHtml(tag(b, 'guid'));
    const date = tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated') || tag(b, 'dc:date');
    const d = date ? new Date(stripHtml(date)) : null;
    const rawDesc = tag(b, 'description') || tag(b, 'summary') || tag(b, 'content');
    const image = attr(b, 'enclosure[^>]*type=["\']image', 'url') || attr(b, 'media:content', 'url') || attr(b, 'media:thumbnail', 'url') ||
      attr(b, 'enclosure', 'url') || (decodeEntities(rawDesc).match(/<img[^>]+src=["']([^"']+)["']/i)?.[1] ?? '');
    const categories = (b.match(/<category[^>]*>([\s\S]*?)<\/category>/gi) || []).map(c => stripHtml(c.replace(/<\/?category[^>]*>/gi, ''))).filter(Boolean);
    return {
      title: stripHtml(tag(b, 'title')),
      link: link.trim(),
      description: stripHtml(decodeEntities(rawDesc)).slice(0, 600),
      published: d && !isNaN(d) ? d.toISOString() : null,
      source: channelTitle,
      image,
      categories,
    };
  }).filter(i => i.title && i.link);
}

/** Загрузить и разобрать одну ленту. Бросает HttpError(502) при недоступности. */
export async function fetchFeed(url, { name, timeoutMs, cacheTtlMs } = {}) {
  const xml = await fetchText(url, { timeoutMs, cacheTtlMs, headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' } });
  return parseFeed(xml, { source: name }).map(i => ({ ...i, source: name || i.source, feedUrl: url }));
}

/**
 * Загрузить несколько лент параллельно. Не падает, если часть источников недоступна.
 * @param {{name:string, url:string, [k:string]:any}[]} feeds
 * @returns {Promise<{items:any[], status:{name:string, url:string, ok:boolean, count:number, error?:string}[]}>}
 */
export async function fetchFeeds(feeds, opts = {}) {
  const results = await Promise.allSettled(feeds.map(f => fetchFeed(f.url, { name: f.name, ...opts })));
  const items = [];
  const status = results.map((r, i) => {
    const f = feeds[i];
    if (r.status === 'fulfilled') {
      items.push(...r.value.map(it => ({ ...it, feed: f })));
      return { name: f.name, url: f.url, ok: true, count: r.value.length };
    }
    return { name: f.name, url: f.url, ok: false, count: 0, error: r.reason?.message || String(r.reason) };
  });
  return { items, status };
}
