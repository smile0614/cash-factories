// Главный модуль: загрузка/сохранение, игровой цикл, шапка, показатели, сцена, события, этапы, задания.
import * as E from './engine.js';
import { ctx } from './ctx.js';
import { rub, num, esc, plural, dayLabel, dayTime, itemsShort, opIcon, opLabel, setHtml, $, $$ } from './format.js';
import { loadGame, saveGame, clearGame } from './store.js';
import { createScene } from './scene.js';
import { panels, resetPanels } from './panels.js';
import * as D from './dialogs.js';

const SPEEDS = [0, 4, 20, 80];        // игровых минут в реальную секунду
const NIGHT_BOOST = 10;               // ночью (магазины закрыты) время идёт быстрее
const FEED_MAX = 60;

let scene;
let feed = [];
let dirty = false, saving = false, storageOk = true;
let renderQueued = true, lastRender = 0, lastPanelLive = 0;
let lastFrame = performance.now(), carry = 0;
let lastStage = 0, lastShops = 1, lastDays = 0;

// ---------------------------------------------------------------- сервисные функции контекста
ctx.dirty = () => { dirty = true; renderQueued = true; };

ctx.toast = (text, kind = 'info', ms = 4200) => {
  const box = $('#toasts');
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.setAttribute('role', kind === 'bad' ? 'alert' : 'status');
  el.innerHTML = text;
  box.appendChild(el);
  while (box.children.length > (innerWidth < 720 ? 2 : 4)) box.firstElementChild.remove();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, ms);
};

// Выполнить действие игрока: ошибки правил игры (GameError) показываются как понятное сообщение.
ctx.act = (fn, okMsg) => {
  const n0 = ctx.g.ops.length;
  try {
    const r = fn();
    afterOps(n0, { player: true });
    if (okMsg) ctx.toast(typeof okMsg === 'function' ? okMsg(r) : okMsg, 'ok');
    return r ?? true;
  } catch (e) {
    afterOps(n0, { player: true });
    if (e instanceof E.GameError) { ctx.toast('⚠️ ' + esc(e.message), 'bad', 6000); return null; }
    console.error(e);
    ctx.toast('Ошибка: ' + esc(e.message), 'bad', 6000);
    return null;
  }
};

ctx.setSpeed = s => {
  ctx.speed = s;
  for (const b of $$('.speed button')) b.setAttribute('aria-pressed', String(+b.dataset.speed === s));
  document.body.classList.toggle('paused', s === 0);
};

ctx.selectShop = id => {
  ctx.shopId = id;
  scene.render(ctx.g, ctx.shop());
  renderAll();
};

ctx.showTab = (name, opts) => {
  ctx.tab = name;
  for (const t of $$('#tabs [role=tab]')) {
    const on = t.dataset.tab === name;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
  }
  for (const p of $$('.panel')) p.hidden = p.id !== 'panel-' + name;
  panels[name].render(opts);
  if (name === 'adapt') ctx.flag('seenAdapt');
  if (name === 'products') ctx.flag('seenProducts');
};

// ---------------------------------------------------------------- обработка новых операций
const NOTABLE = new Set(['capital', 'order', 'order_rejected', 'delivery', 'rent', 'salary', 'withdraw', 'invest', 'upgrade', 'open_shop', 'transfer_out', 'cash_out', 'price']);

