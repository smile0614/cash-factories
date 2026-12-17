// Точка входа: загрузка справочников, вкладки, связка модулей.
import { api } from './api.js';
import { esc, $ } from './util.js';
import { QUILL } from './stamps.js';
import { createTranslator } from './translator.js';
import { createLibrary } from './library.js';
import { createAdaptation } from './adaptation.js';

const TABS = { translate: 'panel-translate', library: 'panel-library', adapt: 'panel-adapt' };
let library, adaptation, translator;

async function refreshBadge() {
  try {
    const a = await api.adaptation();
    const n = a.rules.filter(r => r.changed).length;
    const badge = $('#adapt-badge');
    badge.hidden = n === 0;
    badge.textContent = n;
    badge.title = `${n} правил с изменёнными параметрами`;
  } catch { /* бейдж не критичен */ }
}

function selectTab(name, { focus = false, push = true } = {}) {
  if (!TABS[name]) name = 'translate';
  for (const [key, panelId] of Object.entries(TABS)) {
    const tab = $(`#tab-${key}`);
    const on = key === name;
    tab.setAttribute('aria-selected', on);
    tab.tabIndex = on ? 0 : -1;
    $(`#${panelId}`).hidden = !on;
    if (on && focus) tab.focus();
  }
  if (push) history.replaceState(null, '', name === 'translate' ? location.pathname : `#${name}`);
  if (name === 'library') library.render();
  if (name === 'adapt') adaptation.load();
}

function bindTabs() {
  const order = Object.keys(TABS);
  for (const key of order) {
    const tab = $(`#tab-${key}`);
    tab.addEventListener('click', () => selectTab(key));
    tab.addEventListener('keydown', e => {
      const i = order.indexOf(key);
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        selectTab(order[(i + (e.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length], { focus: true });
      }
    });
  }
  window.addEventListener('hashchange', () => selectTab(location.hash.slice(1) || 'translate', { push: false }));
}

async function init() {
  const sheet = $('#panel-translate .sheet');
  const original = sheet.innerHTML;
  sheet.innerHTML = `<div class="loading">${QUILL}<span>Открываем полевой дневник…</span></div>`;
  let boot;
  try {
    boot = await api.bootstrap();
  } catch (e) {
    sheet.innerHTML = `<div class="error" role="alert"><h3>Не удалось загрузить базу знаний</h3><p>${esc(e.message)}</p><button class="btn small" type="button" id="boot-retry">Повторить</button></div>`;
    $('#boot-retry').addEventListener('click', () => { sheet.innerHTML = original; init(); });
    return;
  }
  sheet.innerHTML = original;
  const onAdaptationChanged = () => { refreshBadge(); };
  translator = createTranslator({ boot, onAdaptationChanged });
  library = createLibrary({ boot });
  adaptation = createAdaptation({ boot, onChanged: () => { refreshBadge(); translator.rerun(); } });
  translator.mount();
  bindTabs();
  selectTab(location.hash.slice(1) || 'translate', { push: false });
  refreshBadge();
}

init();
