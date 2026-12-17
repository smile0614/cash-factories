// Источники: Wikimedia Pageviews API (популярность тем) и MediaWiki API (тексты, изображения, связанные статьи).
// Оба бесплатны и не требуют ключей. fetchJson передаётся снаружи (общая утилита сервера с таймаутом и кэшем).
import { findEntities, displayTitle } from './facts.js';
import { nonContentReason, isContentImage } from './images.js';

export const MATERIALS_SCHEMA = 2; // версия формата материалов: старый кэш (без фильтра значков) перечитывается

export const WIKIS = {
  ru: { host: 'ru.wikipedia.org', project: 'ru.wikipedia', label: 'Русская Википедия' },
  en: { host: 'en.wikipedia.org', project: 'en.wikipedia', label: 'English Wikipedia' },
};

const SERVICE_PREFIX = /^(Служебная|Special|Википедия|Wikipedia|Файл|File|Категория|Category|Портал|Portal|Шаблон|Template|Обсуждение|Talk|Участник|User|Справка|Help|Модуль|Module|Проект|Project|Медиа|Media|MediaWiki|Draft|Инкубатор)(_[^:]*)?:/i;
const SERVICE_TITLES = /^(Заглавная_страница|Main_Page|-|Undefined|Index\.html|Search|Поиск|Wikipedia|Википедия|Cleopatra|XXXTentacion_\(disambiguation\))$/i;
const LIST_LIKE = /^(Список_|List_of_|Lists_of_|Deaths_in_|Умершие_в_|\d{4}_in_|\d{4}_год$|\d+_(января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)$)/i;
const BLOCK = /(porn|xxx|xhamster|xvideos|xnxx|imgsrc|onlyfans|hentai|порн|секс)/i;

/** Отфильтровать служебные страницы, списки и заведомо неподходящие для викторин заголовки. */
export function isQuizzableTitle(article = '') {
  return !(SERVICE_PREFIX.test(article) || SERVICE_TITLES.test(article) || LIST_LIKE.test(article) || BLOCK.test(article) || article.includes('#'));
}

const pad = n => String(n).padStart(2, '0');
export const ymd = d => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
const ymdSlash = d => `${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}`;
const dayMs = 86400000;

/**
 * Объяснение популярности. series — [{date:'YYYYMMDD', views|null, floor}] по возрастанию дат, последний элемент — день рейтинга.
 * views === null значит «статья не вошла в топ-1000 в этот день», floor — порог входа в топ в тот день (верхняя оценка просмотров).
 */
export function explainPopularity(series = [], viewsOnDay = 0) {
  const prev = series.slice(0, -1);
  const fmt = n => Math.round(n).toLocaleString('ru-RU');
  const fmtDate = d => `${d.slice(6, 8)}.${d.slice(4, 6)}`;
  if (!prev.length) return { kind: 'unknown', why: `${fmt(viewsOnDay)} просмотров за сутки (история за прошлые дни недоступна).`, avgBefore: null, ratio: null, peak: null, inTopDays: 0, days: 0 };
  const known = prev.filter(p => p.views != null);
  const est = prev.map(p => p.views ?? p.floor ?? 0);
  const avg = est.reduce((a, b) => a + b, 0) / est.length;
  const ratio = avg > 0 ? viewsOnDay / avg : null;
  const lower = known.length < prev.length; // для дней вне топа взяли верхнюю оценку — значит отношение не меньше указанного
  let peak = null;
  for (const p of series) if (p.views != null && (!peak || p.views > peak.views)) peak = p;
  const r = ratio == null ? null : Math.round(ratio * 10) / 10;
  const x = r == null ? '' : `${lower ? 'не менее ' : ''}×${r.toLocaleString('ru-RU')}`;
  let kind, why;
  if (!known.length) {
    kind = 'new';
    why = `Новичок в топе: за предыдущие ${prev.length} дн. статья ни разу не входила в топ-1000 (меньше ~${fmt(Math.max(...prev.map(p => p.floor || 0)))} просмотров в день), а за ${fmtDate(series.at(-1).date)} — ${fmt(viewsOnDay)}. Рост ${x}.`;
  } else if (ratio >= 5) { kind = 'spike'; why = `Резкий всплеск: ${x} к обычному уровню (в среднем ~${fmt(avg)} в день за ${prev.length} дн.) — вероятно, новостной повод.`; }
  else if (ratio >= 1.8) { kind = 'rising'; why = `Интерес растёт: ${x} к среднему за ${prev.length} дн. (~${fmt(avg)} в день).`; }
  else if (ratio >= 0.7) { kind = 'steady'; why = `Стабильно популярна: в топе ${known.length} из ${prev.length} дн., около ${fmt(avg)} просмотров в день.`; }
  else { kind = 'cooling'; why = `Интерес спадает после пика ${peak ? `${fmtDate(peak.date)} (${fmt(peak.views)})` : ''}, но тема всё ещё в топе.`; }
  return { kind, why, avgBefore: Math.round(avg), ratio: r, ratioIsLowerBound: lower, peak, inTopDays: known.length, days: prev.length };
}

