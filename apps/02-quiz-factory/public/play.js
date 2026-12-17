// Игровой зал: выбор опросника, прохождение с адаптивным подбором вопросов, результат со ссылками на источники.
import { api, h, clear, append, fmtDate, plural, mediaFigure, sourcesBlock, toast, errorBox, loadingBox, emptyBox, parseHash, playerId } from './common.js';

const stage = document.getElementById('stage');
const hud = document.getElementById('hud');
const LETTERS = 'АБВГДЕ';
const PID = playerId();
let token = 0;
let onlyReady = localStorage.getItem('qf-only-ready') === '1';
let keyHandler = null; // горячие клавиши текущего вопроса
function setKeys(fn) {
  if (keyHandler) document.removeEventListener('keydown', keyHandler);
  keyHandler = fn;
  if (fn) document.addEventListener('keydown', fn);
}

function setHud(items) {
  clear(hud);
  for (const [label, value] of items) append(hud, h('span', { class: 'pill' }, `${label}: `, h('b', {}, value)));
}

async function router() {
  const { parts, query } = parseHash();
  const t = ++token;
  setKeys(null);
  window.scrollTo(0, 0);
  if (parts[0] === 'quiz' && parts[1]) return splash(parts[1], query, t);
  if (parts[0] === 'run' && parts[1]) return showResult(parts[1], t);
  return hub(t);
}
window.addEventListener('hashchange', router);

// ---------------- Список опросников ----------------
async function hub(t) {
  setHud([]);
  clear(stage).append(h('div', { class: 'hero' }, h('h1', {}, 'Сегодня в эфире: ', h('span', {}, 'популярные темы')), h('p', {}, 'Опросники собраны из статей Википедии, которые вчера читали чаще всего. Сложность подстраивается под вас прямо во время игры.')), loadingBox('Выносим опросники на сцену…'));
  let data, runs;
  try { [data, runs] = await Promise.all([api('/quizzes'), api(`/runs?player=${PID}`).catch(() => ({ items: [] }))]); }
  catch (e) { if (t === token) { stage.lastChild.replaceWith(errorBox(e.message, router)); } return; }
  if (t !== token) return;
  stage.lastChild.remove();
  const toggle = h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: onlyReady, onChange: e => { onlyReady = e.target.checked; localStorage.setItem('qf-only-ready', onlyReady ? '1' : '0'); hub(++token); } }), 'Только готовые к публикации');
  append(stage, h('div', { class: 'toolbar' }, toggle));
  const items = data.items.filter(q => q.active > 0 && (!onlyReady || q.status === 'ready'));
  if (!data.items.length) {
    append(stage, emptyBox('Сцена пока пуста', 'Опросников ещё нет. Создайте их в редакторской: выберите тему и нажмите «Создать 5 опросников».', h('a', { class: 'btn', href: 'index.html' }, 'В редакторскую')));
    return;
  }
  if (!items.length) { append(stage, emptyBox('Нет готовых опросников', 'Снимите фильтр, чтобы сыграть в черновики, или отметьте опросник «готов к публикации» в редакторской.')); return; }
  const groups = new Map();
  for (const q of items) { if (!groups.has(q.topicKey)) groups.set(q.topicKey, []); groups.get(q.topicKey).push(q); }
  for (const [, list] of groups) {
    const tp = list[0].topic;
    append(stage, h('section', { class: 'topic-block' }, h('h2', {}, `Тема: ${tp.title}`, tp.sample ? h('span', { class: 'badge badge-sample' }, 'офлайн-пример') : null),
      h('div', { class: 'cards' }, list.map(q => h('a', { class: 'qcard', href: `#/quiz/${q.id}` },
        h('span', { class: `badge ${q.status === 'ready' ? 'badge-ready' : 'badge-draft'}` }, q.status === 'ready' ? 'в эфире' : 'превью'),
        h('span', { class: 'big', 'aria-hidden': 'true' }, q.emoji), h('strong', {}, q.title),
        h('span', { class: 'meta' }, `${q.active} ${plural(q.active, 'вопрос', 'вопроса', 'вопросов')} в пуле · ${q.mechanics.map(m => m.label.toLowerCase()).join(', ')}`),
        h('span', { class: 'play' }, 'Играть ▶'))))));
  }
  if (runs.items.length) {
    append(stage, h('section', { class: 'topic-block' }, h('h2', {}, 'Ваши последние игры'),
      h('div', { class: 'cards' }, runs.items.slice(0, 6).map(r => h('a', { class: 'qcard', href: `#/run/${r.id}` }, h('span', { class: 'big', 'aria-hidden': 'true' }, r.emoji),
        h('strong', {}, r.quizTitle), h('span', { class: 'meta' }, `${Math.round(r.score * 10) / 10} из ${r.count} · ${fmtDate(r.finishedAt)}`))))));
  }
}

