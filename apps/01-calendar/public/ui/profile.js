// Плитка «Профиль»: имя, дата рождения (с проверкой), город, интересы, свои слова; возраст и знаки.
import { validateBirthDate, calcAge, formatAge, westernZodiac, zodiacRange, chineseZodiac, ELEMENTS, validateKeyword } from '../lib/profile.js';
import { TOPICS, topicLabel } from '../lib/topics.js';
import { formatDay, plural } from '../lib/dates.js';
import { $, esc, renderInto } from './dom.js';

let statusTimer;
function setStatus(text) {
  const el = $('#pf-status');
  el.textContent = text;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { el.textContent = ''; }, 3000);
}

function showBirthError(msg) {
  const input = $('#pf-birth');
  $('#pf-birth-err').textContent = msg || '';
  input.setAttribute('aria-invalid', msg ? 'true' : 'false');
}

/** Проверить поле даты рождения. Возвращает значение или null (ошибка показана). '' — поле пустое. */
function readBirth(ctx) {
  const input = $('#pf-birth');
  if (input.validity.badInput) { showBirthError('Дата введена не полностью или содержит ошибку.'); return null; }
  if (!input.value) { showBirthError(''); return ''; }
  const r = validateBirthDate(input.value, new Date());
  if (!r.ok) { showBirthError(r.error); return null; }
  showBirthError('');
  return r.value;
}

/** Записать изменение интересов в журнал сигналов адаптации. */
function logInterests(s) {
  s.news.interestLog = [...s.news.interestLog, { at: Date.now(), interests: [...s.profile.interests], keywords: [...s.profile.keywords], city: s.profile.city }].slice(-50);
}

export function fillForm(ctx) {
  const p = ctx.state.profile;
  $('#pf-name').value = p.name;
  $('#pf-birth').value = p.birthDate;
  $('#pf-city').value = p.city;
  showBirthError('');
}

export function init(ctx) {
  const form = $('#profileForm');
  $('#pf-birth').max = ctx.today;
  fillForm(ctx);

  $('#pf-name').addEventListener('change', (e) => {
    ctx.commit(s => { s.profile.name = e.target.value.trim().slice(0, 60); }, ['profile']);
    setStatus('Имя сохранено ✓');
  });
  $('#pf-city').addEventListener('change', (e) => {
    ctx.news?.snapshot?.();
    ctx.commit(s => { s.profile.city = e.target.value.trim().slice(0, 60); logInterests(s); }, ['profile', 'adapt']);
    ctx.news?.recompute?.('город в профиле изменён');
    setStatus('Город сохранён ✓');
  });
  $('#pf-birth').addEventListener('input', () => { if ($('#pf-birth-err').textContent) showBirthError(''); });
  $('#pf-birth').addEventListener('change', () => {
    const v = readBirth(ctx);
    if (v === null || v === ctx.state.profile.birthDate) return;
    ctx.commit(s => { s.profile.birthDate = v; }, ['profile', 'calendar', 'fun']);
    setStatus(v ? 'Дата рождения сохранена ✓' : 'Дата рождения удалена');
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = readBirth(ctx);
    if (v === null) { $('#pf-birth').focus(); return; }
    ctx.news?.snapshot?.();
    ctx.commit(s => {
      s.profile.name = $('#pf-name').value.trim().slice(0, 60);
      s.profile.city = $('#pf-city').value.trim().slice(0, 60);
      s.profile.birthDate = v;
    });
    ctx.news?.recompute?.('профиль сохранён');
    setStatus('Профиль сохранён ✓');
  });

  $('#pf-interests').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-topic]');
    if (!b) return;
    const id = b.dataset.topic;
    const on = !ctx.state.profile.interests.includes(id);
    ctx.news?.snapshot?.();
    ctx.commit(s => {
      s.profile.interests = on ? [...s.profile.interests, id] : s.profile.interests.filter(x => x !== id);
      logInterests(s);
    }, ['profile', 'adapt']);
    ctx.news?.recompute?.(`${on ? 'добавлен' : 'убран'} интерес «${topicLabel(id)}»`);
  });

  const addKw = () => {
    const input = $('#pf-kw');
    const r = validateKeyword(input.value, ctx.state.profile.keywords);
    $('#pf-kw-err').textContent = r.ok ? '' : r.error;
    input.setAttribute('aria-invalid', r.ok ? 'false' : 'true');
    if (!r.ok) return;
    input.value = '';
    ctx.news?.snapshot?.();
    ctx.commit(s => { s.profile.keywords = [...s.profile.keywords, r.value]; logInterests(s); }, ['profile', 'adapt']);
    ctx.news?.recompute?.(`добавлено слово «${r.value}»`);
  };
  $('#pf-kw-add').addEventListener('click', addKw);
  $('#pf-kw').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addKw(); } });
  $('#pf-kw-list').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-kw]');
    if (!b) return;
    const k = b.dataset.kw;
    ctx.news?.snapshot?.();
    ctx.commit(s => { s.profile.keywords = s.profile.keywords.filter(x => x !== k); logInterests(s); }, ['profile', 'adapt']);
    ctx.news?.recompute?.(`убрано слово «${k}»`);
    $('#pf-kw').focus();
  });
}

