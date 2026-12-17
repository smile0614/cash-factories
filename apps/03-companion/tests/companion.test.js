// Сквозные тесты сценариев из «Как проверить»: память после перерыва, настроение, истории друзей,
// новости, смена стиля, сохранность переписки при сбое, языковая модель и откат на правила.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCompanion } from '../lib/companion.js';
import { jsonStore } from '../../../server/lib/store.js';
import { makeRng, splitSentences } from '../lib/text.js';

const appDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const H = 3600 * 1000;
const T0 = Date.UTC(2026, 11, 17, 9, 0); // 12:00 по Москве
const FEED_ITEMS = [
  { title: 'В Петербурге открылась выставка старых открыток', link: 'https://example.org/a', description: 'Экспозиция работает до марта', categories: ['Афиша Plus'], published: new Date(T0).toISOString(), feedUrl: 'https://www.fontanka.ru/rss-feeds/rss.xml', source: 'Фонтанка.ру' },
  { title: 'В ДТП на КАД погиб водитель', link: 'https://example.org/b', description: '', categories: ['Происшествия'], published: new Date(T0).toISOString(), feedUrl: 'https://www.fontanka.ru/rss-feeds/rss.xml', source: 'Фонтанка.ру' },
];

function make({ llm, feeds = 'ok', seed = Number(process.env.C03_SEED) || 7 } = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'c03-'));
  let now = T0;
  const c = createCompanion({
    dataDir, appDir, store: jsonStore, rng: makeRng(seed), clock: () => now, llm,
    fetchFeeds: async () => {
      if (feeds === 'fail') throw new Error('offline');
      return { items: FEED_ITEMS, status: [{ name: 'Фонтанка.ру', ok: true, count: 2 }] };
    },
  });
  return { c, dataDir, tick: (h) => { now += h * H; } };
}
const TENTATIVE = /(похоже|кажется|если я правильно понимаю|судя по|могу ошибаться)/i;

test('знакомство → перерыв → Варя помнит имя, питомца и спрашивает о планах', async () => {
  const { c } = make();
  const g = await c.greet();
  assert.ok(g.reply, 'первое сообщение — по инициативе персонажа');
  const r = await c.chat('Привет! Меня зовут Аня, я работаю дизайнером, и у меня есть собака Бублик. Завтра у меня собеседование.');
  assert.match(r.reply.text, /Аня/);
  assert.deepEqual(r.userMessage.analysis.factsAdded.length >= 3, true);
  await c.advanceTime(26);
  const back = await c.greet();
  assert.ok(back.reply, 'после перерыва Варя пишет первой');
  assert.match(back.reply.text, /Аня/);
  assert.match(back.reply.text, /собеседование/, 'спрашивает о запланированном');
  assert.match(back.reply.text, /пока тебя не было/i);
  const mem = await c.chat('Что ты обо мне помнишь?');
  assert.match(mem.reply.text, /Аня/);
  assert.match(mem.reply.text, /дизайнер/);
  assert.match(mem.reply.text, /Бублик/);
});

test('переписка сохраняется при сбое генерации и ответ можно повторить', async () => {
  const { c, dataDir } = make();
  await c.setFailNext(true);
  await assert.rejects(() => c.chat('Как дела?'), (e) => e.details?.saved === true && Boolean(e.details.userMessageId));
  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'state.json'), 'utf8'));
  const last = saved.history.at(-1);
  assert.equal(last.text, 'Как дела?');
  assert.equal(last.status, 'error');
  const r = await c.retryNews(last.id);
  assert.ok(r.reply.text.length > 5);
  const st = c._state();
  assert.equal(st.history.at(-2).id, last.id);
  assert.equal(st.history.at(-1).replyTo, last.id);
});

test('настроение меняется от разговора и событий; причина записана', async () => {
  const { c } = make();
  const before = c.getState().mood.current.valence;
  const r = await c.chat('Ты классная, мне с тобой интересно!');
  assert.ok(r.state.mood.current.valence > before);
  assert.match(r.state.mood.log[0].cause.label, /комплимент/);
  const adv = await c.advanceTime(24);
  assert.ok(adv.events.length > 0);
  const lifeCauses = adv.state.mood.log.filter((l) => l.cause.type === 'life');
  assert.ok(lifeCauses.length > 0, 'события историй меняют настроение');
});

test('история о друге и согласованность с изменёнными фактами', async () => {
  const { c } = make();
  const r = await c.chat('Как там Лёша?');
  assert.match(r.reply.text, /Лёша/);
  assert.match(r.reply.text, /концерт/i);
  await c.advanceTime(30); // клуб затопило, нашлась новая площадка
  const ch = await c.chat('Ты же говорила, что концерт в Подвале на Лиговском?');
  assert.match(ch.reply.text, /(прорвало трубу|поменялось|Котельн)/);
});

