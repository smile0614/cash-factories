export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const UA = 'cash-factories-prototype/1.0 (educational test project; Node.js)';
const cache = new Map(); // url -> { at, value }

/**
 * GET-запрос с таймаутом и кэшем в памяти.
 * @param {string} url
 * @param {{timeoutMs?:number, cacheTtlMs?:number, headers?:Record<string,string>}} [opts]
 * @returns {Promise<string>}
 * Ошибки сети/HTTP превращаются в HttpError(502) с понятным текстом — их удобно показывать пользователю.
 */
export async function fetchText(url, { timeoutMs = 10000, cacheTtlMs = 10 * 60 * 1000, headers = {} } = {}) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < cacheTtlMs) return hit.value;
  let res;
  try {
    res = await fetch(url, { headers: { 'User-Agent': UA, Accept: '*/*', ...headers }, signal: AbortSignal.timeout(timeoutMs), redirect: 'follow' });
  } catch (e) {
    const reason = e.name === 'TimeoutError' ? `таймаут ${timeoutMs} мс` : (e.cause?.code || e.message);
    // Если есть устаревшая копия — лучше отдать её, чем ничего.
    if (hit) return hit.value;
    throw new HttpError(502, `Источник недоступен: ${new URL(url).host} (${reason})`, { url });
  }
  if (!res.ok) {
    if (hit) return hit.value;
    throw new HttpError(502, `Источник ответил ошибкой ${res.status}: ${new URL(url).host}`, { url, status: res.status });
  }
  const value = await res.text();
  cache.set(url, { at: Date.now(), value });
  return value;
}

export async function fetchJson(url, opts) {
  const text = await fetchText(url, { ...opts, headers: { Accept: 'application/json', ...(opts?.headers || {}) } });
  try { return JSON.parse(text); } catch { throw new HttpError(502, `Источник вернул не JSON: ${new URL(url).host}`, { url }); }
}

export function clearFetchCache() { cache.clear(); }
