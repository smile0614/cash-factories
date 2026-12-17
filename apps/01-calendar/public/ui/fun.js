// Плитка «Развлечения»: установка, гороскоп (по кнопке), Таро (вытянуть/перетянуть), кубик.
import { affirmationFor, horoscopeFor, TAROT, MAX_REDRAWS, tarotDraw, DICE_SIDES, rollDie, addRoll } from '../lib/fun.js';
import { ZODIAC, zodiacById, westernZodiac, zodiacRange } from '../lib/profile.js';
import { formatDay, relativeDay, pad, plural } from '../lib/dates.js';
import { $, esc, toast, reducedMotion } from './dom.js';

const ui = { justOpened: null, justDrawn: null, rolling: false };

const time = (ts) => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/** Знак для гороскопа: выбранный вручную или по дате рождения. */
function currentSign(ctx) {
  const manual = ctx.state.horoscope.sign;
  if (manual) return zodiacById(manual);
  return ctx.state.profile.birthDate ? westernZodiac(ctx.state.profile.birthDate) : null;
}

export function init(ctx) {
  $('#horo-sign').addEventListener('change', (e) => {
    ctx.commit(s => { s.horoscope.sign = e.target.value; }, ['fun']);
    $('#horo-sign').focus();
  });

  $('#horo-body').addEventListener('click', (e) => {
    if (!e.target.closest('[data-act="horo-open"]')) return;
    const sign = currentSign(ctx);
    if (!sign) return;
    const key = `${ctx.selected}|${sign.id}`;
    ui.justOpened = key;
    ctx.commit(s => { if (!s.horoscope.opened.includes(key)) s.horoscope.opened = [...s.horoscope.opened, key].slice(-120); }, ['fun']);
    $('#horo-text')?.focus();
  });

  $('#tarot').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const redraw = b.dataset.act === 'redraw';
    try {
      const { tarot, entry } = tarotDraw(ctx.state.tarot, ctx.selected, { redraw });
      ui.justDrawn = `${ctx.selected}|${entry.at}`;
      ctx.commit(s => { s.tarot = tarot; }, ['fun', 'calendar']);
      if (redraw) toast(`Карта перетянута: ${TAROT[entry.cardId].glyph} ${esc(TAROT[entry.cardId].name)}. Прежняя карта — в истории дня.`);
      $('#tarot-card')?.focus();
    } catch (err) {
      toast(esc(err.message), { tone: 'error' });
    }
  });

  $('#dice').addEventListener('click', (e) => {
    const side = e.target.closest('button[data-sides]');
    if (side) { if (ui.rolling) return; ctx.commit(s => { s.dice.sides = +side.dataset.sides; }, ['fun']); $(`#dice button[data-sides="${side.dataset.sides}"]`)?.focus(); return; }
    if (!e.target.closest('[data-act="roll"]') || ui.rolling) return;
    const sides = ctx.state.dice.sides;
    const value = rollDie(sides);
    const roll = { value, sides, at: Date.now(), date: ctx.selected };
    const die = $('#die');
    const finish = () => {
      ui.rolling = false;
      ctx.commit(s => { s.dice.rolls = addRoll(s.dice.rolls, roll); }, ['fun']);
      $('#die').classList.add('is-landed');
      $('#dice [data-act="roll"]')?.focus();
    };
    if (reducedMotion()) { finish(); return; }
    ui.rolling = true;
    $('#dice [data-act="roll"]').disabled = true;
    die.classList.add('is-rolling');
    // Во время броска грани мелькают случайно; итог уже определён и появится после анимации.
    let n = 0;
    const flicker = setInterval(() => {
      die.innerHTML = faceHtml(1 + Math.floor(Math.random() * sides), sides);
      if (++n >= 8) { clearInterval(flicker); finish(); }
    }, 80);
  });
}

function faceHtml(value, sides) {
  if (sides === 6) {
    const pips = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] }[value];
    return `<span class="pips">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => `<span class="${pips.includes(i) ? 'pip' : ''}"></span>`).join('')}</span>`;
  }
  return `<span class="die__num">${value}</span>`;
}

function horoscopeHtml(ctx) {
  const sign = currentSign(ctx);
  if (!sign) {
    return `<p class="fun-empty">Укажите дату рождения в профиле или выберите знак в списке выше — и откройте гороскоп на ${esc(formatDay(ctx.selected, { year: false }))}.</p>`;
  }
  const key = `${ctx.selected}|${sign.id}`;
  const opened = ctx.state.horoscope.opened.includes(key);
  if (!opened) {
    return `<div class="horo-closed">
      <span class="horo-closed__sym" aria-hidden="true">${sign.symbol}</span>
      <p>${esc(sign.name)} · ${esc(formatDay(ctx.selected, { year: false }))}</p>
      <button type="button" class="btn btn--glow" data-act="horo-open">Открыть гороскоп</button>
    </div>`;
  }
  const h = horoscopeFor(sign.id, ctx.selected);
  const anim = ui.justOpened === key && !reducedMotion() ? ' is-revealing' : '';
  ui.justOpened = null;
  return `<div class="horo${anim}" id="horo-text" tabindex="-1">
    <p class="horo__sign"><span aria-hidden="true">${sign.symbol}</span> ${esc(sign.name)} <span class="muted">· ${zodiacRange(sign)}</span></p>
    ${h.text.map(t => `<p>${esc(t)}</p>`).join('')}
    <ul class="horo__rates">${h.ratings.map(r => `<li><span>${r.label}</span><span class="stars" role="img" aria-label="${r.value} из 5">${'★'.repeat(r.value)}<span class="dim">${'★'.repeat(5 - r.value)}</span></span></li>`).join('')}</ul>
    <p class="horo__extra">Настроение: ${h.mood} · цвет: ${h.color} · число: ${h.number} · лучшее время: ${h.time}</p>
  </div>`;
}