function feedEntry(o) {
  const shop = E.getShop(ctx.g, o.shopId);
  const multi = ctx.g.shops.length > 1 ? ` · ${shop?.name}` : '';
  let text = '', cls = '';
  switch (o.type) {
    case 'delivery': text = `Поставка ${itemsShort(o.items)}: запас +${o.items.reduce((a, i) => a + i.qty, 0)} шт, касса ${rub(o.cash)}`; cls = 'ok'; break;
    case 'order': text = `Заказ №${o.orderId} ${itemsShort(o.items)}, резерв ${rub(o.reserved)}`; break;
    case 'order_rejected': text = `Отказ в заказе ${itemsShort(o.items)}: не хватает денег`; cls = 'bad'; break;
    case 'rent': case 'salary': text = `${opLabel(o.type)} ${rub(o.cash)}`; cls = o.cashAfter < 0 ? 'bad' : ''; break;
    case 'withdraw': text = `Вы забрали ${rub(-o.cash)} в кошелёк`; cls = 'wallet'; break;
    case 'invest': text = `Вы вложили ${rub(o.cash)} из кошелька`; cls = 'wallet'; break;
    case 'sale': text = `Закончился ${E.PRODUCT[o.items[0].productId].emoji} ${E.PRODUCT[o.items[0].productId].name}`; cls = 'warn'; break;
    default: text = o.note || opLabel(o.type);
  }
  return { id: o.id, t: o.t, icon: o.source === 'auto' ? '🤖' : opIcon(o.type), text: text + multi, cls };
}

function afterOps(n0, { player = false } = {}) {
  const g = ctx.g;
  const fresh = g.ops.length > n0 ? g.ops.slice(n0) : [];
  if (fresh.length) {
    dirty = true;
    if (!ctx.simulating) {
      const shop = ctx.shop();
      scene.onOps(fresh, g, shop, Math.max(1, ctx.speed));
      for (const o of fresh) {
        const isStockout = o.type === 'sale' && o.stockAfter[o.items[0].productId] === 0;
        if (NOTABLE.has(o.type) || isStockout) pushFeed(feedEntry(o));
        if (!player && o.type === 'order_rejected') ctx.toast(`⛔ ${o.source === 'auto' ? 'Автоматизация: ' : ''}отказ в заказе — не хватает денег (${esc(E.getShop(g, o.shopId).name)})`, 'bad');
        if (!player && o.type === 'delivery' && ctx.speed <= 1) ctx.toast(`📦 Поставка принята: ${itemsShort(o.items)}, ${rub(o.cash)}`, 'ok', 2500);
      }
    }
  }
  if (g.fx?.length) { if (!ctx.simulating) scene.onFx(g.fx, g, ctx.shop()); g.fx.length = 0; }
  checkMilestones();
  renderQueued = true;
}

function pushFeed(e) {
  feed.unshift(e);
  if (feed.length > FEED_MAX) feed.length = FEED_MAX;
  renderFeed();
}
function rebuildFeed() {
  feed = [];
  const ops = ctx.g.ops;
  for (let i = ops.length - 1; i >= 0 && feed.length < 30 && i > ops.length - 3000; i--) {
    const o = ops[i];
    if (NOTABLE.has(o.type) || (o.type === 'sale' && o.stockAfter[o.items[0].productId] === 0)) feed.push(feedEntry(o));
  }
  renderFeed();
}
function renderFeed() {
  const el = $('#feed');
  if (!feed.length) { el.innerHTML = '<li class="empty-state">Пока тихо. Закажите товар и запустите время ▶</li>'; return; }
  el.innerHTML = feed.slice(0, 30).map(e => `<li class="${e.cls}"><button type="button" class="feed-btn" data-op="${e.id}" title="Открыть операцию №${e.id}">
    <span class="feed-ico" aria-hidden="true">${e.icon}</span><span class="feed-t">${esc(e.text)}</span><span class="feed-time">${dayTime(e.t)}</span></button></li>`).join('');
}

function checkMilestones() {
  const g = ctx.g;
  if (g.stage !== lastStage || g.shops.length !== lastShops) {
    const grew = g.stage > lastStage || g.shops.length > lastShops;
    lastStage = g.stage; lastShops = g.shops.length;
    scene.render(g, ctx.shop(), { animate: grew });
    if (grew) celebrate();
  }
  if (g.daysClosed !== lastDays) {
    lastDays = g.daysClosed;
    if (!ctx.simulating && ctx.tab === 'adapt') panels.adapt.render();
  }
  const info = E.stageInfo(g);
  if (info.next?.ready && !(g.flags?.['ready' + info.next.to])) {
    ctx.flag('ready' + info.next.to);
    if (!ctx.simulating) ctx.toast(`🎯 Условия выполнены: можно ${info.next.to === 1 ? 'перестроить ларёк в магазин' : 'открыть второй магазин и стать сетью'}! Кнопка — в блоке «Развитие».`, 'ok', 8000);
  }
}

