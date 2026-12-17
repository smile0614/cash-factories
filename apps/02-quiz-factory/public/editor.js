// Редактор «Фабрики опросников»: темы → материалы → генерация (этапы) → правка и проверка вопросов → адаптация.
import {
  api, h, clear, append, fmtNum, fmtDate, fmtYmd, plural, mediaUrl, mediaFigure, creditLine, sourcesBlock, toast,
  errorBox, loadingBox, emptyBox, parseHash, sparkline, TREND,
} from './common.js';

const main = document.getElementById('main');
const state = {
  meta: null,
  wiki: localStorage.getItem('qf-wiki') || 'ru',
  topics: {},          // wiki -> {data|error|loading}
  jobs: {},            // topicKey -> jobId
  sample: null,
  quizFilter: 'all',
};
let viewToken = 0;

const STATUS_CLASS = { generated: 'st-generated', edited: 'st-edited', approved: 'st-approved', rejected: 'st-rejected' };
const QUIZ_CLASS = { draft: 'qs-draft', review: 'qs-review', ready: 'qs-ready' };
const LETTERS = 'АБВГДЕ';

async function ensureMeta() {
  if (!state.meta) state.meta = await api('/meta');
  return state.meta;
}

function setTab(tab) {
  for (const a of document.querySelectorAll('.tabs a')) {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
}

async function router() {
  const { parts, query } = parseHash();
  const token = ++viewToken;
  try {
    await ensureMeta();
  } catch (e) {
    clear(main).append(errorBox(`Не удалось связаться с сервером: ${e.message}`, router));
    return;
  }
  if (token !== viewToken) return;
  const [section] = parts;
  if (!section || section === 'topic') {
    setTab('topics');
    const sel = section === 'topic' ? (parts[1] === 'sample' ? { sample: true } : { wiki: parts[1], title: parts.slice(2).join('/') }) : null;
    return viewTopics(sel, token);
  }
  if (section === 'quizzes') { setTab('quizzes'); return viewQuizzes(token); }
  if (section === 'quiz') { setTab('quizzes'); return viewQuiz(parts[1], token, query); }
  if (section === 'adapt') { setTab('adapt'); return viewAdapt(token); }
  clear(main).append(emptyBox('Страница не найдена', 'Такого раздела нет.', h('a', { class: 'btn', href: '#/' }, 'К темам')));
}
window.addEventListener('hashchange', router);

const topicHref = sel => (sel.sample ? '#/topic/sample' : `#/topic/${sel.wiki}/${encodeURIComponent(sel.title)}`);
const topicKeyOf = m => `${m.sample ? 'sample' : m.wiki}:${m.title}`;

// =====================================================================
// ТЕМЫ
// =====================================================================
function viewTopics(sel, token) {
  if (main.dataset.view !== 'topics') {
    clear(main);
    main.dataset.view = 'topics';
    append(main, h('div', { class: 'layout-topics' },
      h('aside', { class: 'topics-col', 'aria-label': 'Популярные темы' }, h('div', { class: 'card', id: 'topics-card' })),
      h('section', { id: 'topic-detail', 'aria-live': 'polite' })));
    renderTopicsCard();
    if (!state.topics[state.wiki]) loadTopics(state.wiki);
  } else {
    renderTopicList();
  }
  const detail = document.getElementById('topic-detail');
  if (!sel) return renderWelcome(detail);
  return renderTopicDetail(detail, sel, token);
}

function renderTopicsCard() {
  const card = document.getElementById('topics-card');
  if (!card) return;
  clear(card);
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Раздел Википедии' },
    state.meta.wikis.map(w => h('button', { type: 'button', 'aria-pressed': String(state.wiki === w.key), title: w.label, onClick: () => {
      state.wiki = w.key; localStorage.setItem('qf-wiki', w.key); renderTopicsCard(); if (!state.topics[w.key]?.data) loadTopics(w.key);
    } }, w.key.toUpperCase())));
  const results = h('ul', { class: 'search-results', hidden: true });
  let timer;
  const input = h('input', { type: 'search', placeholder: 'Или найдите свою тему…', 'aria-label': 'Поиск темы в Википедии', autocomplete: 'off', onInput: e => {
    clearTimeout(timer);
    const q = e.target.value.trim();
    if (q.length < 2) { results.hidden = true; return; }
    timer = setTimeout(async () => {
      clear(results).append(h('li', { class: 'muted', style: { padding: '6px 10px' } }, 'Ищу…')); results.hidden = false;
      try {
        const r = await api(`/search?wiki=${state.wiki}&q=${encodeURIComponent(q)}`);
        clear(results);
        if (!r.items.length) append(results, h('li', { class: 'muted', style: { padding: '6px 10px' } }, 'Ничего не найдено'));
        for (const it of r.items) append(results, h('li', {}, h('button', { type: 'button', onClick: () => { results.hidden = true; input.value = ''; location.hash = topicHref({ wiki: state.wiki, title: it.title }); } }, it.title)));
      } catch (err) { clear(results).append(h('li', { class: 'form-error', style: { padding: '6px 10px' } }, err.message)); }
    }, 300);
  }, onKeydown: e => { if (e.key === 'Escape') results.hidden = true; } });
  append(card, 
    h('div', { class: 'panel-title' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Источник тем'), h('h2', {}, 'Популярно вчера')), h('div', { class: 'row' }, seg,
      h('button', { type: 'button', class: 'btn btn-small', title: 'Загрузить рейтинг заново', 'aria-label': 'Обновить список тем', onClick: () => loadTopics(state.wiki, true) }, '↻'))),
    h('div', { class: 'search' }, input, results),
    h('div', { id: 'topic-list-host', style: { minHeight: 0, display: 'flex', flexDirection: 'column' } }));
  renderTopicList();
}

async function loadTopics(wiki, refresh = false) {
  state.topics[wiki] = { loading: true };
  renderTopicList();
  try {
    const data = await api(`/topics?wiki=${wiki}${refresh ? '&refresh=1' : ''}`);
    state.topics[wiki] = { data };
  } catch (e) {
    state.topics[wiki] = { error: e.message };
  }
  if (wiki === state.wiki) renderTopicList();
}

function currentSel() {
  const { parts } = parseHash();
  if (parts[0] !== 'topic') return null;
  return parts[1] === 'sample' ? { sample: true } : { wiki: parts[1], title: parts.slice(2).join('/') };
}

