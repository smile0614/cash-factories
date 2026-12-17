// Диалоги: заказ, цена, продажа, деньги владельца, операция, правило, перемещение, симуляция, этапы.
import * as E from './engine.js';
import { ctx } from './ctx.js';
import { rub, num, esc, pct, dec, signedRub, signed, plural, dayTime, itemsShort, opIcon, opLabel, $, $$ } from './format.js';

const dlg = $('#dlg');
const form = $('#dlgForm');
let submitFn = null, inputFn = null, resumeSpeed = null;

function open({ title, body, foot, submit, onInput, wide = false, init }) {
  $('#dlgTitle').innerHTML = title;
  $('#dlgBody').innerHTML = body;
  $('#dlgFoot').innerHTML = foot ?? (submit ? '<button type="button" class="btn btn-ghost" data-close>Отмена</button><button class="btn btn-hot" value="ok">Готово</button>' : '<button type="button" class="btn" data-close>Закрыть</button>');
  dlg.classList.toggle('wide', wide);
  $('#dlgBody').onclick = null;
  $('#dlgFoot').onclick = null;
  submitFn = submit || null;
  inputFn = onInput || null;
  if (!dlg.open) {
    if (resumeSpeed === null) resumeSpeed = ctx.speed;
    ctx.setSpeed(0);
    dlg.showModal();
  }
  init?.(dlg);
  inputFn?.(dlg);
  const first = dlg.querySelector('[autofocus]') || dlg.querySelector('.dlg-body input, .dlg-body select, .dlg-body button, .dlg-foot .btn-hot');
  first?.focus();
}
export function close() { if (dlg.open) { submitFn = inputFn = null; dlg.close(); } }
// Событие close приходит асинхронно: если за это время открыли следующий диалог — ничего не трогаем.
dlg.addEventListener('close', () => {
  if (dlg.open) return;
  submitFn = inputFn = null;
  if (resumeSpeed !== null && !ctx.simulating) ctx.setSpeed(resumeSpeed);
  resumeSpeed = null;
});
dlg.addEventListener('click', e => {
  const go = e.target.closest('[data-gotab]');
  if (go) { e.preventDefault(); close(); ctx.showTab(go.dataset.gotab); document.querySelector('.tabs-wrap').scrollIntoView({ behavior: 'smooth' }); return; }
  if (e.target.closest('[data-close]')) { e.preventDefault(); close(); }
  else if (e.target === dlg) close(); // клик по подложке
});
dlg.addEventListener('input', () => inputFn?.(dlg));
dlg.addEventListener('change', () => inputFn?.(dlg));
form.addEventListener('submit', e => {
  e.preventDefault();
  if (!submitFn) return close();
  const data = Object.fromEntries(new FormData(form));
  const keep = submitFn(data, e.submitter);
  if (keep !== false) close();
});

