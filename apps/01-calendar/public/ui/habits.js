// Плитка «Привычки»: создание/переименование/удаление, отметка за выбранный день, история.
import { validateHabitName, createHabit, toggleCheck, canMark, isDone, currentStreak, bestStreak, totalDone, history, completionRate, removeHabitChecks, dayProgress, HABIT_EMOJI } from '../lib/habits.js';
import { formatDay, relativeDay, plural, addDays, weekdayIndex, WEEKDAYS_SHORT } from '../lib/dates.js';
import { $, esc, toast, renderInto } from './dom.js';

const SUGGESTIONS = [['💧', 'Пить воду'], ['🚶', 'Прогулка 30 минут'], ['📚', 'Чтение 20 минут'], ['🧘', 'Медитация'], ['😴', 'Сон до 23:00']];
const ui = { historyOpen: new Set(), renaming: null, confirmDelete: null };

function addHabit(ctx, name, emoji) {
  const r = validateHabitName(name, ctx.state.habits);
  if (!r.ok) return r.error;
  ctx.commit(s => { s.habits = [...s.habits, createHabit(r.value, emoji, ctx.today)]; }, ['habits', 'calendar']);
  toast(`Привычка «${esc(r.value)}» добавлена. Отметьте её за ${ctx.selected === ctx.today ? 'сегодня' : formatDay(ctx.selected, { year: false })}.`);
  return null;
}

export function init(ctx) {
  $('#hb-emoji').innerHTML = HABIT_EMOJI.map(e => `<option value="${e}">${e}</option>`).join('');
  $('#hb-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#hb-name');
    const err = addHabit(ctx, input.value, $('#hb-emoji').value);
    $('#hb-err').textContent = err || '';
    input.setAttribute('aria-invalid', err ? 'true' : 'false');
    if (!err) { input.value = ''; input.focus(); }
  });

  const list = $('#hb-list');
  list.addEventListener('change', (e) => {
    const cb = e.target.closest('input[data-check]');
    if (!cb) return;
    const id = cb.dataset.check;
    const date = ctx.selected;
    if (!canMark(date, ctx.today)) { cb.checked = false; return; }
    ctx.commit(s => {
      s.checks = toggleCheck(s.checks, date, id, ctx.today);
      // Отметили день раньше даты создания — значит, привычка началась раньше.
      const h = s.habits.find(x => x.id === id);
      if (h && date < h.createdAt && isDone(s.checks, date, id)) h.createdAt = date;
    }, ['habits', 'calendar']);
  });

  list.addEventListener('click', (e) => {
    const sq = e.target.closest('[data-day]');
    if (sq) { ctx.select(sq.dataset.day); return; }
    const b = e.target.closest('button[data-act]');
    if (b) {
      const id = b.closest('[data-hid]').dataset.hid;
      const act = b.dataset.act;
      if (act === 'history') ui.historyOpen.has(id) ? ui.historyOpen.delete(id) : ui.historyOpen.add(id);
      if (act === 'rename') ui.renaming = id;
      if (act === 'rename-cancel') ui.renaming = null;
      if (act === 'delete') ui.confirmDelete = id;
      if (act === 'delete-cancel') ui.confirmDelete = null;
      if (act === 'delete-yes') { removeHabit(ctx, id); return; }
      render(ctx);
      const focusSel = { rename: `#rn-${id}`, 'rename-cancel': `[data-hid="${id}"] [data-act="rename"]`, delete: `[data-hid="${id}"] [data-act="delete-cancel"]`, 'delete-cancel': `[data-hid="${id}"] [data-act="delete"]`, history: `[data-hid="${id}"] [data-act="history"]` }[act];
      if (focusSel) $(focusSel)?.focus();
      return;
    }
    const sug = e.target.closest('button[data-suggest]');
    if (sug) {
      const [emoji, name] = SUGGESTIONS[+sug.dataset.suggest];
      const err = addHabit(ctx, name, emoji);
      if (err) toast(esc(err), { tone: 'error' });
    }
  });

  list.addEventListener('submit', (e) => {
    const form = e.target.closest('form[data-rename]');
    if (!form) return;
    e.preventDefault();
    const id = form.dataset.rename;
    const input = form.querySelector('input');
    const r = validateHabitName(input.value, ctx.state.habits, id);
    const errEl = form.querySelector('.err');
    if (!r.ok) { errEl.textContent = r.error; input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
    ui.renaming = null;
    ctx.commit(s => { s.habits = s.habits.map(h => (h.id === id ? { ...h, name: r.value } : h)); }, ['habits', 'calendar']);
    $(`[data-hid="${id}"] [data-act="rename"]`)?.focus();
  });
  list.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && ui.renaming) { const id = ui.renaming; ui.renaming = null; render(ctx); $(`[data-hid="${id}"] [data-act="rename"]`)?.focus(); }
  });
}