function celebrate() {
  const g = ctx.g;
  const st = E.STAGES[g.stage];
  const up = E.UPGRADES.find(u => u.to === g.stage);
  if (g.stage === 2 && g.shops.length > 2) { ctx.toast(`🎉 Открыт новый магазин! Теперь в сети ${g.shops.length} ${plural(g.shops.length, 'магазин', 'магазина', 'магазинов')}.`, 'ok', 6000); return; }
  setTimeout(() => D.message(`${st.emoji} Новый этап: ${st.name}!`, `<div class="celebrate"><div class="confetti" aria-hidden="true">${'🎉✨💰🎊'.repeat(4)}</div>
    <p>Бизнес вырос. Что открылось:</p><ul class="unlock-list">${(up?.unlocks || []).map(u => `<li>✅ ${esc(u)}</li>`).join('')}</ul>
    <p class="muted">Расходы тоже выросли — следите за прибылью в отчёте.</p></div>`), 60);
}

// ---------------------------------------------------------------- отрисовка
function renderClock() {
  const g = ctx.g;
  $('#clockDay').textContent = dayLabel(E.dayOf(g.t));
  $('#clockTime').textContent = E.clock(g.t);
  $('#clock').classList.toggle('closed', !E.isOpenAt(g.t));
}

function kpi(cls, icon, label, value, sub, title = '') {
  return `<div class="kpi ${cls}" title="${esc(title)}"><span class="kpi-ico" aria-hidden="true">${icon}</span><div><div class="kpi-l">${label}</div><div class="kpi-v">${value}</div><div class="kpi-s">${sub}</div></div></div>`;
}
function renderKpis() {
  const g = ctx.g, shop = ctx.shop();
  const day = E.dayOf(g.t);
  const st = g.dayStats[day]?.[shop.id] || {};
  const prev = g.dayStats[day - 1]?.[shop.id];
  const profit = (st.revenue || 0) - (st.cogs || 0) - (st.fees || 0) - (st.rent || 0) - (st.salary || 0);
  const units = E.availableProducts(g).reduce((a, p) => a + (shop.stock[p.id] || 0), 0);
  const inv = Object.values(shop.inv).reduce((a, b) => a + b, 0);
  const transit = g.orders.filter(o => o.shopId === shop.id).reduce((a, o) => a + o.items.reduce((x, i) => x + i.qty, 0), 0);
  const chainCash = g.shops.reduce((a, s) => a + s.cash, 0);
  let html = kpi('cash' + (shop.cash < 0 ? ' neg' : ''), '💰', `Касса: ${esc(shop.name)}`, rub(shop.cash), `доступно ${rub(E.available(shop))} · резерв ${rub(shop.reserved)}`, 'Деньги магазина. Резерв — сумма заказов в пути: спишется при поставке.')
    + kpi('rev', '📈', 'Выручка сегодня', rub(st.revenue || 0), `${num(st.sales || 0)} ${plural(st.sales || 0, 'продажа', 'продажи', 'продаж')}${prev ? ` · вчера ${rub(prev.revenue)}` : ''}`)
    + kpi('profit' + (profit < 0 ? ' neg' : ''), '🧮', 'Прибыль сегодня', rub(profit), 'выручка − себестоимость − аренда − зарплата − доставка', 'Операционная прибыль за текущий игровой день. Аренда и зарплата списываются в 22:00.')
    + kpi('stock', '📦', 'Товар на полках', `${num(units)} шт`, `себестоимость ${rub(inv)} · в пути ${num(transit)} шт`)
    + kpi('lost' + ((st.lostQty || 0) > 0 ? ' warn' : ''), '😞', 'Упущено сегодня', `${num(st.lostQty || 0)} шт`, `≈ ${rub(st.lostRevenue || 0)} выручки · из-за цены ушли: ${num(st.refusals || 0)}`);
  if (g.shops.length > 1) html += kpi('chain', '🏙️', 'Деньги сети', rub(chainCash), `${g.shops.length} ${plural(g.shops.length, 'магазин', 'магазина', 'магазинов')}`);
  html += kpi('wallet', '👛', 'Кошелёк владельца', rub(g.wallet), 'ваши личные деньги — не входят в кассу и прибыль магазинов', 'Сюда попадают деньги, которые вы забрали из кассы. В отчётах магазина они показаны отдельно.');
  setHtml($('#kpis'), html);
}

