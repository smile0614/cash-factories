// Обёртка над API приложения. Ошибки превращаются в объект Error с полями status и details.
const BASE = '../api/03-companion';

export async function api(path, { method = 'GET', body, timeoutMs = 60000 } = {}) {
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    const err = new Error(e.name === 'TimeoutError' ? 'Сервер не ответил вовремя' : 'Нет связи с сервером');
    err.status = 0; err.network = true;
    throw err;
  }
  let data = null;
  try { data = await res.json(); } catch { /* пустой ответ */ }
  if (!res.ok) {
    const err = new Error(data?.error || `Ошибка ${res.status}`);
    err.status = res.status; err.details = data?.details;
    throw err;
  }
  return data;
}
