// Модульные тесты: разбор реплик, память, настроение, мир, адаптация, новости.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze, sentiment } from '../lib/analyze.js';
import { extractUserFacts, upsertFacts, emptyMemory, dueFollowUps, deleteMemory, extractCause } from '../lib/memory.js';
import { initialMood, applyMood, decay, nameEmotion, mainCause, HALF_LIFE_H } from '../lib/mood.js';
import { initialWorld, advanceWorld, checkStage, arcsView } from '../lib/world.js';
import { defaultAdaptation, applyCommands, applyFeedback, applyImplicit, effectiveStyle, PARAMS } from '../lib/adapt.js';
import { classify, newsOpinion } from '../lib/news.js';
import { addr, splitSentences, makeRng } from '../lib/text.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const persona = JSON.parse(fs.readFileSync(path.join(dir, 'persona.json'), 'utf8'));
const arcsDef = JSON.parse(fs.readFileSync(path.join(dir, 'arcs.json'), 'utf8'));
const H = 3600 * 1000;
const T0 = Date.UTC(2026, 11, 17, 9, 0); // 12:00 по Москве

test('намерения: приветствие, «как дела», память, друзья, фактический вопрос', () => {
  assert.ok(analyze('Привет!', { persona }).intents.includes('greeting'));
  assert.ok(analyze('Как дела?', { persona }).intents.includes('howAreYou'));
  assert.ok(analyze('Что ты обо мне помнишь?', { persona }).intents.includes('memoryQuery'));
  assert.deepEqual(analyze('Как там Лёша?', { persona }).friends, ['lesha']);
  assert.deepEqual(analyze('Дашь совет?', { persona }).friends, [], '«дашь» — не Даша');
  assert.ok(!analyze('Книга, которую я читаю', { persona }).topics.includes('cat'), '«которую» — не кот');
  assert.ok(analyze('Какой сейчас курс доллара?', { persona }).intents.includes('factual'));
  assert.ok(!analyze('Какой у тебя кот?', { persona }).intents.includes('factual'), 'вопрос о ней — не «фактический»');
  assert.deepEqual(analyze('Бумажные книги никому не нужны', { persona }).opinionHits, ['paper_books']);
  assert.deepEqual(analyze('Пиши короче, пожалуйста', { persona }).commands, ['shorter']);
  assert.deepEqual(analyze('давай на вы', { persona }).commands, ['formal']);
});

test('тональность: грусть, радость, отрицание', () => {
  assert.ok(sentiment('Мне очень грустно, поругалась с мамой').score < -0.3);
  assert.equal(sentiment('Мне очень грустно').top, 'sad');
  assert.ok(sentiment('Ура, я сдал экзамен, я так рад!').score > 0.3);
  assert.ok(sentiment('всё не очень хорошо').score < 0);
  assert.ok(sentiment('я не устал').score >= 0);
  assert.equal(sentiment('Завтра собеседование, тревожно').top, 'anxious');
});

test('память: извлечение фактов из реплики', () => {
  const f = extractUserFacts('Привет! Меня зовут Аня, я работаю дизайнером, и у меня есть собака Бублик.', T0);
  const by = Object.fromEntries(f.map((x) => [x.kind, x]));
  assert.equal(by.name.value, 'Аня');
  assert.equal(by.job.value, 'работает дизайнером');
  assert.equal(by.pet.petName, 'Бублик');
  const g = extractUserFacts('Я живу в Казани, мне 27 лет. Я люблю горы и кофе.', T0);
  assert.ok(g.some((x) => x.kind === 'city' && x.value === 'в Казани'));
  assert.ok(g.some((x) => x.kind === 'age' && x.value === '27'));
  assert.ok(g.some((x) => x.kind === 'like' && x.value === 'горы'));
  const p = extractUserFacts('Завтра у меня собеседование, волнуюсь', T0).find((x) => x.kind === 'plan');
  assert.equal(p.value, 'собеседование');
  assert.ok(p.dueAt > T0);
  assert.equal(extractUserFacts('я устала', T0).length, 0, 'обычная фраза — не имя');
  assert.equal(extractCause('мне грустно, потому что поругалась с мамой'), 'поругалась с мамой');
});