function renderSceneBar() {
  const g = ctx.g, shop = ctx.shop();
  const st = g.dayStats[E.dayOf(g.t)]?.[shop.id] || {};
  const p = E.shopParams(g, shop);
  setHtml($('#sceneBar'), `<span title="Покупателей зашло сегодня">👥 ${num(st.customers || 0)}</span>
    <span title="Продаж сегодня">🛍️ ${num(st.sales || 0)}</span>
    <span title="Упущено продаж (не было товара)">😞 ${num(st.lostQty || 0)}</span>
    <span title="Ушли из-за высокой цены">💸 ${num(st.refusals || 0)}</span>
    <span class="muted" title="Параметры магазина">${E.STAGES[shop.format === 'kiosk' ? 0 : Math.max(1, g.stage)].name} · полка до ${p.capacity} шт · аренда ${rub(p.rent)}${p.salary ? ` · зарплата ${rub(p.salary)}` : ''} в день</span>`);
}

function renderTransit() {
  const g = ctx.g;
  const list = g.orders.filter(o => g.shops.length === 1 || o.shopId === ctx.shopId);
  if (!list.length) { setHtml($('#transit'), '<p class="empty-state">Заказов в пути нет.</p>'); return; }
  setHtml($('#transit'), '<ul class="transit-list">' + list.slice(0, 6).map(o => {
    const s = E.SUPPLIER[o.supplierId];
    const f = Math.min(1, Math.max(0, (g.t - o.placedT) / (o.eta - o.placedT)));
    return `<li><button type="button" class="feed-btn" data-op="${o.opId}" title="Открыть заказ">
      <span class="feed-ico" aria-hidden="true">${o.source === 'auto' ? '🤖' : s.emoji}</span>
      <span class="feed-t">№${o.id} ${itemsShort(o.items)} <span class="muted">· ${rub(o.total)} · в ${E.clock(o.eta)}${E.dayOf(o.eta) !== E.dayOf(g.t) ? ` (д.${E.dayOf(o.eta) + 1})` : ''}</span></span>
      <span class="progress sm" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(f * 100)}" aria-label="Путь заказа"><span style="width:${f * 100}%"></span></span></button></li>`;
  }).join('') + '</ul>' + (list.length > 6 ? `<p class="muted">и ещё ${list.length - 6}…</p>` : ''));
}

function renderActions() {
  const g = ctx.g;
  const chain = g.stage >= 2;
  const a = (act, icon, label, sub, opts = {}) => `<button type="button" class="act ${opts.cls || ''}" data-action="${act}" ${opts.disabled ? 'disabled' : ''} title="${esc(opts.title || sub)}">
    <span class="act-ico" aria-hidden="true">${icon}</span><span class="act-l">${label}</span><span class="act-s">${sub}</span></button>`;
  setHtml($('#actions'),
    a('order', '📦', 'Заказать товар', 'поставщик привезёт партию', { cls: 'primary' })
    + a('customer', '🙋', 'Позвать покупателя', 'обслужить одного прямо сейчас')
    + a('sale', '🛒', 'Продать вручную', 'продажа за прилавком')
    + a('withdraw', '👛', 'Забрать деньги', 'из кассы в свой кошелёк', { cls: 'wallet' })
    + a('invest', '💼', 'Вложить', 'из кошелька в кассу', { disabled: g.wallet <= 0, title: g.wallet <= 0 ? 'Кошелёк пуст' : '' })
    + a('rule', '🤖', 'Правило', 'автозаказ при низком остатке')
    + a('transfer', '🔀', 'Переместить', chain ? 'товар или деньги между магазинами' : '🔒 откроется в сети', { disabled: !chain }));
}

