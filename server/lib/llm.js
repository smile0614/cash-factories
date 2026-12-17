// Необязательный доступ к языковой модели. Настраивается через .env (см. .env.example).
// Без настроек enabled() === false и приложения используют встроенные правила.
import { HttpError } from './http.js';

function cfg() {
  const provider = (process.env.LLM_PROVIDER || 'none').toLowerCase();
  return {
    provider,
    baseUrl: (process.env.LLM_BASE_URL || (provider === 'anthropic' ? 'https://api.anthropic.com/v1' : '')).replace(/\/+$/, ''),
    apiKey: process.env.LLM_API_KEY || '',
    model: process.env.LLM_MODEL || '',
  };
}

export function enabled() {
  const c = cfg();
  if (c.provider === 'anthropic') return Boolean(c.apiKey && c.model);
  if (c.provider === 'openai') return Boolean(c.baseUrl && c.model);
  return false;
}

/** Описание настроек без секретов — можно показывать в интерфейсе. */
export function info() {
  const c = cfg();
  return { enabled: enabled(), provider: c.provider, model: c.model || null, host: c.baseUrl ? new URL(c.baseUrl).host : null };
}

/**
 * @param {{role:'user'|'assistant', content:string}[]} messages
 * @param {{system?:string, temperature?:number, maxTokens?:number, timeoutMs?:number}} [opts]
 * @returns {Promise<string>} текст ответа
 */
export async function chat(messages, { system = '', temperature = 0.8, maxTokens = 700, timeoutMs = 45000 } = {}) {
  const c = cfg();
  if (!enabled()) throw new HttpError(503, 'Языковая модель не настроена');
  let res, data;
  try {
    if (c.provider === 'anthropic') {
      res = await fetch(`${c.baseUrl}/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': c.apiKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: c.model, system, messages, max_tokens: maxTokens, temperature }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } else {
      res = await fetch(`${c.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(c.apiKey ? { authorization: `Bearer ${c.apiKey}` } : {}) },
        body: JSON.stringify({ model: c.model, messages: system ? [{ role: 'system', content: system }, ...messages] : messages, max_tokens: maxTokens, temperature }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    }
    data = await res.json().catch(() => ({}));
  } catch (e) {
    throw new HttpError(502, `Языковая модель недоступна (${e.name === 'TimeoutError' ? 'таймаут' : e.cause?.code || e.message})`);
  }
  if (!res.ok) throw new HttpError(502, `Языковая модель вернула ошибку ${res.status}: ${data?.error?.message || ''}`.trim());
  const text = c.provider === 'anthropic'
    ? (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('')
    : data.choices?.[0]?.message?.content;
  if (!text) throw new HttpError(502, 'Языковая модель вернула пустой ответ');
  return text.trim();
}
