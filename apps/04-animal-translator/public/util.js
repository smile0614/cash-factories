// Общие помощники интерфейса.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const pct = x => `${Math.round((x ?? 0) * 100)}%`;
export const num = (x, d = 2) => (x == null ? '—' : Number(x).toFixed(d));
export const signed = (x, d = 2) => (x > 0 ? '+' : x < 0 ? '−' : '±') + Math.abs(x).toFixed(d);
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export const EVIDENCE = {
  strong: { label: 'сильные данные' },
  moderate: { label: 'умеренные данные' },
  weak: { label: 'слабые данные' },
};

export function evBadge(level) {
  return `<span class="ev ${esc(level)}" title="Уровень доказательности задаётся вручную по источникам и не меняется от отзывов">${esc(EVIDENCE[level]?.label || level)}</span>`;
}

/** Полоса уверенности с отметкой потолка уровня доказательности. */
export function meterBar(value, cap, level, thin = false) {
  return `<div class="bar${thin ? ' thin' : ''}" role="img" aria-label="Уверенность ${pct(value)} из максимально возможных ${pct(cap)}">
    <div class="fill ${esc(level)}" style="width:${Math.min(100, value * 100)}%"></div>
    <div class="cap" style="left:${cap * 100}%" data-label="${thin ? '' : 'потолок ' + pct(cap)}"></div>
  </div>`;
}

let toastTimer;
export function toast(msg, ms = 4500) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

/** Модальное подтверждение на <dialog>. */
export function confirmDialog(title, text, okLabel = 'Сбросить') {
  const dlg = $('#confirm');
  $('#confirm-title').textContent = title;
  $('#confirm-text').textContent = text;
  $('#confirm-yes').textContent = okLabel;
  return new Promise(resolve => {
    const done = v => { dlg.close(); cleanup(); resolve(v); };
    const yes = () => done(true);
    const no = () => done(false);
    const onCancel = e => { e.preventDefault(); done(false); };
    const cleanup = () => {
      $('#confirm-yes').removeEventListener('click', yes);
      $('#confirm-no').removeEventListener('click', no);
      dlg.removeEventListener('cancel', onCancel);
    };
    $('#confirm-yes').addEventListener('click', yes);
    $('#confirm-no').addEventListener('click', no);
    dlg.addEventListener('cancel', onCancel);
    if (typeof dlg.showModal === 'function') dlg.showModal(); else resolve(window.confirm(`${title}\n\n${text}`));
  });
}

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

/** Короткая библиографическая ссылка. */
export function citeShort(s) {
  const fam = a => String(a || '').split(',')[0];
  const au = s.authors || [];
  const who = au.length === 0 ? '—' : au.length === 1 ? fam(au[0]) : au.length === 2 ? `${fam(au[0])} & ${fam(au[1])}` : `${fam(au[0])} et al.`;
  return `${who}, ${s.year}`;
}

export function citeFull(s) {
  const vol = [s.volume, s.issue ? `(${s.issue})` : ''].join('');
  return `${(s.authors || []).map(a => String(a).split(',')[0]).join(', ')} (${s.year}). <i>${esc(s.journal)}</i>${vol ? ` ${esc(vol)}` : ''}${s.pages ? `: ${esc(s.pages)}` : ''}`;
}