test('память: обновление однозначного факта хранит прежнее значение; напоминания; удаление', () => {
  const mem = emptyMemory();
  upsertFacts(mem, extractUserFacts('Я живу в Москве', T0), { now: T0 });
  const r = upsertFacts(mem, extractUserFacts('Я живу в Казани', T0 + H), { now: T0 + H });
  assert.equal(r.updated.length, 1);
  assert.equal(r.updated[0].old, 'в Москве');
  assert.equal(mem.items.filter((i) => i.key === 'city').length, 1);
  assert.deepEqual(mem.items[0].history.map((h) => h.value), ['в Москве']);
  upsertFacts(mem, extractUserFacts('завтра у меня экзамен', T0), { now: T0 });
  assert.equal(dueFollowUps(mem, T0 + H).length, 0);
  assert.equal(dueFollowUps(mem, T0 + 30 * H).length, 1);
  const id = mem.items[0].id;
  assert.ok(deleteMemory(mem, id));
  assert.ok(!mem.items.some((i) => i.id === id));
});

test('настроение: журнал причин, границы, возврат к базе', () => {
  const m = initialMood(persona, T0);
  const e = applyMood(m, { dv: 0.4, de: 0.2 }, { type: 'life', label: 'концерт' }, T0, persona);
  assert.equal(e.cause.label, 'концерт');
  assert.ok(e.dv > 0.39 && e.dv < 0.41);
  assert.equal(m.log.length, 1);
  applyMood(m, { dv: 5 }, { type: 'user', label: 'много' }, T0, persona);
  assert.ok(m.current.valence <= 1);
  const base = persona.traits.baseline.valence;
  const before = m.current.valence - base;
  decay(m, persona, T0 + HALF_LIFE_H * H);
  assert.ok(Math.abs((m.current.valence - base) - before / 2) < 0.02, 'за период полураспада отклонение уменьшается вдвое');
  assert.equal(nameEmotion(0.6, 0.5), 'inspired');
  assert.equal(nameEmotion(-0.5, -0.1), 'sad');
  assert.equal(nameEmotion(-0.5, 0.4), 'irritated');
});

test('настроение: причина совпадает по знаку с текущим состоянием', () => {
  const m = initialMood(persona, T0);
  applyMood(m, { dv: 0.3 }, { type: 'life', label: 'хорошее' }, T0, persona);
  applyMood(m, { dv: -0.12 }, { type: 'life', label: 'плохое' }, T0 + 1000, persona);
  assert.equal(mainCause(m, T0 + 2000).cause.label, 'хорошее');
});

test('мир: все сюжетные линии проходятся до конца без необъяснённых противоречий', () => {
  const w = initialWorld(T0);
  const rng = makeRng(1);
  let t = T0;
  for (let i = 0; i < 60; i++) { t += 6 * H; advanceWorld(w, arcsDef, t, rng); }
  for (const a of arcsView(w, arcsDef)) assert.ok(a.done, `линия ${a.id} должна завершиться`);
  assert.ok(!w.consistency.some((c) => c.type === 'противоречие объяснено'), 'в данных не должно быть непредусмотренных противоречий');
  const changes = w.events.flatMap((e) => e.changes).filter((c) => c.from);
  assert.ok(changes.length >= 5);
  assert.ok(changes.every((c) => c.because), 'каждое изменение факта объяснено');
  assert.equal(w.facts['concert.venue'].value, '«Котельная» на Обводном');
  assert.deepEqual(w.facts['concert.venue'].history.map((h) => h.value), ['«Подвал на Лиговском»', 'ищут новое место']);
});

test('мир: проверка согласованности — конфликт, ожидание условия, объяснение', () => {
  const facts = { 'concert.venue': { value: 'A' } };
  assert.equal(checkStage(facts, { set: { 'concert.venue': 'B' } }).conflicts.length, 1);
  assert.equal(checkStage(facts, { set: { 'concert.venue': 'B' }, change: { 'concert.venue': { to: 'B', because: 'x' } } }).conflicts.length, 0);
  assert.equal(checkStage(facts, { requires: { 'swim.status': 'восстановилась' } }).unmet.length, 1);
  // непредусмотренный конфликт не перезаписывается молча: в рассказе появляется поправка
  const w = initialWorld(T0);
  w.facts['swim.goal'] = { value: 'другая цель', history: [] };
  const evs = advanceWorld(w, arcsDef, T0, makeRng(2));
  const swim = evs.find((e) => e.arc === 'swim');
  assert.match(swim.tell, /поправка/);
  assert.ok(w.consistency.some((c) => c.type === 'противоречие объяснено'));
});