const api = (wiki, params) => `https://${WIKIS[wiki].host}/w/api.php?` + new URLSearchParams({ format: 'json', formatversion: '2', ...params });
export const articleUrl = (wiki, title) => `https://${WIKIS[wiki].host}/wiki/${encodeURIComponent(String(title).replace(/ /g, '_'))}`;
export const oldidUrl = (wiki, title, revid) => `https://${WIKIS[wiki].host}/w/index.php?title=${encodeURIComponent(String(title).replace(/ /g, '_'))}&oldid=${revid}`;

const strip = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

export function imageFromInfo(page, ii) {
  const md = ii.extmetadata || {};
  const name = String(page.title || '').replace(/^[^:]+:/, '');
  return {
    file: page.title,
    name: name.replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' '),
    thumb: (ii.thumburl || ii.url || '').split('?')[0],
    url: (ii.url || '').split('?')[0],
    descriptionUrl: ii.descriptionurl || '',
    width: ii.thumbwidth || ii.width || null,
    height: ii.thumbheight || ii.height || null,
    origWidth: ii.width || null,
    origHeight: ii.height || null,
    mime: ii.mime || '',
    license: strip(md.LicenseShortName?.value) || 'неизвестно',
    licenseUrl: strip(md.LicenseUrl?.value) || '',
    author: strip(md.Artist?.value).slice(0, 160) || 'неизвестен',
    description: strip(md.ImageDescription?.value || md.ObjectName?.value).slice(0, 220),
    repository: page.imagerepository || '',
  };
}

export const USER_AGENT = 'QuizFactoryPrototype/1.0 (educational test project; +https://www.mediawiki.org/wiki/API:Etiquette) Node.js';

