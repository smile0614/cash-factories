// Память о пользователе: извлечение фактов из реплик (правила), хранение, обновление, напоминания.
import { norm, uid, clipPhrase, cap } from './text.js';

const H = 3600 * 1000;
const SINGLE = new Set(['name', 'age', 'city', 'job', 'study', 'birthday']); // одно значение на ключ

const NAME_STOP = new Set(['Я', 'Не', 'Тоже', 'Просто', 'Очень', 'Уже', 'Тут', 'Там', 'Сегодня', 'Вчера', 'Завтра', 'Да', 'Нет', 'Ну', 'Вот', 'Так', 'Ещё', 'Еще', 'Сейчас', 'Здесь', 'Дома', 'Рад', 'Рада', 'Устал', 'Устала', 'Человек', 'Бот']);
const JOBS = 'программист|программистка|дизайнер|врач|учитель|учительница|преподаватель|преподавательница|студент|студентка|инженер|юрист|бухгалтер|менеджер|медсестра|медбрат|художник|художница|музыкант|журналист|журналистка|переводчик|переводчица|психолог|повар|водитель|продавец|продавщица|архитектор|фотограф|аналитик|маркетолог|школьник|школьница|пенсионер|пенсионерка|тестировщик|тестировщица|разработчик|разработчица|экономист|биолог|химик|физик|ученый|библиотекарь|актер|актриса|писатель|писательница|курьер|строитель|воспитатель|воспитательница|бариста|официант|официантка|блогер|редактор|предприниматель|фрилансер|фрилансерка|дизайнерка|иллюстратор|иллюстраторка|историк|реставратор|копирайтер|сммщик|бизнесмен|военный|полицейский|медик|стоматолог|ветеринар|фармацевт|учёный|продюсер|режиссер|танцор|танцовщица|спортсмен|спортсменка|тренер|кондитер|пекарь|юристка|айтишник|айтишница|сисадмин|джун|тимлид';
const PETS = 'собака|собачка|пес|пёс|щенок|кот|кошка|котик|кошечка|котенок|котёнок|попугай|хомяк|хомячок|черепаха|кролик|морская свинка|крыса|шиншилла|хорек|хорёк|ящерица|рыбки';
const FAMILY = 'брат|сестра|сын|дочь|дочка|муж|жена|парень|девушка|бабушка|дедушка|мама|папа|племянник|племянница|внук|внучка';
const PET_GEN = { собака: 'собаки', собачка: 'собачки', пес: 'пса', 'пёс': 'пса', щенок: 'щенка', кот: 'кота', кошка: 'кошки', котик: 'котика', кошечка: 'кошечки', котенок: 'котёнка', 'котёнок': 'котёнка', попугай: 'попугая', хомяк: 'хомяка', хомячок: 'хомячка', черепаха: 'черепахи', кролик: 'кролика', 'морская свинка': 'морской свинки', крыса: 'крысы', шиншилла: 'шиншиллы', хорек: 'хорька', 'хорёк': 'хорька', ящерица: 'ящерицы', рыбки: 'рыбок' };

const WHEN = [
  { re: /сегодня вечером/u, h: 6, label: 'сегодня вечером' },
  { re: /послезавтра/u, h: 44, label: 'послезавтра' },
  { re: /завтра/u, h: 20, label: 'завтра' },
  { re: /в (понедельник|вторник|среду|четверг|пятницу|субботу|воскресенье)/u, h: 60, label: null },
  { re: /на (этой|следующей) неделе/u, h: 96, label: null },
  { re: /через (неделю)/u, h: 160, label: 'через неделю' },
  { re: /через (пару|несколько|два|три|\d+) (дн\S*)/u, h: 60, label: null },
];
const EVENT_WORDS = 'собеседование|экзамен|сессия|зачет|зачёт|защита|свидание|операция|концерт|выступление|презентация|поездка|отпуск|переезд|день рождения|свадьба|соревнования|прием у врача|приём у врача|встреча|дедлайн|релиз|интервью|контрольная|олимпиада|спектакль|премьера|марафон|экзамены';

