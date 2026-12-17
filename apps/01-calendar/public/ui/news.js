// Плитка «Новости»: загрузка с сервера, ранжирование, объяснение, отметки «интересно / не интересно».
import { rankItems, learnWeights, applyVote, applyOpen, votesMap, describeSignalEffect, formatValue, trimSignals, DEFAULT_PARAMS } from '../lib/ranking.js';
import { TOPICS, TOPIC_BY_ID, topicLabel } from '../lib/topics.js';
import { timeAgo, pad } from '../lib/dates.js';
import { $, esc, toast, flipCapture, flipPlay, num, renderInto } from './dom.js';

const API = '../api/01-calendar';
const PAGE = 12;
const TABS = [['for-you', 'Для вас'], ['fresh', 'Свежие'], ['liked', 'Понравилось'], ['hidden', 'Скрытые']];

const ui = {
  status: 'loading',   // loading | ok | error
  data: null,
  error: null,
  netError: false,
  refreshing: false,
  tab: 'for-you',
  topic: 'all',
  show: PAGE,
  failMode: '',
  prevPos: null,       // Map id → позиция до последнего пересчёта (для стрелок ▲▼)
  lastChange: null,    // { at, reason, effects[], up, down, entered }
  opened: new Set(),
};

const hhmm = (iso) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

function contextFor(ctx, adaptive) {
  const s = ctx.state;
  return {
    interests: s.profile.interests, keywords: s.profile.keywords, city: s.profile.city,
    weights: learnWeights(s.news.signals), adaptive, now: Date.now(), params: DEFAULT_PARAMS,
  };
}

/** Ранжированные списки с адаптацией и без — для панели адаптации. null, если новостей нет. */
export function rankings(ctx) {
  if (!ui.data?.items?.length) return null;
  const votes = votesMap(ctx.state.news.signals);
  const visible = ui.data.items.filter(i => votes[i.id] !== 'down');
  return {
    current: rankItems(visible, contextFor(ctx, ctx.state.news.adaptive)),
    plain: rankItems(visible, contextFor(ctx, false)),
    learned: rankItems(visible, contextFor(ctx, true)),
  };
}

function forYou(ctx) {
  const votes = votesMap(ctx.state.news.signals);
  return rankItems(ui.data.items, contextFor(ctx, ctx.state.news.adaptive)).filter(i => votes[i.id] !== 'down');
}

function listFor(ctx) {
  const votes = votesMap(ctx.state.news.signals);
  const ranked = rankItems(ui.data.items, contextFor(ctx, ctx.state.news.adaptive));
  let list;
  if (ui.tab === 'fresh') list = ranked.filter(i => votes[i.id] !== 'down').sort((a, b) => (Date.parse(b.published || 0) || 0) - (Date.parse(a.published || 0) || 0));
  else if (ui.tab === 'liked') list = ranked.filter(i => votes[i.id] === 'up');
  else if (ui.tab === 'hidden') list = ranked.filter(i => votes[i.id] === 'down');
  else list = ranked.filter(i => votes[i.id] !== 'down');
  return { list, votes };
}

const positions = (list) => new Map(list.map((x, i) => [x.id, i]));

/** Пересчитать подборку после изменения интересов/отметок и показать, что сдвинулось. */
function recompute(ctx, reason, effects = [], before = null) {
  if (!ui.data?.items?.length) return;
  const prev = ui.prevPosSnapshot || positions(forYou(ctx));
  ui.prevPosSnapshot = null;
  const now = forYou(ctx);
  let up = 0, down = 0, entered = 0;
  now.forEach((x, i) => {
    const p = prev.get(x.id);
    if (p === undefined) return;
    if (p > i) up++; else if (p < i) down++;
    if (i < 10 && p >= 10) entered++;
  });
  ui.prevPos = prev;
  ui.lastChange = { at: Date.now(), reason, effects, up, down, entered };
  render(ctx, { flipFrom: before });
  ctx.render(['adapt']);
  return { up, down, entered };
}

