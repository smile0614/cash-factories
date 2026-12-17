// Плитка «Календарь»: месяц, выбор дня (мышью и клавиатурой), индикаторы привычек/карт/дня рождения.
import { monthGrid, MONTHS, WEEKDAYS_SHORT, formatDay, relativeDay, addDays, parseYmd, dayOfYear, plural, makeDate, ymd } from '../lib/dates.js';
import { dayProgress } from '../lib/habits.js';
import { birthdayInYear } from '../lib/profile.js';
import { TAROT } from '../lib/fun.js';
import { $, esc } from './dom.js';

function shiftMonth(ctx, delta) {
  let { year, month } = ctx.view;
  month += delta;
  year += Math.floor(month / 12);
  month = ((month % 12) + 12) % 12;
  ctx.view = { year, month };
  render(ctx);
}

/** Тот же день в соседнем месяце (31 января → 28/29 февраля). */
function sameDayOtherMonth(date, delta) {
  const d = parseYmd(date);
  const target = new Date(d.getFullYear(), d.getMonth() + delta, 1, 12);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return ymd(makeDate(target.getFullYear(), target.getMonth() + 1, Math.min(d.getDate(), last)));
}

export function init(ctx) {
  $('#cal-prev').addEventListener('click', () => shiftMonth(ctx, -1));
  $('#cal-next').addEventListener('click', () => shiftMonth(ctx, 1));
  $('#cal-today').addEventListener('click', () => { ctx.select(ctx.today); focusSelected(); });
  const grid = $('#cal-grid');
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-date]');
    if (b) { ctx.select(b.dataset.date); focusSelected(); }
  });
  grid.addEventListener('keydown', (e) => {
    const b = e.target.closest('button[data-date]');
    if (!b) return;
    const d = b.dataset.date;
    const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    let next = null;
    if (e.key in moves) next = addDays(d, moves[e.key]);
    else if (e.key === 'Home') next = addDays(d, -((parseYmd(d).getDay() + 6) % 7));
    else if (e.key === 'End') next = addDays(d, 6 - ((parseYmd(d).getDay() + 6) % 7));
    else if (e.key === 'PageUp') next = sameDayOtherMonth(d, -1);
    else if (e.key === 'PageDown') next = sameDayOtherMonth(d, 1);
    if (!next) return;
    e.preventDefault();
    ctx.select(next);
    focusSelected();
  });
}

function focusSelected() { $('#cal-grid button[tabindex="0"]')?.focus(); }

export function render(ctx) {
  const { year, month } = ctx.view;
  const s = ctx.state;
  $('#cal-title').textContent = `${MONTHS[month]} ${year}`;
  const birth = s.profile.birthDate;
  const cells = monthGrid(year, month);
  const selectedInView = cells.some(c => c.date === ctx.selected && c.inMonth);
  const focusDate = selectedInView ? ctx.selected : cells.find(c => c.inMonth).date;

  let html = WEEKDAYS_SHORT.map((w, i) => `<span class="cal-wd${i > 4 ? ' is-weekend' : ''}" aria-hidden="true">${w}</span>`).join('');
  for (const c of cells) {
    const prog = dayProgress(s.checks, s.habits, c.date);
    const past = c.date <= ctx.today;
    const tarot = s.tarot[c.date];
    const isBday = Boolean(birth) && c.date >= birth && c.date === birthdayInYear(birth, +c.date.slice(0, 4));
    const cls = ['cal-cell', c.inMonth ? '' : 'is-out', c.date === ctx.today ? 'is-today' : '', c.date === ctx.selected ? 'is-selected' : '', (parseYmd(c.date).getDay() % 6 === 0) ? 'is-weekend' : ''].filter(Boolean).join(' ');
    const labelParts = [formatDay(c.date, { weekday: true })];
    if (c.date === ctx.today) labelParts.push('сегодня');
    if (prog.total && past) labelParts.push(`привычки: ${prog.done} из ${prog.total}`);
    if (tarot) labelParts.push(`карта: ${TAROT[tarot.cardId].name}`);
    if (isBday) labelParts.push('день рождения');
    html += `<button type="button" class="${cls}" data-date="${c.date}" tabindex="${c.date === focusDate ? 0 : -1}" aria-pressed="${c.date === ctx.selected}" ${c.date === ctx.today ? 'aria-current="date"' : ''} aria-label="${esc(labelParts.join(', '))}">
      <span class="cal-num">${c.day}</span>
      <span class="cal-marks" aria-hidden="true">${tarot ? '<span class="cal-star">✦</span>' : ''}${isBday ? '<span>🎂</span>' : ''}</span>
      ${prog.total && past ? `<span class="cal-bar" aria-hidden="true" style="--p:${(prog.done / prog.total).toFixed(2)}"></span>` : ''}
    </button>`;
  }
  $('#cal-grid').innerHTML = html;

  const sel = ctx.selected;
  const prog = dayProgress(s.checks, s.habits, sel);
  const tarot = s.tarot[sel];
  const rel = relativeDay(sel, ctx.today);
  const future = sel > ctx.today;
  $('#cal-day').innerHTML = `
    <p class="cal-day__date">${esc(formatDay(sel, { weekday: true }))} <span class="pill">${rel}</span></p>
    <p class="cal-day__facts">
      <span>${prog.total ? (future ? `${prog.total} ${plural(prog.total, 'привычка', 'привычки', 'привычек')} · отмечать рано` : `привычки: <b>${prog.done} из ${prog.total}</b>`) : 'привычек пока нет'}</span>
      <span>${tarot ? `карта: <b>${TAROT[tarot.cardId].glyph} ${esc(TAROT[tarot.cardId].name)}</b>` : 'карта не вытянута'}</span>
      <span>${dayOfYear(sel)}-й день года</span>
    </p>`;
}
