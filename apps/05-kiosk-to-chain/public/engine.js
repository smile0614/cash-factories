// Игровой движок «От ларька до торговой сети».
// Чистый и детерминированный: без DOM, без Date.now() внутри, случайность — только из сидированного ГПСЧ,
// состояние которого хранится в самой игре. Один и тот же модуль используется браузером и тестами node.
//
// Деньги — целые рубли. Время — целые игровые минуты от начала игры (день 0, 00:00).
// Все изменения денег, остатков, резерва и кошелька владельца проходят через одну функцию apply(),
// которая пишет операцию с состоянием «до/после». Поэтому итоги всегда сходятся с журналом (см. reconcile()).

export const SCHEMA = 1;
export const DAY = 1440;
export const OPEN = 8 * 60;
export const CLOSE = 22 * 60;
const AUTO_EVERY = 10;          // правила автоматизации проверяются каждые 10 игровых минут
const REJECT_COOLDOWN = 60;     // после отказа правило ждёт час, чтобы не спамить отказами
const LOG_LIMIT = 400;

export class GameError extends Error {}

// ---------------------------------------------------------------- справочники
export const PRODUCTS = [
  { id: 'water',    name: 'Вода 0,5 л',       emoji: '💧', cost: 18,  ref: 40,  demand: 1.25, elasticity: 1.9, stage: 0 },
  { id: 'choco',    name: 'Шоколадка',        emoji: '🍫', cost: 36,  ref: 75,  demand: 1.0,  elasticity: 1.5, stage: 0 },
  { id: 'soda',     name: 'Газировка 1 л',    emoji: '🥤', cost: 42,  ref: 89,  demand: 0.85, elasticity: 1.7, stage: 0 },
  { id: 'cookie',   name: 'Печенье',          emoji: '🍪', cost: 30,  ref: 65,  demand: 0.8,  elasticity: 1.6, stage: 0 },
  { id: 'milk',     name: 'Молоко 1 л',       emoji: '🥛', cost: 58,  ref: 95,  demand: 1.1,  elasticity: 2.2, stage: 1 },
  { id: 'bread',    name: 'Хлеб',             emoji: '🍞', cost: 26,  ref: 52,  demand: 1.2,  elasticity: 2.0, stage: 1 },
  { id: 'banana',   name: 'Бананы 1 кг',      emoji: '🍌', cost: 72,  ref: 139, demand: 0.8,  elasticity: 1.6, stage: 1 },
  { id: 'juice',    name: 'Сок 1 л',          emoji: '🧃', cost: 64,  ref: 129, demand: 0.7,  elasticity: 1.5, stage: 1 },
  { id: 'cheese',   name: 'Сыр 200 г',        emoji: '🧀', cost: 160, ref: 289, demand: 0.55, elasticity: 1.4, stage: 2 },
  { id: 'coffee',   name: 'Кофе молотый',     emoji: '☕', cost: 240, ref: 449, demand: 0.45, elasticity: 1.3, stage: 2 },
  { id: 'icecream', name: 'Мороженое',        emoji: '🍦', cost: 44,  ref: 95,  demand: 0.8,  elasticity: 1.6, stage: 2 },
  { id: 'paper',    name: 'Бумажные полотенца', emoji: '🧻', cost: 85, ref: 159, demand: 0.5,  elasticity: 1.5, stage: 2 },
];
export const PRODUCT = Object.fromEntries(PRODUCTS.map(p => [p.id, p]));

export const SUPPLIERS = [
  { id: 'fast', name: 'Быстрый опт',  emoji: '🚐', lead: 60,      priceMul: 1.12, fee: 120, stage: 0, minUnits: 0,   color: '#e8553d', hint: 'привезёт через 1 час, но на 12% дороже' },
  { id: 'eco',  name: 'Эконом-склад', emoji: '🚚', lead: 12 * 60, priceMul: 1.0,  fee: 250, stage: 0, minUnits: 0,   color: '#2f9e7f', hint: 'базовая цена, везёт 12 часов' },
  { id: 'dist', name: 'Федеральный дистрибьютор', emoji: '🚛', lead: 24 * 60, priceMul: 0.88, fee: 600, stage: 2, minUnits: 100, color: '#5b5bd6', hint: '−12% к цене, сутки в пути, от 100 шт' },
];
export const SUPPLIER = Object.fromEntries(SUPPLIERS.map(s => [s.id, s]));

export const STAGES = [
  { id: 0, key: 'kiosk', name: 'Ларёк',          emoji: '🏪', capacity: 40,  traffic: 7,  rent: 400,  salary: 0,    maxRules: 1 },
  { id: 1, key: 'store', name: 'Магазин',        emoji: '🏬', capacity: 150, traffic: 20, rent: 1200, salary: 2500, maxRules: 8 },
  { id: 2, key: 'chain', name: 'Торговая сеть',  emoji: '🏙️', capacity: 150, traffic: 20, rent: 1200, salary: 2500, maxRules: 20 },
];

export const DISTRICTS = [
  { id: 'metro',  name: 'У метро',         traffic: 1.0,  rentMul: 1.0, openCost: 0,     x: 42, y: 62, prefs: { water: 1.2, soda: 1.1 }, about: 'поток пассажиров, любят воду и газировку' },
  { id: 'center', name: 'Центр',           traffic: 1.25, rentMul: 1.6, openCost: 40000, x: 74, y: 28, prefs: { coffee: 1.5, choco: 1.2, cheese: 1.2 }, about: 'много людей и дорогая аренда; спрос на кофе' },
  { id: 'sleep',  name: 'Спальный район',  traffic: 0.95, rentMul: 0.8, openCost: 30000, x: 22, y: 24, prefs: { milk: 1.5, bread: 1.5, paper: 1.4 }, about: 'дешёвая аренда; молоко, хлеб, хозтовары' },
  { id: 'campus', name: 'Студгородок',     traffic: 1.1,  rentMul: 0.9, openCost: 35000, x: 76, y: 76, prefs: { soda: 1.4, cookie: 1.4, icecream: 1.5 }, about: 'студенты: газировка, печенье, мороженое' },
];
export const DISTRICT = Object.fromEntries(DISTRICTS.map(d => [d.id, d]));
export const MAX_SHOPS = DISTRICTS.length;

// Условия перехода между этапами.
export const UPGRADES = [
  { to: 1, cost: 8000, title: 'Перестроить ларёк в магазин',
    req: { cash: 14000, units: 300, days: 3 },
    unlocks: ['+4 товара: молоко, хлеб, бананы, сок', 'Вместимость полки 40 → 150 шт', 'Поток покупателей ×3', 'До 8 правил автоматизации', 'Аренда 1 200 ₽ и зарплата продавцов 2 500 ₽ в день'] },
  { to: 2, cost: null, title: 'Открыть второй магазин — стать сетью',
    req: { cash: 45000, units: 1500, days: 6, profit3: 1 },
    unlocks: ['Второй, третий и четвёртый магазин в разных районах', 'Перемещение товара и денег между магазинами', 'Федеральный дистрибьютор: −12% к закупке', '+4 товара: сыр, кофе, мороженое, полотенца', 'Сводка по сети и карта города', 'До 20 правил, правила «для всех магазинов»'] },
];

