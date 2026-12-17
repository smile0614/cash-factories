// Мелкие помощники для DOM: экранирование, тосты, сохранение фокуса, FLIP-анимация перестановки.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Число с запятой: 1.5 → «1,5» */
export const num = (v, digits = 1) => String(Math.round(v * 10 ** digits) / 10 ** digits).replace('.', ',');

/** Перерисовать контейнер, сохранив фокус на элементе с тем же data-focus (если он был внутри). */
export function renderInto(el, html) {
  const active = document.activeElement;
  const key = active && el.contains(active) ? active.dataset.focus : null;
  el.innerHTML = html;
  if (key) {
    const next = el.querySelector(`[data-focus="${CSS.escape(key)}"]`);
    if (next) next.focus({ preventScroll: true });
  }
}

/** Всплывающее сообщение (aria-live) с необязательной кнопкой действия, например «Отменить». */
export function toast(message, { action, onAction, timeout = 6000, tone = 'info' } = {}) {
  const host = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = `toast toast--${tone}`;
  el.innerHTML = `<p>${message}</p>`;
  let timer;
  const close = () => { clearTimeout(timer); el.classList.add('toast--out'); setTimeout(() => el.remove(), reducedMotion() ? 0 : 200); };
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast__action';
    b.textContent = action;
    b.addEventListener('click', () => { close(); onAction?.(); });
    el.appendChild(b);
  }
  const x = document.createElement('button');
  x.type = 'button';
  x.className = 'toast__close';
  x.setAttribute('aria-label', 'Закрыть уведомление');
  x.textContent = '×';
  x.addEventListener('click', close);
  el.appendChild(x);
  host.appendChild(el);
  while (host.children.length > 3) host.firstElementChild.remove();
  timer = setTimeout(close, timeout);
  el.addEventListener('mouseenter', () => clearTimeout(timer));
  el.addEventListener('mouseleave', () => { timer = setTimeout(close, 2500); });
  return close;
}

/** FLIP: запомнить позиции элементов [data-id] → после перерисовки плавно переместить их со старых мест. */
export function flipCapture(container) {
  const pos = new Map();
  for (const el of container.querySelectorAll('[data-id]')) pos.set(el.dataset.id, el.getBoundingClientRect().top);
  return pos;
}
export function flipPlay(container, before) {
  if (!before || reducedMotion()) return;
  for (const el of container.querySelectorAll('[data-id]')) {
    const was = before.get(el.dataset.id);
    if (was === undefined) continue;
    const dy = was - el.getBoundingClientRect().top;
    if (Math.abs(dy) < 2) continue;
    el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], { duration: 450, easing: 'cubic-bezier(.2,.7,.2,1)' });
  }
}

/** Встроенное подтверждение без модальных окон: заменяет содержимое host на вопрос с двумя кнопками. */
export function inlineConfirm(host, { text, yes = 'Да', no = 'Отмена', danger = true, onYes, onNo }) {
  host.innerHTML = `<div class="confirm" role="group" aria-label="Подтверждение"><p>${text}</p>
    <div class="confirm__btns"><button type="button" class="btn ${danger ? 'btn--danger' : 'btn--primary'}" data-c="yes">${esc(yes)}</button>
    <button type="button" class="btn btn--ghost" data-c="no">${esc(no)}</button></div></div>`;
  host.hidden = false;
  const done = (fn) => { host.innerHTML = ''; host.hidden = true; fn?.(); };
  host.querySelector('[data-c="yes"]').addEventListener('click', () => done(onYes));
  host.querySelector('[data-c="no"]').addEventListener('click', () => done(onNo));
  host.querySelector('[data-c="no"]').focus();
}
