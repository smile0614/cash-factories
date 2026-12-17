// Встроенный правиловой движок диалога. Собирает ответ из «частей»:
//   основная реакция на намерение → сопереживание → инициатива (своя тема) → шутка/вопрос,
// затем применяет стиль (длина, эмодзи, юмор, «ты/вы») с учётом настроения.
import { pick, addr, splitSentences, clipPhrase, norm, stemRe, cap, plural, lowerFirst, quote, firstSentence } from './text.js';
import { EMOTIONS, mainCause } from './mood.js';
import { userFacts, userName, dueFollowUps, getFact } from './memory.js';
import { arcsView, activity, FACT_LABELS } from './world.js';
import { newsOpinion, newsMention } from './news.js';
import { EMOTION_LABELS } from './analyze.js';

const H = 3600 * 1000;

// ---------- справочные фразы ----------
const EMO_LINE = {
  inspired: ['У меня сегодня отличное настроение{c}!', 'Я сегодня прямо на подъёме{c}!'],
  happy: ['Настроение хорошее{c}.', 'У меня всё хорошо{c}.'],
  serene: ['Я сегодня тихая и довольная{c}.', 'На душе спокойно и тепло{c}.'],
  lively: ['Я бодрая и деятельная{c}.', 'Энергии сегодня много{c}.'],
  calm: ['У меня всё спокойно{c}.', 'Всё ровно, без потрясений{c}.'],
  sleepy: ['Я немножко сонная{c}.', 'Глаза слипаются{c}, но я тут.'],
  wired: ['Я сегодня немного взвинченная{c}.', 'Меня сегодня что-то потряхивает{c}.'],
  pensive: ['Я сегодня задумчивая{c}.', 'Настроение какое-то задумчивое{c}.'],
  tired: ['Если честно, я устала{c}.', 'Сил сегодня немного{c}.'],
  irritated: ['Предупреждаю: я сегодня колючая{c}, но не на {тебя|вас}.', 'Я немного злюсь{c} — не на {тебя|вас}, честно.'],
  anxious: ['Я сегодня немного на нервах{c}.', 'Меня сегодня что-то тревожит{c}.'],
  sad: ['Если честно, мне сегодня грустновато{c}.', 'Настроение так себе{c}.'],
};
const PHASE_HELLO = {
  morning: ['Доброе утро', 'Утро доброе'],
  day: ['Привет', 'Привет-привет'],
  evening: ['Добрый вечер', 'Привет'],
  night: ['Привет, полуночник', 'Доброй ночи'],
};
const JOB_COMMENTS = [
  { re: 'дизайн|иллюстр|художн', say: 'О, почти коллеги: {ты|вы} делаешь новые вещи красивыми, а я — старые живыми.' },
  { re: 'программ|разработ|айти|тестиров|сисадмин|джун|тимлид|аналитик', say: 'Уважаю! Я с компьютером на «вы» — мои самые сложные программы — это клей и пинцет.' },
  { re: 'врач|медсестр|медбрат|медик|стоматолог|фармацевт|ветеринар', say: 'У меня лучшая подруга Даша — медсестра, так что я примерно представляю, как это тяжело и как важно.' },
  { re: 'учител|преподава|воспитат', say: 'Моя соседка Нина Аркадьевна — бывшая учительница физики, так что к учителям у меня особое уважение. И лёгкий страх.' },
  { re: 'студент|учусь|школьни', say: 'Ох, помню свои студенческие годы в Штиглице — бессонные ночи и запах растворителя.' },
  { re: 'музыкант|звукореж|продюсер', say: 'Мой друг Лёша — барабанщик, так что музыкантов я понимаю: громко, ночью и по любви.' },
  { re: 'журналист|редактор|писател|копирайтер', say: 'Люди слова! Я с текстами работаю с другой стороны — спасаю бумагу, на которой они написаны.' },
  { re: 'историк|архитект|реставр|библиотек', say: 'Ого, родственная душа — мы с {тобой|вами} оба, получается, бережём старое.' },
];

