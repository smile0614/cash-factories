// Адаптация: рейтинги Эло для вопросов и игроков, адаптивный выбор следующего вопроса,
// веса шаблонов генератора, меняющиеся от обратной связи редактора.
// Важно: адаптация меняет только порядок, сложность и частоту шаблонов — но не тексты и не факты вопросов.
import { TEMPLATES } from './generator.js';

export const DEFAULT_PARAMS = Object.freeze({
  startPlayerRating: 1000, // стартовый рейтинг нового игрока
  kQuestion: 48,           // скорость изменения рейтинга вопроса после ответа (высокая: игроков в прототипе мало)
  kPlayer: 48,             // скорость изменения рейтинга игрока
  targetSuccess: 0.65,     // целевая вероятность верного ответа при выборе следующего вопроса
  questionsPerRun: 6,      // вопросов в одном прохождении (из пула опросника)
  rejectFactor: 0.8,       // множитель веса шаблона, когда редактор отклоняет вопрос
  editFactor: 0.9,         // множитель, когда редактор исправляет фактическое поле вопроса
  approveFactor: 1.03,     // множитель, когда редактор подтверждает вопрос без правок
  minWeight: 0.2, maxWeight: 1.5,
  excludeBelow: 0.35,      // шаблоны с весом ниже порога не используются при следующей генерации
  flagMinAttempts: 5,      // после скольких ответов проверять «подозрительные» вопросы
});

export const PARAM_LABELS = {
  startPlayerRating: 'Стартовый рейтинг игрока', kQuestion: 'K-фактор вопроса', kPlayer: 'K-фактор игрока',
  targetSuccess: 'Целевая вероятность успеха', questionsPerRun: 'Вопросов за прохождение', rejectFactor: 'Множитель при отклонении',
  editFactor: 'Множитель при исправлении', approveFactor: 'Множитель при подтверждении', minWeight: 'Мин. вес шаблона', maxWeight: 'Макс. вес шаблона',
  excludeBelow: 'Порог исключения шаблона', flagMinAttempts: 'Ответов до проверки «подозрительных» вопросов',
};

export function defaultWeights() {
  return Object.fromEntries(Object.keys(TEMPLATES).map(k => [k, 1]));
}

export function defaultState() {
  return { params: { ...DEFAULT_PARAMS }, templateWeights: defaultWeights(), questionStats: {}, players: {}, events: [], resetAt: new Date().toISOString() };
}

/** Ожидаемая вероятность верного ответа игрока с рейтингом rp на вопрос с рейтингом rq. */
export function expected(rp, rq) {
  return 1 / (1 + Math.pow(10, (rq - rp) / 400));
}

export function difficultyOf(rating) {
  if (rating >= 1090) return { key: 'hard', label: 'сложный', stars: 3 };
  if (rating >= 960) return { key: 'medium', label: 'средний', stars: 2 };
  return { key: 'easy', label: 'лёгкий', stars: 1 };
}

/** Обновление рейтингов после ответа со счётом score∈[0,1]. */
export function updateRatings(rp, rq, score, { kPlayer = DEFAULT_PARAMS.kPlayer, kQuestion = DEFAULT_PARAMS.kQuestion } = {}) {
  const e = expected(rp, rq);
  return { expected: e, player: Math.round(rp + kPlayer * (score - e)), question: Math.round(rq - kQuestion * (score - e)) };
}

/**
 * Выбрать следующий вопрос: тот, у которого ожидаемая вероятность успеха ближе всего к целевой.
 * @param {{id:string, rating:number}[]} pool
 */
export function pickNext(pool, askedIds, playerRating, targetSuccess = DEFAULT_PARAMS.targetSuccess) {
  const asked = new Set(askedIds);
  let best = null, bestGap = Infinity;
  for (const q of pool) {
    if (asked.has(q.id)) continue;
    const p = expected(playerRating, q.rating);
    const gap = Math.abs(p - targetSuccess);
    if (gap < bestGap - 1e-9) { best = { ...q, chance: p }; bestGap = gap; }
  }
  return best;
}

/** Новый вес шаблона после действия редактора. */
export function adjustWeight(current, action, params = DEFAULT_PARAMS) {
  const f = action === 'reject' ? params.rejectFactor : action === 'edit' ? params.editFactor : action === 'approve' ? params.approveFactor : 1;
  const v = Math.round(Math.min(params.maxWeight, Math.max(params.minWeight, (current ?? 1) * f)) * 1000) / 1000;
  return v;
}

/** Начальный рейтинг вопроса (по шаблону) и текущий — из статистики, если она есть. */
export function questionRating(q, stats) {
  return stats?.[q.id]?.rating ?? TEMPLATES[q.template]?.prior ?? 1000;
}

/** Подозрительный вопрос: почти никто не отвечает верно или отвечают все — повод редактору перепроверить (сами факты не меняем). */
export function suspicious(stat, params = DEFAULT_PARAMS) {
  if (!stat || stat.attempts < params.flagMinAttempts) return null;
  const acc = stat.scoreSum / stat.attempts;
  if (acc <= 0.15) return 'Почти никто не отвечает верно — проверьте формулировку и ответ.';
  if (acc >= 0.98 && stat.attempts >= params.flagMinAttempts * 2) return 'Отвечают верно все — вопрос, возможно, слишком очевиден.';
  return null;
}
