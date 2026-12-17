// Модель настроения: две оси (валентность — «приятно/неприятно», энергия — «бодро/вяло»),
// базовая линия из черт характера + поправка на время суток, экспоненциальный возврат к базе
// и журнал: каждое изменение хранит причину и величину сдвига.
import { clamp, round2, uid, localParts, dayPhase } from './text.js';

const H = 3600 * 1000;
export const HALF_LIFE_H = 6; // за 6 часов отклонение от базы уменьшается вдвое
const PHASE_ENERGY = { morning: -0.1, day: 0.1, evening: 0.05, night: -0.3 };
const PHASE_LABEL = { morning: 'утро', day: 'день', evening: 'вечер', night: 'ночь' };

export const EMOTIONS = {
  inspired: { label: 'воодушевлена', emoji: ['✨', '😄', '🙌'], color: '#e08a2e' },
  happy: { label: 'в хорошем настроении', emoji: ['😊', '☺️', '🌤'], color: '#d9a13b' },
  serene: { label: 'умиротворена', emoji: ['🍵', '🙂', '🌙'], color: '#6aa58e' },
  lively: { label: 'бодрая', emoji: ['😉', '⚡', '🙂'], color: '#c9873a' },
  calm: { label: 'спокойна', emoji: ['🙂', '🍵'], color: '#7c9aa8' },
  sleepy: { label: 'сонная', emoji: ['😴', '🥱'], color: '#8a8fb5' },
  wired: { label: 'взвинчена', emoji: ['🙃', '😅'], color: '#c86b4a' },
  pensive: { label: 'задумчива', emoji: ['🤔', '🌧'], color: '#6f7fa0' },
  tired: { label: 'устала', emoji: ['😮‍💨', '🥱'], color: '#8c8c9e' },
  irritated: { label: 'раздражена', emoji: ['😤', '🙄'], color: '#b8513f' },
  anxious: { label: 'встревожена', emoji: ['😟', '😬'], color: '#a8644f' },
  sad: { label: 'грустит', emoji: ['😔', '🌧'], color: '#5a6f94' },
};

/** Название эмоции по двум осям (+ подсказка из последней причины: тревога/раздражение). */
export function nameEmotion(v, e, hint = null) {
  if (v >= 0.45) return e >= 0.3 ? 'inspired' : e < -0.2 ? 'serene' : 'happy';
  if (v >= 0.1) return e >= 0.35 ? 'lively' : e < -0.3 ? 'sleepy' : 'calm';
  if (v >= -0.25) return e >= 0.3 ? 'wired' : e < -0.3 ? 'tired' : 'pensive';
  if (e >= 0.2) return hint === 'anxious' ? 'anxious' : 'irritated';
  return e < -0.35 ? 'tired' : 'sad';
}

export function baseline(persona, ts) {
  const b = persona.traits.baseline;
  const phase = dayPhase(localParts(ts, persona.timezone).hour);
  return { valence: b.valence, energy: clamp(b.energy + PHASE_ENERGY[phase], -1, 1), phase };
}

export function initialMood(persona, now) {
  const b = baseline(persona, now);
  const m = { valence: b.valence, energy: b.energy, emotion: nameEmotion(b.valence, b.energy), updatedAt: now, phase: b.phase, hint: null };
  return { current: m, log: [] };
}

/** Возврат к базовой линии за прошедшее время. Не пишет в журнал (это не событие). */
export function decay(mood, persona, now) {
  const cur = mood.current;
  const dtH = Math.max(0, (now - cur.updatedAt) / H);
  const b = baseline(persona, now);
  const k = Math.pow(0.5, dtH / HALF_LIFE_H);
  cur.valence = round2(b.valence + (cur.valence - b.valence) * k);
  cur.energy = round2(b.energy + (cur.energy - b.energy) * k);
  cur.updatedAt = now;
  if (dtH > 12) cur.hint = null;
  cur.emotion = nameEmotion(cur.valence, cur.energy, cur.hint);
  return mood;
}

/**
 * Сместить настроение и записать причину.
 * @param {{type:'user'|'life'|'news'|'time'|'feedback'|'system', label:string, detail?:string, ref?:string}} cause
 */
export function applyMood(mood, { dv = 0, de = 0, hint = null }, cause, now, persona) {
  const cur = mood.current;
  const vol = persona?.traits?.volatility ?? 1;
  const before = { valence: cur.valence, energy: cur.energy, emotion: cur.emotion };
  cur.valence = round2(clamp(cur.valence + dv * vol, -1, 1));
  cur.energy = round2(clamp(cur.energy + de * vol, -1, 1));
  if (hint) cur.hint = hint;
  cur.emotion = nameEmotion(cur.valence, cur.energy, cur.hint);
  cur.updatedAt = now;
  const entry = {
    id: uid('mood_'), at: now, cause, dv: round2(cur.valence - before.valence), de: round2(cur.energy - before.energy),
    before, after: { valence: cur.valence, energy: cur.energy, emotion: cur.emotion },
  };
  if (Math.abs(entry.dv) + Math.abs(entry.de) < 0.005) return null;
  mood.log.push(entry);
  if (mood.log.length > 150) mood.log.splice(0, mood.log.length - 150);
  return entry;
}