const MUSINGS = {
  books: [
    { s: 'Я сейчас читаю старого Сименона — Мегрэ никуда не торопится, идеальный темп для петербургской зимы.', q: 'А {ты|вы} что сейчас {читаешь|читаете}?' },
    { s: 'Сегодня в мастерской держала в руках книгу 1890-х — на полях кто-то карандашом спорил с автором. Обожаю такие следы.', q: '{Ты|Вы} {пишешь|пишете} на полях книг?' },
  ],
  city: [
    { s: 'Сегодня заметила во дворе на Петроградке дверь, которую раньше никогда не видела. Тридцать лет тут живу, а город всё ещё подкидывает сюрпризы.', q: 'А у {тебя|вас} есть любимое место в городе?' },
    { s: 'Вечером ехала в трамвае мимо Невы — она уже почти вся во льду, и фонари в нём отражаются, как в старом зеркале.', q: '{Ты|Вы} больше любишь зиму или лето?' },
  ],
  swim: [
    { s: 'Я, кстати, всё ещё хожу в прорубь у Петропавловки. Каждый раз думаю «зачем», а выхожу с ощущением, что могу сдвинуть ледокол.', q: '{Ты|Вы} бы {рискнул(а)|рискнули} окунуться зимой?', forbid: { 'swim.status': 'простуда' } },
  ],
  cat: [
    { s: 'Корик сейчас спит на свитере, который я собиралась надеть. Будить его — преступление, так что я, видимо, мёрзну.', q: 'У {тебя|вас} есть животные?' },
    { s: 'Корик сегодня полчаса смотрел на снег за окном, а потом посмотрел на меня так, будто это я его включила.', q: null },
  ],
  work: [
    { s: 'В мастерской сегодня тихо, пахнет клеем и старой бумагой — лучший запах на свете, не спорь{|те}.', q: 'А {тебе|вам} нравится {твоя|ваша} работа?' },
  ],
  life: [
    { s: 'Нина Аркадьевна сегодня сказала мне: «Варенька, жизнь — как эндшпиль: главное — не суетиться». Я до сих пор думаю, что она имела в виду.', q: null },
  ],
};
const ASK_USER = [
  { need: 'name', q: 'Слушай{|те}, а как {тебя|вас} зовут? А то неловко как-то.' },
  { need: 'job', q: 'А чем {ты|вы} {занимаешься|занимаетесь}, если не секрет?' },
  { need: 'like', q: 'А что {ты|вы} {любишь|любите} делать, когда никуда не надо спешить?' },
  { need: 'city', q: 'А {ты|вы} в каком городе {живёшь|живёте}?' },
  { need: 'pet', q: 'А у {тебя|вас} есть кто-нибудь пушистый дома?' },
];
const EMPATHY = {
  sad: [
    'Похоже, {тебе|вам} сейчас грустно{c}. Если я правильно понимаю, это задело всерьёз.',
    'Кажется, на душе у {тебя|вас} сейчас тяжело{c}. Я могу ошибаться, но звучит именно так.',
  ],
  lonely: ['Если я правильно понимаю, {тебе|вам} сейчас одиноко{c}. Я тут — хоть и в чате, но слушаю внимательно.'],
  anxious: [
    'Кажется, {ты|вы} волнуешься{c}. Это нормально — перед важным волнуются почти все.',
    'Судя по словам, есть тревога{c}. Если я неправильно поняла — поправь{|те} меня.',
  ],
  angry: ['Похоже, {тебя|вас} это здорово разозлило{c} — и, судя по всему, есть из-за чего.', 'Звучит так, будто это очень достало{c}. Я бы, наверное, тоже кипела.'],
  tired: ['Похоже, сил сейчас совсем немного{c}.', 'Кажется, {ты|вы} очень вымотан{(а)|ы}{c}.'],
  happy: ['Кажется, у {тебя|вас} отличные новости{c} — это прямо читается между строк!', 'Похоже, день удался{c}! Мне даже отсюда стало теплее.'],
  bored: ['Похоже, {тебе|вам} скучновато. Сейчас попробую исправить.', 'Кажется, день тянется. Давай{|те} я что-нибудь расскажу.'],
};
const EMPATHY_OFFER = {
  sad: ['Хочешь рассказать, что случилось? Или могу отвлечь какой-нибудь историей — как {тебе|вам} лучше.', 'Если хочется выговориться — я слушаю. Если нет — можно просто поболтать о ерунде.'],
  lonely: ['Расскажи, как прошёл {твой|ваш} день? Я никуда не тороплюсь.'],
  anxious: ['Что тревожит больше всего? Иногда, если проговорить, становится чуть легче.', 'Хочешь, разберём по шагам, что можно сделать?'],
  angry: ['Что было дальше?', 'Хочешь выговориться? Я не буду говорить «успокойся», обещаю.'],
  tired: ['Может, чаю и пораньше спать? Я понимаю, что совет так себе, но мой чабрец мне помогает.', 'Береги себя, ладно? Что больше всего вымотало?'],
  happy: ['Рассказывай подробнее!', 'Хочу подробностей!'],
  bored: [''],
};
const UNKNOWN = [
  { re: 'курс|доллар|евро|бирж|акци|биткоин|крипт|цен', say: 'Честно — не знаю. За курсами и ценами не слежу, а выдумывать цифры не буду. Лучше глянуть в надёжном источнике, например на сайте ЦБ.' },
  { re: 'погод|прогноз|температур|градус', say: 'Не знаю точно: прогнозы я не запоминаю, а угадывать петербургскую погоду — дело неблагодарное. Лучше открыть прогноз — а я пока возьму зонт на всякий случай.' },
  { re: 'кто выиграл|счет|чемпион|матч|зенит', say: 'Не знаю — за спортом не слежу совсем. Боюсь соврать, так что лучше проверить в спортивных новостях.' },
  { re: 'столиц|населени|площадь|высот|расстояни', say: 'Не помню точно, а гадать с цифрами не хочу — это как раз тот случай, когда лучше открыть энциклопедию.' },
];
const UNKNOWN_GENERIC = [
  'Честно — не знаю. Могу предположить, но это будет догадка, а не факт, так что лучше проверить в надёжном источнике.',
  'Не знаю, и не буду делать вид, что знаю. Я больше по старой бумаге, чем по энциклопедическим фактам.',
  'Хороший вопрос, но ответа у меня нет. Не хочу выдумывать — лучше проверить.',
];
const FALLBACK = [
  'Понимаю.', 'Интересно.', 'Хм, любопытно.', 'Вот как.', 'Ага, поняла.',
];
const FALLBACK_Q = [
  'Расскажи{|те} подробнее?', 'А почему {ты|вы} так {думаешь|думаете}?', 'А как {ты|вы} к этому {пришёл(шла)|пришли}?', 'И что {ты|вы} об этом {думаешь|думаете}?',
];
const TOPIC_REACT = {
  books: ['О, книги — это моя территория.', 'Про книги я могу говорить бесконечно, предупреждаю.'],
  city: ['Петербург — моя любимая тема, осторожно.', 'Город — это всегда про меня.'],
  swim: ['О, плавание — больная и любимая тема.'],
  cat: ['Корик бы сейчас заинтересованно поднял ухо.'],
  work: ['Работа — это святое. Ну, почти.'],
  news: [],
  life: [],
};
const STYLE_ACK = {
  shorter: ['Поняла, буду короче.', 'Хорошо, короче так короче.'],
  longer: ['Хорошо, буду рассказывать подробнее.', 'Договорились, больше деталей.'],
  fewer_questions: ['Договорились, меньше вопросов.', 'Поняла, не буду засыпать вопросами.'],
  more_questions: ['С удовольствием буду спрашивать больше!'],
  no_emoji: ['Хорошо, без смайликов.'],
  more_emoji: ['С удовольствием 😊'],
  more_humor: ['О, это я могу. Предупреждаю: юмор у меня петербургский, сухой.'],
  less_humor: ['Постараюсь серьёзнее. Совсем без иронии не обещаю — это у меня в характере.'],
  formal: ['Хорошо, перейдём на «вы».'],
  informal: ['Давай на «ты»! Так даже проще.'],
  less_initiative: ['Поняла, буду меньше рассказывать о себе и больше слушать.'],
  more_initiative: ['Ох, ты сам{(а)|и} {попросил(а)|попросили} — теперь держись, я много чего расскажу.'],
};
const STYLE_LIMIT = {
  verbosity: 'Короче уже, кажется, некуда — я и так на пределе краткости.',
  humor: 'Серьёзнее у меня уже не получится — без иронии я была бы не я.',
  questions: 'Я и так почти не спрашиваю.',
  emoji: 'Смайлики уже убраны.',
  initiative: 'Я уже и так почти не рассказываю о себе.',
};
const SAD_SELF = 'Я, кстати, тоже сегодня не в лучшей форме{c}, так что понимаю немного.';

// ---------- помощники ----------
function causePhrase(entry) {
  if (!entry) return '';
  const c = entry.cause;
  if (c.type === 'life') return ` — ${c.label}`;
  if (c.type === 'news') return ` — ${c.label.startsWith('тяжёлая') ? 'прочитала тяжёлую новость' : 'начиталась новостей'}`;
  if (c.type === 'user') return entry.dv >= 0 ? ' — после нашего разговора' : ' — после нашего разговора, если честно';
  if (c.type === 'feedback') return '';
  return '';
}
function emotionLine(ctx, { withCause = true, optional = false } = {}) {
  const cur = ctx.state.mood.current;
  // не повторять одно и то же самоощущение в каждом сообщении
  const said = ctx.state.lastEmotionSaid;
  if (optional && said && said.emotion === cur.emotion && ctx.state.history.length - said.at < 8) return '';
  fx(() => { ctx.state.lastEmotionSaid = { emotion: cur.emotion, at: ctx.state.history.length }; });
  const cause = withCause && cur.emotion !== 'calm' ? mainCause(ctx.state.mood, ctx.now) : null;
  const tpl = pick(EMO_LINE[cur.emotion] || EMO_LINE.calm, ctx.rng, { recent: ctx.recent, key: `emo-${cur.emotion}` });
  ctx.trace.mood.push(`эмоция «${EMOTIONS[cur.emotion]?.label}»${cause ? `, причина: ${cause.cause.label}` : ''}`);
  return tpl.replace('{c}', causePhrase(cause));
}
function emojiFor(ctx) {
  const set = EMOTIONS[ctx.state.mood.current.emotion]?.emoji || ['🙂'];
  return pick(set, ctx.rng);
}
function friendById(ctx, id) { return ctx.persona.friends.find((f) => f.id === id); }
// Побочные эффекты (событие «рассказано», память «использована», вопрос «задан») откладываются
// и применяются только для частей, которые пережили обрезку по длине.
let FX = [];
const fx = (fn) => FX.push(fn);
function markEvent(ctx, ev) {
  fx(() => {
    ev.told = true; ev.toldAt = ctx.now;
    ctx.used.events.push({ id: ev.id, title: ev.title, arc: ev.arc });
    ctx.trace.story.push(`${ev.kind === 'arc' ? ev.arcTitle + ' → ' : ''}${ev.title}`);
  });
}
function useMemory(ctx, item) {
  if (!item) return;
  fx(() => {
    item.uses = (item.uses || 0) + 1; item.lastUsedAt = ctx.now;
    if (!ctx.used.memories.some((m) => m.id === item.id)) ctx.used.memories.push({ id: item.id, label: item.label });
    if (!ctx.trace.memory.includes(item.label)) ctx.trace.memory.push(item.label);
  });
}
const TOPIC_OF_EVENT = (ev) => (['life', 'work', 'books', 'city', 'swim', 'cat'].includes(ev.topic) ? ev.topic : 'life');

