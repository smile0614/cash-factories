// Сопоставление сигнала с правилами и расчёт уверенности. Чистые функции без ввода-вывода.
//
// Уверенность правила:
//   совпадение    base       = 0.65 · K + 0.35 · S
//                 K = min(1, найдено_ключевых / minKeys)        (0 → правило не рассматривается)
//                 S = найдено_подкрепляющих / min(число_подкрепляющих, 2)   (нет подкрепляющих → 0.5)
//   связность     coherence  = 0.7 + 0.3 · (объяснённые_признаки / все_введённые_признаки)
//   противоречия  contra     = 0.6 ^ число_противоречащих_признаков
//   контекст      ctx        = среднее множителей правила для указанных контекстов (не указан → 0.9)
//   доказательность evidence = 1.0 / 0.85 / 0.7 (сильные / умеренные / слабые данные)
//   адаптация     adapt      = вес_правила · (1 + поправка_контекста) · (1 + бонус_источников)
//   итог          confidence = min(потолок_уровня, base · coherence · contra · ctx · evidence · adapt)
//   потолки уровней: сильные 0.85, умеренные 0.70, слабые 0.50 — адаптация не может их превысить.

export const PARAMS = Object.freeze({
  keyWeight: 0.65,
  supportWeight: 0.35,
  supportSaturation: 2,
  emptySupportNeutral: 0.5,
  coherenceBase: 0.7,
  contraFactor: 0.6,
  noContextFactor: 0.9,
  mainThreshold: 0.30,
  altThreshold: 0.18,
  maxAlternatives: 4,
  ambiguityGap: 0.05,
  evidence: {
    strong: { weight: 1.0, cap: 0.85, label: 'сильные данные', hint: 'несколько согласующихся исследований или валидированная шкала' },
    moderate: { weight: 0.85, cap: 0.70, label: 'умеренные данные', hint: 'хотя бы одно контролируемое исследование или согласующиеся наблюдения' },
    weak: { weight: 0.7, cap: 0.50, label: 'слабые данные', hint: 'одно небольшое исследование, обзор или противоречивые результаты' },
  },
  adaptation: {
    weightDefault: 1.0, weightMin: 0.8, weightMax: 1.2, fitStep: 0.04, misfitStep: 0.06,
    ctxDefault: 0, ctxMin: -0.1, ctxMax: 0.1, ctxFitStep: 0.03, ctxMisfitStep: 0.05,
    sourceBonusStep: 0.05, sourceBonusMax: 0.1,
  },
});

const round = (x, d = 3) => Math.round(x * 10 ** d) / 10 ** d;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function confidenceLabel(c) {
  if (c >= 0.65) return 'высокая (в пределах имеющихся данных)';
  if (c >= 0.45) return 'умеренная';
  if (c >= PARAMS.mainThreshold) return 'низкая';
  return 'недостаточная';
}

/** Добавить признаки, которые следуют из введённых (например, «виляет вправо» ⇒ «виляет»). */
export function expandFeatures(ids, featureById) {
  const out = new Set(ids);
  for (const id of ids) for (const imp of featureById[id]?.implies || []) out.add(imp);
  return out;
}

/** Адаптационные множители правила. adaptation = { weights:{ruleId:number}, ctx:{ruleId:{ctxId:number}}, bonus:{ruleId:number} } */
export function adaptationFor(rule, contexts, adaptation = {}) {
  const weight = adaptation.weights?.[rule.id] ?? PARAMS.adaptation.weightDefault;
  const adjs = contexts.map(c => adaptation.ctx?.[rule.id]?.[c] ?? 0);
  const ctxAdj = adjs.length ? adjs.reduce((a, b) => a + b, 0) / adjs.length : 0;
  const sourceBonus = Math.min(PARAMS.adaptation.sourceBonusMax, adaptation.bonus?.[rule.id] ?? 0);
  return { weight, ctxAdj, sourceBonus, factor: weight * (1 + ctxAdj) * (1 + sourceBonus) };
}

/**
 * Оценить одно правило.
 * @param {object} rule
 * @param {Set<string>} input — признаки (уже с импликациями)
 * @param {string[]} contexts
 */