// Профиль посещаемости по часам (8:00–21:59) и дни недели.
const HOUR_FACTOR = { 8: 0.7, 9: 0.9, 10: 0.9, 11: 1.0, 12: 1.4, 13: 1.3, 14: 0.9, 15: 0.8, 16: 0.9, 17: 1.3, 18: 1.5, 19: 1.3, 20: 0.9, 21: 0.7 };
const HOURS_SUM = Object.values(HOUR_FACTOR).reduce((a, b) => a + b, 0);
const WEEKDAY_AVG = (5 * 1 + 2 * 1.2) / 7;
const QTY_MEAN = 1 + 0.3 + 0.1;
export const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export const OP_TYPES = {
  capital:        { label: 'Стартовый капитал', icon: '🏦' },
  sale:           { label: 'Продажа', icon: '🛍️' },
  lost:           { label: 'Упущенная продажа', icon: '😞' },
  order:          { label: 'Заказ поставщику', icon: '📝' },
  order_rejected: { label: 'Отказ в заказе', icon: '⛔' },
  delivery:       { label: 'Поставка', icon: '📦' },
  rent:           { label: 'Аренда', icon: '🏠' },
  salary:         { label: 'Зарплата', icon: '👷' },
  withdraw:       { label: 'Вывод владельцу', icon: '👛' },
  invest:         { label: 'Вложение владельца', icon: '💼' },
  upgrade:        { label: 'Улучшение', icon: '🏗️' },
  open_shop:      { label: 'Открытие магазина', icon: '🎉' },
  transfer_out:   { label: 'Перемещение товара: отправка', icon: '📤' },
  transfer_in:    { label: 'Перемещение товара: приём', icon: '📥' },
  cash_out:       { label: 'Перевод денег: списание', icon: '➖' },
  cash_in:        { label: 'Перевод денег: зачисление', icon: '➕' },
  price:          { label: 'Изменение цены', icon: '🏷️' },
};
export const SOURCES = { player: 'Игрок', customer: 'Покупатель', auto: 'Автоматизация', system: 'Система' };

