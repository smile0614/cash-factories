// Виртуальная таблица: в DOM только видимые строки (+запас), поэтому 50 000+ операций листаются плавно.
// Высота строки фиксирована (на узком экране — своя), прокрутка — нативная.
export function createVTable(root, { head, row, rowHeight, onOpen, empty = 'Нет данных' }) {
  root.classList.add('vt');
  root.innerHTML = `<div class="vt-head" role="row">${head}</div>
    <div class="vt-body" tabindex="0" role="rowgroup" aria-label="Строки таблицы. Стрелки — выбор строки, Enter — открыть">
      <div class="vt-spacer"><div class="vt-rows"></div></div>
      <p class="vt-empty empty-state" hidden></p>
    </div>`;
  root.setAttribute('role', 'table');
  const body = root.querySelector('.vt-body');
  const spacer = root.querySelector('.vt-spacer');
  const rowsEl = root.querySelector('.vt-rows');
  const emptyEl = root.querySelector('.vt-empty');
  let data = [], rh = rowHeight(), raf = 0, active = -1;

  function draw() {
    raf = 0;
    rh = rowHeight();
    spacer.style.height = data.length * rh + 'px';
    const top = body.scrollTop, h = body.clientHeight || 480;
    const from = Math.max(0, Math.floor(top / rh) - 8);
    const to = Math.min(data.length, Math.ceil((top + h) / rh) + 8);
    rowsEl.style.transform = `translateY(${from * rh}px)`;
    let html = '';
    for (let i = from; i < to; i++) html += `<div class="vt-row${i === active ? ' active' : ''}" role="row" data-i="${i}" style="height:${rh}px">${row(data[i], i)}</div>`;
    rowsEl.innerHTML = html;
  }
  const schedule = () => { if (!raf) raf = requestAnimationFrame(draw); };
  body.addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule);
  body.addEventListener('click', e => {
    const r = e.target.closest('.vt-row');
    if (!r) return;
    active = +r.dataset.i;
    onOpen?.(data[active]);
    schedule();
  });
  body.addEventListener('keydown', e => {
    if (!data.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      active = Math.max(0, Math.min(data.length - 1, active + (e.key === 'ArrowDown' ? 1 : -1)));
      const y = active * rh;
      if (y < body.scrollTop) body.scrollTop = y;
      else if (y + rh > body.scrollTop + body.clientHeight) body.scrollTop = y + rh - body.clientHeight;
      schedule();
      e.preventDefault();
    } else if (e.key === 'Enter' && active >= 0) { onOpen?.(data[active]); e.preventDefault(); }
  });
  return {
    setData(arr, { keepScroll = true, emptyText } = {}) {
      data = arr;
      if (!keepScroll) { body.scrollTop = 0; active = -1; }
      emptyEl.hidden = data.length > 0;
      emptyEl.textContent = emptyText || empty;
      draw();
    },
    get length() { return data.length; },
  };
}
