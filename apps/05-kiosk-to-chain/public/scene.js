// Иллюстрированная сцена магазина: SVG-здание (ларёк → магазин), полки с реальными остатками,
// небо по игровому времени, покупатели, грузовик поставщика. Только отображение — логика в engine.js.
import { PRODUCT, SUPPLIER, DISTRICT, availableProducts, shopParams, minuteOfDay, isOpenAt, OPEN } from './engine.js';
import { rub, esc, reducedMotion } from './format.js';

const W = 800, H = 360;
const px = x => (x / W * 100) + '%';
const MAX_WALKERS = 8;
const PEOPLE = ['🧑', '👩', '👨', '👵', '👴', '🧔', '👱', '👧', '👦', '🧓', '🧕', '👲'];
const FACADES = { metro: '#e8553d', center: '#5b5bd6', sleep: '#2f9e7f', campus: '#d98a1c' };

const SKY = [
  [0, '#141b33', '#26345c'], [5, '#1c2546', '#3a3f6b'], [6.5, '#ff9e7a', '#ffd9a8'], [8, '#8fd0ff', '#e3f5ff'],
  [17, '#7cc4ff', '#dff1ff'], [19.5, '#ff8a5c', '#ffd0a0'], [21, '#3a3f7a', '#7a6aa8'], [22.5, '#141b33', '#26345c'], [24, '#141b33', '#26345c'],
];
function mix(a, b, f) {
  const pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16)), pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * f).toString(16).padStart(2, '0')).join('');
}
function skyAt(h) {
  for (let i = 0; i < SKY.length - 1; i++) {
    const [h0, a0, b0] = SKY[i], [h1, a1, b1] = SKY[i + 1];
    if (h >= h0 && h <= h1) { const f = (h - h0) / (h1 - h0 || 1); return [mix(a0, a1, f), mix(b0, b1, f)]; }
  }
  return [SKY[0][1], SKY[0][2]];
}

function background() {
  const city = [[20, 150, 70], [95, 120, 50], [150, 170, 60], [560, 140, 60], [625, 110, 80], [710, 160, 70]]
    .map(([x, y, w]) => `<rect x="${x}" y="${y}" width="${w}" height="${300 - y}" rx="3" class="city"/>`).join('');
  const winDots = [[35, 170], [55, 170], [35, 200], [55, 200], [110, 140], [110, 170], [640, 130], [670, 130], [640, 160], [670, 160], [725, 185], [750, 185]]
    .map(([x, y]) => `<rect x="${x}" y="${y}" width="10" height="12" class="citywin"/>`).join('');
  return `
  <defs>
    <linearGradient id="skyg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="sky1"/><stop offset="1" class="sky2"/></linearGradient>
    <pattern id="bricks" width="28" height="14" patternUnits="userSpaceOnUse"><path d="M0 0H28M0 7H28M14 0V7M0 7V14M28 7V14" stroke="#1d2540" stroke-width="1" opacity=".18" fill="none"/></pattern>
    <pattern id="stripes" width="32" height="10" patternUnits="userSpaceOnUse"><rect width="16" height="10" fill="#e8553d"/><rect x="16" width="16" height="10" fill="#fff6e6"/></pattern>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#skyg)"/>
  <circle class="sun" r="22" cx="100" cy="80"/>
  <g class="moon"><circle r="16" cx="680" cy="60" fill="#f4f1d0"/><circle r="14" cx="688" cy="55" class="moon-cut"/></g>
  <g class="stars">${Array.from({ length: 18 }, (_, i) => `<circle cx="${(i * 97) % 780 + 10}" cy="${(i * 53) % 110 + 10}" r="1.6" fill="#fff"/>`).join('')}</g>
  ${city}${winDots}
  <g class="tree"><rect x="78" y="232" width="10" height="70" fill="#7a4b26"/><circle cx="83" cy="220" r="32" fill="#3c9a5f"/><circle cx="66" cy="236" r="20" fill="#2f8a52"/></g>
  <g class="lamp"><rect x="128" y="180" width="6" height="122" fill="#1d2540"/><rect x="118" y="172" width="26" height="10" rx="4" fill="#1d2540"/><circle class="lamp-light" cx="131" cy="186" r="9"/></g>
  <rect x="0" y="300" width="${W}" height="32" fill="#e7dbc4"/>
  <path d="M0 316H${W}" stroke="#cdbfa5" stroke-width="2" stroke-dasharray="30 10"/>
  <rect x="0" y="330" width="${W}" height="30" fill="#4a4f5c"/>
  <path d="M0 346H${W}" stroke="#f2d16b" stroke-width="3" stroke-dasharray="26 22"/>
  <rect x="0" y="328" width="${W}" height="4" fill="#1d2540"/>`;
}

