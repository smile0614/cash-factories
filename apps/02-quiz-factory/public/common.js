// Общие утилиты редактора и игрового зала: запросы к API, безопасный конструктор DOM, медиа с повтором, источники.
export const API = '../api/02-quiz-factory';

export class ApiError extends Error {
  constructor(message, status, details) { super(message); this.status = status; this.details = details; }
}

export async function api(path, { method = 'GET', body, signal } = {}) {
  let res;
  try {
    res = await fetch(API + path, { method, signal, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new ApiError('Сервер недоступен — проверьте, что он запущен', 0);
  }
  let data = null;
  try { data = await res.json(); } catch { /* пустой ответ */ }
  if (!res.ok) throw new ApiError(data?.error || `Ошибка ${res.status}`, res.status, data?.details);
  return data;
}

const PROPS = new Set(['value', 'checked', 'disabled', 'selected', 'indeterminate']);
/** h('div', {class:'x', onClick: fn}, 'текст', child, [массив]) — текст всегда экранируется. */
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (PROPS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, kids);
  return el;
}
/** Безопасное добавление детей: null/undefined/false пропускаются (нативный el.append(null) вывел бы текст «null»). */
export function append(el, ...kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}
export function svg(markup) {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstChild;
}
export function clear(el) { while (el.firstChild) el.firstChild.remove(); return el; }

export const fmtNum = n => (n == null ? '—' : Number(n).toLocaleString('ru-RU'));
export const fmtDate = iso => { if (!iso) return '—'; const d = new Date(iso); return d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
export const fmtYmd = s => (s ? `${s.slice(6, 8)}.${s.slice(4, 6)}.${s.slice(0, 4)}` : '—');
export const plural = (n, one, few, many) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b > 1 && b < 5 ? few : b === 1 ? one : many; };

/** URL медиа: офлайн-пример отдаётся нашим сервером, остальное — напрямую с Wikimedia. */
export function mediaUrl(u = '') {
  return u.startsWith('sample-media/') ? `${API}/${u}` : u;
}

/** Изображение с состоянием загрузки, ошибкой и кнопкой «Повторить». */
export function mediaFigure(media, { alt = 'Иллюстрация к вопросу', credit = true, className = '', retryButton = true } = {}) {
  // retryButton:false — для картинок внутри кнопок (вложенная кнопка недопустима): тогда всплывает событие media-error, а повтор — через fig.reload()
  const fig = h('figure', { class: `media ${className}` });
  const frame = h('div', { class: 'media-frame is-loading' });
  let attempt = 0;
  const img = h('img', { alt, loading: 'lazy', decoding: 'async' });
  const err = h('div', { class: 'media-error', role: 'alert', hidden: true },
    h('span', {}, 'Изображение не загрузилось'),
    retryButton ? h('button', { type: 'button', class: 'btn btn-small', onClick: (e) => { e.stopPropagation(); load(); } }, 'Повторить') : null);
  function load() {
    attempt++;
    err.hidden = true; frame.classList.add('is-loading'); img.hidden = false;
    const base = mediaUrl(media.url);
    img.src = attempt > 1 ? `${base}${base.includes('?') ? '&' : '?'}retry=${attempt}` : base;
  }
  img.addEventListener('load', () => frame.classList.remove('is-loading'));
  img.addEventListener('error', () => { frame.classList.remove('is-loading'); img.hidden = true; err.hidden = false; fig.dispatchEvent(new CustomEvent('media-error', { bubbles: true })); });
  fig.reload = load;
  frame.append(img, err);
  fig.append(frame);
  if (credit) fig.append(creditLine(media));
  load();
  return fig;
}

export function creditLine(m) {
  return h('figcaption', { class: 'credit' },
    'Автор: ', m.author || 'неизвестен', ' · Лицензия: ', m.licenseUrl ? h('a', { href: m.licenseUrl, target: '_blank', rel: 'noopener' }, m.license) : (m.license || '—'),
    m.descriptionUrl ? [' · ', h('a', { href: m.descriptionUrl, target: '_blank', rel: 'noopener' }, 'файл на Commons')] : '');
}

/** Список источников вопроса: статья с ревизией и точной цитатой, изображения с лицензией. */
export function sourcesBlock(sources = [], { compact = false } = {}) {
  const box = h('div', { class: 'sources' + (compact ? ' sources-compact' : '') });
  for (const s of sources) {
    if (s.kind === 'text') {
      box.append(h('div', { class: 'src src-text' },
        h('div', { class: 'src-head' }, h('span', { class: 'src-kind' }, 'Текст'), ' ',
          h('a', { href: s.url, target: '_blank', rel: 'noopener' }, `«${s.article}»`), s.revid ? h('span', { class: 'mono muted' }, ` ревизия ${s.revid}`) : '', s.section ? h('span', { class: 'muted' }, ` · раздел «${s.section}»`) : ''),
        compact ? null : h('blockquote', {}, s.snippet)));
    } else if (s.kind === 'image') {
      box.append(h('div', { class: 'src src-image' },
        h('div', { class: 'src-head' }, h('span', { class: 'src-kind' }, 'Изображение'), ' ',
          h('a', { href: s.descriptionUrl || s.url, target: '_blank', rel: 'noopener' }, String(s.file || 'файл').replace(/^(File|Файл):/, '')),
          h('span', { class: 'muted' }, ` · ${s.license} · автор: ${s.author}`), s.article ? h('span', { class: 'muted' }, ' · из статьи ') : '',
          s.article ? h('a', { href: s.articleUrl, target: '_blank', rel: 'noopener' }, `«${s.article}»`) : '')));
    } else if (s.kind === 'article') {
      box.append(h('div', { class: 'src src-article' },
        h('div', { class: 'src-head' }, h('span', { class: 'src-kind' }, 'Статья'), ' ', h('a', { href: s.url, target: '_blank', rel: 'noopener' }, `«${s.article}»`),
          s.snippet && !compact ? h('span', { class: 'muted' }, ` — ${s.snippet}`) : '')));
    }
  }
  return box;
}

export function toast(text, kind = 'info') {
  let host = document.getElementById('toasts');
  if (!host) { host = h('div', { id: 'toasts', class: 'toasts', 'aria-live': 'polite', role: 'status' }); document.body.append(host); }
  const t = h('div', { class: `toast toast-${kind}` }, text);
  host.append(t);
  setTimeout(() => t.classList.add('out'), 3800);
  setTimeout(() => t.remove(), 4300);
}

export function errorBox(message, onRetry, extra) {
  return h('div', { class: 'state state-error', role: 'alert' },
    h('div', { class: 'state-icon', 'aria-hidden': 'true' }, '!'),
    h('div', {}, h('strong', {}, 'Что-то пошло не так'), h('p', {}, message),
      h('div', { class: 'row' }, onRetry ? h('button', { type: 'button', class: 'btn', onClick: onRetry }, 'Повторить') : null, extra || null)));
}
export function loadingBox(text = 'Загрузка…') {
  return h('div', { class: 'state state-loading', role: 'status' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), h('span', {}, text));
}
export function emptyBox(title, text, action) {
  return h('div', { class: 'state state-empty' }, h('strong', {}, title), text ? h('p', {}, text) : null, action || null);
}

export function playerId() {
  let id = localStorage.getItem('qf-player');
  if (!id) { id = 'p_' + Math.random().toString(36).slice(2, 10); localStorage.setItem('qf-player', id); }
  return id;
}

export function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [p, qs] = raw.split('?');
  return { parts: p.split('/').filter(Boolean).map(decodeURIComponent), query: Object.fromEntries(new URLSearchParams(qs || '')) };
}