function bar(value, target) {
  const f = Math.max(0, Math.min(1, value / target));
  return `<span class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(f * 100)}"><span style="width:${f * 100}%"></span></span>`;
}
function renderStage() {
  const g = ctx.g;
  const info = E.stageInfo(g);
  const steps = E.STAGES.map(s => `<li class="${s.id < g.stage ? 'done' : s.id === g.stage ? 'cur' : ''}"><span aria-hidden="true">${s.emoji}</span> ${s.name}</li>`).join('');
  let body = '';
  if (info.next) {
    const n = info.next;
    body = `<p class="stage-goal">Цель: <b>${n.emoji} ${n.name}</b></p>
      <ul class="req-list">${n.reqs.map(q => `<li class="${q.ok ? 'ok' : ''}"><div class="req-top"><span>${q.ok ? '✅' : '⬜'} ${q.label}</span><b>${num(Math.max(0, q.value))} / ${num(q.target)} ${q.unit}</b></div>${bar(q.value, q.target)}${q.note ? `<small class="muted">${q.note}</small>` : ''}</li>`).join('')}</ul>
      <details class="unlocks"><summary>Что откроется (${n.unlocks.length})</summary><ul>${n.unlocks.map(u => `<li>${esc(u)}</li>`).join('')}</ul></details>
      <button type="button" class="btn ${n.ready ? 'btn-hot pulse' : ''}" data-action="${n.to === 1 ? 'upgrade' : 'openshop'}" ${n.ready ? '' : 'aria-disabled="true"'}>
        ${n.to === 1 ? `🏗️ Перестроить за ${rub(n.cost)}` : '🎉 Открыть второй магазин'}</button>
      ${n.ready ? '' : '<p class="muted small">Кнопка станет активной, когда все условия выполнены.</p>'}`;
  } else {
    const ex = info.expansion;
    body = `<p class="stage-goal">Сеть: <b>${ex.shops} из ${ex.max}</b> магазинов</p>
      ${ex.free.length ? `<ul class="req-list">${ex.free.map(d => `<li><div class="req-top"><span>📍 ${d.name}</span><b>${rub(d.openCost)}</b></div><small class="muted">${esc(d.about)}</small></li>`).join('')}</ul>
      <button type="button" class="btn btn-hot" data-action="openshop">🎉 Открыть магазин</button>` : '<p>🏆 Все районы города ваши! Оптимизируйте прибыль сети.</p>'}`;
  }
  setHtml($('#stageCard'), `<h2 id="stageTitle">🚀 Развитие</h2><ol class="stage-steps">${steps}</ol>${body}`);
  $('#stageBadge').textContent = `${E.STAGES[g.stage].emoji} ${E.STAGES[g.stage].name}`;
}

