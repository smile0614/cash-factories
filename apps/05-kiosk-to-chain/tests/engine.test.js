// Тесты игрового движка: инварианты учёта, сверка, автоматизация, адаптация, этапы, производительность.
// Запуск: node --test apps/05-kiosk-to-chain/tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../public/engine.js';

const P4 = ['water', 'choco', 'soda', 'cookie'];

function stocked(seed = 7, qty = 30) {
  const g = E.createGame({ seed });
  E.placeOrder(g, { shopId: 's1', supplierId: 'fast', items: P4.map(productId => ({ productId, qty })) });
  E.advance(g, g.t + 60); // поставка через час
  return g;
}

// Помощник: прокрутить игру и вернуться в часы работы, без покупателей (детерминированно ставим ГПСЧ).
function opsOf(g, type) { return g.ops.filter(o => o.type === type); }

test('новая игра: стартовый капитал записан операцией, сверка сходится', () => {
  const g = E.createGame({ seed: 1 });
  assert.equal(g.shops[0].cash, 5000);
  assert.equal(g.ops.length, 1);
  assert.equal(g.ops[0].type, 'capital');
  assert.equal(E.reconcile(g).ok, true);
});

test('заказ резервирует деньги, поставка увеличивает запас и уменьшает деньги', () => {
  const g = E.createGame({ seed: 2 });
  const shop = g.shops[0];
  const res = E.placeOrder(g, { shopId: 's1', supplierId: 'fast', items: [{ productId: 'water', qty: 20 }] });
  assert.equal(res.ok, true);
  const unit = E.unitCost('fast', 'water');
  const total = 20 * unit + E.SUPPLIER.fast.fee;
  assert.equal(shop.cash, 5000, 'заказ не списывает деньги сразу');
  assert.equal(shop.reserved, total, 'сумма зарезервирована');
  assert.equal(shop.stock.water || 0, 0);
  // доходим до момента прибытия, не продавая (магазин открыт, но воды нет до поставки)
  while (!opsOf(g, 'delivery').length) E.advance(g, g.t + 1);
  const d = opsOf(g, 'delivery')[0];
  assert.equal(d.cash, -total);
  assert.equal(d.stockAfter.water - d.stockBefore.water, 20);
  assert.equal(d.cashAfter, d.cashBefore - total);
  assert.equal(shop.reserved, 0);
  assert.equal(E.reconcile(g).ok, true);
});

test('продажа уменьшает запас и увеличивает деньги; без товара — упущенная продажа без движения денег', () => {
  const g = stocked(3);
  const shop = g.shops[0];
  const cash0 = shop.cash, water0 = shop.stock.water;
  const sale = E.manualSale(g, 's1', 'water', 3);
  assert.equal(sale.type, 'sale');
  assert.equal(shop.stock.water, water0 - 3);
  assert.equal(shop.cash, cash0 + 3 * shop.prices.water);
  assert.equal(sale.cash, 3 * shop.prices.water);
  // Опустошаем полку и зовём покупателей, пока кто-то не захочет воду
  E.manualSale(g, 's1', 'water', shop.stock.water);
  for (const p of P4) if (shop.stock[p]) E.manualSale(g, 's1', p, shop.stock[p]);
  const cashEmpty = shop.cash, n0 = g.ops.length;
  for (let i = 0; i < 40; i++) E.serveCustomer(g, 's1');
  const fresh = g.ops.slice(n0);
  assert.ok(fresh.length > 0);
  assert.ok(fresh.every(o => o.type === 'lost'), 'при пустых полках — только упущенные продажи');
  assert.ok(fresh.every(o => o.cash === 0 && o.stockBefore[o.items[0].productId] === 0 && o.stockAfter[o.items[0].productId] === 0));
  assert.equal(shop.cash, cashEmpty);
  assert.equal(E.reconcile(g).ok, true);
});

test('нельзя продать товар, которого нет: ошибка, операция не создаётся', () => {
  const g = stocked(4, 5);
  const n = g.ops.length;
  assert.throws(() => E.manualSale(g, 's1', 'water', 6), E.GameError);
  assert.throws(() => E.manualSale(g, 's1', 'milk', 1), /не открыт/);
  assert.equal(g.ops.length, n);
  assert.equal(g.shops[0].stock.water, 5);
});