/** Снимок позиций до изменения состояния (вызывается перед commit). */
function snapshot(ctx) { if (ui.data?.items?.length) ui.prevPosSnapshot = positions(forYou(ctx)); }

export async function load(ctx, { refresh = false } = {}) {
  ui.refreshing = Boolean(ui.data);
  if (!ui.data) ui.status = 'loading';
  render(ctx);
  const qs = new URLSearchParams();
  if (refresh) qs.set('refresh', '1');
  if (ui.failMode) qs.set('fail', ui.failMode);
  try {
    const res = await fetch(`${API}/news${qs.toString() ? `?${qs}` : ''}`, { headers: { Accept: 'application/json' } });
    let body = null;
    try { body = await res.json(); } catch { /* не JSON */ }
    if (!body || !Array.isArray(body.items)) throw new Error(`сервер ответил ${res.status}`);
    ui.data = body;
    ui.error = body.error || null;
    ui.netError = false;
    ui.status = body.items.length ? 'ok' : 'error';
    if (refresh && body.throttled) toast('Ленты обновлялись меньше 30 секунд назад — показаны те же данные.');
    else if (refresh && body.items.length) toast(`Ленты обновлены: ${body.okCount} из ${body.total} источников.`);
  } catch (e) {
    ui.netError = true;
    ui.error = `Не удалось связаться с сервером приложения: ${e.message}.`;
    ui.status = ui.data?.items?.length ? 'ok' : 'error';
    if (ui.data) toast(esc(ui.error) + ' Показаны ранее загруженные новости.', { tone: 'error' });
  }
  ui.refreshing = false;
  ui.prevPos = null;
  ui.show = PAGE;
  render(ctx);
  ctx.render(['adapt']);
}

export function init(ctx) {
  ctx.news = {
    recompute: (reason, effects) => recompute(ctx, reason, effects),
    snapshot: () => snapshot(ctx),
    rankings: () => rankings(ctx),
    data: () => ui.data,
  };

  $('#news-refresh').addEventListener('click', () => load(ctx, { refresh: true }));
  $('#news-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]');
    if (!b) return;
    ui.tab = b.dataset.tab; ui.show = PAGE; ui.prevPos = null;
    render(ctx);
  });
  $('#news-topics').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-topic]');
    if (!b) return;
    ui.topic = b.dataset.topic; ui.show = PAGE;
    render(ctx);
  });
  $('#news-more').addEventListener('click', () => {
    ui.show += PAGE;
    render(ctx);
    $$focus(`#news-list article:nth-of-type(${ui.show - PAGE + 1}) h3 a`);
  });
  $('#news-sources').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-fail]');
    if (b) { ui.failMode = b.dataset.fail; load(ctx); }
  });

  const list = $('#news-list');
  list.addEventListener('click', (e) => {
    if (e.target.closest('[data-act="retry"]')) { load(ctx, { refresh: true }); return; }
    const vb = e.target.closest('button[data-vote]');
    if (vb) { vote(ctx, vb.closest('[data-id]').dataset.id, vb.dataset.vote); return; }
    const a = e.target.closest('a[data-open]');
    if (a) open(ctx, a.dataset.open);
  });
  list.addEventListener('auxclick', (e) => { const a = e.target.closest('a[data-open]'); if (a && e.button === 1) open(ctx, a.dataset.open); });
  // Картинки берутся с сайтов-источников; если не загрузились — просто убираем.
  list.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.closest('.story__img')?.remove(); }, true);
}

function $$focus(sel) { const el = $(sel); if (el) el.focus(); }

