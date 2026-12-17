// Подсчёт результата по правилам механики. Балл вопроса — число от 0 до 1.
//   choice / truefalse — 1 за верный вариант, иначе 0;
//   order  — доля верно упорядоченных пар (тау Кендалла, приведённая к 0…1);
//   match  — доля верных пар;
//   typein — точное совпадение 1; для чисел ошибка в пределах допуска — 0.5.

export function normalizeText(s = '') {
  return String(s).toLowerCase().replace(/ё/g, 'е').replace(/[«»"'„“”.,!?;:()\-–—]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function orderScore(correct = [], given = []) {
  const pos = new Map(given.map((id, i) => [id, i]));
  if (correct.length < 2 || correct.some(id => !pos.has(id))) return 0;
  let ok = 0, total = 0;
  for (let i = 0; i < correct.length; i++) {
    for (let j = i + 1; j < correct.length; j++) {
      total++;
      if (pos.get(correct[i]) < pos.get(correct[j])) ok++;
    }
  }
  return ok / total;
}

/**
 * @param {object} q вопрос (type, answer, options …)
 * @param {object} response ответ игрока: {optionId} | {order:[]} | {pairs:{}} | {text}
 * @returns {{score:number, correct:boolean, partial:boolean, detail:string}}
 */
export function scoreAnswer(q, response = {}) {
  let score = 0, detail = '';
  switch (q.type) {
    case 'choice':
    case 'truefalse': {
      score = response.optionId != null && String(response.optionId) === String(q.answer) ? 1 : 0;
      detail = score ? 'Верный вариант' : 'Неверный вариант';
      break;
    }
    case 'order': {
      score = orderScore(q.answer, response.order || []);
      const n = q.answer.length, pairs = n * (n - 1) / 2;
      detail = `Верно упорядочено пар: ${Math.round(score * pairs)} из ${pairs}`;
      break;
    }
    case 'match': {
      const keys = Object.keys(q.answer || {});
      const ok = keys.filter(k => response.pairs && response.pairs[k] === q.answer[k]).length;
      score = keys.length ? ok / keys.length : 0;
      detail = `Верных пар: ${ok} из ${keys.length}`;
      break;
    }
    case 'typein': {
      const given = normalizeText(response.text);
      const accepted = (q.answer?.accepted || []).map(normalizeText).filter(Boolean);
      if (!given) { score = 0; detail = 'Ответ не введён'; break; }
      if (accepted.includes(given)) { score = 1; detail = 'Точное совпадение'; break; }
      if (q.answer?.numeric) {
        const g = Number(given.replace(/\s/g, '').replace(',', '.'));
        const best = Math.min(...accepted.map(a => Math.abs(Number(a.replace(/\s/g, '').replace(',', '.')) - g)).filter(Number.isFinite));
        if (Number.isFinite(g) && best === 0) { score = 1; detail = 'Точное совпадение'; }
        else if (Number.isFinite(g) && best <= (q.answer.tolerance ?? 0)) { score = 0.5; detail = `Почти: ошибка ${best}`; }
        else detail = 'Не совпадает';
      } else detail = 'Не совпадает';
      break;
    }
    default:
      detail = 'Неизвестная механика';
  }
  score = Math.max(0, Math.min(1, score));
  return { score, correct: score === 1, partial: score > 0 && score < 1, detail };
}

/** Очки: 100 × балл × множитель сложности (лёгкий 1, средний 1.25, сложный 1.5). */
export function pointsFor(score, rating) {
  const mult = rating >= 1090 ? 1.5 : rating >= 960 ? 1.25 : 1;
  return Math.round(100 * score * mult);
}
