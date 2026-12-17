// Форматирование и мелкие утилиты интерфейса.
import { dayOf, clock, weekday, PRODUCT, OP_TYPES } from './engine.js';

const nf = new Intl.NumberFormat('ru-RU');
export const num = n => nf.format(Math.round(n)).replace(/ /g, ' ');
export const rub = n => (n < 0 ? '−' : '') + num(Math.abs(n)) + ' ₽';
export const signedRub = n => (n > 0 ? '+' : n < 0 ? '−' : '±') + num(Math.abs(n)) + ' ₽';
export const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '±') + num(Math.abs(n));
export const pct = x => Math.round(x * 100) + '%';
export const dec = (x, d = 1) => (Math.round(x * 10 ** d) / 10 ** d).toLocaleString('ru-RU');

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}
export const dayTime = t => `д.${dayOf(t) + 1} ${clock(t)}`;
export const dayLabel = d => `День ${d + 1} · ${weekday(d)}`;
export const prod = id => PRODUCT[id];
export const itemsShort = items => items.map(i => `${PRODUCT[i.productId].emoji}×${i.qty}`).join(' ');
export const opLabel = type => OP_TYPES[type]?.label || type;
export const opIcon = type => OP_TYPES[type]?.icon || '•';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
// Обновить содержимое, только если HTML изменился; сохранить фокус и раскрытые <details>.
export function setHtml(el, html) {
  if (el._html === html) return;
  const act = document.activeElement;
  let sel = null;
  if (act && act !== el && el.contains(act)) {
    const attrs = [...act.attributes].filter(a => a.name.startsWith('data-'));
    if (attrs.length) sel = act.tagName.toLowerCase() + attrs.map(a => `[${a.name}="${CSS.escape(a.value)}"]`).join('');
  }
  const open = [...el.querySelectorAll('details')].map(d => d.open);
  el.innerHTML = html;
  el._html = html;
  el.querySelectorAll('details').forEach((d, i) => { if (open[i]) d.open = true; });
  if (sel) el.querySelector(sel)?.focus();
}
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