function vote(ctx, id, v) {
  const item = ui.data.items.find(i => i.id === id);
  if (!item) return;
  const before = flipCapture($('#news-list'));
  const prevSignals = ctx.state.news.signals;
  snapshot(ctx);
  const { signals, action, signal } = applyVote(prevSignals, item, v);
  ctx.commit(s => { s.news.signals = trimSignals(signals); }, ['header']);
  let effects = describeSignalEffect(signal);
  if (action === 'removed') effects = effects.map(x => `${x} (отменено)`);
  const label = v === 'up' ? '👍 Интересно' : '👎 Не интересно';
  const reason = action === 'removed' ? `снята отметка «${label}»` : `${label}: «${item.title}»`;
  const res = recompute(ctx, reason, effects, before);
  const moved = res ? `${res.up} ${res.up === 1 ? 'новость поднялась' : 'новостей поднялись'}, ${res.down} опустились` : '';
  const msg = action === 'removed'
    ? `Отметка снята, веса пересчитаны. ${moved}.`
    : `${v === 'up' ? '👍 Учтено' : '👎 Скрыто'}: ${esc(effects.join(' · '))}. ${moved}.${ctx.state.news.adaptive ? '' : ' Адаптация выключена — порядок не изменится, пока её не включить.'}`;
  toast(msg, {
    action: 'Отменить',
    timeout: 8000,
    onAction: () => {
      snapshot(ctx);
      const b2 = flipCapture($('#news-list'));
      ctx.commit(s => { s.news.signals = prevSignals; }, ['header']);
      recompute(ctx, 'отметка отменена', [], b2);
    },
  });
  // Фокус остаётся на той же кнопке, если карточка осталась в списке.
  const btn = $(`#news-list [data-id="${CSS.escape(id)}"] button[data-vote="${v}"]`);
  (btn || $('#news-h')).focus?.({ preventScroll: true });
}

function open(ctx, id) {
  const item = ui.data.items.find(i => i.id === id);
  if (!item) return;
  ui.opened.add(id);
  // Переход — слабый сигнал. Порядок сразу не меняем, чтобы список не «прыгал», пока пользователь читает.
  ctx.commit(s => { s.news.signals = trimSignals(applyOpen(s.news.signals, item)); }, ['adapt']);
  $(`#news-list [data-id="${CSS.escape(id)}"]`)?.classList.add('is-opened');
}

function whyHtml(item) {
  const parts = [...item.parts].sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  if (!parts.length) return '<li class="why why--none">без совпадений с профилем и отметками</li>';
  return parts.map(p => `<li class="why why--${p.kind}${p.value < 0 ? ' is-neg' : ''}">${esc(p.label)} <b>${formatValue(p.value)}</b></li>`).join('');
}

