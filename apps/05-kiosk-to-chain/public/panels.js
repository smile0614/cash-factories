// Вкладки учёта: товары, операции, автоматизация, отчёт, сверка, адаптация, сеть.
import * as E from './engine.js';
import { ctx } from './ctx.js';
import * as D from './dialogs.js';
import { createVTable } from './vtable.js';
import { rub, num, esc, pct, dec, signedRub, signed, plural, dayTime, itemsShort, opIcon, opLabel, debounce, setHtml, $, $$ } from './format.js';

const root = id => document.getElementById('panel-' + id);
const today = () => E.dayOf(ctx.g.t);
const shopName = id => E.getShop(ctx.g, id)?.name || '—';
const shopSelect = (key, val, withAll = true) => `<select data-k="${key}">${withAll ? `<option value="">Все магазины</option>` : ''}${ctx.g.shops.map(s => `<option value="${s.id}" ${s.id === val ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`;
function bindState(el, st, after) {
  const onChange = e => {
    const k = e.target.dataset.k;
    if (!k) return;
    st[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    after();
  };
  el.addEventListener('input', debounce(onChange, 180));
  el.addEventListener('change', onChange);
}

// ================================================================= ТОВАРЫ
const products = {
  st: { q: '', filter: 'all', sort: 'default' }, mounted: false,
  mount() {
    const el = root('products');
    el.innerHTML = `<div class="toolbar">
        <label class="search"><span class="sr">Поиск товара</span><input type="search" data-k="q" placeholder="🔍 Поиск товара"></label>
        <label>Показать <select data-k="filter"><option value="all">Все открытые</option><option value="low">Мало на полке (&lt;25%)</option><option value="out">Нет в наличии</option><option value="lost">Был дефицит сегодня</option><option value="locked">🔒 Закрытые (следующие этапы)</option></select></label>
        <label>Сортировка <select data-k="sort"><option value="default">По каталогу</option><option value="stock">Остаток ↑</option><option value="sold">Продано сегодня ↓</option><option value="margin">Наценка ↓</option><option value="forecast">Прогноз ↓</option><option value="name">По названию</option></select></label>
        <span class="muted toolbar-note" data-note></span></div>
      <div class="table-scroll"><table class="tbl products cards-sm"><caption class="sr">Товары магазина: цены, остатки, продажи, прогноз</caption>
        <thead><tr><th scope="col">Товар</th><th scope="col" class="num">Цена продажи</th><th scope="col" class="num">Закупка</th><th scope="col" class="num">Наценка</th><th scope="col">На полке</th><th scope="col" class="num">В пути</th><th scope="col" class="num">Продано сегодня</th><th scope="col" class="num">Упущено</th><th scope="col" class="num" title="Прогноз спроса в день: база × коэффициент адаптации">Прогноз/день 🧠</th><th scope="col" class="num">Популярность</th><th scope="col" class="num">Хватит на</th><th scope="col"><span class="sr">Действия</span></th></tr></thead>
        <tbody></tbody><tfoot></tfoot></table></div>
      <p class="hint">Цена — нажмите на неё, чтобы изменить (изменение записывается в журнал). «Закупка» — цена у «Эконом-склада», в скобках — у «Быстрого опта». Наценка считается к эконом-цене. Прогноз и популярность меняются адаптацией по итогам каждого дня.</p>`;
    bindState(el, this.st, () => this.render());
    el.addEventListener('click', e => { const b = e.target.closest('[data-price]'); if (b) D.price(b.dataset.price); });
    this.mounted = true;
  },
  render() {
    if (!this.mounted) this.mount();
    const g = ctx.g, shop = ctx.shop(), st = this.st;
    const el = root('products');
    const cap = E.shopParams(g, shop).capacity;
    const ds = g.dayStats[today()]?.[shop.id]?.p || {};
    $('[data-note]', el).textContent = g.shops.length > 1 ? `Магазин: ${shop.name} (переключается вверху)` : '';
    let list = E.PRODUCTS.map(p => {
      const locked = p.stage > g.stage;
      const have = shop.stock[p.id] || 0;
      const f = E.forecast(g, shop, p.id);
      const eco = E.unitCost('eco', p.id);
      return { p, locked, have, transit: E.inTransit(g, shop.id, p.id), sold: ds[p.id]?.sold || 0, lost: ds[p.id]?.lost || 0,
        f, pop: E.popularity(g, shop.id, p.id), price: shop.prices[p.id], eco, fast: E.unitCost('fast', p.id), margin: (shop.prices[p.id] - eco) / eco,
        cover: f.value > 0 ? have / f.value : Infinity };
    });
    const q = st.q.trim().toLowerCase();
    list = list.filter(r => {
      if (q && !r.p.name.toLowerCase().includes(q) && !r.p.emoji.includes(q)) return false;
      if (st.filter === 'locked') return r.locked;
      if (r.locked) return st.filter === 'all';
      if (st.filter === 'low') return r.have / cap < 0.25;
      if (st.filter === 'out') return r.have === 0;
      if (st.filter === 'lost') return r.lost > 0;
      return true;
    });
    const sorters = { stock: (a, b) => a.have - b.have, sold: (a, b) => b.sold - a.sold, margin: (a, b) => b.margin - a.margin, forecast: (a, b) => b.f.value - a.f.value, name: (a, b) => a.p.name.localeCompare(b.p.name, 'ru') };
    if (sorters[st.sort]) list.sort(sorters[st.sort]);
    const tb = $('tbody', el);
    if (!list.length) {
      setHtml(tb, `<tr><td colspan="12" class="empty-state">${st.filter === 'locked' ? 'Все товары уже открыты 🎉' : 'Нет товаров под такой фильтр. Сбросьте поиск или выберите «Все открытые».'}</td></tr>`);
    } else {
      setHtml(tb, list.map(r => {
        const fill = Math.min(1, r.have / cap);
        if (r.locked) return `<tr class="locked"><th scope="row"><span class="pe" aria-hidden="true">${r.p.emoji}</span> ${esc(r.p.name)}</th><td colspan="11" class="muted">🔒 откроется на этапе «${E.STAGES[r.p.stage].name}» · обычная цена ${rub(r.p.ref)}, закупка от ${rub(r.eco)}</td></tr>`;
        const popCls = r.pop > 1.02 ? 'pos' : r.pop < 0.98 ? 'neg' : '';
        return `<tr class="${r.have === 0 ? 'out' : fill < 0.25 ? 'low' : ''}">
          <th scope="row"><span class="pe" aria-hidden="true">${r.p.emoji}</span> ${esc(r.p.name)}</th>
          <td data-label="Цена" class="num"><button type="button" class="link price-btn" data-price="${r.p.id}" title="Изменить цену">${rub(r.price)} ✎</button></td>
          <td data-label="Закупка" class="num">${rub(r.eco)} <small class="muted">(${rub(r.fast)})</small></td>
          <td data-label="Наценка" class="num ${r.margin < 0 ? 'neg' : ''}">${pct(r.margin)}</td>
          <td data-label="На полке"><div class="stockcell"><span class="progress sm ${r.have === 0 ? 'bad' : fill < 0.25 ? 'warn' : ''}" role="progressbar" aria-valuemin="0" aria-valuemax="${cap}" aria-valuenow="${r.have}" aria-label="Заполненность полки"><span style="width:${fill * 100}%"></span></span><b>${r.have}</b><small class="muted">/${cap}</small></div></td>
          <td data-label="В пути" class="num">${r.transit || '—'}</td>
          <td data-label="Продано сегодня" class="num">${r.sold}</td>
          <td data-label="Упущено" class="num ${r.lost ? 'neg' : ''}">${r.lost || '—'}</td>
          <td data-label="Прогноз/день" class="num" title="База ${dec(r.f.def)} × k ${dec(r.f.k, 2)} (дней данных: ${r.f.n})">${dec(r.f.value)} ${Math.abs(r.f.k - 1) > 0.05 ? `<small class="${r.f.k > 1 ? 'pos' : 'neg'}">${r.f.k > 1 ? '▲' : '▼'}</small>` : ''}</td>
          <td data-label="Популярность" class="num ${popCls}">×${dec(r.pop, 2)}</td>
          <td data-label="Хватит на" class="num ${r.cover < 0.5 ? 'neg' : ''}">${r.cover === Infinity ? '∞' : dec(r.cover) + ' дн.'}</td>
          <td><button type="button" class="btn sm" data-action="order" data-product="${r.p.id}" data-shop-id="${shop.id}">📦 Заказать</button></td></tr>`;
      }).join(''));
    }
    const open = list.filter(r => !r.locked);
    const inv = Object.values(shop.inv).reduce((a, b) => a + b, 0);
    $('tfoot', el).innerHTML = open.length ? `<tr><th scope="row">Итого (${open.length})</th><td></td><td></td><td></td>
      <td data-label="На полке"><b>${num(open.reduce((a, r) => a + r.have, 0))} шт</b> <small class="muted">себест. ${rub(inv)}</small></td>
      <td data-label="В пути" class="num">${num(open.reduce((a, r) => a + r.transit, 0))}</td><td data-label="Продано" class="num">${num(open.reduce((a, r) => a + r.sold, 0))}</td>
      <td data-label="Упущено" class="num">${num(open.reduce((a, r) => a + r.lost, 0))}</td><td data-label="Прогноз" class="num">${dec(open.reduce((a, r) => a + r.f.value, 0))}</td><td></td><td></td><td></td></tr>` : '';
  },
  live() { this.render(); },
};

// ================================================================= ОПЕРАЦИИ
const opSt = { q: '', type: '', shopId: '', productId: '', source: '', dFrom: '', dTo: '', sort: 'new' };
const ops = {
  st: opSt, mounted: false, vt: null, filtered: [], seen: -1,
  mount() {
    const el = root('ops');
    const typeOpts = Object.entries(E.OP_TYPES).map(([k, v]) => `<option value="${k}">${v.icon} ${v.label}</option>`).join('');
    el.innerHTML = `<div class="toolbar wrap">
        <label class="search"><span class="sr">Поиск по операциям</span><input type="search" data-k="q" placeholder="🔍 №, товар, примечание…"></label>
        <details class="filters" ${matchMedia('(max-width: 720px)').matches ? '' : 'open'}><summary>Фильтры</summary><div class="filters-in">
        <label>Тип <select data-k="type"><option value="">Все типы</option><option value="@money">💰 Только с движением денег</option>${typeOpts}</select></label>
        <label data-shopfilter>Магазин <span data-shopsel></span></label>
        <label>Товар <select data-k="productId"><option value="">Все товары</option>${E.PRODUCTS.map(p => `<option value="${p.id}">${p.emoji} ${esc(p.name)}</option>`).join('')}</select></label>
        <label>Источник <select data-k="source"><option value="">Все</option>${Object.entries(E.SOURCES).map(([k, v]) => `<option value="${k}">${k === 'auto' ? '🤖 ' : ''}${v}</option>`).join('')}</select></label>
        <label class="days">Дни с <input type="number" min="1" data-k="dFrom" class="w-xs" inputmode="numeric"> по <input type="number" min="1" data-k="dTo" class="w-xs" inputmode="numeric"></label>
        <label>Сортировка <select data-k="sort"><option value="new">Сначала новые</option><option value="old">Сначала старые</option><option value="cashDesc">Сумма ↓</option><option value="cashAsc">Сумма ↑</option><option value="qty">Количество ↓</option></select></label>
        <button type="button" class="btn sm btn-ghost" data-reset>Сбросить</button>
        <button type="button" class="btn sm" data-csv title="Скачать найденные операции в CSV">⬇ CSV</button>
      </div></details></div>
      <div class="ops-sum" data-sum aria-live="polite"></div>
      <div class="ops-table" data-vt></div>
      <p class="hint">Нажмите на строку (или стрелки + Enter), чтобы увидеть, как операция изменила остатки и деньги. 🤖 — действие автоматизации. Таблица виртуальная: в DOM только видимые строки, поэтому десятки тысяч записей листаются плавно.</p>`;
    this.vt = createVTable($('[data-vt]', el), {
      head: '<span role="columnheader">№</span><span role="columnheader">Время</span><span role="columnheader">Тип</span><span role="columnheader">Магазин</span><span role="columnheader">Товары</span><span role="columnheader" class="num">Кол-во</span><span role="columnheader" class="num">Сумма</span><span role="columnheader" class="num">Касса после</span><span role="columnheader">Источник</span>',
      rowHeight: () => (matchMedia('(max-width: 720px)').matches ? 66 : 38),
      row: o => {
        const qty = o.items.reduce((a, i) => a + i.qty, 0);
        const amt = o.cash || o.reserved || o.wallet;
        const cls = o.cash > 0 ? 'pos' : o.cash < 0 ? 'neg' : 'muted';
        return `<span role="cell" class="c-id">${o.id}</span><span role="cell" class="c-t">${dayTime(o.t)}</span>
          <span role="cell" class="c-type t-${o.type}">${opIcon(o.type)} ${opLabel(o.type)}</span><span role="cell" class="c-shop">${esc(shopName(o.shopId))}</span>
          <span role="cell" class="c-items">${o.items.length ? itemsShort(o.items) : '—'}</span><span role="cell" class="num c-q">${qty || '—'}</span>
          <span role="cell" class="num c-amt ${cls}">${o.cash ? signedRub(o.cash) : amt && o.reserved ? `<small>резерв ${signedRub(o.reserved)}</small>` : '—'}</span>
          <span role="cell" class="num c-after">${o.shopId ? rub(o.cashAfter) : '—'}</span><span role="cell" class="c-src">${o.source === 'auto' ? '🤖 авто' : E.SOURCES[o.source]}</span>`;
      },
      onOpen: o => D.opDetail(o.id),
      empty: 'Операций под такой фильтр нет. Измените условия или нажмите «Сбросить».',
    });
    bindState(el, this.st, () => this.render({ keepScroll: false }));
    el.addEventListener('click', e => {
      if (e.target.closest('[data-reset]')) {
        Object.assign(this.st, { q: '', type: '', shopId: '', productId: '', source: '', dFrom: '', dTo: '', sort: 'new' });
        for (const i of $$('[data-k]', el)) i.value = this.st[i.dataset.k] ?? '';
        this.render({ keepScroll: false });
      }
      if (e.target.closest('[data-csv]')) this.csv();
    });
    this.mounted = true;
  },
  filter() {
    const g = ctx.g, st = this.st;
    const q = st.q.trim().toLowerCase();
    const qNum = /^№?\s*\d+$/.test(q) ? +q.replace(/\D/g, '') : null;
    const qProducts = q ? E.PRODUCTS.filter(p => p.name.toLowerCase().includes(q)).map(p => p.id) : [];
    const from = st.dFrom === '' ? -Infinity : +st.dFrom - 1, to = st.dTo === '' ? Infinity : +st.dTo - 1;
    const out = [];
    for (const o of g.ops) {
      if (st.type === '@money') { if (!o.cash && !o.wallet) continue; } else if (st.type && o.type !== st.type) continue;
      if (st.shopId && o.shopId !== st.shopId) continue;
      if (st.productId && !o.items.some(i => i.productId === st.productId)) continue;
      if (st.source && o.source !== st.source) continue;
      if (o.day < from || o.day > to) continue;
      if (q) {
        if (qNum !== null) { if (o.id !== qNum && o.orderId !== qNum) continue; }
        else if (!(o.items.some(i => qProducts.includes(i.productId)) || o.note.toLowerCase().includes(q) || opLabel(o.type).toLowerCase().includes(q))) continue;
      }
      out.push(o);
    }
    const s = st.sort;
    if (s === 'new') out.reverse();
    else if (s === 'cashDesc') out.sort((a, b) => b.cash - a.cash || b.id - a.id);
    else if (s === 'cashAsc') out.sort((a, b) => a.cash - b.cash || b.id - a.id);
    else if (s === 'qty') out.sort((a, b) => b.items.reduce((x, i) => x + i.qty, 0) - a.items.reduce((x, i) => x + i.qty, 0) || b.id - a.id);
    return out;
  },
  render({ keepScroll = true } = {}) {
    if (!this.mounted) this.mount();
    const g = ctx.g, el = root('ops');
    const ss = $('[data-shopsel]', el);
    if (ss.dataset.n !== String(g.shops.length)) { ss.innerHTML = shopSelect('shopId', this.st.shopId); ss.dataset.n = g.shops.length; }
    const t0 = performance.now();
    this.filtered = this.filter();
    const ms = performance.now() - t0;
    this.seen = g.ops.length;
    this.vt.setData(this.filtered, { keepScroll });
    // итоги по фильтру
    let inc = 0, out = 0, sold = 0, lost = 0, wal = 0;
    for (const o of this.filtered) {
      if (o.cash > 0) inc += o.cash; else out += o.cash;
      if (o.type === 'sale') sold += o.items[0].qty;
      if (o.type === 'lost') lost += o.items[0].qty;
      wal += o.wallet;
    }
    const st = this.st;
    const onlyShop = !st.q && !st.type && !st.productId && !st.source && st.dFrom === '' && st.dTo === '';
    let check = '';
    if (onlyShop) {
      const target = st.shopId ? E.getShop(g, st.shopId).cash : g.shops.reduce((a, s) => a + s.cash, 0);
      const ok = inc + out === target;
      check = `<span class="recon-chip ${ok ? 'ok' : 'bad'}" title="Сумма всех операций по фильтру должна равняться текущим деньгам">${ok ? '✔' : '✖'} Σ операций ${rub(inc + out)} ${ok ? '=' : '≠'} ${st.shopId ? 'касса' : 'кассы всех магазинов'} ${rub(target)}</span>`;
    }
    $('[data-sum]', el).innerHTML = `<span><b>${num(this.filtered.length)}</b> ${plural(this.filtered.length, 'операция', 'операции', 'операций')} из ${num(g.ops.length)} <small class="muted">(${dec(ms, 1)} мс)</small></span>
      <span>Поступило <b class="pos">${signedRub(inc)}</b></span><span>Списано <b class="neg">${signedRub(out)}</b></span><span>Итого <b>${signedRub(inc + out)}</b></span>
      <span>Продано <b>${num(sold)} шт</b></span><span>Упущено <b>${num(lost)} шт</b></span>${wal ? `<span>Кошелёк <b>${signedRub(wal)}</b></span>` : ''}${check}`;
  },
  live() { if (ctx.g.ops.length !== this.seen) this.render(); },
  csv() {
    const rows = [['№', 'День', 'Время', 'Тип', 'Магазин', 'Источник', 'Правило', 'Товары', 'Кол-во', 'Сумма', 'Касса до', 'Касса после', 'Резерв', 'Кошелёк', 'Примечание']];
    for (const o of this.filtered) rows.push([o.id, o.day + 1, E.clock(o.t), opLabel(o.type), shopName(o.shopId), E.SOURCES[o.source], o.ruleId ?? '',
      o.items.map(i => `${E.PRODUCT[i.productId].name}×${i.qty}`).join(', '), o.items.reduce((a, i) => a + i.qty, 0), o.cash, o.cashBefore, o.cashAfter, o.reserved, o.wallet, o.note]);
    const csv = '﻿' + rows.map(r => r.map(v => { const s = String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(';')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `operacii-${this.filtered.length}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  },
};

