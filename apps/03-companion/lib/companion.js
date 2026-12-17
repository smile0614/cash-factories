// Оркестратор: хранит состояние, применяет сигналы и вызывает один из движков ответа.
// Порядок обработки реплики (он же «конвейер», описан в README):
//   1) мир догоняет текущее время (истории, мелкие события, их влияние на настроение);
//   2) реплика пользователя сохраняется в историю ДО генерации ответа;
//   3) разбор: намерения, тональность, факты, команды стиля;
//   4) обновление памяти, адаптации и настроения (каждое изменение — с причиной в журнале);
//   5) генерация: языковая модель (если настроена) или встроенные правила; при сбое модели — правила;
//   6) сохранение ответа с «трассировкой»: какие черты, настроение, воспоминания и события участвовали.
import fs from 'node:fs';
import path from 'node:path';
import { analyze, EMOTION_LABELS } from './analyze.js';
import { extractUserFacts, upsertFacts, rememberMood, extractCause, deleteMemory as delMem, userFacts, emptyMemory } from './memory.js';
import { initialMood, decay, applyMood, checkPhase, userImpact, moodStyle, EMOTIONS, baseline, mainCause } from './mood.js';
import { initialWorld, advanceWorld, worldNow, arcsView, activity, FACT_LABELS } from './world.js';
import { defaultAdaptation, applyCommands, applyFeedback, applyImplicit, effectiveStyle, adaptationView } from './adapt.js';
import { FEEDS, normalizeItems, selectItems, newsMoodImpact } from './news.js';
import { composeReply } from './rules.js';
import { llmReply, llmExtractFacts } from './llm-engine.js';
import { makeRng, uid, localParts, dayPhase, clipPhrase } from './text.js';

const H = 3600 * 1000;
const NEWS_TTL = 20 * 60 * 1000;

class AppError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}

/**
 * @param {{dataDir:string, appDir:string, store:Function, llm?:any, fetchFeeds?:Function, rng?:Function, clock?:() => number, HttpError?:any, log?:Function}} o
 */