function storyHtml(ctx, item, idx, votes) {
  const t = TOPIC_BY_ID[item.topics[0]];
  const v = votes[item.id];
  const lead = idx === 0 && ui.tab === 'for-you' && ui.topic === 'all';
  let move = '';
  if (ui.prevPos && ui.tab === 'for-you') {
    const p = ui.prevPos.get(item.id);
    if (p !== undefined && p !== item._pos) {
      const d = p - item._pos;
      move = `<span class="move ${d > 0 ? 'move--up' : 'move--down'}" title="Сдвиг после последнего пересчёта">${d > 0 ? '▲' : '▼'}${Math.abs(d)}<span class="sr-only"> ${d > 0 ? 'выше' : 'ниже'}</span></span>`;
    }
  }
  const img = item.image ? `<a class="story__img" href="${esc(item.link)}" target="_blank" rel="noopener noreferrer" tabindex="-1" aria-hidden="true" data-open="${item.id}"><img src="${esc(item.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" decoding="async"></a>` : '';
  const why = item.topicWords?.length ? `Тема «${t?.label}» определена по: ${item.topicWords.join(', ')}` : `Тема «${t?.label}» — рубрика источника`;
  return `<article class="story${lead ? ' story--lead' : ''}${ui.opened.has(item.id) ? ' is-opened' : ''}${v ? ` is-${v}` : ''}" data-id="${item.id}">
    ${img}
    <div class="story__body">
      <p class="story__meta">
        <span class="rubric" style="--c:${t?.color || '#555'}" title="${esc(why)}">${t ? `${t.emoji} ${t.label}` : 'Разное'}</span>
        ${item.topics.slice(1).map(x => `<span class="rubric rubric--minor">${esc(topicLabel(x))}</span>`).join('')}
        <span class="story__src">${esc(item.source)}</span>
        <time datetime="${esc(item.published || '')}">${esc(timeAgo(item.published))}</time>
        ${item.lang === 'en' ? '<span class="tag" title="Материал на английском">EN</span>' : ''}
        ${move}
      </p>
      <h3 class="story__title"><a href="${esc(item.link)}" target="_blank" rel="noopener noreferrer" data-open="${item.id}">${esc(item.title)}<span class="sr-only"> (откроется в новой вкладке)</span></a></h3>
      ${item.description ? `<p class="story__desc">${esc(item.description)}</p>` : ''}
      <div class="story__why">
        <span class="why__label">Почему в подборке · балл ${num(item.score, 2)}</span>
        <ul>${whyHtml(item)}</ul>
      </div>
      <div class="story__actions">
        <button type="button" class="vote vote--up" data-vote="up" aria-pressed="${v === 'up'}">👍 Интересно<span class="sr-only">: ${esc(item.title)}</span></button>
        <button type="button" class="vote vote--down" data-vote="down" aria-pressed="${v === 'down'}">👎 ${v === 'down' ? 'Вернуть в подборку' : 'Не интересно'}<span class="sr-only">: ${esc(item.title)}</span></button>
        <span class="story__opened">открыто</span>
      </div>
    </div>
  </article>`;
}

function sourcesHtml() {
  const d = ui.data;
  if (!d?.sources) return '';
  const failed = d.sources.filter(s => !s.ok);
  let html = '';
  if (d.simulated) html += `<div class="banner banner--info" role="status">🧪 Режим проверки: недоступность источников имитируется (параметр <code>fail</code>). <button type="button" class="link-btn" data-fail="">Вернуть обычный режим</button></div>`;
  if (d.stale) html += `<div class="banner banner--warn" role="status">⚠ ${esc(d.error || 'Источники недоступны.')} Показаны сохранённые новости от ${esc(new Date(d.stale.savedAt).toLocaleString('ru-RU'))}.</div>`;
  if (failed.length && failed.length < d.sources.length) {
    html += `<div class="banner banner--warn" role="status">⚠ Недоступно источников: ${failed.length} из ${d.sources.length} — ${failed.map(s => `<b>${esc(s.name)}</b> (${esc(s.error || 'ошибка')})`).join('; ')}. Новостей из них сейчас нет в подборке.</div>`;
  }
  html += `<details class="srcs"><summary>Источники: ${d.okCount} из ${d.total} работают${d.fetchedAt ? ` · загружено в ${hhmm(d.fetchedAt)}` : ''}${d.cached ? ' (из кэша)' : ''}</summary>
    <ul class="srcs__list">${d.sources.map(s => `<li class="${s.ok ? 'is-ok' : 'is-bad'}"><span aria-hidden="true">${s.ok ? '✓' : '✕'}</span>
      <a href="${esc(s.homepage)}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a>
      <span class="muted">${s.ok ? `${s.count} нов. · рубрика по умолчанию «${esc(topicLabel(s.topic))}»` : esc(s.error || 'недоступен')}</span></li>`).join('')}</ul>
    <div class="diag"><span class="muted small">Проверка состояний ошибки:</span>
      <button type="button" class="btn btn--ghost btn--sm" data-fail="all">Имитировать сбой всех</button>
      <button type="button" class="btn btn--ghost btn--sm" data-fail="tass,meduza">Сбой ТАСС и Meduza</button>
      ${ui.failMode ? '<button type="button" class="btn btn--ghost btn--sm" data-fail="">Обычный режим</button>' : ''}</div>
  </details>`;
  return html;
}