// ================================================================= АВТОМАТИЗАЦИЯ
function ruleSentence(r) {
  const g = ctx.g;
  const p = r.productId === 'all' ? 'любого товара' : `${E.PRODUCT[r.productId].emoji} ${E.PRODUCT[r.productId].name}`;
  const s = r.shopId === 'all' ? 'в любом магазине' : `в «${shopName(r.shopId)}»`;
  const cond = r.trigger.kind === 'units' ? `${dec(r.trigger.value)} шт` : `${dec(r.trigger.value)} дн. продаж по прогнозу 🧠`;
  const act = r.mode === 'fixed' ? `${r.qty} шт` : r.mode === 'upto' ? `до ${r.upto} шт` : `на ${dec(r.days)} дн. по прогнозу 🧠`;
  const sup = E.SUPPLIER[r.supplierId];
  return `Если запас ${esc(p)} ${esc(s)} меньше <b>${cond}</b> → заказать <b>${act}</b> у ${sup.emoji} ${esc(sup.name)}${r.maxSpend ? `, не дороже ${rub(r.maxSpend)} за заказ` : ''}. Без денег: ${r.partial ? 'на сколько хватает' : 'отказ'}.`;
}
const RESULT = { ordered: ['ok', 'заказано'], partial: ['warn', 'частично'], rejected: ['bad', 'отказ: нет денег'], skipped: ['muted', 'пропуск'] };
const rules = {
  mounted: false,
  mount() {
    const el = root('rules');
    el.addEventListener('change', e => {
      const t = e.target.closest('[data-toggle]');
      if (!t) return;
      const r = ctx.g.rules.find(x => x.id === +t.dataset.toggle);
      r.enabled = t.checked;
      ctx.dirty();
      ctx.toast(`🤖 Правило «${esc(r.name)}» ${r.enabled ? 'включено' : 'выключено'}`, 'info', 2000);
      this.render();
    });
    el.addEventListener('click', e => {
      const ed = e.target.closest('[data-edit]');
      if (ed) D.rule(+ed.dataset.edit);
      if (e.target.closest('[data-quick]')) {
        const r = ctx.act(() => E.saveRule(ctx.g, { name: 'Автозаказ всех товаров', shopId: ctx.shop().id, productId: 'all', trigger: { kind: 'units', value: Math.round(E.shopParams(ctx.g, ctx.shop()).capacity * 0.3) }, mode: 'upto', upto: E.shopParams(ctx.g, ctx.shop()).capacity, supplierId: 'fast', partial: true }));
        if (r) { ctx.dirty(); ctx.toast('🤖 Правило создано: при запасе ниже 30% полки — дозаказ до полной полки у «Быстрого опта»', 'ok'); ctx.renderAll(); }
      }
    });
    this.mounted = true;
  },
  render() {
    if (!this.mounted) this.mount();
    const g = ctx.g, el = root('rules');
    const max = E.STAGES[g.stage].maxRules;
    const cards = g.rules.length ? g.rules.map(r => `<article class="rule-card ${r.enabled ? '' : 'off'}">
        <header><h4>🤖 ${esc(r.name)}</h4><label class="switch"><input type="checkbox" data-toggle="${r.id}" ${r.enabled ? 'checked' : ''}><span class="sr">Включено</span><span class="sw" aria-hidden="true"></span></label></header>
        <p>${ruleSentence(r)}</p>
        <div class="rule-stats"><span>Сработало <b>${num(r.stats.fired)}</b></span><span>Заказано <b>${num(r.stats.units)} шт</b></span><span>Потрачено <b>${rub(r.stats.spent)}</b></span><span>Частично <b>${num(r.stats.partial)}</b></span><span class="${r.stats.rejected ? 'neg' : ''}">Отказов <b>${num(r.stats.rejected)}</b></span></div>
        <button type="button" class="btn sm" data-edit="${r.id}">✎ Изменить</button></article>`).join('')
      : `<div class="empty-state big"><p>Правил пока нет. Без них товар заканчивается, и покупатели уходят ни с чем.</p>
          <button type="button" class="btn btn-hot" data-quick>⚡ Создать рекомендованное правило</button> <button type="button" class="btn" data-action="rule">Настроить своё</button></div>`;
    const log = g.ruleLog.slice(-120).reverse();
    const logHtml = log.length ? log.map(l => {
      const r = g.rules.find(x => x.id === l.ruleId);
      const [cls, label] = RESULT[l.result];
      return `<li class="log-item"><div class="log-top"><span class="badge ${cls}">${label}</span><b>${esc(r?.name || 'правило №' + l.ruleId)}</b><span class="muted">${dayTime(l.t)}${g.shops.length > 1 ? ' · ' + esc(shopName(l.shopId)) : ''}</span></div>
        <div class="log-why">${l.why.map(w => `${E.PRODUCT[w.productId].emoji} запас ${w.pos} &lt; ${dec(w.threshold)}${w.forecast ? ` <small class="muted">(прогноз ${dec(w.forecast)}/дн.)</small>` : ''}`).join(' · ')}</div>
        <div class="log-res">${l.opId ? `<button type="button" class="link" data-op="${l.opId}">→ ${l.result === 'rejected' ? `отказ, операция №${l.opId}` : `заказ ${itemsShort(l.items)} · резерв ${rub(l.total)} · операция №${l.opId}`}</button>` : esc(l.note)}</div></li>`;
    }).join('') : '<li class="empty-state">Срабатываний ещё не было. Правило проверяется каждые 10 игровых минут — запустите время.</li>';
    setHtml(el, `<div class="rules-layout">
      <section><div class="panel-head"><h3>Правила <span class="muted">${g.rules.length} из ${max}</span></h3><button type="button" class="btn btn-hot sm" data-action="rule" ${g.rules.length >= max ? 'aria-disabled="true" title="Лимит правил на этом этапе"' : ''}>+ Новое правило</button></div>
        <div class="rule-list">${cards}</div>
        <p class="hint">На этапе «Ларёк» — 1 правило, в «Магазине» — 8, в «Сети» — 20 и правила «для всех магазинов». Режимы с 🧠 используют прогноз спроса, который учится на ваших продажах (вкладка «Адаптация»).</p></section>
      <section><div class="panel-head"><h3>Журнал срабатываний</h3><span class="muted">последние ${log.length}</span></div><ol class="rule-log">${logHtml}</ol></section></div>`);
  },
  live() { if (this.lastLog !== ctx.g.ruleLog.length + ':' + ctx.g.rules.length) { this.lastLog = ctx.g.ruleLog.length + ':' + ctx.g.rules.length; this.render(); } },
};