test('заказ без денег отклоняется и записывается как «Отказ в заказе»; частичный заказ — на сколько хватает', () => {
  const g = E.createGame({ seed: 5, startCash: 1000 });
  const shop = g.shops[0];
  const r1 = E.placeOrder(g, { shopId: 's1', supplierId: 'fast', items: [{ productId: 'soda', qty: 40 }] });
  assert.equal(r1.ok, false);
  assert.equal(r1.op.type, 'order_rejected');
  assert.equal(r1.op.cash, 0);
  assert.equal(shop.cash, 1000);
  assert.equal(shop.reserved, 0);
  assert.match(r1.op.note, /Не хватает денег/);
  const r2 = E.placeOrder(g, { shopId: 's1', supplierId: 'fast', items: [{ productId: 'soda', qty: 40 }], partial: true });
  assert.equal(r2.ok, true);
  assert.equal(r2.partial, true);
  const unit = E.unitCost('fast', 'soda');
  assert.equal(r2.order.items[0].qty, Math.floor((1000 - E.SUPPLIER.fast.fee) / unit));
  assert.ok(r2.order.total <= 1000);
  assert.equal(E.reconcile(g).ok, true);
});

test('нельзя заказать больше вместимости полки (с учётом едущих)', () => {
  const g = E.createGame({ seed: 6, startCash: 100000 });
  E.placeOrder(g, { shopId: 's1', items: [{ productId: 'water', qty: 30 }] });
  assert.throws(() => E.placeOrder(g, { shopId: 's1', items: [{ productId: 'water', qty: 11 }] }), /поместится ещё 10/);
});

test('вывод владельцу: кошелёк отдельно от кассы, нельзя забрать резерв', () => {
  const g = E.createGame({ seed: 8 });
  const shop = g.shops[0];
  E.placeOrder(g, { shopId: 's1', items: [{ productId: 'water', qty: 30 }] }); // резерв
  const av = E.available(shop);
  assert.throws(() => E.withdraw(g, 's1', av + 1), /Можно забрать не больше/);
  const w = E.withdraw(g, 's1', 1000);
  assert.equal(w.wallet, 1000);
  assert.equal(g.wallet, 1000);
  assert.equal(shop.cash, 4000);
  E.invest(g, 's1', 300);
  assert.equal(g.wallet, 700);
  assert.throws(() => E.invest(g, 's1', 701));
  const r = E.report(g);
  assert.equal(r.withdraw, 1000);
  assert.equal(r.invest, 300);
  assert.equal(r.net, 0, 'выводы не влияют на прибыль');
  assert.equal(E.reconcile(g).ok, true);
});

test('автоматизация: правило заказывает при низком запасе и пишет, что изменило', () => {
  const g = stocked(9);
  const rule = E.saveRule(g, { name: 'Вода', shopId: 's1', productId: 'water', trigger: { kind: 'units', value: 25 }, mode: 'upto', upto: 40, supplierId: 'fast' });
  E.advance(g, g.t + 6 * 60);
  const autoOrders = g.ops.filter(o => o.type === 'order' && o.source === 'auto');
  assert.ok(autoOrders.length >= 1, 'правило сработало');
  assert.equal(autoOrders[0].ruleId, rule.id);
  assert.match(autoOrders[0].note, /Правило «Вода»/);
  assert.ok(g.ruleLog.some(l => l.ruleId === rule.id && l.result === 'ordered' && l.why[0].pos < 25));
  const autoDeliveries = g.ops.filter(o => o.type === 'delivery' && o.source === 'auto');
  assert.ok(autoDeliveries.length >= 1, 'и поставка тоже помечена как автоматическая');
  assert.equal(E.reconcile(g).ok, true);
});

test('автоматизация без денег: отказ записан, правило ждёт час (без спама)', () => {
  const g = stocked(10);
  E.withdraw(g, 's1', E.available(g.shops[0])); // всё забрали себе
  E.saveRule(g, { shopId: 's1', productId: 'all', trigger: { kind: 'units', value: 1000 }, mode: 'fixed', qty: 5, partial: false, supplierId: 'fast' });
  assert.throws(() => E.saveRule(g, { shopId: 's1' }), /доступно правил: 1/);
  E.advance(g, g.t + 120);
  const rej = opsOf(g, 'order_rejected');
  assert.ok(rej.length >= 1 && rej.length <= 3, `отказов: ${rej.length}`);
  assert.ok(rej.every(o => o.source === 'auto'));
  assert.equal(E.reconcile(g).ok, true);
});

test('30 игровых дней с автоматизацией: все итоги сходятся с журналом, отчёт сходится по деньгам', () => {
  const g = stocked(11);
  E.saveRule(g, { shopId: 's1', productId: 'all', trigger: { kind: 'units', value: 12 }, mode: 'upto', upto: 40, supplierId: 'fast', partial: true });
  E.withdraw(g, 's1', 200);
  E.simulateDays(g, 30);
  const rc = E.reconcile(g);
  assert.equal(rc.ok, true, JSON.stringify(rc.checks.filter(c => !c.ok)));
  for (const [from, to] of [[0, 30], [3, 9], [10, 10], [29, 31]]) {
    const r = E.report(g, { fromDay: from, toDay: to });
    assert.equal(r.cashOk, true, `движение денег за ${from}-${to}`);
    assert.equal(r.net, r.revenue - r.cogs - r.rent - r.salary - r.fees);
  }
  const full = E.report(g);
  assert.equal(full.closing, g.shops.reduce((a, s) => a + s.cash, 0));
  assert.equal(full.withdraw, 200);
  // Нельзя продать то, чего нет: ни одной продажи больше остатка
  assert.ok(opsOf(g, 'sale').every(o => o.stockBefore[o.items[0].productId] >= o.items[0].qty));
});