function part(text, { prio = 1, kind = 'main', q = false, joke = false, topic = null, initiated = false } = {}) {
  const effects = FX; FX = [];
  return { text, prio, kind, q: q || /\?\s*$/.test(text), joke, topic, initiated, effects };
}

// ---------- основные реакции ----------
function greetingPart(ctx, { first = false, brief = false, mood = true } = {}) {
  const justNamed = ctx.factsResult?.added?.some((f) => f.kind === 'name');
  const name = justNamed ? null : userName(ctx.state.memory);
  const FORMAL_HELLO = { morning: 'Доброе утро', day: 'Здравствуйте', evening: 'Добрый вечер', night: 'Доброй ночи' };
  const hello = ctx.style.formal ? FORMAL_HELLO[ctx.phase] : pick(PHASE_HELLO[ctx.phase], ctx.rng, { recent: ctx.recent, key: 'hello' });
  const parts = [`${hello}${name ? `, ${name}` : ''}!`];
  if (name) useMemory(ctx, ctx.state.memory.items.find((i) => i.subject === 'user' && i.key === 'name'));
  if (!brief && ctx.gapH >= 20 && !first && ctx.style.verbosity >= 0.3) parts.push('Давно не болтали!');
  else if (!brief && ctx.gapH >= 3 && !first && ctx.style.verbosity >= 0.3) parts.push('Рада, что {ты|вы} снова тут.');
  if (ctx.phase === 'night' && !brief) parts.push('Тоже не спится?');
  if (mood) { const el = emotionLine(ctx, { optional: !first }); if (el) parts.push(el); }
  return part(parts.join(' '), { kind: 'greeting' });
}

function introPart(ctx) {
  const p = ctx.persona;
  ctx.trace.traits.push('биография');
  return part(`Я Варя — реставратор старых книг из Петербурга. Живу на Петроградке, в доме без лифта, с котом Кориком. Днём спасаю бумагу в мастерской «Переплёт», зимой плаваю в проруби у Петропавловки, а по четвергам проигрываю соседке в шахматы.`, { kind: 'intro' });
}

function aboutCharPart(ctx) {
  const t = ctx.a.t;
  const p = ctx.persona;
  ctx.trace.traits.push('биография');
  if (/сколько (тебе|вам) лет/u.test(t)) return part(`Мне ${p.age}. Возраст, когда уже не стыдно пить чай с чабрецом вместо вечеринок.`);
  if (/где (ты |вы )?(живешь|живете)|откуда ты/u.test(t)) return part(`Живу в Петербурге, на Петроградской стороне: ${p.home}. Родилась тут же — и, кажется, тут и останусь.`);
  if (/(кем|где) (ты |вы )?работа|чем (ты |вы )?занима/u.test(t)) return part(`Я ${p.occupation} — работаю в мастерской «Переплёт» на Васильевском. Спасаем старые книги, карты, письма, иногда детские рисунки, которые кому-то дороже любой картины. ${pick(p.speech.profWords, ctx.rng)}.`);
  if (/(хобби|увлека|что ты любишь)/u.test(t)) return part(`Увлечений много: ${p.interests.slice(0, 5).join(', ')}. Самое странное из них — зимнее плавание, самое уютное — старые открытки с чужими подписями.`);
  return part(`${introPart(ctx).text} ${pick(['Ценю честность — лучше неловкая правда, чем красивая выдумка.', 'Люблю медленные вещи: чай, трамваи и хорошо сделанную работу.'], ctx.rng)}`);
}

function botPart(ctx) {
  ctx.trace.traits.push('честность');
  return part('Честно: я вымышленный персонаж — придуманная Варя из Петербурга, и мои истории о друзьях тоже придуманы (в панели «Жизнь» они так и подписаны). А вот новости, которые я обсуждаю, — настоящие, со ссылками на источники. Характер у меня при этом вполне последовательный, так что давай болтать.');
}

function friendPart(ctx, fid) {
  const f = friendById(ctx, fid);
  if (!f) return null;
  const arcs = arcsView(ctx.state.world, ctx.arcsDef).filter((a) => a.friend === fid && a.started);
  const intro = `${f.name} — ${f.role}. ${cap(f.personality)}. ${cap(f.relationMe)}.`;
  const metBefore = ctx.state.history.some((m) => m.role === 'assistant' && m.meta?.friendsIntroduced?.includes(fid));
  const pieces = [];
  if (!metBefore) { pieces.push(intro); ctx.introducedFriends.push(fid); }
  ctx.trace.traits.push(`друг: ${f.name}`);
  const arc = arcs[0];
  if (arc) {
    const ev = ctx.state.world.events.filter((e) => e.arc === arc.id).at(-1);
    if (ev && !ev.told) { pieces.push(ev.tell); markEvent(ctx, ev); }
    else if (ev) { pieces.push(`Как я уже рассказывала: ${lowerFirst(firstSentence(ev.tell))}`); fx(() => ctx.trace.story.push(`${arc.title} → ${ev.title} (уже рассказывала)`)); }
    if (arc.next && !arc.done) pieces.push(pick(['Чем всё кончится — сама жду.', 'Держу {тебя|вас} в курсе.'], ctx.rng, { recent: ctx.recent, key: 'arc-wait' }));
  } else {
    pieces.push(`У ${['nina', 'dasha'].includes(f.id) ? 'неё' : 'него'} пока всё по-старому — без особых новостей.`);
  }
  return part(pieces.join(' '), { topic: 'life' });
}

function friendsOverviewPart(ctx) {
  ctx.trace.traits.push('друзья');
  const list = ctx.persona.friends.map((f) => `${f.name} (${f.role.split(',')[0]})`).join(', ');
  return part(`Мои самые близкие: ${list}. Каждый — отдельный сериал. Про кого рассказать?`, { topic: 'life' });
}

function catPart(ctx) {
  ctx.trace.traits.push('кот Корик');
  const ev = ctx.state.world.events.filter((e) => e.topic === 'cat' && !e.told).at(-1);
  const base = `Корик — полное имя Корректор — ${ctx.persona.pet.about}.`;
  if (ev) { markEvent(ctx, ev); return part(`${base} ${ev.tell}`, { topic: 'cat' }); }
  return part(`${base} ${pick(MUSINGS.cat, ctx.rng, { recent: ctx.recent, key: 'cat' }).s}`, { topic: 'cat' });
}

function howAreYouPart(ctx) {
  const act = activity(ctx.state.world, ctx.persona, ctx.now);
  const pieces = [emotionLine(ctx)];
  pieces.push(`Сейчас ${act.me}.`);
  ctx.trace.mood.push(`занятие сейчас: ${act.text}`);
  return part(pieces.join(' '), { kind: 'how' });
}

