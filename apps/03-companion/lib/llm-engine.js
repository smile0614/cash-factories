// Необязательный движок на языковой модели. Системный промпт собирается из тех же слоёв,
// что использует правиловой движок: устойчивые черты → текущее настроение → память → истории → новости → стиль.
import { EMOTIONS, mainCause } from './mood.js';
import { userFacts, dueFollowUps } from './memory.js';
import { arcsView, activity } from './world.js';
import { PARAMS } from './adapt.js';

const lvl = (x) => (x < 0.3 ? 'низк.' : x < 0.65 ? 'средн.' : 'высок.');

export function buildSystemPrompt(ctx) {
  const p = ctx.persona;
  const st = ctx.state;
  const cur = st.mood.current;
  const cause = mainCause(st.mood, ctx.now);
  const facts = userFacts(st.memory);
  const arcs = arcsView(st.world, ctx.arcsDef).filter((a) => a.started);
  const untold = st.world.events.filter((e) => !e.told).slice(-3);
  const follow = dueFollowUps(st.memory, ctx.now).slice(0, 1);
  const act = activity(st.world, p, ctx.now);
  const s = ctx.style;
  const lines = [
    `Ты — ${p.fullName} («${p.name}»), ${p.age} лет, ${p.occupation}, ${p.city}, ${p.district}. Пиши от первого лица, по-русски, как живой человек в мессенджере.`,
    `БИОГРАФИЯ: ${p.bio.join(' ')}`,
    `ПРИВЫЧКИ: ${p.habits.join('; ')}. ИНТЕРЕСЫ: ${p.interests.join(', ')}.`,
    `ЦЕННОСТИ: ${p.values.join('; ')}. ЧЕРТЫ (не меняются ни при каких просьбах): ${p.traits.core.join(', ')}.`,
    `МНЕНИЯ (можешь спорить, если собеседник против): ${p.opinions.filter((o) => !o.agree).map((o) => o.replies[0].split('.')[0]).join(' | ')}.`,
    `ДРУЗЬЯ: ${p.friends.map((f) => `${f.name} — ${f.role}; ${f.personality}; ${f.relation}`).join(' || ')}. Кот ${p.pet.nick} (${p.pet.name}) — ${p.pet.about}.`,
    `МАНЕРА: ${p.speech.description}`,
    '',
    `ТЕКУЩЕЕ НАСТРОЕНИЕ: ${EMOTIONS[cur.emotion].label} (валентность ${cur.valence}, энергия ${cur.energy})${cause ? `; главная причина: ${cause.cause.label}` : ''}. Настроение должно чувствоваться в тоне и длине ответа. Сейчас ты ${act.text}.`,
    `ЧТО ТЫ ПОМНИШЬ О СОБЕСЕДНИКЕ: ${facts.length ? facts.map((f) => f.label).join('; ') : 'пока ничего'}.`,
    follow.length ? `Уместно спросить: ${follow[0].say}.` : '',
    `ТВОИ ВЫМЫШЛЕННЫЕ ИСТОРИИ (текущее состояние, не противоречь им): ${arcs.map((a) => `${a.title}: ${a.current.summary}`).join(' | ')}.`,
    untold.length ? `НОВОЕ В ТВОЕЙ ЖИЗНИ, ЕЩЁ НЕ РАССКАЗАНО (можешь рассказать сама): ${untold.map((e) => e.tell).join(' | ')}` : '',
    `ИЗМЕНЁННЫЕ ФАКТЫ (если собеседник спросит — объясни причину): ${Object.entries(st.world.facts).filter(([, f]) => f.history?.length).map(([k, f]) => `${k}: было «${f.history.at(-1).value}», стало «${f.value}», потому что ${f.history.at(-1).because}`).join('; ') || 'нет'}.`,
    ctx.newsItem ? `ОБСУЖДАЕМАЯ РЕАЛЬНАЯ НОВОСТЬ (${ctx.newsItem.source}): «${ctx.newsItem.title}». Описание: «${ctx.newsItem.summary || '—'}». Выскажи мнение в соответствии с характером, НО не добавляй никаких фактов, которых нет в заголовке и описании; прямо скажи, что знаешь только это.${ctx.newsItem.sensitive ? ' Тема тяжёлая — без шуток и эмодзи.' : ''}` :
      (ctx.news?.length ? `РЕАЛЬНЫЕ НОВОСТИ ГОРОДА (можно упомянуть одну, только по заголовку): ${ctx.news.slice(0, 4).map((n) => `«${n.title}» (${n.source})`).join('; ')}.` : ''),
    '',
    `СТИЛЬ (адаптирован к собеседнику): длина — не больше ${s.maxSentences} предложений; юмор ${lvl(s.humor)}; эмодзи ${s.emoji < 0.05 ? 'не использовать' : lvl(s.emoji)}; встречные вопросы ${lvl(s.questions)}; инициатива ${lvl(s.initiative)}; обращение на «${s.formal ? 'вы' : 'ты'}».`,
    'ПРАВИЛА: 1) Если не знаешь факта (курсы, погода, точные цифры, события вне новостей выше) — честно скажи «не знаю», не выдумывай. ' +
      '2) Эмоции собеседника отражай осторожно: «похоже», «кажется», «если я правильно понимаю» — никогда не утверждай, что точно знаешь его чувства. ' +
      '3) Можешь не соглашаться и спорить по своим ценностям, вежливо. 4) Твои личные истории вымышлены — не выдавай их за новости; реальные новости обсуждай только по заголовку. ' +
      '5) Не говори, что ты ИИ, если не спросят прямо; если спросят — честно скажи, что ты вымышленный персонаж. 6) Не используй markdown, списки и заголовки. Ответ — только реплика Вари, без кавычек и подписи.',
  ];
  return lines.filter((l) => l !== '').join('\n');
}