export function createCompanion(o) {
  const HttpError = o.HttpError || AppError;
  const read = (f) => JSON.parse(fs.readFileSync(path.join(o.appDir, 'data', f), 'utf8'));
  const persona = read('persona.json');
  const arcsDef = read('arcs.json');
  let sample = [];
  try { sample = read('news-sample.json').items || []; } catch { /* нет примера — не страшно */ }
  const clock = o.clock || Date.now;
  const rng = o.rng || makeRng(Date.now());
  const llm = o.llm || { enabled: () => false };
  const log = o.log || (() => {});

  const fresh = () => {
    const now = clock();
    const state = {
      version: 1, createdAt: now,
      history: [], memory: emptyMemory(), mood: initialMood(persona, now), world: initialWorld(now),
      adaptation: defaultAdaptation(), newsDiscussed: [], newsMentioned: [], recent: [], opinionCounts: {},
      lastUserAt: null, lastInteractionAt: null, debug: { failNext: false }, llmStatus: null,
    };
    return state;
  };
  const store = o.store(path.join(o.dataDir, 'state.json'), fresh);
  const newsStore = o.store(path.join(o.dataDir, 'news-cache.json'), () => ({ fetchedAt: null, items: [], status: [] }));
  let state = store.get();
  const save = () => store.set(state);

  // очередь: запросы, меняющие состояние, выполняются строго по одному
  let chain = Promise.resolve();
  const serial = (fn) => { const r = chain.then(fn, fn); chain = r.catch(() => {}); return r; };

  const now = () => worldNow(state.world, clock());

  /** Мир догоняет время: события историй → настроение (в хронологическом порядке, с затуханием между ними). */
  function tick() {
    const t = now();
    const created = advanceWorld(state.world, arcsDef, t, rng);
    for (const ev of created) {
      decay(state.mood, persona, ev.at);
      if (ev.mood) applyMood(state.mood, { dv: ev.mood.dv, de: ev.mood.de, hint: ev.mood.dv < 0 && ev.mood.de > 0.1 ? 'anxious' : null }, { type: 'life', label: ev.mood.reason, detail: `вымышленная история: ${ev.arcTitle ? ev.arcTitle + ' — ' : ''}${ev.title}`, ref: ev.id }, ev.at, persona);
    }
    checkPhase(state.mood, persona, t);
    decay(state.mood, persona, t);
    return created;
  }

  function style() {
    return effectiveStyle(state.adaptation, moodStyle(state.mood.current));
  }

  function newsItems() {
    const c = newsStore.get();
    if (c.items?.length) return c.items;
    return sample;
  }

  function baseCtx(extra = {}) {
    const t = now();
    const lastUser = state.lastInteractionAt;
    return {
      persona, arcsDef, state, now: t, style: style(), rng, recent: state.recent, news: newsItems(), llm,
      gapH: lastUser ? (t - lastUser) / H : 999, phase: dayPhase(localParts(t, persona.timezone).hour), ...extra,
    };
  }

  async function generate(ctx) {
    if (state.debug.failNext) {
      state.debug.failNext = false;
      throw new HttpError(503, 'Имитация сбоя внешнего сервиса: ответ не получен (переписка сохранена)');
    }
    if (llm.enabled()) {
      try {
        const r = await llmReply(ctx);
        state.llmStatus = { ok: true, at: clock() };
        // события, которые модель могла рассказать, считаем рассказанными, если она их упомянула
        for (const e of state.world.events.filter((x) => !x.told)) {
          const key = (e.tell.match(/[«"]([^»"]+)[»"]/) || [])[1] || e.title;
          if (key && r.text.includes(key)) { e.told = true; e.toldAt = ctx.now; }
        }
        return r;
      } catch (e) {
        state.llmStatus = { ok: false, at: clock(), error: e.message };
        log('LLM error, fallback to rules:', e.message);
        const r = composeReply(ctx);
        r.meta.fallback = `Языковая модель не ответила (${e.message}) — ответил встроенный движок`;
        return r;
      }
    }
    return composeReply(ctx);
  }

  function pushAssistant(text, meta, kind = 'reply', replyTo = null) {
    const msg = { id: uid('a_'), role: 'assistant', text, at: now(), kind, replyTo, engine: meta.engine, meta, status: 'ok', feedback: null };
    state.history.push(msg);
    if (state.history.length > 600) state.history.splice(0, state.history.length - 600);
    state.lastInteractionAt = msg.at;
    return msg;
  }

  // ---------- публичные операции ----------
  function snapshot({ historyLimit = 300 } = {}) {
    const t = now();
    const cur = state.mood.current;
    const b = baseline(persona, t);
    const cause = mainCause(state.mood, t);
    const n = newsStore.get();
    return {
      persona: {
        name: persona.name, fullName: persona.fullName, age: persona.age, city: persona.city, district: persona.district, country: persona.country,
        occupation: persona.occupation, workplace: persona.workplace, home: persona.home, pet: persona.pet, bio: persona.bio, habits: persona.habits,
        interests: persona.interests, values: persona.values, traits: persona.traits.core, speech: persona.speech.description,
        friends: persona.friends.map(({ match, ...f }) => f),
      },
      time: { world: t, real: clock(), offsetH: Math.round(state.world.offsetMs / H * 10) / 10, phase: dayPhase(localParts(t, persona.timezone).hour), tz: persona.timezone },
      activity: activity(state.world, persona, t),
      mood: {
        current: cur, label: EMOTIONS[cur.emotion].label, color: EMOTIONS[cur.emotion].color, baseline: b,
        cause: cause ? { label: cause.cause.label, type: cause.cause.type, at: cause.at } : null,
        log: state.mood.log.slice(-40).reverse(),
      },
      style: style(),
      adaptation: adaptationView(state.adaptation),
      memory: memoryView(),
      world: {
        arcs: arcsView(state.world, arcsDef),
        events: state.world.events.slice(-40).reverse(),
        consistency: state.world.consistency.slice(-20).reverse(),
      },
      history: state.history.slice(-historyLimit),
      news: { fetchedAt: n.fetchedAt, count: n.items?.length || 0, discussed: state.newsDiscussed },
      llm: { ...(o.llmInfo ? o.llmInfo() : { enabled: llm.enabled() }), last: state.llmStatus },
      debug: { failNext: state.debug.failNext },
    };
  }

  function memoryView() {
    const user = userFacts(state.memory).slice().sort((a, b) => b.at - a.at);
    const character = [
      { label: `${persona.fullName}, ${persona.age} лет`, source: 'биография' },
      { label: `${persona.occupation}; ${persona.workplace}`, source: 'биография' },
      { label: `Живёт: ${persona.home}`, source: 'биография' },
      { label: `Кот ${persona.pet.nick} (${persona.pet.name}) — ${persona.pet.about}`, source: 'биография' },
      ...persona.habits.slice(0, 3).map((h) => ({ label: `Привычка: ${h}`, source: 'биография' })),
    ];
    const story = Object.entries(state.world.facts).map(([k, f]) => ({
      key: k, label: FACT_LABELS[k]?.label || k, subject: FACT_LABELS[k]?.subject || 'varya', value: f.value, at: f.at,
      history: f.history || [], source: 'вымышленная история',
    }));
    const friends = persona.friends.map((f) => ({
      id: f.id, name: f.name, emoji: f.emoji, role: f.role, relation: f.relation, personality: f.personality,
      facts: story.filter((s) => s.subject === f.id),
    }));
    return { user, character: [...character, ...story.filter((s) => s.subject === 'varya').map((s) => ({ label: `${s.label}: ${s.value}`, source: s.source, history: s.history }))], friends };
  }

  async function chat(textIn) {
    return serial(async () => {
      const text = String(textIn || '').trim();
      if (!text) throw new HttpError(400, 'Пустое сообщение');
      if (text.length > 2000) throw new HttpError(400, 'Слишком длинное сообщение (максимум 2000 символов)');
      const events = tick();
      const t = now();
      const prevAssistant = [...state.history].reverse().find((m) => m.role === 'assistant');
      const gapH = state.lastInteractionAt ? (t - state.lastInteractionAt) / H : 999;
      // 2) сохраняем реплику ДО генерации
      const userMsg = { id: uid('u_'), role: 'user', text, at: t, status: 'pending' };
      state.history.push(userMsg);
      save();
      // 3–4) разбор и обновление состояния
      const a = analyze(text, { persona });
      const facts = extractUserFacts(text, t);
      const factsResult = upsertFacts(state.memory, facts, { now: t, messageId: userMsg.id });
      const cmdChanges = applyCommands(state.adaptation, a.commands, t);
      const implicit = applyImplicit(state.adaptation, { len: a.len, topics: a.topics, prevAssistantMeta: prevAssistant?.meta, isQuestion: a.isQuestion }, t);
      const imp = userImpact(a);
      let moodEntry = null;
      if (imp.dv || imp.de) moodEntry = applyMood(state.mood, imp, { type: 'user', label: imp.label, detail: `реплика: «${clipPhrase(text, 10)}»`, ref: userMsg.id }, t, persona);
      const userCause = extractCause(text);
      let moodMemory = null;
      if (a.sentiment.score <= -0.3 && a.sentiment.top && a.sentiment.top !== 'happy') {
        moodMemory = rememberMood(state.memory, { emotion: a.sentiment.top, label: EMOTION_LABELS[a.sentiment.top], cause: userCause, now: t, messageId: userMsg.id });
      }
      // дополнительное извлечение фактов моделью (если есть)
      if (llm.enabled() && !state.debug.failNext) {
        try {
          const extra = await llmExtractFacts(llm, text);
          const known = new Set(userFacts(state.memory).map((f) => f.label.toLowerCase()));
          const r2 = upsertFacts(state.memory, extra.filter((f) => !known.has(f.label.toLowerCase())), { now: t, messageId: userMsg.id, source: 'разговор (LLM)' });
          factsResult.added.push(...r2.added);
        } catch (e) { log('LLM fact extraction skipped:', e.message); }
      }
      state.lastUserAt = t;
      userMsg.analysis = {
        intents: a.intents, sentiment: a.sentiment.score, emotion: a.sentiment.top ? EMOTION_LABELS[a.sentiment.top] : null, topics: a.topics,
        factsAdded: factsResult.added.map((f) => f.label), factsUpdated: factsResult.updated.map((u) => `${u.item.label} (было: ${u.old})`),
        styleChanges: [...cmdChanges, ...implicit].map((c) => `${c.label}: ${c.from} → ${c.to} (${c.reason})`),
        mood: moodEntry ? { dv: moodEntry.dv, de: moodEntry.de, label: imp.label } : null, rememberedState: moodMemory ? moodMemory.label : null,
      };
      save();
      // 5) генерация
      const ctx = baseCtx({ a, factsResult, cmdChanges, userCause, gapH, mode: 'chat' });
      try {
        const r = await generate(ctx);
        if (events.length) r.meta.worldEvents = events.map((e) => e.title);
        userMsg.status = 'ok';
        const reply = pushAssistant(r.text, r.meta, 'reply', userMsg.id);
        save();
        return { userMessage: userMsg, reply, state: snapshot() };
      } catch (e) {
        userMsg.status = 'error';
        userMsg.error = e.message;
        state.lastInteractionAt = t;
        save();
        throw new HttpError(e.status && e.status < 600 ? (e.status === 400 ? 502 : e.status) : 502, e.message, { userMessageId: userMsg.id, saved: true });
      }
    });
  }

  async function retry(messageId) {
    return serial(async () => {
      const userMsg = state.history.find((m) => m.id === messageId && m.role === 'user');
      if (!userMsg) throw new HttpError(404, 'Сообщение не найдено');
      if (userMsg.status === 'ok') throw new HttpError(409, 'На это сообщение уже есть ответ');
      tick();
      const a = analyze(userMsg.text, { persona });
      const ctx = baseCtx({ a, factsResult: { added: [], updated: [], repeated: [] }, cmdChanges: [], userCause: extractCause(userMsg.text), mode: 'chat' });
      try {
        const r = await generate(ctx);
        userMsg.status = 'ok'; delete userMsg.error;
        // ответ ставим сразу после исходной реплики
        const reply = pushAssistant(r.text, r.meta, 'reply', userMsg.id);
        state.history.splice(state.history.indexOf(reply), 1);
        state.history.splice(state.history.indexOf(userMsg) + 1, 0, reply);
        save();
        return { userMessage: userMsg, reply, state: snapshot() };
      } catch (e) {
        userMsg.error = e.message; save();
        throw new HttpError(502, e.message, { userMessageId: userMsg.id, saved: true });
      }
    });
  }

  /** Сообщение по инициативе персонажа при открытии чата / после промотки времени. */
  async function greet({ force = false } = {}) {
    return serial(async () => {
      const events = tick();
      const t = now();
      const first = !state.history.length;
      const untold = state.world.events.filter((e) => !e.told && e.at > (state.lastInteractionAt || 0));
      const gapH = state.lastInteractionAt ? (t - state.lastInteractionAt) / H : 999;
      const last = state.history.at(-1);
      const followDue = userFacts(state.memory).some((f) => f.dueAt && f.dueAt <= t && !f.followedUp);
      const should = first || force || ((untold.length || followDue) && gapH >= 1) || gapH >= 8;
      if (!should || (last && last.role === 'assistant' && last.kind === 'greet' && !untold.length && !followDue)) {
        save();
        return { reply: null, events, state: snapshot() };
      }
      const ctx = baseCtx({ a: analyze('', { persona }), factsResult: null, cmdChanges: [], gapH, mode: first ? 'greet-first' : 'greet-return' });
      let r;
      try { r = await generate(ctx); } catch (e) { save(); throw new HttpError(502, e.message, { saved: true }); }
      if (events.length) r.meta.worldEvents = events.map((e) => e.title);
      const reply = pushAssistant(r.text, r.meta, 'greet');
      save();
      return { reply, events, state: snapshot() };
    });
  }

  async function feedback(messageId, value) {
    return serial(async () => {
      if (!['up', 'down'].includes(value)) throw new HttpError(400, 'value должно быть up или down');
      const msg = state.history.find((m) => m.id === messageId && m.role === 'assistant');
      if (!msg) throw new HttpError(404, 'Сообщение не найдено');
      if (msg.feedback === value) return { changes: [], message: msg, state: snapshot() };
      const t = now();
      const changes = applyFeedback(state.adaptation, msg.meta || {}, value, t);
      msg.feedback = value;
      applyMood(state.mood, { dv: value === 'up' ? 0.05 : -0.04 }, { type: 'feedback', label: value === 'up' ? 'собеседнику понравился ответ' : 'собеседнику не понравился ответ', ref: msg.id }, t, persona);
      save();
      return { changes, message: msg, state: snapshot() };
    });
  }

  async function getNews({ refresh = false } = {}) {
    const cache = newsStore.get();
    const fresh = cache.fetchedAt && clock() - cache.fetchedAt < NEWS_TTL;
    if (fresh && !refresh && cache.items.length) return { ...cache, stale: false, sample: false, discussed: state.newsDiscussed };
    let res;
    try {
      res = await o.fetchFeeds(FEEDS, { timeoutMs: 9000, cacheTtlMs: refresh ? 0 : NEWS_TTL });
    } catch (e) {
      res = { items: [], status: FEEDS.map((f) => ({ name: f.name, url: f.url, ok: false, count: 0, error: e.message })) };
    }
    const items = selectItems(normalizeItems(res.items, FEEDS));
    if (items.length) {
      const v = { fetchedAt: clock(), items, status: res.status };
      newsStore.set(v);
      return { ...v, stale: false, sample: false, discussed: state.newsDiscussed };
    }
    const error = 'Не удалось загрузить ни одну ленту новостей';
    if (cache.items.length) return { ...cache, status: res.status, stale: true, sample: false, error, discussed: state.newsDiscussed };
    return { fetchedAt: null, items: sample, status: res.status, stale: true, sample: true, error, discussed: state.newsDiscussed };
  }

  async function discussNews(id) {
    return serial(async () => {
      const item = newsItems().find((n) => n.id === id);
      if (!item) throw new HttpError(404, 'Новость не найдена — обновите ленту');
      const events = tick();
      const t = now();
      const userMsg = { id: uid('u_'), role: 'user', text: `Давай обсудим новость: «${item.title}»`, at: t, status: 'pending', kind: 'news', news: { id: item.id, title: item.title, link: item.link, source: item.source, scope: item.scope, sample: Boolean(item.sample) } };
      state.history.push(userMsg);
      save();
      const imp = newsMoodImpact(item);
      applyMood(state.mood, imp, { type: 'news', label: imp.label, detail: `${item.source}: ${item.title}`, ref: item.id }, t, persona);
      applyImplicit(state.adaptation, { len: 80, topics: ['news'], prevAssistantMeta: null, isQuestion: true }, t);
      if (!state.newsDiscussed.includes(item.id)) state.newsDiscussed.push(item.id);
      const ctx = baseCtx({ a: analyze(userMsg.text, { persona }), factsResult: null, cmdChanges: [], mode: 'news', newsItem: item });
      try {
        const r = await generate(ctx);
        if (events.length) r.meta.worldEvents = events.map((e) => e.title);
        userMsg.status = 'ok';
        const reply = pushAssistant(r.text, r.meta, 'news', userMsg.id);
        save();
        return { userMessage: userMsg, reply, state: snapshot() };
      } catch (e) {
        userMsg.status = 'error'; userMsg.error = e.message; save();
        throw new HttpError(502, e.message, { userMessageId: userMsg.id, saved: true });
      }
    });
  }

  async function retryNews(messageId) {
    const msg = state.history.find((m) => m.id === messageId);
    if (msg?.kind !== 'news') return retry(messageId);
    return serial(async () => {
      const item = newsItems().find((n) => n.id === msg.news.id);
      if (!item) throw new HttpError(404, 'Новость больше не в ленте');
      const ctx = baseCtx({ a: analyze(msg.text, { persona }), factsResult: null, cmdChanges: [], mode: 'news', newsItem: item });
      try {
        const r = await generate(ctx);
        msg.status = 'ok'; delete msg.error;
        const reply = pushAssistant(r.text, r.meta, 'news', msg.id);
        state.history.splice(state.history.indexOf(reply), 1);
        state.history.splice(state.history.indexOf(msg) + 1, 0, reply);
        save();
        return { userMessage: msg, reply, state: snapshot() };
      } catch (e) { msg.error = e.message; save(); throw new HttpError(502, e.message, { userMessageId: msg.id, saved: true }); }
    });
  }

  async function advanceTime(hours) {
    return serial(async () => {
      const h = Number(hours);
      if (!Number.isFinite(h) || h <= 0 || h > 24 * 14) throw new HttpError(400, 'Можно промотать от 1 часа до 14 дней');
      state.world.offsetMs += h * H;
      const events = tick();
      save();
      return { events, state: snapshot() };
    });
  }

  async function removeMemory(id) {
    return serial(async () => {
      const item = state.memory.items.find((i) => i.id === id);
      if (!item) throw new HttpError(404, 'Запись не найдена');
      if (item.subject !== 'user') throw new HttpError(400, 'Удалять можно только сведения о себе');
      delMem(state.memory, id);
      save();
      return { removed: item, state: snapshot() };
    });
  }

  async function reset(scope = 'all') {
    return serial(async () => {
      if (scope === 'adaptation') state.adaptation = defaultAdaptation();
      else if (scope === 'memory') state.memory = emptyMemory();
      else if (scope === 'chat') { state.history = []; state.lastInteractionAt = null; state.lastUserAt = null; }
      else if (scope === 'all') state = fresh();
      else throw new HttpError(400, 'Неизвестная область сброса');
      if (scope === 'all') store.set(state); else save();
      return { ok: true, scope, state: snapshot() };
    });
  }

  async function setFailNext(on = true) {
    return serial(async () => { state.debug.failNext = Boolean(on); save(); return { debug: state.debug }; });
  }

  function getState() { tick(); save(); return snapshot(); }

  return { chat, retry, retryNews, greet, feedback, getNews, discussNews, advanceTime, removeMemory, reset, setFailNext, getState, persona, _state: () => state };
}