/** Смена времени суток — отдельное событие в журнале (энергия меняется вместе с базовой линией). */
export function checkPhase(mood, persona, now) {
  const b = baseline(persona, now);
  if (mood.current.phase === b.phase) return null;
  const prev = mood.current.phase;
  mood.current.phase = b.phase;
  const de = PHASE_ENERGY[b.phase] - (PHASE_ENERGY[prev] ?? 0);
  return applyMood(mood, { dv: 0, de }, { type: 'time', label: `наступил${b.phase === 'night' ? 'а' : b.phase === 'morning' ? 'о' : ''} ${PHASE_LABEL[b.phase]}`, detail: `время суток: ${PHASE_LABEL[prev] || '—'} → ${PHASE_LABEL[b.phase]}` }, now, persona);
}

/** Влияние реплики пользователя на настроение персонажа (сопереживание, комплименты, грубость). */
export function userImpact(analysis) {
  const { sentiment: s, intents } = analysis;
  const out = { dv: 0, de: 0, hint: null, label: '', parts: [] };
  if (intents.includes('compliment')) { out.dv += 0.2; out.de += 0.05; out.parts.push('комплимент'); }
  if (intents.includes('thanks')) { out.dv += 0.06; out.parts.push('благодарность'); }
  if (intents.includes('insult')) { out.dv -= 0.25; out.de += 0.2; out.hint = 'angry'; out.parts.push('грубость'); }
  if (intents.includes('opinion')) { out.de += 0.1; out.parts.push('спор о важном для неё'); }
  if (intents.includes('laugh')) { out.dv += 0.05; out.de += 0.03; out.parts.push('смех собеседника'); }
  if (s.score <= -0.3) {
    // сопереживание: чуть грустнее и собраннее
    out.dv -= 0.12 * Math.min(1, Math.abs(s.score) + 0.3);
    out.de += 0.03;
    if (s.top === 'anxious') out.hint = 'anxious';
    out.parts.push(`собеседнику, похоже, нелегко`);
  } else if (s.score >= 0.3) {
    out.dv += 0.12 * Math.min(1, s.score + 0.3);
    out.de += 0.05;
    out.parts.push('радость собеседника');
  }
  out.label = out.parts.join(', ');
  out.dv = round2(out.dv); out.de = round2(out.de);
  return out;
}

/** Последняя заметная причина настроения (для объяснения «почему я такая»). */
export function mainCause(mood, now, { withinH = 30, min = 0.1 } = {}) {
  // Причина должна «совпадать по знаку» с текущим состоянием: хорошее настроение объясняем
  // приятным событием, плохое — неприятным, «взвинченность»/бодрость — всплеском энергии.
  const cur = mood.current;
  const want = cur.valence >= 0.1 ? 'pos' : cur.valence <= -0.05 ? 'neg' : (cur.energy >= 0.3 ? 'energy' : cur.energy <= -0.3 ? 'tired' : 'any');
  let best = null, bestScore = 0;
  for (let i = mood.log.length - 1; i >= 0; i--) {
    const e = mood.log[i];
    if (now - e.at > withinH * H) break;
    if (e.cause.type === 'time' || e.cause.type === 'feedback') continue;
    const ok = want === 'pos' ? e.dv >= min : want === 'neg' ? e.dv <= -min : want === 'energy' ? e.de >= min : want === 'tired' ? e.de <= -min : (Math.abs(e.dv) >= min || Math.abs(e.de) >= min + 0.05);
    if (!ok) continue;
    // значимость = величина сдвига × «свежесть» (полураспад 12 ч)
    const score = (Math.abs(e.dv) + Math.abs(e.de) * 0.5) * Math.pow(0.5, (now - e.at) / (12 * H));
    if (score > bestScore) { best = e; bestScore = score; }
  }
  return best;
}

/** Модуляция стиля настроением (в пределах границ адаптации). */
export function moodStyle(cur) {
  return {
    verbosity: round2(0.15 * cur.energy + 0.05 * cur.valence),
    initiative: round2(0.2 * cur.energy + 0.1 * cur.valence),
    emoji: round2(cur.valence >= 0 ? 0.3 * cur.valence : 0.6 * cur.valence),
    humor: round2(cur.valence < -0.3 ? -0.3 : 0.1 * cur.valence),
    questions: round2(0.1 * cur.energy),
  };
}