// ================================================================= ОТЧЁТ
const report = {
  st: { period: 'today', from: '', to: '', shopId: '' }, mounted: false,
  mount() {
    const el = root('report');
    el.innerHTML = `<div class="toolbar wrap"><div class="seg" role="group" aria-label="Период">${[['today', 'Сегодня'], ['yesterday', 'Вчера'], ['7', '7 дней'], ['30', '30 дней'], ['all', 'Всё время'], ['custom', 'Свой период']].map(([v, l]) => `<button type="button" data-period="${v}" aria-pressed="false">${l}</button>`).join('')}</div>
      <label class="days" data-custom>Дни с <input type="number" min="1" data-k="from" class="w-xs" inputmode="numeric"> по <input type="number" min="1" data-k="to" class="w-xs" inputmode="numeric"></label>
      <label data-shopfilter>Магазин <span data-shopsel></span></label></div><div data-body></div>`;
    el.addEventListener('click', e => { const b = e.target.closest('[data-period]'); if (b) { this.st.period = b.dataset.period; this.render(); } });
    bindState(el, this.st, () => { if (this.st.from || this.st.to) this.st.period = 'custom'; this.render(); });
    this.mounted = true;
  },
  range() {
    const d = today(), p = this.st.period;
    if (p === 'today') return [d, d];
    if (p === 'yesterday') return [d - 1, d - 1];
    if (p === '7') return [Math.max(0, d - 6), d];
    if (p === '30') return [Math.max(0, d - 29), d];
    if (p === 'custom') return [Math.max(0, (+this.st.from || 1) - 1), Math.min(d, (+this.st.to || d + 1) - 1)];
    return [0, d];
  },
  render() {
    if (!this.mounted) this.mount();
    const g = ctx.g, el = root('report');
    for (const b of $$('[data-period]', el)) b.setAttribute('aria-pressed', String(b.dataset.period === this.st.period));
    $('[data-custom]', el).classList.toggle('dim', this.st.period !== 'custom');
    const ss = $('[data-shopsel]', el);
    if (ss.dataset.n !== String(g.shops.length)) { ss.innerHTML = shopSelect('shopId', this.st.shopId); ss.dataset.n = g.shops.length; }
    const [from, to] = this.range();
    if (from > to || from < 0) { $('[data-body]', el).innerHTML = '<p class="empty-state">За этот период данных нет — выберите другой.</p>'; return; }
    const r = E.report(g, { fromDay: from, toDay: to, shopId: this.st.shopId || 'all' });
    const line = (label, v, cls = '', hint = '') => `<li class="${cls}"><span>${label}${hint ? ` <small class="muted">${hint}</small>` : ''}</span><b>${v}</b></li>`;
    const days = Object.keys(r.byDay).map(Number).sort((a, b) => a - b).slice(-30);
    const chart = days.length ? this.chart(days.map(d => ({ d, rev: r.byDay[d].revenue, net: r.byDay[d].revenue - r.byDay[d].cogs - r.byDay[d].opex }))) : '';
    const prows = Object.entries(r.byProduct).sort((a, b) => b[1].revenue - a[1].revenue).map(([pid, v]) => {
      const p = E.PRODUCT[pid];
      return `<tr><th scope="row">${p.emoji} ${esc(p.name)}</th><td class="num" data-label="Продано">${num(v.units)}</td><td class="num" data-label="Выручка">${rub(v.revenue)}</td><td class="num" data-label="Себестоимость">${rub(v.cogs)}</td><td class="num" data-label="Валовая прибыль">${rub(v.revenue - v.cogs)}</td><td class="num" data-label="Маржа">${v.revenue ? pct((v.revenue - v.cogs) / v.revenue) : '—'}</td><td class="num ${v.lost ? 'neg' : ''}" data-label="Упущено">${num(v.lost)}</td></tr>`;
    }).join('');
    $('[data-body]', el).innerHTML = `
      <p class="period-line">Период: <b>${from === to ? `день ${from + 1}` : `дни ${from + 1}–${to + 1}`}</b>${this.st.shopId ? ` · ${esc(shopName(this.st.shopId))}` : g.shops.length > 1 ? ' · вся сеть' : ''}${to === today() ? ' <span class="muted">(текущий день ещё идёт; аренда и зарплата списываются в 22:00)</span>' : ''}</p>
      <div class="report-grid">
        <section class="pl card-in"><h3>Результат за период</h3><ul class="waterfall">
          ${line('Выручка (продажи)', rub(r.revenue), 'pos', `${num(r.units)} шт`)}
          ${line('− Себестоимость проданного', rub(-r.cogs), 'neg', 'по средней цене закупки')}
          ${line('= Валовая прибыль', rub(r.gross), 'sub')}
          ${line('− Аренда', rub(-r.rent), 'neg')}
          ${line('− Зарплата', rub(-r.salary), 'neg')}
          ${line('− Доставка поставщиков', rub(-r.fees), 'neg')}
          ${line('= Прибыль за период', rub(r.net), 'total ' + (r.net < 0 ? 'neg' : 'pos'))}</ul>
          <p class="hint">Формула: <b>Прибыль = Выручка − Себестоимость проданного − (Аренда + Зарплата + Доставка)</b>. Закупка товара — не расход: деньги превращаются в запас и становятся расходом, когда товар продан.</p></section>
        <section class="cf card-in"><h3>Движение денег в кассе</h3><ul class="waterfall">
          ${line('Деньги на начало периода', rub(r.opening), 'sub')}
          ${r.capital ? line('+ Стартовый капитал', signedRub(r.capital), 'pos') : ''}
          ${line('+ Выручка', signedRub(r.revenue), 'pos')}
          ${line('− Оплата поставок (товар)', signedRub(-r.purchases), 'neg', 'идёт в запас')}
          ${line('− Доставка', signedRub(-r.fees), 'neg')}
          ${line('− Аренда и зарплата', signedRub(-(r.rent + r.salary)), 'neg')}
          ${line('− Развитие (стройка, открытие)', signedRub(-r.capex), 'neg', 'вложения, не расход')}
          ${line('− Выведено владельцу', signedRub(-r.withdraw), 'wallet', 'в личный кошелёк')}
          ${line('+ Вложено владельцем', signedRub(r.invest), 'wallet')}
          ${r.transfersIn || r.transfersOut ? line('± Переводы между магазинами', signedRub(r.transfersIn - r.transfersOut), '') : ''}
          ${line('= Деньги на конец периода', rub(r.closing), 'total')}</ul>
          <p class="recon-line ${r.cashOk ? 'ok' : 'bad'}">${r.cashOk ? '✔' : '✖'} Расчёт по статьям (${rub(r.cashCheck)}) ${r.cashOk ? 'совпадает' : 'не совпадает'} с суммой операций (${rub(r.closing)})</p></section>
        <section class="owner card-in"><h3>👛 Владелец (отдельно от магазина)</h3>
          <div class="stat-grid"><div><span>Забрано за период</span><b>${rub(r.withdraw)}</b></div><div><span>Вложено за период</span><b>${rub(r.invest)}</b></div><div><span>В кошельке сейчас</span><b>${rub(g.wallet)}</b></div></div>
          <p class="hint">Выводы владельца не уменьшают прибыль магазина — это распределение заработанного. Но они уменьшают деньги в кассе, поэтому показаны в движении денег.</p>
          <h3>Прочее</h3><div class="stat-grid"><div><span>Упущенная выручка</span><b class="neg">${rub(r.lostRevenue)}</b><small>${num(r.lostQty)} шт не было на полке</small></div><div><span>Автозаказов</span><b>🤖 ${num(r.autoOrders)}</b></div><div><span>Отказов в заказе</span><b>${num(r.rejected)}</b></div><div><span>Закуплено товара</span><b>${rub(r.purchases)}</b></div></div></section>
      </div>
      ${chart ? `<section class="card-in"><h3>По дням: выручка и прибыль</h3>${chart}</section>` : ''}
      <section class="card-in"><h3>По товарам</h3>${prows ? `<div class="table-scroll"><table class="tbl compact cards-sm"><thead><tr><th>Товар</th><th class="num">Продано, шт</th><th class="num">Выручка</th><th class="num">Себестоимость</th><th class="num">Валовая прибыль</th><th class="num">Маржа</th><th class="num">Упущено, шт</th></tr></thead><tbody>${prows}</tbody></table></div>` : '<p class="empty-state">Продаж за период не было.</p>'}</section>`;
  },
  chart(rows) {
    const max = Math.max(1, ...rows.map(r => Math.max(r.rev, Math.abs(r.net))));
    const minNet = Math.min(0, ...rows.map(r => r.net));
    const H = 150, bw = 26, gap = 10, W = Math.max(520, rows.length * (bw + gap) + 40);
    const scale = (H - 20) / (max + Math.abs(minNet));
    const zero = 10 + max * scale;
    const bars = rows.map((r, i) => {
      const x = 36 + i * (bw + gap);
      const hRev = r.rev * scale, hNet = Math.abs(r.net) * scale;
      return `<g><title>День ${r.d + 1}: выручка ${rub(r.rev)}, прибыль ${rub(r.net)}</title>
        <rect x="${x}" y="${zero - hRev}" width="${bw * 0.55}" height="${hRev}" rx="2" class="bar-rev"/>
        <rect x="${x + bw * 0.45}" y="${r.net >= 0 ? zero - hNet : zero}" width="${bw * 0.55}" height="${Math.max(1, hNet)}" rx="2" class="${r.net >= 0 ? 'bar-net' : 'bar-loss'}"/>
        <text x="${x + bw / 2}" y="${H + 14}" text-anchor="middle" class="ax">${r.d + 1}</text></g>`;
    }).join('');
    return `<div class="chart-wrap"><svg viewBox="0 0 ${W} ${H + 20}" class="chart" role="img" aria-label="Выручка и прибыль по дням">
      <line x1="30" x2="${W}" y1="${zero}" y2="${zero}" class="zero"/><text x="2" y="14" class="ax">${num(max)}</text><text x="2" y="${zero + 4}" class="ax">0</text>${bars}</svg></div>
      <p class="legend"><span class="lg rev"></span> выручка <span class="lg net"></span> прибыль <span class="lg loss"></span> убыток <span class="muted">· подпись — номер дня</span></p>`;
  },
  live() { if (this.st.period === 'today' || this.st.period === 'all') { const k = ctx.g.ops.length; if (k !== this.seen) { this.seen = k; this.render(); } } },
};

