// Вкладка «Расшифровка»: выбор вида → сигнал → контекст → результат с уверенностью, альтернативами и источниками.
import { api } from './api.js';
import { esc, pct, num, signed, $, $$, evBadge, meterBar, toast, debounce, citeShort, citeFull } from './util.js';
import { speciesStamp, QUILL } from './stamps.js';

const STORAGE = 'at04.input';

const EXAMPLES = {
  cat: [
    { label: 'медленное моргание', text: 'Медленно моргает, когда я её глажу', ok: true },
    { label: 'хвост трубой', text: 'Когда я пришёл домой, кошка подбежала с хвостом трубой и трётся о ноги', ok: true },
    { label: 'мурлычет у миски', text: 'Мурлычет и мяукает у миски утром', ok: true },
    { label: '«кошка лает»', text: 'Кошка лает на гостей', ok: false },
  ],
  dog: [
    { label: 'поклон в игре', text: 'Во время игры делает поклон, рычит и виляет хвостом', ok: true },
    { label: '«виноватый вид»', text: 'Пришёл домой, отругал — у неё виноватый вид, хвост поджат, отводит взгляд', ok: true },
    { label: 'одна дома', text: 'Когда оставляем одну дома, воет и царапает дверь', ok: true },
    { label: '«собака мурлычет»', text: 'Собака мурлычет на диване', ok: false },
  ],
  horse: [
    { label: 'угроза у кормушки', text: 'Уши прижаты назад, пытается укусить другую лошадь у кормушки', ok: true },
    { label: 'фырканье', text: 'Фыркает на пастбище, голова опущена', ok: true },
    { label: 'гримаса боли', text: 'После операции: уши напряжены, прищур, ноздри напряжены', ok: true },
    { label: '«лошадь виляет хвостом»', text: 'Лошадь виляет хвостом', ok: false },
  ],
  chicken: [
    { label: 'ястреб', text: 'Петух протяжно закричал, когда пролетел ястреб; куры присели и смотрят вверх', ok: true },
    { label: 'пищевой зов', text: 'Петух зовёт кур к корму: ток-ток-ток, поднимает и роняет зерно', ok: true },
    { label: 'перед кладкой', text: 'Курица протяжно кудахчет у гнезда и ходит туда-сюда', ok: true },
    { label: '«курица мурлычет»', text: 'Курица мурлычет', ok: false },
  ],
};