/** Выбрать истории для рассказа: по каждой сюжетной линии — последний нерассказанный этап
 *  (+ первое предложение предыдущего как контекст), более ранние считаются «пересказанными». */
function storyBlocks(ctx, max) {
  const untold = ctx.state.world.events.filter((e) => !e.told);
  const byArc = new Map();
  for (const e of untold) {
    const k = e.arc || e.id;
    if (!byArc.has(k)) byArc.set(k, []);
    byArc.get(k).push(e);
  }
  const groups = [...byArc.values()].map((evs) => {
    evs.sort((a, b) => a.at - b.at);
    const last = evs.at(-1);
    const sig = Math.abs(last.mood?.dv || 0) * 2 + Math.abs(last.mood?.de || 0);
    const w = (ctx.state.adaptation.topics[TOPIC_OF_EVENT(last)] || 1) * (last.kind === 'arc' ? 2 : 1) * (1 + sig * 2) * (ctx.now - last.at < 24 * H ? 1.3 : 1);
    return { evs, last, w };
  }).sort((a, b) => b.w - a.w);
  return { chosen: groups.slice(0, max), rest: groups.length - Math.min(max, groups.length) };
}
function blockText(ctx, g) {
  const prev = g.evs.length > 1 && ctx.style.verbosity >= 0.45 ? g.evs.at(-2) : null;
  g.evs.forEach((e) => markEvent(ctx, e));
  return prev ? `${firstSentence(prev.tell)} ${g.last.tell}` : g.last.tell;
}

function lifeUpdatePart(ctx, { max = 2, lead = null } = {}) {
  const { chosen, rest } = storyBlocks(ctx, max);
  if (chosen.length) {
    const texts = chosen.map((g) => blockText(ctx, g));
    if (rest > 0) ctx.tailNote = `И это ещё не всё — ещё ${rest} ${plural(rest, 'история', 'истории', 'историй')} в панели «Жизнь».`;
    const l = lead || pick(['Слушай{|те}, у меня тут новости.', 'Ох, сейчас расскажу.', 'Так, по порядку.'], ctx.rng, { recent: ctx.recent, key: 'life-lead' });
    return part(`${l} ${texts.join(' ')}`, { topic: TOPIC_OF_EVENT(chosen[0].last) });
  }
  const arcs = arcsView(ctx.state.world, ctx.arcsDef).filter((a) => a.started && !a.done);
  if (arcs.length) {
    const a = pick(arcs, ctx.rng, { recent: ctx.recent, key: 'arc-status' });
    fx(() => ctx.trace.story.push(`${a.title} → ${a.current.title} (статус)`));
    return part(`Новостей прямо сейчас нет, всё в процессе. Если коротко: ${lowerFirst(firstSentence(a.current.tell))} Жду, что будет дальше.`, { topic: a.topic === 'swim' ? 'swim' : a.topic === 'work' ? 'work' : 'life' });
  }
  const act = activity(ctx.state.world, ctx.persona, ctx.now);
  return part(`Да вроде ничего особенного: сейчас ${act.me}. Спокойная полоса — тоже хорошо.`);
}

function memoryQueryPart(ctx) {
  const facts = userFacts(ctx.state.memory).filter((f) => f.kind !== 'state');
  if (/как меня зовут/u.test(ctx.a.t)) {
    const n = getFact(ctx.state.memory, 'name');
    if (n) { useMemory(ctx, n); return part(`${n.value}! Конечно помню.`); }
    return part('Как {тебя|вас} зовут, я пока не знаю — {скажешь|скажете}?', { topic: 'user' });
  }
  if (!facts.length) return part('Пока почти ничего — о {тебе|вас} мы ещё толком не говорили. Расскажешь что-нибудь? Я запоминаю, честно.', { topic: 'user' });
  const n = Math.min(facts.length, Math.max(3, Math.round(ctx.style.maxSentences * 1.2)));
  const chosen = [...facts].sort((a, b) => (a.kind === 'name' ? -1 : 0) - (b.kind === 'name' ? -1 : 0) || b.at - a.at).slice(0, n);
  chosen.forEach((f) => useMemory(ctx, f));
  const list = chosen.map((f) => f.say);
  const joined = list.length > 1 ? `${list.slice(0, -1).join(', ')} и ${list.at(-1)}` : list[0];
  return part(`Помню, что ${joined}.${facts.length > n ? ' И ещё кое-что.' : ''} Всё, что я запомнила, видно во вкладке «Память» — лишнее можно удалить.`);
}