function removeHabit(ctx, id) {
  const s = ctx.state;
  const idx = s.habits.findIndex(h => h.id === id);
  const habit = s.habits[idx];
  const savedChecks = s.checks;
  ui.confirmDelete = null;
  ui.historyOpen.delete(id);
  ctx.commit(st => { st.habits = st.habits.filter(h => h.id !== id); st.checks = removeHabitChecks(st.checks, id); }, ['habits', 'calendar']);
  toast(`Привычка «${esc(habit.name)}» удалена.`, {
    action: 'Отменить',
    onAction: () => ctx.commit(st => {
      const habits = [...st.habits];
      habits.splice(Math.min(idx, habits.length), 0, habit);
      st.habits = habits;
      // Возвращаем отметки этой привычки, не трогая отметки, сделанные после удаления.
      for (const [d, day] of Object.entries(savedChecks)) if (day[id]) st.checks = { ...st.checks, [d]: { ...(st.checks[d] || {}), [id]: day[id] } };
    }, ['habits', 'calendar']),
  });
  $('#hb-name').focus();
}

function stripHtml(ctx, h) {
  const days = history(ctx.state.checks, h, ctx.selected, 14, ctx.today);
  const done = days.filter(d => d.done).length;
  return `<div class="strip" role="img" aria-label="Последние 14 дней до ${esc(formatDay(ctx.selected, { year: false }))}: выполнено ${done}">
    ${days.map(d => `<span class="strip__d${d.done ? ' is-done' : ''}${d.beforeCreated && !d.done ? ' is-before' : ''}${d.future ? ' is-future' : ''}${d.date === ctx.selected ? ' is-sel' : ''}" data-day="${d.date}" title="${esc(formatDay(d.date, { year: false }))}: ${d.done ? 'выполнено' : d.future ? 'будущий день' : d.beforeCreated ? 'до начала привычки' : 'нет отметки'}"></span>`).join('')}
  </div>`;
}

function historyHtml(ctx, h) {
  const s = ctx.state;
  // 12 недель, последняя колонка — неделя выбранного дня.
  const end = addDays(ctx.selected, 6 - weekdayIndex(ctx.selected));
  const days = history(s.checks, h, end, 84, ctx.today);
  const rate30 = completionRate(s.checks, h, ctx.selected, 30, ctx.today);
  const streak = currentStreak(s.checks, h.id, ctx.selected > ctx.today ? ctx.today : ctx.selected);
  const best = bestStreak(s.checks, h.id);
  const total = totalDone(s.checks, h.id);
  return `<div class="hist" id="hist-${h.id}">
    <div class="heat" role="img" aria-label="Тепловая карта за 12 недель: выполнено ${days.filter(d => d.done).length} дней">
      ${WEEKDAYS_SHORT.map((w, i) => `<span class="heat__wd" style="grid-row:${i + 1}" aria-hidden="true">${i % 2 === 0 ? w : ''}</span>`).join('')}
      ${days.map((d, i) => `<span class="heat__d${d.done ? ' is-done' : ''}${d.beforeCreated && !d.done ? ' is-before' : ''}${d.future ? ' is-future' : ''}${d.date === ctx.selected ? ' is-sel' : ''}" style="grid-row:${(i % 7) + 1};grid-column:${Math.floor(i / 7) + 2}" data-day="${d.date}" title="${esc(formatDay(d.date))}${d.done ? ' — выполнено' : ''}"></span>`).join('')}
    </div>
    <dl class="hist__stats">
      <div><dt>Текущая серия</dt><dd>${streak.length} ${plural(streak.length, 'день', 'дня', 'дней')}</dd></div>
      <div><dt>Лучшая серия</dt><dd>${best} ${plural(best, 'день', 'дня', 'дней')}</dd></div>
      <div><dt>Всего отметок</dt><dd>${total}</dd></div>
      <div><dt>За 30 дней</dt><dd>${rate30 === null ? '—' : `${Math.round(rate30 * 100)}%`}</dd></div>
    </dl>
    <p class="muted small">Ведётся с ${esc(formatDay(h.createdAt))}. Нажмите на клетку, чтобы перейти к дню.</p>
  </div>`;
}