function renderTopicList() {
  const host = document.getElementById('topic-list-host');
  if (!host) return;
  clear(host);
  const t = state.topics[state.wiki];
  const sel = currentSel();
  const sampleBtn = state.meta.sampleAvailable ? h('li', {}, h('button', { type: 'button', class: 'topic-item', 'aria-current': String(Boolean(sel?.sample)), onClick: () => { location.hash = '#/topic/sample'; } },
    h('span', { class: 'topic-rank' }, '⛁'), h('span', { class: 'topic-name' }, 'Руссо-Балт'), h('span', { class: 'chip chip-sample' }, 'офлайн'),
    h('span', { class: 'topic-meta' }, 'Кэшированный пример — работает без сети'))) : null;
  if (!t || t.loading) {
    append(host, loadingBox('Загружаю рейтинг просмотров Википедии…'), h('div', { class: 'topic-list', style: { marginTop: '10px' } }, [1, 2, 3, 4, 5].map(() => h('div', { class: 'skeleton', style: { height: '54px' } }))));
    return;
  }
  if (t.error) {
    append(host, errorBox(`Не удалось получить популярные темы: ${t.error}`, () => loadTopics(state.wiki, true),
      state.meta.sampleAvailable ? h('a', { class: 'btn', href: '#/topic/sample' }, 'Открыть офлайн-пример') : null));
    append(host, h('ul', { class: 'topic-list', style: { marginTop: '10px' } }, sampleBtn));
    return;
  }
  const d = t.data;
  if (!d.items.length) {
    append(host, emptyBox('Нет подходящих тем', 'Рейтинг пуст после фильтрации служебных страниц.'));
    return;
  }
  const list = h('ul', { class: 'topic-list' });
  for (const it of d.items) {
    const tr = TREND[it.kind] || TREND.unknown;
    const isSel = sel && !sel.sample && sel.wiki === it.wiki && sel.title === it.title;
    append(list, h('li', {}, h('button', { type: 'button', class: 'topic-item', 'aria-current': String(Boolean(isSel)), title: it.why, onClick: () => { location.hash = topicHref(it); } },
      h('span', { class: 'topic-rank' }, `#${it.rank}`),
      h('span', { class: 'topic-name' }, it.title),
      sparkline(it.series, { width: 64, height: 24 }),
      h('span', { class: 'topic-meta' }, h('span', {}, `${fmtNum(it.views)} просм.`),
        h('span', { class: 'trend' }, `${tr.icon} ${tr.label}${it.ratio != null && it.kind !== 'steady' && it.kind !== 'cooling' ? ` ×${String(it.ratio).replace('.', ',')}` : ''}`)))));
  }
  append(list, sampleBtn);
  append(host, list, h('div', { class: 'list-foot' }, `${d.source.name}: ${d.source.metric}. Дата: ${fmtYmd(d.date)}. `,
    h('a', { href: d.source.url, target: '_blank', rel: 'noopener' }, 'исходные данные'), d.notes?.length ? h('div', { class: 'form-error' }, `Часть истории не загрузилась: ${d.notes.length} дн.`) : null));
}

function renderWelcome(detail) {
  clear(detail).append(h('div', { class: 'card' },
    h('div', { class: 'eyebrow' }, 'Как это работает'),
    h('h1', {}, 'Из популярной темы — пять викторин'),
    h('ol', {},
      h('li', {}, 'Слева — статьи Википедии, которые вчера читали чаще всего. Рядом с каждой — почему она популярна: всплеск, рост или стабильный интерес.'),
      h('li', {}, 'Выберите тему и посмотрите исходные материалы: текст статьи с номером ревизии, изображения с лицензиями, связанные статьи.'),
      h('li', {}, 'Нажмите «Создать 5 опросников» — конвейер из пяти этапов извлечёт факты и соберёт вопросы разных механик.'),
      h('li', {}, 'Проверьте и исправьте вопросы, переведите опросник в «готов к публикации» и сыграйте в него в игровом зале.')),
    h('p', { class: 'muted' }, 'Нет сети? Откройте офлайн-пример «Руссо-Балт» в конце списка тем.')));
}

