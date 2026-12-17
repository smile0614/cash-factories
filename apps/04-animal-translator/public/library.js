// Вкладка «База знаний и источники»: правила вида, словарь признаков, все источники с проверкой Crossref.
import { api } from './api.js';
import { esc, pct, num, signed, $, $$, evBadge, citeShort, citeFull, fmtDate } from './util.js';
import { speciesStamp } from './stamps.js';

export function createLibrary({ boot }) {
  const panel = $('#panel-library');
  const speciesById = Object.fromEntries(boot.species.map(s => [s.id, s]));
  const ctxById = Object.fromEntries(boot.contexts.map(c => [c.id, c]));
  const label = id => boot.featureLabels[id] || id;
  let current = boot.species[0].id;
  let view = 'rules';

  function header() {
    const v = boot.verification;
    return `
      ${v ? `<div class="verify-banner"><span class="verified">✓ Crossref</span><span>Проверено скриптом <span class="mono">scripts/verify-sources.js</span>: <b>${v.ok} из ${v.total}</b> DOI совпадают с Crossref по названию, году, автору и журналу (${esc(fmtDate(v.checkedAt))}).${v.failed ? ` Расхождений: ${v.failed}.` : ''}</span></div>` : ''}
      <div class="lib-head">
        <div class="seg" role="group" aria-label="Вид">${boot.species.map(s => `<button type="button" aria-pressed="${s.id === current}" data-sp="${esc(s.id)}">${esc(s.emoji)} ${esc(s.name)}</button>`).join('')}</div>
        <div class="seg" role="group" aria-label="Раздел">
          <button type="button" aria-pressed="${view === 'rules'}" data-view="rules">Правила</button>
          <button type="button" aria-pressed="${view === 'vocab'}" data-view="vocab">Словарь признаков</button>
          <button type="button" aria-pressed="${view === 'sources'}" data-view="sources">Источники</button>
        </div>
      </div>`;
  }

  function ruleCard(r) {
    const ctx = Object.entries(r.contexts || {}).map(([c, f]) => `${esc(ctxById[c]?.label || c)} ×${num(f)}`).join('; ') || '—';
    const a = r.adaptation;
    const changed = a.weight !== 1 || a.sourceBonus || Object.values(a.ctx).some(v => v);
    return `<article class="rule-card">
      <header><div><h3>${esc(r.title)}</h3><span class="rid">${esc(r.id)}</span></div>${evBadge(r.evidence)}</header>
      <p style="margin:8px 0">${esc(r.meaning)}</p>
      ${r.phrase ? `<p class="small muted" style="margin:0">Условный «перевод»: «${esc(r.phrase)}»</p>` : ''}
      <div class="rule-meta">
        <div><b>Ключевые признаки${r.minKeys > 1 ? ` (минимум ${r.minKeys})` : ' (любой)'}</b>${r.key.map(k => esc(label(k))).join(', ')}</div>
        <div><b>Подкрепляющие</b>${r.supporting.map(k => esc(label(k))).join(', ') || '—'}</div>
        <div><b>Противоречащие</b>${r.contra.map(k => esc(label(k))).join(', ') || '—'}</div>
        <div><b>Множители контекста</b>${ctx}</div>
        <div><b>Потолок уверенности</b>${pct(r.cap)}</div>
        <div><b>Адаптация</b>${changed ? `<span class="adapt-note">вес ${num(a.weight)}; бонус источников +${num(a.sourceBonus)}; ${Object.entries(a.ctx).filter(([, v]) => v).map(([c, v]) => `${esc(ctxById[c]?.label || c)} ${signed(v)}`).join(', ') || 'поправок контекста нет'}</span>` : 'исходные значения'}</div>
      </div>
      ${r.caveat ? `<div class="caveat">${esc(r.caveat)}</div>` : ''}
      <details><summary class="small" style="cursor:pointer;color:var(--blue)">Источники (${r.sources.length})</summary>
        <ul class="plain" style="margin-top:8px">${r.sources.map(s => `<li class="small"><b>${esc(citeShort(s))}</b>${s.linkOrigin === 'user' ? ' <span class="verified user">пользователь</span>' : ''} — ${esc(s.claim)} <a class="doi" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">doi:${esc(s.doi)}</a><br><span class="muted">Ограничения: ${esc(s.limitations)}</span></li>`).join('')}</ul>
      </details>
    </article>`;
  }

  async function render() {
    panel.innerHTML = header() + `<div id="lib-body"><div class="skeleton"></div><div class="skeleton" style="width:80%"></div></div>`;
    bind();
    const body = $('#lib-body');
    const sp = speciesById[current];
    try {
      if (view === 'rules') {
        const kn = await api.knowledge(current);
        body.innerHTML = `<div class="sheet" style="margin-bottom:16px;display:grid;grid-template-columns:auto 1fr;gap:16px;align-items:center">${speciesStamp(sp)}<div><h2 style="margin:0">${esc(sp.name)} <i class="muted" style="font-weight:400">${esc(sp.latin)}</i></h2><p style="margin:4px 0 0" class="muted">${esc(sp.about)}</p></div></div>`
          + kn.rules.map(ruleCard).join('');
      } else if (view === 'vocab') {
        const kn = await api.knowledge(current);
        body.innerHTML = `<div class="sheet"><p class="small muted" style="margin-top:0">Признаки, которые распознаются для вида «${esc(sp.name)}» (выбором или в тексте). Признак другого вида в описании даёт сообщение «нет данных для этого вида», а не случайную трактовку.</p>
          <table class="vocab-table"><thead><tr><th>Признак</th><th>Группа</th><th>Используется в правилах</th></tr></thead><tbody>
          ${kn.features.map(f => `<tr><td>${esc(f.label)} <span class="mono muted">${esc(f.id)}</span></td><td>${esc(sp.groups[f.group] || f.group)}</td><td>${f.usedBy.length ? f.usedBy.map(esc).join(', ') : '<span class="muted">ни в одном — распознаётся, но трактовки нет</span>'}</td></tr>`).join('')}
          </tbody></table></div>`;
      } else {
        const list = await api.sources(current);
        body.innerHTML = `<div class="src-list">${list.map(s => `<article class="src">
            <div style="display:flex;justify-content:space-between;gap:8px"><span class="cite">${esc(citeShort(s))} · ${esc(s.type || '')}</span><span class="verified${s.origin === 'user' ? ' user' : ''}">${s.origin === 'user' ? 'добавлено пользователем' : '✓ Crossref ' + esc(s.verifiedAt || '')}</span></div>
            <div class="title">${esc(s.title)}</div><div class="cite">${citeFull(s)}</div>
            <a class="doi" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">doi:${esc(s.doi)}</a>
            ${s.summary ? `<div class="claim"><b>Что показано</b>${esc(s.summary)}</div>` : ''}
            <div class="lim"><b>Ограничения</b>${esc(s.limitations)}</div>
            <div class="for">Используется в: ${s.rules.map(r => esc(r.title)).join('; ') || '—'}</div>
          </article>`).join('')}</div>`;
      }
    } catch (e) {
      body.innerHTML = `<div class="error" role="alert"><h3>Не удалось загрузить базу знаний</h3><p>${esc(e.message)}</p><button class="btn small" id="lib-retry" type="button">Повторить</button></div>`;
      $('#lib-retry').addEventListener('click', render);
    }
  }

  function bind() {
    $$('[data-sp]', panel).forEach(b => b.addEventListener('click', () => { current = b.dataset.sp; render(); }));
    $$('[data-view]', panel).forEach(b => b.addEventListener('click', () => { view = b.dataset.view; render(); }));
  }

  return { render, setSpecies: id => { current = id; } };
}
