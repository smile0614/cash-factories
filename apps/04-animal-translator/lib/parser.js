// Разбор свободного описания на признаки и контекст по словарю (data/vocabulary.json, data/contexts.json).
//
// Ключевое слово — одна или несколько «частей» через «&». Каждая часть — регулярное выражение,
// которое должно начинаться с начала слова. Все части должны встретиться в одной фразе
// (фразы режутся по знакам препинания и союзам «и/а/но») на расстоянии не больше MAX_SPAN символов.
// Отрицание («не», «ни», «без», «нет») прямо перед найденным словом отменяет совпадение.
// Словарь общий для всех видов: так мы узнаём признаки, описанные только у другого вида,
// и честно сообщаем «для этого вида данных нет», а не подбираем случайное правило.

const MAX_SPAN = 50;
const WORD_START = '(?<![\\p{L}\\p{N}])';
const WORD_END = '(?![\\p{L}\\p{N}])';
const NEGATION = /(?:^|[^\p{L}])(?:не|ни|без|нет)\s+$/u;
const CLAUSE_SEP = /[.!?;,:\n()]+|\s(?:и|а|но|затем|потом|зато|однако)\s/gu;

export function normalizeText(s = '') {
  // Длина строки сохраняется (ё → е, нижний регистр) — смещения совпадений совпадают с исходным текстом.
  return String(s).replace(/[ёЁ]/g, m => (m === 'ё' ? 'е' : 'Е')).toLowerCase();
}

function compilePart(part) {
  return new RegExp(WORD_START + '(?:' + part.replace(/\\b/g, WORD_END) + ')', 'gu');
}

/** Скомпилировать словарь один раз. */
export function compileVocabulary({ features = [], contexts = [], groupWords = {} }) {
  const compileEntry = e => ({ ...e, matchers: (e.keywords || []).map(k => k.split('&').map(p => compilePart(p.trim()))) });
  return {
    features: features.map(compileEntry),
    contexts: contexts.map(compileEntry),
    groupWords: Object.fromEntries(Object.entries(groupWords).map(([g, words]) => [g, words.map(w => compilePart(w))])),
    byId: Object.fromEntries(features.map(f => [f.id, f])),
  };
}

function splitClauses(text) {
  const out = [];
  let last = 0;
  CLAUSE_SEP.lastIndex = 0;
  for (let m; (m = CLAUSE_SEP.exec(text));) {
    if (m.index > last) out.push([last, m.index]);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push([last, text.length]);
  return out;
}

function findAll(re, s) {
  const res = [];
  re.lastIndex = 0;
  for (let m; (m = re.exec(s));) {
    if (m[0].length === 0) { re.lastIndex++; continue; }
    if (!NEGATION.test(s.slice(Math.max(0, m.index - 20), m.index))) res.push([m.index, m.index + m[0].length]);
  }
  return res;
}

/** Найти лучшее (самое компактное) совпадение составного ключа в фразе. */
function matchPattern(parts, clause) {
  const hits = parts.map(re => findAll(re, clause));
  if (hits.some(h => h.length === 0)) return null;
  let best = null;
  const walk = (i, chosen) => {
    if (i === hits.length) {
      const start = Math.min(...chosen.map(c => c[0]));
      const end = Math.max(...chosen.map(c => c[1]));
      if (end - start <= MAX_SPAN && (!best || end - start < best.span)) best = { span: end - start, spans: chosen.slice() };
      return;
    }
    for (const h of hits[i].slice(0, 6)) { chosen.push(h); walk(i + 1, chosen); chosen.pop(); }
  };
  walk(0, []);
  return best?.spans || null;
}

function matchEntry(entry, text, clauses) {
  const spans = [];
  for (const [cs, ce] of clauses) {
    const clause = text.slice(cs, ce);
    for (const parts of entry.matchers) {
      const found = matchPattern(parts, clause);
      if (found) spans.push(...found.map(([s, e]) => [s + cs, e + cs]));
    }
  }
  if (!spans.length) return null;
  // убрать дубликаты и вложенные отрезки
  spans.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged = [];
  for (const s of spans) {
    const prev = merged[merged.length - 1];
    if (prev && s[0] < prev[1]) prev[1] = Math.max(prev[1], s[1]);
    else merged.push(s.slice());
  }
  return merged;
}

const overlaps = (a, b) => a.some(([s1, e1]) => b.some(([s2, e2]) => s1 < e2 && s2 < e1));

/**
 * @param {string} rawText
 * @param {{id:string, contexts:string[]}} species
 * @param {ReturnType<compileVocabulary>} vocab
 */
export function parseDescription(rawText, species, vocab) {
  const original = String(rawText || '').slice(0, 2000);
  const text = normalizeText(original);
  const empty = { features: [], foreign: [], contexts: [], ignoredContexts: [], hints: [], spans: [] };
  if (!text.trim()) return empty;
  const clauses = splitClauses(text);

  const featureHits = [];
  for (const f of vocab.features) {
    const spans = matchEntry(f, text, clauses);
    if (spans) featureHits.push({ f, spans, valid: f.species.includes(species.id) });
  }
  const validHits = featureHits.filter(h => h.valid);
  // Чужой признак, совпавший с тем же фрагментом, что и признак этого вида, — это та же фраза,
  // просто описанная в словаре и для другого вида («замер» у собаки и у курицы). Его не показываем.
  const foreignHits = featureHits.filter(h => !h.valid && !validHits.some(v => overlaps(v.spans, h.spans)));

  const ctxHits = [];
  for (const c of vocab.contexts) {
    const spans = matchEntry(c, text, clauses);
    if (spans) ctxHits.push({ c, spans, valid: species.contexts.includes(c.id) });
  }

  const frag = spans => spans.map(([s, e]) => original.slice(s, e));
  const result = {
    features: validHits.map(h => ({ id: h.f.id, label: h.f.label, group: h.f.group, fragments: frag(h.spans) })),
    foreign: foreignHits.map(h => ({ id: h.f.id, label: h.f.label, group: h.f.group, species: h.f.species, fragments: frag(h.spans) })),
    contexts: ctxHits.filter(h => h.valid).map(h => ({ id: h.c.id, label: h.c.label, fragments: frag(h.spans) })),
    ignoredContexts: ctxHits.filter(h => !h.valid).map(h => ({ id: h.c.id, label: h.c.label, fragments: frag(h.spans) })),
    hints: [],
    spans: [],
  };
  for (const h of validHits) for (const [s, e] of h.spans) result.spans.push({ start: s, end: e, kind: 'feature', ref: h.f.id });
  for (const h of foreignHits) for (const [s, e] of h.spans) result.spans.push({ start: s, end: e, kind: 'foreign', ref: h.f.id });
  for (const h of ctxHits) for (const [s, e] of h.spans) result.spans.push({ start: s, end: e, kind: h.valid ? 'context' : 'ignored', ref: h.c.id });
  result.spans.sort((a, b) => a.start - b.start);

  // Подсказки: часть тела упомянута, но конкретный признак не распознан.
  const recognizedGroups = new Set([...validHits, ...foreignHits].map(h => h.f.group));
  for (const [group, res] of Object.entries(vocab.groupWords)) {
    if (recognizedGroups.has(group)) continue;
    for (const re of res) {
      const hit = findAll(re, text)[0];
      if (hit) {
        const covered = result.spans.some(s => s.start <= hit[0] && s.end >= hit[1]);
        if (!covered) { result.hints.push({ group, word: original.slice(hit[0], hit[1]) }); break; }
      }
    }
  }
  return result;
}