function tarotHtml(ctx) {
  const entry = ctx.state.tarot[ctx.selected];
  const dayLabel = esc(formatDay(ctx.selected, { year: false }));
  if (!entry) {
    return `<div class="tarot-stage">
        <div class="tcard" aria-hidden="true"><div class="tcard__inner"><div class="tcard__back"><span>✦</span></div></div></div>
      </div>
      <button type="button" class="btn btn--glow" data-act="draw">Вытянуть карту</button>
      <p class="fun-note">Карта на ${dayLabel}. Появится после нажатия и закрепится за этим днём.</p>`;
  }
  const card = TAROT[entry.cardId];
  const key = `${ctx.selected}|${entry.at}`;
  const animate = ui.justDrawn === key && !reducedMotion();
  ui.justDrawn = null;
  const left = MAX_REDRAWS - entry.redraws;
  const hist = entry.history.length
    ? `<p class="fun-note">Ранее в этот день: ${entry.history.map(x => `${TAROT[x.cardId].name} (${x.reversed ? 'перев.' : 'прям.'}, ${time(x.at)})`).join(' → ')}</p>`
    : '';
  return `<div class="tarot-stage">
      <div class="tcard ${animate ? 'is-flipping' : 'is-flipped'}${entry.reversed ? ' is-reversed' : ''}" id="tarot-card" tabindex="-1" role="img" aria-label="${esc(card.name)}, ${entry.reversed ? 'перевёрнутая' : 'прямая'}">
        <div class="tcard__inner">
          <div class="tcard__back"><span>✦</span></div>
          <div class="tcard__front"><span class="tcard__num">${card.numeral}</span><span class="tcard__glyph">${card.glyph}</span><span class="tcard__name">${esc(card.name)}</span></div>
        </div>
      </div>
    </div>
    <p class="tarot-title"><b>${esc(card.name)}</b> · ${entry.reversed ? 'перевёрнутая' : 'прямая'}</p>
    <p class="tarot-text">${esc(entry.reversed ? card.reversed : card.upright)}</p>
    <p class="fun-note">Вытянута ${time(entry.at)} на ${dayLabel}.</p>
    ${hist}
    <button type="button" class="btn btn--ghost btn--sm" data-act="redraw" ${left <= 0 ? 'disabled' : ''}>Перетянуть${left > 0 ? ` (осталось ${left})` : ' — лимит исчерпан'}</button>`;
}

function diceHtml(ctx) {
  const { sides, rolls } = ctx.state.dice;
  const last = rolls[0];
  const shown = last && last.sides === sides ? last : null;
  return `<div class="seg seg--sm" role="group" aria-label="Число граней">
      ${DICE_SIDES.map(n => `<button type="button" data-sides="${n}" aria-pressed="${n === sides}">d${n}</button>`).join('')}
    </div>
    <div class="die-stage">
      <div class="die die--d${sides}${shown ? '' : ' is-blank'}" id="die" aria-hidden="true">${shown ? faceHtml(shown.value, sides) : '<span class="die__num">?</span>'}</div>
    </div>
    <p class="dice-result" aria-live="polite">${shown ? `Выпало <b>${shown.value}</b> из ${sides}` : 'Бросьте кубик — результат появится после броска.'}</p>
    <button type="button" class="btn btn--glow" data-act="roll">Бросить d${sides}</button>
    ${rolls.length ? `<details class="dice-hist"><summary>История бросков (${rolls.length})</summary><ol>${rolls.map(r => `<li><b>${r.value}</b> <span class="muted">d${r.sides} · ${time(r.at)}${r.date ? ` · для ${esc(formatDay(r.date, { year: false }))}` : ''}</span></li>`).join('')}</ol>
      <p class="fun-note">Среднее по последним ${rolls.length} ${plural(rolls.length, 'броску', 'броскам', 'броскам')}: ${(rolls.reduce((a, r) => a + r.value / r.sides, 0) / rolls.length * 100).toFixed(0)}% от максимума грани.</p></details>` : ''}`;
}

export function render(ctx) {
  const date = ctx.selected;
  $('#fun-day').textContent = `· ${formatDay(date, { year: false })}, ${relativeDay(date, ctx.today)}`;
  const sign = currentSign(ctx);
  $('#aff-text').textContent = affirmationFor(date, sign?.id || '');

  const profSign = ctx.state.profile.birthDate ? westernZodiac(ctx.state.profile.birthDate) : null;
  $('#horo-sign').innerHTML = `<option value="">${profSign ? `По профилю: ${profSign.symbol} ${profSign.name}` : 'Выберите знак'}</option>` +
    ZODIAC.map(z => `<option value="${z.id}" ${ctx.state.horoscope.sign === z.id ? 'selected' : ''}>${z.symbol} ${z.name}</option>`).join('');
  $('#horo-body').innerHTML = horoscopeHtml(ctx);
  $('#tarot').innerHTML = tarotHtml(ctx);
  if (!ui.rolling) $('#dice').innerHTML = diceHtml(ctx);
}