test('сверка ловит испорченную запись', () => {
  const g = stocked(12);
  E.simulateDays(g, 1);
  const sale = g.ops.find(o => o.type === 'sale');
  sale.cash += 1; // «подделали» сумму
  const rc = E.reconcile(g);
  assert.equal(rc.ok, false);
  assert.ok(rc.badOps.includes(sale.id));
});

test('этапы: переход в магазин только при выполнении условий, затем сеть и перемещения', () => {
  const g = stocked(13);
  assert.throws(() => E.upgradeToStore(g), /Условия перехода/);
  assert.equal(E.stageInfo(g).next.ready, false);
  E.saveRule(g, { shopId: 's1', productId: 'all', trigger: { kind: 'units', value: 12 }, mode: 'upto', upto: 40, supplierId: 'fast' });
  let guard = 0;
  while (!E.stageInfo(g).next.ready && guard++ < 20) E.simulateDays(g, 1);
  assert.ok(E.stageInfo(g).next.ready, 'за 20 дней ларёк должен дорасти до магазина');
  E.upgradeToStore(g);
  assert.equal(g.stage, 1);
  assert.equal(E.shopParams(g, g.shops[0]).capacity, 150);
  assert.equal(E.availableProducts(g).length, 8);
  assert.throws(() => E.transferCash(g, 's1', 's1', 10), /Торговая сеть/);
  assert.throws(() => E.openShop(g, { districtId: 'sleep', fromShopId: 's1' }), /Условия перехода к сети/);
  // Даём «инвестора», чтобы проверить механику сети без долгой симуляции
  g.wallet = 0;
  g.rules[0].upto = 150; g.rules[0].trigger.value = 40;
  guard = 0;
  while (!E.stageInfo(g).next.ready && guard++ < 30) E.simulateDays(g, 1);
  assert.ok(E.stageInfo(g).next.ready, 'магазин должен дорасти до сети за 30 дней');
  const { shop } = E.openShop(g, { districtId: 'sleep', fromShopId: 's1', capital: 5000 });
  assert.equal(g.stage, 2);
  assert.equal(shop.cash, 5000);
  const have = g.shops[0].stock.milk || 0;
  if (have > 0) {
    E.transferGoods(g, 's1', shop.id, 'milk', 1);
    assert.equal(shop.stock.milk, 1);
  }
  E.simulateDays(g, 2);
  assert.equal(E.reconcile(g).ok, true);
});

test('адаптация: прогноз учится на продажах + упущенных, сброс возвращает умолчания и не трогает журнал', () => {
  const g = stocked(14);
  E.saveRule(g, { shopId: 's1', productId: 'all', trigger: { kind: 'days', value: 0.5 }, mode: 'forecast', days: 1, supplierId: 'fast' });
  const shop = g.shops[0];
  const f0 = E.forecast(g, shop, 'water');
  assert.equal(f0.k, 1);
  assert.equal(f0.value, f0.def);
  E.simulateDays(g, 5);
  const f1 = E.forecast(g, shop, 'water');
  assert.equal(f1.n, 5);
  assert.notEqual(f1.k, 1);
  // У метро вода популярнее справочной (prefs 1.2) — прогноз должен вырасти
  assert.ok(f1.value > f1.def, `вода у метро: прогноз ${f1.value} > база ${f1.def}`);
  const last = g.adaptation.log.at(-1);
  assert.ok('sold' in last && 'lost' in last && 'kBefore' in last && 'kAfter' in last);
  // проверяем формулу на последней записи: k' = α·obs/def + (1−α)·k
  const a = g.adaptation.alpha;
  const expected = a * ((last.sold + last.lost) / last.def) + (1 - a) * last.kBefore;
  assert.ok(Math.abs(expected - last.kAfter) < 0.02, `${expected} ≈ ${last.kAfter}`);
  // адаптация меняет будущие заказы по прогнозу
  assert.notEqual(Math.ceil(f1.value * 2), Math.ceil(f1.def * 2), 'заказ «на 2 дня по прогнозу» отличается от базового');
  const saved = { ...shop.stock }; shop.stock.water = 0; g.orders = g.orders.filter(o => o.shopId !== 's1' || !o.items.some(i => i.productId === 'water'));
  assert.notEqual(E.recommendQty(g, shop, 'water', 0.5), E.recommendQty(g, shop, 'water', 0.5, true));
  shop.stock = saved;
  const opsBefore = JSON.stringify(g.ops);
  E.resetAdaptation(g);
  assert.equal(JSON.stringify(g.ops), opsBefore, 'проведённые операции не изменились');
  assert.equal(E.forecast(g, shop, 'water').k, 1);
  assert.equal(E.popularity(g, 's1', 'water'), 1);
  assert.equal(g.adaptation.alpha, 0.3);
  assert.throws(() => E.setAlpha(g, 2));
});