export function createTranslator({ boot, onAdaptationChanged }) {
  const speciesById = Object.fromEntries(boot.species.map(s => [s.id, s]));
  const ctxById = Object.fromEntries(boot.contexts.map(c => [c.id, c]));
  const label = id => boot.featureLabels[id] || id;
  const P = boot.params;

  const saved = (() => { try { return JSON.parse(localStorage.getItem(STORAGE)) || {}; } catch { return {}; } })();
  const state = {
    species: speciesById[saved.species] ? saved.species : boot.species[0].id,
    selected: new Set(saved.selected || []),
    contexts: new Set(saved.contexts || []),
    text: saved.text || '',
    parsed: null,
    result: null,
    lastRequest: null,
    feedbackNotes: {},
    busy: false,
  };

  {
    const sp = speciesById[state.species];
    state.selected = new Set([...state.selected].filter(f => sp.features.some(x => x.id === f)));
    state.contexts = new Set([...state.contexts].filter(c => sp.contexts.includes(c)));
  }

  const persist = () => localStorage.setItem(STORAGE, JSON.stringify({
    species: state.species, selected: [...state.selected], contexts: [...state.contexts], text: state.text,
  }));

  // ---------- шаг 1 ----------
  function renderSpecies() {
    $('#species').innerHTML = boot.species.map(s => `
      <div class="species-card" style="--sp:${esc(s.color)}">
        <input type="radio" name="species" id="sp-${esc(s.id)}" value="${esc(s.id)}" ${s.id === state.species ? 'checked' : ''}>
        <label for="sp-${esc(s.id)}">
          ${speciesStamp(s)}
          <span><span class="name">${esc(s.name)}</span><br><span class="latin">${esc(s.latin)}</span>
          <span class="counts" style="display:block">${s.ruleCount} правил · ${s.sourceCount} источников</span></span>
        </label>
      </div>`).join('');
    $('#species-about').textContent = speciesById[state.species].about;
    $$('#species input').forEach(inp => inp.addEventListener('change', () => switchSpecies(inp.value)));
  }

  function switchSpecies(id) {
    if (id === state.species) return;
    state.species = id;
    const sp = speciesById[id];
    // Признаки и контексты — свои у каждого вида: чужие снимаем, текст оставляем (его разберём заново).
    state.selected = new Set([...state.selected].filter(f => sp.features.some(x => x.id === f)));
    state.contexts = new Set([...state.contexts].filter(c => sp.contexts.includes(c)));
    $('#species-about').textContent = sp.about;
    persist();
    renderGroups(); renderContexts(); renderExamples();
    parseNow().then(() => { if (state.result) run({ quiet: false }); });
  }

  // ---------- шаг 2 ----------
  function renderGroups() {
    const sp = speciesById[state.species];
    const fromText = new Set((state.parsed?.features || []).map(f => f.id));
    $('#groups').innerHTML = Object.entries(sp.groups).map(([g, title]) => {
      const feats = sp.features.filter(f => f.group === g);
      if (!feats.length) return '';
      return `<fieldset class="group"><legend>${esc(title)}</legend><div class="chips">
        ${feats.map(f => {
          const on = state.selected.has(f.id);
          return `<button type="button" class="chip${!on && fromText.has(f.id) ? ' from-text' : ''}" aria-pressed="${on}" data-feature="${esc(f.id)}">${esc(f.label)}</button>`;
        }).join('')}
      </div></fieldset>`;
    }).join('');
    $$('#groups [data-feature]').forEach(b => b.addEventListener('click', () => {
      const id = b.dataset.feature;
      state.selected.has(id) ? state.selected.delete(id) : state.selected.add(id);
      b.setAttribute('aria-pressed', state.selected.has(id));
      b.classList.toggle('from-text', !state.selected.has(id) && fromText.has(id));
      persist(); updateHint();
    }));
  }

  function renderContexts() {
    const sp = speciesById[state.species];
    const fromText = new Set((state.parsed?.contexts || []).map(c => c.id));
    $('#contexts').innerHTML = sp.contexts.map(id => {
      const c = ctxById[id];
      const on = state.contexts.has(id);
      return `<button type="button" class="chip ctx${!on && fromText.has(id) ? ' from-text' : ''}" aria-pressed="${on}" data-context="${esc(id)}"><span aria-hidden="true">${esc(c.icon)}</span> ${esc(c.label)}</button>`;
    }).join('');
    $$('#contexts [data-context]').forEach(b => b.addEventListener('click', () => {
      const id = b.dataset.context;
      state.contexts.has(id) ? state.contexts.delete(id) : state.contexts.add(id);
      b.setAttribute('aria-pressed', state.contexts.has(id));
      b.classList.toggle('from-text', !state.contexts.has(id) && fromText.has(id));
      persist(); updateHint();
    }));
  }

  function renderExamples() {
    const ex = EXAMPLES[state.species] || [];
    $('#examples').innerHTML = `<span>Примеры:</span>` + ex.map((e, i) =>
      `<button type="button" data-ex="${i}" title="${e.ok ? 'Есть данные' : 'Пример случая без данных'}">${esc(e.label)}${e.ok ? '' : ' (нет данных)'}</button>`).join('');
    $$('#examples [data-ex]').forEach(b => b.addEventListener('click', () => {
      const e = ex[Number(b.dataset.ex)];
      state.text = e.text; state.selected.clear(); state.contexts.clear();
      $('#desc').value = e.text;
      persist(); renderGroups(); renderContexts();
      parseNow().then(() => run());
    }));
  }

  function highlight(text, spans) {
    let out = '', pos = 0;
    const cls = { feature: 'k-feature', context: 'k-context', foreign: 'k-foreign', ignored: 'k-ignored' };
    for (const s of [...spans].sort((a, b) => a.start - b.start)) {
      if (s.start < pos) continue;
      out += esc(text.slice(pos, s.start)) + `<mark class="${cls[s.kind]}">${esc(text.slice(s.start, s.end))}</mark>`;
      pos = s.end;
    }
    return out + esc(text.slice(pos));
  }

  function renderRecognized() {
    const box = $('#recognized');
    const p = state.parsed;
    if (!state.text.trim() || !p) { box.innerHTML = ''; return; }
    const sp = speciesById[state.species];
    const any = p.features.length || p.foreign.length || p.contexts.length || p.ignoredContexts.length || p.hints.length;
    box.innerHTML = `
      <div class="mirror">${highlight(state.text, p.spans)}</div>
      <div class="legend-row"><span><mark class="k-feature">признак</mark></span><span><mark class="k-context">контекст</mark></span><span><mark class="k-foreign">признак другого вида</mark></span><span><mark class="k-ignored">контекст не для этого вида</mark></span></div>
      <div class="tagline">
        ${p.features.map(f => `<span class="tag ok">✓ ${esc(f.label)}</span>`).join('')}
        ${p.contexts.map(c => `<span class="tag ctx">⌂ ${esc(c.label)}</span>`).join('')}
        ${p.foreign.map(f => `<span class="tag foreign" title="Есть в словаре только для: ${esc(f.species.map(s => speciesById[s]?.name).join(', '))}">✗ ${esc(f.label)} — не для вида «${esc(sp.name)}»</span>`).join('')}
        ${p.ignoredContexts.map(c => `<span class="tag hint">контекст «${esc(c.label)}» не используется для этого вида</span>`).join('')}
        ${p.hints.map(h => `<span class="tag hint">упомянуто «${esc(h.word)}», но признак не распознан — уточните или выберите его вручную</span>`).join('')}
        ${any ? '' : '<span class="tag hint">Ничего не распознано. Попробуйте другие слова или выберите признаки вручную.</span>'}
      </div>`;
  }

  async function parseNow() {
    if (!state.text.trim()) { state.parsed = null; renderRecognized(); renderGroups(); renderContexts(); updateHint(); return; }
    const text = state.text, species = state.species;
    try {
      const parsed = await api.parse({ species, text });
      if (text !== state.text || species !== state.species) return; // пришёл ответ на устаревший ввод
      state.parsed = parsed;
    } catch (e) {
      state.parsed = null;
      $('#recognized').innerHTML = `<div class="tag foreign">Не удалось разобрать текст: ${esc(e.message)}</div>`;
      return;
    }
    renderRecognized(); renderGroups(); renderContexts(); updateHint();
  }
  const parseSoon = debounce(parseNow, 300);

  function updateHint() {
    const n = new Set([...state.selected, ...(state.parsed?.features || []).map(f => f.id)]).size;
    const c = new Set([...state.contexts, ...(state.parsed?.contexts || []).map(x => x.id)]).size;
    $('#go-hint').textContent = n === 0
      ? 'Сигнал пока не задан — можно нажать, чтобы увидеть, что известно о виде.'
      : `Признаков: ${n}${c ? `, контекстов: ${c}` : ', контекст не указан'}.`;
  }

  // ---------- запуск и результат ----------
  function request() {
    return { species: state.species, features: [...state.selected], contexts: [...state.contexts], text: state.text };
  }

  async function run({ quiet = false, keepNotes = false } = {}) {
    if (state.busy) return;
    state.busy = true;
    $('#go').disabled = true;
    const req = request();
    if (!keepNotes) state.feedbackNotes = {};
    if (!quiet) {
      $('#result').innerHTML = `<div class="sheet"><div class="loading">${QUILL}<span>Листаем полевой дневник и сверяемся с источниками…</span></div>
        <div class="skeleton" style="width:70%"></div><div class="skeleton" style="width:90%"></div><div class="skeleton" style="width:55%"></div></div>`;
    }
    try {
      const r = await api.interpret(req);
      state.result = r;
      state.lastRequest = req;
      renderResult();
      if (!quiet) $('#result-title')?.focus({ preventScroll: false });
    } catch (e) {
      $('#result').innerHTML = `<div class="error" role="alert"><h3>Не получилось получить трактовку</h3><p>${esc(e.message)}</p>
        <button class="btn small" type="button" id="retry">Повторить</button></div>`;
      $('#retry').addEventListener('click', () => run());
    } finally {
      state.busy = false;
      $('#go').disabled = false;
    }
  }

  function featureOrigin(f) {
    if (f.origin === 'следует') return '<span class="origin">следует из другого признака</span>';
    if (f.origin === 'выбор') return '<span class="origin">выбрано</span>';
    const frag = f.fragments?.length ? ` «${esc(f.fragments.join('… '))}»` : '';
    return `<span class="origin">${f.origin === 'оба' ? 'выбрано и в тексте' : 'из текста'}</span>${frag ? `<span class="muted small">${frag}</span>` : ''}`;
  }

  function signalBox(r) {
    const s = r.signal;
    return `<section class="box signal" aria-labelledby="h-sig"><h3 id="h-sig"><span class="ico" aria-hidden="true">🔎</span> Введённый сигнал</h3>
      ${s.features.length ? `<ul class="plain">${s.features.map(f => `<li>✓ <b>${esc(f.label)}</b> ${featureOrigin(f)}</li>`).join('')}</ul>` : '<p class="small muted">Признаки этого вида не распознаны.</p>'}
      ${s.foreign.length ? `<p class="small" style="margin:10px 0 4px"><b>Не учтено — признаки другого вида:</b></p><ul class="plain">${s.foreign.map(f => `<li class="small">✗ ${esc(f.label)} <span class="muted">(есть только у: ${esc(f.knownFor.join(', '))})</span></li>`).join('')}</ul>` : ''}
      ${s.hints?.length ? `<p class="small muted" style="margin-top:8px">Упомянуто, но не распознано: ${s.hints.map(h => `«${esc(h.word)}»`).join(', ')}</p>` : ''}
    </section>`;
  }

  function contextBox(r) {
    const c = r.context;
    return `<section class="box context" aria-labelledby="h-ctx"><h3 id="h-ctx"><span class="ico" aria-hidden="true">🧭</span> Контекст</h3>
      ${c.items.length ? `<ul class="plain">${c.items.map(x => `<li>${esc(x.icon)} <b>${esc(x.label)}</b></li>`).join('')}</ul>`
        : `<p class="small muted">Не указан. Трактовка менее надёжна: множитель контекста ${num(P.noContextFactor)}.</p>`}
      ${c.ignored.length ? `<p class="small muted" style="margin-top:8px">Не используется для этого вида: ${c.ignored.map(x => esc(x.label)).join(', ')}</p>` : ''}
    </section>`;
  }

  function breakdownTable(x) {
    const b = x.breakdown;
    const L = ids => ids.length ? ids.map(i => esc(label(i))).join(', ') : '—';
    const ctxRows = b.context.missing ? 'не указан' : b.context.items.map(i => `${esc(ctxById[i.id]?.label || i.id)} ×${num(i.factor)}${i.known ? '' : ' (правило о нём молчит)'}`).join('; ');
    const a = b.adaptation;
    const adapted = a.factor !== 1;
    return `<table class="breakdown"><tbody>
      <tr><th scope="row">Ключевые признаки</th><td>${L(b.key.matched)} <span class="muted">из: ${L(b.key.all)}${b.key.minKeys > 1 ? `; нужно минимум ${b.key.minKeys}` : ''}</span></td><td class="num">K = ${num(b.key.score)}</td></tr>
      <tr><th scope="row">Подкрепляющие</th><td>${L(b.supporting.matched)}${b.supporting.missing.length ? ` <span class="muted">· нет: ${L(b.supporting.missing)}</span>` : ''}</td><td class="num">S = ${num(b.supporting.score)}</td></tr>
      <tr><th scope="row">Совпадение</th><td>${P.keyWeight}·K + ${P.supportWeight}·S</td><td class="num">${num(b.base)}</td></tr>
      <tr><th scope="row">Связность</th><td>правило объясняет ${b.coherence.explained} из ${b.coherence.total} признаков${b.coherence.unexplained.length ? ` <span class="muted">(не объясняет: ${L(b.coherence.unexplained)})</span>` : ''}</td><td class="num">×${num(b.coherence.factor)}</td></tr>
      <tr><th scope="row">Противоречия</th><td>${b.contra.matched.length ? L(b.contra.matched) : 'нет'}</td><td class="num">×${num(b.contra.factor)}</td></tr>
      <tr><th scope="row">Контекст</th><td>${ctxRows}</td><td class="num">×${num(b.context.factor)}</td></tr>
      <tr><th scope="row">Доказательность</th><td>${esc(b.evidence.label)}</td><td class="num">×${num(b.evidence.weight)}</td></tr>
      <tr><th scope="row">Адаптация</th><td class="${adapted ? 'adapt-note' : ''}">вес ${num(a.weight)} · поправка контекста ${signed(a.ctxAdj)} · источники +${num(a.sourceBonus)}${adapted ? ' — изменено отзывами/источниками, см. вкладку «Адаптация»' : ' — исходные значения'}</td><td class="num">×${num(a.factor, 3)}</td></tr>
      <tr class="total"><td colspan="2">Итог: ${num(x.raw, 3)}${x.capped ? ` → ограничено потолком «${esc(b.evidence.label)}» ${num(b.evidence.cap)}` : ` (потолок ${num(b.evidence.cap)} не достигнут)`}</td><td class="num">${pct(x.confidence)}</td></tr>
    </tbody></table>`;
  }

  function feedbackBlock(x) {
    const note = state.feedbackNotes[x.ruleId];
    return `<div class="feedback">
      <p>Эта трактовка подходит к тому, что вы наблюдали?</p>
      <div class="actions">
        <button type="button" class="btn small fit" data-fb="fit" data-rule="${esc(x.ruleId)}">👍 Подходит</button>
        <button type="button" class="btn small misfit" data-fb="misfit" data-rule="${esc(x.ruleId)}">👎 Не подходит</button>
      </div>
      ${note ? `<div class="fb-result" role="status">${note}</div>` : ''}
    </div>`;
  }

  function mainBox(r) {
    const x = r.top, rule = x.rule;
    return `<section class="box main" aria-labelledby="h-main">
      <p class="kicker">Наиболее вероятная трактовка · ${evBadge(rule.evidence)}</p>
      <h3 class="verdict-title" id="h-main">${esc(rule.title)}</h3>
      ${rule.phrase ? `<p class="phrase">«${esc(rule.phrase)}»<small>Условный «перевод» — пересказ трактовки человеческими словами, а не слова животного.</small></p>` : ''}
      ${r.ambiguous ? `<div class="ambiguous">⚖️ Трактовки почти равновероятны — добавьте признаки или укажите контекст, чтобы различить их.</div>` : ''}
      <p class="meaning">${esc(rule.meaning)}</p>
      <div class="meter">
        <div class="meter-top"><span>Уверенность: <b>${esc(x.label)}</b></span><strong>${pct(x.confidence)}</strong></div>
        ${meterBar(x.confidence, rule.cap, rule.evidence)}
        <p class="small muted" style="margin:6px 0 0">Это не вероятность «мыслей» животного, а мера того, насколько ваше описание совпадает с условиями исследований, умноженная на силу этих исследований. Выше потолка ${pct(rule.cap)} для «${esc(rule.evidenceLabel)}» уверенность не поднимается.</p>
      </div>
      ${rule.caveat ? `<div class="caveat"><b>Ограничение:</b> ${esc(rule.caveat)}</div>` : ''}
      <details class="why" open><summary>Почему такой ответ: правило <span class="mono">${esc(rule.id)}</span></summary>${breakdownTable(x)}</details>
      ${feedbackBlock(x)}
    </section>`;
  }

  function altsBox(r) {
    const all = [r.top, ...r.alternatives];
    return `<section class="box alts" aria-labelledby="h-alts"><h3 id="h-alts"><span class="ico" aria-hidden="true">⚖️</span> Сравнение трактовок</h3>
      ${r.alternatives.length ? '' : '<p class="small muted">Других трактовок выше порога альтернатив (' + pct(P.altThreshold) + ') нет.</p>'}
      <div class="alt-list">${all.map((x, i) => `
        <div class="alt${i === 0 ? ' is-top' : ''}">
          <span class="rank" aria-hidden="true">${i + 1}</span>
          <div><div class="t">${esc(x.rule.title)}</div><div class="sub">${evBadge(x.rule.evidence)} · ${x.rule.sources.length} ист. · ключ: ${x.breakdown.key.matched.map(k => esc(label(k))).join(', ')}</div></div>
          <div class="meter-cell"><div class="pct">${pct(x.confidence)}</div>${meterBar(x.confidence, x.rule.cap, x.rule.evidence, true)}</div>
          ${i === 0 ? '' : `<details><summary>Подробнее, почему ниже</summary><p class="small">${esc(x.rule.meaning)}</p>
            ${x.rule.caveat ? `<div class="caveat">${esc(x.rule.caveat)}</div>` : ''}${breakdownTable(x)}${feedbackBlock(x)}</details>`}
        </div>`).join('')}
      </div>
    </section>`;
  }

  function sourceCard(s, forRule) {
    const user = s.linkOrigin === 'user' || s.origin === 'user';
    return `<article class="src">
      <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start">
        <span class="cite">${esc(citeShort(s))}</span>
        <span class="verified${user ? ' user' : ''}" title="${user ? 'Добавлено пользователем; метаданные проверены Crossref' : `Метаданные подтверждены Crossref ${esc(s.verifiedAt || '')}`}">${user ? 'добавлено пользователем' : '✓ Crossref'}</span>
      </div>
      <div class="title">${esc(s.title)}</div>
      <div class="cite">${citeFull(s)}</div>
      <a class="doi" href="${esc(s.url || 'https://doi.org/' + s.doi)}" target="_blank" rel="noopener noreferrer">doi:${esc(s.doi)}</a>
      <div class="claim"><b>Что подтверждает</b>${esc(s.claim)}</div>
      ${s.summary ? `<div class="lim"><b>Что показано</b>${esc(s.summary)}</div>` : ''}
      <div class="lim" style="margin-top:6px"><b>Ограничения</b>${esc(s.limitations)}</div>
      ${user && s.note ? `<div class="for">Проверка вида: ${esc(s.note)}</div>` : ''}
      ${forRule ? `<div class="for">для трактовки: ${esc(forRule)}</div>` : ''}
    </article>`;
  }

  function sourcesBox(r) {
    const list = [r.top, ...r.alternatives];
    return `<section class="box sources" aria-labelledby="h-src"><h3 id="h-src"><span class="ico" aria-hidden="true">📚</span> Найденные источники</h3>
      ${list.map((x, i) => `
        <h4 style="margin:${i ? 18 : 4}px 0 8px;font-size:15px">${i === 0 ? 'Основная трактовка' : 'Альтернатива'}: ${esc(x.rule.title)}</h4>
        <div class="src-list">${x.rule.sources.map(s => sourceCard(s)).join('')}</div>`).join('')}
    </section>`;
  }

  function insufficientView(r) {
    const sp = speciesById[r.species.id];
    const weak = r.weak?.length ? `<details class="why"><summary>Слабые совпадения (ниже порога ${pct(P.mainThreshold)}) — не являются ответом</summary>
      <ul class="plain" style="margin-top:8px">${r.weak.map(x => `<li>${esc(x.rule.title)} — ${pct(x.confidence)} ${evBadge(x.rule.evidence)}</li>`).join('')}</ul></details>` : '';
    return `<div class="insufficient" role="alert">
        <span class="stamp-word">Недостаточно данных</span>
        <h3>Мы не будем угадывать</h3>
        <p>${esc(r.message)}</p>
        ${weak}
        <h4 style="margin:16px 0 4px">Что известно о сигналах ${esc(sp.genitive || sp.name)} (${r.known.length} правил):</h4>
        <p class="small muted" style="margin:0 0 8px">Нажмите, чтобы выбрать ключевые признаки правила.</p>
        <ul class="known-list">${r.known.map(k => `<li><button type="button" data-known="${esc(k.id)}">${esc(k.title)}</button> ${evBadge(k.evidence)}<br><span class="small muted">ключевые признаки: ${k.key.map(esc).join(k.minKeys > 1 ? ' + ' : ' / ')}${k.minKeys > 1 ? ` (минимум ${k.minKeys})` : ''}</span></li>`).join('')}</ul>
      </div>
      <div class="result-grid pair">${signalBox(r)}${contextBox(r)}</div>`;
  }

  function renderResult() {
    const r = state.result;
    const sp = speciesById[r.species.id];
    const head = `<div class="result-head"><h2 id="result-title" tabindex="-1">${esc(sp.emoji)} ${esc(sp.name)}: ${r.status === 'ok' ? 'трактовка' : 'недостаточно данных'}</h2>
      <span class="small muted">правила и источники только для вида «${esc(sp.name)}»</span></div>`;
    if (r.status !== 'ok') {
      $('#result').innerHTML = head + insufficientView(r);
      $$('#result [data-known]').forEach(b => b.addEventListener('click', () => applyKnown(b.dataset.known)));
      return;
    }
    $('#result').innerHTML = head + `<div class="result-grid">${signalBox(r)}${contextBox(r)}${mainBox(r)}${altsBox(r)}${sourcesBox(r)}</div>`;
    $$('#result [data-fb]').forEach(b => b.addEventListener('click', () => sendFeedback(b.dataset.rule, b.dataset.fb, b)));
  }

  async function applyKnown(ruleId) {
    try {
      const kn = await api.knowledge(state.species);
      const rule = kn.rules.find(r => r.id === ruleId);
      if (!rule) return;
      state.selected = new Set(rule.key.slice(0, rule.minKeys || 1));
      persist(); renderGroups(); updateHint();
      toast(`Выбраны ключевые признаки правила «${rule.title}». Добавьте контекст и нажмите «Расшифровать».`);
      $('#groups').scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (e) { toast(e.message); }
  }

  async function sendFeedback(ruleId, verdict, btn) {
    const box = btn.closest('.feedback');
    $$('button', box).forEach(b => { b.disabled = true; });
    try {
      const res = await api.feedback({ ...state.lastRequest, ruleId, verdict });
      const parts = res.changes.map(c => c.param === 'weight'
        ? `вес правила ${num(c.before)} → <b>${num(c.after)}</b>${c.bounded ? ' (граница диапазона)' : ''}`
        : `поправка для «${esc(ctxById[c.context]?.label || c.context)}» ${signed(c.before)} → <b>${signed(c.after)}</b>${c.bounded ? ' (граница)' : ''}`);
      state.feedbackNotes[ruleId] = `Учтено (${verdict === 'fit' ? '«подходит»' : '«не подходит»'}): ${parts.join('; ')}. Уверенность в этой ситуации: ${pct(res.confidence.before)} → <b>${pct(res.confidence.after)}</b> (потолок ${pct(res.confidence.cap)} не меняется). <br><span class="small">${esc(res.note)}</span>`;
      await run({ quiet: true, keepNotes: true });
      onAdaptationChanged?.();
    } catch (e) {
      toast(`Отзыв не сохранён: ${e.message}`);
      $$('button', box).forEach(b => { b.disabled = false; });
    }
  }

  function renderFormula() {
    const ev = P.evidence;
    $('#formula').innerHTML = `
      <p>Для каждого правила выбранного вида считается оценка совпадения, затем она умножается на поправки. Итог ограничен «потолком» уровня доказательности правила.</p>
      <pre>совпадение  = ${P.keyWeight}·K + ${P.supportWeight}·S
  K — доля найденных ключевых признаков (правило рассматривается, только если найден хотя бы один)
  S — доля подкрепляющих признаков (насыщается на ${P.supportSaturation}; если их у правила нет — ${P.emptySupportNeutral})
связность   = ${P.coherenceBase} + ${num(1 - P.coherenceBase, 1)}·(объяснённые правилом признаки / все введённые)
противоречия = ${P.contraFactor} ^ (число признаков, противоречащих правилу)
контекст    = среднее множителей правила для указанных ситуаций (не указан → ${P.noContextFactor})
доказательность: сильные ×${ev.strong.weight}, умеренные ×${ev.moderate.weight}, слабые ×${ev.weak.weight}
адаптация   = вес_отзывов (${P.adaptation.weightMin}–${P.adaptation.weightMax}) · (1 + поправка_контекста ±${P.adaptation.ctxMax}) · (1 + бонус_источников ≤ ${P.adaptation.sourceBonusMax})

уверенность = min(потолок, совпадение · связность · противоречия · контекст · доказательность · адаптация)
потолки: сильные ${pct(ev.strong.cap)}, умеренные ${pct(ev.moderate.cap)}, слабые ${pct(ev.weak.cap)}</pre>
      <p><b>Что означает число.</b> Это мера согласия между вашим описанием и условиями, в которых сигнал изучали, с поправкой на силу исследований. Это <i>не</i> вероятность того, что животное «думает» именно так. Даже идеальное совпадение по правилу со слабыми данными не превысит ${pct(ev.weak.cap)}.</p>
      <p><b>Пороги.</b> Ответ показывается, если лучшая уверенность ≥ ${pct(P.mainThreshold)}; альтернативы — от ${pct(P.altThreshold)} (до ${P.maxAlternatives}). Ниже порога — состояние «недостаточно данных» со списком того, что известно о виде. Если две лучшие трактовки отличаются меньше чем на ${pct(P.ambiguityGap)}, интерфейс предупреждает о неоднозначности.</p>`;
  }

  // ---------- инициализация ----------
  function mount() {
    renderSpecies();
    renderExamples();
    renderFormula();
    $('#desc').value = state.text;
    $('#desc').addEventListener('input', e => { state.text = e.target.value; persist(); parseSoon(); });
    $('#go').addEventListener('click', () => run());
    $('#desc').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) run(); });
    $('#clear').addEventListener('click', () => {
      state.selected.clear(); state.contexts.clear(); state.text = ''; state.parsed = null; state.result = null;
      $('#desc').value = ''; $('#result').innerHTML = '';
      persist(); renderGroups(); renderContexts(); renderRecognized(); updateHint();
    });
    renderGroups(); renderContexts(); updateHint();
    if (state.text) parseNow();
  }

  return { mount, rerun: () => state.result && run({ quiet: true, keepNotes: true }) };
}
