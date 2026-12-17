// Прикладной слой: соединяет хранилище, разбор текста, движок и Crossref. Не зависит от HTTP —
// его используют и server.js, и тесты.
import fs from 'node:fs';
import path from 'node:path';
import { Store } from './db.js';
import { parseDescription } from './parser.js';
import { interpret, scoreRule, expandFeatures, PARAMS } from './engine.js';
import { fetchCrossref, normalizeDoi, mentionsSpecies } from './crossref.js';

export class ApiError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}

const strArray = (v, max, name) => {
  if (v == null) return [];
  if (!Array.isArray(v) || v.some(x => typeof x !== 'string')) throw new ApiError(400, `Поле ${name} должно быть массивом строк`);
  return [...new Set(v)].slice(0, max);
};

export function createService({ dataDir, seedDir, fetchImpl } = {}) {
  const store = new Store({ dataDir, seedDir });
  const verificationFile = path.join(seedDir, 'sources-verification.json');

  function speciesOr404(id) {
    const sp = store.kb().speciesById[id];
    if (!sp) throw new ApiError(id ? 404 : 400, id ? `Вид «${id}» не найден в базе` : 'Не выбран вид животного');
    return sp;
  }

  function normalizeRequest(body = {}) {
    if (typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, 'Ожидался JSON-объект');
    const sp = speciesOr404(body.species);
    const text = typeof body.text === 'string' ? body.text.slice(0, 2000) : '';
    return { species: sp.id, features: strArray(body.features, 40, 'features'), contexts: strArray(body.contexts, 6, 'contexts'), text };
  }

  function sourceView(link) {
    const s = store.kb().sourceById[link.id];
    return s ? { ...s, claim: link.claim, linkOrigin: link.origin, bonus: link.bonus, note: link.note } : null;
  }

  function ruleView(ruleId) {
    const kb = store.kb();
    const r = kb.ruleById[ruleId];
    return {
      id: r.id, title: r.title, phrase: r.phrase, meaning: r.meaning, caveat: r.caveat, evidence: r.evidence,
      evidenceLabel: PARAMS.evidence[r.evidence].label, cap: PARAMS.evidence[r.evidence].cap,
      key: r.key, minKeys: r.minKeys, supporting: r.supporting, contra: r.contra, contexts: r.contexts,
      sources: r.sources.map(sourceView).filter(Boolean),
    };
  }

  const withRule = x => (x ? { ...x, rule: ruleView(x.ruleId) } : x);

  function run(req) {
    const kb = store.kb();
    const parsed = req.text ? parseDescription(req.text, kb.speciesById[req.species], kb.vocab) : null;
    return interpret(kb, { ...req, parsed }, store.adaptation());
  }

  return {
    store,
    close: () => store.close(),

    bootstrap() {
      const kb = store.kb();
      let verification = null;
      try { verification = JSON.parse(fs.readFileSync(verificationFile, 'utf8')); } catch { /* файла может не быть */ }
      return {
        species: kb.species.map(s => ({
          ...s,
          ruleCount: kb.rules.filter(r => r.species === s.id).length,
          sourceCount: kb.sources.filter(x => x.species === s.id).length,
          features: kb.features.filter(f => f.species.includes(s.id)).map(({ id, group, label }) => ({ id, group, label })),
        })),
        contexts: kb.contexts.map(({ id, label, icon }) => ({ id, label, icon })),
        featureLabels: Object.fromEntries(kb.features.map(f => [f.id, f.label])),
        params: PARAMS,
        verification: verification && { checkedAt: verification.checkedAt, total: verification.total, ok: verification.ok, failed: verification.failed },
        summary: store.summary(),
      };
    },

    parse(body) {
      const req = normalizeRequest(body);
      const kb = store.kb();
      return parseDescription(req.text, kb.speciesById[req.species], kb.vocab);
    },

    interpret(body) {
      const req = normalizeRequest(body);
      const result = run(req);
      store.recordQuery(req, result);
      return {
        ...result,
        top: withRule(result.top),
        alternatives: result.alternatives.map(withRule),
        weak: result.weak.map(withRule),
        request: req,
      };
    },

    feedback(body = {}) {
      const req = normalizeRequest(body);
      const kb = store.kb();
      const rule = kb.ruleById[body.ruleId];
      if (!rule) throw new ApiError(404, 'Правило не найдено');
      if (rule.species !== req.species) throw new ApiError(400, 'Правило относится к другому виду');
      if (!['fit', 'misfit'].includes(body.verdict)) throw new ApiError(400, 'verdict должен быть fit или misfit');
      // Ситуация, в которой оставлен отзыв, восстанавливается так же, как при трактовке.
      const result = run(req);
      const inputIds = result.signal.features.map(f => f.id);
      const contexts = result.context.items.map(c => c.id);
      const input = expandFeatures(inputIds, kb.featureById);
      const score = () => scoreRule(rule, input, contexts, store.adaptation());
      const beforeScore = score();
      if (!beforeScore) throw new ApiError(400, 'Это правило не связано с описанным сигналом — отзыв не учтён');
      const { changes, confidenceAfter } = store.applyFeedback({
        ruleId: rule.id, verdict: body.verdict, species: req.species, features: inputIds, contexts, text: req.text,
        confidenceBefore: beforeScore.confidence, confidenceAfterFn: () => score().confidence,
      });
      return {
        ruleId: rule.id, verdict: body.verdict, changes,
        confidence: { before: beforeScore.confidence, after: confidenceAfter, cap: PARAMS.evidence[rule.evidence].cap },
        note: 'Отзыв меняет только вес правила в пределах 0.8–1.2 и поправку контекста ±0.1. Уровень доказательности и его потолок уверенности не меняются.',
      };
    },

    async addSource(body = {}) {
      const kb = store.kb();
      const rule = kb.ruleById[body.ruleId];
      if (!rule) throw new ApiError(404, 'Выберите правило, которое подкрепляет источник');
      const doi = normalizeDoi(body.doi);
      if (!doi) throw new ApiError(400, 'Укажите корректный DOI, например 10.1038/s41598-020-73426-0');
      const claim = String(body.claim || '').trim();
      if (claim.length < 10) throw new ApiError(400, 'Опишите своими словами, какое утверждение правила подтверждает источник (не короче 10 символов)');
      const existing = store.findSourceByDoi(doi);
      if (existing && store.linkExists(rule.id, existing.id)) throw new ApiError(409, 'Этот источник уже привязан к правилу');

      let work;
      if (existing) {
        work = { doi: existing.doi, title: existing.title, authors: existing.authors, year: existing.year, journal: existing.journal, abstract: '', subjects: [] };
      } else {
        const r = await fetchCrossref(doi, { fetchImpl, retries: 1 });
        if (!r.ok) throw new ApiError(r.status === 404 ? 422 : 502, r.status === 404 ? `DOI ${doi} не найден в Crossref — источник не добавлен` : r.error);
        work = r.work;
        if (!work.title) throw new ApiError(422, 'У записи Crossref нет названия — источник не добавлен');
      }
      const matched = existing && existing.species === rule.species ? [rule.species] : mentionsSpecies(work, rule.species);
      const relevance = { matched, checked: ['название', 'аннотация', 'журнал', 'ключевые слова'] };
      const beforeBonus = store.adaptation().bonus[rule.id] || 0;
      // Вклад источника хранится полностью (step), а сумма по правилу обрезается лимитом при чтении:
      // если один источник отвязать, остальные снова «доберут» лимит.
      const contribution = matched.length ? PARAMS.adaptation.sourceBonusStep : 0;
      const sourceId = store.addUserSource({ ruleId: rule.id, claim, work, existing, relevance, bonus: contribution, beforeBonus });
      const afterBonus = store.adaptation().bonus[rule.id] || 0;
      const bonus = Math.round((afterBonus - beforeBonus) * 1000) / 1000;
      return {
        ok: true, sourceId, ruleId: rule.id, bonus,
        sourceBonus: { before: beforeBonus, after: afterBonus, max: PARAMS.adaptation.sourceBonusMax },
        crossref: { title: work.title, authors: work.authors, year: work.year, journal: work.journal, doi },
        relevance,
        message: bonus > 0
          ? `Источник проверен в Crossref и привязан к правилу; поддержка правила усилена на ${Math.round(bonus * 100)}%.`
          : matched.length
            ? 'Источник привязан, но лимит усиления правила за счёт пользовательских источников уже исчерпан.'
            : 'Источник найден в Crossref и сохранён, но в его метаданных нет упоминания этого вида — поддержка правила не усилена.',
      };
    },

    removeSource(ruleId, sourceId) {
      if (!store.removeUserSource(ruleId, sourceId)) throw new ApiError(404, 'Пользовательский источник для этого правила не найден (сидовые источники удалить нельзя)');
      return { ok: true };
    },

    knowledge(speciesId) {
      const sp = speciesOr404(speciesId);
      const kb = store.kb();
      const adaptation = store.adaptation();
      return {
        species: sp,
        rules: kb.rules.filter(r => r.species === sp.id).map(r => ({
          ...ruleView(r.id),
          adaptation: { weight: adaptation.weights[r.id] ?? 1, ctx: adaptation.ctx[r.id] || {}, sourceBonus: adaptation.bonus[r.id] || 0 },
        })),
        features: kb.features.filter(f => f.species.includes(sp.id)).map(({ id, group, label }) => ({ id, group, label, usedBy: kb.rules.filter(r => r.species === sp.id && (r.key.includes(id) || r.supporting.includes(id))).map(r => r.id) })),
        contexts: sp.contexts.map(c => kb.contextById[c]),
      };
    },

    sources(speciesId) {
      const kb = store.kb();
      return kb.sources.filter(s => !speciesId || s.species === speciesId).map(s => ({
        ...s, rules: kb.rules.filter(r => r.sources.some(l => l.id === s.id)).map(r => ({ id: r.id, title: r.title, claim: r.sources.find(l => l.id === s.id).claim })),
      }));
    },

    adaptationState() {
      const kb = store.kb();
      const a = store.adaptation();
      const fb = store.feedbackByRule();
      const rules = kb.rules.map(r => {
        const weight = a.weights[r.id] ?? 1;
        const ctx = a.ctx[r.id] || {};
        const bonus = a.bonus[r.id] || 0;
        const changed = weight !== 1 || Object.values(ctx).some(v => v !== 0) || bonus !== 0;
        return {
          id: r.id, species: r.species, title: r.title, evidence: r.evidence, cap: PARAMS.evidence[r.evidence].cap,
          weight, weightDefault: 1, ctx: Object.entries(ctx).filter(([, v]) => v !== 0).map(([id, adj]) => ({ id, label: kb.contextById[id]?.label || id, adj })),
          sourceBonus: bonus, userSources: r.sources.filter(s => s.origin === 'user').map(s => ({ ...sourceView(s) })),
          feedback: fb[r.id] || { fit: 0, misfit: 0 }, changed,
        };
      });
      return {
        params: PARAMS.adaptation,
        summary: store.summary(),
        rules,
        log: store.recentLog(150),
        feedback: store.recentFeedback(40),
        storage: { file: path.relative(process.cwd(), store.file) || store.file },
      };
    },

    reset(body = {}) {
      const mode = body.mode === 'all' ? 'all' : 'weights';
      const counts = store.reset(mode);
      return { ok: true, mode, counts };
    },
  };
}