const shopOptions = (sel, withAll = false) => (withAll ? `<option value="all">Все магазины</option>` : '') +
  ctx.g.shops.map(s => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
const productOptions = (sel, withAll = false) => (withAll ? `<option value="all">Все товары</option>` : '') +
  E.availableProducts(ctx.g).map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${p.emoji} ${esc(p.name)}</option>`).join('');
const supplierCards = (sel, name = 'supplier') => E.availableSuppliers(ctx.g).map(s => `
  <label class="choice"><input type="radio" name="${name}" value="${s.id}" ${s.id === sel ? 'checked' : ''}>
    <span class="choice-box"><span class="choice-ico" aria-hidden="true">${s.emoji}</span><b>${esc(s.name)}</b>
    <small>${s.lead >= 60 ? (s.lead / 60) + ' ч в пути' : s.lead + ' мин'} · цена ×${dec(s.priceMul, 2)} · доставка ${rub(s.fee)}${s.minUnits ? ` · от ${s.minUnits} шт` : ''}</small></span></label>`).join('');

export function message(title, html) { open({ title, body: html }); }
export function confirmDialog(title, html, okLabel, onOk) {
  open({ title, body: html, foot: `<button type="button" class="btn btn-ghost" data-close>Отмена</button><button class="btn btn-danger" value="ok">${okLabel}</button>`, submit: () => { onOk(); } });
}

// ---------------------------------------------------------------- приветствие
export function welcome() {
  open({
    title: '🏪 Ваш ларёк у метро открывается!',
    body: `<div class="welcome">
      <p>У вас <b>${rub(ctx.g.shops[0].cash)} на кассе</b> и пустые полки. Покупатели уже идут мимо. Задача — вырасти <b>от ларька до торговой сети</b>.</p>
      <ol class="steps">
        <li><b>Закажите товар</b> — «Быстрый опт» привезёт партию через час. Деньги резервируются и списываются при поставке.</li>
        <li><b>Запустите время</b> кнопкой ▶ (или пробелом). Покупатели заходят, покупают, а если товара нет — уходят ни с чем.</li>
        <li><b>Настройте автозаказ</b>, следите за деньгами, забирайте прибыль в свой кошелёк и выполняйте условия роста.</li>
      </ol>
      <p class="muted">Подсказки — в блоке «📋 Задания» справа. Всё сохраняется в браузере автоматически.</p></div>`,
    foot: '<button type="button" class="btn btn-ghost" data-close>Осмотреться</button><button class="btn btn-hot" value="starter">📦 Заказать стартовый набор</button>',
    submit: () => { setTimeout(() => order({ preset: 'starter' })); },
  });
}

// ---------------------------------------------------------------- заказ поставщику
export function order({ shopId = ctx.shop().id, productId = null, preset = null } = {}) {
  const g = ctx.g;
  let state = { shopId, supplier: 'fast' };
  const prods = E.availableProducts(g);
  const initQty = p => {
    const shop = E.getShop(g, state.shopId);
    const free = E.shopParams(g, shop).capacity - (shop.stock[p.id] || 0) - E.inTransit(g, shop.id, p.id);
    if (preset === 'starter') return Math.min(30, free);
    if (productId) return p.id === productId ? Math.max(0, E.recommendQty(g, shop, p.id, 1.5)) || Math.min(10, free) : 0;
    return 0;
  };
  const rows = () => {
    const shop = E.getShop(g, state.shopId);
    const cap = E.shopParams(g, shop).capacity;
    return prods.map(p => {
      const transit = E.inTransit(g, shop.id, p.id), have = shop.stock[p.id] || 0;
      const free = Math.max(0, cap - have - transit);
      const fc = E.forecast(g, shop, p.id);
      return `<tr data-p="${p.id}">
        <th scope="row"><span aria-hidden="true">${p.emoji}</span> ${esc(p.name)}</th>
        <td class="num">${have}<span class="muted">/${cap}</span>${transit ? ` <span class="tag">+${transit} в пути</span>` : ''}</td>
        <td class="num" title="Прогноз спроса в день (с учётом адаптации)">${dec(fc.value)}</td>
        <td class="num unit"></td>
        <td><input type="number" name="q_${p.id}" min="0" max="${free}" step="1" value="${Math.min(free, initQty(p))}" aria-label="Количество: ${esc(p.name)}" inputmode="numeric"> <small class="muted">макс ${free}</small></td>
        <td class="num sum"></td></tr>`;
    }).join('');
  };
  const body = () => `
    ${g.shops.length > 1 ? `<label class="field">Магазин <select name="shop">${shopOptions(state.shopId)}</select></label>` : ''}
    <fieldset class="choices"><legend>Поставщик</legend>${supplierCards(state.supplier)}</fieldset>
    <div class="row-btns"><button type="button" class="btn sm" data-fill="forecast">🧠 По прогнозу на 1,5 дня</button><button type="button" class="btn sm" data-fill="max">До полной полки</button><button type="button" class="btn sm btn-ghost" data-fill="zero">Очистить</button></div>
    <div class="table-scroll"><table class="tbl compact"><thead><tr><th>Товар</th><th class="num">На полке</th><th class="num">Прогноз/день</th><th class="num">Закупка</th><th>Заказать, шт</th><th class="num">Сумма</th></tr></thead><tbody id="ordRows">${rows()}</tbody></table></div>
    <div class="order-sum" id="ordSum" aria-live="polite"></div>`;
  const calc = root => {
    const shop = E.getShop(g, state.shopId);
    const sup = E.SUPPLIER[state.supplier];
    let goods = 0, units = 0;
    for (const tr of $$('#ordRows tr', root)) {
      const pid = tr.dataset.p;
      const q = Math.max(0, Math.floor(+tr.querySelector('input').value || 0));
      const u = E.unitCost(sup.id, pid);
      tr.querySelector('.unit').textContent = rub(u);
      tr.querySelector('.sum').textContent = q ? rub(q * u) : '—';
      goods += q * u; units += q;
    }
    const total = goods + (units ? sup.fee : 0);
    const av = E.available(shop);
    const short = total > av;
    const minBad = sup.minUnits && units > 0 && units < sup.minUnits;
    $('#ordSum', root).innerHTML = `
      <div><span>Товар</span><b>${rub(goods)}</b></div><div><span>Доставка</span><b>${rub(units ? sup.fee : 0)}</b></div>
      <div class="total"><span>Итого (${num(units)} шт)</span><b>${rub(total)}</b></div>
      <div><span>Доступно в кассе</span><b>${rub(av)}</b></div>
      <div><span>Останется доступно</span><b class="${short ? 'neg' : ''}">${rub(av - total)}</b></div>
      <p class="hint">Деньги <b>резервируются</b> сейчас и <b>списываются при поставке</b> (через ${sup.lead >= 60 ? sup.lead / 60 + ' ч' : sup.lead + ' мин'}). Запас вырастет тоже при поставке.</p>
      ${short ? `<p class="warnbox">⛔ Денег не хватает на ${rub(total - av)}. Если оформить так — поставщик откажет, и в журнале появится операция «Отказ в заказе». <button type="button" class="btn sm" data-fill="afford">Уменьшить до доступного</button></p>` : ''}
      ${minBad ? `<p class="warnbox">${esc(sup.name)} принимает заказы от ${sup.minUnits} шт.</p>` : ''}`;
    const btn = dlg.querySelector('.dlg-foot .btn-hot');
    if (btn) btn.textContent = units ? `📝 Заказать за ${rub(total)}` : 'Укажите количество';
  };
  const fill = (root, how) => {
    const shop = E.getShop(g, state.shopId);
    const cap = E.shopParams(g, shop).capacity;
    for (const tr of $$('#ordRows tr', root)) {
      const pid = tr.dataset.p, inp = tr.querySelector('input');
      const free = +inp.max;
      if (how === 'forecast') inp.value = Math.min(free, E.recommendQty(g, shop, pid, 1.5));
      if (how === 'max') inp.value = free;
      if (how === 'zero') inp.value = 0;
    }
    if (how === 'afford') {
      const sup = E.SUPPLIER[state.supplier];
      const items = $$('#ordRows tr', root).map(tr => ({ tr, unitCost: E.unitCost(sup.id, tr.dataset.p), qty: +tr.querySelector('input').value || 0 }));
      let budget = E.available(shop) - sup.fee;
      const goods = items.reduce((a, i) => a + i.qty * i.unitCost, 0);
      const f = Math.max(0, budget / goods);
      for (const i of items) { i.qty = Math.floor(i.qty * f); budget -= i.qty * i.unitCost; i.tr.querySelector('input').value = i.qty; }
    }
    calc(root);
  };
  open({
    title: '📦 Заказ поставщику', wide: true, body: body(),
    foot: '<button type="button" class="btn btn-ghost" data-close>Отмена</button><button class="btn btn-hot" value="ok">Заказать</button>',
    init: root => {
      $('#dlgBody').onclick = e => { const b = e.target.closest('[data-fill]'); if (b) fill(root, b.dataset.fill); };
    },
    onInput: root => {
      const sel = root.querySelector('select[name=shop]');
      const sup = root.querySelector('input[name=supplier]:checked')?.value || 'fast';
      if (sel && sel.value !== state.shopId) { state.shopId = sel.value; $('#ordRows', root).innerHTML = rows(); }
      state.supplier = sup;
      calc(root);
    },
    submit: data => {
      const items = prods.map(p => ({ productId: p.id, qty: Math.max(0, Math.floor(+data['q_' + p.id] || 0)) })).filter(i => i.qty > 0);
      if (!items.length) { ctx.toast('Укажите количество хотя бы для одного товара', 'warn'); return false; }
      const res = ctx.act(() => E.placeOrder(g, { shopId: state.shopId, supplierId: state.supplier, items }));
      if (!res) return false;
      if (!res.ok) {
        ctx.toast(`⛔ Отказ: ${esc(res.op.note)} — записано в журнал (операция №${res.op.id})`, 'bad', 8000);
        calc(dlg);
        return false;
      }
      ctx.toast(`📝 Заказ №${res.order.id} оформлен: ${itemsShort(res.order.items)}, ${rub(res.order.total)} в резерве. Грузовик приедет в ${E.clock(res.order.eta)}. Запустите время ▶`, 'ok', 6000);
    },
  });
}

// ---------------------------------------------------------------- цена
export function price(productId, shopId = ctx.shop().id) {
  const g = ctx.g, p = E.PRODUCT[productId];
  const shop = E.getShop(g, shopId);
  const cur = shop.prices[p.id];
  const cost = E.unitCost('eco', p.id);
  open({
    title: `🏷️ Цена: ${p.emoji} ${esc(p.name)}`,
    body: `<label class="field">Цена продажи, ₽ <input type="number" name="price" min="1" max="${p.ref * 4}" step="1" value="${cur}" autofocus inputmode="numeric"></label>
      <input type="range" name="range" min="${Math.max(1, Math.round(cost * 0.8))}" max="${Math.round(p.ref * 2.5)}" value="${cur}" aria-label="Цена (ползунок)">
      ${g.shops.length > 1 ? `<label class="field">Где менять <select name="where"><option value="${shop.id}">Только «${esc(shop.name)}»</option><option value="all">Во всех магазинах</option></select></label>` : ''}
      <div class="price-info" id="priceInfo" aria-live="polite"></div>
      <p class="hint">Обычная цена на рынке — ${rub(p.ref)}. Чем дороже, тем чаще покупатель уходит («💸 дорого»). Чувствительность к цене у этого товара: ${dec(p.elasticity)}. Слишком высокая цена (+25%) ещё и снижает популярность товара.</p>`,
    foot: '<button type="button" class="btn btn-ghost" data-close>Отмена</button><button class="btn btn-hot" value="ok">Установить цену</button>',
    onInput: root => {
      const num_ = root.querySelector('[name=price]'), range = root.querySelector('[name=range]');
      if (document.activeElement === range) num_.value = range.value; else range.value = num_.value;
      const pr = Math.max(1, +num_.value || 1);
      const prob = E.buyProbability(p, pr);
      const base = E.buyProbability(p, p.ref);
      const margin = pr - cost;
      $('#priceInfo', root).innerHTML = `<div><span>Купят из 100 желающих</span><b>${Math.round(prob * 100)}</b><small>при обычной цене ${Math.round(base * 100)}</small></div>
        <div><span>Наценка к закупке (эконом)</span><b class="${margin < 0 ? 'neg' : ''}">${rub(margin)} (${pct(margin / cost)})</b></div>
        <div><span>Валовая прибыль со 100 желающих</span><b class="${margin < 0 ? 'neg' : ''}">${rub(prob * 100 * 1.4 * margin)}</b><small>при обычной ${rub(base * 140 * (p.ref - cost))}</small></div>`;
    },
    submit: data => {
      const ops = ctx.act(() => E.setPrice(g, data.where || shop.id, p.id, data.price));
      if (!ops) return false;
      ctx.toast(ops.length ? `🏷️ ${p.emoji} теперь ${rub(+data.price)} — изменение записано в журнал` : 'Цена не изменилась', 'ok');
    },
  });
}

// ---------------------------------------------------------------- ручная продажа
export function manualSale() {
  const g = ctx.g, shop = ctx.shop();
  open({
    title: '🛒 Продажа за прилавком',
    body: `<p>Продайте товар покупателю вручную по текущей цене магазина «${esc(shop.name)}».</p>
      <label class="field">Товар <select name="product">${E.availableProducts(g).map(p => `<option value="${p.id}">${p.emoji} ${esc(p.name)} — ${rub(shop.prices[p.id])}, на полке ${shop.stock[p.id] || 0}</option>`).join('')}</select></label>
      <label class="field">Количество <input type="number" name="qty" min="1" step="1" value="1" inputmode="numeric"></label>
      <div id="saleInfo" class="price-info" aria-live="polite"></div>`,
    foot: '<button type="button" class="btn btn-ghost" data-close>Отмена</button><button class="btn btn-hot" value="ok">Продать</button>',
    onInput: root => {
      const pid = root.querySelector('[name=product]').value, q = Math.floor(+root.querySelector('[name=qty]').value || 0);
      const have = shop.stock[pid] || 0;
      $('#saleInfo', root).innerHTML = `<div><span>На полке</span><b>${have} шт</b></div><div><span>Касса</span><b>${rub(shop.cash)} → ${rub(shop.cash + (q <= have ? q * shop.prices[pid] : 0))}</b></div>
        ${q > have ? `<p class="warnbox">Нельзя продать ${q} шт — на полке только ${have}. Продажа не будет проведена.</p>` : ''}`;
    },
    submit: data => {
      const op = ctx.act(() => E.manualSale(g, shop.id, data.product, data.qty));
      if (!op) return false;
      ctx.toast(`🛍️ Продано ${itemsShort(op.items)}: касса ${signedRub(op.cash)}, остаток ${op.stockBefore[op.items[0].productId]} → ${op.stockAfter[op.items[0].productId]}`, 'ok');
    },
  });
}

// ---------------------------------------------------------------- деньги владельца
export function money(kind) {
  const g = ctx.g;
  let shopId = ctx.shop().id;
  const isW = kind === 'withdraw';
  open({
    title: isW ? '👛 Забрать деньги себе' : '💼 Вложить личные деньги в магазин',
    body: `${g.shops.length > 1 ? `<label class="field">Магазин <select name="shop">${shopOptions(shopId)}</select></label>` : ''}
      <label class="field">Сумма, ₽ <input type="number" name="amount" min="1" step="1" autofocus inputmode="numeric"></label>
      <div class="row-btns" id="quick"></div>
      <div class="price-info" id="monInfo" aria-live="polite"></div>
      <p class="hint">${isW ? 'Деньги уходят из кассы магазина в ваш <b>личный кошелёк</b>. Это не расход и не уменьшает прибыль — в отчёте показано отдельной строкой «Выведено владельцу». Зарезервированные под заказы деньги забрать нельзя.' : 'Если магазину не хватает денег на заказ или он ушёл в минус после аренды — можно вложить деньги из кошелька. Это не выручка: в отчёте отдельная строка.'}</p>`,
    foot: `<button type="button" class="btn btn-ghost" data-close>Отмена</button><button class="btn btn-hot" value="ok">${isW ? 'Забрать' : 'Вложить'}</button>`,
    init: root => {
      root.querySelector('#quick').onclick = e => { const b = e.target.closest('[data-v]'); if (b) { root.querySelector('[name=amount]').value = b.dataset.v; inputFn(root); } };
    },
    onInput: root => {
      shopId = root.querySelector('[name=shop]')?.value || shopId;
      const shop = E.getShop(g, shopId);
      const max = isW ? Math.max(0, E.available(shop)) : g.wallet;
      $('#quick', root).innerHTML = [0.25, 0.5, 1].map(f => `<button type="button" class="btn sm" data-v="${Math.floor(max * f)}">${f === 1 ? 'Всё' : pct(f)}: ${rub(Math.floor(max * f))}</button>`).join('');
      const a = Math.floor(+root.querySelector('[name=amount]').value || 0);
      $('#monInfo', root).innerHTML = `<div><span>Касса «${esc(shop.name)}»</span><b>${rub(shop.cash)} → ${rub(shop.cash + (isW ? -a : a))}</b></div>
        <div><span>Ваш кошелёк</span><b>${rub(g.wallet)} → ${rub(g.wallet + (isW ? a : -a))}</b></div>
        <div><span>${isW ? 'Можно забрать' : 'В кошельке'}</span><b>${rub(max)}</b></div>`;
    },
    submit: data => {
      const op = ctx.act(() => (isW ? E.withdraw : E.invest)(g, shopId, data.amount));
      if (!op) return false;
      ctx.toast(isW ? `👛 +${rub(-op.cash)} в вашем кошельке (теперь ${rub(g.wallet)})` : `💼 ${rub(op.cash)} вложено в кассу`, 'ok');
    },
  });
}

// ---------------------------------------------------------------- карточка операции
export function opDetail(id) {
  const g = ctx.g;
  const o = g.ops[id - 1];
  if (!o) return ctx.toast('Операция не найдена', 'warn');
  ctx.flag('seenOp');
  const shop = E.getShop(g, o.shopId);
  const rule = o.ruleId ? g.rules.find(r => r.id === o.ruleId) : null;
  const related = [];
  if (o.orderId) for (const x of g.ops) if (x.orderId === o.orderId && x.id !== o.id && x.shopId === o.shopId) related.push(x);
  if (o.ref) related.push(g.ops[o.ref - 1]);
  const itemsRows = o.items.map(it => {
    const p = E.PRODUCT[it.productId];
    const amount = o.type === 'sale' ? it.qty * it.price : ['delivery', 'order', 'order_rejected'].includes(o.type) ? it.qty * (it.unitCost ?? it.price) : o.type === 'lost' ? it.qty * it.price : null;
    return `<tr><th scope="row">${p.emoji} ${esc(p.name)}</th><td class="num">${it.qty}</td>
      <td class="num">${o.type === 'price' ? `${rub(it.oldPrice)} → ${rub(it.price)}` : it.price ? rub(it.price) : '—'}</td>
      <td class="num">${amount !== null ? rub(amount) : '—'}</td><td class="num">${it.cost !== undefined ? rub(it.cost) : '—'}</td></tr>`;
  }).join('');
  const stockRows = Object.keys(o.stockAfter).map(pid => {
    const p = E.PRODUCT[pid], b = o.stockBefore[pid], a = o.stockAfter[pid];
    return `<tr><th scope="row">${p.emoji} ${esc(p.name)}</th><td class="num">${b}</td><td class="num">${a}</td><td class="num ${a - b > 0 ? 'pos' : a - b < 0 ? 'neg' : ''}">${signed(a - b)}</td></tr>`;
  }).join('');
  const explain = {
    sale: 'Продажа: запас уменьшился на проданное количество, касса выросла на сумму продажи. Себестоимость (средняя цена закупки) пойдёт в отчёт как расход на проданный товар.',
    lost: 'Покупатель хотел товар, но его не было на полке (или не хватило). Денег и остатков это не меняет — но такой спрос учитывается адаптацией прогноза, чтобы дефицит не занижал заказы.',
    order: 'Заказ: деньги ещё не списаны, а зарезервированы — их нельзя потратить или забрать, пока не придёт поставка.',
    order_rejected: 'Отказ: доступных денег (касса − резерв) не хватило на заказ. Ничего не изменилось, запись нужна для учёта.',
    delivery: 'Поставка: запас вырос, касса уменьшилась на стоимость товара и доставки, резерв снят.',
    withdraw: 'Деньги ушли из кассы в личный кошелёк владельца. Это не расход магазина.',
    invest: 'Деньги из личного кошелька владельца пришли в кассу. Это не выручка.',
  }[o.type] || '';
  open({
    title: `${opIcon(o.type)} ${opLabel(o.type)} <span class="muted">№${o.id}</span>`, wide: true,
    body: `<dl class="kv">
        <div><dt>Когда</dt><dd>День ${o.day + 1} (${E.weekday(o.day)}), ${E.clock(o.t)}</dd></div>
        <div><dt>Магазин</dt><dd>${shop ? esc(shop.name) : '—'}</dd></div>
        <div><dt>Кто инициировал</dt><dd>${o.source === 'auto' ? `🤖 Автоматизация${rule ? `: правило «${esc(rule.name)}»` : ` (правило №${o.ruleId}, удалено)`}` : E.SOURCES[o.source]}</dd></div>
        ${o.supplierId ? `<div><dt>Поставщик</dt><dd>${E.SUPPLIER[o.supplierId].emoji} ${esc(E.SUPPLIER[o.supplierId].name)}</dd></div>` : ''}
        ${o.orderId ? `<div><dt>Заказ</dt><dd>№${o.orderId}</dd></div>` : ''}
      </dl>
      ${o.note ? `<p class="note">${esc(o.note)}</p>` : ''}
      ${explain ? `<p class="hint">${explain}</p>` : ''}
      ${o.items.length ? `<h3>Товары</h3><div class="table-scroll"><table class="tbl compact"><thead><tr><th>Товар</th><th class="num">Кол-во</th><th class="num">Цена за шт</th><th class="num">Сумма</th><th class="num">Себестоимость</th></tr></thead><tbody>${itemsRows}</tbody></table></div>` : ''}
      <div class="delta-grid">
        <div class="delta-card"><h3>💰 Деньги магазина</h3><p class="big-delta"><span>${rub(o.cashBefore)}</span> → <b>${rub(o.cashAfter)}</b></p><p class="${o.cash > 0 ? 'pos' : o.cash < 0 ? 'neg' : 'muted'}">${o.cash ? signedRub(o.cash) : 'без изменений'}</p>
          ${o.reserved ? `<p class="muted">Резерв под заказы: ${signedRub(o.reserved)} (стало ${rub(o.reservedAfter)})</p>` : ''}${o.fee ? `<p class="muted">в т.ч. доставка ${rub(o.fee)}</p>` : ''}</div>
        <div class="delta-card wallet"><h3>👛 Кошелёк владельца</h3><p class="big-delta"><span>${rub(o.walletAfter - o.wallet)}</span> → <b>${rub(o.walletAfter)}</b></p><p class="${o.wallet ? 'pos' : 'muted'}">${o.wallet ? signedRub(o.wallet) : 'без изменений'}</p></div>
      </div>
      ${stockRows ? `<h3>📦 Остатки</h3><div class="table-scroll"><table class="tbl compact"><thead><tr><th>Товар</th><th class="num">Было</th><th class="num">Стало</th><th class="num">Изменение</th></tr></thead><tbody>${stockRows}</tbody></table></div>` : ''}
      ${related.length ? `<h3>Связанные операции</h3><ul class="related">${related.map(r => `<li><button type="button" class="link" data-rel="${r.id}">${opIcon(r.type)} №${r.id} ${opLabel(r.type)} · ${dayTime(r.t)} · ${esc(E.getShop(g, r.shopId)?.name || '')}</button></li>`).join('')}</ul>` : ''}`,
    init: root => { $('#dlgBody').onclick = e => { const b = e.target.closest('[data-rel]'); if (b) opDetail(+b.dataset.rel); }; },
  });
}

// ---------------------------------------------------------------- правило автоматизации
export function rule(id = null) {
  const g = ctx.g;
  const existing = id ? g.rules.find(r => r.id === id) : null;
  const maxRules = E.STAGES[g.stage].maxRules;
  if (!existing && g.rules.length >= maxRules) {
    return message('🤖 Лимит правил', `<p>На этапе «${E.STAGES[g.stage].name}» доступно правил: <b>${maxRules}</b>. Отредактируйте существующее правило во вкладке «Автоматизация» или развивайте бизнес: в магазине — до 8, в сети — до 20.</p>
      <button type="button" class="btn" data-gotab="rules">Открыть «Автоматизацию»</button>`);
  }
  const r = existing || { ...E.ruleDefaults(g), shopId: ctx.shop().id };
  open({
    title: existing ? `🤖 Правило «${esc(r.name)}»` : '🤖 Новое правило автоматизации', wide: true,
    body: `<label class="field">Название <input name="name" value="${esc(r.name)}" maxlength="60" required></label>
      <div class="form-grid">
        <label class="field">Магазин <select name="shopId">${g.stage >= 2 ? `<option value="all" ${r.shopId === 'all' ? 'selected' : ''}>Все магазины</option>` : ''}${shopOptions(r.shopId)}</select></label>
        <label class="field">Товар <select name="productId">${productOptions(r.productId, true)}</select></label>
      </div>
      <fieldset class="rule-sentence"><legend>Когда срабатывает</legend>
        <p>Если <b>запас</b> (на полке + в пути) меньше
        <input type="number" name="tval" min="0.1" step="0.1" value="${r.trigger.value}" aria-label="Порог" class="w-sm">
        <select name="tkind"><option value="units" ${r.trigger.kind === 'units' ? 'selected' : ''}>шт</option><option value="days" ${r.trigger.kind === 'days' ? 'selected' : ''}>дней продаж по прогнозу 🧠</option></select></p></fieldset>
      <fieldset class="rule-sentence"><legend>Что делает</legend>
        <p>Заказать <select name="mode">
          <option value="fixed" ${r.mode === 'fixed' ? 'selected' : ''}>фиксированно</option>
          <option value="upto" ${r.mode === 'upto' ? 'selected' : ''}>до уровня</option>
          <option value="forecast" ${r.mode === 'forecast' ? 'selected' : ''}>по прогнозу на N дней 🧠</option></select>
          <span data-m="fixed"><input type="number" name="qty" min="1" step="1" value="${r.qty}" class="w-sm" aria-label="Количество"> шт</span>
          <span data-m="upto">до <input type="number" name="upto" min="1" step="1" value="${r.upto}" class="w-sm" aria-label="Уровень запаса"> шт</span>
          <span data-m="forecast">на <input type="number" name="days" min="0.5" step="0.5" value="${r.days}" class="w-sm" aria-label="Дней"> дн.</span>
          у <select name="supplierId">${E.availableSuppliers(g).map(s => `<option value="${s.id}" ${s.id === r.supplierId ? 'selected' : ''}>${s.emoji} ${esc(s.name)}</option>`).join('')}</select></p>
        <div class="form-grid">
          <label class="field">Лимит на один заказ, ₽ (0 — без лимита) <input type="number" name="maxSpend" min="0" step="100" value="${r.maxSpend}"></label>
          <label class="check"><input type="checkbox" name="partial" ${r.partial ? 'checked' : ''}> Если денег не хватает — заказать на сколько хватает (иначе отказ)</label>
        </div></fieldset>
      <label class="check"><input type="checkbox" name="enabled" ${r.enabled !== false ? 'checked' : ''}> Правило включено</label>
      <div class="preview" id="rulePreview" aria-live="polite"></div>
      <p class="hint">Правило проверяется каждые 10 игровых минут. «Запас» учитывает едущие заказы, поэтому правило не заказывает повторно, пока партия в пути. После отказа из-за денег правило ждёт час. Каждое срабатывание видно в журнале правила и в операциях (🤖).</p>`,
    foot: `${existing ? '<button type="button" class="btn btn-danger" data-del>Удалить</button>' : ''}<button type="button" class="btn btn-ghost" data-close>Отмена</button><button class="btn btn-hot" value="ok">${existing ? 'Сохранить' : 'Создать правило'}</button>`,
    init: root => {
      root.querySelector('[data-del]')?.addEventListener('click', () => { E.deleteRule(g, existing.id); ctx.dirty(); ctx.toast('Правило удалено', 'info'); close(); ctx.renderAll(); });
    },
    onInput: root => {
      const f = Object.fromEntries(new FormData(form));
      for (const s of $$('[data-m]', root)) s.hidden = s.dataset.m !== f.mode;
      // предпросмотр: что правило сделало бы прямо сейчас
      const shops = f.shopId === 'all' ? g.shops : [E.getShop(g, f.shopId)];
      const prods = f.productId === 'all' ? E.availableProducts(g) : [E.PRODUCT[f.productId]];
      const lines = [];
      for (const shop of shops) for (const p of prods) {
        const pos = (shop.stock[p.id] || 0) + E.inTransit(g, shop.id, p.id);
        const fc = E.forecast(g, shop, p.id).value;
        const thr = f.tkind === 'units' ? +f.tval : fc * +f.tval;
        const cap = E.shopParams(g, shop).capacity;
        let q = f.mode === 'fixed' ? +f.qty : f.mode === 'upto' ? +f.upto - pos : Math.ceil(fc * +f.days) - pos;
        q = Math.max(0, Math.min(Math.floor(q), cap - pos));
        lines.push(`<li class="${pos < thr && q > 0 ? 'fire' : ''}">${p.emoji} ${shops.length > 1 ? esc(shop.name) + ': ' : ''}запас ${pos} ${pos < thr ? '<' : '≥'} ${dec(thr)} → ${pos < thr && q > 0 ? `<b>заказ ${q} шт ≈ ${rub(q * E.unitCost(f.supplierId, p.id))}</b>` : 'ничего'}</li>`);
      }
      $('#rulePreview', root).innerHTML = `<h3>Если бы проверка была сейчас:</h3><ul>${lines.slice(0, 16).join('')}</ul>${lines.length > 16 ? `<p class="muted">…и ещё ${lines.length - 16}</p>` : ''}`;
    },
    submit: f => {
      const saved = ctx.act(() => E.saveRule(g, {
        id: existing?.id, name: f.name.trim() || 'Правило', shopId: f.shopId, productId: f.productId, supplierId: f.supplierId,
        trigger: { kind: f.tkind, value: +f.tval }, mode: f.mode, qty: Math.floor(+f.qty), upto: Math.floor(+f.upto), days: +f.days,
        maxSpend: +f.maxSpend, partial: !!f.partial, enabled: !!f.enabled,
      }));
      if (!saved) return false;
      ctx.dirty();
      ctx.toast(`🤖 Правило «${esc(saved.name)}» ${existing ? 'сохранено' : 'создано'}. Срабатывания — во вкладке «Автоматизация» и в журнале операций.`, 'ok');
      ctx.renderAll();
    },
  });
}

// ---------------------------------------------------------------- перемещение (сеть)
export function transfer() {
  const g = ctx.g;
  if (g.shops.length < 2) return message('🔀 Перемещение', '<p>Перемещения доступны, когда у вас больше одного магазина.</p>');
  const other = g.shops.find(s => s.id !== ctx.shopId).id;
  open({
    title: '🔀 Перемещение между магазинами',
    body: `<fieldset class="choices two"><legend>Что перемещаем</legend>
        <label class="choice"><input type="radio" name="kind" value="goods" checked><span class="choice-box"><span class="choice-ico">📦</span><b>Товар</b><small>по себестоимости, без денег</small></span></label>
        <label class="choice"><input type="radio" name="kind" value="cash"><span class="choice-box"><span class="choice-ico">💸</span><b>Деньги</b><small>из кассы в кассу</small></span></label></fieldset>
      <div class="form-grid"><label class="field">Откуда <select name="from">${shopOptions(ctx.shopId)}</select></label><label class="field">Куда <select name="to">${shopOptions(other)}</select></label></div>
      <label class="field" data-k="goods">Товар <select name="product">${productOptions()}</select></label>
      <label class="field">Количество / сумма <input type="number" name="amount" min="1" step="1" value="10" inputmode="numeric"></label>
      <div class="price-info" id="trInfo" aria-live="polite"></div>`,
    foot: '<button type="button" class="btn btn-ghost" data-close>Отмена</button><button class="btn btn-hot" value="ok">Переместить</button>',
    onInput: root => {
      const f = Object.fromEntries(new FormData(form));
      root.querySelector('[data-k=goods]').hidden = f.kind !== 'goods';
      const a = E.getShop(g, f.from), b = E.getShop(g, f.to);
      $('#trInfo', root).innerHTML = f.kind === 'goods'
        ? `<div><span>${esc(a.name)}</span><b>${a.stock[f.product] || 0} шт</b></div><div><span>${esc(b.name)}</span><b>${b.stock[f.product] || 0} шт</b></div>`
        : `<div><span>Доступно в «${esc(a.name)}»</span><b>${rub(E.available(a))}</b></div><div><span>Касса «${esc(b.name)}»</span><b>${rub(b.cash)}</b></div>`;
    },
    submit: f => {
      const r = ctx.act(() => f.kind === 'goods' ? E.transferGoods(g, f.from, f.to, f.product, f.amount) : E.transferCash(g, f.from, f.to, f.amount));
      if (!r) return false;
      ctx.toast(`🔀 Готово: две связанные операции №${r[0].id} и №${r[1].id}`, 'ok');
    },
  });
}

// ---------------------------------------------------------------- симуляция
export function simulate() {
  const g = ctx.g;
  const perDay = Math.max(80, Math.round((g.ops.length - 1) / Math.max(1, g.daysClosed + (E.minuteOfDay(g.t) - E.OPEN) / 840))) || 100;
  const noRules = !g.rules.some(r => r.enabled);
  open({
    title: '⚡ Создать большой поток операций',
    body: `<p>Игра прокрутит время вперёд без анимации: покупатели, продажи, упущенные продажи, поставки, аренда и зарплата, срабатывания правил — всё попадёт в журнал так же, как при обычной игре.</p>
      ${noRules ? '<p class="warnbox">⚠️ Нет включённых правил автоматизации — товар быстро закончится, и почти все операции будут «упущенными продажами». Сначала создайте правило 🤖.</p>' : ''}
      <fieldset class="choices sim"><legend>Сколько прокрутить</legend>
        ${[[1, '1 день'], [3, '3 дня'], [7, '7 дней'], [30, '30 дней']].map(([d, l], i) => `<label class="choice"><input type="radio" name="sim" value="d${d}" ${i === 2 ? 'checked' : ''}><span class="choice-box"><b>${l}</b><small>≈ ${num(perDay * d)} операций</small></span></label>`).join('')}
        <label class="choice"><input type="radio" name="sim" value="ops50000"><span class="choice-box"><b>+50 000 операций</b><small>стресс-тест: ≈ ${num(Math.ceil(50000 / perDay))} ${plural(Math.ceil(50000 / perDay), 'день', 'дня', 'дней')}</small></span></label>
      </fieldset>
      <p class="hint">Сейчас ≈ ${num(perDay)} операций за игровой день. Чем больше магазинов и товаров, тем плотнее поток. После симуляции будет автоматическая сверка итогов.</p>`,
    foot: '<button type="button" class="btn btn-ghost" data-close>Отмена</button><button class="btn btn-hot" value="ok">⚡ Запустить</button>',
    submit: f => {
      const v = f.sim || 'd7';
      setTimeout(() => ctx.simulate(v.startsWith('d') ? { days: +v.slice(1) } : { untilOps: +v.slice(3) }));
    },
  });
}

export function simSummary({ ops, total, days, genMs, rep, rc, autoFired, cancelled }) {
  open({
    title: cancelled ? '⏹ Симуляция остановлена' : '⚡ Симуляция завершена', wide: true,
    body: `<p>Прокручено <b>${dec(days)} ${plural(Math.round(days), 'день', 'дня', 'дней')}</b>, создано <b>${num(ops)} ${plural(ops, 'операция', 'операции', 'операций')}</b> за ${dec(genMs / 1000, 2)} с. Всего в журнале — ${num(total)}.</p>
      <div class="stat-grid">
        <div><span>Выручка</span><b>${rub(rep.revenue)}</b></div>
        <div><span>Продано</span><b>${num(rep.units)} шт</b></div>
        <div><span>Упущено</span><b>${num(rep.lostQty)} шт</b></div>
        <div><span>Прибыль (опер.)</span><b class="${rep.net < 0 ? 'neg' : 'pos'}">${rub(rep.net)}</b></div>
        <div><span>Срабатываний правил</span><b>🤖 ${num(autoFired)}</b></div>
        <div><span>Отказов в заказе</span><b>${num(rep.rejected)}</b></div>
      </div>
      <p class="recon-line ${rc.ok ? 'ok' : 'bad'}">${rc.ok ? '✔ Сверка: все итоги сходятся с журналом' : '✖ Сверка нашла расхождения'} (${rc.checks.filter(c => c.ok).length} из ${rc.checks.length} проверок)</p>`,
    foot: '<button type="button" class="btn" data-gotab="ops">📒 К операциям</button><button type="button" class="btn" data-gotab="recon">✅ К сверке</button><button type="button" class="btn btn-hot" data-close>Продолжить</button>',
  });
}

// ---------------------------------------------------------------- новая игра
export function newGame() {
  open({
    title: '↺ Новая игра',
    body: `<p>Текущий прогресс (${num(ctx.g.ops.length)} операций, кошелёк ${rub(ctx.g.wallet)}) будет <b>удалён без возможности восстановления</b>.</p>
      <fieldset class="choices two"><legend>Режим</legend>
        <label class="choice"><input type="radio" name="cash" value="5000" checked><span class="choice-box"><b>Обычный</b><small>5 000 ₽ на старте</small></span></label>
        <label class="choice"><input type="radio" name="cash" value="50000"><span class="choice-box"><b>Быстрая проверка</b><small>50 000 ₽ — проще дойти до магазина и сети</small></span></label></fieldset>`,
    foot: '<button type="button" class="btn btn-ghost" data-close>Отмена</button><button class="btn btn-danger" value="ok">Начать заново</button>',
    submit: f => { setTimeout(() => ctx.newGame({ startCash: +f.cash || 5000 })); },
  });
}

// ---------------------------------------------------------------- развитие
export function upgrade() {
  const g = ctx.g;
  const info = E.stageInfo(g);
  const n = info.next;
  open({
    title: '🏗️ Перестроить ларёк в магазин',
    body: `<p>Стоимость: <b>${rub(n.cost)}</b> из кассы ларька (это вложение в развитие — в отчёте отдельно от операционных расходов).</p>
      <ul class="unlock-list">${n.unlocks.map(u => `<li>✅ ${esc(u)}</li>`).join('')}</ul>
      <p class="hint">Расходы вырастут: аренда и зарплата будут списываться каждый вечер, даже если денег не хватает (тогда магазин уйдёт в минус).</p>`,
    foot: '<button type="button" class="btn btn-ghost" data-close>Отмена</button><button class="btn btn-hot" value="ok">🏗️ Строим!</button>',
    submit: () => { const r = ctx.act(() => E.upgradeToStore(g)); if (!r) return false; },
  });
}

export function openShop() {
  const g = ctx.g;
  const free = E.DISTRICTS.filter(d => !g.shops.some(s => s.district === d.id));
  if (!free.length) return message('🏙️ Сеть', '<p>Все районы уже заняты вашими магазинами.</p>');
  const richest = g.shops.reduce((a, b) => (E.available(a) >= E.available(b) ? a : b));
  open({
    title: g.stage < 2 ? '🎉 Открыть второй магазин — стать сетью' : '🎉 Открыть новый магазин', wide: true,
    body: `<fieldset class="choices"><legend>Район</legend>${free.map((d, i) => `<label class="choice"><input type="radio" name="district" value="${d.id}" ${i === 0 ? 'checked' : ''}>
        <span class="choice-box"><span class="choice-ico">📍</span><b>${esc(d.name)} — ${rub(d.openCost)}</b><small>поток ×${dec(d.traffic, 2)} · аренда ${rub(Math.round(1200 * d.rentMul))}/день · ${esc(d.about)}</small></span></label>`).join('')}</fieldset>
      <div class="form-grid"><label class="field">Платит магазин <select name="from">${shopOptions(richest.id)}</select></label>
      <label class="field">Стартовый капитал новому магазину, ₽ <input type="number" name="capital" min="0" step="1000" value="10000"></label></div>
      <div class="price-info" id="osInfo" aria-live="polite"></div>
      <p class="hint">Новый магазин начинает с пустыми полками и своей кассой. Капитал переводится из кассы выбранного магазина двумя связанными операциями. Закажите товар или переместите его из другого магазина.</p>`,
    foot: '<button type="button" class="btn btn-ghost" data-close>Отмена</button><button class="btn btn-hot" value="ok">🎉 Открыть</button>',
    onInput: root => {
      const f = Object.fromEntries(new FormData(form));
      const d = E.DISTRICT[f.district], from = E.getShop(g, f.from);
      const need = d.openCost + (+f.capital || 0);
      $('#osInfo', root).innerHTML = `<div><span>Нужно</span><b>${rub(need)}</b></div><div><span>Доступно в «${esc(from.name)}»</span><b class="${need > E.available(from) ? 'neg' : ''}">${rub(E.available(from))}</b></div>`;
    },
    submit: f => {
      const r = ctx.act(() => E.openShop(g, { districtId: f.district, fromShopId: f.from, capital: +f.capital || 0 }));
      if (!r) return false;
      ctx.selectShop(r.shop.id);
      setTimeout(() => ctx.toast(`🏬 ${esc(r.shop.name)} открыт! Полки пустые — закажите товар.`, 'ok', 6000), 300);
    },
  });
}