function habitHtml(ctx, h) {
  const s = ctx.state;
  const date = ctx.selected;
  const future = !canMark(date, ctx.today);
  const done = isDone(s.checks, date, h.id);
  const streak = currentStreak(s.checks, h.id, future ? ctx.today : date);
  const open = ui.historyOpen.has(h.id);
  const nameBlock = ui.renaming === h.id
    ? `<form class="rename" data-rename="${h.id}">
        <label class="sr-only" for="rn-${h.id}">Новое название</label>
        <input id="rn-${h.id}" value="${esc(h.name)}" maxlength="40">
        <button class="btn btn--primary btn--sm">Сохранить</button>
        <button type="button" class="btn btn--ghost btn--sm" data-act="rename-cancel">Отмена</button>
        <p class="err" aria-live="polite"></p>
      </form>`
    : `<input type="checkbox" class="habit__cb" id="hc-${h.id}" data-check="${h.id}" data-focus="cb-${h.id}" ${done ? 'checked' : ''} ${future ? 'disabled' : ''}>
       <label for="hc-${h.id}" class="habit__name"><span class="habit__emoji" aria-hidden="true">${esc(h.emoji)}</span><span>${esc(h.name)}</span></label>
       <span class="habit__streak${streak.length ? ' is-hot' : ''}" title="Текущая серия${streak.length && !streak.includesEnd ? ' (продолжится, если отметить этот день)' : ''}">${streak.length ? `🔥 ${streak.length}` : '—'}<span class="sr-only"> ${plural(streak.length, 'день', 'дня', 'дней')} подряд</span></span>`;
  const confirm = ui.confirmDelete === h.id
    ? `<div class="confirm confirm--inline" role="group" aria-label="Подтверждение удаления"><p>Удалить «${esc(h.name)}» и ${totalDone(s.checks, h.id)} ${plural(totalDone(s.checks, h.id), 'отметку', 'отметки', 'отметок')}?</p>
        <button type="button" class="btn btn--danger btn--sm" data-act="delete-yes">Удалить</button>
        <button type="button" class="btn btn--ghost btn--sm" data-act="delete-cancel">Отмена</button></div>`
    : '';
  return `<li class="habit${done ? ' is-done' : ''}" data-hid="${h.id}">
    <div class="habit__row">${nameBlock}</div>
    ${stripHtml(ctx, h)}
    <div class="habit__actions">
      <button type="button" class="link-btn" data-act="history" aria-expanded="${open}" aria-controls="hist-${h.id}">${open ? 'Скрыть историю' : 'История'}</button>
      <button type="button" class="link-btn" data-act="rename">Переименовать</button>
      <button type="button" class="link-btn link-btn--danger" data-act="delete">Удалить</button>
    </div>
    ${confirm}
    ${open ? historyHtml(ctx, h) : ''}
  </li>`;
}

export function render(ctx) {
  const s = ctx.state;
  const date = ctx.selected;
  const rel = relativeDay(date, ctx.today);
  $('#hb-day').textContent = `${formatDay(date, { year: false })} (${rel})`;
  const future = !canMark(date, ctx.today);
  const prog = dayProgress(s.checks, s.habits, date);

  let progress = '';
  if (s.habits.length) {
    progress = future
      ? `<p class="note">Это будущий день — отмечать можно только сегодняшний и прошедшие дни. Выберите другой день в календаре.</p>`
      : `<div class="progress" role="progressbar" aria-label="Выполнено привычек" aria-valuemin="0" aria-valuemax="${prog.total}" aria-valuenow="${prog.done}">
          <span class="progress__bar" style="--p:${prog.total ? prog.done / prog.total : 0}"></span>
          <span class="progress__txt">${prog.done} из ${prog.total} ${prog.done === prog.total && prog.total ? '— все выполнены 🎉' : ''}</span>
        </div>`;
  }
  $('#hb-progress').innerHTML = progress;

  const list = $('#hb-list');
  if (!s.habits.length) {
    list.innerHTML = `<li class="empty">
      <p><b>Привычек пока нет.</b> Добавьте свою в поле ниже или начните с готовой:</p>
      <div class="chips">${SUGGESTIONS.map(([e, n], i) => `<button type="button" class="chip" data-suggest="${i}">${e} ${n}</button>`).join('')}</div>
    </li>`;
    return;
  }
  renderInto(list, s.habits.map(h => habitHtml(ctx, h)).join(''));
}