// ================================================================= СВЕРКА
const recon = {
  render() {
    const g = ctx.g, el = root('recon');
    const t0 = performance.now();
    const rc = E.reconcile(g);
    const ms = performance.now() - t0;
    if (rc.ok) ctx.flag('reconciled');
    const groups = [...new Set(rc.checks.map(c => c.group))];
    const fmt = (c, v) => /шт|ошибок/.test(c.label) ? num(v) : rub(v);
    el.innerHTML = `<div class="recon-head ${rc.ok ? 'ok' : 'bad'}"><span class="recon-big" aria-hidden="true">${rc.ok ? '✔' : '✖'}</span>
        <div><h3>${rc.ok ? 'Все итоги сходятся с журналом операций' : 'Найдены расхождения'}</h3><p>${rc.checks.filter(c => c.ok).length} из ${rc.checks.length} проверок · ${num(rc.opsCount)} ${plural(rc.opsCount, 'операция проверена', 'операции проверены', 'операций проверено')} за ${dec(ms, 1)} мс · ${dayTime(g.t)}</p></div>
        <div class="recon-btns"><button type="button" class="btn" data-run>🔄 Провести сверку</button><button type="button" class="btn btn-ghost" data-fake title="Подделать сумму одной продажи в копии журнала и показать, что сверка это поймает">🧪 Тест: испорченная запись</button></div></div>
      <div data-fakeres></div>
      <div class="table-scroll"><table class="tbl compact recon-tbl"><thead><tr><th>Где</th><th>Проверка</th><th class="num">По журналу</th><th class="num">В состоянии игры</th><th>Итог</th></tr></thead><tbody>
        ${groups.map(gr => rc.checks.filter(c => c.group === gr).map((c, i) => `<tr class="${c.ok ? '' : 'bad'}">${i === 0 ? `<th scope="rowgroup" rowspan="${rc.checks.filter(x => x.group === gr).length}">${esc(gr)}</th>` : ''}<td>${esc(c.label)}</td><td class="num">${fmt(c, c.ledger)}</td><td class="num">${fmt(c, c.state)}</td><td>${c.ok ? '<span class="badge ok">✔ сходится</span>' : '<span class="badge bad">✖ расхождение</span>'}</td></tr>`).join('')).join('')}
      </tbody></table></div>
      ${rc.badOps.length ? `<p class="warnbox">Проблемные операции: ${rc.badOps.map(id => `<button type="button" class="link" data-op="${id}">№${id}</button>`).join(', ')}</p>` : ''}
      <h3>Остатки по товарам: поставлено + принято − продано − отправлено = на полке</h3>
      ${g.shops.map(s => {
        const rows = E.stockFlow(g, s.id);
        return `<details ${g.shops.length === 1 || s.id === ctx.shopId ? 'open' : ''} class="flow"><summary>${esc(s.name)} — ${rows.every(r => r.ok) ? '✔ все товары сходятся' : '✖ есть расхождения'}</summary>
          ${rows.length ? `<div class="table-scroll"><table class="tbl compact cards-sm"><thead><tr><th>Товар</th><th class="num">Поставлено</th><th class="num">Принято</th><th class="num">Продано</th><th class="num">Отправлено</th><th class="num">= По журналу</th><th class="num">На полке</th><th></th></tr></thead><tbody>
          ${rows.map(r => `<tr><th scope="row">${E.PRODUCT[r.productId].emoji} ${esc(E.PRODUCT[r.productId].name)}</th><td class="num" data-label="Поставлено">${num(r.delivered)}</td><td class="num" data-label="Принято">${num(r.transferIn)}</td><td class="num" data-label="Продано">${r.sold ? "−" + num(r.sold) : "0"}</td><td class="num" data-label="Отправлено">${r.transferOut ? "−" + num(r.transferOut) : "0"}</td><td class="num" data-label="По журналу"><b>${num(r.expected)}</b></td><td class="num" data-label="На полке"><b>${num(r.actual)}</b></td><td>${r.ok ? '✔' : '✖'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty-state">Товар ещё не поступал.</p>'}</details>`;
      }).join('')}
      <details class="explain"><summary>Что именно сверяется</summary><ul>
        <li><b>Деньги:</b> сумма изменений кассы во всех операциях магазина (начиная со стартового капитала) должна равняться деньгам на кассе сейчас.</li>
        <li><b>Цепочка «было → стало»:</b> у каждой операции «касса до» равна «кассе после» предыдущей, а остатки до/после совпадают с накопленными — без разрывов.</li>
        <li><b>Резерв:</b> равен сумме заказов в пути. <b>Себестоимость запасов</b> — сумме поступлений минус списаний.</li>
        <li><b>Продажи:</b> ни одна продажа не больше остатка на момент продажи, остатки нигде не отрицательные. Упущенные продажи не меняют ни деньги, ни остатки.</li>
        <li><b>Кошелёк владельца</b> считается отдельно: Σ выводов − Σ вложений.</li></ul></details>`;
    el.onclick = e => {
      if (e.target.closest('[data-run]')) { this.render(); ctx.toast(rc.ok ? '✔ Сверка пройдена' : '✖ Есть расхождения', rc.ok ? 'ok' : 'bad', 2000); }
      if (e.target.closest('[data-fake]')) {
        const idx = g.ops.findIndex(o => o.type === 'sale');
        if (idx < 0) { $('[data-fakeres]', el).innerHTML = '<p class="warnbox">Нужна хотя бы одна продажа для теста.</p>'; return; }
        const copy = g.ops.slice();
        copy[idx] = { ...copy[idx], cash: copy[idx].cash + 10 };
        const bad = E.reconcile({ ...g, ops: copy });
        $('[data-fakeres]', el).innerHTML = `<p class="warnbox">🧪 В <b>копии</b> журнала к продаже №${copy[idx].id} приписали +10 ₽. Результат сверки: ${bad.ok ? '✔ (не поймано!)' : `✖ поймано — не сошлось ${bad.checks.filter(c => !c.ok).length} проверки: ${bad.checks.filter(c => !c.ok).map(c => esc(c.group + ': ' + c.label)).join('; ')}. Проблемная операция: №${bad.badOps[0]}`}. Настоящие данные не изменены.</p>`;
      }
    };
  },
};

// ================================================================= АДАПТАЦИЯ
const adapt = {
  st: { shopId: '' },
  render() {
    const g = ctx.g, el = root('adapt'), A = g.adaptation;
    const shop = E.getShop(g, this.st.shopId) || ctx.shop();
    const prods = E.availableProducts(g);
    const rows = prods.map(p => {
      const f = E.forecast(g, shop, p.id);
      const pop = E.popularity(g, shop.id, p.id);
      const last = A.k[shop.id]?.[p.id]?.last;
      const pos = (shop.stock[p.id] || 0) + E.inTransit(g, shop.id, p.id);
      const cap = E.shopParams(g, shop).capacity;
      const qDef = Math.max(0, Math.min(Math.ceil(f.def * 1.5) - pos, cap - pos));
      const qNow = Math.max(0, Math.min(Math.ceil(f.value * 1.5) - pos, cap - pos));
      const changed = Math.abs(f.k - 1) > 0.1 || Math.abs(pop - 1) > 0.05;
      const kBar = Math.max(0, Math.min(100, f.k / 2 * 100));
      return `<tr class="${changed ? 'changed' : ''}"><th scope="row">${p.emoji} ${esc(p.name)}</th>
        <td class="num" data-label="База/день">${dec(f.def)}</td>
        <td class="num" data-label="Выучено/день"><b>${dec(f.value)}</b></td>
        <td data-label="k"><div class="kcell"><span class="kbar" aria-hidden="true"><span style="left:${Math.min(kBar, 50)}%;width:${Math.abs(kBar - 50)}%" class="${f.k >= 1 ? 'up' : 'down'}"></span><i></i></span><b>${dec(f.k, 2)}</b></div></td>
        <td class="num" data-label="Дней данных">${f.n}</td>
        <td class="num ${pop > 1.02 ? 'pos' : pop < 0.98 ? 'neg' : ''}" data-label="Популярность">1,00 → <b>${dec(pop, 2)}</b></td>
        <td class="num" data-label="Заказ на 1,5 дня">${qDef} → <b>${qNow}</b> шт</td>
        <td class="small" data-label="Последнее изменение">${last ? `д.${last.day + 1}: продано ${last.sold}, упущено ${last.lost} → прогноз ${dec(last.fBefore)}→${dec(last.fAfter)}${last.reason ? `; ${esc(last.reason)}` : ''}` : '<span class="muted">данных ещё нет</span>'}</td></tr>`;
    }).join('');
    const log = A.log.slice(-40).reverse();
    el.innerHTML = `<div class="adapt-intro">
        <p>Игра учится на накопленных данных и меняет <b>будущее</b> поведение (проведённые операции не меняются):</p>
        <ol><li><b>Прогноз спроса</b> по каждому товару в каждом магазине. Каждый вечер: <code>k ← α·(продано + упущено)/база + (1−α)·k</code>, прогноз = база × k. Упущенные продажи учитываются, чтобы дефицит не занижал прогноз. Прогноз используют правила с 🧠, кнопка «по прогнозу» в заказе и колонка «Хватит на».</li>
        <li><b>Популярность товара у покупателей</b> (вес при выборе товара). Дефицит отпугивает: <code>−0,2 × доля упущенного</code>; товар всегда в наличии: <code>+0,02</code>; цена выше обычной на 25%+: <code>−0,02</code>; ниже на 10%: <code>+0,01</code>. Пределы ${dec(E.POP_MIN, 1)}…${dec(E.POP_MAX, 1)}. Средняя популярность = <b>репутация магазина</b>: во столько раз больше (или меньше) покупателей приходит.</li></ol></div>
      <div class="adapt-top">
        <div class="stat-grid"><div><span>Репутация «${esc(shop.name)}»</span><b class="${E.reputation(g, shop) >= 1 ? 'pos' : 'neg'}">×${dec(E.reputation(g, shop), 2)}</b><small>поток покупателей (по умолчанию ×1,00)</small></div><div><span>Наблюдений (магазино-дней)</span><b>${num(A.signals.days)}</b></div><div><span>Продажи в обучении</span><b>${num(A.signals.sold)} шт</b></div><div><span>Упущенный спрос в обучении</span><b>${num(A.signals.lost)} шт</b></div><div><span>Отказы из-за цены</span><b>${num(A.signals.refused)} шт</b><small>не считаются спросом</small></div></div>
        <div class="params card-in"><h4>Параметры</h4>
          <label class="field">Скорость обучения α = <b data-av>${dec(A.alpha, 2)}</b> <small class="muted">(по умолчанию 0,30)</small><input type="range" min="0.05" max="0.9" step="0.05" value="${A.alpha}" data-alpha aria-label="Альфа"></label>
          <p class="small muted">Начальные значения: k = 1 (прогноз = база из справочника), популярность = 1,00, α = 0,30. Пределы: k от 0,05 до 5. ${A.resetAt !== null ? `Последний сброс: ${dayTime(A.resetAt)}.` : ''}</p>
          <button type="button" class="btn btn-danger sm" data-reset>↺ Сбросить адаптацию</button></div></div>
      ${g.shops.length > 1 ? `<label class="field inline">Магазин <select data-shop>${g.shops.map(s => `<option value="${s.id}" ${s.id === shop.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>` : ''}
      <div class="table-scroll"><table class="tbl compact cards-sm adapt-tbl"><caption class="sr">Выученные параметры по товарам</caption><thead><tr><th>Товар</th><th class="num">База/день</th><th class="num">Выучено/день</th><th>k (1 = как база)</th><th class="num">Дней</th><th class="num">Популярность</th><th class="num" title="Что заказало бы правило «по прогнозу на 1,5 дня» прямо сейчас: без адаптации → с адаптацией">Автозаказ на 1,5 дня</th><th>Какие данные изменили</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="hint">Подсвечены товары, где поведение заметно изменилось. «База» — оценка из справочника (поток покупателей этапа × доля товара); она не знает особенностей района, цен и дефицита — это и выучивает адаптация.</p>
      <h3>Журнал изменений</h3>
      ${log.length ? `<ol class="adapt-log">${log.map(l => `<li><span class="muted">день ${l.day + 1}${g.shops.length > 1 ? ' · ' + esc(shopName(l.shopId)) : ''}</span> ${E.PRODUCT[l.productId].emoji} продано <b>${l.sold}</b>, упущено <b>${l.lost}</b>${l.refused ? `, ушли из-за цены ${l.refused}` : ''} → прогноз ${dec(l.fBefore)} → <b>${dec(l.fAfter)}</b>/день, популярность ${dec(l.popBefore, 2)} → <b>${dec(l.popAfter, 2)}</b>${l.reason ? ` <span class="muted">(${esc(l.reason)})</span>` : ''}</li>`).join('')}</ol>`
        : '<p class="empty-state">Изменений ещё нет: адаптация срабатывает в 22:00 каждого игрового дня. Запустите время или симулируйте пару дней.</p>'}`;
    el.oninput = e => { if (e.target.matches('[data-alpha]')) $('[data-av]', el).textContent = dec(+e.target.value, 2); };
    el.onchange = e => {
      if (e.target.matches('[data-alpha]')) { ctx.act(() => E.setAlpha(g, +e.target.value)); ctx.dirty(); ctx.toast(`🧠 α = ${dec(g.adaptation.alpha, 2)}: применится в следующем закрытии дня`, 'info'); }
      if (e.target.matches('[data-shop]')) { this.st.shopId = e.target.value; this.render(); }
    };
    el.onclick = e => {
      if (!e.target.closest('[data-reset]')) return;
      D.confirmDialog('↺ Сбросить адаптацию?', '<p>Выученные прогнозы и популярность товаров вернутся к значениям по умолчанию (k = 1, популярность = 1,00, α = 0,30). <b>Журнал операций не изменится</b> — адаптация влияет только на будущие решения.</p>', 'Сбросить', () => {
        E.resetAdaptation(g);
        ctx.dirty();
        ctx.toast('🧠 Адаптация сброшена: прогнозы = база, популярность = 1,00. Проведённые операции не изменились.', 'ok');
        this.render();
      });
    };
  },
};

// ================================================================= СЕТЬ
const chain = {
  render() {
    const g = ctx.g, el = root('chain');
    const d = today();
    const map = `<svg viewBox="0 0 100 100" class="city-map" role="img" aria-label="Карта города с вашими магазинами">
      <rect width="100" height="100" fill="#f3e9d2"/>
      <path d="M-5 62 C 20 55, 35 72, 55 60 S 85 45, 105 52" stroke="#8fd3ff" stroke-width="7" fill="none"/>
      <path d="M0 40H100M30 0V100M62 0V100M0 85H100" stroke="#fff" stroke-width="2.4"/>
      <circle cx="12" cy="80" r="8" fill="#bfe3b5"/><circle cx="88" cy="14" r="7" fill="#bfe3b5"/>
      ${E.DISTRICTS.map(dd => {
        const s = g.shops.find(x => x.district === dd.id);
        return `<g class="pin ${s ? 'own' : 'free'}" transform="translate(${dd.x},${dd.y})">
          <circle r="11" class="zone"/>
          <text y="3.5" text-anchor="middle" font-size="9">${s ? (s.format === 'kiosk' ? '🏪' : '🏬') : '📍'}</text>
          <text y="17" text-anchor="middle" class="pin-l">${esc(dd.name)}</text>
          ${s ? `<text y="-13" text-anchor="middle" class="pin-c ${s.cash < 0 ? 'neg' : ''}">${esc(rub(s.cash))}</text>` : `<text y="-13" text-anchor="middle" class="pin-c">${esc(rub(dd.openCost))}</text>`}</g>`;
      }).join('')}</svg>`;
    if (g.stage < 2) {
      const info = E.stageInfo(g);
      const up = E.UPGRADES[1];
      el.innerHTML = `<div class="chain-layout locked"><div class="map-box">${map}<div class="lock-overlay"><span aria-hidden="true">🔒</span><b>Сеть откроется после этапа «Магазин»</b></div></div>
        <div><h3>Как стать сетью</h3>
        ${g.stage === 0 ? '<p>Сначала перестройте ларёк в магазин (блок «Развитие» справа). Затем выполните условия:</p>' : '<p>Условия открытия второго магазина:</p>'}
        <ul class="req-list">${Object.entries(up.req).map(([k, v]) => `<li>${{ cash: `💰 доступно на кассе ≥ ${rub(v)}`, units: `🛍️ продано всего ≥ ${num(v)} шт`, days: `📅 отработано ≥ ${v} дней`, profit3: '📈 прибыль за 3 последних дня > 0' }[k]}${g.stage === 1 ? ` — ${info.next.reqs.find(q => q.key === k)?.ok ? '✅' : '⬜'}` : ''}</li>`).join('')}</ul>
        <h3>Что даст сеть</h3><ul class="unlock-list">${up.unlocks.map(u => `<li>✨ ${esc(u)}</li>`).join('')}</ul>
        <h3>Районы города</h3><ul class="district-list">${E.DISTRICTS.map(dd => `<li><b>📍 ${esc(dd.name)}</b> — ${dd.openCost ? `открытие ${rub(dd.openCost)}, ` : 'ваш первый магазин, '}поток ×${dec(dd.traffic, 2)}, ${esc(dd.about)}</li>`).join('')}</ul></div></div>`;
      return;
    }
    let tot = { cash: 0, reserved: 0, inv: 0, rev: 0, net: 0, lost: 0, units: 0 };
    const rows = g.shops.map(s => {
      const r = E.report(g, { fromDay: Math.max(0, d - 6), toDay: d, shopId: s.id });
      const inv = Object.values(s.inv).reduce((a, b) => a + b, 0);
      tot.cash += s.cash; tot.reserved += s.reserved; tot.inv += inv; tot.rev += r.revenue; tot.net += r.net; tot.lost += r.lostQty; tot.units += r.units;
      const lostPct = r.units + r.lostQty ? r.lostQty / (r.units + r.lostQty) : 0;
      return `<tr class="${s.id === ctx.shopId ? 'current' : ''}"><th scope="row">${s.format === 'kiosk' ? '🏪' : '🏬'} ${esc(s.name)}</th><td data-label="Район">${esc(E.DISTRICT[s.district].name)}</td>
        <td class="num ${s.cash < 0 ? 'neg' : ''}" data-label="Касса"><b>${rub(s.cash)}</b></td><td class="num" data-label="Резерв">${rub(s.reserved)}</td><td class="num" data-label="Запас (себест.)">${rub(inv)}</td>
        <td class="num" data-label="Выручка 7 дн.">${rub(r.revenue)}</td><td class="num ${r.net < 0 ? 'neg' : 'pos'}" data-label="Прибыль 7 дн.">${rub(r.net)}</td><td class="num ${lostPct > 0.1 ? 'neg' : ''}" data-label="Упущено">${pct(lostPct)}</td>
        <td><button type="button" class="btn sm" data-pick="${s.id}">${s.id === ctx.shopId ? '👁 Текущий' : 'Перейти'}</button></td></tr>`;
    }).join('');
    const info = E.stageInfo(g);
    el.innerHTML = `<div class="chain-layout"><div class="map-box">${map}</div>
      <div><div class="panel-head"><h3>Сводка по сети <span class="muted">${g.shops.length} из ${E.MAX_SHOPS}</span></h3>
        <div class="row-btns"><button type="button" class="btn sm" data-action="transfer">🔀 Переместить</button>${info.expansion.free.length ? '<button type="button" class="btn btn-hot sm" data-action="openshop">🎉 Открыть магазин</button>' : ''}</div></div>
      <div class="table-scroll"><table class="tbl compact cards-sm"><thead><tr><th>Магазин</th><th>Район</th><th class="num">Касса</th><th class="num">Резерв</th><th class="num">Запас</th><th class="num">Выручка 7 дн.</th><th class="num">Прибыль 7 дн.</th><th class="num">Упущено</th><th></th></tr></thead>
      <tbody>${rows}</tbody><tfoot><tr><th scope="row">Вся сеть</th><td></td><td class="num" data-label="Касса"><b>${rub(tot.cash)}</b></td><td class="num" data-label="Резерв">${rub(tot.reserved)}</td><td class="num" data-label="Запас">${rub(tot.inv)}</td><td class="num" data-label="Выручка">${rub(tot.rev)}</td><td class="num" data-label="Прибыль">${rub(tot.net)}</td><td class="num" data-label="Упущено">${pct(tot.units + tot.lost ? tot.lost / (tot.units + tot.lost) : 0)}</td><td></td></tr></tfoot></table></div>
      <p class="hint">У каждого магазина своя касса, свои остатки, цены и журнал. Товар между магазинами перемещается по себестоимости (без прибыли), деньги — переводом; обе стороны записываются связанными операциями. Кошелёк владельца один: ${rub(g.wallet)}.</p></div></div>`;
    el.onclick = e => { const b = e.target.closest('[data-pick]'); if (b) ctx.selectShop(b.dataset.pick); };
  },
};

export const panels = { products, ops, rules, report, recon, adapt, chain };
export function resetPanels() {
  Object.assign(ops.st, { q: '', type: '', shopId: '', productId: '', source: '', dFrom: '', dTo: '', sort: 'new' });
  Object.assign(report.st, { period: 'today', from: '', to: '', shopId: '' });
  adapt.st.shopId = '';
  for (const [name, p] of [['ops', ops], ['report', report]]) {
    if (!p.mounted) continue;
    for (const i of $$('[data-k]', root(name))) i.value = p.st[i.dataset.k] ?? '';
    const ss = $('[data-shopsel]', root(name));
    if (ss) ss.dataset.n = '';
  }
}