test('мир: этап с невыполненным условием ждёт', () => {
  const w = initialWorld(T0);
  advanceWorld(w, arcsDef, T0, makeRng(3));
  // будто площадка так и не нашлась: этап «Концерт» требует «Котельную»
  w.arcs.concert.stageIdx = 2;
  w.arcs.concert.stageAt = T0;
  w.facts['concert.venue'] = { value: 'нигде', history: [] };
  advanceWorld(w, arcsDef, T0 + 60 * H, makeRng(3));
  assert.ok(w.arcs.concert.blocked, 'концерт не может состояться без площадки');
  assert.equal(w.arcs.concert.stageIdx, 2);
  assert.ok(w.consistency.some((c) => c.type === 'ожидание'));
});

test('адаптация: команды в пределах, личность не стирается', () => {
  const ad = defaultAdaptation();
  for (let i = 0; i < 6; i++) applyCommands(ad, ['shorter'], T0);
  assert.equal(ad.params.verbosity, PARAMS.verbosity.min);
  for (let i = 0; i < 6; i++) applyCommands(ad, ['less_humor'], T0);
  assert.equal(ad.params.humor, PARAMS.humor.min);
  assert.ok(ad.params.humor >= 0.2, 'ирония — черта характера, не ниже 0.2');
  applyCommands(ad, ['formal'], T0);
  assert.equal(effectiveStyle(ad, {}).formal, true);
  assert.ok(ad.log.some((l) => l.bounded));
});

test('адаптация: 👍/👎 и неявные сигналы меняют веса тем', () => {
  const ad = defaultAdaptation();
  applyFeedback(ad, { topic: 'swim', length: 'long', hasJoke: true, emojiCount: 1 }, 'up', T0);
  assert.ok(ad.topics.swim > 1);
  assert.ok(ad.params.verbosity > PARAMS.verbosity.def);
  applyFeedback(ad, { topic: 'news', length: 'short' }, 'down', T0);
  assert.ok(ad.topics.news < 1);
  applyImplicit(ad, { len: 120, topics: [], prevAssistantMeta: { initiated: true, topic: 'books' }, isQuestion: false }, T0);
  assert.ok(ad.topics.books > 1, 'развёрнутый ответ на её тему повышает вес темы');
  const ad2 = defaultAdaptation();
  for (const l of [5, 4, 6]) applyImplicit(ad2, { len: l, topics: [] }, T0);
  assert.ok(ad2.params.verbosity < PARAMS.verbosity.def, 'устойчиво короткие реплики → отвечает короче');
  assert.ok(ad2.log.some((l) => l.signal.includes('длина')));
});

test('новости: классификация и мнение без выдуманных фактов', () => {
  const item = { id: 'x', title: 'В Петербурге открылась выставка старых открыток', summary: '', source: 'Фонтанка.ру', scope: 'city', ...classify({ title: 'В Петербурге открылась выставка старых открыток' }) };
  assert.equal(item.topic, 'culture');
  const op = newsOpinion(item, { rng: makeRng(1) });
  assert.match(op.text, /выставка старых открыток/);
  assert.match(op.text, /(ничего не знаю|выдумывать не буду|подробност)/);
  assert.ok(!/\d/.test(op.text.replace(item.title, '')), 'никаких цифр сверх заголовка');
  const sad = classify({ title: 'В ДТП на КАД погиб водитель', categories: ['Происшествия'] });
  assert.equal(sad.sensitive, true);
});

test('текст: обращение на «ты/вы» и разбиение на предложения', () => {
  assert.equal(addr('Как {ты|вы}? {Расскажи|Расскажите}!', true), 'Как вы? Расскажите!');
  assert.equal(addr('Как {ты|вы}?', false), 'Как ты?');
  assert.equal(splitSentences('Читала «Фонтанка.ру» утром. Потом пошла гулять! Ты как?').length, 3);
});