// ---------------- Заставка ----------------
async function splash(id, query, t) {
  setHud([]);
  clear(stage).append(loadingBox('Готовим студию…'));
  let quiz;
  try { quiz = (await api('/quizzes')).items.find(q => q.id === id); } catch (e) { if (t === token) clear(stage).append(errorBox(e.message, router)); return; }
  if (t !== token) return;
  if (!quiz) { clear(stage).append(emptyBox('Опросник не найден', 'Возможно, его удалили.', h('a', { class: 'btn', href: '#/' }, 'К списку'))); return; }
  const go = h('button', { type: 'button', class: 'btn btn-go', onClick: () => start(quiz, query, t, go) }, 'Начать игру!');
  clear(stage).append(h('div', { class: 'stage-card splash' },
    h('div', { class: 'big', 'aria-hidden': 'true' }, quiz.emoji),
    h('div', { class: 'badge ' + (quiz.status === 'ready' ? 'badge-ready' : 'badge-draft') }, quiz.status === 'ready' ? 'готов к публикации' : `${quiz.statusLabel} — предпросмотр`),
    h('h1', {}, quiz.title),
    h('p', { class: 'muted', style: { margin: 0 } }, `Тема: ${quiz.topic.title}. ${quiz.description}`),
    h('ul', {}, quiz.mechanics.map(m => h('li', {}, m.label)), quiz.media ? h('li', {}, `🖼 картинок: ${quiz.media}`) : null),
    h('p', { class: 'muted', style: { maxWidth: '58ch', margin: 0 } }, 'Вопросы подбираются по ходу игры: ответили верно — следующий будет сложнее, ошиблись — проще. За сложные вопросы больше очков. В хронологии и сопоставлении можно получить частичный балл.'),
    query.include ? h('p', { class: 'note' }, 'Режим проверки редактора: выбранный вопрос будет задан первым.') : null,
    go));
  go.focus();
}

// ---------------- Игра ----------------
async function start(quiz, query, t, btn) {
  btn.disabled = true;
  btn.textContent = 'Включаем свет…';
  let r;
  try { r = await api(`/play/${quiz.id}/start`, { method: 'POST', body: { playerId: PID, include: query.include } }); }
  catch (e) { btn.disabled = false; btn.textContent = 'Начать игру!'; append(stage, errorBox(`Не удалось начать: ${e.message}`, () => start(quiz, query, t, btn))); return; }
  if (t !== token) return;
  const game = { runId: r.runId, quiz: r.quiz, total: r.total, index: 0, points: 0, rating: r.player.rating, results: [] };
  renderQuestion(game, r.question, t);
}

function updateHud(game) {
  setHud([['Вопрос', `${Math.min(game.index + 1, game.total)}/${game.total}`], ['Очки', String(game.points)], ['Рейтинг', String(game.rating)]]);
}

function dots(game) {
  return h('div', { class: 'dots', 'aria-hidden': 'true' }, Array.from({ length: game.total }, (_, i) => {
    const r = game.results[i];
    return h('span', { class: r ? (r.score === 1 ? 'ok' : r.score > 0 ? 'part' : 'bad') : i === game.index ? 'cur' : '' });
  }));
}