function quests() {
  const g = ctx.g, f = g.flags || {};
  const has = t => g.ops.some(o => o.type === t);
  return [
    ['Закажите товар у поставщика', g.ops.some(o => o.type === 'order' && o.source === 'player')],
    ['Примите поставку (дождитесь грузовика)', has('delivery')],
    ['Проведите продажу: позовите покупателя или запустите время', has('sale')],
    ['Откройте операцию и посмотрите, как изменились остатки и деньги', !!f.seenOp],
    ['Заберите часть денег в кошелёк владельца', has('withdraw')],
    ['Настройте правило автоматизации', g.rules.length > 0],
    ['Создайте большой поток операций (симуляция дней)', !!f.simulated],
    ['Сверьте итоги с журналом во вкладке «Сверка»', !!f.reconciled],
    ['Перестройте ларёк в магазин', g.stage >= 1],
    ['Посмотрите, как адаптация изменила прогноз (после 3 дней)', !!f.seenAdapt && g.daysClosed >= 3],
    ['Откройте второй магазин — станьте сетью', g.stage >= 2],
  ];
}
function renderQuests() {
  const q = quests();
  const done = q.filter(x => x[1]).length;
  $('#questCount').textContent = `${done}/${q.length}`;
  const pending = q.filter(x => !x[1]), doneList = q.filter(x => x[1]);
  setHtml($('#quests'), pending.map(([t], i) => `<li class="${i === 0 ? 'next' : ''}"><span aria-hidden="true">${i === 0 ? '👉' : '⬜'}</span> ${t}</li>`).join('')
    + (doneList.length ? `<li class="done-group"><details><summary>✅ Выполнено: ${doneList.length}</summary><ul>${doneList.map(([t]) => `<li class="done">${t}</li>`).join('')}</ul></details></li>` : '')
    + (!pending.length ? '<li class="next">🏆 Все задания выполнены! Развивайте сеть и следите за прибылью.</li>' : ''));
}

function renderShopTabs() {
  const g = ctx.g;
  const nav = $('#shopTabs');
  nav.hidden = g.shops.length < 2;
  if (nav.hidden) return;
  setHtml(nav, g.shops.map(s => `<button type="button" data-shop="${s.id}" aria-pressed="${s.id === ctx.shopId}" class="${s.cash < 0 ? 'neg' : ''}">
    <span aria-hidden="true">${s.format === 'kiosk' ? '🏪' : '🏬'}</span> ${esc(s.name)} <b>${rub(s.cash)}</b></button>`).join(''));
}

function renderLive() {
  renderClock();
  renderKpis();
  renderSceneBar();
  renderTransit();
  renderStage();
  renderQuests();
  renderShopTabs();
  renderActions();
  scene.update(ctx.g, ctx.shop());
}
function renderAll() {
  renderLive();
  renderFeed();
  panels[ctx.tab].render();
}
ctx.renderAll = renderAll;

// ---------------------------------------------------------------- игровой цикл
function frame(now) {
  const dt = Math.min(0.25, (now - lastFrame) / 1000);
  lastFrame = now;
  const g = ctx.g;
  if (g && ctx.speed > 0 && !ctx.simulating && !document.hidden) {
    let rate = SPEEDS[ctx.speed];
    if (!E.isOpenAt(g.t)) rate *= NIGHT_BOOST;
    carry += dt * rate;
    const mins = Math.floor(carry);
    if (mins > 0) {
      carry -= mins;
      const n0 = g.ops.length;
      E.advance(g, g.t + mins);
      afterOps(n0);
      renderClock();
      dirty = true;
    }
  }
  if (g && !ctx.simulating) {
    if (renderQueued && now - lastRender > 200) {
      renderQueued = false; lastRender = now;
      renderLive();
      if (now - lastPanelLive > 1000) { lastPanelLive = now; panels[ctx.tab].live?.(); }
    } else if (ctx.speed > 0) scene.update(g, ctx.shop());
  }
  requestAnimationFrame(frame);
}

async function persist() {
  if (!dirty || saving || ctx.simulating || !storageOk) return;
  saving = true; dirty = false;
  try { await saveGame(ctx.g); } catch (e) { storageOk = false; showBanner(`Не удалось сохранить прогресс: ${esc(e.message)}. Игра работает, но после перезагрузки начнётся заново.`); }
  saving = false;
}
ctx.persistNow = async onProgress => { dirty = false; if (storageOk) await saveGame(ctx.g, onProgress); };

function showBanner(html) { const b = $('#banner'); b.innerHTML = html; b.hidden = false; }

