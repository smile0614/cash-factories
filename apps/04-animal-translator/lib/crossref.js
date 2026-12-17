// Работа с Crossref REST API (https://api.crossref.org) — бесплатный, без ключа.
// Используется в двух местах: скрипт scripts/verify-sources.js (перепроверка всех DOI из базы)
// и API добавления пользовательского источника (живой запрос перед сохранением).

const UA = 'animal-translator-prototype/1.0 (educational test project)';

export const SPECIES_TERMS = {
  cat: ['cat', 'cats', 'feline', 'felis', 'kitten'],
  dog: ['dog', 'dogs', 'canine', 'canis', 'canid', 'canids', 'puppy', 'puppies'],
  horse: ['horse', 'horses', 'equine', 'equus', 'equid', 'equids', 'pony', 'ponies', 'mare', 'mares', 'stallion'],
  chicken: ['chicken', 'chickens', 'fowl', 'gallus', 'hen', 'hens', 'rooster', 'roosters', 'junglefowl', 'chick', 'chicks', 'poultry'],
};

/** Привести DOI к каноническому виду: без префикса https://doi.org/, в нижнем регистре. */
export function normalizeDoi(input = '') {
  const s = String(input).trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '');
  return /^10\.\d{4,9}\/\S+$/.test(s) ? s.toLowerCase() : null;
}

function cleanText(s = '') {
  return String(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Сжать ответ Crossref до нужных полей. */
export function normalizeWork(m) {
  const dp = (m['published-print'] || m['published-online'] || m.issued || {})['date-parts']?.[0] || [];
  return {
    doi: String(m.DOI || '').toLowerCase(),
    title: cleanText(m.title?.[0] || ''),
    authors: (m.author || []).map(a => [a.family, a.given].filter(Boolean).join(', ')).filter(Boolean),
    year: dp[0] || null,
    journal: cleanText(m['container-title']?.[0] || ''),
    volume: m.volume || '',
    issue: m.issue || '',
    pages: m.page || m['article-number'] || '',
    type: m.type || '',
    url: `https://doi.org/${m.DOI}`,
    abstract: cleanText(m.abstract || '').slice(0, 2000),
    subjects: m.subject || [],
  };
}

/**
 * Запросить метаданные DOI. Возвращает { ok:true, work } | { ok:false, status, error }.
 * fetchImpl можно подменить в тестах.
 */
export async function fetchCrossref(doi, { fetchImpl = fetch, timeoutMs = 12000, retries = 3 } = {}) {
  const url = 'https://api.crossref.org/works/' + encodeURIComponent(doi);
  let lastErr = '';
  for (let attempt = 0; attempt <= retries; attempt++) {
    let res;
    try {
      res = await fetchImpl(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
    } catch (e) {
      lastErr = e.name === 'TimeoutError' ? `таймаут ${timeoutMs} мс` : (e.cause?.code || e.message);
      continue;
    }
    if (res.status === 404) return { ok: false, status: 404, error: 'DOI не найден в Crossref' };
    if (res.status === 429 || res.status >= 500) {
      lastErr = `Crossref ответил ${res.status}`;
      await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
      continue;
    }
    if (!res.ok) return { ok: false, status: res.status, error: `Crossref ответил ${res.status}` };
    const data = await res.json().catch(() => null);
    if (!data?.message) return { ok: false, status: 502, error: 'Crossref вернул некорректный ответ' };
    return { ok: true, work: normalizeWork(data.message) };
  }
  return { ok: false, status: 502, error: `Crossref недоступен (${lastErr})` };
}

const norm = s => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Сравнить сохранённые метаданные источника с ответом Crossref. Возвращает список расхождений. */
export function compareWithCrossref(stored, work) {
  const issues = [];
  if (norm(stored.title) !== norm(work.title)) issues.push(`название: «${stored.title}» ≠ «${work.title}»`);
  if (Number(stored.year) !== Number(work.year)) issues.push(`год: ${stored.year} ≠ ${work.year}`);
  const firstStored = norm(String(stored.authors?.[0] || '').split(',')[0]);
  const families = (work.authors || []).map(a => norm(a.split(',')[0]));
  if (!firstStored || !families.includes(firstStored)) issues.push(`автор «${stored.authors?.[0]}» не найден среди авторов Crossref`);
  if (norm(stored.journal) !== norm(work.journal)) issues.push(`журнал: «${stored.journal}» ≠ «${work.journal}»`);
  return issues;
}

/** Есть ли в метаданных упоминание вида (по названию, аннотации, ключевым словам). */
export function mentionsSpecies(work, speciesId) {
  const terms = SPECIES_TERMS[speciesId] || [];
  const words = new Set(norm([work.title, work.abstract, work.journal, ...(work.subjects || [])].join(' ')).split(' '));
  return terms.filter(t => words.has(t));
}