function capWord(w) { return w ? w[0].toUpperCase() + w.slice(1) : w; }
function isCapitalized(raw, word) {
  // Имя считаем именем, если в исходном тексте оно с заглавной (или сказано после «зовут»)
  return new RegExp(`(?<![\\p{L}])${word[0].toUpperCase()}${word.slice(1)}`, 'u').test(raw);
}
function cleanTail(s) {
  return clipPhrase(String(s).replace(/\s*[,;(].*$/u, '').replace(/\s+(и|а|но|потому|ведь|так что|когда|если)\s.*$/u, ''), 6);
}

/**
 * Извлечь факты о пользователе из реплики (правила). Возвращает «кандидатов» — без id.
 * @returns {{kind:string, key:string, value:string, label:string, say:string, dueAt?:number, followUp?:string}[]}
 */
export function extractUserFacts(raw, now = Date.now()) {
  const text = String(raw || '');
  const t = norm(text);
  const out = [];
  const push = (f) => { if (f.value && f.value.length <= 60 && !out.some((o) => o.key === f.key && o.value === f.value)) out.push(f); };

  // Имя
  let m = t.match(/(?:меня зовут|мое имя|можешь звать меня|зови меня|называй меня)\s+([a-zа-я-]{2,20})/u);
  if (m && !['не', 'никак'].includes(m[1])) {
    const name = capWord(m[1]);
    push({ kind: 'name', key: 'name', value: name, label: `Зовут ${name}`, say: `{тебя|вас} зовут ${name}` });
  } else {
    m = text.match(/(?:^|[.!?]\s*|,\s*)(?:я|Я)\s*[—–-]?\s+([А-ЯЁ][а-яё]{1,15})(?=[\s,.!)]|$)/u);
    if (m && !NAME_STOP.has(m[1]) && text.length < 120) {
      const name = m[1].replace(/ё/g, 'ё');
      push({ kind: 'name', key: 'name', value: name, label: `Зовут ${name}`, say: `{тебя|вас} зовут ${name}` });
    }
  }
  // Возраст
  m = t.match(/мне\s+(\d{1,2})\s*(год|года|лет)(?![\p{L}])/u);
  if (m) push({ kind: 'age', key: 'age', value: m[1], label: `Возраст: ${m[1]}`, say: `{тебе|вам} ${m[1]} ${m[2]}` });
  // Город
  m = text.match(/(?:я|Я)\s+(?:сейчас\s+|тоже\s+)?(?:живу|живём|живем)\s+(в|во|на)\s+([А-ЯЁ][а-яё-]+(?:[\s-][А-ЯЁ][а-яё-]+)?)/u);
  if (m) push({ kind: 'city', key: 'city', value: `${m[1]} ${m[2]}`, label: `Живёт ${m[1]} ${m[2]}`, say: `{ты живёшь|вы живёте} ${m[1]} ${m[2]}` });
  else if ((m = text.match(/(?:я|Я)\s+(?:родом\s+)?из\s+([А-ЯЁ][а-яё-]+(?:[\s-][А-ЯЁ][а-яё-]+)?)/u))) {
    push({ kind: 'city', key: 'city', value: `из ${m[1]}`, label: `Родом из ${m[1]}`, say: `{ты|вы} из ${m[1]}` });
  }
  // Работа / учёба
  m = t.match(/я\s+работаю\s+((?:в|во|на)\s+[^.,!?;]{2,40}|[а-я-]+(?:ом|ем|ой|ей|ью|кой|цей|цом)(?:\s+[а-я-]+(?:ом|ем|ой|ей))?)/u);
  if (m) {
    const v = cleanTail(m[1]);
    push({ kind: 'job', key: 'job', value: `работает ${v}`, label: `Работает ${v}`, say: `{ты работаешь|вы работаете} ${v}` });
  } else if ((m = t.match(/я\s+по\s+профессии\s+([а-я -]{3,30})/u))) {
    const v = cleanTail(m[1]);
    push({ kind: 'job', key: 'job', value: v, label: `По профессии ${v}`, say: `{ты|вы} по профессии ${v}` });
  } else if ((m = t.match(new RegExp(`(?:^|[\\s,.!])я\\s+(?:—\\s+|-\\s+)?(?:(?:начинающ\\S*|старш\\S*|младш\\S*|ведущ\\S*|обычн\\S*|простой|простая)\\s+)?(${JOBS})(?![\\p{L}])`, 'u')))) {
    push({ kind: 'job', key: 'job', value: m[1], label: `По профессии: ${m[1]}`, say: `{ты|вы} — ${m[1]}` });
  }
  m = t.match(/я\s+учусь\s+((?:в|во|на)\s+[^.,!?;]{2,40})/u);
  if (m) { const v = cleanTail(m[1]); push({ kind: 'study', key: 'study', value: v, label: `Учится ${v}`, say: `{ты учишься|вы учитесь} ${v}` }); }

  // Питомцы: «у меня есть собака Бублик», «мой кот Барсик», «у меня кошка, её зовут Луна»
  const petRe = new RegExp(`(?:у меня(?:\\s+есть|\\s+живет|\\s+живёт)?|мой|моя|мои)\\s+(?:\\S+\\s+)?(${PETS})(?:[^.!?]{0,25}?(?:зовут|по кличке|по имени|—|-|,)\\s*)?\\s*([A-Za-zА-ЯЁа-яё]+)?`, 'iu');
  m = text.match(petRe);
  if (m) {
    const kind = norm(m[1]);
    let name = m[2] && /^[A-ZА-ЯЁ]/u.test(m[2]) && !NAME_STOP.has(m[2]) ? m[2] : '';
    if (!name) { const n2 = text.match(/(?:зовут|по кличке|по имени)\s+([А-ЯЁA-Z][а-яёa-z]+)/u); if (n2) name = n2[1]; }
    const value = name ? `${kind} ${name}` : kind;
    push({ kind: 'pet', key: `pet:${kind}`, value, label: `Питомец: ${value}`, say: name ? `у {тебя|вас} ${kind} ${name}` : `у {тебя|вас} есть ${kind}`, petName: name, petKind: kind, petGen: PET_GEN[kind] || kind });
  }
  // Семья
  const famRe = new RegExp(`у меня(?:\\s+есть)?\\s+(?:(?:старш|младш)\\S*\\s+)?(${FAMILY})(?![\\p{L}])(?:[^.!?]{0,15}?\\s([А-ЯЁ][а-яё]+))?`, 'u');
  m = text.match(new RegExp(famRe.source, 'iu'));
  if (m) {
    const rel = norm(m[1]);
    const name = m[2] && /^[А-ЯЁ]/u.test(m[2]) && !NAME_STOP.has(m[2]) ? m[2] : '';
    push({ kind: 'family', key: `family:${rel}`, value: name ? `${rel} ${name}` : rel, label: `Семья: ${rel}${name ? ' ' + name : ''}`, say: `у {тебя|вас} есть ${rel}${name ? ' ' + name : ''}` });
  }
  // Нравится / не нравится
  m = t.match(/(?:я\s+(?:очень\s+|просто\s+)?(?<!не\s)люблю|я\s+обожаю|^обожаю|мне\s+(?:очень\s+)?нравится|мне\s+(?:очень\s+)?нравятся|я\s+увлекаюсь|мое\s+хобби\s*(?:—|-|это)?|я\s+фанат(?:ка)?)\s+([^.!?,;]{2,50})/u);
  if (m && !/^(тебя|вас|с тобой|тебе|болтать с тобой)/u.test(m[1]) && !/(?<![\p{L}])не\s+люблю/u.test(t.slice(0, (m.index || 0) + 3))) {
    const v = cleanTail(m[1]);
    if (v.length > 1) push({ kind: 'like', key: `like:${v}`, value: v, label: `Любит: ${v}`, say: `{ты любишь|вы любите} ${v}` });
  }
  m = t.match(/(?:я\s+не\s+люблю|терпеть\s+не\s+могу|я\s+ненавижу|меня\s+бесит|меня\s+раздражает|мне\s+не\s+нравится)\s+([^.!?,;]{2,50})/u);
  if (m && !/^(тебя|вас|ты)/u.test(m[1])) {
    const v = cleanTail(m[1]);
    push({ kind: 'dislike', key: `dislike:${v}`, value: v, label: `Не любит: ${v}`, say: `{ты не любишь|вы не любите} ${v}` });
  }
  // День рождения
  m = t.match(/(?:мой день рождения|у меня день рождения|я родил(?:ся|ась))\s+((?:\d{1,2}\s+[а-я]+)|завтра|сегодня|послезавтра|в [а-я]+)/u);
  if (m) push({ kind: 'birthday', key: 'birthday', value: m[1], label: `День рождения: ${m[1]}`, say: `у {тебя|вас} день рождения ${m[1]}` });

  // Планы и предстоящие события → напоминание
  let plan = null;
  for (const w of WHEN) {
    const wm = t.match(w.re);
    if (!wm) continue;
    const after = t.slice(wm.index + wm[0].length);
    const pm = after.match(/^\s*(?:у меня|я)\s+([^.!?]{3,60})/u) || t.match(new RegExp(`(?:у меня|я)\\s+(?:${w.re.source})\\s+([^.!?]{3,60})`, 'u'));
    if (pm) { plan = { what: cleanTail(pm[1]), when: w.label || wm[0], h: w.h }; break; }
  }
  if (!plan) {
    const em = t.match(new RegExp(`(?:у меня|меня ждет|меня ждёт|я иду на|иду на|еду на|предстоит)\\s+(?:\\S+\\s+)?(${EVENT_WORDS})(?![\\p{L}])`, 'u'));
    if (em) plan = { what: em[1], when: 'скоро', h: 24 };
  }
  if (plan && plan.what && !/^(будет|все|всё|нет|не)$/u.test(plan.what)) {
    push({ kind: 'plan', key: `plan:${plan.what}`, value: plan.what, label: `Планы (${plan.when}): ${plan.what}`, say: `у {тебя|вас} ${plan.when === 'скоро' ? 'намечалось' : 'было запланировано'}: «${plan.what}»`, dueAt: now + plan.h * H, when: plan.when });
  }
  return out;
}

