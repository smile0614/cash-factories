// Разбор текста, сопоставление и расчёт уверенности.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSeed } from '../lib/db.js';
import { compileVocabulary, parseDescription } from '../lib/parser.js';
import { interpret, scoreRule, feedbackChanges, PARAMS } from '../lib/engine.js';

const seed = readSeed(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data'));
const vocab = compileVocabulary({ features: seed.vocabulary.features, contexts: seed.contexts, groupWords: seed.vocabulary.groupWords });
const kb = {
  rules: seed.rules,
  speciesById: Object.fromEntries(seed.species.map(s => [s.id, s])),
  featureById: Object.fromEntries(seed.vocabulary.features.map(f => [f.id, f])),
  contextById: Object.fromEntries(seed.contexts.map(c => [c.id, c])),
};
const parse = (species, text) => parseDescription(text, kb.speciesById[species], vocab);
const ask = (species, { text = '', features = [], contexts = [] } = {}, adaptation = {}) =>
  interpret(kb, { species, text, features, contexts, parsed: text ? parse(species, text) : null }, adaptation);

test('разбор: признаки, контекст и фрагменты текста', () => {
  const p = parse('cat', 'Когда я пришёл домой, кошка подбежала с хвостом трубой и трётся о ноги');
  const ids = p.features.map(f => f.id).sort();
  assert.deepEqual(ids, ['approach', 'rubbing', 'tail_up']);
  assert.deepEqual(p.contexts.map(c => c.id), ['owner_return']);
  assert.ok(p.spans.some(s => s.kind === 'feature'));
  assert.equal(p.features.find(f => f.id === 'rubbing').fragments[0], 'трётся');
});

test('разбор: отрицание отменяет признак', () => {
  assert.equal(parse('cat', 'кошка не мурлычет').features.length, 0);
  assert.equal(parse('cat', 'кошка мурлычет').features[0].id, 'purr');
});

test('разбор: признак другого вида помечается как чужой', () => {
  const p = parse('dog', 'Собака мурлычет');
  assert.equal(p.features.length, 0);
  assert.equal(p.foreign[0].id, 'purr');
});

test('разбор: одна фраза у двух видов не даёт ложного «чужого» признака', () => {
  // «замер» есть и у собаки (напряжённое тело), и у курицы (присела и замерла)
  const p = parse('dog', 'собака замерла');
  assert.deepEqual(p.features.map(f => f.id), ['body_stiff']);
  assert.equal(p.foreign.length, 0);
});

test('разбор: подсказка, если часть тела упомянута без признака', () => {
  const p = parse('cat', 'хвост как-то странно держит');
  assert.equal(p.features.length, 0);
  assert.equal(p.hints[0].group, 'tail');
});

test('хороший случай: медленное моргание у кошки', () => {
  const r = ask('cat', { text: 'Медленно моргает, когда я её глажу' });
  assert.equal(r.status, 'ok');
  assert.equal(r.top.ruleId, 'cat.slow_blink');
  assert.ok(r.top.confidence >= PARAMS.mainThreshold && r.top.confidence <= PARAMS.evidence.moderate.cap);
  assert.deepEqual(r.context.items.map(c => c.id), ['petting']);
});

test('недостаточно данных: «мурлыканье» у собаки, а не случайный ответ', () => {
  for (const req of [{ text: 'Собака мурлычет' }, { features: ['purr'] }]) {
    const r = ask('dog', req);
    assert.equal(r.status, 'insufficient');
    assert.equal(r.reason, 'foreign_features');
    assert.equal(r.top, null);
    assert.ok(r.known.length > 0, 'показываем, что известно о виде');
  }
});

test('недостаточно данных: только контекст, пустой ввод, неизвестные слова', () => {
  assert.equal(ask('cat', { contexts: ['vet'] }).reason, 'context_only');
  assert.equal(ask('cat').reason, 'no_signal');
  assert.equal(ask('horse', { text: 'лошадь какая-то странная сегодня' }).reason, 'no_signal');
});

test('недостаточно данных: низкая уверенность при нетипичном контексте и противоречиях', () => {
  const r = ask('cat', { features: ['trill', 'hiss', 'ears_back'], contexts: ['vet'] });
  // трель противоречит шипению и прижатым ушам — у правила trill уверенность падает
  const trill = scoreRule(seed.rules.find(x => x.id === 'cat.trill'), new Set(['trill', 'hiss', 'ears_back']), ['vet'], {});
  assert.ok(trill.confidence < PARAMS.mainThreshold);
  assert.equal(r.top.ruleId, 'cat.defensive');
});

test('один и тот же признак у разных видов ведёт к разным правилам', () => {
  const cat = ask('cat', { features: ['ears_back', 'tail_lash'], contexts: ['petting'] });
  const horse = ask('horse', { features: ['ears_back', 'tail_lash'], contexts: ['feeding'] });
  assert.ok(cat.top.ruleId.startsWith('cat.'));
  assert.ok(horse.top.ruleId.startsWith('horse.'));
  assert.equal(horse.top.ruleId, 'horse.threat');
  // правила другого вида никогда не попадают в ответ
  for (const x of [cat.top, ...cat.alternatives]) assert.ok(x.ruleId.startsWith('cat.'));
});

test('контекст меняет трактовку: мурлыканье у миски и у ветеринара', () => {
  assert.equal(ask('cat', { features: ['purr'], contexts: ['feeding'] }).top.ruleId, 'cat.solicit_purr');
  assert.equal(ask('cat', { features: ['purr', 'hunched'], contexts: ['vet'] }).top.ruleId, 'cat.purr_distress');
  const noCtx = ask('cat', { features: ['purr'] });
  assert.equal(noCtx.ambiguous, true, 'без контекста три трактовки мурлыканья равны — интерфейс предупреждает');
});

test('уверенность никогда не превышает потолок уровня доказательности, даже при максимальной адаптации', () => {
  const maxAdapt = { weights: {}, ctx: {}, bonus: {} };
  for (const r of seed.rules) {
    maxAdapt.weights[r.id] = PARAMS.adaptation.weightMax;
    maxAdapt.ctx[r.id] = Object.fromEntries(Object.keys(r.contexts).map(c => [c, PARAMS.adaptation.ctxMax]));
    maxAdapt.bonus[r.id] = 1; // больше лимита — должен обрезаться
  }
  for (const r of seed.rules) {
    const input = new Set([...r.key, ...r.supporting]);
    const best = Object.entries(r.contexts).sort((a, b) => b[1] - a[1])[0]?.[0];
    const s = scoreRule(r, input, best ? [best] : [], maxAdapt);
    assert.ok(s.confidence <= PARAMS.evidence[r.evidence].cap + 1e-9, `${r.id}: ${s.confidence}`);
    assert.ok(s.breakdown.adaptation.sourceBonus <= PARAMS.adaptation.sourceBonusMax);
  }
});

test('отзывы: шаги и границы', () => {
  let a = { weights: {}, ctx: {} };
  const apply = (verdict, contexts = ['play']) => {
    for (const ch of feedbackChanges({ ruleId: 'dog.play_bow', verdict, contexts }, a)) {
      if (ch.param === 'weight') a.weights['dog.play_bow'] = ch.after;
      else (a.ctx['dog.play_bow'] ||= {})[ch.context] = ch.after;
    }
  };
  apply('fit');
  assert.equal(a.weights['dog.play_bow'], 1.04);
  assert.equal(a.ctx['dog.play_bow'].play, 0.03);
  for (let i = 0; i < 20; i++) apply('fit');
  assert.equal(a.weights['dog.play_bow'], PARAMS.adaptation.weightMax);
  assert.equal(a.ctx['dog.play_bow'].play, PARAMS.adaptation.ctxMax);
  for (let i = 0; i < 20; i++) apply('misfit');
  assert.equal(a.weights['dog.play_bow'], PARAMS.adaptation.weightMin);
  assert.equal(a.ctx['dog.play_bow'].play, PARAMS.adaptation.ctxMin);
});

test('отзыв «не подходит» снижает уверенность, но не меняет уровень доказательности', () => {
  const rule = seed.rules.find(r => r.id === 'dog.play_bow');
  const input = new Set(['play_bow']);
  const before = scoreRule(rule, input, ['play'], {});
  const after = scoreRule(rule, input, ['play'], { weights: { 'dog.play_bow': 0.8 }, ctx: { 'dog.play_bow': { play: -0.1 } } });
  assert.ok(after.confidence < before.confidence);
  assert.equal(after.breakdown.evidence.level, 'strong');
  assert.equal(after.breakdown.evidence.cap, before.breakdown.evidence.cap);
});

test('импликации: «виляет вправо» включает «виляет»; потолок слабых данных удерживает частную трактовку', () => {
  const r = ask('dog', { features: ['wag_right'], contexts: ['owner_return'] });
  assert.ok(r.signal.features.some(f => f.id === 'wag' && f.origin === 'следует'));
  // Асимметрия виляния — «слабые данные» (потолок 50%), общее «возбуждение» — «умеренные»,
  // поэтому более общая, но лучше обоснованная трактовка оказывается первой.
  assert.equal(r.top.ruleId, 'dog.wag_arousal');
  const right = r.alternatives.find(x => x.ruleId === 'dog.wag_right');
  assert.ok(right && right.capped && right.confidence === PARAMS.evidence.weak.cap);
});

test('примеры для каждого вида дают ответ', () => {
  const cases = [
    ['dog', 'Во время игры делает поклон, рычит и виляет хвостом', 'dog.play_bow'],
    ['dog', 'Пришёл домой, отругал — у неё виноватый вид, хвост поджат, отводит взгляд', 'dog.guilty_look'],
    ['horse', 'Уши прижаты назад, пытается укусить другую лошадь у кормушки', 'horse.threat'],
    ['horse', 'Фыркает на пастбище, голова опущена', 'horse.snort_positive'],
    ['chicken', 'Петух протяжно закричал, когда пролетел ястреб; куры присели и смотрят вверх', 'chicken.aerial_alarm'],
    ['chicken', 'Петух зовёт кур к корму: ток-ток-ток, поднимает и роняет зерно', 'chicken.food_call'],
  ];
  for (const [sp, text, expected] of cases) {
    const r = ask(sp, { text });
    assert.equal(r.status, 'ok', text);
    assert.equal(r.top.ruleId, expected, text);
  }
});