/** Мини-график просмотров (SVG). Дни вне топа рисуются пунктиром на уровне порога. */
export function sparkline(series = [], { width = 120, height = 32 } = {}) {
  if (!series.length) return h('span', { class: 'muted' }, '—');
  const vals = series.map(p => p.views ?? p.floor ?? 0);
  const max = Math.max(...vals, 1);
  const step = series.length > 1 ? width / (series.length - 1) : width;
  const pts = vals.map((v, i) => `${(i * step).toFixed(1)},${(height - 3 - (v / max) * (height - 6)).toFixed(1)}`);
  const missing = series.map((p, i) => (p.views == null ? `<circle cx="${(i * step).toFixed(1)}" cy="${(height - 3 - (vals[i] / max) * (height - 6)).toFixed(1)}" r="1.6" class="spark-miss"/>` : '')).join('');
  const label = `Просмотры по дням: ${series.map(p => (p.views == null ? `≤${p.floor}` : p.views)).join(', ')}`;
  return svg(`<svg class="spark" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${label}"><polyline points="${pts.join(' ')}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${missing}<circle cx="${pts.at(-1).split(',')[0]}" cy="${pts.at(-1).split(',')[1]}" r="3" fill="currentColor"/></svg>`);
}

export const TREND = {
  spike: { icon: '🔥', label: 'всплеск' }, rising: { icon: '↗', label: 'растёт' }, steady: { icon: '●', label: 'стабильно' },
  cooling: { icon: '↘', label: 'спадает' }, new: { icon: '✦', label: 'новичок' }, unknown: { icon: '?', label: 'нет истории' },
};