async function renderTopicDetail(detail, sel, token) {
  clear(detail).append(loadingBox(sel.sample ? 'Открываю кэшированный пример…' : `Загружаю материалы «${sel.title}»: текст, изображения, связанные статьи…`));
  let m;
  try {
    m = await api(sel.sample ? '/materials?sample=1' : `/materials?wiki=${sel.wiki}&title=${encodeURIComponent(sel.title)}`);
  } catch (e) {
    if (token !== viewToken) return;
    clear(detail).append(errorBox(`Не удалось загрузить материалы: ${e.message}`, () => renderTopicDetail(detail, sel, viewToken),
      state.meta.sampleAvailable ? h('a', { class: 'btn', href: '#/topic/sample' }, 'Открыть офлайн-пример') : null));
    return;
  }
  if (token !== viewToken) return;
  const key = topicKeyOf(m);
  clear(detail);

  // --- шапка и популярность
  const pop = m.popularity;
  const head = h('div', { class: 'card' },
    h('div', { class: 'topic-head' },
      h('div', {},
        h('div', { class: 'row' }, h('span', { class: 'eyebrow' }, `Тема · ${m.wiki}.wikipedia.org`), m.sample ? h('span', { class: 'chip chip-sample' }, 'кэшированный пример') : null),
        h('h1', {}, m.title),
        m.description ? h('p', { class: 'muted', style: { margin: 0 } }, m.description) : null,
        h('div', { class: 'topic-links' },
          h('a', { href: m.url, target: '_blank', rel: 'noopener' }, 'Статья в Википедии ↗'),
          m.oldidUrl ? h('a', { href: m.oldidUrl, target: '_blank', rel: 'noopener' }, `Ревизия ${m.revid} от ${fmtDate(m.revTimestamp)} ↗`) : null,
          h('span', { class: 'muted' }, `Материалы получены ${fmtDate(m.fetchedAt)}`),
          !m.sample ? h('button', { type: 'button', class: 'btn btn-small', onClick: async (e) => { e.target.disabled = true; try { await api(`/materials?wiki=${m.wiki}&title=${encodeURIComponent(m.title)}&refresh=1`); toast('Материалы обновлены', 'ok'); renderTopicDetail(detail, sel, viewToken); } catch (err) { toast(err.message, 'error'); e.target.disabled = false; } } }, 'Обновить материалы') : null),
        m.sample ? h('p', { class: 'muted' }, m.sampleNote) : null),
      m.lead_image || m.images[0] ? h('div', { class: 'lead-img' }, mediaFigure({ ...(m.images[0] || {}), url: m.images[0]?.thumb || m.lead_image.thumb }, { alt: `Иллюстрация к статье «${m.title}»`, credit: false })) : null),
    pop ? h('div', { class: 'popularity' },
      h('div', {}, h('div', { class: 'big' }, fmtNum(pop.views)), h('div', { style: { fontSize: '.8rem' } }, `просмотров за ${fmtYmd(pop.date)}`), pop.rank ? h('div', { style: { fontSize: '.8rem' } }, `#${pop.rank} в рейтинге`) : null),
      h('div', {}, h('div', { class: 'row' }, h('strong', {}, `Почему популярна: ${(TREND[pop.kind] || TREND.unknown).label}`), pop.series ? sparkline(pop.series, { width: 150, height: 40 }) : null),
        h('p', {}, pop.why), pop.source ? h('p', { style: { fontSize: '.8rem' } }, 'Источник: ', h('a', { href: pop.source.url, target: '_blank', rel: 'noopener' }, pop.source.name)) : null))
      : h('div', { class: 'popularity' }, h('div', { class: 'big' }, '—'), h('p', {}, 'Тема выбрана через поиск: её нет во вчерашнем топе, поэтому показатель популярности не рассчитан.')));
  append(detail, head);

  // --- генерация
  const genHost = h('div', { class: 'gen' });
  const failSel = h('select', { id: 'simfail' }, h('option', { value: '' }, 'нет'), state.meta.stages.map(s => h('option', { value: s.key }, s.label)));
  const quizHost = h('div', {});
  const onDone = () => loadTopicQuizzes(key, quizHost);
  const genBtn = h('button', { type: 'button', class: 'btn btn-primary', onClick: () => startJob({ wiki: m.wiki, title: m.title, sample: m.sample, simulateFail: failSel.value || undefined }, key, genHost, genBtn, onDone) }, 'Создать 5 опросников');
  append(detail, h('div', { class: 'card', style: { marginTop: '16px' } },
    h('div', { class: 'panel-title' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Конвейер'), h('h2', {}, 'Генерация опросников')),
      h('div', { class: 'gen-controls' }, h('label', { for: 'simfail', title: 'Для проверки обработки ошибок: этап один раз завершится сбоем' }, 'Имитировать сбой этапа:', failSel), genBtn)),
    h('p', { class: 'muted', style: { margin: 0 } }, 'Пять опросников разных механик: выбор ответа, правда/вымысел, ввод года, хронология, сопоставление и угадывание по картинке. Каждый вопрос хранит ссылки на источник.'),
    genHost));
  if (state.jobs[key]) pollJob(state.jobs[key], genHost, genBtn, key, onDone);

  // --- опросники темы
  append(detail, h('div', { class: 'card', style: { marginTop: '16px' } }, h('div', { class: 'panel-title' }, h('h2', {}, 'Опросники по теме'), h('a', { href: '#/quizzes' }, 'Все опросники →')), quizHost));
  loadTopicQuizzes(key, quizHost);

  // --- материалы
  const tabs = [
    { key: 'text', label: `Текст статьи` },
    { key: 'images', label: `Изображения (${m.images.length})` },
    { key: 'related', label: `Связанные статьи (${m.related.length})` },
    { key: 'how', label: 'Как создаются вопросы' },
  ];
  const panel = h('div', { role: 'tabpanel', id: 'mat-panel' });
  const tabBar = h('div', { class: 'mat-tabs', role: 'tablist', 'aria-label': 'Исходные материалы' });
  function show(k) {
    for (const b of tabBar.children) b.setAttribute('aria-selected', String(b.dataset.k === k));
    clear(panel).append(renderMaterialsTab(k, m));
  }
  for (const t of tabs) append(tabBar, h('button', { type: 'button', role: 'tab', 'aria-controls': 'mat-panel', dataset: { k: t.key }, onClick: () => show(t.key) }, t.label));
  append(detail, h('div', { class: 'card', style: { marginTop: '16px' } }, h('div', { class: 'eyebrow' }, 'Что видит генератор'), h('h2', {}, 'Исходные материалы'), tabBar, panel));
  show('text');
}

function renderMaterialsTab(k, m) {
  if (k === 'text') {
    const box = h('div', { class: 'article-text' });
    const lines = m.extract.split('\n');
    const sections = [{ heading: 'Вступление', paras: [] }];
    for (const line of lines) {
      const mm = line.match(/^(={2,6})\s*(.*?)\s*\1\s*$/);
      if (mm) sections.push({ heading: mm[2], level: mm[1].length, paras: [] });
      else if (line.trim()) sections.at(-1).paras.push(line.trim());
    }
    const skip = /^(примечани|литератур|ссылки|см\.? также|источник|комментари|библиограф|notes|references|external links|see also|further reading|bibliography)/i;
    append(box, h('p', { class: 'muted' }, `${fmtNum(m.extract.length)} символов, ${sections.length} разделов. Текст: Википедия, `, h('a', { href: m.license?.url, target: '_blank', rel: 'noopener' }, m.license?.text || 'CC BY-SA'), '. Разделы «Примечания», «Литература» и т. п. генератор пропускает.'));
    sections.forEach((s, i) => {
      if (!s.paras.length && !s.heading) return;
      const skipped = skip.test(s.heading);
      append(box, h('details', { open: i === 0, class: skipped ? 'skipped' : '' }, h('summary', {}, s.heading, skipped ? ' — не используется' : '', h('span', { class: 'muted' }, ` · ${s.paras.length} абз.`)),
        s.paras.map(p => h('p', {}, p))));
    });
    return box;
  }
  if (k === 'images') {
    const skipped = (m.skippedImages || []).length ? h('details', { class: 'trace' }, h('summary', {}, `Служебные изображения — не используются (${m.skippedImages.length})`),
      h('ul', { class: 'history' }, m.skippedImages.map(i => h('li', {}, h('a', { href: i.descriptionUrl || i.thumb, target: '_blank', rel: 'noopener' }, String(i.file).replace(/^[^:]+:/, '')), ` — ${i.reason}`)))) : null;
    if (!m.images.length) return h('div', {}, emptyBox('Содержательных изображений нет', 'В статье нет подходящих иллюстраций с Wikimedia Commons (значки, логотипы и карты не считаются). Картиночный опросник будет построен по изображениям связанных статей.'), skipped);
    return h('div', {}, h('p', { class: 'muted' }, 'Только файлы Wikimedia Commons со свободной лицензией. Значки статусов, логотипы, флаги, карты и картинки меньше 150 px отфильтрованы.'), skipped,
      h('div', { class: 'img-grid' }, m.images.map(img => h('div', { class: 'img-card' },
        mediaFigure({ url: img.thumb, author: img.author, license: img.license, licenseUrl: img.licenseUrl, descriptionUrl: img.descriptionUrl }, { alt: img.description || img.name }),
        img.description ? h('p', { class: 'desc' }, img.description) : null))));
  }
  if (k === 'related') {
    if (!m.related.length) return emptyBox('Связанных статей нет', 'Не удалось найти ссылки или похожие статьи.');
    return h('div', {}, h('p', { class: 'muted' }, 'Ссылки из статьи (отсортированы по числу упоминаний в тексте) и «похожие» статьи из поиска Википедии. Используются как варианты ответов, для сопоставления и угадывания по картинке.'),
      h('div', { class: 'rel-list' }, m.related.map(r => h('div', { class: 'rel' },
        r.image ? h('img', { class: 'thumb', src: mediaUrl(r.image.thumb), alt: '', loading: 'lazy', onError: e => { e.target.replaceWith(h('div', { class: 'ph' }, '?')); } }) : h('div', { class: 'ph', 'aria-hidden': 'true' }, (r.displayTitle || r.title)[0]),
        h('div', {}, h('a', { href: r.url, target: '_blank', rel: 'noopener' }, r.title),
          h('div', { class: 'row', style: { marginTop: '2px' } }, h('span', { class: 'chip' }, r.source === 'morelike' ? 'похожая статья' : 'ссылка из статьи'), r.mentions ? h('span', { class: 'chip' }, `упоминаний: ${r.mentions}`) : null),
          r.description ? h('p', {}, r.description) : null)))));
  }
  return renderHowTo();
}

function renderHowTo() {
  return h('div', {},
    h('p', {}, 'Вопросы создаются правилами, без языковой модели, только из текста и медиа выбранной статьи. Цепочка: предложение статьи → «опорное значение» (год, число, упоминание связанной статьи) → шаблон вопроса → варианты ответа → проверка. Каждый вопрос хранит ссылку на ревизию статьи и точную цитату.'),
    h('div', { class: 'tpl-list' }, state.meta.templates.map(t => h('div', { class: 'tpl' },
      h('div', { class: 'row' }, h('strong', {}, t.label), h('span', { class: 'chip' }, t.mechanicLabel), t.media ? h('span', { class: 'chip chip-amber' }, 'медиа') : null),
      h('p', {}, t.about), h('p', { class: 'muted' }, `Начальная сложность (рейтинг Эло): ${t.prior}`)))),
    h('h3', { style: { marginTop: '16px' } }, 'Пять опросников'),
    h('ul', {}, state.meta.themes.map(t => h('li', {}, `${t.emoji} ${t.title} — ${t.description} Шаблоны: ${t.templates.map(k => state.meta.templates.find(x => x.key === k)?.label).join(', ')}.`))),
    h('p', { class: 'muted' }, 'Количество вопросов каждого шаблона пропорционально его весу (см. «Адаптация»): шаблоны, которые редактор часто отклоняет, используются реже, а ниже порога — не используются вовсе.'));
}

async function loadTopicQuizzes(key, host) {
  clear(host).append(loadingBox('Загружаю опросники…'));
  try {
    const r = await api(`/quizzes?topic=${encodeURIComponent(key)}`);
    clear(host);
    if (!r.items.length) { append(host, emptyBox('Опросников по этой теме ещё нет', 'Нажмите «Создать 5 опросников» выше.')); return; }
    const gens = groupBy(r.items, q => q.generationId);
    for (const [gid, items] of gens) {
      append(host, h('div', { class: 'group-title' }, h('h3', { style: { margin: 0 } }, `Генерация от ${fmtDate(items[0].createdAt)}`), h('span', { class: 'muted mono' }, gid)), h('div', { class: 'quiz-grid' }, items.map(quizCard)));
    }
  } catch (e) {
    clear(host).append(errorBox(e.message, () => loadTopicQuizzes(key, host)));
  }
}

function groupBy(arr, fn) {
  const m = new Map();
  for (const x of arr) { const k = fn(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
  return m;
}

function quizCard(q) {
  const c = q.counts;
  const seg = (n, color) => (n ? h('span', { style: { width: `${(100 * n) / q.total}%`, background: `var(${color})` } }) : null);
  return h('a', { class: 'quiz-card', href: `#/quiz/${q.id}` },
    h('div', { class: 'qc-top' }, h('span', { class: 'emoji', 'aria-hidden': 'true' }, q.emoji), h('span', { class: `status ${QUIZ_CLASS[q.status]}` }, q.statusLabel)),
    h('strong', {}, q.title),
    h('div', { class: 'qc-meta' }, h('span', {}, `${q.active} ${plural(q.active, 'вопрос', 'вопроса', 'вопросов')}`), h('span', {}, '·'), h('span', {}, q.mechanics.map(x => x.label).join(', ')), q.media ? h('span', {}, `· 🖼 ${q.media}`) : null),
    h('div', { class: 'progress-mini', title: `создано ${c.generated}, отредактировано ${c.edited}, проверено ${c.approved}, отклонено ${c.rejected}` },
      seg(c.approved, '--st-approved'), seg(c.edited, '--st-edited'), seg(c.generated, '--st-generated'), seg(c.rejected, '--st-rejected')),
    h('div', { class: 'qc-meta' }, `проверено ${c.approved}/${q.total}`, c.edited ? ` · правок ${c.edited}` : '', q.plays ? ` · сыграно ${q.plays}` : ''));
}

// ---------- конвейер генерации ----------
async function startJob(body, key, host, btn, onDone) {
  btn.disabled = true;
  clear(host).append(loadingBox('Запускаю генерацию…'));
  try {
    const r = await api('/generate', { method: 'POST', body });
    state.jobs[key] = r.jobId;
    pollJob(r.jobId, host, btn, key, onDone);
  } catch (e) {
    btn.disabled = false;
    clear(host).append(errorBox(`Генерация не запустилась: ${e.message}`, () => startJob(body, key, host, btn, onDone)));
  }
}

const announced = new Set();
async function pollJob(jobId, host, btn, key, onDone) {
  let job;
  try {
    job = await api(`/jobs/${jobId}`);
  } catch (e) {
    clear(host).append(errorBox(`Не удалось получить состояние генерации: ${e.message}`, () => pollJob(jobId, host, btn, key, onDone)));
    btn.disabled = false;
    return;
  }
  if (!host.isConnected) return;
  renderJob(job, host, btn, key, onDone);
  if (job.status === 'running' || job.status === 'queued') { btn.disabled = true; setTimeout(() => pollJob(jobId, host, btn, key, onDone), 700); }
  else {
    btn.disabled = false;
    if (job.status === 'done' && !announced.has(jobId)) {
      announced.add(jobId);
      toast('Пять опросников созданы', 'ok');
      onDone?.();
    }
  }
}

function renderJob(job, host, btn, key, onDone) {
  clear(host);
  const icon = { pending: '', running: '', done: '✓', failed: '✕' };
  append(host, h('ol', { class: 'stepper', 'aria-label': 'Этапы генерации' }, job.stages.map((s, i) => h('li', { class: `step ${s.status}`, 'aria-current': s.status === 'running' ? 'step' : null },
    h('div', { class: 'step-head' }, h('span', { class: 'step-dot', 'aria-hidden': 'true' }, icon[s.status] || String(i + 1)), h('span', {}, s.label),
      h('span', { class: 'sr-only' }, { pending: 'ожидает', running: 'выполняется', done: 'готово', failed: 'ошибка' }[s.status])),
    s.message || s.error ? h('div', { class: 'step-msg' }, s.error || s.message) : null))));
  if (job.status === 'failed') {
    const st = job.stages.find(s => s.key === job.failedStage);
    append(host, errorBox(job.error, null, h('button', { type: 'button', class: 'btn btn-primary', onClick: async (e) => {
      e.target.disabled = true;
      try { await api(`/jobs/${job.id}/retry`, { method: 'POST' }); btn.disabled = true; pollJob(job.id, host, btn, key, onDone); }
      catch (err) { toast(err.message, 'error'); e.target.disabled = false; }
    } }, `Повторить с этапа «${st?.label}»`)));
    append(host, h('p', { class: 'muted', style: { margin: 0 } }, `Попытка ${job.attempts}. Уже выполненные этапы не повторяются — их результаты сохранены.`));
  }
  if (job.status === 'done') {
    if (job.warnings?.length) append(host, h('div', { class: 'form-note' }, h('strong', {}, 'Предупреждения: '), job.warnings.join(' ')));
    const tlabel = k => state.meta.templates.find(t => t.key === k)?.label || k;
    append(host, h('details', { class: 'trace' }, h('summary', {}, 'Как распределились шаблоны (с учётом весов адаптации)'),
      h('div', { class: 'table-wrap' }, h('table', { class: 'alloc' }, h('thead', {}, h('tr', {}, h('th', {}, 'Опросник'), h('th', {}, 'Шаблоны → число вопросов'))),
        h('tbody', {}, (job.allocation || []).map(a => h('tr', {}, h('td', {}, a.title), h('td', {}, Object.entries(a.counts).map(([k, n]) => `${tlabel(k)} ×${n} (вес ${(job.weights?.[k] ?? 1).toFixed(2)})`).join(', '), a.notes.length ? h('div', { class: 'muted' }, a.notes.join(' ')) : null)))))),
      job.excluded?.length ? h('p', { class: 'form-error' }, `Исключены из-за низкого веса: ${job.excluded.map(tlabel).join(', ')}`) : null));
    if (job.result?.quizIds) append(host, h('div', { class: 'row' }, h('strong', {}, 'Готово:'), job.result.quizIds.map((id, i) => h('a', { class: 'btn btn-small', href: `#/quiz/${id}` }, `${state.meta.themes[i]?.emoji || ''} ${state.meta.themes[i]?.title || 'Опросник'}`))));
  }
}

// =====================================================================
// СПИСОК ОПРОСНИКОВ
// =====================================================================
async function viewQuizzes(token) {
  main.dataset.view = 'quizzes';
  clear(main).append(loadingBox('Загружаю опросники…'));
  let r;
  try { r = await api('/quizzes'); } catch (e) { if (token === viewToken) clear(main).append(errorBox(e.message, router)); return; }
  if (token !== viewToken) return;
  clear(main);
  const filters = [['all', 'Все'], ['draft', 'Черновики'], ['review', 'На проверке'], ['ready', 'Готовы к публикации']];
  const host = h('div', {});
  const bar = h('div', { class: 'seg', role: 'group', 'aria-label': 'Фильтр по статусу' }, filters.map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(state.quizFilter === k), onClick: () => { state.quizFilter = k; viewQuizzes(viewToken); } }, l)));
  append(main, h('div', { class: 'panel-title' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Редакция'), h('h1', {}, 'Опросники')), bar), host);
  const items = r.items.filter(q => state.quizFilter === 'all' || q.status === state.quizFilter);
  if (!r.items.length) { append(host, emptyBox('Опросников пока нет', 'Выберите популярную тему и нажмите «Создать 5 опросников».', h('a', { class: 'btn btn-primary', href: '#/' }, 'К темам'))); return; }
  if (!items.length) { append(host, emptyBox('Нет опросников с таким статусом', 'Измените фильтр.')); return; }
  for (const [, group] of groupBy(items, q => q.topicKey)) {
    const t = group[0].topic;
    append(host, h('div', { class: 'group-title' }, h('h2', { style: { margin: 0 } }, h('a', { href: topicHref(t) }, t.title)), t.sample ? h('span', { class: 'chip chip-sample' }, 'пример') : h('span', { class: 'chip' }, `${t.wiki}.wikipedia`), h('span', { class: 'muted' }, `${group.length} ${plural(group.length, 'опросник', 'опросника', 'опросников')}`)),
      h('div', { class: 'quiz-grid' }, group.map(quizCard)));
  }
}

// =====================================================================
// РЕДАКТОР ОПРОСНИКА
// =====================================================================
async function viewQuiz(id, token, query) {
  main.dataset.view = 'quiz';
  clear(main).append(loadingBox('Загружаю опросник…'));
  let quiz;
  try { quiz = await api(`/quizzes/${id}`); } catch (e) { if (token === viewToken) clear(main).append(errorBox(e.message, router, h('a', { class: 'btn', href: '#/quizzes' }, 'К списку'))); return; }
  if (token !== viewToken) return;
  clear(main);
  const headHost = h('div', {});
  const list = h('div', { class: 'qlist' });
  append(main, headHost, list);
  const ctx = { quiz, headHost, list };
  renderQuizHead(ctx);
  quiz.questions.forEach((q, i) => append(list, renderQuestion(ctx, q, i)));
  if (query.q) document.getElementById(`q-${query.q}`)?.scrollIntoView({ block: 'center' });
}

async function refreshQuiz(ctx, qid) {
  try {
    ctx.quiz = await api(`/quizzes/${ctx.quiz.id}`);
    renderQuizHead(ctx);
    if (qid) {
      const idx = ctx.quiz.questions.findIndex(q => q.id === qid);
      const old = document.getElementById(`q-${qid}`);
      if (old && idx >= 0) old.replaceWith(renderQuestion(ctx, ctx.quiz.questions[idx], idx));
    } else {
      clear(ctx.list);
      ctx.quiz.questions.forEach((q, i) => ctx.list.append(renderQuestion(ctx, q, i)));
    }
  } catch (e) { toast(`Не удалось обновить: ${e.message}`, 'error'); }
}

function renderQuizHead(ctx) {
  const q = ctx.quiz;
  const c = q.counts;
  const active = q.total - c.rejected;
  const pending = active - c.approved;
  const setStatus = async (status, btn) => {
    btn.disabled = true;
    try { await api(`/quizzes/${q.id}/status`, { method: 'POST', body: { status } }); toast(`Статус: ${state.meta.quizStatus[status]}`, 'ok'); await refreshQuiz(ctx); }
    catch (e) { toast(e.message, 'error'); btn.disabled = false; }
  };
  const actions = h('div', { class: 'quiz-actions' });
  if (q.status === 'draft') append(actions, h('button', { type: 'button', class: 'btn', onClick: e => setStatus('review', e.currentTarget) }, 'Отправить на проверку'));
  if (q.status !== 'ready') {
    append(actions, h('button', { type: 'button', class: 'btn', disabled: !(c.generated + c.edited), title: 'Подтвердить все созданные и отредактированные вопросы', onClick: async e => {
      if (!confirm(`Подтвердить ${c.generated + c.edited} непроверенных вопросов? Каждый вопрос стоит прочитать — массовое подтверждение не влияет на веса генератора.`)) return;
      e.currentTarget.disabled = true;
      try { const r = await api(`/quizzes/${q.id}/approve-all`, { method: 'POST' }); toast(`Подтверждено: ${r.approved}`, 'ok'); await refreshQuiz(ctx); } catch (err) { toast(err.message, 'error'); }
    } }, 'Подтвердить все'));
    append(actions, h('button', { type: 'button', class: 'btn btn-primary', 'aria-disabled': String(pending > 0 || active < 3), title: pending > 0 ? `Не проверено вопросов: ${pending}` : 'Отметить как готовый к публикации',
      onClick: e => (pending > 0 || active < 3 ? toast(pending > 0 ? `Сначала проверьте вопросы: ещё ${pending} не подтверждены` : 'Нужно минимум 3 активных вопроса', 'error') : setStatus('ready', e.currentTarget)) }, 'Готов к публикации ✓'));
  } else append(actions, h('button', { type: 'button', class: 'btn', onClick: e => setStatus('review', e.currentTarget) }, 'Вернуть на проверку'));
  if (q.status !== 'draft') append(actions, h('button', { type: 'button', class: 'btn btn-ghost', onClick: e => setStatus('draft', e.currentTarget) }, 'В черновик'));
  append(actions, h('a', { class: 'btn btn-play', href: `play.html#/quiz/${q.id}` }, 'Пройти ▶'));

  const gen = q.generation;
  const alloc = q.allocation;
  const tlabel = k => state.meta.templates.find(t => t.key === k)?.label || k;
  clear(ctx.headHost).append(
    h('nav', { class: 'crumbs', 'aria-label': 'Навигация' }, h('a', { href: '#/quizzes' }, 'Опросники'), '›', h('a', { href: topicHref(q.topic) }, q.topic.title), '›', h('span', {}, q.title)),
    h('div', { class: 'card' },
      h('div', { class: 'quiz-head' },
        h('div', { class: 'row', style: { alignItems: 'flex-start', flexWrap: 'nowrap' } }, h('span', { class: 'emoji', 'aria-hidden': 'true' }, q.emoji),
          h('div', {}, h('h1', {}, q.title), h('div', { class: 'row' }, h('span', { class: `status ${QUIZ_CLASS[q.status]}` }, q.statusLabel),
            h('span', { class: 'muted' }, `${active} активных вопросов из ${q.total} · ${q.mechanics.map(m => m.label).join(', ')}`)))),
        actions),
      h('div', { class: 'legend', 'aria-label': 'Состояния вопросов' },
        h('span', { class: 'status st-generated' }, `создан: ${c.generated}`), h('span', { class: 'status st-edited' }, `отредактирован — требует проверки: ${c.edited}`),
        h('span', { class: 'status st-approved' }, `проверен: ${c.approved}`), h('span', { class: 'status st-rejected' }, `отклонён: ${c.rejected}`)),
      h('p', { class: 'muted', style: { margin: 0 } }, 'Опросник можно отметить «готов к публикации», только когда все неотклонённые вопросы проверены. Любая правка фактов возвращает вопрос (и опросник) на проверку. Правки применяются к следующему прохождению.'),
      h('details', { class: 'trace' }, h('summary', {}, 'Путь данных: тема → источники → этапы → вопросы'),
        h('div', { class: 'trace-flow' },
          h('div', {}, h('div', { class: 'eyebrow' }, 'Тема'), h('a', { href: topicHref(q.topic) }, q.topic.title), q.topic.sample ? h('div', { class: 'muted' }, 'кэшированный пример') : null),
          h('div', {}, h('div', { class: 'eyebrow' }, 'Источник'), h('a', { href: q.topic.oldidUrl || q.topic.url, target: '_blank', rel: 'noopener' }, `Ревизия ${q.topic.revid}`), h('div', { class: 'muted' }, 'текст, Commons, связанные статьи')),
          h('div', {}, h('div', { class: 'eyebrow' }, 'Этапы'), gen ? gen.stages.map(s => h('div', { class: 'muted' }, `${s.status === 'done' ? '✓' : '✕'} ${s.label}`)) : h('span', { class: 'muted' }, 'нет данных')),
          h('div', {}, h('div', { class: 'eyebrow' }, 'Шаблоны'), alloc ? Object.entries(alloc.counts).map(([k, n]) => h('div', { class: 'muted' }, `${tlabel(k)} ×${n} · вес ${(q.weightsAtGeneration?.[k] ?? 1).toFixed(2)}`)) : null)),
        h('h3', { style: { marginTop: '12px' } }, 'История статуса'),
        h('ul', { class: 'history' }, q.statusHistory.map(s => h('li', {}, `${fmtDate(s.at)} — ${state.meta.quizStatus[s.to]}${s.note ? ` (${s.note})` : ''}`))))));
}

function answerView(q) {
  const box = h('div', {});
  if ((q.type === 'choice' || q.type === 'truefalse') && q.options.some(o => o.media)) {
    append(box, h('div', { class: 'opt-imgs' }, q.options.map((o, i) => h('figure', { class: o.id === q.answer ? 'ok' : '' },
      mediaFigure(o.media, { alt: o.text, credit: false }), h('div', { class: 'cap' }, `${o.text}${o.id === q.answer ? ' ✓ верный' : ''}`)))));
  } else if (q.type === 'choice' || q.type === 'truefalse') {
    append(box, h('ul', { class: 'opts', 'aria-label': 'Варианты ответа' }, q.options.map((o, i) => h('li', { class: o.id === q.answer ? 'ok' : '' },
      h('span', { class: 'mark', 'aria-hidden': 'true' }, o.id === q.answer ? '✓' : (q.type === 'truefalse' ? '' : LETTERS[i])), h('span', {}, o.text, o.id === q.answer ? h('span', { class: 'sr-only' }, ' — правильный ответ') : null)))));
  } else if (q.type === 'order') {
    append(box, h('div', { class: 'eyebrow' }, 'Правильный порядок'), h('ol', { class: 'opts' }, q.answer.map((id, i) => h('li', { class: 'ok' }, h('span', { class: 'mark' }, `${i + 1}.`), h('span', {}, q.options.find(o => o.id === id)?.text)))));
  } else if (q.type === 'match') {
    append(box, h('div', { class: 'eyebrow' }, 'Правильные пары'), h('ul', { class: 'opts' }, q.options.map(o => h('li', { class: 'ok' }, h('span', { class: 'mark' }, '↔'), h('span', {}, h('strong', {}, o.text), ' — ', q.targets.find(t => t.id === q.answer[o.id])?.text)))));
  } else if (q.type === 'typein') {
    append(box, h('ul', { class: 'opts' }, h('li', { class: 'ok' }, h('span', { class: 'mark' }, '✓'), h('span', {}, `Принимается: ${q.answer.accepted.join(' / ')}`, q.answer.numeric ? h('span', { class: 'muted' }, ` (ошибка ±${q.answer.tolerance} — половина балла)`) : null))));
  }
  return box;
}

function renderQuestion(ctx, q, idx) {
  const card = h('article', { class: `q s-${q.status}`, id: `q-${q.id}`, 'aria-labelledby': `qt-${q.id}` });
  const stars = '★'.repeat(q.difficulty.stars) + '☆'.repeat(3 - q.difficulty.stars);
  const top = h('div', { class: 'q-top' },
    h('span', { class: 'q-num', id: `qt-${q.id}` }, `Вопрос ${idx + 1}`),
    h('span', { class: `status ${STATUS_CLASS[q.status]}` }, q.statusLabel),
    h('span', { class: 'chip chip-accent' }, q.mechanicLabel), h('span', { class: 'chip' }, q.templateLabel), q.media || q.options?.some(o => o.media) ? h('span', { class: 'chip chip-amber' }, 'медиа') : null,
    h('span', { class: 'diff', title: 'Сложность по рейтингу Эло: растёт, когда игроки ошибаются' }, h('span', { class: 'stars', 'aria-hidden': 'true' }, stars), ` ${q.difficulty.label} · рейтинг ${q.rating}`, q.rating !== q.prior ? ` (начальный ${q.prior})` : '',
      q.stats ? ` · ${q.stats.attempts} ${plural(q.stats.attempts, 'ответ', 'ответа', 'ответов')}, верно ${q.stats.accuracy}%` : ' · ответов ещё нет'),
    h('span', { class: 'muted mono', style: { fontSize: '.78rem' } }, `v${q.version}`));
  append(card, top);
  if (q.flag) append(card, h('div', { class: 'q-flag', role: 'note' }, '⚑ Сигнал от игроков: ', q.flag, ' Факты автоматически не меняются.'));
  if (q.status === 'rejected') append(card, h('div', { class: 'q-reject' }, `Отклонён редактором: ${q.rejectReason || 'без причины'}. В прохождения не попадает.`));
  const viewHost = h('div', {});
  append(card, viewHost);

  function showView() {
    clear(viewHost);
    const left = h('div', {},
      h('p', { class: 'q-prompt' }, q.prompt),
      q.context ? h('p', { class: 'q-context' }, q.context) : null,
      answerView(q),
      q.explanation ? h('p', { class: 'expl' }, h('strong', {}, 'Пояснение: '), q.explanation) : null,
      h('div', { class: 'src-label' }, 'Откуда вопрос'), sourcesBlock(q.sources));
    append(viewHost, h('div', { class: `q-body ${q.media ? '' : 'no-media'}` }, left, q.media ? mediaFigure(q.media, { alt: 'Иллюстрация к вопросу' }) : null));
    const hist = h('ul', { class: 'history', hidden: true }, q.history.map(x => h('li', {}, `${fmtDate(x.at)} — ${{ created: 'создан', edited: 'отредактирован', approved: 'подтверждён', rejected: 'отклонён', restored: 'восстановлен' }[x.action] || x.action}${x.fields ? ` (поля: ${x.fields.join(', ')})` : ''}${x.note ? ` — ${x.note}` : ''}`)));
    const acts = h('div', { class: 'q-actions' });
    if (q.status !== 'rejected') append(acts, h('button', { type: 'button', class: 'btn btn-small', onClick: showEdit }, '✎ Редактировать'));
    if (q.status === 'generated' || q.status === 'edited') append(acts, h('button', { type: 'button', class: 'btn btn-small', style: { color: 'var(--good)' }, onClick: e => review('approve', null, e.currentTarget) }, q.status === 'edited' ? '✓ Правка проверена' : '✓ Подтвердить'));
    if (q.status !== 'rejected') append(acts, h('button', { type: 'button', class: 'btn btn-small btn-danger', onClick: () => showReject(acts) }, '✕ Плохой вопрос'));
    else append(acts, h('button', { type: 'button', class: 'btn btn-small', onClick: e => review('restore', null, e.currentTarget) }, '↺ Восстановить'));
    if (q.status !== 'rejected') append(acts, h('a', { class: 'btn btn-small', href: `play.html#/quiz/${ctx.quiz.id}?include=${q.id}` }, '▶ Сыграть с этим вопросом'));
    append(acts, h('button', { type: 'button', class: 'btn btn-small btn-ghost', 'aria-expanded': 'false', onClick: e => { hist.hidden = !hist.hidden; e.currentTarget.setAttribute('aria-expanded', String(!hist.hidden)); } }, `История (${q.history.length})`));
    append(viewHost, acts, hist);
  }

  function showReject(acts) {
    if (acts.querySelector('.reject-form')) return;
    const sel = h('select', { 'aria-label': 'Причина' }, ['Неверный факт', 'Неоднозначный вопрос', 'Слабые варианты ответа', 'Слишком легко', 'Непонятно без контекста', 'Неподходящее изображение'].map(r => h('option', {}, r)));
    const form = h('div', { class: 'reject-form' }, h('span', {}, 'Причина:'), sel,
      h('button', { type: 'button', class: 'btn btn-small btn-danger', onClick: e => review('reject', sel.value, e.currentTarget) }, 'Отклонить'),
      h('button', { type: 'button', class: 'btn btn-small btn-ghost', onClick: () => form.remove() }, 'Отмена'),
      h('span', { class: 'muted', style: { fontSize: '.82rem' } }, `Вес шаблона «${q.templateLabel}» уменьшится — в следующих генерациях таких вопросов будет меньше.`));
    append(acts, form);
    sel.focus();
  }

  async function review(action, reason, btn) {
    if (btn) btn.disabled = true;
    try {
      await api(`/quizzes/${ctx.quiz.id}/questions/${q.id}/review`, { method: 'POST', body: { action, reason } });
      toast({ approve: 'Вопрос подтверждён', reject: 'Вопрос отклонён, вес шаблона уменьшен', restore: 'Вопрос восстановлен' }[action], action === 'reject' ? 'info' : 'ok');
      await refreshQuiz(ctx, q.id);
    } catch (e) { toast(e.message, 'error'); if (btn) btn.disabled = false; }
  }

  function showEdit() {
    clear(viewHost);
    const form = h('form', { class: 'form', novalidate: true });
    const prompt = h('textarea', { name: 'prompt', rows: 2 }); prompt.value = q.prompt;
    const context = h('textarea', { name: 'context', rows: 3 }); context.value = q.context || '';
    const expl = h('textarea', { name: 'explanation', rows: 3 }); expl.value = q.explanation || '';
    const err = h('div', { class: 'form-error', role: 'alert' });
    append(form, 
      h('div', { class: 'form-note' }, 'Правка формулировки, вариантов или ответа переведёт вопрос в статус «отредактирован — требует проверки», а готовый опросник — обратно «на проверку». Источник останется прежним — сверяйтесь с цитатой ниже.'),
      h('label', { class: 'field' }, h('span', {}, 'Формулировка вопроса'), prompt),
      h('label', { class: 'field' }, h('span', {}, 'Контекст / цитата с пропуском'), context));
    let collect;
    const name = `ans-${q.id}`;
    if (q.type === 'choice' || q.type === 'truefalse') {
      const rows = q.options.map((o, i) => {
        const t = h('input', { type: 'text', value: o.text, 'aria-label': `Вариант ${LETTERS[i]}`, readonly: q.type === 'truefalse' });
        const r = h('input', { type: 'radio', name, value: o.id, checked: o.id === q.answer });
        return { o, t, r, el: h('div', { class: 'opt-edit' }, h('span', { class: 'mono' }, LETTERS[i]), t, h('label', {}, r, 'верный')) };
      });
      append(form, h('fieldset', { class: 'field' }, h('legend', {}, q.type === 'truefalse' ? 'Утверждение — правда или вымысел?' : 'Варианты ответа (отметьте верный)'), rows.map(r => r.el)));
      collect = () => ({ options: rows.map(r => ({ id: r.o.id, text: r.t.value })), answer: rows.find(r => r.r.checked)?.r.value });
    } else if (q.type === 'order') {
      let order = [...q.answer];
      const texts = Object.fromEntries(q.options.map(o => [o.id, o.text]));
      const listEl = h('div', {});
      const draw = () => {
        clear(listEl);
        order.forEach((id, i) => {
          const t = h('input', { type: 'text', value: texts[id], 'aria-label': `Событие ${i + 1}`, onInput: e => { texts[id] = e.target.value; } });
          append(listEl, h('div', { class: 'opt-edit' }, h('span', { class: 'mono' }, `${i + 1}.`), t, h('span', { class: 'row' },
            h('button', { type: 'button', class: 'btn btn-small', disabled: i === 0, 'aria-label': 'Выше', onClick: () => { [order[i - 1], order[i]] = [order[i], order[i - 1]]; draw(); } }, '↑'),
            h('button', { type: 'button', class: 'btn btn-small', disabled: i === order.length - 1, 'aria-label': 'Ниже', onClick: () => { [order[i + 1], order[i]] = [order[i], order[i + 1]]; draw(); } }, '↓'))));
        });
      };
      draw();
      append(form, h('fieldset', { class: 'field' }, h('legend', {}, 'События в правильном (хронологическом) порядке'), listEl));
      collect = () => ({ options: q.options.map(o => ({ id: o.id, text: texts[o.id] })), answer: order });
    } else if (q.type === 'match') {
      const tTexts = Object.fromEntries(q.targets.map(t => [t.id, t.text]));
      const rows = q.options.map(o => {
        const left = h('input', { type: 'text', value: o.text, 'aria-label': 'Элемент слева' });
        const sel = h('select', { 'aria-label': `Пара для «${o.text}»` }, q.targets.map(t => h('option', { value: t.id, selected: q.answer[o.id] === t.id }, t.text)));
        return { o, left, sel, el: h('div', { class: 'opt-edit', style: { gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.3fr)' } }, left, sel) };
      });
      const targetsEl = q.targets.map(t => h('div', { class: 'opt-edit', style: { gridTemplateColumns: 'auto minmax(0,1fr)' } }, h('span', { class: 'mono' }, t.id), h('input', { type: 'text', value: t.text, 'aria-label': 'Описание', onInput: e => { tTexts[t.id] = e.target.value; } })));
      append(form, h('fieldset', { class: 'field' }, h('legend', {}, 'Пары'), rows.map(r => r.el)), h('fieldset', { class: 'field' }, h('legend', {}, 'Тексты описаний'), targetsEl));
      collect = () => ({ options: rows.map(r => ({ id: r.o.id, text: r.left.value })), targets: q.targets.map(t => ({ id: t.id, text: tTexts[t.id] })), answer: Object.fromEntries(rows.map(r => [r.o.id, r.sel.value])) });
    } else if (q.type === 'typein') {
      const acc = h('input', { type: 'text', value: q.answer.accepted.join(', ') });
      append(form, h('label', { class: 'field' }, h('span', {}, 'Принимаемые ответы (через запятую)'), acc));
      collect = () => ({ answer: { ...q.answer, accepted: acc.value.split(',').map(s => s.trim()).filter(Boolean) } });
    }
    append(form, h('label', { class: 'field' }, h('span', {}, 'Пояснение после ответа'), expl), err,
      h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn btn-primary' }, 'Сохранить'), h('button', { type: 'button', class: 'btn', onClick: showView }, 'Отмена')),
      h('div', { class: 'src-label' }, 'Источник для сверки'), sourcesBlock(q.sources));
    form.addEventListener('submit', async e => {
      e.preventDefault();
      err.textContent = '';
      const btn = form.querySelector('[type="submit"]');
      btn.disabled = true;
      try {
        const r = await api(`/quizzes/${ctx.quiz.id}/questions/${q.id}`, { method: 'PUT', body: { prompt: prompt.value, context: context.value, explanation: expl.value, ...collect() } });
        toast(r.unchanged ? 'Изменений нет' : `Сохранено (изменено: ${r.changed.join(', ')}). Вопрос ждёт проверки.`, 'ok');
        await refreshQuiz(ctx, q.id);
      } catch (ex) { err.textContent = ex.message; btn.disabled = false; }
    });
    append(viewHost, form);
    prompt.focus();
  }

  showView();
  return card;
}

// =====================================================================
// АДАПТАЦИЯ
// =====================================================================
async function viewAdapt(token) {
  main.dataset.view = 'adapt';
  clear(main).append(loadingBox('Загружаю параметры адаптации…'));
  let a;
  try { a = await api('/adaptation'); } catch (e) { if (token === viewToken) clear(main).append(errorBox(e.message, router)); return; }
  if (token !== viewToken) return;
  clear(main);
  const reset = async (scope, label) => {
    if (!confirm(`${label}? Это действие нельзя отменить. Опросники и вопросы не изменятся.`)) return;
    try { await api('/adaptation/reset', { method: 'POST', body: { scope } }); toast('Сброшено', 'ok'); viewAdapt(viewToken); } catch (e) { toast(e.message, 'error'); }
  };
  const s = a.signals;
  append(main, 
    h('div', { class: 'panel-title' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Как система учится'), h('h1', {}, 'Адаптация')),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn', onClick: () => reset('weights', 'Сбросить веса шаблонов') }, 'Сбросить веса'),
        h('button', { type: 'button', class: 'btn', onClick: () => reset('ratings', 'Сбросить рейтинги вопросов и игроков') }, 'Сбросить рейтинги'),
        h('button', { type: 'button', class: 'btn btn-danger', onClick: () => reset('all', 'Сбросить всю адаптацию к начальным параметрам') }, 'Сбросить всё'))),
    h('p', { class: 'muted', style: { maxWidth: '90ch' } }, 'Два контура. Игроки: каждый ответ меняет рейтинг сложности вопроса и рейтинг игрока (Эло); следующий вопрос в прохождении выбирается так, чтобы шанс ответить верно был близок к целевому. Редактор: отклонение или исправление вопроса уменьшает вес его шаблона, подтверждение без правок — немного увеличивает; веса определяют состав следующих генераций. Тексты и факты вопросов адаптация никогда не меняет — только порядок, сложность и частоту шаблонов.'),
    h('div', { class: 'adapt-grid' },
      [[s.answers, 'ответов игроков учтено'], [s.questionsWithStats, 'вопросов со статистикой'], [s.players, 'игроков'], [s.editorEvents, 'изменений весов от редактора'], [s.flagged, 'вопросов помечено для проверки']]
        .map(([n, l]) => h('div', { class: 'tile' }, h('b', {}, fmtNum(n)), h('span', {}, l)))),
    h('p', { class: 'muted' }, `Последний сброс: ${fmtDate(a.resetAt)}. Состояние хранится в data/02-quiz-factory/adaptation.json.`));

  const wCard = h('div', { class: 'card' }, h('h2', {}, 'Веса шаблонов генератора'),
    h('p', { class: 'muted' }, `Чёрная метка — начальное значение 1.00, красная — порог исключения ${a.params.find(p => p.key === 'excludeBelow').value}. Шаблон ниже порога не используется в новых генерациях.`),
    a.weights.map(w => {
      const pct = Math.min(100, (w.weight / 1.5) * 100);
      const thr = a.params.find(p => p.key === 'excludeBelow').value;
      return h('div', { class: 'wbar' }, h('div', {}, h('strong', {}, w.label), h('div', { class: 'muted', style: { fontSize: '.78rem' } }, w.mechanic, w.excluded ? ' · исключён' : '')),
        h('div', { class: 'track', role: 'img', 'aria-label': `Вес ${w.weight.toFixed(2)} из 1.5` }, h('div', { class: `fill ${w.excluded ? 'out' : w.weight < 1 ? 'low' : ''}`, style: { width: `${pct}%` } }),
          h('div', { class: 'mark', style: { left: `${(1 / 1.5) * 100}%` } }), h('div', { class: 'mark thr', style: { left: `${(thr / 1.5) * 100}%` } })),
        h('div', { class: `val ${w.weight !== 1 ? 'changed' : ''}` }, w.weight.toFixed(2)));
    }));

  const evCard = h('div', { class: 'card' }, h('h2', {}, 'Какие данные изменили поведение'),
    a.events.length ? h('ul', { class: 'events' }, a.events.map(e => h('li', { class: `ev-${e.type}` }, h('time', { datetime: e.at }, fmtDate(e.at)), e.text)))
      : emptyBox('Событий пока нет', 'Пройдите опросник в игровом зале или отклоните вопрос в редакторе — здесь появится, что и почему изменилось.'));

  const statsCard = h('div', { class: 'card', style: { marginTop: '18px' } }, h('h2', {}, 'Сложность вопросов по ответам игроков'),
    h('p', { class: 'muted' }, 'Рейтинг вопроса растёт, когда на него отвечают неверно, и падает при верных ответах (K-фактор вопроса). Метка сложности: < 960 — лёгкий, 960–1089 — средний, ≥ 1090 — сложный.'),
    a.stats.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'data' },
      h('thead', {}, h('tr', {}, ['Вопрос', 'Опросник', 'Рейтинг', 'Сложность', 'Ответов', 'Верно', ''].map(t => h('th', {}, t)))),
      h('tbody', {}, a.stats.map(x => h('tr', {},
        h('td', {}, x.label, h('div', { class: 'muted', style: { fontSize: '.78rem' } }, x.templateLabel)),
        h('td', {}, x.quizId ? h('a', { href: `#/quiz/${x.quizId}?q=${x.id}` }, x.quizTitle || 'опросник') : '—', x.topic ? h('div', { class: 'muted', style: { fontSize: '.78rem' } }, x.topic) : null),
        h('td', { class: 'num' }, `${x.prior} → ${x.rating} `, h('span', { class: x.delta > 0 ? 'delta-up' : x.delta < 0 ? 'delta-down' : '' }, x.delta > 0 ? `+${x.delta}` : x.delta || '')),
        h('td', {}, x.priorDifficulty.label === x.difficulty.label ? x.difficulty.label : `${x.priorDifficulty.label} → ${x.difficulty.label}`),
        h('td', { class: 'num' }, x.attempts), h('td', { class: 'num' }, `${x.accuracy}%`), h('td', {}, x.flag ? h('span', { class: 'chip chip-amber', title: x.flag }, '⚑ проверить') : '')))))) : emptyBox('Статистики пока нет', 'Сыграйте в любой опросник — после каждого ответа здесь изменится рейтинг вопроса.'));

  const players = h('div', { class: 'card' }, h('h2', {}, 'Игроки'),
    a.players.length ? h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Игрок', 'Рейтинг', 'Прохождений', 'Ответов'].map(t => h('th', {}, t)))),
      h('tbody', {}, a.players.map(p => h('tr', {}, h('td', { class: 'mono' }, p.id), h('td', { class: 'num' }, `${p.rating} `, h('span', { class: p.delta >= 0 ? 'delta-down' : 'delta-up' }, p.delta >= 0 ? `+${p.delta}` : p.delta)), h('td', { class: 'num' }, p.runs), h('td', { class: 'num' }, p.answers)))))
      : emptyBox('Игроков ещё нет', 'Игрок определяется браузером (анонимный id в localStorage).'));

  const inputs = {};
  const paramsCard = h('form', { class: 'card', onSubmit: async e => {
    e.preventDefault();
    const body = Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, Number(el.value)]));
    try { const r = await api('/adaptation/params', { method: 'PUT', body }); toast(r.changes.length ? `Изменено: ${r.changes.join('; ')}` : 'Без изменений', 'ok'); viewAdapt(viewToken); } catch (ex) { toast(ex.message, 'error'); }
  } }, h('h2', {}, 'Параметры: текущие и начальные'),
    h('div', { class: 'table-wrap' }, h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Параметр', 'Сейчас', 'По умолчанию'].map(t => h('th', {}, t)))),
      h('tbody', {}, a.params.map(p => {
        const editable = ['targetSuccess', 'questionsPerRun', 'kQuestion', 'kPlayer', 'excludeBelow'].includes(p.key);
        let cell = String(p.value);
        if (editable) { inputs[p.key] = h('input', { class: 'param-input', type: 'number', step: p.key === 'questionsPerRun' || p.key.startsWith('k') ? '1' : '0.05', value: p.value, 'aria-label': p.label }); cell = inputs[p.key]; }
        return h('tr', {}, h('td', {}, p.label, h('div', { class: 'muted mono', style: { fontSize: '.75rem' } }, p.key)), h('td', { class: `num ${p.changed ? 'changed' : ''}` }, cell), h('td', { class: 'num' }, String(p.default)));
      })))),
    h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { type: 'submit', class: 'btn btn-primary' }, 'Сохранить параметры'), h('span', { class: 'muted', style: { fontSize: '.82rem' } }, 'Изменения записываются в журнал и сохраняются на сервере.')));

  append(main, h('div', { class: 'two-col' }, wCard, evCard), statsCard, h('div', { class: 'two-col', style: { marginTop: '18px' } }, paramsCard, players));
}

router();