/** Создать пустое хранилище памяти. */
export function emptyMemory() { return { items: [] }; }

/**
 * Добавить/обновить факты. Однозначные ключи (имя, город…) заменяются, старое значение сохраняется в history.
 * @returns {{added:any[], updated:{item:any, old:string}[], repeated:any[]}}
 */
export function upsertFacts(memory, facts, { now = Date.now(), source = 'разговор', messageId = null } = {}) {
  const res = { added: [], updated: [], repeated: [] };
  for (const f of facts) {
    const existing = memory.items.find((i) => i.subject === 'user' && i.key === f.key);
    if (existing) {
      if (norm(existing.value) === norm(f.value)) { existing.confirmedAt = now; existing.confirmations = (existing.confirmations || 0) + 1; res.repeated.push(existing); continue; }
      if (SINGLE.has(f.kind)) {
        const old = existing.value;
        existing.history = [...(existing.history || []), { value: old, until: now }];
        Object.assign(existing, f, { updatedAt: now, messageId });
        res.updated.push({ item: existing, old });
        continue;
      }
    }
    const item = { id: uid('m_'), subject: 'user', source, at: now, messageId, uses: 0, ...f };
    memory.items.push(item);
    res.added.push(item);
  }
  return res;
}

/** Запомнить эмоциональное состояние пользователя (осторожная формулировка). */
export function rememberMood(memory, { emotion, label, cause, now, messageId }) {
  const item = {
    id: uid('m_'), subject: 'user', kind: 'state', key: `state:${now}`, value: emotion,
    label: `${new Date(now).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Europe/Moscow' })}: похоже, было непросто (${label})${cause ? ` — «${cause}»` : ''}`,
    say: cause ? `в прошлый раз {тебе|вам}, кажется, было непросто — {ты писал(а)|вы писали} «${cause}»` : `в прошлый раз {тебе|вам}, кажется, было непросто`,
    cause, at: now, source: 'разговор', messageId, uses: 0, dueAt: now + 6 * H,
  };
  // держим только последние 3 таких записи
  const states = memory.items.filter((i) => i.kind === 'state');
  if (states.length >= 3) memory.items = memory.items.filter((i) => i !== states[0]);
  memory.items.push(item);
  return item;
}