// ---------------------------------------------------------------- ГПСЧ
export function rnd(g) {
  let t = (g.rng = (g.rng + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function poisson(g, lambda) {
  const L = Math.exp(-lambda);
  let k = 0, p = 1;
  do { k++; p *= rnd(g); } while (p > L);
  return k - 1;
}

// ---------------------------------------------------------------- время
export const dayOf = t => Math.floor(t / DAY);
export const minuteOfDay = t => ((t % DAY) + DAY) % DAY;
export const isOpenAt = t => { const m = minuteOfDay(t); return m >= OPEN && m < CLOSE; };
export function clock(t) {
  const m = minuteOfDay(t);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
export const weekday = day => WEEKDAYS[((day % 7) + 7) % 7];
const weekdayFactor = day => (((day % 7) + 7) % 7 >= 5 ? 1.2 : 1);

// ---------------------------------------------------------------- создание игры
export function defaultAdaptation() {
  return { alpha: 0.3, k: {}, pop: {}, log: [], resetAt: null, signals: { days: 0, sold: 0, lost: 0, refused: 0 } };
}

export function createGame({ seed = 12345, startCash = 5000, shopName = 'Ларёк у метро' } = {}) {
  const g = {
    schema: SCHEMA, seed: seed | 0, rng: seed | 0, t: OPEN, stage: 0, wallet: 0,
    shops: [], orders: [], rules: [], ruleLog: [],
    nextOpId: 1, nextOrderId: 1, nextRuleId: 1,
    adaptation: defaultAdaptation(),
    dayStats: {}, daysClosed: 0, stageHistory: [{ stage: 0, t: OPEN }],
    totals: { units: 0, revenue: 0, sales: 0, lost: 0, customers: 0 },
    ops: [], fx: null,
  };
  const shop = makeShop(g, 'metro', shopName, 'kiosk');
  g.shops.push(shop);
  apply(g, shop, { type: 'capital', cash: startCash, note: `Стартовый капитал ${startCash} ₽ на кассе ларька` });
  return g;
}

function makeShop(g, districtId, name, format) {
  const prices = {};
  for (const p of PRODUCTS) prices[p.id] = p.ref;
  return {
    id: 's' + (g.shops.length + 1), name, district: districtId, format, openedT: g.t,
    cash: 0, reserved: 0, stock: {}, inv: {}, prices, cooldown: {},
    totals: { revenue: 0, units: 0, cogs: 0 },
  };
}

// ---------------------------------------------------------------- параметры
export function shopParams(g, shop) {
  const st = shop.format === 'kiosk' ? STAGES[0] : STAGES[Math.max(1, g.stage)];
  const d = DISTRICT[shop.district];
  return {
    capacity: st.capacity,
    traffic: st.traffic * d.traffic,
    rent: Math.round(st.rent * (shop.format === 'kiosk' ? 1 : d.rentMul)),
    salary: st.salary,
  };
}
export const availableProducts = g => PRODUCTS.filter(p => p.stage <= g.stage);
export const availableSuppliers = g => SUPPLIERS.filter(s => s.stage <= g.stage);
export const getShop = (g, id) => g.shops.find(s => s.id === id);
export const unitCost = (supplierId, productId) => Math.round(PRODUCT[productId].cost * SUPPLIER[supplierId].priceMul);
export const available = shop => shop.cash - shop.reserved;

export function buyProbability(product, price) {
  return Math.min(1, 0.92 * Math.pow(product.ref / Math.max(1, price), product.elasticity));
}
export function inTransit(g, shopId, productId) {
  let n = 0;
  for (const o of g.orders) if (o.shopId === shopId) for (const it of o.items) if (it.productId === productId) n += it.qty;
  return n;
}

// Прогноз спроса (шт/день) «по умолчанию»: только из справочника, без накопленных данных.
export function defaultForecast(g, shop, productId) {
  const prods = availableProducts(g);
  const st = shop.format === 'kiosk' ? STAGES[0] : STAGES[Math.max(1, g.stage)];
  const p = PRODUCT[productId];
  const share = p.demand / prods.reduce((a, x) => a + x.demand, 0);
  return st.traffic * HOURS_SUM * WEEKDAY_AVG * share * QTY_MEAN * buyProbability(p, p.ref);
}
export function adaptK(g, shopId, productId) {
  return g.adaptation.k[shopId]?.[productId]?.k ?? 1;
}
export function popularity(g, shopId, productId) {
  return g.adaptation.pop[shopId]?.[productId]?.v ?? 1;
}
export function forecast(g, shop, productId) {
  const def = defaultForecast(g, shop, productId);
  const k = adaptK(g, shop.id, productId);
  return { def, k, value: def * k, n: g.adaptation.k[shop.id]?.[productId]?.n ?? 0 };
}

// ---------------------------------------------------------------- статистика по дням
function blankStat() {
  return { revenue: 0, cogs: 0, units: 0, sales: 0, lostQty: 0, lostRevenue: 0, customers: 0, refusals: 0,
    rent: 0, salary: 0, fees: 0, purchases: 0, capex: 0, withdraw: 0, invest: 0, autoOrders: 0, rejected: 0, ops: 0, closingCash: null, p: {} };
}
export function dayStat(g, shopId, day = dayOf(g.t)) {
  const d = (g.dayStats[day] ||= {});
  return (d[shopId] ||= blankStat());
}
function prodStat(st, pid) { return (st.p[pid] ||= { sold: 0, lost: 0, refused: 0 }); }

function track(g, o) {
  if (!o.shopId) return;
  const st = dayStat(g, o.shopId, o.day);
  st.ops++;
  const shop = getShop(g, o.shopId);
  switch (o.type) {
    case 'sale': {
      const it = o.items[0];
      st.revenue += o.cash; st.cogs += it.cost; st.units += it.qty; st.sales++;
      prodStat(st, it.productId).sold += it.qty;
      shop.totals.revenue += o.cash; shop.totals.units += it.qty; shop.totals.cogs += it.cost;
      g.totals.units += it.qty; g.totals.revenue += o.cash; g.totals.sales++;
      break;
    }
    case 'lost': {
      const it = o.items[0];
      st.lostQty += it.qty; st.lostRevenue += it.qty * it.price; prodStat(st, it.productId).lost += it.qty; g.totals.lost++;
      break;
    }
    case 'delivery': st.fees += o.fee; st.purchases += -o.cash - o.fee; break;
    case 'rent': st.rent += -o.cash; break;
    case 'salary': st.salary += -o.cash; break;
    case 'upgrade': case 'open_shop': st.capex += -o.cash; break;
    case 'withdraw': st.withdraw += -o.cash; break;
    case 'invest': st.invest += o.cash; break;
    case 'order': if (o.source === 'auto') st.autoOrders++; break;
    case 'order_rejected': st.rejected++; break;
  }
}

// ---------------------------------------------------------------- проводка операции
// Единственная точка изменения денег/остатков. spec: { type, source, ruleId, items, cash, reserved, wallet,
// stock:{pid:delta}, inv:{pid:delta}, touch:[pid] (показать остаток без изменения), fee, orderId, ref, note }
function apply(g, shop, spec) {
  const stockBefore = {}, stockAfter = {};
  const deltas = spec.stock || {};
  if (shop) {
    for (const pid of new Set([...Object.keys(deltas), ...(spec.touch || [])])) {
      const b = shop.stock[pid] || 0, a = b + (deltas[pid] || 0);
      if (a < 0) throw new GameError(`Нельзя списать ${-(deltas[pid])} шт «${PRODUCT[pid].name}»: в наличии ${b}`);
      if (!Number.isInteger(a)) throw new GameError('Количество должно быть целым');
      stockBefore[pid] = b; stockAfter[pid] = a;
    }
  }
  const cash = spec.cash || 0, reserved = spec.reserved || 0, wallet = spec.wallet || 0;
  if (!Number.isInteger(cash) || !Number.isInteger(reserved) || !Number.isInteger(wallet)) throw new GameError('Суммы должны быть целыми');
  const o = {
    id: g.nextOpId++, t: g.t, day: dayOf(g.t), type: spec.type, shopId: shop ? shop.id : null,
    source: spec.source || 'system', ruleId: spec.ruleId ?? null,
    items: spec.items || [],
    cash, cashBefore: shop ? shop.cash : 0, cashAfter: shop ? shop.cash + cash : 0,
    reserved, reservedAfter: shop ? shop.reserved + reserved : 0,
    wallet, walletAfter: g.wallet + wallet,
    stockBefore, stockAfter, inv: spec.inv || null,
    fee: spec.fee || 0, orderId: spec.orderId ?? null, supplierId: spec.supplierId ?? null, ref: spec.ref ?? null, note: spec.note || '',
  };
  if (shop) {
    shop.cash = o.cashAfter;
    shop.reserved = o.reservedAfter;
    for (const pid in stockAfter) shop.stock[pid] = stockAfter[pid];
    if (spec.inv) for (const pid in spec.inv) shop.inv[pid] = (shop.inv[pid] || 0) + spec.inv[pid];
  }
  g.wallet = o.walletAfter;
  g.ops.push(o);
  track(g, o);
  return o;
}

// ---------------------------------------------------------------- продажи и покупатели
function sell(g, shop, p, qty, source, note) {
  const have = shop.stock[p.id] || 0;
  if (qty > have) throw new GameError(`Нельзя продать ${qty} шт «${p.name}»: в наличии ${have}`);
  const price = shop.prices[p.id];
  const cost = Math.round((shop.inv[p.id] || 0) * qty / have);
  return apply(g, shop, {
    type: 'sale', source, items: [{ productId: p.id, qty, price, cost }],
    cash: qty * price, stock: { [p.id]: -qty }, inv: { [p.id]: -cost }, note,
  });
}

function emit(g, e) { if (g.fx) g.fx.push(e); }

function pickProduct(g, shop) {
  const prods = availableProducts(g);
  const prefs = DISTRICT[shop.district].prefs;
  let sum = 0;
  const w = prods.map(p => { const x = p.demand * (prefs[p.id] || 1) * popularity(g, shop.id, p.id); sum += x; return x; });
  let r = rnd(g) * sum;
  for (let i = 0; i < prods.length; i++) { r -= w[i]; if (r <= 0) return prods[i]; }
  return prods[prods.length - 1];
}

// Один покупатель: выбирает товар, решает, устраивает ли цена, покупает — или уходит.
export function serveCustomer(g, shopId, { forced = false } = {}) {
  const shop = getShop(g, shopId);
  const st = dayStat(g, shop.id);
  st.customers++; g.totals.customers++;
  const p = pickProduct(g, shop);
  const r = rnd(g);
  const qty = 1 + (r < 0.3 ? 1 : 0) + (r < 0.1 ? 1 : 0);
  const price = shop.prices[p.id];
  if (rnd(g) > buyProbability(p, price)) {
    st.refusals++; prodStat(st, p.id).refused += qty;
    emit(g, { kind: 'refused', shopId: shop.id, productId: p.id, qty, forced });
    return { result: 'refused', productId: p.id, qty, ops: [] };
  }
  const have = shop.stock[p.id] || 0;
  const ops = [];
  if (have > 0) ops.push(sell(g, shop, p, Math.min(have, qty), 'customer', have < qty ? `Хотел ${qty} шт, было только ${have}` : ''));
  if (have < qty) {
    ops.push(apply(g, shop, {
      type: 'lost', source: 'customer', items: [{ productId: p.id, qty: qty - have, price }], touch: [p.id],
      note: have === 0 ? `Нет в наличии: покупатель ушёл без «${p.name}»` : `Не хватило ${qty - have} шт`,
    }));
  }
  return { result: have >= qty ? 'sold' : have > 0 ? 'partial' : 'lost', productId: p.id, qty, ops };
}

// Ручная продажа игроком. Нельзя продать то, чего нет: операция не создаётся, бросается GameError.
export function manualSale(g, shopId, productId, qty) {
  const shop = getShop(g, shopId);
  const p = PRODUCT[productId];
  qty = Number(qty);
  if (!shop || !p) throw new GameError('Нет такого магазина или товара');
  if (p.stage > g.stage) throw new GameError('Товар ещё не открыт на этом этапе');
  if (!Number.isInteger(qty) || qty <= 0) throw new GameError('Количество — целое число больше нуля');
  const st = dayStat(g, shop.id); st.customers++; g.totals.customers++;
  return sell(g, shop, p, qty, 'player', 'Продажа за прилавком (вручную)');
}

// ---------------------------------------------------------------- закупки
function fitBudget(items, budget) {
  const goods = items.reduce((a, i) => a + i.qty * i.unitCost, 0);
  if (goods <= budget) return items;
  if (budget <= 0) return [];
  const f = budget / goods;
  const out = items.map(i => ({ ...i, qty: Math.floor(i.qty * f) }));
  let left = budget - out.reduce((a, i) => a + i.qty * i.unitCost, 0);
  for (let changed = true; changed;) {
    changed = false;
    for (let j = 0; j < out.length; j++) {
      if (out[j].qty < items[j].qty && out[j].unitCost <= left) { out[j].qty++; left -= out[j].unitCost; changed = true; }
    }
  }
  return out.filter(i => i.qty > 0);
}

const itemsText = items => items.map(i => `${PRODUCT[i.productId].emoji}×${i.qty}`).join(' ');

// Заказ поставщику. Деньги не списываются сразу: сумма резервируется (касса − резерв = доступно),
// а списывается при поставке. Если доступных денег не хватает — операция «Отказ в заказе».
// partial=true (настраивается в правилах): заказать столько, на сколько хватает денег/лимита.
export function placeOrder(g, { shopId, supplierId = 'fast', items, source = 'player', ruleId = null, partial = false, maxSpend = 0, note = '' }) {
  const shop = getShop(g, shopId);
  if (!shop) throw new GameError('Магазин не найден');
  const sup = SUPPLIER[supplierId];
  if (!sup || sup.stage > g.stage) throw new GameError('Этот поставщик пока недоступен');
  const { capacity } = shopParams(g, shop);
  let list = [];
  for (const it of items || []) {
    const p = PRODUCT[it.productId];
    const qty = Number(it.qty);
    if (!p || p.stage > g.stage) throw new GameError('Товар ещё не открыт на этом этапе');
    if (!Number.isInteger(qty) || qty < 0) throw new GameError('Количество — целое число');
    if (qty === 0) continue;
    const free = capacity - (shop.stock[p.id] || 0) - inTransit(g, shop.id, p.id);
    if (qty > free) throw new GameError(`«${p.name}»: на полке поместится ещё ${Math.max(0, free)} шт (вместимость ${capacity}, с учётом едущих)`);
    list.push({ productId: p.id, qty, unitCost: unitCost(sup.id, p.id) });
  }
  if (!list.length) throw new GameError('Заказ пуст');
  const units = list.reduce((a, i) => a + i.qty, 0);
  if (sup.minUnits && units < sup.minUnits) throw new GameError(`${sup.name} принимает заказы от ${sup.minUnits} шт (сейчас ${units})`);
  const wanted = list;
  const goodsOf = l => l.reduce((a, i) => a + i.qty * i.unitCost, 0);
  const avail = available(shop);
  let partialNote = '';
  if (maxSpend > 0 && goodsOf(list) + sup.fee > maxSpend) {
    list = fitBudget(list, maxSpend - sup.fee);
    partialNote = `лимит правила ${maxSpend} ₽`;
  }
  if (list.length && goodsOf(list) + sup.fee > avail && partial) {
    list = fitBudget(list, avail - sup.fee);
    partialNote = `хватило денег только на часть`;
  }
  const goods = goodsOf(list), total = goods + sup.fee;
  if (!list.length || total > avail) {
    const needGoods = goodsOf(wanted);
    return {
      ok: false,
      op: apply(g, shop, {
        type: 'order_rejected', source, ruleId, supplierId: sup.id, items: wanted.map(i => ({ ...i, price: i.unitCost })), touch: wanted.map(i => i.productId),
        note: `Не хватает денег: заказ ${needGoods + sup.fee} ₽ (товар ${needGoods} + доставка ${sup.fee}), доступно ${avail} ₽ (касса ${shop.cash} − резерв ${shop.reserved})${note ? '. ' + note : ''}`,
      }),
      need: needGoods + sup.fee, avail,
    };
  }
  const order = {
    id: g.nextOrderId++, shopId: shop.id, supplierId: sup.id, items: list, goods, fee: sup.fee, total,
    placedT: g.t, eta: g.t + sup.lead, source, ruleId,
  };
  // держим список открытых заказов отсортированным по времени прибытия
  let i = g.orders.length;
  while (i > 0 && g.orders[i - 1].eta > order.eta) i--;
  g.orders.splice(i, 0, order);
  const isPartial = partialNote && units !== list.reduce((a, x) => a + x.qty, 0);
  const op = apply(g, shop, {
    type: 'order', source, ruleId, orderId: order.id, supplierId: sup.id, reserved: total, fee: sup.fee,
    items: list.map(i => ({ ...i, price: i.unitCost })), touch: list.map(i => i.productId),
    note: `${sup.emoji} ${sup.name}: ${itemsText(list)} на ${total} ₽, прибудет в ${clock(order.eta)} (день ${dayOf(order.eta) + 1}). Деньги зарезервированы до поставки.`
      + (isPartial ? ` Частично (${partialNote}): просили ${itemsText(wanted)}.` : '') + (note ? ' ' + note : ''),
  });
  order.opId = op.id;
  return { ok: true, op, order, partial: !!isPartial };
}

function deliver(g, order) {
  const shop = getShop(g, order.shopId);
  const sup = SUPPLIER[order.supplierId];
  const stock = {}, inv = {};
  for (const it of order.items) { stock[it.productId] = (stock[it.productId] || 0) + it.qty; inv[it.productId] = (inv[it.productId] || 0) + it.qty * it.unitCost; }
  const debt = shop.cash - order.total < 0;
  const op = apply(g, shop, {
    type: 'delivery', source: order.source, ruleId: order.ruleId, orderId: order.id, supplierId: sup.id,
    items: order.items.map(i => ({ ...i, price: i.unitCost })), cash: -order.total, reserved: -order.total, fee: order.fee,
    stock, inv,
    note: `${sup.emoji} ${sup.name} привёз ${itemsText(order.items)}: товар ${order.goods} ₽ + доставка ${order.fee} ₽ (заказ №${order.id})`
      + (debt ? '. Денег на кассе не хватило — магазин ушёл в минус (долг)' : ''),
  });
  emit(g, { kind: 'delivery', shopId: shop.id, supplierId: sup.id, opId: op.id });
  return op;
}

// ---------------------------------------------------------------- деньги владельца, цены, перемещения
const int = (v, what) => { const n = Number(v); if (!Number.isInteger(n) || n <= 0) throw new GameError(`${what}: введите целое число больше нуля`); return n; };

export function withdraw(g, shopId, amount) {
  const shop = getShop(g, shopId);
  amount = int(amount, 'Сумма');
  const av = available(shop);
  if (amount > av) throw new GameError(`Можно забрать не больше ${Math.max(0, av)} ₽: касса ${shop.cash} ₽, из них ${shop.reserved} ₽ зарезервировано под заказы`);
  return apply(g, shop, { type: 'withdraw', source: 'player', cash: -amount, wallet: amount, note: `Владелец забрал ${amount} ₽ из кассы «${shop.name}» в личный кошелёк` });
}
export function invest(g, shopId, amount) {
  const shop = getShop(g, shopId);
  amount = int(amount, 'Сумма');
  if (amount > g.wallet) throw new GameError(`В кошельке только ${g.wallet} ₽`);
  return apply(g, shop, { type: 'invest', source: 'player', cash: amount, wallet: -amount, note: `Владелец вложил ${amount} ₽ из личного кошелька в кассу «${shop.name}»` });
}
export function setPrice(g, shopId, productId, price) {
  const p = PRODUCT[productId];
  price = int(price, 'Цена');
  if (price > p.ref * 4) throw new GameError(`Слишком высокая цена: максимум ${p.ref * 4} ₽`);
  const shops = shopId === 'all' ? g.shops : [getShop(g, shopId)];
  const ops = [];
  for (const shop of shops) {
    const old = shop.prices[p.id];
    if (old === price) continue;
    shop.prices[p.id] = price;
    ops.push(apply(g, shop, { type: 'price', source: 'player', items: [{ productId: p.id, qty: 0, price, oldPrice: old }], touch: [p.id], note: `${p.emoji} ${p.name}: цена ${old} → ${price} ₽` }));
  }
  return ops;
}
export function transferGoods(g, fromId, toId, productId, qty) {
  if (g.stage < 2) throw new GameError('Перемещения открываются на этапе «Торговая сеть»');
  const a = getShop(g, fromId), b = getShop(g, toId), p = PRODUCT[productId];
  if (!a || !b || a === b) throw new GameError('Выберите два разных магазина');
  qty = int(qty, 'Количество');
  const have = a.stock[p.id] || 0;
  if (qty > have) throw new GameError(`В «${a.name}» только ${have} шт «${p.name}»`);
  const free = shopParams(g, b).capacity - (b.stock[p.id] || 0) - inTransit(g, b.id, p.id);
  if (qty > free) throw new GameError(`В «${b.name}» поместится только ${Math.max(0, free)} шт`);
  const value = Math.round((a.inv[p.id] || 0) * qty / have);
  const out = apply(g, a, { type: 'transfer_out', source: 'player', items: [{ productId: p.id, qty, price: 0, cost: value }], stock: { [p.id]: -qty }, inv: { [p.id]: -value }, note: `${p.emoji}×${qty} → «${b.name}» (себестоимость ${value} ₽)` });
  const inn = apply(g, b, { type: 'transfer_in', source: 'player', items: [{ productId: p.id, qty, price: 0, cost: value }], stock: { [p.id]: qty }, inv: { [p.id]: value }, ref: out.id, note: `${p.emoji}×${qty} из «${a.name}»` });
  out.ref = inn.id;
  return [out, inn];
}
export function transferCash(g, fromId, toId, amount) {
  if (g.stage < 2) throw new GameError('Переводы между магазинами открываются на этапе «Торговая сеть»');
  const a = getShop(g, fromId), b = getShop(g, toId);
  if (!a || !b || a === b) throw new GameError('Выберите два разных магазина');
  amount = int(amount, 'Сумма');
  if (amount > available(a)) throw new GameError(`В «${a.name}» доступно только ${Math.max(0, available(a))} ₽`);
  const out = apply(g, a, { type: 'cash_out', source: 'player', cash: -amount, note: `Перевод ${amount} ₽ → «${b.name}»` });
  const inn = apply(g, b, { type: 'cash_in', source: 'player', cash: amount, ref: out.id, note: `Перевод ${amount} ₽ из «${a.name}»` });
  out.ref = inn.id;
  return [out, inn];
}

// ---------------------------------------------------------------- этапы
function lastDaysProfit(g, n) {
  let sum = 0, days = 0;
  for (let d = dayOf(g.t); d >= 0 && days < n; d--) {
    const ds = g.dayStats[d];
    if (!ds || !Object.values(ds).some(s => s.closingCash !== null)) continue;
    days++;
    for (const s of Object.values(ds)) sum += s.revenue - s.cogs - s.rent - s.salary - s.fees;
  }
  return { sum, days };
}

export function stageInfo(g) {
  const cur = STAGES[g.stage];
  const up = UPGRADES.find(u => u.to === g.stage + 1);
  const main = g.shops[0];
  const info = { stage: g.stage, name: cur.name, emoji: cur.emoji, next: null };
  if (g.stage >= 2) {
    const free = DISTRICTS.filter(d => !g.shops.some(s => s.district === d.id));
    info.expansion = { shops: g.shops.length, max: MAX_SHOPS, free };
    return info;
  }
  const reqs = [];
  const r = up.req;
  const cashNow = g.stage === 0 ? available(main) : Math.max(...g.shops.map(available));
  reqs.push({ key: 'cash', label: 'Доступно на кассе', value: cashNow, target: r.cash, unit: '₽' });
  reqs.push({ key: 'units', label: 'Продано товаров', value: g.totals.units, target: r.units, unit: 'шт' });
  reqs.push({ key: 'days', label: 'Отработано дней', value: g.daysClosed, target: r.days, unit: 'дн.' });
  if (r.profit3) {
    const p = lastDaysProfit(g, 3);
    reqs.push({ key: 'profit3', label: 'Прибыль за 3 последних дня', value: p.days >= 3 ? p.sum : 0, target: r.profit3, unit: '₽', note: p.days < 3 ? 'нужно 3 закрытых дня' : '' });
  }
  for (const q of reqs) q.ok = q.value >= q.target;
  info.next = { to: up.to, name: STAGES[up.to].name, emoji: STAGES[up.to].emoji, title: up.title, cost: up.cost, reqs, unlocks: up.unlocks, ready: reqs.every(q => q.ok) };
  return info;
}

export function upgradeToStore(g) {
  if (g.stage !== 0) throw new GameError('Ларёк уже перестроен');
  const info = stageInfo(g);
  if (!info.next.ready) throw new GameError('Условия перехода ещё не выполнены: ' + info.next.reqs.filter(q => !q.ok).map(q => q.label).join(', '));
  const shop = g.shops[0];
  const cost = UPGRADES[0].cost;
  const op = apply(g, shop, { type: 'upgrade', source: 'player', cash: -cost, note: `Ларёк перестроен в магазин за ${cost} ₽` });
  shop.format = 'store';
  shop.name = shop.name.replace(/^Ларёк/, 'Магазин');
  g.stage = 1;
  g.stageHistory.push({ stage: 1, t: g.t });
  return op;
}

export function openShop(g, { districtId, fromShopId, capital = 0, name }) {
  if (g.stage < 1) throw new GameError('Сначала перестройте ларёк в магазин');
  if (g.stage === 1) {
    const info = stageInfo(g);
    if (!info.next.ready) throw new GameError('Условия перехода к сети ещё не выполнены: ' + info.next.reqs.filter(q => !q.ok).map(q => q.label).join(', '));
  }
  if (g.shops.length >= MAX_SHOPS) throw new GameError('Все районы уже заняты');
  const d = DISTRICT[districtId];
  if (!d || g.shops.some(s => s.district === d.id)) throw new GameError('Район занят или не существует');
  const from = getShop(g, fromShopId);
  capital = Number(capital) || 0;
  if (!Number.isInteger(capital) || capital < 0) throw new GameError('Стартовый капитал — целое число ≥ 0');
  if (d.openCost + capital > available(from)) throw new GameError(`Нужно ${d.openCost + capital} ₽ (открытие ${d.openCost} + капитал ${capital}), в «${from.name}» доступно ${available(from)} ₽`);
  const shop = makeShop(g, d.id, name || `Магазин «${d.name}»`, 'store');
  g.shops.push(shop);
  const op = apply(g, from, { type: 'open_shop', source: 'player', cash: -d.openCost, ref: null, note: `Открыт ${shop.name} (район «${d.name}») за ${d.openCost} ₽` });
  if (g.stage === 1) { g.stage = 2; g.stageHistory.push({ stage: 2, t: g.t }); }
  if (capital > 0) transferCash(g, from.id, shop.id, capital);
  return { op, shop };
}

// ---------------------------------------------------------------- автоматизация
export function ruleDefaults(g) {
  return { name: 'Автозаказ при низком остатке', enabled: true, shopId: g.shops[0].id, productId: 'all', supplierId: 'fast',
    trigger: { kind: 'units', value: 12 }, mode: 'upto', qty: 20, upto: 40, days: 1.5, maxSpend: 0, partial: true };
}
export function saveRule(g, rule) {
  const r = { ...ruleDefaults(g), ...rule, trigger: { ...ruleDefaults(g).trigger, ...(rule.trigger || {}) } };
  if (!['units', 'days'].includes(r.trigger.kind)) throw new GameError('Неизвестное условие');
  if (!(r.trigger.value > 0)) throw new GameError('Порог должен быть больше нуля');
  if (!['fixed', 'upto', 'forecast'].includes(r.mode)) throw new GameError('Неизвестный способ расчёта количества');
  if (r.mode === 'fixed' && !(r.qty > 0)) throw new GameError('Количество должно быть больше нуля');
  if (r.mode === 'upto' && !(r.upto > 0)) throw new GameError('Уровень «до» должен быть больше нуля');
  if (r.mode === 'forecast' && !(r.days > 0)) throw new GameError('Число дней должно быть больше нуля');
  if (r.shopId === 'all' && g.stage < 2) throw new GameError('Правила «для всех магазинов» — на этапе сети');
  if (r.shopId !== 'all' && !getShop(g, r.shopId)) throw new GameError('Магазин не найден');
  if (r.productId !== 'all' && (!PRODUCT[r.productId] || PRODUCT[r.productId].stage > g.stage)) throw new GameError('Товар недоступен');
  if (!SUPPLIER[r.supplierId] || SUPPLIER[r.supplierId].stage > g.stage) throw new GameError('Поставщик недоступен');
  r.maxSpend = Math.max(0, Math.floor(Number(r.maxSpend) || 0));
  if (rule.id) {
    const i = g.rules.findIndex(x => x.id === rule.id);
    if (i < 0) throw new GameError('Правило не найдено');
    g.rules[i] = { ...g.rules[i], ...r };
    return g.rules[i];
  }
  if (g.rules.length >= STAGES[g.stage].maxRules) throw new GameError(`На этапе «${STAGES[g.stage].name}» доступно правил: ${STAGES[g.stage].maxRules}. Развивайте бизнес, чтобы открыть больше.`);
  const created = { ...r, id: g.nextRuleId++, stats: { fired: 0, rejected: 0, partial: 0, units: 0, spent: 0 } };
  g.rules.push(created);
  return created;
}
export function deleteRule(g, id) { g.rules = g.rules.filter(r => r.id !== id); }

function ruleQty(g, rule, shop, p, pos, fc, cap) {
  let q = rule.mode === 'fixed' ? rule.qty : rule.mode === 'upto' ? rule.upto - pos : Math.ceil(fc * rule.days) - pos;
  return Math.max(0, Math.min(Math.floor(q), cap - pos));
}

export function runAutomation(g) {
  for (const rule of g.rules) {
    if (!rule.enabled) continue;
    const shops = rule.shopId === 'all' ? g.shops : g.shops.filter(s => s.id === rule.shopId);
    for (const shop of shops) {
      const prods = rule.productId === 'all' ? availableProducts(g) : availableProducts(g).filter(p => p.id === rule.productId);
      const { capacity } = shopParams(g, shop);
      const items = [], why = [];
      for (const p of prods) {
        const key = rule.id + ':' + p.id;
        if ((shop.cooldown[key] || 0) > g.t) continue;
        const pos = (shop.stock[p.id] || 0) + inTransit(g, shop.id, p.id);
        const fc = forecast(g, shop, p.id).value;
        const threshold = rule.trigger.kind === 'units' ? rule.trigger.value : fc * rule.trigger.value;
        if (pos >= threshold) continue;
        const qty = ruleQty(g, rule, shop, p, pos, fc, capacity);
        if (qty <= 0) continue;
        items.push({ productId: p.id, qty });
        why.push({ productId: p.id, stock: shop.stock[p.id] || 0, pos, threshold: Math.round(threshold * 10) / 10, forecast: Math.round(fc * 10) / 10, qty });
      }
      if (!items.length) continue;
      const cond = why.map(w => `${PRODUCT[w.productId].emoji} запас ${w.pos} < ${w.threshold}${rule.mode === 'forecast' || rule.trigger.kind === 'days' ? ` (прогноз ${w.forecast}/день)` : ''}`).join('; ');
      let res;
      try {
        res = placeOrder(g, { shopId: shop.id, supplierId: rule.supplierId, items, source: 'auto', ruleId: rule.id, partial: rule.partial, maxSpend: rule.maxSpend, note: `Правило «${rule.name}»: ${cond}.` });
      } catch (e) {
        if (!(e instanceof GameError)) throw e;
        res = { ok: false, error: e.message };
      }
      const entry = { t: g.t, ruleId: rule.id, shopId: shop.id, why, result: res.ok ? (res.partial ? 'partial' : 'ordered') : res.op ? 'rejected' : 'skipped',
        opId: res.op?.id ?? null, total: res.ok ? res.order.total : 0, items: res.ok ? res.order.items.map(i => ({ productId: i.productId, qty: i.qty })) : items,
        note: res.error || '' };
      g.ruleLog.push(entry);
      if (g.ruleLog.length > LOG_LIMIT) g.ruleLog.splice(0, g.ruleLog.length - LOG_LIMIT);
      rule.stats.fired++;
      if (res.ok) {
        rule.stats.units += res.order.items.reduce((a, i) => a + i.qty, 0);
        rule.stats.spent += res.order.total;
        if (res.partial) rule.stats.partial++;
      } else {
        rule.stats.rejected++;
        for (const it of items) shop.cooldown[rule.id + ':' + it.productId] = g.t + REJECT_COOLDOWN;
      }
      emit(g, { kind: 'auto', shopId: shop.id, ruleId: rule.id, result: entry.result, opId: entry.opId });
    }
  }
}

// ---------------------------------------------------------------- закрытие дня и адаптация
function closeDay(g, day) {
  for (const shop of g.shops) {
    const p = shopParams(g, shop);
    if (p.rent) apply(g, shop, { type: 'rent', cash: -p.rent, note: `Аренда за день ${day + 1}` + (shop.cash - p.rent < 0 ? ' — не хватило денег, долг' : '') });
    if (p.salary) apply(g, shop, { type: 'salary', cash: -p.salary, note: `Зарплата продавцов за день ${day + 1}` + (shop.cash - p.salary < 0 ? ' — не хватило денег, долг' : '') });
  }
  adapt(g, day);
  for (const shop of g.shops) dayStat(g, shop.id, day).closingCash = shop.cash;
  g.daysClosed++;
}

export const POP_MIN = 0.6, POP_MAX = 1.6;

// Адаптация по итогам дня (влияет только на будущее):
// 1) прогноз спроса: k ← α·(факт/база) + (1−α)·k, где факт = продано + упущено (дефицит не занижает спрос);
// 2) популярность товара у покупателей магазина: дефицит отпугивает, стабильное наличие — притягивает.
function adapt(g, day) {
  const A = g.adaptation;
  const alpha = A.alpha;
  for (const shop of g.shops) {
    const st = g.dayStats[day]?.[shop.id];
    if (!st) continue;
    if (shop.openedT > day * DAY + OPEN) continue; // магазин открылся посреди дня — день неполный, не учим
    A.signals.days++;
    for (const p of availableProducts(g)) {
      const ps = st.p[p.id] || { sold: 0, lost: 0, refused: 0 };
      const obs = ps.sold + ps.lost;
      A.signals.sold += ps.sold; A.signals.lost += ps.lost; A.signals.refused += ps.refused;
      const def = defaultForecast(g, shop, p.id);
      const kk = ((A.k[shop.id] ||= {})[p.id] ||= { k: 1, n: 0 });
      const kBefore = kk.k;
      kk.k = Math.min(5, Math.max(0.05, alpha * (obs / def) + (1 - alpha) * kk.k));
      kk.n++;
      const pp = ((A.pop[shop.id] ||= {})[p.id] ||= { v: 1 });
      const vBefore = pp.v;
      const reasons = [];
      if (obs > 0) {
        if (ps.lost > 0) { pp.v -= 0.2 * ps.lost / obs; reasons.push(`дефицит ${Math.round(100 * ps.lost / obs)}% спроса`); }
        else { pp.v += 0.01; reasons.push('товар всегда был в наличии'); }
      }
      const price = shop.prices[p.id];
      if (price > p.ref * 1.25) { pp.v -= 0.02; reasons.push('цена выше обычной на ' + Math.round(100 * (price / p.ref - 1)) + '%'); }
      else if (price < p.ref * 0.9) { pp.v += 0.01; reasons.push('цена ниже обычной'); }
      pp.v = Math.min(POP_MAX, Math.max(POP_MIN, Math.round(pp.v * 1000) / 1000));
      const entry = { day, shopId: shop.id, productId: p.id, sold: ps.sold, lost: ps.lost, refused: ps.refused,
        def: round1(def), fBefore: round1(def * kBefore), fAfter: round1(def * kk.k), kBefore: round3(kBefore), kAfter: round3(kk.k),
        popBefore: vBefore, popAfter: pp.v, reason: reasons.join(', ') };
      kk.last = entry; pp.last = entry;
      A.log.push(entry);
    }
  }
  if (A.log.length > LOG_LIMIT) A.log.splice(0, A.log.length - LOG_LIMIT);
}
const round1 = x => Math.round(x * 10) / 10;
const round3 = x => Math.round(x * 1000) / 1000;

export function setAlpha(g, alpha) {
  const a = Number(alpha);
  if (!(a >= 0.05 && a <= 0.9)) throw new GameError('α должна быть от 0,05 до 0,9');
  g.adaptation.alpha = Math.round(a * 100) / 100;
}
// Сброс адаптации: прогнозы и популярность возвращаются к значениям по умолчанию. Журнал операций не трогаем.
export function resetAdaptation(g) {
  g.adaptation = { ...defaultAdaptation(), resetAt: g.t };
}

// ---------------------------------------------------------------- ход времени
// Репутация магазина = средняя популярность его товаров: влияет на поток покупателей (адаптация).
export function reputation(g, shop) {
  const prods = availableProducts(g);
  return prods.reduce((a, p) => a + popularity(g, shop.id, p.id), 0) / prods.length;
}
function arrivals(g, m) {
  const h = Math.floor(minuteOfDay(m) / 60);
  const wf = weekdayFactor(dayOf(m));
  for (const shop of g.shops) {
    const lambda = shopParams(g, shop).traffic / 60 * HOUR_FACTOR[h] * wf * reputation(g, shop);
    const n = poisson(g, lambda);
    for (let i = 0; i < n; i++) serveCustomer(g, shop.id);
  }
}

// Продвинуть игру до момента toT (минута за минутой): поставки → закрытие дня → покупатели → правила.
export function advance(g, toT) {
  while (g.t < toT) {
    const m = g.t + 1;
    g.t = m;
    while (g.orders.length && g.orders[0].eta <= m) deliver(g, g.orders.shift());
    const mod = minuteOfDay(m);
    if (mod === CLOSE) closeDay(g, dayOf(m));
    if (mod >= OPEN && mod < CLOSE) arrivals(g, m);
    if (m % AUTO_EVERY === 0 && g.rules.length) runAutomation(g);
  }
}
export function simulateDays(g, days) { advance(g, g.t + Math.round(days * DAY)); }

// ---------------------------------------------------------------- сохранение
export function snapshot(g) {
  const { ops, fx, ...rest } = g;
  return JSON.parse(JSON.stringify(rest));
}
export function restore(snap, ops) {
  if (!snap || snap.schema !== SCHEMA) throw new GameError('Сохранение от другой версии игры');
  const g = { ...JSON.parse(JSON.stringify(snap)), ops: ops || [], fx: null };
  if (g.ops.length !== g.nextOpId - 1) throw new GameError(`Журнал повреждён: ожидалось ${g.nextOpId - 1} операций, найдено ${g.ops.length}`);
  return g;
}

// ---------------------------------------------------------------- сверка итогов с журналом
export function reconcile(g) {
  const run = {};
  for (const s of g.shops) run[s.id] = { cash: 0, reserved: 0, stock: {}, inv: {}, revenue: 0, units: 0, breaks: 0, firstBreak: null, ops: 0 };
  let wallet = 0, badSales = 0, negStock = 0, idBreaks = 0, timeBreaks = 0, prevT = -Infinity;
  const bad = [];
  for (let i = 0; i < g.ops.length; i++) {
    const o = g.ops[i];
    if (o.id !== i + 1) idBreaks++;
    if (o.t < prevT) timeBreaks++;
    prevT = o.t;
    wallet += o.wallet;
    if (o.walletAfter !== wallet) { idBreaks++; }
    const r = o.shopId && run[o.shopId];
    if (!r) continue;
    r.ops++;
    let broken = o.cashBefore !== r.cash || o.cashAfter !== o.cashBefore + o.cash;
    r.cash += o.cash;
    r.reserved += o.reserved;
    if (o.reservedAfter !== r.reserved) broken = true;
    for (const pid in o.stockAfter) {
      const before = r.stock[pid] || 0;
      if (o.stockBefore[pid] !== before) broken = true;
      r.stock[pid] = o.stockAfter[pid];
      if (o.stockAfter[pid] < 0) negStock++;
    }
    if (o.inv) for (const pid in o.inv) r.inv[pid] = (r.inv[pid] || 0) + o.inv[pid];
    if (o.type === 'sale') {
      const it = o.items[0];
      r.revenue += o.cash; r.units += it.qty;
      if (o.cash !== it.qty * it.price || o.stockBefore[it.productId] < it.qty || o.stockBefore[it.productId] - o.stockAfter[it.productId] !== it.qty) { badSales++; broken = true; }
    }
    if (o.type === 'lost' && (o.cash !== 0 || o.stockBefore[o.items[0].productId] !== o.stockAfter[o.items[0].productId])) broken = true;
    if (o.type === 'order_rejected' && (o.cash !== 0 || o.reserved !== 0)) broken = true;
    if (broken) { r.breaks++; if (bad.length < 20) bad.push(o.id); }
  }
  const checks = [];
  const add = (group, label, ledger, state, ok = ledger === state) => checks.push({ group, label, ledger, state, ok });
  for (const s of g.shops) {
    const r = run[s.id];
    add(s.name, 'Деньги на кассе: Σ операций = касса', r.cash, s.cash);
    add(s.name, 'Резерв под заказы: Σ операций = резерв', r.reserved, s.reserved);
    const openOrders = g.orders.filter(o => o.shopId === s.id).reduce((a, o) => a + o.total, 0);
    add(s.name, 'Резерв = сумма заказов в пути', s.reserved, openOrders);
    const pids = new Set([...Object.keys(s.stock), ...Object.keys(r.stock)]);
    let stockOk = true, stockLedger = 0, stockState = 0;
    for (const pid of pids) { stockLedger += r.stock[pid] || 0; stockState += s.stock[pid] || 0; if ((r.stock[pid] || 0) !== (s.stock[pid] || 0)) stockOk = false; }
    add(s.name, 'Остатки по всем товарам (шт)', stockLedger, stockState, stockOk);
    let invOk = true, invLedger = 0, invState = 0;
    for (const pid of new Set([...Object.keys(s.inv), ...Object.keys(r.inv)])) { invLedger += r.inv[pid] || 0; invState += s.inv[pid] || 0; if ((r.inv[pid] || 0) !== (s.inv[pid] || 0)) invOk = false; }
    add(s.name, 'Себестоимость запасов (₽)', invLedger, invState, invOk);
    add(s.name, 'Выручка: Σ продаж = счётчик', r.revenue, s.totals.revenue);
    add(s.name, 'Цепочка «было → стало» без разрывов (ошибок)', r.breaks, 0);
  }
  add('Владелец', 'Личный кошелёк: Σ выводов − вложений = кошелёк', wallet, g.wallet);
  add('Журнал', 'Номера операций подряд, время не идёт назад (ошибок)', idBreaks + timeBreaks, 0);
  add('Журнал', 'Продажи без остатка / отрицательные остатки (ошибок)', badSales + negStock, 0);
  return { ok: checks.every(c => c.ok), checks, badOps: bad, opsCount: g.ops.length };
}

// ---------------------------------------------------------------- отчёт за период
// Результат за период (операционная прибыль) = Выручка − Себестоимость проданного − (Аренда + Зарплата + Доставка).
// Закупка товара — не расход: деньги превращаются в запас и становятся расходом (себестоимостью) при продаже.
// Вложения в развитие (улучшение, открытие магазинов), выводы и вложения владельца, переводы между магазинами
// в прибыль не входят и показываются отдельно в движении денег.
export function report(g, { fromDay = 0, toDay = Infinity, shopId = 'all' } = {}) {
  const inShop = o => o.shopId && (shopId === 'all' || o.shopId === shopId);
  const r = { fromDay, toDay: Math.min(toDay, dayOf(g.t)), shopId,
    revenue: 0, cogs: 0, units: 0, sales: 0, lostQty: 0, lostRevenue: 0, rent: 0, salary: 0, fees: 0, purchases: 0,
    capex: 0, withdraw: 0, invest: 0, capital: 0, transfersIn: 0, transfersOut: 0, opening: 0, closing: 0, flow: 0,
    autoOrders: 0, rejected: 0, byDay: {}, byProduct: {} };
  for (const o of g.ops) {
    if (!inShop(o)) continue;
    if (o.day < fromDay) { r.opening += o.cash; continue; }
    if (o.day > toDay) continue;
    r.flow += o.cash;
    const d = (r.byDay[o.day] ||= { revenue: 0, cogs: 0, opex: 0 });
    switch (o.type) {
      case 'sale': { const it = o.items[0]; r.revenue += o.cash; r.cogs += it.cost; r.units += it.qty; r.sales++; d.revenue += o.cash; d.cogs += it.cost;
        const bp = (r.byProduct[it.productId] ||= { units: 0, revenue: 0, cogs: 0, lost: 0 }); bp.units += it.qty; bp.revenue += o.cash; bp.cogs += it.cost; break; }
      case 'lost': { const it = o.items[0]; r.lostQty += it.qty; r.lostRevenue += it.qty * it.price; (r.byProduct[it.productId] ||= { units: 0, revenue: 0, cogs: 0, lost: 0 }).lost += it.qty; break; }
      case 'delivery': r.fees += o.fee; r.purchases += -o.cash - o.fee; d.opex += o.fee; break;
      case 'rent': r.rent += -o.cash; d.opex += -o.cash; break;
      case 'salary': r.salary += -o.cash; d.opex += -o.cash; break;
      case 'upgrade': case 'open_shop': r.capex += -o.cash; break;
      case 'withdraw': r.withdraw += -o.cash; break;
      case 'invest': r.invest += o.cash; break;
      case 'capital': r.capital += o.cash; break;
      case 'cash_in': r.transfersIn += o.cash; break;
      case 'cash_out': r.transfersOut += -o.cash; break;
      case 'order': if (o.source === 'auto') r.autoOrders++; break;
      case 'order_rejected': r.rejected++; break;
    }
  }
  r.closing = r.opening + r.flow;
  r.gross = r.revenue - r.cogs;
  r.opex = r.rent + r.salary + r.fees;
  r.net = r.gross - r.opex;
  // Движение денег: начало + выручка − закупки − доставка − аренда − зарплата − развитие − выводы + вложения + капитал ± переводы = конец
  r.cashCheck = r.opening + r.revenue - r.purchases - r.fees - r.rent - r.salary - r.capex - r.withdraw + r.invest + r.capital + r.transfersIn - r.transfersOut;
  r.cashOk = r.cashCheck === r.closing;
  return r;
}

// Ожидаемый заказ «на D дней по прогнозу» с учётом остатка и едущих — для подсказок в интерфейсе.
export function recommendQty(g, shop, productId, days = 1.5, useDefault = false) {
  const f = forecast(g, shop, productId);
  const base = useDefault ? f.def : f.value;
  const pos = (shop.stock[productId] || 0) + inTransit(g, shop.id, productId);
  const cap = shopParams(g, shop).capacity;
  return Math.max(0, Math.min(Math.ceil(base * days) - pos, cap - pos));
}

// Сверка остатков по товарам: поставлено + принято перемещением − продано − отправлено = остаток.
export function stockFlow(g, shopId) {
  const rows = {};
  const row = pid => (rows[pid] ||= { productId: pid, delivered: 0, transferIn: 0, sold: 0, transferOut: 0, lost: 0 });
  for (const o of g.ops) {
    if (o.shopId !== shopId) continue;
    if (o.type === 'delivery') for (const it of o.items) row(it.productId).delivered += it.qty;
    else if (o.type === 'transfer_in') row(o.items[0].productId).transferIn += o.items[0].qty;
    else if (o.type === 'transfer_out') row(o.items[0].productId).transferOut += o.items[0].qty;
    else if (o.type === 'sale') row(o.items[0].productId).sold += o.items[0].qty;
    else if (o.type === 'lost') row(o.items[0].productId).lost += o.items[0].qty;
  }
  const shop = getShop(g, shopId);
  for (const pid in shop.stock) row(pid);
  return Object.values(rows).map(r => {
    r.expected = r.delivered + r.transferIn - r.sold - r.transferOut;
    r.actual = shop.stock[r.productId] || 0;
    r.ok = r.expected === r.actual;
    return r;
  }).sort((a, b) => PRODUCTS.findIndex(p => p.id === a.productId) - PRODUCTS.findIndex(p => p.id === b.productId));
}
