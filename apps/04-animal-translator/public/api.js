// Тонкая обёртка над API приложения. Относительные URL: страница живёт по /04-animal-translator/.
const BASE = '../api/04-animal-translator';

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

async function call(method, path, body) {
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Сервер недоступен. Проверьте, что он запущен (npm start), и повторите.', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || `Ошибка сервера (${res.status})`, res.status);
  return data;
}

export const api = {
  bootstrap: () => call('GET', '/bootstrap'),
  knowledge: species => call('GET', `/knowledge/${encodeURIComponent(species)}`),
  sources: species => call('GET', `/sources${species ? `?species=${encodeURIComponent(species)}` : ''}`),
  parse: body => call('POST', '/parse', body),
  interpret: body => call('POST', '/interpret', body),
  feedback: body => call('POST', '/feedback', body),
  addSource: body => call('POST', '/sources', body),
  removeSource: (rule, source) => call('DELETE', `/rules/${encodeURIComponent(rule)}/sources/${encodeURIComponent(source)}`),
  adaptation: () => call('GET', '/adaptation'),
  reset: mode => call('POST', '/adaptation/reset', { mode }),
};