test('дефицит снижает популярность товара (покупатели уходят к конкурентам)', () => {
  const g = E.createGame({ seed: 15 });
  // ничего не заказываем — весь день дефицит
  E.simulateDays(g, 1);
  for (const p of P4) assert.ok(E.popularity(g, 's1', p) < 1, `${p}: ${E.popularity(g, 's1', p)}`);
  assert.ok(g.adaptation.log.some(l => /дефицит 100%/.test(l.reason)));
});

test('детерминизм и сохранение: снимок + журнал → продолжение идентично непрерывной игре', () => {
  const a = stocked(16);
  E.saveRule(a, { shopId: 's1', productId: 'all', trigger: { kind: 'units', value: 12 }, mode: 'upto', upto: 40 });
  E.simulateDays(a, 3);
  const snap = JSON.parse(JSON.stringify(E.snapshot(a)));
  const ops = JSON.parse(JSON.stringify(a.ops));
  const b = E.restore(snap, ops);
  E.simulateDays(a, 2);
  E.simulateDays(b, 2);
  assert.equal(JSON.stringify(E.snapshot(a)), JSON.stringify(E.snapshot(b)));
  assert.equal(a.ops.length, b.ops.length);
  assert.throws(() => E.restore(snap, ops.slice(0, -1)), /Журнал повреждён/);
  assert.throws(() => E.restore({ ...snap, schema: 999 }, ops), /другой версии/);
});

test('производительность: 50 000+ операций генерируются и сверяются быстро', () => {
  const g = E.createGame({ seed: 17, startCash: 400000 });
  // этап меняем напрямую, чтобы сразу получить сеть из 4 магазинов
  g.stage = 2; g.shops[0].format = 'store';
  for (const d of ['center', 'sleep', 'campus']) {
    const { shop } = E.openShop(g, { districtId: d, fromShopId: 's1', capital: 40000 });
    assert.ok(shop);
  }
  E.saveRule(g, { shopId: 'all', productId: 'all', trigger: { kind: 'days', value: 1 }, mode: 'forecast', days: 2, supplierId: 'fast', partial: true });
  const t0 = performance.now();
  while (g.ops.length < 50000) E.simulateDays(g, 1);
  const genMs = performance.now() - t0;
  const t1 = performance.now();
  const rc = E.reconcile(g);
  const recMs = performance.now() - t1;
  const t2 = performance.now();
  const filtered = g.ops.filter(o => o.type === 'sale' && o.shopId === 's2' && o.items[0].productId === 'coffee');
  const filtMs = performance.now() - t2;
  const t3 = performance.now();
  const rep = E.report(g, { fromDay: 3, toDay: 10 });
  const repMs = performance.now() - t3;
  console.log(`  ops=${g.ops.length} генерация=${genMs.toFixed(0)}мс сверка=${recMs.toFixed(1)}мс фильтр=${filtMs.toFixed(1)}мс (${filtered.length}) отчёт=${repMs.toFixed(1)}мс`);
  assert.equal(rc.ok, true, JSON.stringify(rc.checks.filter(c => !c.ok)));
  assert.equal(rep.cashOk, true);
  assert.ok(genMs < 5000, 'генерация 50k операций < 5 c');
  assert.ok(recMs < 500, 'сверка < 0,5 c');
  const snapSize = JSON.stringify(E.snapshot(g)).length;
  assert.ok(snapSize < 1_500_000, `снимок состояния компактный: ${snapSize} байт`);
});

test('сверка остатков по товарам: поставлено + принято − продано − отправлено = остаток', () => {
  const g = stocked(18);
  E.saveRule(g, { shopId: 's1', productId: 'all', trigger: { kind: 'units', value: 12 }, mode: 'upto', upto: 40 });
  E.simulateDays(g, 4);
  const rows = E.stockFlow(g, 's1');
  assert.ok(rows.length >= 4);
  for (const r of rows) assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(rows.every(r => r.sold > 0 && r.delivered > 0));
});
