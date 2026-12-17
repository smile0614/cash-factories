// API «Живого собеседника»: /api/03-companion/...
import { createCompanion } from './lib/companion.js';

export default function setup({ route, utils, dataDir, appDir, log }) {
  const c = createCompanion({
    dataDir, appDir, log,
    store: utils.jsonStore,
    llm: utils.llm,
    llmInfo: () => utils.llm.info(),
    fetchFeeds: utils.fetchFeeds,
    HttpError: utils.HttpError,
  });
  const body = (req) => (req.body && typeof req.body === 'object' ? req.body : {});

  route('GET', '/state', () => c.getState());
  route('POST', '/chat', (req) => c.chat(body(req).text));
  route('POST', '/chat/retry', (req) => c.retryNews(body(req).messageId));
  route('POST', '/greet', (req) => c.greet({ force: Boolean(body(req).force) }));
  route('POST', '/feedback', (req) => c.feedback(body(req).messageId, body(req).value));
  route('GET', '/news', (req) => c.getNews({ refresh: req.query.refresh === '1' }));
  route('POST', '/news/:id/discuss', (req) => c.discussNews(req.params.id));
  route('POST', '/time/advance', (req) => c.advanceTime(body(req).hours));
  route('DELETE', '/memory/:id', (req) => c.removeMemory(req.params.id));
  route('POST', '/reset', (req) => c.reset(body(req).scope || 'all'));
  route('POST', '/debug/fail-next', (req) => c.setFailNext(body(req).on !== false));
}