function explainHtml(ctx) {
  const p = ctx.state.profile;
  const s = ctx.state.news;
  const ints = p.interests.map(topicLabel);
  let html = `<p class="news-why__line"><b>Как сортируем:</b> интересы профиля (+${num(DEFAULT_PARAMS.interestPrimary)}), ваши слова и город, веса по вашим отметкам${s.adaptive ? '' : ' <span class="tag tag--off">выключены</span>'} и свежесть (до +${num(DEFAULT_PARAMS.freshMax)}, вдвое меньше каждые ${DEFAULT_PARAMS.freshHalfLifeH} ч). У каждой новости показан её расчёт.</p>`;
  html += ints.length || p.keywords.length || p.city
    ? `<p class="news-why__line"><b>Ваш профиль:</b> ${ints.length ? ints.join(', ') : 'темы не выбраны'}${p.keywords.length ? ` · слова: ${p.keywords.map(esc).join(', ')}` : ''}${p.city ? ` · город: ${esc(p.city)}` : ''} · <a href="#profile">изменить</a></p>`
    : `<p class="news-why__line news-why__hint">Интересы не выбраны — пока подборка учитывает только свежесть и ваши отметки. <a href="#profile">Выберите темы в профиле</a>, и порядок сразу пересчитается.</p>`;
  const c = ui.lastChange;
  if (c) {
    html += `<p class="news-why__change" role="status"><b>Пересчёт в ${hhmm(c.at)}:</b> ${esc(c.reason)}.${c.effects.length ? ` Изменения весов: ${esc(c.effects.join(' · '))}.` : ''} Итог: ▲ ${c.up} выше, ▼ ${c.down} ниже${c.entered ? `, ${c.entered} новых в первой десятке` : ''}.</p>`;
  }
  return html;
}

function skeleton(n = 4) {
  return Array.from({ length: n }, () => '<div class="story story--skel" aria-hidden="true"><div class="sk sk--meta"></div><div class="sk sk--title"></div><div class="sk sk--title sk--short"></div><div class="sk sk--line"></div></div>').join('');
}

