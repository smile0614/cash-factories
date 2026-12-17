// Точка входа: состояние, сохранение, перерисовка плиток.
import { loadState, saveState, defaultState, STORAGE_KEY, migrate } from './lib/state.js';
import { todayYmd, parseYmd, formatDay, dayOfYear, WEEKDAYS, weekdayIndex } from './lib/dates.js';
import { greeting } from './lib/profile.js';
import { dayProgress } from './lib/habits.js';
import { TAROT } from './lib/fun.js';
import { $, esc, toast, inlineConfirm } from './ui/dom.js';
import * as profile from './ui/profile.js';
import * as calendar from './ui/calendar.js';
import * as habits from './ui/habits.js';
import * as fun from './ui/fun.js';
import * as news from './ui/news.js';
import * as adapt from './ui/adapt.js';

const header = { init() {}, render: renderHeader };
const TILES = { header, profile, calendar, habits, fun, news, adapt };
const ALL = Object.keys(TILES);

const { state, error: loadError } = loadState();
const today = todayYmd();

const ctx = {
  state,
  today,
  selected: today,
  view: { year: parseYmd(today).getFullYear(), month: parseYmd(today).getMonth() },
  /** Изменить состояние, сохранить в localStorage и перерисовать перечисленные плитки. */
  commit(mutator, tiles = ALL) {
    mutator(ctx.state);
    const err = saveState(ctx.state);
    if (err) toast(esc(err), { tone: 'error', timeout: 10000 });
    ctx.render(tiles);
  },
  render(tiles = ALL) {
    for (const t of new Set(['header', ...tiles])) TILES[t].render(ctx);
  },
  /** Выбрать день: календарь, привычки и развлечения показывают данные этого дня. */
  select(date) {
    if (!parseYmd(date)) return;
    ctx.selected = date;
    const d = parseYmd(date);
    ctx.view = { year: d.getFullYear(), month: d.getMonth() };
    ctx.render(['calendar', 'habits', 'fun']);
  },
  toast,
};

function renderHeader(c) {
  const t = c.today;
  const d = parseYmd(t);
  const name = c.state.profile.name.trim();
  $('#edition').textContent = `${WEEKDAYS[weekdayIndex(t)][0].toUpperCase()}${WEEKDAYS[weekdayIndex(t)].slice(1)}, ${formatDay(t)} · выпуск № ${dayOfYear(t)}`;
  $('#greet').textContent = `${greeting()}${name ? `, ${name}` : ''}!`;
  const p = dayProgress(c.state.checks, c.state.habits, t);
  const card = c.state.tarot[t];
  const n = c.newsSummary;
  const stats = [
    `<a href="#habits"><span class="stat__k">Привычки сегодня</span><span class="stat__v">${p.total ? `${p.done} из ${p.total}` : 'нет'}</span></a>`,
    `<a href="#fun"><span class="stat__k">Карта дня</span><span class="stat__v">${card ? `${TAROT[card.cardId].glyph} ${esc(TAROT[card.cardId].name)}` : 'не вытянута'}</span></a>`,
    `<a href="#news"><span class="stat__k">Новости</span><span class="stat__v">${n ? esc(n) : 'загрузка…'}</span></a>`,
  ];
  $('#headStats').innerHTML = stats.join('');
}

function initFooter() {
  $('#storageKey').textContent = STORAGE_KEY;
  $('#export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(ctx.state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `moy-den-${ctx.today}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('#wipe').addEventListener('click', () => {
    inlineConfirm($('#wipeConfirm'), {
      text: 'Стереть профиль, привычки, отметки, карты, броски и адаптацию в этом браузере? Действие можно отменить только сразу после него.',
      yes: 'Стереть всё',
      onYes: () => {
        const backup = JSON.parse(JSON.stringify(ctx.state));
        ctx.commit(s => Object.assign(s, defaultState()));
        profile.fillForm(ctx);
        toast('Все данные стёрты.', { action: 'Отменить', onAction: () => { ctx.commit(s => Object.assign(s, migrate(backup))); profile.fillForm(ctx); } });
      },
    });
  });
}

// Если страница открыта в нескольких вкладках — подхватываем изменения из соседней.
window.addEventListener('storage', (e) => {
  if (e.key !== STORAGE_KEY || !e.newValue) return;
  try { Object.assign(ctx.state, migrate(JSON.parse(e.newValue))); profile.fillForm(ctx); ctx.render(); } catch { /* игнорируем битые данные */ }
});

// Смена суток при открытой странице: «сегодня» переезжает, выбранный день — тоже, если был сегодняшним.
setInterval(() => {
  const now = todayYmd();
  if (now === ctx.today) return;
  const wasToday = ctx.selected === ctx.today;
  ctx.today = now;
  if (wasToday) ctx.select(now);
  ctx.render();
}, 60000);

for (const t of Object.values(TILES)) t.init(ctx);
initFooter();
ctx.render();
if (loadError) toast(esc(loadError), { tone: 'error', timeout: 12000 });
news.load(ctx);