export function scoreRule(rule, input, contexts, adaptation) {
  const keyMatched = rule.key.filter(f => input.has(f));
  const minKeys = rule.minKeys || 1;
  const K = Math.min(1, keyMatched.length / minKeys);
  if (keyMatched.length === 0) return null;
  const supMatched = rule.supporting.filter(f => input.has(f));
  const S = rule.supporting.length ? Math.min(1, supMatched.length / Math.min(rule.supporting.length, PARAMS.supportSaturation)) : PARAMS.emptySupportNeutral;
  const base = PARAMS.keyWeight * K + PARAMS.supportWeight * S;

  const explained = [...input].filter(f => rule.key.includes(f) || rule.supporting.includes(f));
  const coherence = PARAMS.coherenceBase + (1 - PARAMS.coherenceBase) * (explained.length / Math.max(1, input.size));

  const contraMatched = (rule.contra || []).filter(f => input.has(f));
  const contra = PARAMS.contraFactor ** contraMatched.length;

  const ctxItems = contexts.map(c => ({ id: c, factor: rule.contexts?.[c] ?? 1.0, known: c in (rule.contexts || {}) }));
  const ctx = ctxItems.length ? ctxItems.reduce((a, b) => a + b.factor, 0) / ctxItems.length : PARAMS.noContextFactor;

  const ev = PARAMS.evidence[rule.evidence];
  const adapt = adaptationFor(rule, contexts, adaptation);
  const raw = base * coherence * contra * ctx * ev.weight * adapt.factor;
  const confidence = Math.min(ev.cap, raw);

  return {
    ruleId: rule.id,
    confidence: round(confidence),
    raw: round(raw),
    capped: raw > ev.cap,
    label: confidenceLabel(confidence),
    breakdown: {
      key: { matched: keyMatched, all: rule.key, minKeys, score: round(K) },
      supporting: { matched: supMatched, missing: rule.supporting.filter(f => !input.has(f)), score: round(S) },
      base: round(base),
      coherence: { explained: explained.length, total: input.size, unexplained: [...input].filter(f => !explained.includes(f)), factor: round(coherence) },
      contra: { matched: contraMatched, factor: round(contra) },
      context: { items: ctxItems, factor: round(ctx), missing: contexts.length === 0 },
      evidence: { level: rule.evidence, weight: ev.weight, cap: ev.cap, label: ev.label },
      adaptation: { weight: round(adapt.weight), ctxAdj: round(adapt.ctxAdj), sourceBonus: round(adapt.sourceBonus), factor: round(adapt.factor) },
    },
  };
}

/**
 * Полная трактовка.
 * kb: { species:{id:...}, rules:[], featureById:{}, contextById:{}, vocab (compiled) }
 * request: { species, features:[], contexts:[], text, parsed } — parsed — результат parseDescription
 */