function renderQuestion(game, q, t) {
  setKeys(null);
  updateHud(game);
  const stars = '★'.repeat(q.difficulty.stars) + '☆'.repeat(3 - q.difficulty.stars);
  const card = h('div', { class: 'stage-card' });
  const answerHost = h('div', {});
  const submitRow = h('div', { class: 'submit-row' });
  const feedbackHost = h('div', { 'aria-live': 'polite' });
  append(card, dots(game),
    h('div', { class: 'q-meta' }, h('span', {}, `Вопрос ${game.index + 1} из ${game.total} · ${q.mechanicLabel}`),
      h('span', { title: 'Сложность оценивается по ответам всех игроков' }, h('span', { class: 'stars', 'aria-hidden': 'true' }, stars), ` ${q.difficulty.label} · подобран под вас: шанс ~${q.chance}%`)),
    h('h1', { class: 'q-prompt', tabindex: '-1' }, q.prompt),
    q.context ? h('p', { class: 'q-context' }, q.context) : null,
    q.media ? h('div', { class: 'q-media' }, mediaFigure(q.media, { alt: 'Иллюстрация к вопросу (подпись скрыта, чтобы не подсказывать)' })) : null,
    answerHost, submitRow, feedbackHost);
  clear(stage).append(card);
  card.querySelector('.q-prompt').focus({ preventScroll: true });

  let getResponse = () => null;
  const submit = h('button', { type: 'button', class: 'btn btn-go', disabled: true, onClick: () => send() }, 'Ответить!');
  const ready = ok => { submit.disabled = !ok; };

  if (q.type === 'choice' || q.type === 'truefalse') {
    let chosen = null;
    const hasImg = q.options.some(o => o.media);
    const grid = h('div', { class: `answers ${q.type === 'truefalse' ? 'tf' : ''} ${hasImg ? 'ans-img-grid' : ''}`, role: 'group', 'aria-label': 'Варианты ответа' });
    q.options.forEach((o, i) => {
      const b = h('button', { type: 'button', class: `ans ${o.media ? 'ans-img' : ''}`, 'aria-pressed': 'false', dataset: { id: o.id }, onClick: () => {
        chosen = o.id;
        for (const x of grid.children) x.setAttribute('aria-pressed', String(x.dataset.id === o.id));
        ready(true);
      } }, q.type === 'truefalse' ? null : h('span', { class: 'letter', 'aria-hidden': 'true' }, LETTERS[i]),
      o.media ? mediaFigure(o.media, { alt: `${o.text}`, credit: false, retryButton: false }) : h('span', {}, o.text), o.media ? h('span', { class: 'sr-only' }, o.text) : null);
      append(grid, b);
    });
    append(answerHost, grid);
    if (hasImg) {
      const retryAll = h('button', { type: 'button', class: 'btn', hidden: true, onClick: () => { retryAll.hidden = true; for (const f of grid.querySelectorAll('figure')) f.reload(); } }, '↻ Загрузить изображения ещё раз');
      grid.addEventListener('media-error', () => { retryAll.hidden = false; });
      append(answerHost, h('div', { class: 'submit-row', style: { marginTop: '8px' } }, retryAll), h('p', { class: 'hint' }, 'Авторы и лицензии изображений будут показаны после ответа.'));
    }
    getResponse = () => ({ optionId: chosen });
    append(answerHost, h('p', { class: 'hint' }, q.type === 'truefalse' ? 'Клавиши: 1 — правда, 2 — вымысел, Enter — ответить' : 'Клавиши 1–4 выбирают вариант, Enter — ответить'));
    setKeys(e => {
      if (e.target.closest('input, select, textarea')) return;
      const n = Number(e.key);
      if (n >= 1 && n <= grid.children.length && !grid.children[n - 1].disabled) grid.children[n - 1].click();
      if (e.key === 'Enter' && !submit.disabled && document.activeElement?.tagName !== 'BUTTON') submit.click();
    });
  } else if (q.type === 'order') {
    let order = q.options.map(o => o.id);
    const texts = Object.fromEntries(q.options.map(o => [o.id, o.text]));
    const list = h('ol', { class: 'order-list', 'aria-label': 'События: расставьте от раннего к позднему' });
    const draw = (moved) => {
      clear(list);
      order.forEach((id, i) => append(list, h('li', { class: `order-item ${moved === id ? 'moved' : ''}` }, h('span', { class: 'n', 'aria-hidden': 'true' }, i + 1), h('span', {}, texts[id]),
        h('span', { class: 'ctl' },
          h('button', { type: 'button', 'aria-label': `Поднять: ${texts[id].slice(0, 40)}`, disabled: i === 0, onClick: () => { [order[i - 1], order[i]] = [order[i], order[i - 1]]; draw(id); list.querySelectorAll('.order-item')[i - 1]?.querySelector('button')?.focus(); } }, '↑'),
          h('button', { type: 'button', 'aria-label': `Опустить: ${texts[id].slice(0, 40)}`, disabled: i === order.length - 1, onClick: () => { [order[i + 1], order[i]] = [order[i], order[i + 1]]; draw(id); list.querySelectorAll('.order-item')[i + 1]?.querySelectorAll('button')[1]?.focus(); } }, '↓')))));
    };
    draw();
    append(answerHost, list, h('p', { class: 'hint' }, 'Сверху — самое раннее событие. Балл — доля пар событий, стоящих в верном порядке.'));
    getResponse = () => ({ order });
    ready(true);
  } else if (q.type === 'match') {
    const sels = q.options.map(o => {
      const sel = h('select', { 'aria-label': `Описание для «${o.text}»`, onChange: () => ready(sels.every(s => s.value)) }, h('option', { value: '' }, '— выберите описание —'), q.targets.map(tg => h('option', { value: tg.id }, tg.text)));
      append(answerHost, h('div', { class: 'match-row' }, h('strong', {}, o.text), sel));
      return sel;
    });
    append(answerHost, h('p', { class: 'hint' }, 'Балл — доля верных пар.'));
    getResponse = () => ({ pairs: Object.fromEntries(q.options.map((o, i) => [o.id, sels[i].value])) });
  } else if (q.type === 'typein') {
    const inp = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', 'aria-label': 'Ваш ответ', placeholder: 'ваш ответ', onInput: e => ready(e.target.value.trim().length > 0), onKeydown: e => { if (e.key === 'Enter' && !submit.disabled) submit.click(); } });
    append(answerHost, h('div', { class: 'typein' }, inp), h('p', { class: 'hint' }, 'Точный ответ — полный балл, ошибка на 1 год — половина.'));
    getResponse = () => ({ text: inp.value });
    setTimeout(() => inp.focus(), 0);
  }
  append(submitRow, submit);

  async function send() {
    submit.disabled = true;
    submit.textContent = 'Проверяем…';
    for (const el of answerHost.querySelectorAll('button, select, input')) el.disabled = true;
    let r;
    try { r = await api(`/runs/${game.runId}/answer`, { method: 'POST', body: { questionId: q.id, response: getResponse() } }); }
    catch (e) {
      for (const el of answerHost.querySelectorAll('button, select, input')) el.disabled = false;
      submit.disabled = false; submit.textContent = 'Ответить!';
      clear(feedbackHost).append(errorBox(`Ответ не отправлен: ${e.message}`, send));
      return;
    }
    setKeys(null);
    if (t !== token) return;
    const res = r.result;
    game.points += res.points; game.rating = r.player.rating; game.results.push(res);
    updateHud(game);
    card.querySelector('.dots').replaceWith(dots({ ...game, index: game.index + 1 }));
    // подсветить варианты
    if (q.type === 'choice' || q.type === 'truefalse') {
      for (const b of answerHost.querySelectorAll('.ans')) {
        if (b.dataset.id === res.answer) b.classList.add('correct');
        else if (b.getAttribute('aria-pressed') === 'true') b.classList.add('wrong');
      }
    }
    submit.remove();
    const cls = res.score === 1 ? 'ok' : res.score > 0 ? 'part' : 'bad';
    const verdict = { ok: ['Верно!', 'Браво!', 'В точку!'][game.index % 3], part: 'Почти!', bad: 'Мимо!' }[cls];
    const next = h('button', { type: 'button', class: 'btn btn-go', onClick: () => {
      game.index++;
      if (r.finished || !r.next) location.hash = `#/run/${game.runId}`;
      else renderQuestion(game, r.next, t);
    } }, r.finished ? 'Итоги игры' : 'Следующий вопрос →');
    clear(feedbackHost).append(h('div', { class: `feedback ${cls}` },
      h('div', { class: 'verdict' }, verdict, h('span', { class: 'pts' }, `+${res.points} очк.`), h('span', { class: 'muted', style: { fontSize: '.95rem', fontWeight: 600 } }, res.detail)),
      res.score < 1 ? h('div', { class: 'correct' }, h('strong', {}, 'Правильный ответ: '), res.correctAnswer) : null,
      h('div', { class: 'expl' }, res.explanation),
      h('div', { class: 'note' }, `Ожидаемый шанс был ${res.expected}%. Ваш рейтинг: ${r.player.rating} (${r.player.delta >= 0 ? '+' : ''}${r.player.delta}).`, res.difficultyNote ? ` ${res.difficultyNote}` : ''),
      h('details', {}, h('summary', {}, 'Источник вопроса'), sourcesBlock(res.sources)),
      h('div', { class: 'submit-row' }, next)));
    next.focus({ preventScroll: true });
    feedbackHost.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
  }
}