// ---------------------------------------------------------------- большой поток операций
ctx.simulate = async ({ days = 0, untilOps = 0 }) => {
  const g = ctx.g;
  const prevSpeed = ctx.speed;
  ctx.setSpeed(0);
  ctx.simulating = true;
  g.fx = null;
  const ov = $('#simOverlay'), barEl = $('#simBar'), text = $('#simText'), sub = $('#simSub');
  ov.hidden = false;
  let cancelled = false;
  $('#simCancel').onclick = () => { cancelled = true; };
  $('#simCancel').focus();
  const n0 = g.ops.length, t0 = g.t, day0 = E.dayOf(g.t), start = performance.now();
  const targetT = days ? g.t + days * E.DAY : Infinity;
  const rules0 = g.rules.reduce((a, r) => a + r.stats.fired, 0);
  try {
    for (;;) {
      const slice = performance.now();
      while (performance.now() - slice < 16) {
        if (g.t >= targetT || (untilOps && g.ops.length - n0 >= untilOps)) break;
        E.advance(g, Math.min(targetT, g.t + 60));
      }
      const f = days ? (g.t - t0) / (targetT - t0) : (g.ops.length - n0) / untilOps;
      barEl.firstElementChild.style.width = Math.min(100, f * 100) + '%';
      barEl.setAttribute('aria-valuenow', String(Math.round(f * 100)));
      text.textContent = `${dayLabel(E.dayOf(g.t))}, ${E.clock(g.t)} — создано ${num(g.ops.length - n0)} операций`;
      sub.textContent = `Всего в журнале: ${num(g.ops.length)} · ${((performance.now() - start) / 1000).toFixed(1)} с`;
      if (g.t >= targetT || (untilOps && g.ops.length - n0 >= untilOps) || cancelled) break;
      await new Promise(r => setTimeout(r, 0));
    }
    const genMs = performance.now() - start;
    text.textContent = 'Сохраняю журнал в браузере…';
    const toSave = g.ops.length;
    try {
      await ctx.persistNow((a, b) => { barEl.firstElementChild.style.width = (a / b * 100) + '%'; sub.textContent = `Записано ${num(a)} из ${num(b)}`; });
    } catch (e) { storageOk = false; showBanner('Не удалось сохранить: ' + esc(e.message)); }
    const rep = E.report(g, { fromDay: day0, toDay: E.dayOf(g.t) });
    const rc = E.reconcile(g);
    ctx.flag('simulated');
    D.simSummary({ ops: g.ops.length - n0, total: toSave, days: (g.t - t0) / E.DAY, genMs, rep, rc, autoFired: g.rules.reduce((a, r) => a + r.stats.fired, 0) - rules0, cancelled });
  } finally {
    ov.hidden = true;
    ctx.simulating = false;
    g.fx = [];
    rebuildFeed();
    checkMilestones();
    lastDays = g.daysClosed;
    scene.render(g, ctx.shop());
    renderAll();
    ctx.setSpeed(prevSpeed);
  }
};

// ---------------------------------------------------------------- новая игра
ctx.newGame = async ({ startCash = 5000, seed } = {}) => {
  try { await clearGame(); } catch (e) { storageOk = false; }
  const s = seed ?? (crypto.getRandomValues(new Uint32Array(1))[0] & 0x7fffffff);
  resetPanels();
  start(E.createGame({ seed: s, startCash }));
  ctx.g.flags = {};
  dirty = true;
  await persist();
  D.welcome();
};

function start(g) {
  ctx.g = g;
  g.fx = [];
  g.flags ||= {};
  ctx.shopId = g.shops[0].id;
  lastStage = g.stage; lastShops = g.shops.length; lastDays = g.daysClosed;
  scene.reset();
  scene.render(g, ctx.shop());
  rebuildFeed();
  ctx.setSpeed(0);
  ctx.showTab(ctx.tab);
  renderAll();
}