// Полка: товары раскладываются по слотам, количество иконок = заполненность полки.
function shelfSlots(x, y, w, h, prods, cols, cap) {
  const rows = Math.ceil(prods.length / cols);
  const sw = w / cols, sh = h / rows;
  return prods.map((p, i) => {
    const cx = x + (i % cols) * sw, cy = y + Math.floor(i / cols) * sh;
    return `<g class="slot" data-p="${p.id}" transform="translate(${cx},${cy})">
      <title>${esc(p.name)}</title>
      <text class="slot-icons" x="4" y="${sh * 0.62}" font-size="${Math.min(17, sh * 0.5)}"></text>
      <rect class="slot-bar-bg" x="4" y="${sh - 9}" width="${sw - 8}" height="5" rx="2"/>
      <rect class="slot-bar" x="4" y="${sh - 9}" width="0" height="5" rx="2"/>
      <text class="slot-n" x="${sw - 5}" y="${sh * 0.3}" text-anchor="end">0</text>
      <line x1="0" x2="${sw}" y1="${sh - 1}" y2="${sh - 1}" class="shelf-line"/>
    </g>`;
  }).join('');
}

function kiosk(g, shop) {
  const prods = availableProducts(g);
  const cap = shopParams(g, shop).capacity;
  return `<g class="bld kiosk">
    <rect x="280" y="292" width="240" height="10" fill="#1d2540" opacity=".25"/>
    <rect x="285" y="150" width="230" height="150" rx="6" fill="#f2b134" stroke="#1d2540" stroke-width="4"/>
    <rect x="300" y="94" width="200" height="36" rx="7" fill="#1d2540"/>
    <text x="400" y="119" text-anchor="middle" class="sign-t">ЛАРЁК</text>
    <rect x="272" y="128" width="256" height="26" fill="url(#stripes)" stroke="#1d2540" stroke-width="3"/>
    ${Array.from({ length: 8 }, (_, i) => `<circle cx="${288 + i * 32}" cy="155" r="10" fill="${i % 2 ? '#fff6e6' : '#e8553d'}" stroke="#1d2540" stroke-width="2.5"/>`).join('')}
    <rect x="303" y="168" width="194" height="86" class="window" stroke="#1d2540" stroke-width="3"/>
    <g class="shelves">${shelfSlots(306, 170, 146, 82, prods, 2, cap)}</g>
    <text x="476" y="246" font-size="30" text-anchor="middle" class="seller">👩</text>
    <rect x="294" y="254" width="212" height="14" fill="#8a5a2b" stroke="#1d2540" stroke-width="3"/>
    <g class="shutter"><rect x="303" y="168" width="194" height="86" fill="#9aa1b3" stroke="#1d2540" stroke-width="3"/>
      ${Array.from({ length: 7 }, (_, i) => `<path d="M303 ${180 + i * 11}H497" stroke="#6e7488" stroke-width="2"/>`).join('')}
      <rect x="350" y="196" width="100" height="26" rx="4" fill="#e8553d" stroke="#1d2540" stroke-width="2"/><text x="400" y="214" text-anchor="middle" class="closed-t">ЗАКРЫТО</text></g>
    <text x="400" y="290" text-anchor="middle" class="hours-t">8:00 – 22:00</text>
  </g>`;
}

