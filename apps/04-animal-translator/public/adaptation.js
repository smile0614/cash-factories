// Вкладка «Адаптация»: собранные сигналы, параметры против исходных, журнал изменений, добавление источника, сброс.
import { api } from './api.js';
import { esc, pct, num, signed, $, $$, evBadge, fmtDate, toast, confirmDialog, citeShort } from './util.js';

export function createAdaptation({ boot, onChanged }) {
  const panel = $('#panel-adapt');
  const speciesById = Object.fromEntries(boot.species.map(s => [s.id, s]));
  const ctxById = Object.fromEntries(boot.contexts.map(c => [c.id, c]));
  let showAll = false;
  let data = null;
  let formState = { ruleId: '', doi: '', claim: '', status: null };

  const A = boot.params.adaptation;

  function rangeViz(value, min, max, def) {
    const pos = v => ((v - min) / (max - min)) * 100;
    return `<div class="range" aria-hidden="true"><div class="def" style="left:${pos(def)}%"></div><div class="cur" style="left:${pos(value)}%"></div></div>`;
  }

  function paramsTable(rules) {
    const rows = rules.filter(r => showAll || r.changed);
    if (!rows.length) return `<p class="muted">Все параметры сейчас равны исходным. Оставьте отзыв к трактовке или добавьте источник — изменения появятся здесь.</p>`;
    return `<div style="overflow-x:auto"><table class="params"><thead><tr><th>Правило</th><th>Вес (исх. 1.00)</th><th>Поправки контекста (исх. 0)</th><th>Бонус источников (исх. 0)</th><th>Отзывы</th></tr></thead><tbody>
      ${rows.map(r => `<tr>
        <td><b>${esc(speciesById[r.species]?.emoji)} ${esc(r.title)}</b><br><span class="mono muted">${esc(r.id)}</span><br>${evBadge(r.evidence)} <span class="small muted">потолок ${pct(r.cap)}</span></td>
        <td><span class="${r.weight > 1 ? 'delta up' : r.weight < 1 ? 'delta down' : ''}">${num(r.weight)}</span>${r.weight !== 1 ? ` <span class="small muted">(${signed(r.weight - 1)})</span>` : ''}${rangeViz(r.weight, A.weightMin, A.weightMax, 1)}<span class="small muted">${A.weightMin}–${A.weightMax}</span></td>
        <td>${r.ctx.length ? r.ctx.map(c => `<div class="small"><span class="${c.adj > 0 ? 'delta up' : 'delta down'}">${signed(c.adj)}</span> ${esc(c.label)}</div>`).join('') : '<span class="muted">—</span>'}</td>
        <td>${r.sourceBonus ? `<span class="delta up">+${num(r.sourceBonus)}</span>` : '<span class="muted">0</span>'}
          ${r.userSources.map(s => `<div class="small">${esc(citeShort(s))} <button type="button" class="btn small ghost" data-unlink="${esc(r.id)}|${esc(s.id)}" title="Отвязать источник">✕</button></div>`).join('')}</td>
        <td class="small">👍 ${r.feedback.fit} · 👎 ${r.feedback.misfit}</td>
      </tr>`).join('')}
    </tbody></table></div>`;
  }

  function logList(log) {
    if (!log.length) return '<p class="muted">Журнал пуст.</p>';
    return `<ol class="timeline">${log.map(l => `<li class="${esc(l.kind)}"><time datetime="${esc(l.at)}">${esc(fmtDate(l.at))}</time>
      ${l.ruleId ? `<b class="mono">${esc(l.ruleId)}</b>${l.contextId ? ` · ${esc(ctxById[l.contextId]?.label || l.contextId)}` : ''}<br>` : ''}
      ${l.param ? `<span class="mono">${esc(l.param)}: ${num(l.before)} → ${num(l.after)}</span><br>` : ''}
      ${esc(l.reason)}</li>`).join('')}</ol>`;
  }

  function ruleOptions() {
    return boot.species.map(s => `<optgroup label="${esc(s.emoji)} ${esc(s.name)}">${(data?.rules || []).filter(r => r.species === s.id).map(r =>
      `<option value="${esc(r.id)}" ${formState.ruleId === r.id ? 'selected' : ''}>${esc(r.title)}</option>`).join('')}</optgroup>`).join('');
  }

  function render() {
    if (!data) { panel.innerHTML = '<div class="sheet"><div class="skeleton"></div><div class="skeleton" style="width:70%"></div></div>'; return; }
    const s = data.summary;
    const changed = data.rules.filter(r => r.changed).length;
    panel.innerHTML = `
      <div class="stats">
        <div class="stat"><div class="n">${s.feedback.total}</div><div class="l">отзывов (👍 ${s.feedback.fit} · 👎 ${s.feedback.misfit})${s.feedback.archived ? `, в архиве ${s.feedback.archived}` : ''}</div></div>
        <div class="stat"><div class="n">${s.userSources}</div><div class="l">добавленных источников</div></div>
        <div class="stat"><div class="n">${changed}</div><div class="l">правил с изменёнными параметрами из ${data.rules.length}</div></div>
        <div class="stat"><div class="n">${s.queries.total}</div><div class="l">запросов, из них «недостаточно данных»: ${s.queries.insufficient}</div></div>
      </div>
      <div class="two-col">
        <div>
          <section class="sheet" style="margin-bottom:18px" aria-labelledby="h-params">
            <div class="step-head"><h2 id="h-params" style="font-size:20px">Параметры: сейчас и по умолчанию</h2>
              <label class="small" style="font-family:var(--sans)"><input type="checkbox" id="show-all" ${showAll ? 'checked' : ''}> показать все правила</label></div>
            ${paramsTable(data.rules)}
          </section>
          <section class="sheet" aria-labelledby="h-log">
            <div class="step-head"><h2 id="h-log" style="font-size:20px">Что изменило поведение системы</h2><span class="note">журнал: до → после и причина</span></div>
            ${logList(data.log)}
          </section>
        </div>
        <div>
          <section class="sheet rules-box" style="margin-bottom:18px" aria-labelledby="h-rules">
            <h2 id="h-rules" style="font-size:20px;margin-top:0">Как работает адаптация</h2>
            <p><b>Сигналы:</b> отзывы «подходит / не подходит» к конкретной трактовке в описанной ситуации и новые источники, проверенные через Crossref.</p>
            <ul>
              <li>«Подходит»: вес правила +${A.fitStep}, поправка для каждого указанного контекста +${A.ctxFitStep}.</li>
              <li>«Не подходит»: вес −${A.misfitStep}, поправка контекста −${A.ctxMisfitStep} (осторожнее усиливаем, чем ослабляем).</li>
              <li>Вес в пределах ${A.weightMin}–${A.weightMax}, поправка контекста ±${A.ctxMax}.</li>
              <li>Источник, найденный в Crossref и упоминающий вид: +${A.sourceBonusStep} к поддержке правила, суммарно не больше +${A.sourceBonusMax}.</li>
              <li><b>Не меняется никогда:</b> уровень доказательности и его потолок уверенности (сильные ${pct(boot.params.evidence.strong.cap)}, умеренные ${pct(boot.params.evidence.moderate.cap)}, слабые ${pct(boot.params.evidence.weak.cap)}). Отзывы не превращают предположение в факт.</li>
            </ul>
            <p class="small muted">Состояние хранится в SQLite: <span class="mono">${esc(data.storage.file)}</span></p>
          </section>

          <section class="sheet" style="margin-bottom:18px" aria-labelledby="h-add">
            <h2 id="h-add" style="font-size:20px;margin-top:0">Добавить проверенный источник</h2>
            <form class="add-source" id="add-source" novalidate>
              <label>Правило, которое подкрепляет источник<select id="f-rule" required><option value="">— выберите —</option>${ruleOptions()}</select></label>
              <label>DOI<input id="f-doi" required placeholder="10.1016/j.cub.2019.08.036" value="${esc(formState.doi)}" autocomplete="off" spellcheck="false"></label>
              <label>Какое утверждение правила подтверждает (своими словами)<textarea id="f-claim" required placeholder="Например: кошки используют хозяина как «безопасную базу» в незнакомой обстановке">${esc(formState.claim)}</textarea></label>
              <div class="actions"><button class="btn" type="submit" id="f-submit">Проверить в Crossref и добавить</button></div>
              <p class="small muted" style="margin:0">DOI проверяется живым запросом к api.crossref.org; сохраняются метаданные Crossref. Если в названии/аннотации нет упоминания вида, источник сохраняется без усиления правила. Для проверки можно взять 10.1016/j.cub.2019.08.036 (Vitale et al., 2019, о привязанности кошек) для любого правила кошки.</p>
              <div id="f-status" aria-live="polite">${formState.status ? `<div class="form-status ${formState.status.kind}">${formState.status.html}</div>` : ''}</div>
            </form>
          </section>

          <section class="sheet" style="margin-bottom:18px" aria-labelledby="h-reset">
            <h2 id="h-reset" style="font-size:20px;margin-top:0">Сброс</h2>
            <p class="small">«Сбросить адаптацию» возвращает веса, поправки и источники к исходной базе. История отзывов уходит в архив, журнал сохраняется — видно, что было до сброса. «Полный сброс» удаляет и историю.</p>
            <div class="actions"><button class="btn danger" type="button" id="reset-weights">Сбросить адаптацию</button><button class="btn ghost" type="button" id="reset-all">Полный сброс с историей</button></div>
          </section>

          <section class="sheet" aria-labelledby="h-fb">
            <h2 id="h-fb" style="font-size:20px;margin-top:0">Последние отзывы</h2>
            ${data.feedback.length ? `<ul class="plain">${data.feedback.map(f => `<li class="small" style="${f.archived ? 'opacity:.55' : ''}">${f.verdict === 'fit' ? '👍' : '👎'} <span class="mono">${esc(f.ruleId)}</span> · ${pct(f.confidenceBefore)} → ${pct(f.confidenceAfter)}${f.archived ? ' · в архиве' : ''}<br><span class="muted">${esc((f.contexts || []).map(c => ctxById[c]?.label || c).join(', ') || 'без контекста')} · ${esc(fmtDate(f.at))}</span></li>`).join('')}</ul>` : '<p class="muted small">Отзывов пока нет.</p>'}
          </section>
        </div>
      </div>`;
    bind();
  }

  function bind() {
    $('#show-all').addEventListener('change', e => { showAll = e.target.checked; render(); });
    $$('[data-unlink]', panel).forEach(b => b.addEventListener('click', async () => {
      const [rule, source] = b.dataset.unlink.split('|');
      try { await api.removeSource(rule, source); toast('Источник отвязан, бонус пересчитан'); await load(); onChanged?.(); } catch (e) { toast(e.message); }
    }));
    $('#add-source').addEventListener('submit', async e => {
      e.preventDefault();
      formState = { ruleId: $('#f-rule').value, doi: $('#f-doi').value.trim(), claim: $('#f-claim').value.trim(), status: null };
      const status = $('#f-status');
      if (!formState.ruleId || !formState.doi || formState.claim.length < 10) {
        formState.status = { kind: 'err', html: 'Заполните все поля: правило, DOI и утверждение (не короче 10 символов).' };
        status.innerHTML = `<div class="form-status err">${formState.status.html}</div>`;
        return;
      }
      $('#f-submit').disabled = true;
      status.innerHTML = '<div class="form-status wait">Проверяем DOI в Crossref…</div>';
      try {
        const r = await api.addSource({ ruleId: formState.ruleId, doi: formState.doi, claim: formState.claim });
        formState = { ruleId: formState.ruleId, doi: '', claim: '', status: {
          kind: r.bonus > 0 ? 'ok' : 'wait',
          html: `${esc(r.message)}<br><b>${esc(r.crossref.title)}</b> — ${esc((r.crossref.authors || []).slice(0, 3).map(a => a.split(',')[0]).join(', '))}, ${esc(r.crossref.year)}, <i>${esc(r.crossref.journal)}</i>.<br>Бонус правила: +${num(r.sourceBonus.before)} → +${num(r.sourceBonus.after)} (максимум +${num(r.sourceBonus.max)}). Упоминание вида: ${r.relevance.matched.length ? esc(r.relevance.matched.join(', ')) : 'не найдено'}.`,
        } };
        await load();
        onChanged?.();
      } catch (err) {
        formState.status = { kind: 'err', html: esc(err.message) };
        status.innerHTML = `<div class="form-status err">${formState.status.html}</div>`;
        $('#f-submit').disabled = false;
      }
    });
    $('#reset-weights').addEventListener('click', () => doReset('weights'));
    $('#reset-all').addEventListener('click', () => doReset('all'));
  }

  async function doReset(mode) {
    const ok = await confirmDialog(
      mode === 'all' ? 'Полный сброс?' : 'Сбросить адаптацию?',
      mode === 'all'
        ? 'Будут удалены все изменения весов, пользовательские источники, отзывы, журнал и история запросов. Отменить нельзя.'
        : 'Веса, поправки контекста и пользовательские источники вернутся к исходным. Отзывы останутся в архиве, журнал сохранится.',
    );
    if (!ok) return;
    try {
      const r = await api.reset(mode);
      toast(`Сброшено: весов ${r.counts.weights}, поправок ${r.counts.contextAdj}, источников ${r.counts.userSources}.`);
      formState.status = null;
      await load();
      onChanged?.();
    } catch (e) { toast(`Сброс не удался: ${e.message}`); }
  }

  async function load() {
    try {
      data = await api.adaptation();
      render();
      return data;
    } catch (e) {
      panel.innerHTML = `<div class="error" role="alert"><h3>Не удалось загрузить состояние адаптации</h3><p>${esc(e.message)}</p><button class="btn small" id="ad-retry" type="button">Повторить</button></div>`;
      $('#ad-retry').addEventListener('click', load);
      return null;
    }
  }

  return { load, render };
}