// ---------------- Результат ----------------
async function showResult(runId, t) {
  clear(stage).append(loadingBox('Подсчитываем очки…'));
  let r;
  try { r = await api(`/runs/${runId}`); } catch (e) { if (t === token) clear(stage).append(errorBox(e.message, router)); return; }
  if (t !== token) return;
  setHud([['Очки', String(r.points)], ['Рейтинг', String(r.playerRating)]]);
  const msg = r.percent >= 85 ? 'Блестяще! Вы — звезда эфира.' : r.percent >= 60 ? 'Отличная игра!' : r.percent >= 35 ? 'Неплохо — есть куда расти.' : 'Сегодня не ваш день, но реванш возможен!';
  const ring = h('div', { class: 'score-ring' }, h('div', {}, h('b', {}, `${r.percent}%`), h('span', {}, `${r.score} из ${r.count}`)));
  ring.style.setProperty('--p', r.percent);
  clear(stage).append(h('div', { class: 'stage-card result' },
    h('div', { class: 'big', 'aria-hidden': 'true', style: { fontSize: '3rem' } }, r.emoji),
    h('h1', {}, r.finished ? msg : 'Игра не завершена'),
    h('p', { class: 'muted', style: { margin: 0 } }, `«${r.quizTitle}» · тема «${r.topic.title}»`),
    ring,
    h('div', { class: 'result-stats' },
      h('div', {}, h('b', {}, r.points), 'очков'),
      h('div', {}, h('b', {}, `${r.playerRatingStart} → ${r.playerRating}`), 'рейтинг игрока'),
      h('div', {}, h('b', {}, r.answers.filter(a => a.score === 1).length), 'точных ответов')),
    h('p', { class: 'muted', style: { maxWidth: '60ch', margin: 0 } }, 'Результат: сумма баллов по правилам механик (выбор — 0 или 1, хронология и сопоставление — доля верных пар, ввод года — 1 или 0.5 за ошибку на год). Очки = 100 × балл × множитель сложности (1 / 1.25 / 1.5).'),
    h('div', { class: 'review' }, r.answers.map((a, i) => h('div', { class: `review-item ${a.score === 1 ? 'ok' : a.score > 0 ? 'part' : ''}` },
      h('div', { class: 'head' }, h('span', {}, `${i + 1}. ${a.templateLabel}`), h('span', {}, `${a.score === 1 ? '✓' : a.score > 0 ? '½' : '✕'} ${Math.round(a.score * 100)}% · +${a.points}`)),
      h('p', {}, a.prompt, a.context ? ` ${a.context}` : ''),
      a.score < 1 ? h('p', {}, h('strong', {}, 'Ответ: '), a.correctAnswer) : null,
      h('details', {}, h('summary', {}, 'Источники'), sourcesBlock(a.sources, { compact: false }))))),
    h('div', { class: 'submit-row' }, h('a', { class: 'btn btn-go', href: `#/quiz/${r.quizId}` }, 'Сыграть ещё раз'), h('a', { class: 'btn', href: '#/' }, 'Другие опросники'), h('a', { class: 'btn', href: `index.html#/quiz/${r.quizId}` }, 'Открыть в редакторской'))));
  if (r.percent >= 70 && !matchMedia('(prefers-reduced-motion: reduce)').matches) confetti();
}

function confetti() {
  const box = h('div', { class: 'confetti', 'aria-hidden': 'true' });
  const colors = ['#ffd23f', '#2de2e6', '#ff4fa3', '#8cf28a', '#fff'];
  for (let i = 0; i < 80; i++) append(box, h('i', { style: { left: `${Math.random() * 100}%`, background: colors[i % colors.length], animationDelay: `${Math.random() * 0.8}s`, animationDuration: `${2 + Math.random() * 1.6}s` } }));
  document.body.append(box);
  setTimeout(() => box.remove(), 4500);
}

router();
