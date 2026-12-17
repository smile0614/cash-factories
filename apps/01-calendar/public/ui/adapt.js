// Плитка «Адаптация»: какие сигналы собраны, текущие веса против начальных, их влияние на порядок, сброс.
import { learnWeights, describeSignalEffect, formatValue, DEFAULT_PARAMS, PARAM_INFO } from '../lib/ranking.js';
import { topicLabel } from '../lib/topics.js';
import { pad } from '../lib/dates.js';
import { $, esc, toast, inlineConfirm, num } from './dom.js';

const when = (ts) => { const d = new Date(ts); return `${d.getDate()}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const ICON = { up: '👍', down: '👎', open: '↗' };
const TYPE = { up: 'интересно', down: 'не интересно', open: 'переход по ссылке' };

export function init(ctx) {
  const body = $('#adapt-body');
  body.addEventListener('change', (e) => {
    if (e.target.id !== 'ad-on') return;
    const on = e.target.checked;
    ctx.news?.snapshot?.();
    ctx.commit(s => { s.news.adaptive = on; }, ['adapt']);
    ctx.news?.recompute?.(on ? 'адаптация включена' : 'адаптация выключена — учитываются только профиль и свежесть');
    $('#ad-on')?.focus();
  });
  body.addEventListener('click', (e) => {
    const rm = e.target.closest('button[data-rm]');
    if (rm) {
      const id = rm.dataset.rm;
      const sig = ctx.state.news.signals.find(s => s.id === id);
      ctx.news?.snapshot?.();
      ctx.commit(s => { s.news.signals = s.news.signals.filter(x => x.id !== id); }, ['adapt']);
      ctx.news?.recompute?.(`из журнала убран сигнал «${TYPE[sig?.type] || ''}»`, sig ? describeSignalEffect(sig).map(x => `${x} (отменено)`) : []);
      $('#ad-log button[data-rm]')?.focus();
      return;
    }
    if (e.target.closest('#ad-reset')) {
      const n = ctx.state.news.signals.length;
      inlineConfirm($('#ad-confirm'), {
        text: `Сбросить адаптацию? Будут удалены ${n} ${n === 1 ? 'сигнал' : 'сигналов'} и все выученные веса — они вернутся к нулю. Профиль и интересы не изменятся.`,
        yes: 'Сбросить',
        onYes: () => {
          const backup = { signals: ctx.state.news.signals, adaptive: ctx.state.news.adaptive };
          ctx.news?.snapshot?.();
          ctx.commit(s => { s.news.signals = []; s.news.adaptive = true; }, ['adapt']);
          ctx.news?.recompute?.('адаптация сброшена — все веса вернулись к начальным (0)');
          toast('Адаптация сброшена.', {
            action: 'Отменить',
            onAction: () => {
              ctx.news?.snapshot?.();
              ctx.commit(s => { s.news.signals = backup.signals; s.news.adaptive = backup.adaptive; }, ['adapt']);
              ctx.news?.recompute?.('сброс адаптации отменён');
            },
          });
          $('#ad-reset')?.focus();
        },
        onNo: () => $('#ad-reset')?.focus(),
      });
    }
  });
}

function bar(w, lim) {
  const pct = Math.min(1, Math.abs(w) / lim) * 50;
  return `<span class="wbar" aria-hidden="true"><span class="wbar__fill ${w < 0 ? 'is-neg' : ''}" style="${w < 0 ? `right:50%` : `left:50%`};width:${pct}%"></span></span>`;
}

function weightRows(map, lim, { limit = 50, hint = '' } = {}) {
  const rows = Object.entries(map).filter(([, e]) => e.w !== 0 || e.up || e.down).sort((a, b) => Math.abs(b[1].w) - Math.abs(a[1].w)).slice(0, limit);
  if (!rows.length) return `<p class="muted small">Пока все веса равны начальному значению 0.${hint}</p>`;
  return `<table class="wtable">
    <thead><tr><th scope="col">Что</th><th scope="col">Вес <span class="muted">(было 0, предел ±${num(lim)})</span></th><th scope="col">Из-за</th></tr></thead>
    <tbody>${rows.map(([, e]) => `<tr>
      <th scope="row">${esc(e.label)}</th>
      <td><span class="wval ${e.w > 0 ? 'is-pos' : e.w < 0 ? 'is-neg' : ''}">${formatValue(e.w) || '0'}</span>${bar(e.w, lim)}</td>
      <td class="small" title="${esc(e.titles.join('\n'))}">${[e.up ? `👍${e.up}` : '', e.down ? `👎${e.down}` : '', e.open ? `↗${e.open}` : ''].filter(Boolean).join(' ')}</td>
    </tr>`).join('')}</tbody></table>`;
}

function effectHtml(ctx) {
  const r = ctx.news?.rankings?.();
  if (!r) return '<p class="muted small">Новости ещё не загружены — влияние на порядок появится после загрузки.</p>';
  if (!ctx.state.news.signals.length) {
    return '<p class="muted small">Отметок пока нет: порядок определяют только интересы профиля и свежесть. Нажмите «Интересно» или «Не интересно» у любой новости — здесь появится, что изменилось.</p>';
  }
  const posPlain = new Map(r.plain.map((x, i) => [x.id, i]));
  const posLearned = new Map(r.learned.map((x, i) => [x.id, i]));
  const raised = r.learned.slice(0, 10).filter(x => posPlain.get(x.id) >= 10);
  const dropped = r.plain.slice(0, 10).filter(x => posLearned.get(x.id) >= 10);
  const item = (x, from, to) => `<li><span class="pos">№${from + 1} → №${to + 1}</span> ${esc(x.title)} <span class="muted">· ${esc(x.source)}</span></li>`;
  return `<p class="small">${ctx.state.news.adaptive ? '' : '<b>Адаптация выключена</b> — ниже показано, что изменится, если её включить. '}Сравнение первой десятки «только профиль + свежесть» и «с выученными весами»: отличаются <b>${raised.length}</b> из 10.</p>
    ${raised.length ? `<p class="small"><b>Поднялись благодаря отметкам:</b></p><ul class="moves">${raised.slice(0, 4).map(x => item(x, posPlain.get(x.id), posLearned.get(x.id))).join('')}</ul>` : ''}
    ${dropped.length ? `<p class="small"><b>Опустились:</b></p><ul class="moves">${dropped.slice(0, 4).map(x => item(x, posPlain.get(x.id), posLearned.get(x.id))).join('')}</ul>` : ''}`;
}

export function render(ctx) {
  const s = ctx.state;
  const sig = s.news.signals;
  const W = learnWeights(sig);
  const count = (t) => sig.filter(x => x.type === t).length;
  const lastInt = s.news.interestLog[s.news.interestLog.length - 1];
  const p = s.profile;
  const html = `
    <div class="switch">
      <input type="checkbox" id="ad-on" role="switch" ${s.news.adaptive ? 'checked' : ''}>
      <label for="ad-on">Учитывать мои отметки при сортировке</label>
    </div>

    <h3 class="ad-h">Собранные сигналы</h3>
    <ul class="ad-signals">
      <li><b>${count('up')}</b><span>👍 «интересно»</span></li>
      <li><b>${count('down')}</b><span>👎 «не интересно»</span></li>
      <li><b>${count('open')}</b><span>↗ переходов</span></li>
      <li><b>${s.news.interestLog.length}</b><span>изменений профиля</span></li>
    </ul>

    <h3 class="ad-h">Параметры: сейчас и по умолчанию</h3>
    <table class="wtable wtable--params">
      <tbody>
        <tr><th scope="row">Интересы</th><td>${p.interests.length ? p.interests.map(topicLabel).join(', ') : '<span class="muted">не выбраны</span>'}</td><td class="small muted">по умолч.: нет${lastInt ? ` · изм. ${when(lastInt.at)}` : ''}</td></tr>
        <tr><th scope="row">Свои слова</th><td>${p.keywords.length ? p.keywords.map(esc).join(', ') : '<span class="muted">нет</span>'}</td><td class="small muted">по умолч.: нет</td></tr>
        <tr><th scope="row">Город</th><td>${p.city ? esc(p.city) : '<span class="muted">не указан</span>'}</td><td class="small muted">по умолч.: нет</td></tr>
        <tr><th scope="row">Адаптация</th><td>${s.news.adaptive ? 'включена' : 'выключена'}</td><td class="small muted">по умолч.: включена</td></tr>
      </tbody>
    </table>

    <h4 class="ad-h4">Веса тем</h4>
    ${weightRows(W.topics, DEFAULT_PARAMS.topicClamp, { hint: ' Отметьте новость — изменится вес её темы.' })}
    <h4 class="ad-h4">Веса источников</h4>
    ${weightRows(W.sources, DEFAULT_PARAMS.sourceClamp)}
    <h4 class="ad-h4">Веса слов <span class="muted small">(первые 12 по модулю)</span></h4>
    ${weightRows(W.keywords, DEFAULT_PARAMS.keywordClamp, { limit: 12 })}

    <h3 class="ad-h">Что это изменило</h3>
    <div class="ad-effect">${effectHtml(ctx)}</div>

    <h3 class="ad-h">Журнал сигналов</h3>
    <div id="ad-log">${sig.length ? `<ol class="ad-log">${[...sig].reverse().slice(0, 12).map(x => `<li>
        <span class="ad-log__ic" aria-hidden="true">${ICON[x.type]}</span>
        <div><p class="ad-log__t">${esc(x.title)}</p><p class="small muted">${TYPE[x.type]} · ${esc(x.sourceName)} · ${when(x.at)}</p><p class="small">${esc(describeSignalEffect(x).join(' · '))}</p></div>
        <button type="button" class="link-btn" data-rm="${esc(x.id)}" aria-label="Убрать сигнал: ${esc(x.title)}">Убрать</button>
      </li>`).join('')}</ol>${sig.length > 12 ? `<p class="small muted">Показаны последние 12 из ${sig.length}.</p>` : ''}` : '<p class="muted small">Журнал пуст.</p>'}</div>

    <details class="rules">
      <summary>Правила изменения и начальные параметры</summary>
      <ul>
        <li>«Интересно» — вес основной темы +${num(DEFAULT_PARAMS.topicStep)}, дополнительных +${num(DEFAULT_PARAMS.topicStep / 2)}, источника +${num(DEFAULT_PARAMS.sourceStep)}, до ${DEFAULT_PARAMS.keywordsPerMark} значимых слов заголовка +${num(DEFAULT_PARAMS.keywordStep)}. «Не интересно» — то же с минусом, новость скрывается.</li>
        <li>Переход по ссылке — ${num(DEFAULT_PARAMS.openFactor)} от «интересно», один раз на новость.</li>
        <li>Веса ограничены: тема ±${DEFAULT_PARAMS.topicClamp}, источник ±${DEFAULT_PARAMS.sourceClamp}, слово ±${DEFAULT_PARAMS.keywordClamp}. Поэтому одна тема не может вытеснить интересы из профиля (+${DEFAULT_PARAMS.interestPrimary}) навсегда.</li>
        <li>Веса не хранятся отдельно: они каждый раз пересчитываются из журнала. Повторное нажатие той же кнопки снимает отметку, «Убрать» в журнале — удаляет сигнал, сброс — очищает журнал. Журнал хранит последние 400 сигналов.</li>
      </ul>
      <table class="wtable wtable--params"><thead><tr><th scope="col">Начальный параметр</th><th scope="col">Значение</th></tr></thead>
        <tbody>${PARAM_INFO.map(([k, label]) => `<tr><th scope="row">${label}</th><td>${num(DEFAULT_PARAMS[k], 2)}</td></tr>`).join('')}</tbody></table>
    </details>

    <div class="ad-reset">
      <button type="button" class="btn btn--danger" id="ad-reset" ${sig.length || !s.news.adaptive ? '' : 'disabled'}>Сбросить адаптацию</button>
      <span class="small muted">${sig.length ? 'Удалит журнал сигналов и веса.' : 'Сбрасывать пока нечего.'}</span>
    </div>
    <div id="ad-confirm" hidden></div>`;
  const body = $('#adapt-body');
  const hadFocus = document.activeElement?.id;
  body.innerHTML = html;
  if (hadFocus && body.querySelector(`#${hadFocus}`)) body.querySelector(`#${hadFocus}`).focus({ preventScroll: true });
}