// ---------------------------------------------------------------- события интерфейса
function bindUi() {
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-action],[data-speed],[data-shop],[data-op],[data-tab]');
    if (!t || t.disabled) return;
    if (t.dataset.speed !== undefined) return ctx.setSpeed(+t.dataset.speed);
    if (t.dataset.shop && t.closest('#shopTabs')) return ctx.selectShop(t.dataset.shop);
    if (t.dataset.tab && t.getAttribute('role') === 'tab') return ctx.showTab(t.dataset.tab);
    if (t.dataset.op && !t.closest('.vt-body')) return D.opDetail(+t.dataset.op);
    const a = t.dataset.action;
    if (!a) return;
    if (t.getAttribute('aria-disabled') === 'true' && (a === 'upgrade' || a === 'openshop')) {
      ctx.toast('Сначала выполните условия этапа — смотрите полоски прогресса.', 'info');
      return;
    }
    const shop = ctx.shop();
    switch (a) {
      case 'order': return D.order({ shopId: t.dataset.shopId || shop.id, productId: t.dataset.product });
      case 'customer': {
        const before = ctx.g.ops.length;
        const r = ctx.act(() => E.serveCustomer(ctx.g, shop.id, { forced: true }));
        if (!r) return;
        const p = E.PRODUCT[r.productId];
        if (r.result === 'sold') ctx.toast(`🛍️ Покупатель купил ${p.emoji} ${esc(p.name)} ×${r.qty} — касса +${rub(r.ops[0].cash)}, остаток ${r.ops[0].stockAfter[p.id]} шт`, 'ok');
        else if (r.result === 'refused') ctx.toast(`💸 Покупатель хотел ${p.emoji} ${esc(p.name)}, но цена ${rub(shop.prices[p.id])} показалась высокой`, 'warn');
        else ctx.toast(`😞 Покупатель хотел ${p.emoji} ${esc(p.name)} ×${r.qty}, а ${r.result === 'partial' ? 'хватило не на всё' : 'на полке пусто'} — упущенная продажа записана`, 'warn');
        return before;
      }
      case 'sale': return D.manualSale();
      case 'withdraw': return D.money('withdraw');
      case 'invest': return D.money('invest');
      case 'rule': return D.rule();
      case 'transfer': return D.transfer();
      case 'simulate': return D.simulate();
      case 'newgame': return D.newGame();
      case 'upgrade': return D.upgrade();
      case 'openshop': return D.openShop();
    }
  });
  // вкладки: стрелки влево/вправо
  $('#tabs').addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const tabs = $$('#tabs [role=tab]');
    let i = tabs.findIndex(t => t.getAttribute('aria-selected') === 'true');
    i = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    tabs[i].focus();
    ctx.showTab(tabs[i].dataset.tab);
    e.preventDefault();
  });
  document.addEventListener('keydown', e => {
    if (e.code !== 'Space' || e.target.closest('input,textarea,select,button,[contenteditable],dialog') || $('#dlg').open) return;
    e.preventDefault();
    ctx.setSpeed(ctx.speed === 0 ? (ctx.lastSpeed || 1) : (ctx.lastSpeed = ctx.speed, 0));
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });
  addEventListener('pagehide', () => persist());
  setInterval(persist, 3000);
}

// ---------------------------------------------------------------- запуск
async function boot() {
  globalThis.__kiosk = { ctx, E }; // для отладки из консоли браузера
  scene = createScene($('#scene'));
  bindUi();
  let g = null;
  try {
    g = await loadGame();
  } catch (e) {
    if (/IndexedDB/.test(e.message)) { storageOk = false; showBanner('⚠️ Браузер не даёт сохранять данные (IndexedDB недоступен) — прогресс не сохранится после перезагрузки.'); }
    else showBanner(`⚠️ Сохранение не удалось загрузить: ${esc(e.message)}. <button type="button" class="btn" data-action="newgame">Начать новую игру</button>`);
  }
  $('#loading').remove();
  if (g) {
    start(g);
    ctx.toast(`С возвращением! ${dayLabel(E.dayOf(g.t))}, ${E.clock(g.t)} · в журнале ${num(g.ops.length)} ${plural(g.ops.length, 'операция', 'операции', 'операций')}`, 'info');
  } else {
    start(E.createGame({ seed: crypto.getRandomValues(new Uint32Array(1))[0] & 0x7fffffff }));
    dirty = true;
    D.welcome();
  }
  requestAnimationFrame(frame);
}
boot();