function summaryHtml(ctx) {
  const p = ctx.state.profile;
  if (!p.birthDate) {
    return `<div class="psum__empty"><span class="psum__icon" aria-hidden="true">🗓️</span><p><b>Укажите дату рождения</b> — посчитаем возраст, знак зодиака и год по восточному календарю. Гороскоп будет подобран под ваш знак.</p></div>`;
  }
  const age = calcAge(p.birthDate, ctx.today);
  const z = westernZodiac(p.birthDate);
  const cn = chineseZodiac(p.birthDate);
  const bday = age.isBirthday
    ? `<p class="psum__bday">🎉 С днём рождения${p.name ? `, ${esc(p.name)}` : ''}!</p>`
    : `<p class="psum__sub">До дня рождения ${age.daysToBirthday} ${plural(age.daysToBirthday, 'день', 'дня', 'дней')} (${formatDay(age.nextBirthday, { year: false })})</p>`;
  return `
    <div class="psum__grid">
      <div class="psum__cell">
        <p class="psum__k">Возраст</p>
        <p class="psum__v">${formatAge(age.years)}</p>
        ${bday}
      </div>
      <div class="psum__cell">
        <p class="psum__k">Знак зодиака</p>
        <p class="psum__v"><span class="psum__sym" aria-hidden="true">${z.symbol}</span> ${z.name}</p>
        <p class="psum__sub">${zodiacRange(z)} · стихия: ${ELEMENTS[z.element]}</p>
      </div>
      <div class="psum__cell">
        <p class="psum__k">Восточный календарь</p>
        <p class="psum__v"><span aria-hidden="true">${cn.emoji}</span> ${cn.animal}</p>
        <p class="psum__sub">стихия: ${cn.element}${cn.uncertain ? ` · если вы родились до китайского Нового года (январь—февраль), ваш знак — ${cn.alt}` : ''}</p>
      </div>
    </div>
    <p class="psum__lived">Прожито ${age.daysLived.toLocaleString('ru-RU')} ${plural(age.daysLived, 'день', 'дня', 'дней')}</p>`;
}

export function render(ctx) {
  const p = ctx.state.profile;
  $('#profileSummary').innerHTML = summaryHtml(ctx);
  renderInto($('#pf-interests'), TOPICS.map(t => {
    const on = p.interests.includes(t.id);
    return `<button type="button" class="chip${on ? ' is-on' : ''}" data-topic="${t.id}" data-focus="topic-${t.id}" aria-pressed="${on}" style="--c:${t.color}"><span aria-hidden="true">${t.emoji}</span> ${t.label}</button>`;
  }).join(''));
  renderInto($('#pf-kw-list'), p.keywords.length
    ? p.keywords.map(k => `<li><span class="chip chip--kw">${esc(k)}<button type="button" class="chip__x" data-kw="${esc(k)}" aria-label="Удалить слово ${esc(k)}">×</button></span></li>`).join('')
    : '<li class="muted small">Слов пока нет. Они ищутся в заголовках и описаниях новостей.</li>');
}