export function interpret(kb, request, adaptation) {
  const sp = kb.speciesById[request.species];
  const parsed = request.parsed || { features: [], foreign: [], contexts: [], ignoredContexts: [], hints: [], spans: [] };

  // Признаки из селекторов: проверяем принадлежность виду (API может прислать что угодно).
  const selected = [...new Set(request.features || [])];
  const unknownIds = selected.filter(id => !kb.featureById[id]);
  const selectedForeign = selected.filter(id => kb.featureById[id] && !kb.featureById[id].species.includes(sp.id));
  const selectedValid = selected.filter(id => kb.featureById[id]?.species.includes(sp.id));

  const foreignIds = new Set([...selectedForeign, ...parsed.foreign.map(f => f.id)]);
  const foreign = [...foreignIds].map(id => {
    const f = kb.featureById[id];
    return {
      id, label: f.label,
      knownFor: f.species.map(s => kb.speciesById[s]?.name).filter(Boolean),
      fragments: parsed.foreign.find(x => x.id === id)?.fragments || [],
    };
  });

  const direct = new Set([...selectedValid, ...parsed.features.map(f => f.id)]);
  const input = expandFeatures([...direct], kb.featureById);
  const implied = [...input].filter(id => !direct.has(id));

  const ctxSelected = [...new Set(request.contexts || [])].filter(c => kb.contextById[c]);
  const ctxValid = [...new Set([...ctxSelected.filter(c => sp.contexts.includes(c)), ...parsed.contexts.map(c => c.id)])];
  const ctxIgnored = [...new Set([...ctxSelected.filter(c => !sp.contexts.includes(c)), ...parsed.ignoredContexts.map(c => c.id)])];

  const describeFeature = id => ({
    id, label: kb.featureById[id].label, group: kb.featureById[id].group,
    origin: selectedValid.includes(id) ? (parsed.features.some(f => f.id === id) ? 'оба' : 'выбор') : implied.includes(id) ? 'следует' : 'текст',
    fragments: parsed.features.find(f => f.id === id)?.fragments || [],
  });

  const signal = {
    features: [...input].map(describeFeature),
    foreign,
    unknownIds,
    hints: parsed.hints,
    spans: parsed.spans,
    text: request.text || '',
  };
  const context = {
    items: ctxValid.map(c => ({ id: c, label: kb.contextById[c].label, icon: kb.contextById[c].icon })),
    ignored: ctxIgnored.map(c => ({ id: c, label: kb.contextById[c].label })),
  };

  const rules = kb.rules.filter(r => r.species === sp.id);
  const known = rules.map(r => ({
    id: r.id, title: r.title, evidence: r.evidence,
    key: r.key.map(k => kb.featureById[k]?.label || k), minKeys: r.minKeys || 1,
  }));
  const base = { species: { id: sp.id, name: sp.name, genitive: sp.genitive }, signal, context, known };

  if (input.size === 0) {
    let reason, message;
    if (foreign.length) {
      reason = 'foreign_features';
      message = `Распознанные признаки описаны в базе только для других видов (${foreign.map(f => `«${f.label}» — ${f.knownFor.join(', ')}`).join('; ')}). Для вида «${sp.name}» таких данных нет, поэтому трактовка не строится.`;
    } else if (ctxValid.length) {
      reason = 'context_only';
      message = 'Указан только контекст, но не сам сигнал. По одной ситуации поведение не трактуется — опишите звук, позу, хвост, уши или морду.';
    } else {
      reason = 'no_signal';
      message = (request.text || '').trim()
        ? 'В описании не найдено признаков из словаря этого вида. Попробуйте выбрать признаки вручную или описать их другими словами.'
        : 'Сигнал не задан: выберите признаки или опишите поведение.';
    }
    return { status: 'insufficient', reason, message, ...base, top: null, alternatives: [], weak: [] };
  }

  const scored = rules.map(r => scoreRule(r, input, ctxValid, adaptation)).filter(Boolean).sort((a, b) => b.confidence - a.confidence || b.raw - a.raw);

  if (scored.length === 0) {
    const noRule = [...input].map(id => kb.featureById[id].label);
    return {
      status: 'insufficient', reason: 'no_matching_rules',
      message: `Признаки распознаны (${noRule.join(', ')}), но ни одно правило для вида «${sp.name}» не использует их как ключевые. Мы не знаем проверенных трактовок для такого сигнала.`,
      ...base, top: null, alternatives: [], weak: [],
    };
  }

  const [top, ...rest] = scored;
  if (top.confidence < PARAMS.mainThreshold) {
    return {
      status: 'insufficient', reason: 'low_confidence',
      message: `Совпадения есть, но слишком слабые: лучшая уверенность ${Math.round(top.confidence * 100)}% ниже порога ${Math.round(PARAMS.mainThreshold * 100)}%. Обычно это значит, что не хватает ключевых признаков, контекст нетипичен или признаки противоречат друг другу.`,
      ...base, top: null, alternatives: [], weak: scored.slice(0, 4),
    };
  }
  const alternatives = rest.filter(r => r.confidence >= PARAMS.altThreshold).slice(0, PARAMS.maxAlternatives);
  // Неоднозначность: уверенности почти равны и «сырые» оценки тоже близки (при упоре в потолок решает raw).
  const ambiguous = alternatives.length > 0 && top.confidence - alternatives[0].confidence < PARAMS.ambiguityGap && alternatives[0].raw / top.raw > 0.9;
  return { status: 'ok', ...base, top, alternatives, ambiguous, weak: [] };
}

/** Новые значения адаптации после отзыва. Чистая функция: возвращает список изменений. */
export function feedbackChanges({ ruleId, verdict, contexts = [] }, adaptation = {}) {
  const A = PARAMS.adaptation;
  const changes = [];
  const before = adaptation.weights?.[ruleId] ?? A.weightDefault;
  const after = round(clamp(before + (verdict === 'fit' ? A.fitStep : -A.misfitStep), A.weightMin, A.weightMax));
  changes.push({ param: 'weight', context: null, before: round(before), after, bounded: after === before });
  for (const c of contexts) {
    const b = adaptation.ctx?.[ruleId]?.[c] ?? A.ctxDefault;
    const a = round(clamp(b + (verdict === 'fit' ? A.ctxFitStep : -A.ctxMisfitStep), A.ctxMin, A.ctxMax));
    changes.push({ param: 'ctx', context: c, before: round(b), after: a, bounded: a === b });
  }
  return changes;
}