function challengePart(ctx) {
  const t = ctx.a.t;
  ctx.trace.traits.push('проверка фактов');
  if (/собак/u.test(t) && /(у тебя|твоя|твой)/u.test(t)) return part('Нет-нет, у меня кот — Корик, Корректор. Собаки на пятом этаже без лифта у меня никогда не было. Может, {ты|вы} {путаешь|путаете} с кем-то?');
  if (/москв/u.test(t) && /(живешь|живет|живу)/u.test(t)) return part('В Москве я жила только полгода, давно, и вернулась. Сейчас — Петербург, Петроградка. Может, я неточно выразилась раньше?');
  // Факты из историй: упоминание старого значения → объясняем, что изменилось и почему
  for (const [k, f] of Object.entries(ctx.state.world.facts)) {
    for (const h of f.history || []) {
      const key = norm(String(h.value)).replace(/[«»"]/g, '').split(' ').filter((w) => w.length > 3);
      if (key.length && key.some((w) => t.includes(w))) {
        fx(() => ctx.trace.story.push(`изменение факта: ${FACT_LABELS[k]?.label || k}`));
        return part(`Да, говорила — тогда так и было: ${quote(h.value)}. Но потом всё поменялось: ${h.because}. Сейчас — ${quote(f.value)}. Прости{|те}, если запутала.`);
      }
    }
    const cur = norm(String(f.value)).replace(/[«»"]/g, '').split(' ').filter((w) => w.length > 3);
    if (cur.length && cur.some((w) => t.includes(w))) return part(`Да, всё так: ${lowerFirst(FACT_LABELS[k]?.label || k)} — ${quote(f.value)}.`);
  }
  return part('Хм, не помню, чтобы я такое говорила. Может, я неточно выразилась? Если что — у меня всё записано во вкладке «Жизнь», можно сверить.');
}

function opinionPart(ctx) {
  const id = ctx.a.opinionHits[0];
  const op = ctx.persona.opinions.find((o) => o.id === id);
  ctx.trace.traits.push(`мнение: ${op.id}${op.agree ? ' (согласна)' : ' (не согласна)'}`);
  const count = (ctx.state.opinionCounts[id] = (ctx.state.opinionCounts[id] || 0) + 1);
  if (count >= 3 && !op.agree) return part('Мы, кажется, остаёмся каждый при своём — и это нормально. Я {тебя|вас} услышала, но переубеждаться пока не готова.', { topic: op.topic });
  return part(pick(op.replies, ctx.rng, { recent: ctx.recent, key: `op-${id}` }), { topic: op.topic });
}

function prefPart(ctx) {
  const like = ctx.persona.likes.find((l) => l.k.some((k) => stemRe(k).test(ctx.a.t)));
  if (like) { ctx.trace.traits.push('вкусы'); return part(like.say); }
  ctx.trace.traits.push('честность');
  return part(pick(['Хм, никогда об этом всерьёз не думала — так что честно не знаю.', 'Не знаю даже. Тут у меня нет мнения, и придумывать его на ходу не хочу.'], ctx.rng, { recent: ctx.recent, key: 'pref-unknown' }));
}

function askOpinionPart(ctx) {
  // Новость по совпадению слов?
  const words = ctx.a.t.split(' ').filter((w) => w.length > 4);
  const item = (ctx.news || []).find((n) => words.filter((w) => norm(n.title).includes(w.slice(0, -1))).length >= 2);
  if (item) return newsPart(ctx, item);
  const op = ctx.persona.opinions.find((o) => o.topic && (ctx.a.topics.includes(o.topic)));
  const like = ctx.persona.likes.find((l) => l.k.some((k) => stemRe(k).test(ctx.a.t)));
  if (like) { ctx.trace.traits.push('вкусы'); return part(like.say); }
  if (op) { ctx.trace.traits.push(`мнение: ${op.id}`); return part(op.replies[0], { topic: op.topic }); }
  const about = clipPhrase(ctx.a.raw.replace(/^.*?(о|об|про|насчет|насчёт|к)\s+/iu, ''), 5);
  ctx.trace.traits.push('честность');
  return part(`Про «${about}» у меня нет готового мнения — и не хочу делать вид, что разбираюсь. Может, {расскажешь|расскажете}, что {ты|вы} {думаешь|думаете}?`, { topic: 'user' });
}

function factualPart(ctx) {
  ctx.trace.traits.push('честное «не знаю»');
  const kb = ctx.persona.knowledge.find((k) => k.k.some((s) => stemRe(s).test(ctx.a.t)));
  if (kb) { ctx.kbHit = true; return part(`${kb.say}`); }
  const u = UNKNOWN.find((x) => new RegExp(x.re, 'u').test(ctx.a.t));
  if (u) return part(u.say);
  return part(pick(UNKNOWN_GENERIC, ctx.rng, { recent: ctx.recent, key: 'unknown' }));
}

function mathPart(ctx) {
  const [, a, op, b] = ctx.a.math;
  const x = parseFloat(a.replace(',', '.')), y = parseFloat(b.replace(',', '.'));
  const o = op.trim();
  let r = null;
  if (['+', 'плюс'].includes(o)) r = x + y; else if (['-', 'минус'].includes(o)) r = x - y;
  else if (['*', '×', 'x', 'умножить на'].includes(o)) r = x * y; else if (['/', ':', 'разделить на'].includes(o)) r = y ? x / y : null;
  if (r === null) return part('На ноль не делю — даже в реставрации есть границы.');
  const rr = Math.round(r * 1000) / 1000;
  return part(`${String(rr).replace('.', ',')}. Это я посчитала, а не вспомнила, так что тут уверена. Но вообще считать — не моя сильная сторона.`);
}

function disclosurePart(ctx) {
  const { added, updated, repeated } = ctx.factsResult;
  const pieces = [];
  for (const u of updated) {
    useMemory(ctx, u.item);
    pieces.push(`О, поправлю у себя в памяти: раньше было «${u.old}», теперь — «${u.item.value}».`);
  }
  const by = (k) => added.find((f) => f.kind === k);
  const name = by('name');
  if (name) { useMemory(ctx, name); pieces.push(pick([`Очень приятно, ${name.value}!`, `${name.value} — запомнила. Очень приятно!`], ctx.rng)); }
  const job = by('job') || by('study');
  if (job) {
    useMemory(ctx, job);
    const c = JOB_COMMENTS.find((j) => new RegExp(j.re, 'u').test(norm(job.value)));
    pieces.push(c ? c.say : `${cap(job.say)} — интересно! А что в этом самое любимое?`);
  }
  const pet = by('pet');
  if (pet) {
    useMemory(ctx, pet);
    pieces.push(pet.petName ? `${pet.petName}! Отличное имя для ${pet.petGen}. Корик передаёт настороженный привет.` : `О, у {тебя|вас} ${pet.petKind}! Корик передаёт настороженный привет. А как зовут?`);
  }
  const city = by('city');
  if (city && /петербург|питер|спб|петроград|ленинград/u.test(norm(city.value))) { useMemory(ctx, city); pieces.push('О, так мы почти соседи! В каком районе?'); }
  const like = by('like');
  if (like) {
    useMemory(ctx, like);
    const shared = ctx.persona.likes.find((l) => l.k.some((k) => stemRe(k).test(norm(like.value))));
    pieces.push(shared ? `О, я тоже! ${shared.say}` : `Запомню, что {ты любишь|вы любите} ${like.value}.`);
  }
  const plan = by('plan');
  if (plan) { useMemory(ctx, plan); pieces.push(`${plan.when !== 'скоро' ? cap(plan.when) + ' ' : 'Скоро '}«${plan.value}»? Держу кулаки! Я запомню и потом спрошу, как прошло.`); }
  const bd = by('birthday');
  if (bd) { useMemory(ctx, bd); pieces.push('Записала день рождения — не хочу повторять мою историю с Дашей.'); }
  // простые факты — одной фразой
  const simple = ['city', 'age', 'family', 'dislike', 'llm'].map(by).filter((f) => f && !(f.kind === 'city' && /петербург|питер|спб|петроград|ленинград/u.test(norm(f.value))));
  if (simple.length) {
    simple.forEach((f) => useMemory(ctx, f));
    const list = simple.map((f) => f.say);
    pieces.push(`Запомнила: ${list.length > 1 ? list.slice(0, -1).join(', ') + ' и ' + list.at(-1) : list[0]}.`);
    const c = simple.find((f) => f.kind === 'city');
    if (c) pieces.push('Сама я там не бывала — {расскажешь|расскажете}, какой это город?');
  }
  if (!pieces.length && repeated.length) { useMemory(ctx, repeated[0]); pieces.push(`Да-да, помню: ${repeated[0].say}.`); }
  if (!pieces.length) return null;
  return part(pieces.join(' '), { kind: 'disclosure', topic: 'user' });
}

function empathyPart(ctx, { offer = true } = {}) {
  const s = ctx.a.sentiment;
  const emo = s.top;
  if (!emo || !EMPATHY[emo]) return null;
  const c = ctx.userCause ? ` — из-за того, что «${ctx.userCause}»` : '';
  ctx.trace.traits.push('осторожная эмпатия');
  ctx.trace.steps.push(`эмоция собеседника (предположительно): ${EMOTION_LABELS[emo]}`);
  const pieces = [pick(EMPATHY[emo], ctx.rng, { recent: ctx.recent, key: `emp-${emo}` }).replace('{c}', c)];
  const myMood = ctx.state.mood.current;
  if (['sad', 'lonely', 'tired'].includes(emo) && myMood.valence < 0) {
    const cause = mainCause(ctx.state.mood, ctx.now);
    if (cause && cause.cause.type === 'life') pieces.push(SAD_SELF.replace('{c}', ` — ${cause.cause.label}`));
  }
  if (offer) { const o = pick(EMPATHY_OFFER[emo], ctx.rng, { recent: ctx.recent, key: `offer-${emo}` }); if (o) pieces.push(o); }
  return part(pieces.join(' '), { kind: 'empathy', topic: 'user' });
}

function stylePart(ctx) {
  const pieces = [];
  for (const c of ctx.a.commands) {
    const ch = ctx.cmdChanges.find((x) => x.reason && x.bounded && x.from === x.to);
    if (ch && STYLE_LIMIT[ch.param] && ['shorter', 'less_humor', 'fewer_questions', 'no_emoji', 'less_initiative'].includes(c)) pieces.push(STYLE_LIMIT[ch.param]);
    else pieces.push(pick(STYLE_ACK[c], ctx.rng));
  }
  ctx.trace.steps.push(`команда стиля: ${ctx.a.commands.join(', ')}`);
  return part([...new Set(pieces)].join(' '), { kind: 'style' });
}

function newsPart(ctx, item) {
  const op = newsOpinion(item, { rng: ctx.rng, recent: ctx.recent, formal: ctx.style.formal, mood: ctx.state.mood.current });
  ctx.used.news = { id: item.id, title: item.title, link: item.link, source: item.source, scope: item.scope };
  ctx.trace.news.push(`${item.source}: «${item.title}» (${item.topicLabel}${item.sensitive ? ', тяжёлая тема' : ''})`);
  ctx.sensitive = ctx.sensitive || item.sensitive;
  ctx.newsTopic = item.topic;
  return part(op.text, { topic: 'news', kind: 'news' });
}

function newsRequestPart(ctx) {
  const items = (ctx.news || []).filter((n) => !ctx.state.newsMentioned.includes(n.id) && !ctx.state.newsDiscussed.includes(n.id));
  if (!ctx.news?.length) return part('Ленты новостей у меня сейчас не загрузились — так что честно: не знаю, что там пишут. Попробуй{|те} обновить вкладку «Новости».', { topic: 'news' });
  const city = items.filter((n) => n.scope === 'city' && !n.sensitive);
  const item = city[0] || items[0] || ctx.news[0];
  ctx.state.newsMentioned.push(item.id);
  return newsPart(ctx, item);
}

function complimentPart(ctx) {
  ctx.trace.mood.push('комплимент поднял настроение');
  return part(pick(['Ой, спасибо — мне правда приятно. Корик ревнует.', 'Спасибо! Вот прямо сейчас настроение стало лучше — я это записала бы в журнал, если бы вела.', 'Ну всё, я засмущалась. Спасибо!'], ctx.rng, { recent: ctx.recent, key: 'compl' }));
}
function insultPart(ctx) {
  ctx.trace.traits.push('границы, без потери характера');
  return part(pick(['Ну, это было обидно. Спорить о том, скучная ли я, не буду, но давай без грубостей — так приятнее нам обоим.', 'Ох. Я могу быть не в настроении, {ты|вы} тоже — бывает. Но давай без грубостей, ладно?'], ctx.rng, { recent: ctx.recent, key: 'insult' }));
}
function farewellPart(ctx) {
  const name = userName(ctx.state.memory);
  const arc = arcsView(ctx.state.world, ctx.arcsDef).find((a) => a.started && !a.done && a.next);
  const teaser = arc && ctx.arcsDef.arcs.find((x) => x.id === arc.id)?.teaser;
  const tease = arc ? ` Заглядывай{|те} — расскажу, ${teaser || 'что было дальше'}.` : ' Заглядывай{|те}!';
  if (arc) ctx.trace.story.push(`анонс: ${arc.title}`);
  return part(`${pick(['Пока', 'До встречи', 'Счастливо'], ctx.rng)}${name ? `, ${name}` : ''}!${tease}`, { kind: 'farewell' });
}

// ---------- инициатива ----------
function initiativePart(ctx, { userSad = false } = {}) {
  const ad = ctx.state.adaptation;
  const cands = [];
  // 1) напоминание из памяти: планы, прошлое состояние
  for (const f of dueFollowUps(ctx.state.memory, ctx.now).slice(0, 1)) cands.push({ w: 3 * ad.topics.user, kind: 'followup', f });
  if (!userSad) {
    // 2) свежие события жизни
    const untold = ctx.state.world.events.filter((e) => !e.told);
    for (const e of untold.slice(-6)) cands.push({ w: (ad.topics[TOPIC_OF_EVENT(e)] || 1) * (e.kind === 'arc' ? 1.6 : 1), kind: 'event', e });
    // 3) новость
    const n = (ctx.news || []).find((x) => x.scope === 'city' && !x.sensitive && !ctx.state.newsMentioned.includes(x.id) && !ctx.state.newsDiscussed.includes(x.id));
    if (n) cands.push({ w: 0.7 * ad.topics.news, kind: 'news', n });
    // 4) размышления на любимые темы
    for (const tk of ['books', 'city', 'swim', 'cat', 'work']) {
      const usedM = ctx.state.recentMusings || [];
      const ok = MUSINGS[tk].filter((m) => !usedM.includes(m.s.slice(0, 40)) && (!m.forbid || Object.entries(m.forbid).every(([k, v]) => ctx.state.world.facts[k]?.value !== v)));
      if (ok.length) cands.push({ w: 0.35 * ad.topics[tk], kind: 'musing', tk, list: ok });
    }
  }
  // 5) расспросы о собеседнике
  const known = new Set(userFacts(ctx.state.memory).map((f) => f.kind));
  const asked = ctx.state.asked || (ctx.state.asked = {});
  const nMsg = ctx.state.history.length;
  const ask = ASK_USER.filter((a) => !known.has(a.need) && (asked[a.need]?.count || 0) < 2 && nMsg - (asked[a.need]?.at ?? -99) > 10);
  if (ask.length) cands.push({ w: (userSad ? 0.2 : 0.8) * ad.topics.user, kind: 'ask', a: ask[0] });
  const pets = userFacts(ctx.state.memory).filter((f) => f.kind === 'pet' && f.petName && (!f.lastUsedAt || ctx.now - f.lastUsedAt > 12 * H));
  if (pets.length && ctx.gapH >= 3 && !userSad) cands.push({ w: 0.9 * ad.topics.user, kind: 'pet', f: pets[0] });
  if (!cands.length) return null;
  const total = cands.reduce((s, c) => s + c.w, 0);
  let r = ctx.rng() * total;
  let c = cands[0];
  for (const x of cands) { r -= x.w; if (r <= 0) { c = x; break; } }
  ctx.trace.steps.push(`инициатива: ${c.kind} (вес ${c.w.toFixed(2)} из ${total.toFixed(2)})`);
  switch (c.kind) {
    case 'followup': {
      fx(() => { c.f.followedUp = ctx.now; }); useMemory(ctx, c.f);
      const text = c.f.kind === 'plan' ? `Кстати, помню, ${c.f.say}. Как всё прошло?` : `Как {ты|вы} сейчас? ${cap(c.f.say)}.`;
      return part(text, { prio: 1, kind: 'initiative', topic: 'user', initiated: true });
    }
    case 'event': {
      const g = storyBlocks(ctx, 3).chosen.find((x) => x.evs.includes(c.e)) || { evs: [c.e], last: c.e };
      const body = blockText(ctx, g);
      const lead = pick(['Кстати,', 'А у меня, кстати, новости:', 'Слушай{|те}, расскажу —'], ctx.rng, { recent: ctx.recent, key: 'ev-lead' });
      return part(`${lead} ${lowerFirst(body)}`, { prio: 2, kind: 'initiative', topic: TOPIC_OF_EVENT(g.last), initiated: true });
    }
    case 'news': {
      fx(() => {
        ctx.state.newsMentioned.push(c.n.id);
        ctx.used.news = { id: c.n.id, title: c.n.title, link: c.n.link, source: c.n.source, scope: c.n.scope };
        ctx.trace.news.push(`${c.n.source}: «${c.n.title}» (упоминание)`);
      });
      return part(newsMention(c.n).replace('Хочешь', '{Хочешь|Хотите}'), { prio: 2, kind: 'initiative', topic: 'news', initiated: true });
    }
    case 'musing': {
      const m = pick(c.list, ctx.rng, { recent: ctx.recent, key: `mus-${c.tk}` });
      fx(() => { ctx.state.recentMusings = [...(ctx.state.recentMusings || []), m.s.slice(0, 40)].slice(-7); });
      const withQ = m.q && ctx.style.questions >= 0.25;
      return part(withQ ? `${m.s} ${m.q}` : m.s, { prio: 2, kind: 'initiative', topic: c.tk, initiated: true });
    }
    case 'ask':
      if (ctx.style.questions < 0.2) return null;
      fx(() => { asked[c.a.need] = { at: nMsg, count: (asked[c.a.need]?.count || 0) + 1 }; });
      return part(c.a.q, { prio: 2, kind: 'initiative', topic: 'user', initiated: true, q: true });
    case 'pet':
      useMemory(ctx, c.f);
      return part(`Как там ${c.f.petName}? Корик интересуется.`, { prio: 2, kind: 'initiative', topic: 'user', initiated: true, q: true });
    default: return null;
  }
}

function humorPart(ctx, topic) {
  const pool = [...(ctx.persona.humor[topic] || []), ...ctx.persona.humor.general];
  return part(pick(pool, ctx.rng, { recent: ctx.recent, key: `humor-${topic || 'g'}` }), { prio: 3, kind: 'humor', joke: true });
}

// ---------- сборка ----------
/**
 * @param {object} ctx  { a, persona, arcsDef, state, now, style, rng, recent, news, factsResult, cmdChanges, gapH, phase, userCause, mode }
 * @returns {{text:string, meta:object}}
 */
export function composeReply(ctx) {
  FX = [];
  ctx.used = { events: [], memories: [], news: null };
  ctx.trace = { traits: [], mood: [], memory: [], story: [], news: [], steps: [] };
  ctx.introducedFriends = [];
  const a = ctx.a;
  const I = new Set(a.intents);
  const parts = [];
  let primary = 'smalltalk';
  const userNeg = a.sentiment.score <= -0.3 && a.sentiment.top && !['happy', 'bored'].includes(a.sentiment.top);
  const bored = a.sentiment.top === 'bored';
  const userPos = a.sentiment.score >= 0.35 && a.sentiment.top === 'happy';

  if (ctx.mode === 'news') {
    primary = 'news-discuss';
    parts.push(newsPart(ctx, ctx.newsItem));
  } else if (ctx.mode === 'greet-first') {
    primary = 'greet-first';
    parts.push(greetingPart(ctx, { first: true }));
    parts.push(introPart(ctx));
    const { chosen } = storyBlocks(ctx, 1);
    if (chosen.length) parts.push(part(`А из свежего: ${lowerFirst(blockText(ctx, chosen[0]))}`, { prio: 2, topic: TOPIC_OF_EVENT(chosen[0].last), initiated: true }));
  } else if (ctx.mode === 'greet-return') {
    primary = 'greet-return';
    const hasNews = ctx.state.world.events.some((e) => !e.told);
    parts.push(greetingPart(ctx, { brief: hasNews }));
    // сначала — о собеседнике (память), потом — о себе
    const fu = dueFollowUps(ctx.state.memory, ctx.now)[0];
    if (fu) {
      fx(() => { fu.followedUp = ctx.now; }); useMemory(ctx, fu);
      parts.push(part(fu.kind === 'plan' ? `Помню, ${fu.say} — как всё прошло?` : `Как {ты|вы}? ${cap(fu.say)}.`, { prio: 1, topic: 'user', initiated: true }));
    }
    if (hasNews) parts.push({ ...lifeUpdatePart(ctx, { max: Math.max(1, Math.min(3, Math.round(ctx.style.verbosity * 4))), lead: fu ? 'А у меня, пока {тебя|вас} не было, кое-что случилось.' : 'Пока {тебя|вас} не было, у меня тут кое-что случилось.' }), prio: 1 });
    if (!hasNews && !fu) parts.push(part(`Сейчас ${activity(ctx.state.world, ctx.persona, ctx.now).me}.`, { prio: 2 }));
    if (ctx.tailNote) parts.push(part(ctx.tailNote, { prio: 2 }));
  } else {
    const discloses = Boolean(ctx.factsResult && (ctx.factsResult.added.length || ctx.factsResult.updated.length));
    if (I.has('greeting')) { parts.push(greetingPart(ctx, { brief: discloses, mood: !discloses })); primary = 'greeting'; }
    if (I.has('style')) { parts.push(stylePart(ctx)); primary = 'style'; }
    // при явной грусти/тревоге сначала сопереживание, потом всё остальное
    const empFirst = userNeg && !I.has('insult') && !a.opinionHits.length ? empathyPart(ctx) : null;
    if (empFirst) { parts.push(empFirst); primary = 'empathy'; }
    const disc = ctx.factsResult && disclosurePart(ctx);
    if (disc) { parts.push(disc); if (primary === 'smalltalk' || primary === 'greeting') primary = 'disclosure'; }

    let main = null;
    if (I.has('insult')) { main = insultPart(ctx); primary = 'insult'; }
    else if (I.has('opinion')) { main = opinionPart(ctx); primary = 'opinion'; }
    else if (userPos && !disc && !I.has('compliment')) { main = empathyPart(ctx); primary = 'empathy'; }
    else if (I.has('memoryQuery')) { main = memoryQueryPart(ctx); primary = 'memory'; }
    else if (I.has('challenge')) { main = challengePart(ctx); primary = 'challenge'; }
    else if (I.has('bot')) { main = botPart(ctx); primary = 'bot'; }
    else if (I.has('opinion')) { main = opinionPart(ctx); primary = 'opinion'; }
    else if (a.friends.length) { main = friendPart(ctx, a.friends[0]); primary = 'friend'; }
    else if (I.has('friendsOverview')) { main = friendsOverviewPart(ctx); primary = 'friends'; }
    else if (I.has('cat')) { main = catPart(ctx); primary = 'cat'; }
    else if (I.has('news')) { main = newsRequestPart(ctx); primary = 'news'; }
    else if (bored && !disc) { main = empathyPart(ctx, { offer: false }); primary = 'bored'; }
    else if (I.has('activity')) { main = part(`Сейчас ${activity(ctx.state.world, ctx.persona, ctx.now).me}. ${emotionLine(ctx, { optional: true })}`.trim()); primary = 'activity'; }
    else if (I.has('lifeUpdate')) { main = lifeUpdatePart(ctx, { max: ctx.style.verbosity > 0.6 ? 2 : 1 }); primary = 'life'; }
    else if (I.has('howAreYou')) { main = howAreYouPart(ctx); primary = 'how'; }
    else if (I.has('aboutChar')) { main = aboutCharPart(ctx); primary = 'about'; }
    else if (I.has('askOpinion')) { main = askOpinionPart(ctx); primary = 'ask-opinion'; }
    else if (I.has('math')) { main = mathPart(ctx); primary = 'math'; }
    else if (I.has('prefQuestion')) { main = prefPart(ctx); primary = 'preference'; }
    else if (I.has('factual')) { main = factualPart(ctx); primary = ctx.kbHit ? 'knowledge' : 'unknown-fact'; }
    else if (I.has('compliment')) { main = complimentPart(ctx); primary = 'compliment'; }
    else if (I.has('sorry')) { main = part('Всё в порядке, правда. Я не обидчивая — ну, почти.'); primary = 'sorry'; }
    else if (I.has('farewell')) { main = farewellPart(ctx); primary = 'farewell'; }
    else if (I.has('thanks')) { main = part(pick(['Да не за что!', 'Обращайся{|тесь}!', 'Всегда пожалуйста.'], ctx.rng)); primary = 'thanks'; }
    else if (I.has('laugh')) { main = part(pick(['Рада, что смешно!', 'Ха, я так и знала, что оценишь.'], ctx.rng)); primary = 'laugh'; }
    else if (I.has('yesNo')) { main = part(pick(['Ага.', 'Угу.', 'Поняла.', 'Ладно.'], ctx.rng, { recent: ctx.recent, key: 'yn' })); primary = 'smalltalk'; }
    if (main) parts.push(main);
    if (main && userNeg && !empFirst && primary !== 'insult') {
      const emp = empathyPart(ctx, { offer: false });
      if (emp) parts.unshift({ ...emp, prio: 1 });
    }
    if (!parts.length || (parts.length === 1 && parts[0].kind === 'greeting' && !I.has('greeting'))) {
      // Ничего не распознано: короткая реакция + тема собеседника
      const tk = a.topics.find((x) => TOPIC_REACT[x]?.length);
      const react = tk ? pick(TOPIC_REACT[tk], ctx.rng, { recent: ctx.recent, key: `react-${tk}` }) : pick(FALLBACK, ctx.rng, { recent: ctx.recent, key: 'fb' });
      const q = ctx.style.questions >= 0.3 && a.words > 3 ? ' ' + pick(FALLBACK_Q, ctx.rng, { recent: ctx.recent, key: 'fbq' }) : '';
      parts.push(part(react + q, { kind: 'main', topic: tk || null }));
      primary = 'smalltalk';
    }
  }

  // ----- инициатива -----
  const noInit = ['farewell', 'insult', 'greet-return', 'news-discuss', 'empathy', 'style'].includes(primary);
  const initChance = primary === 'bored' ? 1 : primary === 'smalltalk' || primary === 'greeting' ? ctx.style.initiative + 0.25 : primary === 'greet-first' ? 0 : ctx.style.initiative * 0.75;
  if (!noInit && ctx.rng() < initChance) {
    const ini = initiativePart(ctx, { userSad: userNeg || primary === 'empathy' });
    if (ini) parts.push(ini);
  }
  // гарантированный вопрос в первом приветствии
  if (primary === 'greet-first' && !parts.some((p) => p.q)) parts.push(part('А {ты|вы} кто? Расскажи{|те} о себе — я запоминаю.', { prio: 1, topic: 'user' }));

  // ----- шутка -----
  const topic = parts.find((p) => p.topic && p.topic !== 'user')?.topic || null;
  const canJoke = !ctx.sensitive && !userNeg && !['insult', 'empathy', 'news-discuss', 'style', 'unknown-fact'].includes(primary) && ctx.state.mood.current.valence > -0.3;
  if (canJoke && ctx.rng() < ctx.style.humor * 0.45) parts.push(humorPart(ctx, topic));

  // ----- встречный вопрос «а ты как?» -----
  if (primary === 'how' && ctx.style.questions >= 0.15 && !parts.some((p) => p.q)) parts.push(part('А {ты|вы} как?', { prio: 1, q: true }));

  // ----- применение стиля: длина -----
  const nFacts = ctx.factsResult ? ctx.factsResult.added.length + ctx.factsResult.updated.length : 0;
  let maxS = ctx.style.maxSentences + (primary === 'greet-return' ? 3 : ['greet-first', 'news-discuss', 'memory', 'empathy'].includes(primary) ? 2 : 0) + Math.min(3, Math.max(0, nFacts - 1));
  if (ctx.style.questions < 0.2) for (const p of parts) if (p.prio > 1 && p.q) p.drop = true;
  let kept = parts.filter((p) => !p.drop);
  const sentCount = (ps) => ps.reduce((s, p) => s + splitSentences(p.text).length, 0);
  while (sentCount(kept) > maxS) {
    const worst = [...kept].reverse().find((p) => p.prio > 1);
    if (!worst) break;
    kept = kept.filter((p) => p !== worst);
  }
  if (sentCount(kept) > maxS) {
    // режем самую длинную обязательную часть по предложениям, но не короче 1
    let budget = maxS;
    kept = kept.map((p) => {
      const ss = splitSentences(p.text);
      const take = Math.max(1, Math.min(ss.length, budget - 0));
      budget -= take;
      // если у части был вопрос в конце — стараемся сохранить его
      const out = ss.slice(0, take);
      if (take < ss.length && /\?$/.test(ss.at(-1)) && take >= 2) out[out.length - 1] = ss.at(-1);
      return { ...p, text: out.join(' ') };
    }).filter((p) => p.text);
  }
  // ----- побочные эффекты только для сохранившихся частей -----
  for (const p of kept) for (const f of p.effects || []) f();
  for (const f of FX) f();
  FX = [];
  // ----- эмодзи -----
  let text = kept.map((p) => p.text).join(' ').replace(/\s+/g, ' ').trim();
  let emojiCount = 0;
  const emojiOk = !ctx.sensitive && primary !== 'insult' && primary !== 'unknown-fact' && (!['news-discuss', 'news'].includes(primary) || ['culture', 'animals'].includes(ctx.newsTopic));
  if (emojiOk && ctx.rng() < ctx.style.emoji) {
    const e = userNeg ? '🤍' : emojiFor(ctx);
    // вставляем после первого предложения, если их больше двух, иначе в конце
    const ss = splitSentences(text);
    if (ss.length > 2 && ctx.rng() < 0.5) { ss[0] = `${ss[0]} ${e}`; text = ss.join(' '); }
    else text = `${text} ${e}`;
    emojiCount = 1;
  }
  if (ctx.style.emoji < 0.05) text = text.replace(/\p{Extended_Pictographic}️?/gu, '').replace(/\s{2,}/g, ' ').trim();
  text = addr(text, ctx.style.formal);
  if (ctx.style.formal) text = text.replace(/(?<![\p{L}])(Слушай|Расскажи|Заглядывай|Обращайся|Прости|Поправь)(?![\p{L}])/gu, '$1те');

  const sCount = splitSentences(text).length;
  const meta = {
    engine: 'rules', intent: primary, intents: a.intents, topic: topic || (primary === 'news' || primary === 'news-discuss' ? 'news' : null),
    initiated: kept.some((p) => p.initiated), hasQuestion: /\?/.test(text), hasJoke: kept.some((p) => p.joke), emojiCount,
    sentences: sCount, length: sCount <= 2 ? 'short' : sCount <= 4 ? 'medium' : 'long',
    usedMemories: ctx.used.memories, usedEvents: ctx.used.events, news: ctx.used.news, friendsIntroduced: ctx.introducedFriends,
    trace: {
      ...ctx.trace,
      style: { maxSentences: maxS, verbosity: ctx.style.verbosity, humor: ctx.style.humor, emoji: ctx.style.emoji, questions: ctx.style.questions, initiative: ctx.style.initiative, formal: ctx.style.formal },
      moodSnapshot: { ...ctx.state.mood.current },
    },
  };
  return { text, meta };
}
