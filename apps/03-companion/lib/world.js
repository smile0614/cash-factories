// «Жизнь между разговорами»: сюжетные линии (конечные автоматы), мелкие бытовые события,
// мировое время (реальное + «промотка») и проверка согласованности фактов.
import { uid, localParts } from './text.js';

const H = 3600 * 1000;

export const FACT_LABELS = {
  'concert.venue': { label: 'Где пройдёт Лёшин концерт', subject: 'lesha' },
  'concert.status': { label: 'Концерт «Разводного моста»', subject: 'lesha' },
  'concert.highlight': { label: 'Чем запомнился концерт', subject: 'lesha' },
  'concert.next': { label: 'Планы группы', subject: 'lesha' },
  'dasha.conflict': { label: 'Отношения с Дашей', subject: 'dasha' },
  'dasha.reason': { label: 'Причина размолвки', subject: 'dasha' },
  'dasha.letter': { label: 'Письмо Даше', subject: 'dasha' },
  'atlas.status': { label: 'Атлас 1860-х в мастерской', subject: 'timur' },
  'atlas.problem': { label: 'Что не так с атласом', subject: 'timur' },
  'nina.goal': { label: 'Цель Нины Аркадьевны', subject: 'nina' },
  'nina.calls': { label: 'Видеозвонки', subject: 'nina' },
  'swim.goal': { label: 'Спортивная цель Вари', subject: 'varya' },
  'swim.status': { label: 'Подготовка к заплыву', subject: 'varya' },
  'found.note1912': { label: 'Находка в старой книге', subject: 'varya' },
};

export function worldNow(world, realNow = Date.now()) {
  return realNow + (world?.offsetMs || 0);
}

export function initialWorld(now) {
  return {
    offsetMs: 0,
    startedAt: now - 2 * H,
    arcs: {},
    facts: {},
    events: [],
    smallDone: [],
    lastSmallAt: now - 2 * H,
    consistency: [],
    lastAdvanceAt: now - 2 * H,
  };
}

/** Проверка этапа на согласованность с сохранёнными фактами. */
export function checkStage(facts, stage) {
  const conflicts = [];
  const unmet = [];
  for (const [k, need] of Object.entries(stage.requires || {})) {
    const have = facts[k]?.value;
    if (have !== need) unmet.push({ fact: k, need, have: have ?? null });
  }
  for (const [k, v] of Object.entries(stage.set || {})) {
    const have = facts[k]?.value;
    if (have !== undefined && have !== v && !(stage.change && stage.change[k])) conflicts.push({ fact: k, existing: have, attempted: v });
  }
  return { ok: !conflicts.length && !unmet.length, conflicts, unmet };
}

function applyFacts(world, stage, at, ref) {
  const changes = [];
  for (const [k, ch] of Object.entries(stage.change || {})) {
    const prev = world.facts[k];
    if (prev && prev.value === ch.to) continue;
    const history = prev ? [...(prev.history || []), { value: prev.value, until: at, because: ch.because }] : [];
    world.facts[k] = { value: ch.to, at, ref, history };
    changes.push({ fact: k, label: FACT_LABELS[k]?.label || k, from: prev?.value ?? null, to: ch.to, because: ch.because });
  }
  for (const [k, v] of Object.entries(stage.set || {})) {
    const prev = world.facts[k];
    if (prev && prev.value === v) continue;
    if (prev && prev.value !== v) {
      // Противоречие, не предусмотренное сюжетом: не перезаписываем молча — объясняем в истории.
      world.facts[k] = { value: v, at, ref, history: [...(prev.history || []), { value: prev.value, until: at, because: 'планы поменялись' }] };
      changes.push({ fact: k, label: FACT_LABELS[k]?.label || k, from: prev.value, to: v, because: 'планы поменялись', auto: true });
      continue;
    }
    world.facts[k] = { value: v, at, ref, history: [] };
  }
  return changes;
}

function makeEvent(kind, def, stage, at, changes, extra = {}) {
  let tell = stage.tell;
  const auto = changes.filter((c) => c.auto);
  if (auto.length) {
    tell = `Небольшая поправка к тому, что я рассказывала: ${auto.map((c) => `${c.label.toLowerCase()} — было «${c.from}», теперь «${c.to}»`).join('; ')}. ` + tell;
  }
  return {
    id: uid('ev_'), kind, at, arc: def?.id || null, arcTitle: def?.title || null, stage: stage.id, title: stage.title || def?.title || '',
    friend: def?.friend ?? null, topic: def?.topic || stage.topic || 'life', tell, summary: stage.summary, mood: stage.mood || null,
    changes, told: false, fictional: true, ...extra,
  };
}

/**
 * Продвинуть мир до момента now. Возвращает новые события в хронологическом порядке.
 * Этап наступает, когда с предыдущего прошло ≥ after часов; за большую промотку может пройти несколько этапов.
 */