export function userFacts(memory) { return memory.items.filter((i) => i.subject === 'user'); }
export function getFact(memory, key) { return memory.items.find((i) => i.subject === 'user' && i.key === key) || null; }
export function userName(memory) { return getFact(memory, 'name')?.value || null; }

/** Что пора спросить: планы/состояния, срок которых наступил и о которых ещё не спрашивали. */
export function dueFollowUps(memory, now) {
  return memory.items.filter((i) => i.subject === 'user' && (i.kind === 'plan' || i.kind === 'state') && i.dueAt && i.dueAt <= now && !i.followedUp)
    .sort((a, b) => (a.kind === 'plan' ? -1 : 1) - (b.kind === 'plan' ? -1 : 1) || a.dueAt - b.dueAt);
}

export function markUsed(item, now) { item.uses = (item.uses || 0) + 1; item.lastUsedAt = now; }

export function deleteMemory(memory, id) {
  const idx = memory.items.findIndex((i) => i.id === id);
  if (idx < 0) return null;
  const [removed] = memory.items.splice(idx, 1);
  return removed;
}

/** Причина эмоции из текста: «потому что …», «из-за …», «поругалась с мамой». */
export function extractCause(raw) {
  const t = norm(raw);
  const m = t.match(/(?:потому что|так как|из-за того,? что|из-за|ведь)\s+([^.!?]{3,60})/u)
    || t.match(/((?:поругал|поссорил|расстал|рассорил)\S*\s+с\s+[^.!?,]{2,30})/u)
    || t.match(/((?:меня|нас)\s+(?:уволили|бросили|отчислили|обидели|не взяли)[^.!?,]{0,30})/u)
    || t.match(/((?:завалил|провалил|потерял|не сдал|не получил)\S*\s+[^.!?,]{2,30})/u)
    || t.match(/((?:умер|умерла|заболел|заболела)\S*\s*[^.!?,]{0,30})/u);
  return m ? clipPhrase(m[1], 8) : '';
}

export { cap };