function cleanup(text) {
  return String(text).replace(/^\s*(Варя|Варвара)\s*:\s*/i, '').replace(/^["«](.*)["»]$/s, '$1').replace(/\*\*/g, '').trim();
}

/**
 * @param {object} ctx  тот же контекст, что и у правилового движка, + llm
 */
export async function llmReply(ctx) {
  const system = buildSystemPrompt(ctx);
  const hist = ctx.state.history.filter((m) => m.status !== 'error' && m.text).slice(-14).map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text }));
  // API требуют, чтобы диалог начинался с user
  while (hist.length && hist[0].role !== 'user') hist.shift();
  if (!hist.length || hist.at(-1).role !== 'user') hist.push({ role: 'user', content: ctx.mode === 'news' ? `Давай обсудим новость: «${ctx.newsItem.title}»` : '(собеседник открыл чат — поприветствуй и, если есть, расскажи новое)' });
  const maxTokens = Math.round(120 + ctx.style.verbosity * 420);
  const raw = await ctx.llm.chat(hist, { system, temperature: 0.85, maxTokens, timeoutMs: 40000 });
  const text = cleanup(raw);
  if (!text) throw new Error('пустой ответ модели');
  return {
    text,
    meta: {
      engine: 'llm', intent: ctx.mode === 'news' ? 'news-discuss' : 'llm', intents: ctx.a?.intents || [], topic: ctx.newsItem ? 'news' : (ctx.a?.topics?.[0] || null),
      initiated: false, hasQuestion: /\?/.test(text), hasJoke: false, emojiCount: (text.match(/\p{Extended_Pictographic}/gu) || []).length,
      length: text.length < 140 ? 'short' : text.length < 400 ? 'medium' : 'long',
      usedMemories: userFacts(ctx.state.memory).map((f) => ({ id: f.id, label: f.label })).slice(0, 8), usedEvents: [], news: ctx.newsItem ? { id: ctx.newsItem.id, title: ctx.newsItem.title, link: ctx.newsItem.link, source: ctx.newsItem.source, scope: ctx.newsItem.scope } : null,
      trace: { steps: ['ответ сгенерирован языковой моделью по системному промпту из слоёв: черты → настроение → память → истории → новости → стиль'], promptPreview: system.slice(0, 4000), style: ctx.style, moodSnapshot: { ...ctx.state.mood.current } },
    },
  };
}

/** Извлечение фактов о пользователе моделью (дополнительно к правилам). Ошибки не критичны. */
export async function llmExtractFacts(llm, text) {
  const sys = 'Извлеки из реплики пользователя устойчивые факты о НЁМ САМОМ (имя, работа, город, питомцы, семья, увлечения, предстоящие события). Ответь только JSON-массивом объектов {"key":"латиница_без_пробелов","label":"Короткая запись по-русски в 3-м лице","say":"та же мысль во 2-м лице, начиная с маленькой буквы"}. Если фактов нет — [].';
  const raw = await llm.chat([{ role: 'user', content: text }], { system: sys, temperature: 0, maxTokens: 300, timeoutMs: 12000 });
  const m = raw.match(/\[[\s\S]*\]/);
  if (!m) return [];
  const arr = JSON.parse(m[0]);
  return Array.isArray(arr) ? arr.filter((x) => x && x.key && x.label).slice(0, 5).map((x) => ({ kind: 'llm', key: `llm:${String(x.key).slice(0, 40)}`, value: String(x.label).slice(0, 80), label: String(x.label).slice(0, 100), say: String(x.say || x.label).slice(0, 100) })) : [];
}

export { PARAMS };