export function createWiki({ fetchJson: rawFetchJson, HttpError, diskCache = null }) {
  // Свой User-Agent (по правилам Wikimedia) и повтор при 429 «слишком много запросов» с паузой.
  async function fetchJson(url, opts = {}) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await rawFetchJson(url, { ...opts, headers: { 'User-Agent': USER_AGENT, ...(opts.headers || {}) } });
      } catch (e) {
        if (e?.details?.status !== 429 || attempt >= 2) {
          if (e?.details?.status === 429) e.message = `Wikimedia временно ограничила частоту запросов (429) — повторите через минуту`;
          throw e;
        }
        await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
      }
    }
  }
  const topUrl = (wiki, d) => `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/${WIKIS[wiki].project}/all-access/${ymdSlash(d)}`;

  /** Топ-1000 статей за конкретный день. Прошедшие дни не меняются — кэшируем навсегда (diskCache). */
  async function topForDate(wiki, d) {
    const key = `top-${wiki}-${ymd(d)}`;
    const hit = diskCache?.get(key);
    if (hit) return hit;
    const data = await fetchJson(topUrl(wiki, d), { timeoutMs: 12000, cacheTtlMs: 6 * 60 * 60 * 1000 });
    const articles = (data?.items?.[0]?.articles || []).map(a => ({ article: a.article, views: a.views, rank: a.rank }));
    if (articles.length) diskCache?.set(key, articles);
    return articles;
  }

  /** Топ просмотров за последний доступный день (вчера, позавчера…). */
  async function topArticles(wiki, now = new Date()) {
    let lastErr;
    for (let back = 1; back <= 4; back++) {
      const d = new Date(now.getTime() - back * dayMs);
      try {
        const articles = await topForDate(wiki, d);
        if (articles.length) return { date: ymd(d), day: d, url: topUrl(wiki, d), articles };
      } catch (e) { lastErr = e; if (!(e.details?.status === 404)) break; }
    }
    throw lastErr || new HttpError(502, 'Wikimedia не вернула рейтинг просмотров');
  }

  /** Просмотры одной статьи по дням (используется скриптом примера; в списке тем — топы прошлых дней, это 8 запросов вместо десятков). */
  async function dailySeries(wiki, title, endYmd, days = 15) {
    const end = new Date(Date.UTC(+endYmd.slice(0, 4), +endYmd.slice(4, 6) - 1, +endYmd.slice(6, 8)));
    const start = new Date(end.getTime() - (days - 1) * dayMs);
    const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/${WIKIS[wiki].project}/all-access/user/${encodeURIComponent(title)}/daily/${ymd(start)}/${ymd(end)}`;
    const data = await fetchJson(url, { timeoutMs: 10000, cacheTtlMs: 60 * 60 * 1000 });
    return (data.items || []).map(i => ({ date: i.timestamp.slice(0, 8), views: i.views, floor: null }));
  }

  /**
   * Популярные темы с объяснением популярности. Тренд считается по топ-1000 за 7 предыдущих дней:
   * если статья была в топе — берём её просмотры, если нет — знаем, что просмотров было меньше порога входа.
   */
  async function topics(wiki = 'ru', { limit = 24, days = 7 } = {}) {
    if (!WIKIS[wiki]) throw new HttpError(400, 'Неизвестный раздел Википедии');
    const top = await topArticles(wiki);
    const prior = [];
    const notes = [];
    for (let k = days; k >= 1; k--) {
      const d = new Date(top.day.getTime() - k * dayMs);
      try {
        const arts = await topForDate(wiki, d);
        prior.push({ date: ymd(d), map: new Map(arts.map(a => [a.article, a.views])), floor: arts.length ? arts[arts.length - 1].views : 0 });
      } catch (e) { notes.push(`${ymd(d)}: ${e.message}`); }
    }
    const candidates = top.articles.filter(a => isQuizzableTitle(a.article)).slice(0, limit);
    const items = candidates.map(a => {
      const series = [...prior.map(p => ({ date: p.date, views: p.map.get(a.article) ?? null, floor: p.floor })), { date: top.date, views: a.views, floor: null }];
      return {
        id: `${wiki}:${a.article}`, wiki, title: a.article.replace(/_/g, ' '), rank: a.rank, views: a.views, date: top.date,
        url: articleUrl(wiki, a.article), series, ...explainPopularity(series, a.views),
      };
    });
    return {
      wiki, date: top.date, notes,
      source: { name: 'Wikimedia Pageviews API', url: top.url, metric: 'Просмотры статьи людьми за сутки (все устройства); тренд — по топ-1000 за 7 предыдущих дней' },
      items,
    };
  }

  async function search(wiki, q) {
    if (!WIKIS[wiki]) throw new HttpError(400, 'Неизвестный раздел Википедии');
    const data = await fetchJson(api(wiki, { action: 'opensearch', search: q, limit: '8', namespace: '0' }), { timeoutMs: 8000 });
    return (data?.[1] || []).map((t, i) => ({ title: t, url: data[3]?.[i] || articleUrl(wiki, t) }));
  }

  async function fileInfos(wiki, files) {
    const out = new Map();
    for (let i = 0; i < files.length; i += 40) {
      const batch = files.slice(i, i + 40);
      const data = await fetchJson(api(wiki, { action: 'query', prop: 'imageinfo', iiprop: 'url|extmetadata|size|mime', iiurlwidth: '480',
        iiextmetadatafilter: 'LicenseShortName|Artist|LicenseUrl|ImageDescription|ObjectName', titles: batch.join('|') }), { timeoutMs: 12000 });
      const norm = new Map((data?.query?.normalized || []).map(n => [n.to, n.from]));
      for (const p of data?.query?.pages || []) {
        const ii = p.imageinfo?.[0];
        if (!ii) continue;
        const img = imageFromInfo(p, ii);
        out.set(p.title, img);
        if (norm.has(p.title)) out.set(norm.get(p.title), img);
      }
    }
    return out;
  }

  /** Все материалы по теме: текст статьи, ревизия, изображения с лицензиями, связанные статьи. */
  async function materials(wiki, title) {
    if (!WIKIS[wiki]) throw new HttpError(400, 'Неизвестный раздел Википедии');
    const pageData = await fetchJson(api(wiki, { action: 'query', prop: 'extracts|revisions|pageimages|info|description', explaintext: '1', rvprop: 'ids|timestamp',
      piprop: 'thumbnail|name', pithumbsize: '640', inprop: 'url', redirects: '1', titles: title }), { timeoutMs: 15000 });
    const page = pageData?.query?.pages?.[0];
    if (!page || page.missing || page.invalid) throw new HttpError(404, `Статья «${title}» не найдена (раздел «${WIKIS[wiki].label}»)`);
    const extract = page.extract || '';
    if (extract.length < 300) throw new HttpError(422, `В статье «${page.title}» слишком мало текста для викторины (${extract.length} символов)`);
    const rev = page.revisions?.[0] || {};

    // Изображения статьи (только с Wikimedia Commons — у них есть свободная лицензия и автор)
    const imgData = await fetchJson(api(wiki, { action: 'query', generator: 'images', gimlimit: '50', prop: 'imageinfo', iiprop: 'url|extmetadata|size|mime', iiurlwidth: '480',
      iiextmetadatafilter: 'LicenseShortName|Artist|LicenseUrl|ImageDescription|ObjectName', titles: page.title }), { timeoutMs: 15000 }).catch(() => null);
    const allImages = (imgData?.query?.pages || [])
      .filter(p => p.imageinfo?.[0] && p.imagerepository === 'shared')
      .map(p => imageFromInfo(p, p.imageinfo[0]));
    // Значки, логотипы, карты и мелкие картинки — служебные: показываем редактору отдельно, в вопросы не берём
    const skippedImages = allImages.map(i => ({ file: i.file, thumb: i.thumb, descriptionUrl: i.descriptionUrl, reason: nonContentReason(i) })).filter(i => i.reason).slice(0, 30);
    const images = allImages
      .filter(isContentImage)
      .sort((a, b) => (page.pageimage && b.file.endsWith(page.pageimage.replace(/_/g, ' ')) ? 1 : 0) - (page.pageimage && a.file.endsWith(page.pageimage.replace(/_/g, ' ')) ? 1 : 0))
      .slice(0, 12)
      .map(i => ({ ...i, source: 'topic' }));

    // Связанные статьи: ссылки, упомянутые в тексте (по частоте), + «похожие» статьи из поиска (morelike)
    const linkData = await fetchJson(api(wiki, { action: 'query', prop: 'links', pllimit: 'max', plnamespace: '0', titles: page.title }), { timeoutMs: 12000 }).catch(() => null);
    const links = (linkData?.query?.pages?.[0]?.links || []).map(l => l.title).filter(t => isQuizzableTitle(t.replace(/ /g, '_')));
    const mentionCount = new Map();
    const sentences = extract.split(/(?<=[.!?])\s+/);
    for (const s of sentences) for (const e of findEntities(s, links, page.title)) mentionCount.set(e.title, (mentionCount.get(e.title) || 0) + 1);
    const topLinks = [...mentionCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 26).map(([t]) => t);
    const moreData = await fetchJson(api(wiki, { action: 'query', list: 'search', srsearch: `morelike:${page.title}`, srlimit: '14', srnamespace: '0', srprop: '' }), { timeoutMs: 12000 }).catch(() => null);
    const more = (moreData?.query?.search || []).map(s => s.title).filter(t => isQuizzableTitle(t.replace(/ /g, '_')) && t !== page.title);
    const relTitles = [...new Set([...topLinks, ...more])].slice(0, 40);
    let related = [];
    if (relTitles.length) {
      const relData = await fetchJson(api(wiki, { action: 'query', prop: 'pageimages|description|extracts|info|pageprops', ppprop: 'disambiguation', exintro: '1', explaintext: '1', exsentences: '2', exlimit: '20',
        piprop: 'thumbnail|name', pithumbsize: '400', inprop: 'url', redirects: '1', titles: relTitles.join('|') }), { timeoutMs: 15000 });
      const redirects = new Map((relData?.query?.redirects || []).map(r => [r.to, r.from]));
      const pages = (relData?.query?.pages || []).filter(p => !p.missing && !p.pageprops?.disambiguation);
      const files = pages.filter(p => p.pageimage).map(p => 'File:' + p.pageimage);
      const infos = files.length ? await fileInfos(wiki, files).catch(() => new Map()) : new Map();
      related = pages.map(p => {
        const origin = redirects.get(p.title) || p.title;
        const info = p.pageimage ? infos.get('File:' + p.pageimage) || infos.get('Файл:' + p.pageimage.replace(/_/g, ' ')) || infos.get('File:' + p.pageimage.replace(/_/g, ' ')) : null;
        const image = info && isContentImage(info) ? { ...info, thumb: p.thumbnail?.source?.split('?')[0] || info.thumb, source: 'related' } : null;
        return {
          title: p.title, displayTitle: displayTitle(p.title), description: p.description || '', extract: (p.extract || '').slice(0, 400), url: p.fullurl || articleUrl(wiki, p.title),
          source: more.includes(origin) || more.includes(p.title) ? 'morelike' : 'link', mentions: mentionCount.get(origin) || mentionCount.get(p.title) || 0, image,
        };
      }).sort((a, b) => b.mentions - a.mentions);
    }

    const lead = extract.split(/\n\s*\n|\n==/)[0].trim();
    return {
      wiki, title: page.title, displayTitle: displayTitle(page.title), description: page.description || '', url: page.fullurl || articleUrl(wiki, page.title),
      revid: rev.revid || page.lastrevid || null, revTimestamp: rev.timestamp || page.touched || null,
      oldidUrl: oldidUrl(wiki, page.title, rev.revid || page.lastrevid),
      lead: lead.slice(0, 900), extract, images, related,
      // обложка — только если главное изображение статьи прошло фильтр содержательных
      lead_image: page.thumbnail && images.some(i => i.file.replace(/^[^:]+:/, '').replace(/ /g, '_') === String(page.pageimage || '').replace(/ /g, '_'))
        ? { thumb: page.thumbnail.source.split('?')[0], file: page.pageimage || '' } : null,
      skippedImages, schema: MATERIALS_SCHEMA,
      license: { text: 'CC BY-SA 4.0 (текст Википедии)', url: 'https://creativecommons.org/licenses/by-sa/4.0/deed.ru' },
      fetchedAt: new Date().toISOString(), sample: false,
    };
  }

  return { topics, search, materials, topArticles, topForDate, dailySeries };
}