export function render(ctx, { flipFrom = null } = {}) {
  const listEl = $('#news-list');
  const more = $('#news-more');
  const refreshBtn = $('#news-refresh');
  refreshBtn.disabled = ui.status === 'loading' || ui.refreshing;
  refreshBtn.textContent = ui.refreshing ? 'Обновляем…' : 'Обновить';
  listEl.setAttribute('aria-busy', String(ui.status === 'loading' || ui.refreshing));
  $('#news-why').innerHTML = explainHtml(ctx);

  if (ui.status === 'loading') {
    $('#news-meta').textContent = 'загрузка…';
    $('#news-tabs').innerHTML = '';
    $('#news-topics').innerHTML = '';
    $('#news-sources').innerHTML = '';
    listEl.innerHTML = `<p class="state state--loading"><span class="spinner" aria-hidden="true"></span> Загружаем свежие новости из RSS-лент…</p>${skeleton()}`;
    more.hidden = true;
    ctx.newsSummary = null;
    return;
  }
  if (ui.status === 'error') {
    $('#news-meta').textContent = 'нет данных';
    $('#news-tabs').innerHTML = '';
    $('#news-topics').innerHTML = '';
    $('#news-sources').innerHTML = ui.data?.sources ? sourcesHtml() : '';
    const failed = ui.data?.sources?.filter(s => !s.ok) || [];
    listEl.innerHTML = `<div class="state state--error" role="alert">
      <p class="state__title">Не удалось получить новости</p>
      <p>${esc(ui.error || 'Источники новостей недоступны.')} Мы не показываем вымышленные новости вместо настоящих.</p>
      ${failed.length ? `<ul class="state__list">${failed.slice(0, 6).map(s => `<li><b>${esc(s.name)}</b>: ${esc(s.error)}</li>`).join('')}${failed.length > 6 ? `<li>…и ещё ${failed.length - 6}</li>` : ''}</ul>` : ''}
      <button type="button" class="btn btn--primary" data-act="retry">Повторить</button>
      ${ui.failMode ? '<p class="small">Сейчас включена имитация сбоя — верните обычный режим в списке источников выше.</p>' : ''}
    </div>`;
    more.hidden = true;
    ctx.newsSummary = 'недоступны';
    return;
  }

  const { list, votes } = listFor(ctx);
  const fy = ui.tab === 'for-you' ? list : forYou(ctx);
  fy.forEach((x, i) => { x._pos = i; });
  ctx.newsSummary = `${fy.length} в подборке`;
  $('#news-meta').textContent = `${ui.data.items.length} новостей · ${ui.data.okCount}/${ui.data.total} источников`;
  const counts = { liked: Object.values(votes).filter(x => x === 'up').length, hidden: Object.values(votes).filter(x => x === 'down').length };
  renderInto($('#news-tabs'), TABS.map(([id, label]) => `<button type="button" data-tab="${id}" data-focus="tab-${id}" aria-pressed="${ui.tab === id}">${label}${counts[id] !== undefined ? ` <span class="count">${counts[id]}</span>` : ''}</button>`).join(''));

  const interests = new Set(ctx.state.profile.interests);
  const topicCounts = {};
  for (const it of list) for (const t of it.topics) topicCounts[t] = (topicCounts[t] || 0) + 1;
  if (ui.topic !== 'all' && !topicCounts[ui.topic]) topicCounts[ui.topic] = 0;
  const topicOrder = TOPICS.filter(t => topicCounts[t.id] !== undefined).sort((a, b) => (interests.has(b.id) - interests.has(a.id)) || topicCounts[b.id] - topicCounts[a.id]);
  renderInto($('#news-topics'), `<button type="button" class="chip chip--sm${ui.topic === 'all' ? ' is-on' : ''}" data-topic="all" data-focus="nt-all" aria-pressed="${ui.topic === 'all'}">Все <span class="count">${list.length}</span></button>` +
    topicOrder.map(t => `<button type="button" class="chip chip--sm${ui.topic === t.id ? ' is-on' : ''}" data-topic="${t.id}" data-focus="nt-${t.id}" aria-pressed="${ui.topic === t.id}" style="--c:${t.color}">${interests.has(t.id) ? '★ ' : ''}${t.label} <span class="count">${topicCounts[t.id]}</span></button>`).join(''));
  $('#news-sources').innerHTML = sourcesHtml();

  const filtered = ui.topic === 'all' ? list : list.filter(i => i.topics.includes(ui.topic));
  if (!filtered.length) {
    const msg = {
      liked: 'Пока нет новостей с отметкой «Интересно». Отметьте понравившиеся — подборка начнёт учитывать их темы, источники и слова.',
      hidden: 'Скрытых новостей нет. Кнопка «Не интересно» убирает новость сюда и понижает похожие.',
    }[ui.tab] || (ui.topic !== 'all' ? `Сейчас нет новостей с темой «${topicLabel(ui.topic)}». Выберите другую тему или «Все».` : 'Новостей нет.');
    listEl.innerHTML = `<p class="state state--empty">${esc(msg)}</p>`;
    more.hidden = true;
    return;
  }
  const shown = filtered.slice(0, ui.show);
  listEl.innerHTML = shown.map((it, i) => storyHtml(ctx, it, i, votes)).join('');
  flipPlay(listEl, flipFrom);
  more.hidden = filtered.length <= ui.show;
  more.textContent = `Показать ещё (${Math.min(PAGE, filtered.length - ui.show)} из ${filtered.length - ui.show})`;
}