function store(g, shop) {
  const prods = availableProducts(g);
  const cap = shopParams(g, shop).capacity;
  const half = Math.ceil(prods.length / 2);
  const cols = prods.length > 8 ? 3 : 2;
  const fac = FACADES[shop.district] || '#e8553d';
  const name = shop.name.replace(/^Магазин\s*/, '').replace(/[«»"]/g, '') || DISTRICT[shop.district].name;
  return `<g class="bld store">
    <rect x="146" y="294" width="508" height="10" fill="#1d2540" opacity=".25"/>
    <rect x="150" y="112" width="500" height="188" fill="${fac}" stroke="#1d2540" stroke-width="4"/>
    <rect x="150" y="112" width="500" height="188" fill="url(#bricks)"/>
    <rect x="138" y="98" width="524" height="18" rx="3" fill="#1d2540"/>
    <rect x="250" y="52" width="300" height="46" rx="10" fill="#fff6e6" stroke="#1d2540" stroke-width="4"/>
    <text x="400" y="74" text-anchor="middle" class="sign-small">${g.stage >= 2 ? 'СЕТЬ МАГАЗИНОВ' : 'МАГАЗИН'}</text>
    <text x="400" y="91" text-anchor="middle" class="sign-t2">${esc(name.toUpperCase()).slice(0, 22)}</text>
    <rect x="164" y="124" width="188" height="14" fill="url(#stripes)" stroke="#1d2540" stroke-width="2.5"/>
    <rect x="448" y="124" width="188" height="14" fill="url(#stripes)" stroke="#1d2540" stroke-width="2.5"/>
    <rect x="166" y="140" width="184" height="122" class="window" stroke="#1d2540" stroke-width="3"/>
    <rect x="450" y="140" width="184" height="122" class="window" stroke="#1d2540" stroke-width="3"/>
    <g class="shelves">${shelfSlots(170, 143, 176, 117, prods.slice(0, half), cols, cap)}${shelfSlots(454, 143, 176, 117, prods.slice(half), cols, cap)}</g>
    <rect x="360" y="146" width="80" height="154" fill="#1d2540"/>
    <rect class="door-glass" x="366" y="152" width="68" height="148" fill="#bfe6ff"/>
    <g class="door-leaf"><rect x="366" y="152" width="68" height="148" fill="#9fd6ff" stroke="#1d2540" stroke-width="3"/><rect x="420" y="220" width="6" height="22" rx="2" fill="#1d2540"/></g>
    <g class="open-plate"><rect x="374" y="166" width="52" height="18" rx="3" fill="#2f9e7f" stroke="#1d2540" stroke-width="2"/><text x="400" y="179" text-anchor="middle" class="plate-t">ОТКРЫТО</text></g>
    <g class="closed-plate"><rect x="370" y="166" width="60" height="18" rx="3" fill="#e8553d" stroke="#1d2540" stroke-width="2"/><text x="400" y="179" text-anchor="middle" class="plate-t">ЗАКРЫТО</text></g>
    <rect x="352" y="296" width="96" height="8" fill="#9aa1b3" stroke="#1d2540" stroke-width="2"/>
  </g>`;
}

const truckSvg = sup => `<svg viewBox="0 0 150 80" aria-hidden="true">
  <rect x="40" y="6" width="106" height="58" rx="5" fill="${sup.color}" stroke="#1d2540" stroke-width="3"/>
  <text x="93" y="34" text-anchor="middle" font-size="20">${sup.emoji}</text>
  <text x="93" y="54" text-anchor="middle" font-size="10" font-weight="800" fill="#fff">${esc(sup.name.split(' ')[0].toUpperCase())}</text>
  <path d="M42 20H20L6 40V64H42Z" fill="#fff6e6" stroke="#1d2540" stroke-width="3"/>
  <path d="M37 25H22L12 40H37Z" fill="#8fd3ff" stroke="#1d2540" stroke-width="2"/>
  <circle cx="26" cy="66" r="11" fill="#1d2540"/><circle cx="26" cy="66" r="4" fill="#c9cdd8"/>
  <circle cx="120" cy="66" r="11" fill="#1d2540"/><circle cx="120" cy="66" r="4" fill="#c9cdd8"/>
</svg>`;

const sleep = ms => new Promise(r => setTimeout(r, ms));

export function createScene(root) {
  root.innerHTML = `
    <svg class="scene-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Улица с вашим магазином">
      ${background()}<g class="bld-slot"></g>
    </svg>
    <div class="scene-layer" aria-hidden="true"></div>
    <div class="scene-hud">
      <div class="hud-shop"><span class="hud-name"></span><span class="hud-status"></span></div>
      <div class="hud-cash" title="Деньги на кассе этого магазина"><span>💰</span><b class="hud-cash-v">0 ₽</b></div>
    </div>
    <div class="scene-build" hidden><div class="build-box"><span class="build-ico">🏗️</span><b>Идёт стройка…</b></div></div>`;
  const svg = root.querySelector('.scene-svg');
  const slot = svg.querySelector('.bld-slot');
  const layer = root.querySelector('.scene-layer');
  const hudName = root.querySelector('.hud-name'), hudStatus = root.querySelector('.hud-status'), hudCash = root.querySelector('.hud-cash-v');
  let key = '', walkers = 0, truckBusy = Promise.resolve(), trucksQueued = 0, stockSig = '', lastSky = -1, seq = 0;

  function render(g, shop, { animate = false } = {}) {
    const k = `${shop.id}|${shop.format}|${g.stage}|${shop.name}`;
    if (k === key) return;
    const prevFormat = key.split('|')[1];
    key = k; stockSig = '';
    slot.innerHTML = shop.format === 'kiosk' ? kiosk(g, shop) : store(g, shop);
    layer.innerHTML = '';
    walkers = 0;
    if (animate && prevFormat && !reducedMotion()) {
      const b = root.querySelector('.scene-build');
      b.hidden = false;
      slot.classList.add('pop');
      setTimeout(() => { b.hidden = true; }, 1400);
      setTimeout(() => slot.classList.remove('pop'), 1600);
    }
    update(g, shop, true);
  }

  function update(g, shop, force = false) {
    const m = minuteOfDay(g.t), h = m / 60;
    if (force || Math.abs(h - lastSky) > 0.05) {
      lastSky = h;
      const [a, b] = skyAt(h);
      root.style.setProperty('--sky1', a);
      root.style.setProperty('--sky2', b);
      const night = h < 6 || h >= 21;
      root.classList.toggle('night', night);
      const sun = svg.querySelector('.sun');
      const f = (h - 6) / 15;
      sun.setAttribute('cx', String(60 + f * 680));
      sun.setAttribute('cy', String(230 - Math.sin(Math.PI * Math.min(1, Math.max(0, f))) * 180));
      sun.style.opacity = f > 0 && f < 1 ? 1 : 0;
    }
    const open = isOpenAt(g.t);
    root.classList.toggle('closed', !open);
    hudName.textContent = shop.name;
    hudStatus.textContent = open ? '● открыто' : `● закрыто до ${String(OPEN / 60).padStart(2, '0')}:00`;
    hudStatus.className = 'hud-status ' + (open ? 'is-open' : 'is-closed');
    hudCash.textContent = rub(shop.cash);
    hudCash.classList.toggle('neg', shop.cash < 0);
    // полки
    const cap = shopParams(g, shop).capacity;
    const sig = availableProducts(g).map(p => shop.stock[p.id] || 0).join(',') + '|' + cap;
    if (sig !== stockSig) {
      stockSig = sig;
      for (const el of svg.querySelectorAll('.slot')) {
        const p = PRODUCT[el.dataset.p];
        const n = shop.stock[p.id] || 0;
        const fill = Math.min(1, n / cap);
        const icons = n === 0 ? 0 : Math.max(1, Math.ceil(fill * 4));
        const ic = el.querySelector('.slot-icons');
        ic.textContent = n === 0 ? p.emoji : p.emoji.repeat(icons);
        el.classList.toggle('empty', n === 0);
        el.classList.toggle('low', n > 0 && fill < 0.25);
        el.querySelector('.slot-n').textContent = n;
        const bg = el.querySelector('.slot-bar-bg');
        el.querySelector('.slot-bar').setAttribute('width', String(Math.max(0, (+bg.getAttribute('width')) * fill)));
        el.querySelector('title').textContent = `${p.name}: ${n} из ${cap}`;
      }
    }
  }

  // ---------------- анимации
  function mk(cls, html, x, bottom) {
    const el = document.createElement('div');
    el.className = cls;
    el.innerHTML = html;
    el.style.left = x;
    el.style.bottom = bottom;
    layer.appendChild(el);
    return el;
  }
  const move = (el, from, to, ms) => el.animate([{ left: from }, { left: to }], { duration: ms, easing: 'linear', fill: 'forwards' }).finished;
  function bubble(el, html, cls = '') {
    const b = document.createElement('div');
    b.className = 'bubble ' + cls;
    b.innerHTML = html;
    el.appendChild(b);
    return b;
  }
  function floatText(text, cls) {
    if (reducedMotion()) return;
    const f = document.createElement('div');
    f.className = 'float ' + cls;
    f.textContent = text;
    root.querySelector('.scene-hud').appendChild(f);
    f.animate([{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(-26px)', opacity: 0 }], { duration: 1300, easing: 'ease-out' }).finished.then(() => f.remove());
  }

  async function customer(kind, info, isKiosk) {
    if (walkers >= MAX_WALKERS || document.hidden) return;
    walkers++;
    const mySeq = key;
    const who = PEOPLE[(seq++ * 7) % PEOPLE.length];
    const fromLeft = seq % 2 === 0;
    const start = fromLeft ? -6 : 104, end = fromLeft ? 104 : -6;
    const target = (isKiosk ? 44 + (seq % 3) * 4 : 50 + (seq % 3 - 1) * 1.5);
    const el = mk('walker', `<span class="who">${who}</span>`, start + '%', '7.5%');
    const rm = reducedMotion();
    try {
      if (rm) {
        el.style.left = target + '%';
      } else {
        await move(el, start + '%', target + '%', 1500 + Math.abs(target - start) * 12);
      }
      if (mySeq !== key) return;
      if (kind === 'sale') {
        if (!isKiosk && !rm) { root.classList.add('door-open'); await el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' }).finished; await sleep(550); root.classList.remove('door-open'); }
        const b = bubble(el, `🛍️ ${info.emoji}×${info.qty} <b>+${info.sum}&nbsp;₽</b>`, 'ok');
        el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, fill: 'forwards' });
        await sleep(rm ? 900 : 650);
        if (!rm) await move(el, target + '%', end + '%', 1500 + Math.abs(end - target) * 12);
        b.remove();
      } else {
        bubble(el, kind === 'lost' ? `😞 нет ${info.emoji}` : `💸 дорого ${info.emoji}`, kind === 'lost' ? 'bad' : 'warn');
        await sleep(900);
        if (!rm) await move(el, target + '%', start + '%', 1400 + Math.abs(target - start) * 12);
      }
    } catch { /* анимация прервана */ } finally {
      el.remove();
      if (mySeq === key) walkers--;
    }
  }

  function truck(op, g, shop) {
    const sup = SUPPLIER[op.supplierId] || SUPPLIER.fast;
    const units = op.items.reduce((a, i) => a + i.qty, 0);
    if (trucksQueued >= 2) return;
    trucksQueued++;
    truckBusy = truckBusy.then(async () => {
      trucksQueued--;
      if (document.hidden) return;
      const myKey = key;
      const el = mk('truck', truckSvg(sup), '104%', '0.5%');
      const rm = reducedMotion();
      try {
        if (!rm) await el.animate([{ left: '104%' }, { left: '72%' }], { duration: 1600, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' }).finished;
        else el.style.left = '72%';
        if (myKey !== key) return;
        bubble(el, `📦 +${units} шт · −${-op.cash}&nbsp;₽`, 'ok big');
        if (!rm) {
          for (let i = 0; i < Math.min(4, op.items.length + 1); i++) {
            const box = mk('box', '📦', '76%', '9%');
            box.animate([{ left: '76%', bottom: '9%' }, { left: '63%', bottom: '24%' }, { left: '52%', bottom: '10%', opacity: 0.2 }], { duration: 700, easing: 'ease-in-out', fill: 'forwards' }).finished.then(() => box.remove());
            await sleep(220);
          }
        }
        await sleep(rm ? 1200 : 900);
        if (!rm) await el.animate([{ left: '72%' }, { left: '-24%' }], { duration: 1700, easing: 'ease-in', fill: 'forwards' }).finished;
      } catch { /* прервано */ } finally { el.remove(); }
    });
  }

  // Анимировать новые операции текущего магазина (при большой скорости показываем выборочно).
  function onOps(ops, g, shop, speedFactor = 1) {
    const isKiosk = shop.format === 'kiosk';
    let saleSum = 0, shown = 0;
    for (const o of ops) {
      if (o.shopId !== shop.id) continue;
      if (o.type === 'sale') {
        saleSum += o.cash;
        if (shown++ < 3 / speedFactor + 1) customer('sale', { emoji: PRODUCT[o.items[0].productId].emoji, qty: o.items[0].qty, sum: o.cash }, isKiosk);
      } else if (o.type === 'lost' && o.source === 'customer') {
        if (!ops.some(x => x.type === 'sale' && x.t === o.t && x.shopId === o.shopId && x.id === o.id - 1)) customer('lost', { emoji: PRODUCT[o.items[0].productId].emoji }, isKiosk);
      } else if (o.type === 'delivery') {
        truck(o, g, shop);
      } else if (o.cash < 0 && ['rent', 'salary', 'withdraw', 'upgrade', 'open_shop', 'cash_out'].includes(o.type)) {
        floatText(rub(o.cash), 'neg');
      } else if (o.cash > 0 && ['invest', 'cash_in'].includes(o.type)) {
        floatText('+' + rub(o.cash), 'pos');
      }
    }
    if (saleSum > 0) floatText('+' + rub(saleSum), 'pos');
  }
  function onFx(events, g, shop) {
    for (const e of events) {
      if (e.kind === 'refused' && e.shopId === shop.id) customer('refused', { emoji: PRODUCT[e.productId].emoji }, shop.format === 'kiosk');
    }
  }
  return { render, update, onOps, onFx, reset() { key = ''; } };
}

