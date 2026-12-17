// API «Переводчика животных»: /api/04-animal-translator/...
import path from 'node:path';
import { createService, ApiError } from './lib/service.js';

export default function setup({ route, utils, dataDir, appDir, log }) {
  const svc = createService({ dataDir, seedDir: path.join(appDir, 'data') });
  log(`база: ${svc.store.file}`);

  const wrap = fn => async req => {
    try { return await fn(req); } catch (e) {
      if (e instanceof ApiError) throw new utils.HttpError(e.status, e.message, e.details);
      throw e;
    }
  };

  route('GET', '/bootstrap', wrap(() => svc.bootstrap()));
  route('GET', '/knowledge/:species', wrap(req => svc.knowledge(req.params.species)));
  route('GET', '/sources', wrap(req => svc.sources(req.query.species)));
  route('POST', '/parse', wrap(req => svc.parse(req.body)));
  route('POST', '/interpret', wrap(req => svc.interpret(req.body)));
  route('POST', '/feedback', wrap(req => svc.feedback(req.body)));
  route('POST', '/sources', wrap(req => svc.addSource(req.body)));
  route('DELETE', '/rules/:rule/sources/:source', wrap(req => svc.removeSource(req.params.rule, req.params.source)));
  route('GET', '/adaptation', wrap(() => svc.adaptationState()));
  route('POST', '/adaptation/reset', wrap(req => svc.reset(req.body)));
}