test('спор и честное «не знаю»', async () => {
  const { c } = make();
  const d = await c.chat('Бумажные книги никому не нужны');
  assert.match(d.reply.text, /не соглаш/i);
  const u = await c.chat('Какой сейчас курс доллара?');
  assert.match(u.reply.text, /не знаю/i);
  assert.ok(!/\d/.test(u.reply.text), 'не выдумывает цифры');
});

test('сопереживание осторожное: не утверждает, что знает чувства', async () => {
  const { c } = make();
  const r = await c.chat('Мне сегодня очень грустно, поругалась с мамой');
  assert.match(r.reply.text, TENTATIVE);
  assert.ok(!/(я знаю, что ты чувствуешь|ты точно|ты сейчас чувствуешь)/i.test(r.reply.text));
  assert.ok(c._state().memory.items.some((i) => i.kind === 'state'), 'эмоциональный контекст запомнен');
});

test('обсуждение новости: заголовок, источник, никаких фактов сверх заголовка', async () => {
  const { c } = make();
  const n = await c.getNews();
  assert.equal(n.items.length, 2);
  const good = n.items.find((i) => !i.sensitive);
  const r = await c.discussNews(good.id);
  assert.match(r.reply.text, /выставка старых открыток/);
  assert.equal(r.reply.meta.news.link, 'https://example.org/a');
  assert.equal(r.userMessage.news.source, 'Фонтанка.ру');
  const bad = n.items.find((i) => i.sensitive);
  const r2 = await c.discussNews(bad.id);
  assert.ok(!/\p{Extended_Pictographic}/u.test(r2.reply.text), 'тяжёлая тема — без эмодзи');
  assert.ok(r2.state.mood.log.some((l) => l.cause.type === 'news'));
});

test('новости: при недоступности лент — пример данных с пометкой', async () => {
  const { c } = make({ feeds: 'fail' });
  const n = await c.getNews();
  assert.equal(n.sample, true);
  assert.ok(n.items.length > 0);
  assert.ok(n.error);
});

test('стиль: «короче» укорачивает ответы, «на вы» меняет обращение, сброс возвращает', async () => {
  const { c } = make();
  const long = await c.chat('Расскажи о себе');
  await c.chat('Пиши короче');
  await c.chat('Ещё короче, пожалуйста');
  const st = c._state();
  assert.ok(st.adaptation.params.verbosity <= 0.15);
  const short = await c.chat('Расскажи о себе');
  assert.ok(splitSentences(short.reply.text).length < splitSentences(long.reply.text).length);
  assert.ok(splitSentences(short.reply.text).length <= 3);
  await c.chat('Давай на вы');
  const f = await c.chat('Как дела?');
  assert.ok(!/(?<![\p{L}])(ты|тебя|тебе)(?![\p{L}])/iu.test(f.reply.text), `на «вы»: ${f.reply.text}`);
  const r = await c.reset('adaptation');
  assert.equal(r.state.adaptation.params.find((p) => p.key === 'verbosity').value, 0.5);
  assert.ok(r.state.adaptation.log.length === 0);
});

test('👍/👎 меняет параметры и пишет журнал', async () => {
  const { c } = make();
  const r = await c.chat('Расскажи что-нибудь про свой город');
  const fb = await c.feedback(r.reply.id, 'up');
  assert.ok(fb.state.adaptation.log.length > 0);
  assert.ok(fb.state.adaptation.signals.feedbackUp === 1);
});

test('удалённое воспоминание больше не используется', async () => {
  const { c } = make();
  const r = await c.chat('Меня зовут Олег');
  const item = c._state().memory.items.find((i) => i.key === 'name');
  await c.removeMemory(item.id);
  const q = await c.chat('Как меня зовут?');
  assert.ok(!/Олег/.test(q.reply.text));
  assert.ok(r.reply.text.includes('Олег'));
});

test('LLM: промпт собирается из слоёв, при сбое — откат на правила', async () => {
  let seen = null;
  const llm = { enabled: () => true, chat: async (messages, opts) => { if (/JSON/.test(opts.system)) return '[]'; seen = opts.system; return 'Привет! Я Варя, рада тебя видеть.'; } };
  const { c } = make({ llm });
  await c.chat('Меня зовут Аня');
  const r = await c.chat('Как дела?');
  assert.equal(r.reply.meta.engine, 'llm');
  assert.match(seen, /ТЕКУЩЕЕ НАСТРОЕНИЕ/);
  assert.match(seen, /Зовут Аня/);
  assert.match(seen, /ВЫМЫШЛЕННЫЕ ИСТОРИИ/);
  assert.match(seen, /не знаю/);
  const broken = { enabled: () => true, chat: async () => { throw new Error('таймаут'); } };
  const { c: c2 } = make({ llm: broken });
  const r2 = await c2.chat('Привет!');
  assert.equal(r2.reply.meta.engine, 'rules');
  assert.match(r2.reply.meta.fallback, /таймаут/);
});
