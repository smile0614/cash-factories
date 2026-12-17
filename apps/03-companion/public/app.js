// Интерфейс «Живого собеседника». Ванильный JS, без сборки. Состояние приходит с сервера целиком
// (GET /state и в ответах на действия), клиент хранит только временные заметки и «ожидающее» сообщение.
import { api } from './api.js';
import { portraitSVG, moodMapSVG } from './portrait.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TZ = 'Europe/Moscow';
const fTime = new Intl.DateTimeFormat('ru-RU', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const fDay = new Intl.DateTimeFormat('ru-RU', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
const fShort = new Intl.DateTimeFormat('ru-RU', { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const fNewsDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mqWide = matchMedia('(min-width: 1180px)');
const mqNarrow = matchMedia('(max-width: 759px)');

const S = {
  state: null, notes: [], pending: null, localFailed: [], busy: false,
  news: null, newsLoading: false, newsError: null, openWhy: new Set(), lastEmotion: null,
};

const INTENT = {
  'greet-first': 'первое знакомство', 'greet-return': 'встреча после перерыва', greeting: 'приветствие', disclosure: 'рассказ о себе',
  empathy: 'сопереживание', memory: 'вопрос о памяти', challenge: 'проверка противоречия', bot: 'вопрос «ты бот?»', opinion: 'спор о мнении',
  friend: 'вопрос о друге', friends: 'вопрос о друзьях', cat: 'про кота', news: 'новости', 'news-discuss': 'обсуждение новости', life: 'что нового',
  how: '«как дела?»', about: 'о себе', 'ask-opinion': 'просьба о мнении', math: 'вычисление', preference: 'вкусы', 'unknown-fact': 'фактический вопрос → честное «не знаю»', knowledge: 'вопрос из её профессии', bored: 'скука собеседника', activity: '«что делаешь?»',
  compliment: 'комплимент', sorry: 'извинение', farewell: 'прощание', thanks: 'благодарность', laugh: 'смех', style: 'просьба о стиле', insult: 'грубость', smalltalk: 'болтовня', llm: 'языковая модель',
};
const CAUSE_ICON = { user: '💬', life: '✎', news: '📰', time: '🕰', feedback: '👍', system: '⚙' };
const CAUSE_TYPE = { user: 'разговор', life: 'вымышленная история', news: 'реальная новость', time: 'время суток', feedback: 'отзыв', system: 'система' };
const CHIPS = [
  'Привет! Меня зовут Аня, я работаю дизайнером и у меня есть собака Бублик',
  'Как дела?', 'Что у тебя нового?', 'Как там Лёша?', 'Расскажи про Дашу',
  'Завтра у меня собеседование, немного волнуюсь', 'Мне сегодня грустно, поругалась с подругой',
  'Что ты обо мне помнишь?', 'Что пишут в городе?', 'Бумажные книги никому не нужны',
  'Какой сейчас курс доллара?', 'Ты бот?', 'Ты же говорила, что концерт в «Подвале»?',
  'Пиши короче', 'Подробнее, пожалуйста', 'Меньше вопросов', 'Давай на вы', 'Ты классная!',
];

// ---------------- навигация ----------------
function setTab(tab) {
  if (mqWide.matches && tab === 'persona') tab = 'life';
  const app = $('#app');
  app.dataset.tab = tab;
  for (const b of document.querySelectorAll('#tabs [role="tab"]')) {
    const on = b.dataset.tab === tab;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  }
  if (tab === 'news' && !S.news && !S.newsLoading) loadNews();
}
function setView(view) {
  $('#app').dataset.view = view;
  for (const b of document.querySelectorAll('#bottom-nav button')) {
    if (b.dataset.view === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  if (view !== 'chat' && view !== 'persona') setTab(view);
  if (view === 'news' && !S.news && !S.newsLoading) loadNews();
  if (view === 'chat') scrollBottom(true);
}
function openPanel(name) {
  if (mqNarrow.matches) setView(name);
  else setTab(name);
}

// ---------------- утилиты ----------------
function toast(text, ms = 4200) {
  const t = $('#toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, ms);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function typingDelay(text, t0) {
  if (reduceMotion) return;
  const want = Math.min(2400, Math.max(700, 450 + String(text || '').length * 13));
  const left = want - (performance.now() - t0);
  if (left > 0) await sleep(left);
}
function showTyping(on) {
  $('#typing').hidden = !on;
  if (on) { $('#typing-portrait').innerHTML = portraitSVG(S.state?.mood.current, { size: 26, id: 'ty' }); scrollBottom(true); }
}
function scrollBottom(force = false) {
  const log = $('#log');
  const near = log.scrollHeight - log.scrollTop - log.clientHeight < 160;
  if (force || near) requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
}
function relTime(ms) {
  const m = Math.round(ms / 60000);
  if (m < 1) return 'только что';
  if (m < 60) return `${m} мин назад`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} ч назад`;
  return `${Math.round(h / 24)} дн назад`;
}
const num = (x) => (x > 0 ? '+' : '') + Number(x).toFixed(2);
function deltaHtml(dv, de) {
  const c = (x) => (x > 0 ? 'up' : x < 0 ? 'down' : '');
  return `<span class="delta"><span class="${c(dv)}" title="валентность">в ${num(dv)}</span> · <span class="${c(de)}" title="энергия">э ${num(de)}</span></span>`;
}

// ---------------- рендер: персонаж ----------------
function renderPersona() {
  const st = S.state;
  const m = st.mood;
  document.documentElement.style.setProperty('--mood', m.color);
  const portrait = $('#portrait');
  portrait.innerHTML = portraitSVG(m.current, { size: 200, id: 'main', title: `Портрет Вари: ${m.label}` });
  if (S.lastEmotion && S.lastEmotion !== m.current.emotion && !reduceMotion) {
    portrait.classList.add('bump');
    setTimeout(() => portrait.classList.remove('bump'), 500);
  }
  S.lastEmotion = m.current.emotion;
  $('#mini-portrait').innerHTML = portraitSVG(m.current, { size: 40, id: 'mini', title: '' });
  $('#activity').textContent = `Сейчас: ${st.activity.text}`;
  $('#top-status').textContent = `${m.label} · ${st.activity.place}`;
  const off = st.time.offsetH;
  $('#world-clock').innerHTML = `В Петербурге: ${esc(fDay.format(st.time.world))}, ${esc(fTime.format(st.time.world))}${off ? ` · <span class="ff">промотано +${off} ч</span>` : ''}`;
  $('#mood-chip').textContent = m.label;
  $('#mood-map').innerHTML = moodMapSVG({ ...m, baseline: m.baseline }, { size: 150 });
  $('#mood-axes').innerHTML = `Валентность <b>${num(m.current.valence)}</b> · энергия <b>${num(m.current.energy)}</b><br>База характера: ${num(m.baseline.valence)} / ${num(m.baseline.energy)} (${{ morning: 'утро', day: 'день', evening: 'вечер', night: 'ночь' }[m.baseline.phase]})`;
  $('#mood-cause').innerHTML = m.cause
    ? `Почему: <b>${esc(m.cause.label)}</b> <span class="hint">(${esc(CAUSE_TYPE[m.cause.type] || m.cause.type)}, ${relTime(st.time.world - m.cause.at)})</span>`
    : '<span class="hint">Сейчас настроение близко к её обычному.</span>';
  $('#mood-log').innerHTML = m.log.length ? m.log.map((l) => `
    <li><span class="ico" aria-hidden="true">${CAUSE_ICON[l.cause.type] || '•'}</span>
      <span><b>${esc(l.cause.label)}</b><br><span class="t">${esc(CAUSE_TYPE[l.cause.type] || '')} · ${esc(fShort.format(l.at))}${l.cause.detail ? ' · ' + esc(l.cause.detail) : ''}</span><br>
      <span class="t">${esc(emoLabel(l.before.emotion))} → ${esc(emoLabel(l.after.emotion))}</span></span>
      ${deltaHtml(l.dv, l.de)}</li>`).join('') : '<li><span></span><span class="hint">Пока изменений нет.</span><span></span></li>';
  // ядро
  const p = st.persona;
  $('#core-traits').innerHTML = p.traits.map((t) => `<li>${esc(t)}</li>`).join('');
  $('#bio').innerHTML = `${p.bio.map((b) => `<p>${esc(b)}</p>`).join('')}
    <p><b>Привычки:</b></p><ul>${p.habits.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
    <p><b>Ценности:</b></p><ul>${p.values.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
    <p><b>Манера речи:</b> ${esc(p.speech)}</p>`;
  // движок
  const llm = st.llm;
  const badge = $('#engine-badge');
  badge.textContent = llm.enabled ? `движок: LLM · ${llm.model || llm.provider}` : 'движок: встроенные правила';
  badge.classList.toggle('llm', Boolean(llm.enabled));
}
const EMO_RU = { inspired: 'воодушевлена', happy: 'в хорошем настроении', serene: 'умиротворена', lively: 'бодрая', calm: 'спокойна', sleepy: 'сонная', wired: 'взвинчена', pensive: 'задумчива', tired: 'устала', irritated: 'раздражена', anxious: 'встревожена', sad: 'грустит' };
const emoLabel = (e) => EMO_RU[e] || e;

// ---------------- рендер: чат ----------------
function newsCardHtml(n) {
  if (!n) return '';
  return `<div class="news-card">
    <div class="src"><span class="real-tag${n.sample ? ' sample' : ''}">✓ ${n.sample ? 'реальная новость (архивный пример)' : 'реальная новость'}</span> ${esc(n.source)}${n.scope === 'city' ? ' · Петербург' : ''}</div>
    <div>${esc(n.title)}</div>
    <a href="${esc(n.link)}" target="_blank" rel="noopener noreferrer">Открыть источник ↗</a>
  </div>`;
}
function whyHtml(m) {
  const meta = m.meta || {};
  const tr = meta.trace || {};
  const rows = [];
  rows.push(['Движок', meta.engine === 'llm' ? 'языковая модель' : 'встроенные правила' + (meta.fallback ? ` — ${meta.fallback}` : '')]);
  rows.push(['Распознано', INTENT[meta.intent] || meta.intent || '—']);
  if (tr.traits?.length) rows.push(['Черты характера', [...new Set(tr.traits)].join('; ')]);
  if (tr.moodSnapshot) rows.push(['Настроение', `${emoLabel(tr.moodSnapshot.emotion)} (в ${num(tr.moodSnapshot.valence)}, э ${num(tr.moodSnapshot.energy)})${tr.mood?.length ? ' — ' + tr.mood.join('; ') : ''}`]);
  if (tr.memory?.length) rows.push(['Память о вас', tr.memory.join('; ')]);
  if (tr.story?.length) rows.push(['Её истории', tr.story.join('; ')]);
  if (tr.news?.length) rows.push(['Новости', tr.news.join('; ')]);
  if (tr.style) rows.push(['Стиль', `до ${tr.style.maxSentences} предл. · юмор ${tr.style.humor} · эмодзи ${tr.style.emoji} · вопросы ${tr.style.questions} · инициатива ${tr.style.initiative} · на «${tr.style.formal ? 'вы' : 'ты'}»`]);
  if (tr.steps?.length) rows.push(['Шаги', tr.steps.join('; ')]);
  if (meta.worldEvents?.length) rows.push(['Пока вас не было', meta.worldEvents.join(', ')]);
  return `<div class="why" id="why-${esc(m.id)}"><dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div>`;
}
function userNotes(m) {
  const a = m.analysis;
  if (!a) return '';
  const out = [];
  if (a.factsAdded?.length) out.push(`<div class="note mem">🧠 Варя запомнила: ${esc(a.factsAdded.join(' · '))}</div>`);
  if (a.factsUpdated?.length) out.push(`<div class="note mem">🧠 Обновлено: ${esc(a.factsUpdated.join(' · '))}</div>`);
  if (a.rememberedState) out.push(`<div class="note mem">🧠 Отмечено осторожно: ${esc(a.rememberedState)}</div>`);
  if (a.mood) out.push(`<div class="note mood">🎭 Настроение Вари: ${esc(a.mood.label)} (в ${num(a.mood.dv)}, э ${num(a.mood.de)})</div>`);
  if (a.styleChanges?.length) out.push(`<div class="note style">⚙️ Стиль: ${esc(a.styleChanges.join(' · '))}</div>`);
  return out.join('');
}
function msgHtml(m, prev) {
  if (m.role === 'note') return `<div class="note ${esc(m.kind)}">${esc(m.text)}</div>`;
  const time = fTime.format(m.at);
  if (m.role === 'user') {
    const cls = ['msg', 'me', m.status === 'error' || m.localError ? 'error' : '', m.status === 'pending' && !m.localError ? 'pending' : ''].join(' ');
    const err = m.status === 'error' || m.localError;
    const status = m.localError ? 'не отправлено' : m.status === 'pending' ? (m.id === 'tmp' ? 'отправляю…' : 'ответа нет') : m.status === 'error' ? 'ответ не получен' : '';
    const retry = err || (m.status === 'pending' && m.id !== 'tmp' && !S.busy)
      ? `<div class="retry-row"><span>${esc(m.localError || m.error || 'Ответ не был получен.')} Переписка сохранена.</span><button class="btn btn-sm" type="button" data-retry="${esc(m.id)}" ${m.localError ? `data-local="1"` : ''}>Повторить</button></div>` : '';
    return `<div class="msg me ${cls}" data-id="${esc(m.id)}">
      <div class="bubble"><div class="msg-text">${esc(m.text)}</div>${m.kind === 'news' ? newsCardHtml(m.news) : ''}
        <div class="msg-meta"><span>${esc(time)}</span>${status ? `<span>· ${esc(status)}</span>` : ''}</div>${retry}</div>
    </div>${userNotes(m)}`;
  }
  const meta = m.meta || {};
  const cont = prev && prev.role === 'assistant';
  const engCls = meta.engine === 'llm' ? 'llm' : meta.fallback ? 'fallback' : '';
  const engTxt = meta.engine === 'llm' ? 'LLM' : meta.fallback ? 'правила (LLM недоступна)' : 'правила';
  const stories = (meta.usedEvents || []).map((e) => `<button type="button" class="story-chip" data-open="life" title="Открыть «Жизнь»">✎ вымышленная история: ${esc(e.title)}</button>`).join(' ');
  const open = S.openWhy.has(m.id);
  return `<div class="msg her ${cont ? 'cont' : ''} ${m.kind === 'greet' ? 'greet' : ''}" data-id="${esc(m.id)}">
    <div class="avatar" aria-hidden="true">${cont ? '' : portraitSVG(meta.trace?.moodSnapshot || S.state.mood.current, { size: 30, id: 'av' + m.id, title: '' })}</div>
    <div class="bubble"><span class="sr-only">Варя: </span><div class="msg-text">${esc(m.text)}</div>
      ${meta.news ? newsCardHtml(meta.news) : ''}
      ${stories ? `<div class="msg-meta">${stories}</div>` : ''}
      <div class="msg-meta">
        <span>${esc(time)}</span><span class="eng ${engCls}" title="Кто сформировал ответ">${esc(engTxt)}</span>
        <button type="button" class="fb" data-fb="up" data-id="${esc(m.id)}" aria-pressed="${m.feedback === 'up'}" aria-label="Нравится такой ответ" title="Нравится">👍</button>
        <button type="button" class="fb" data-fb="down" data-id="${esc(m.id)}" aria-pressed="${m.feedback === 'down'}" aria-label="Не нравится такой ответ" title="Не нравится">👎</button>
        <button type="button" class="why-btn" data-why="${esc(m.id)}" aria-expanded="${open}" aria-controls="why-${esc(m.id)}">почему так?</button>
      </div>
      ${open ? whyHtml(m) : ''}
    </div>
  </div>`;
}
function renderChat({ force = false } = {}) {
  const st = S.state;
  const items = [...st.history];
  for (const n of S.notes) items.push(n);
  for (const f of S.localFailed) items.push(f);
  if (S.pending) items.push(S.pending);
  items.sort((a, b) => a.at - b.at || (a.role === 'note' ? 1 : 0) - (b.role === 'note' ? 1 : 0));
  const log = $('#log');
  if (!items.length) {
    log.innerHTML = `<div class="log-empty"><p><b>Здесь пока пусто.</b></p><p>Варя сейчас что-нибудь напишет. Можно начать и самому — например, рассказать, как вас зовут.</p></div>`;
    return;
  }
  let html = '', lastDay = '', prev = null;
  for (const m of items) {
    const day = fDay.format(m.at);
    if (day !== lastDay) { html += `<div class="day-sep">${esc(day)}</div>`; lastDay = day; prev = null; }
    html += msgHtml(m, prev);
    if (m.role !== 'note') prev = m;
  }
  log.innerHTML = html;
  scrollBottom(force);
}

// ---------------- рендер: жизнь ----------------
function renderLife() {
  const st = S.state;
  const arcs = st.world.arcs;
  $('#friends').innerHTML = st.persona.friends.map((f) => {
    const a = arcs.find((x) => x.friend === f.id && x.started);
    return `<div class="friend"><div class="f-top"><span class="f-ava" aria-hidden="true">${esc(f.emoji)}</span><div><b>${esc(f.name)}</b>, ${f.age}<div class="f-role">${esc(f.role)}</div></div></div>
      <p class="f-rel">${esc(f.personality)}.</p>
      ${a ? `<p class="f-now">Сейчас: ${esc(a.current.summary)}</p>` : '<p class="f-now">Пока без новостей.</p>'}</div>`;
  }).join('');
  const friendName = (id) => st.persona.friends.find((f) => f.id === id)?.name;
  $('#arcs').innerHTML = arcs.map((a) => {
    const nextTxt = a.done ? 'История завершена.' : a.blocked ? `Ждёт: ${esc(a.blocked.unmet.map((u) => `${u.fact} = «${u.need}»`).join(', '))}` : a.next ? (a.next.eta > st.time.world ? `Следующий этап «${esc(a.next.title)}» — примерно через ${Math.max(1, Math.round((a.next.eta - st.time.world) / 3600000))} ч` : `Следующий этап «${esc(a.next.title)}» вот-вот`) : '';
    return `<article class="arc"><div class="arc-head"><b>${esc(a.title)}</b><span class="arc-who">${a.friend ? 'с ' + esc(friendName(a.friend)) : 'про себя'}</span></div>
      <ol class="steps" aria-label="Этапы: ${a.stageIndex + 1} из ${a.stageCount}">${a.stages.map((s) => `<li class="${s.reached ? 'on' : ''}" title="${esc(s.title)}"></li>`).join('')}</ol>
      <p class="arc-now">${a.current ? `<b>${esc(a.current.title)}.</b> ${esc(a.current.summary)}` : '<span class="hint">Ещё не началась.</span>'}</p>
      <p class="arc-next ${a.blocked ? 'blocked' : ''}">${nextTxt}</p></article>`;
  }).join('');
  $('#events').innerHTML = st.world.events.length ? st.world.events.map((e) => `
    <li class="${e.told ? '' : 'unread'}"><div class="ev-top"><span>${esc(fShort.format(e.at))}</span><span class="fiction-tag sm">✎ вымышленная история${e.told ? '' : ' · ещё не рассказала'}</span></div>
      <div class="ev-title">${esc(e.arcTitle ? e.arcTitle + ': ' : '')}${esc(e.title)}</div>
      <div>${esc(e.tell)}</div>
      ${(e.changes || []).filter((c) => c.from).map((c) => `<div class="ev-change">Изменился факт «${esc(c.label)}»: ${esc(c.from)} → ${esc(c.to)}. Причина: ${esc(c.because)}.</div>`).join('')}
      ${e.mood ? `<div class="hint">Настроение: ${esc(e.mood.reason)} ${deltaHtml(e.mood.dv, e.mood.de)}</div>` : ''}</li>`).join('') : '<li class="empty">Событий пока нет.</li>';
  $('#consistency').innerHTML = st.world.consistency.length ? st.world.consistency.map((c) => `<li><span class="ctype">${esc(c.type)}</span> · ${esc(fShort.format(c.at))}<br>${esc(c.text)}</li>`).join('') : '<li class="hint">Противоречий и изменений пока не было.</li>';
}

// ---------------- рендер: память ----------------
function renderMemory() {
  const mem = S.state.memory;
  $('#mem-count').textContent = mem.user.length ? `(${mem.user.length})` : '';
  $('#mem-user').innerHTML = mem.user.length ? mem.user.map((f) => `
    <li><div class="m-body">${esc(f.label)}
      <div class="m-meta">${esc(f.source)} · ${esc(fShort.format(f.at))}${f.uses ? ` · использовано в ответах: ${f.uses}` : ''}${f.dueAt && !f.followedUp ? ` · спросит после ${esc(fShort.format(f.dueAt))}` : ''}${f.followedUp ? ' · уже спросила' : ''}</div>
      ${f.history?.length ? `<div class="m-meta">раньше: ${esc(f.history.map((h) => h.value).join(', '))}</div>` : ''}</div>
      <button type="button" class="mem-del" data-del="${esc(f.id)}" aria-label="Удалить из памяти: ${esc(f.label)}">забыть</button></li>`).join('')
    : '<li class="empty">Варя пока ничего о вас не знает. Расскажите о себе: «Меня зовут…, я работаю…, у меня есть кот…», «завтра у меня экзамен».</li>';
  $('#mem-friends').innerHTML = mem.friends.map((f) => `<div class="mf"><b>${esc(f.emoji)} ${esc(f.name)}</b> — ${esc(f.role)}; ${esc(f.relation)}.
    ${f.facts.length ? `<ul>${f.facts.map((x) => `<li>${esc(x.label)}: <b>${esc(x.value)}</b>${x.history.length ? ` <span class="hist">(раньше: ${esc(x.history.map((h) => `${h.value} — изменилось, потому что ${h.because}`).join('; '))})</span>` : ''}</li>`).join('')}</ul>` : ''}</div>`).join('');
  $('#mem-self').innerHTML = mem.character.map((c) => `<li><div class="m-body">${esc(c.label)}<div class="m-meta">${esc(c.source)}${c.history?.length ? ' · раньше: ' + esc(c.history.map((h) => h.value).join(', ')) : ''}</div></div></li>`).join('');
}

// ---------------- рендер: адаптация ----------------
function barHtml(p, { scale = 1, eff = null } = {}) {
  const pc = (x) => `${Math.max(0, Math.min(100, (x / scale) * 100)).toFixed(1)}%`;
  return `<div class="bar" aria-hidden="true"><span class="range" style="left:${pc(p.min)};width:calc(${pc(p.max)} - ${pc(p.min)})"></span>
    <span class="def" style="left:${pc(p.def)}"></span>${eff !== null ? `<span class="eff" style="left:${pc(eff)}"></span>` : ''}<span class="cur" style="left:${pc(p.value)}"></span></div>`;
}
function renderAdapt() {
  const ad = S.state.adaptation;
  const eff = S.state.style;
  $('#params').innerHTML = ad.params.map((p) => `<div class="param">
    <div class="p-top"><span>${esc(p.label)}</span><span class="p-val ${p.changed ? 'changed' : ''}">${p.value.toFixed(2)}${p.changed ? ` <span class="hint">(было ${p.def})</span>` : ''}</span></div>
    ${barHtml(p, { eff: p.key === 'formality' ? null : eff[p.key] })}
    <div class="p-ends"><span>${esc(p.low)}</span><span>пределы ${p.min}…${p.max}</span><span>${esc(p.high)}</span></div>
    ${p.note ? `<div class="p-note">${esc(p.note)}</div>` : ''}</div>`).join('');
  $('#topics').innerHTML = ad.topics.map((p) => `<div class="param">
    <div class="p-top"><span>${esc(p.label)}</span><span class="p-val ${p.changed ? 'changed' : ''}">×${p.value.toFixed(2)}</span></div>
    ${barHtml(p, { scale: 2 })}</div>`).join('');
  const s = ad.signals;
  $('#signals').innerHTML = [['👍', s.feedbackUp], ['👎', s.feedbackDown], ['команды', s.commands], ['неявные', s.implicit], ['реплик', s.userMessages], ['ср. длина', s.avgLen]]
    .map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
  $('#adapt-log').innerHTML = ad.log.length ? ad.log.map((l) => `<li><span class="sig">${esc(fShort.format(l.at))} · ${esc(l.signal)}</span><br>
    ${esc(l.label)}: <span class="chg">${l.from} → ${l.to}</span>${l.bounded ? ' <span class="hint">(упёрлось в предел)</span>' : ''}<br><span class="hint">${esc(l.reason)}</span></li>`).join('')
    : '<li class="empty">Пока ничего не менялось — стоят начальные параметры. Попробуйте 👍/👎 под ответом или напишите «короче».</li>';
  $('#locked').innerHTML = ad.locked.map((l) => `<li>${esc(l)}</li>`).join('');
  $('#fail-next').checked = Boolean(S.state.debug?.failNext);
  const llm = S.state.llm;
  $('#llm-info').innerHTML = llm.enabled
    ? `Подключена языковая модель: ${esc(llm.provider)} / ${esc(llm.model)}${llm.last ? ` · последний вызов: ${llm.last.ok ? 'успешно' : 'ошибка — ' + esc(llm.last.error)}` : ''}. При сбое отвечает встроенный движок.`
    : 'Языковая модель не настроена — отвечает встроенный движок правил. Как подключить бесплатную модель — в README.';
}

function renderAll(opts = {}) {
  if (!S.state) return;
  renderPersona();
  renderChat(opts);
  renderLife();
  renderMemory();
  renderAdapt();
  if (S.news) renderNews();
}

// ---------------- новости ----------------
function renderNews() {
  const box = $('#news-list');
  const status = $('#news-status');
  box.setAttribute('aria-busy', String(S.newsLoading));
  if (S.newsLoading && !S.news) {
    status.innerHTML = '<span class="hint">Загружаю ленты…</span>';
    box.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>';
    return;
  }
  if (S.newsError && !S.news) {
    status.innerHTML = '';
    box.innerHTML = `<div class="err-box">Не удалось загрузить новости: ${esc(S.newsError)}. <button type="button" class="btn btn-sm" id="news-retry">Повторить</button></div>`;
    return;
  }
  const n = S.news;
  status.innerHTML = (n.status || []).map((f) => `<span class="${f.ok ? 'feed-ok' : 'feed-bad'}" title="${esc(f.error || f.url)}">${f.ok ? '✓' : '✗'} ${esc(f.name)}${f.ok ? ` (${f.count})` : ''}</span>`).join('')
    + (n.fetchedAt ? `<span class="hint">обновлено ${esc(fNewsDate.format(n.fetchedAt))}</span>` : '');
  const warn = n.sample ? '<div class="warn">Ленты сейчас недоступны и свежего кэша нет — показан сохранённый архивный пример реальных заголовков. Нажмите «Обновить», когда появится сеть.</div>'
    : n.stale ? `<div class="warn">Ленты не ответили — показаны новости из кэша (${esc(fNewsDate.format(n.fetchedAt))}).</div>` : '';
  const discussed = new Set(S.state?.news?.discussed || n.discussed || []);
  box.innerHTML = warn + (n.items.length ? n.items.map((it) => `
    <article class="news-item ${it.sensitive ? 'sensitive' : ''}">
      <div class="src"><span class="real-tag${it.sample ? ' sample' : ''}">✓ реальная новость</span><span>${esc(it.source)}</span><span>· ${it.scope === 'city' ? 'Петербург' : 'Россия и мир'}</span>${it.published ? `<span>· ${esc(fNewsDate.format(new Date(it.published)))}</span>` : ''}<span>· ${esc(it.topicLabel)}</span></div>
      <h4>${esc(it.title)}</h4>
      ${it.summary && it.summary !== it.title ? `<p>${esc(it.summary.slice(0, 220))}${it.summary.length > 220 ? '…' : ''}</p>` : ''}
      <div class="news-actions">
        <button type="button" class="btn btn-sm btn-primary" data-discuss="${esc(it.id)}">Обсудить с Варей</button>
        <a href="${esc(it.link)}" target="_blank" rel="noopener noreferrer">Источник ↗</a>
        ${discussed.has(it.id) ? '<span class="discussed">✓ обсуждали</span>' : ''}
      </div>
    </article>`).join('') : '<div class="empty">В лентах сейчас нет новостей.</div>');
}
async function loadNews(refresh = false) {
  S.newsLoading = true; S.newsError = null;
  const btn = $('#news-refresh');
  btn.disabled = true; btn.textContent = 'Загружаю…';
  renderNews();
  try {
    S.news = await api(`/news${refresh ? '?refresh=1' : ''}`, { timeoutMs: 30000 });
  } catch (e) {
    S.newsError = e.message;
  } finally {
    S.newsLoading = false;
    btn.disabled = false; btn.textContent = 'Обновить';
    renderNews();
  }
}

// ---------------- действия ----------------
async function withReply(promiseFn, { pendingText = null, onError } = {}) {
  S.busy = true;
  $('#send-btn').disabled = true;
  if (pendingText !== null) {
    S.pending = { id: 'tmp', role: 'user', text: pendingText, at: (S.state?.time.world || Date.now()) + 1, status: 'pending' };
    renderChat({ force: true });
  }
  const t0 = performance.now();
  await sleep(reduceMotion ? 0 : 250);
  showTyping(true);
  try {
    const r = await promiseFn();
    if (r?.reply) await typingDelay(r.reply.text, t0);
    S.pending = null;
    if (r?.state) S.state = r.state;
    renderAll({ force: true });
    if (r?.reply) $('#announcer').textContent = `Варя: ${r.reply.text}`;
    return r;
  } catch (e) {
    S.pending = null;
    if (onError) onError(e);
    // сообщение уже сохранено на сервере — перечитываем состояние, оно покажет ошибку и кнопку «Повторить»
    if (!e.network) { try { S.state = await api('/state'); } catch { /* остаётся старое */ } }
    renderAll({ force: true });
    toast(e.network ? `${e.message}. Сообщение не отправлено — его можно повторить.` : `Ответ не получен: ${e.message}. Переписка сохранена.`, 6000);
    return null;
  } finally {
    showTyping(false);
    S.busy = false;
    $('#send-btn').disabled = false;
  }
}

async function send(text) {
  text = text.trim();
  if (!text || S.busy) return;
  $('#composer-input').value = '';
  autosize();
  await withReply(() => api('/chat', { method: 'POST', body: { text } }), {
    pendingText: text,
    onError: (e) => { if (e.network) S.localFailed.push({ id: 'loc' + Date.now(), role: 'user', text, at: (S.state?.time.world || Date.now()) + 2, status: 'pending', localError: e.message }); },
  });
}

async function retry(id, local) {
  if (S.busy) return;
  if (local) {
    const f = S.localFailed.find((x) => x.id === id);
    S.localFailed = S.localFailed.filter((x) => x.id !== id);
    if (f) await send(f.text);
    return;
  }
  await withReply(() => api('/chat/retry', { method: 'POST', body: { messageId: id } }));
}

async function greet(force = false) {
  if (S.busy) return;
  const r = await withReply(() => api('/greet', { method: 'POST', body: { force } }));
  return r;
}

async function advance(hours) {
  if (S.busy) return;
  const buttons = document.querySelectorAll('[data-advance]');
  buttons.forEach((b) => { b.disabled = true; });
  try {
    const r = await api('/time/advance', { method: 'POST', body: { hours } });
    S.state = r.state;
    const titles = r.events.map((e) => (e.arcTitle ? `${e.arcTitle}: ${e.title}` : e.title));
    S.notes.push({ id: 'n' + Date.now(), role: 'note', kind: 'world', at: r.state.time.world - 1, text: `⏩ Промотано +${hours} ч. ${titles.length ? `В жизни Вари произошло: ${titles.join(' · ')}` : 'В жизни Вари за это время ничего не случилось.'}` });
    renderAll({ force: true });
    if (mqNarrow.matches) setView('chat');
    const g = await greet();
    if (g && !g.reply) toast('Варе пока нечего рассказать — промотайте ещё.');
  } catch (e) {
    toast(`Не удалось промотать время: ${e.message}`);
  } finally {
    buttons.forEach((b) => { b.disabled = false; });
  }
}

async function feedback(id, value) {
  try {
    const r = await api('/feedback', { method: 'POST', body: { messageId: id, value } });
    S.state = r.state;
    renderAll();
    toast(r.changes.length ? `Учла: ${r.changes.map((c) => `${c.label} ${c.from} → ${c.to}`).join('; ')}` : 'Отзыв учтён (параметры уже на границе диапазона).');
  } catch (e) { toast(`Не получилось сохранить отзыв: ${e.message}`); }
}

async function discuss(id) {
  if (S.busy) return;
  if (mqNarrow.matches) setView('chat');
  const item = S.news?.items.find((n) => n.id === id);
  await withReply(() => api(`/news/${encodeURIComponent(id)}/discuss`, { method: 'POST' }), { pendingText: item ? `Давай обсудим новость: «${item.title}»` : null });
  if (S.news) renderNews();
}

async function forget(id) {
  const f = S.state.memory.user.find((x) => x.id === id);
  if (!f || !confirm(`Удалить из памяти Вари: «${f.label}»?`)) return;
  try {
    const r = await api(`/memory/${encodeURIComponent(id)}`, { method: 'DELETE' });
    S.state = r.state;
    renderAll();
    toast(`Варя забыла: ${f.label}`);
  } catch (e) { toast(`Не удалось удалить: ${e.message}`); }
}

// ---------------- события ----------------
function autosize() {
  const ta = $('#composer-input');
  ta.style.height = 'auto';
  ta.style.height = Math.min(160, ta.scrollHeight + 2) + 'px';
}

function bind() {
  $('#composer').addEventListener('submit', (e) => { e.preventDefault(); send($('#composer-input').value); });
  $('#composer-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(e.target.value); }
  });
  $('#composer-input').addEventListener('input', autosize);
  $('#chips').innerHTML = CHIPS.map((c) => `<button type="button" class="chip">${esc(c)}</button>`).join('');
  $('#chips').addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (b) send(b.textContent); });

  $('#log').addEventListener('click', (e) => {
    const fb = e.target.closest('[data-fb]');
    if (fb) return feedback(fb.dataset.id, fb.dataset.fb);
    const why = e.target.closest('[data-why]');
    if (why) {
      const id = why.dataset.why;
      if (S.openWhy.has(id)) S.openWhy.delete(id); else S.openWhy.add(id);
      renderChat();
      return;
    }
    const r = e.target.closest('[data-retry]');
    if (r) return retry(r.dataset.retry, r.dataset.local === '1');
    const o = e.target.closest('[data-open]');
    if (o) openPanel(o.dataset.open);
  });

  const tabs = [...document.querySelectorAll('#tabs [role="tab"]')];
  $('#tabs').addEventListener('click', (e) => { const b = e.target.closest('[role="tab"]'); if (b) setTab(b.dataset.tab); });
  $('#tabs').addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const vis = tabs.filter((t) => t.offsetParent !== null);
    let i = vis.indexOf(document.activeElement);
    i = e.key === 'Home' ? 0 : e.key === 'End' ? vis.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + vis.length) % vis.length;
    vis[i].focus(); setTab(vis[i].dataset.tab); e.preventDefault();
  });
  $('#bottom-nav').addEventListener('click', (e) => { const b = e.target.closest('button[data-view]'); if (b) setView(b.dataset.view); });
  $('#who-btn').addEventListener('click', () => openPanel('persona'));

  document.querySelectorAll('[data-advance]').forEach((b) => b.addEventListener('click', () => advance(Number(b.dataset.advance))));
  $('#news-refresh').addEventListener('click', () => loadNews(true));
  $('#news-list').addEventListener('click', (e) => {
    const d = e.target.closest('[data-discuss]');
    if (d) discuss(d.dataset.discuss);
    if (e.target.id === 'news-retry') loadNews(true);
  });
  $('#mem-user').addEventListener('click', (e) => { const d = e.target.closest('[data-del]'); if (d) forget(d.dataset.del); });
  $('#reset-adapt').addEventListener('click', async () => {
    if (!confirm('Вернуть все параметры стиля и веса тем к начальным значениям? Журнал адаптации очистится.')) return;
    try { const r = await api('/reset', { method: 'POST', body: { scope: 'adaptation' } }); S.state = r.state; renderAll(); toast('Адаптация сброшена к начальным параметрам.'); } catch (e) { toast(e.message); }
  });
  $('#reset-all').addEventListener('click', async () => {
    if (!confirm('Удалить переписку, память, адаптацию и начать жизнь Вари заново? Это необратимо.')) return;
    try {
      const r = await api('/reset', { method: 'POST', body: { scope: 'all' } });
      S.state = r.state; S.notes = []; S.localFailed = []; S.openWhy.clear();
      renderAll({ force: true });
      if (mqNarrow.matches) setView('chat');
      greet();
    } catch (e) { toast(e.message); }
  });
  $('#fail-next').addEventListener('change', async (e) => {
    try {
      await api('/debug/fail-next', { method: 'POST', body: { on: e.target.checked } });
      S.state.debug.failNext = e.target.checked;
      toast(e.target.checked ? 'Следующий ответ «упадёт» — проверьте, что сообщение останется в переписке и его можно повторить.' : 'Имитация сбоя выключена.');
    } catch (err) { toast(err.message); e.target.checked = !e.target.checked; }
  });
  mqWide.addEventListener('change', () => setTab($('#app').dataset.tab));
  // раз в минуту обновляем состояние (время, настроение «остывает», истории идут)
  setInterval(async () => {
    if (S.busy || document.hidden) return;
    try { S.state = await api('/state'); renderPersona(); renderLife(); renderAdapt(); } catch { /* тихо */ }
  }, 60000);
}

async function init() {
  bind();
  setTab('life');
  setView('chat');
  try {
    S.state = await api('/state');
  } catch (e) {
    $('#log').innerHTML = `<div class="log-empty"><div class="err-box">Не удалось загрузить состояние: ${esc(e.message)}. Проверьте, что сервер запущен.</div><p><button type="button" class="btn" onclick="location.reload()">Обновить страницу</button></p></div>`;
    return;
  }
  renderAll({ force: true });
  loadNews();
  await greet();
}

init();