export function advanceWorld(world, arcsDef, now, rng = Math.random) {
  const created = [];
  for (const def of arcsDef.arcs) {
    let st = world.arcs[def.id];
    if (!st) {
      const startAt = world.startedAt + (def.start || 0) * H;
      if (now < startAt) continue;
      st = world.arcs[def.id] = { stageIdx: -1, stageAt: startAt, done: false, blocked: null };
    }
    while (!st.done) {
      const next = def.stages[st.stageIdx + 1];
      if (!next) { st.done = true; break; }
      const at = st.stageIdx < 0 ? st.stageAt : st.stageAt + next.after * H;
      if (at > now) break;
      const check = checkStage(world.facts, next);
      if (check.unmet.length) {
        if (!st.blocked) {
          st.blocked = { stage: next.id, unmet: check.unmet, since: at };
          world.consistency.push({ at, arc: def.id, stage: next.id, type: 'ожидание', text: `Этап «${next.title}» отложен: не выполнено условие ${check.unmet.map((u) => `${u.fact} = «${u.need}» (сейчас «${u.have ?? '—'}»)`).join(', ')}` });
        }
        break;
      }
      st.blocked = null;
      const changes = applyFacts(world, next, at, `${def.id}/${next.id}`);
      for (const c of changes) {
        world.consistency.push({ at, arc: def.id, stage: next.id, type: c.auto ? 'противоречие объяснено' : 'изменение с объяснением', text: `${c.label}: «${c.from ?? '—'}» → «${c.to}» (${c.because})` });
      }
      const ev = makeEvent('arc', def, next, at, changes, { stageIndex: st.stageIdx + 1, stageCount: def.stages.length });
      world.events.push(ev);
      created.push(ev);
      st.stageIdx += 1;
      st.stageAt = at;
      if (st.stageIdx >= def.stages.length - 1) st.done = true;
    }
  }
  // Мелкие бытовые события: примерно раз в 9–15 часов мирового времени.
  let t = world.lastSmallAt || world.startedAt;
  for (let guard = 0; guard < 20; guard++) {
    const gap = (9 + rng() * 6) * H;
    if (t + gap > now) break;
    t += gap;
    const pool = (arcsDef.smallEvents || []).filter((e) => !world.smallDone.includes(e.id) && checkStage(world.facts, e).ok);
    if (!pool.length) break;
    const e = pool[Math.floor(rng() * pool.length) % pool.length];
    world.smallDone.push(e.id);
    const changes = applyFacts(world, e, t, `small/${e.id}`);
    const ev = makeEvent('small', null, { ...e, title: 'Из жизни' }, t, changes, { topic: e.topic || 'life' });
    world.events.push(ev);
    created.push(ev);
  }
  world.lastSmallAt = Math.max(world.lastSmallAt || 0, t);
  world.lastAdvanceAt = now;
  if (world.events.length > 200) world.events.splice(0, world.events.length - 200);
  if (world.consistency.length > 100) world.consistency.splice(0, world.consistency.length - 100);
  created.sort((a, b) => a.at - b.at);
  return created;
}

/** Состояние сюжетных линий для панели и для генерации ответа. */
export function arcsView(world, arcsDef) {
  return arcsDef.arcs.map((def) => {
    const st = world.arcs[def.id];
    const idx = st ? st.stageIdx : -1;
    const cur = idx >= 0 ? def.stages[idx] : null;
    const nextStage = def.stages[idx + 1] || null;
    return {
      id: def.id, title: def.title, friend: def.friend, topic: def.topic,
      started: Boolean(st && idx >= 0), done: Boolean(st?.done), stageIndex: idx, stageCount: def.stages.length,
      stages: def.stages.map((s, i) => ({ id: s.id, title: s.title, reached: i <= idx })),
      current: cur ? { id: cur.id, title: cur.title, summary: cur.summary, tell: cur.tell, at: st.stageAt } : null,
      next: nextStage ? { title: nextStage.title, eta: st && idx >= 0 ? st.stageAt + nextStage.after * H : world.startedAt + (def.start || 0) * H } : null,
      blocked: st?.blocked || null,
    };
  });
}

export function untoldEvents(world, since = 0) {
  return world.events.filter((e) => !e.told && e.at >= since);
}

/** Чем персонаж занят в данный момент (для статуса и ответов «что делаешь?»). */
export function activity(world, persona, now) {
  const { hour, weekday } = localParts(now, persona.timezone);
  const weekend = ['сб', 'вс'].includes(String(weekday).toLowerCase().replace('.', ''));
  if (world.facts['swim.status']?.value === 'простуда') return { text: 'болеет: чай с чабрецом, плед, Корик на ногах', me: 'болею: чай с чабрецом, плед, Корик на ногах', place: 'дома' };
  if (hour >= 0 && hour < 3) return { text: 'не спит — читает детектив под пледом', me: 'не сплю, читаю детектив под пледом', place: 'дома' };
  if (hour >= 3 && hour < 7) return { text: 'спит (телефон под подушкой)', me: 'вообще-то сплю, но телефон под подушкой', place: 'дома' };
  if (hour >= 7 && hour < 10) return { text: 'пьёт чай и собирается в мастерскую', me: 'пью чай и собираюсь в мастерскую', place: 'дома' };
  if (hour >= 10 && hour < 18) return weekend ? { text: 'гуляет по Петроградке с плёночным фотоаппаратом', me: 'гуляю по Петроградке с плёночным фотоаппаратом', place: 'в городе' } : { text: 'в мастерской «Переплёт» — склеивает старую бумагу', me: 'сижу в мастерской, склеиваю старую бумагу', place: 'на работе' };
  if (hour >= 18 && hour < 20) return { text: 'едет домой на трамвае', me: 'еду домой на трамвае', place: 'в трамвае' };
  return { text: 'дома с Кориком, чайник только что вскипел', me: 'дома с Кориком, чайник только что вскипел', place: 'дома' };
}
