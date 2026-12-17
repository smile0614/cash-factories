// Хранилище: SQLite (встроенный node:sqlite) в data/04-animal-translator/translator.sqlite.
//
// Таблицы знаний (species, contexts, features, sources, rules, rule_sources) заполняются из JSON
// в apps/04-animal-translator/data/ — исходники читаемы и видны в истории git. Если JSON изменился
// (сравнивается SHA-256), «сидовые» строки пересоздаются, а пользовательские источники и адаптация сохраняются.
//
// Таблицы адаптации (rule_adaptation, rule_context_adj, пользовательские строки sources/rule_sources),
// а также feedback, adaptation_log и queries — это состояние, которое меняется от действий пользователя.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { compileVocabulary } from './parser.js';
import { PARAMS, feedbackChanges } from './engine.js';

const SEED_FILES = ['species.json', 'contexts.json', 'vocabulary.json', 'sources.json', 'rules.json'];
const now = () => new Date().toISOString();
const J = v => JSON.stringify(v ?? null);
const P = s => (s == null ? null : JSON.parse(s));

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS species(id TEXT PRIMARY KEY, name TEXT NOT NULL, latin TEXT, emoji TEXT, ord INTEGER, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS contexts(id TEXT PRIMARY KEY, label TEXT NOT NULL, icon TEXT, keywords TEXT NOT NULL, ord INTEGER);
CREATE TABLE IF NOT EXISTS features(id TEXT PRIMARY KEY, grp TEXT NOT NULL, label TEXT NOT NULL, species TEXT NOT NULL, keywords TEXT NOT NULL, implies TEXT, ord INTEGER);
CREATE TABLE IF NOT EXISTS sources(
  id TEXT PRIMARY KEY, doi TEXT NOT NULL UNIQUE, species_id TEXT, title TEXT NOT NULL, authors TEXT NOT NULL, year INTEGER,
  journal TEXT, volume TEXT, issue TEXT, pages TEXT, url TEXT, type TEXT, summary TEXT, limitations TEXT,
  origin TEXT NOT NULL DEFAULT 'seed', verified_by TEXT, verified_at TEXT, added_at TEXT, relevance TEXT);
CREATE TABLE IF NOT EXISTS rules(
  id TEXT PRIMARY KEY, species_id TEXT NOT NULL, title TEXT NOT NULL, phrase TEXT, meaning TEXT NOT NULL,
  key_features TEXT NOT NULL, min_keys INTEGER NOT NULL DEFAULT 1, supporting TEXT NOT NULL, contra TEXT NOT NULL,
  contexts TEXT NOT NULL, evidence TEXT NOT NULL CHECK(evidence IN ('strong','moderate','weak')), caveat TEXT, ord INTEGER);
CREATE TABLE IF NOT EXISTS rule_sources(
  rule_id TEXT NOT NULL, source_id TEXT NOT NULL, claim TEXT NOT NULL, origin TEXT NOT NULL DEFAULT 'seed',
  bonus REAL NOT NULL DEFAULT 0, note TEXT, added_at TEXT, PRIMARY KEY(rule_id, source_id));
CREATE TABLE IF NOT EXISTS rule_adaptation(rule_id TEXT PRIMARY KEY, weight REAL NOT NULL, updated_at TEXT);
CREATE TABLE IF NOT EXISTS rule_context_adj(rule_id TEXT NOT NULL, context_id TEXT NOT NULL, adj REAL NOT NULL, updated_at TEXT, PRIMARY KEY(rule_id, context_id));
CREATE TABLE IF NOT EXISTS feedback(
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, rule_id TEXT NOT NULL, species_id TEXT, verdict TEXT NOT NULL,
  features TEXT, contexts TEXT, text TEXT, confidence_before REAL, confidence_after REAL, archived INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS adaptation_log(
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, kind TEXT NOT NULL, rule_id TEXT, context_id TEXT,
  param TEXT, before REAL, after REAL, reason TEXT NOT NULL, meta TEXT);
CREATE TABLE IF NOT EXISTS queries(
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, species_id TEXT, features TEXT, contexts TEXT, text TEXT,
  status TEXT, reason TEXT, top_rule_id TEXT, top_confidence REAL);
`;

export function seedHash(seedDir) {
  const h = crypto.createHash('sha256');
  for (const f of SEED_FILES) h.update(fs.readFileSync(path.join(seedDir, f)));
  return h.digest('hex');
}

export function readSeed(seedDir) {
  const read = f => JSON.parse(fs.readFileSync(path.join(seedDir, f), 'utf8'));
  return { species: read('species.json'), contexts: read('contexts.json'), vocabulary: read('vocabulary.json'), sources: read('sources.json'), rules: read('rules.json') };
}

export class Store {
  /** @param {{dataDir:string, seedDir:string}} opts */
  constructor({ dataDir, seedDir }) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.seedDir = seedDir;
    this.file = path.join(dataDir, 'translator.sqlite');
    this.db = new DatabaseSync(this.file);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = OFF;');
    this.db.exec(SCHEMA);
    this.syncSeed();
    this._kb = null;
  }

  close() { this.db.close(); }

  tx(fn) {
    this.db.exec('BEGIN');
    try { const r = fn(); this.db.exec('COMMIT'); return r; } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }

  meta(key, value) {
    if (value === undefined) return this.db.prepare('SELECT value FROM meta WHERE key=?').get(key)?.value ?? null;
    this.db.prepare('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, String(value));
  }

  /** Импорт базы знаний из JSON, если он изменился с прошлого запуска. Возвращает true, если импорт был. */
  syncSeed(force = false) {
    const hash = seedHash(this.seedDir);
    if (!force && this.meta('seed_hash') === hash) return false;
    const seed = readSeed(this.seedDir);
    this.tx(() => {
      for (const t of ['species', 'contexts', 'features', 'rules']) this.db.exec(`DELETE FROM ${t}`);
      this.db.exec("DELETE FROM rule_sources WHERE origin='seed'");
      this.db.exec("DELETE FROM sources WHERE origin='seed'");
      const insS = this.db.prepare('INSERT INTO species(id,name,latin,emoji,ord,data) VALUES(?,?,?,?,?,?)');
      seed.species.forEach((s, i) => insS.run(s.id, s.name, s.latin, s.emoji, i, J(s)));
      const insC = this.db.prepare('INSERT INTO contexts(id,label,icon,keywords,ord) VALUES(?,?,?,?,?)');
      seed.contexts.forEach((c, i) => insC.run(c.id, c.label, c.icon || '', J(c.keywords), i));
      const insF = this.db.prepare('INSERT INTO features(id,grp,label,species,keywords,implies,ord) VALUES(?,?,?,?,?,?,?)');
      seed.vocabulary.features.forEach((f, i) => insF.run(f.id, f.group, f.label, J(f.species), J(f.keywords), J(f.implies || []), i));
      this.meta('group_words', J(seed.vocabulary.groupWords || {}));
      // Пользовательский источник с тем же DOI, что появился в сиде, уступает место сидовому.
      const insSrc = this.db.prepare(`INSERT INTO sources(id,doi,species_id,title,authors,year,journal,volume,issue,pages,url,type,summary,limitations,origin,verified_by,verified_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,'seed',?,?)`);
      for (const s of seed.sources) {
        const dup = this.db.prepare("SELECT id FROM sources WHERE lower(doi)=lower(?) AND origin='user'").get(s.doi);
        if (dup) {
          this.db.prepare('UPDATE rule_sources SET source_id=? WHERE source_id=?').run(s.id, dup.id);
          this.db.prepare('DELETE FROM sources WHERE id=?').run(dup.id);
        }
        insSrc.run(s.id, s.doi.toLowerCase(), s.species, s.title, J(s.authors), s.year, s.journal, s.volume || '', s.issue || '', s.pages || '', s.url || `https://doi.org/${s.doi}`,
          s.type || '', s.summary, s.limitations, s.verified?.by || null, s.verified?.at || null);
      }
      const insR = this.db.prepare(`INSERT INTO rules(id,species_id,title,phrase,meaning,key_features,min_keys,supporting,contra,contexts,evidence,caveat,ord)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`);
      const insRS = this.db.prepare("INSERT OR REPLACE INTO rule_sources(rule_id,source_id,claim,origin,bonus) VALUES(?,?,?,'seed',0)");
      seed.rules.forEach((r, i) => {
        insR.run(r.id, r.species, r.title, r.phrase || '', r.meaning, J(r.key), r.minKeys || 1, J(r.supporting || []), J(r.contra || []), J(r.contexts || {}), r.evidence, r.caveat || '', i);
        for (const s of r.sources) insRS.run(r.id, s.id, s.claim);
      });
      // Адаптация для исчезнувших правил больше не нужна.
      this.db.exec('DELETE FROM rule_adaptation WHERE rule_id NOT IN (SELECT id FROM rules)');
      this.db.exec('DELETE FROM rule_context_adj WHERE rule_id NOT IN (SELECT id FROM rules)');
      this.db.exec('DELETE FROM rule_sources WHERE rule_id NOT IN (SELECT id FROM rules)');
      this.meta('seed_hash', hash);
      this.meta('seeded_at', now());
    });
    this._kb = null;
    return true;
  }

  /** База знаний в памяти (кэшируется до изменения источников). */
  kb() {
    if (this._kb) return this._kb;
    const species = this.db.prepare('SELECT data FROM species ORDER BY ord').all().map(r => P(r.data));
    const contexts = this.db.prepare('SELECT * FROM contexts ORDER BY ord').all().map(c => ({ id: c.id, label: c.label, icon: c.icon, keywords: P(c.keywords) }));
    const features = this.db.prepare('SELECT * FROM features ORDER BY ord').all().map(f => ({ id: f.id, group: f.grp, label: f.label, species: P(f.species), keywords: P(f.keywords), implies: P(f.implies) || [] }));
    const sources = this.db.prepare('SELECT * FROM sources ORDER BY origin DESC, species_id, year').all().map(s => this.#sourceRow(s));
    const links = this.db.prepare('SELECT * FROM rule_sources ORDER BY origin DESC, added_at').all();
    const rules = this.db.prepare('SELECT * FROM rules ORDER BY ord').all().map(r => ({
      id: r.id, species: r.species_id, title: r.title, phrase: r.phrase, meaning: r.meaning,
      key: P(r.key_features), minKeys: r.min_keys, supporting: P(r.supporting), contra: P(r.contra), contexts: P(r.contexts),
      evidence: r.evidence, caveat: r.caveat,
      sources: links.filter(l => l.rule_id === r.id).map(l => ({ id: l.source_id, claim: l.claim, origin: l.origin, bonus: l.bonus, note: l.note, addedAt: l.added_at })),
    }));
    const vocab = compileVocabulary({ features, contexts, groupWords: P(this.meta('group_words')) || {} });
    this._kb = {
      species, contexts, features, sources, rules, vocab,
      speciesById: Object.fromEntries(species.map(s => [s.id, s])),
      contextById: Object.fromEntries(contexts.map(c => [c.id, c])),
      featureById: Object.fromEntries(features.map(f => [f.id, f])),
      sourceById: Object.fromEntries(sources.map(s => [s.id, s])),
      ruleById: Object.fromEntries(rules.map(r => [r.id, r])),
    };
    return this._kb;
  }

  #sourceRow(s) {
    return {
      id: s.id, doi: s.doi, species: s.species_id, title: s.title, authors: P(s.authors), year: s.year, journal: s.journal,
      volume: s.volume, issue: s.issue, pages: s.pages, url: s.url, type: s.type, summary: s.summary, limitations: s.limitations,
      origin: s.origin, verifiedBy: s.verified_by, verifiedAt: s.verified_at, addedAt: s.added_at, relevance: P(s.relevance),
    };
  }

  /** Текущие параметры адаптации в виде, удобном движку. */
  adaptation() {
    const weights = Object.fromEntries(this.db.prepare('SELECT rule_id, weight FROM rule_adaptation').all().map(r => [r.rule_id, r.weight]));
    const ctx = {};
    for (const r of this.db.prepare('SELECT rule_id, context_id, adj FROM rule_context_adj').all()) (ctx[r.rule_id] ||= {})[r.context_id] = r.adj;
    const bonus = {};
    for (const r of this.db.prepare("SELECT rule_id, SUM(bonus) AS b FROM rule_sources WHERE origin='user' GROUP BY rule_id").all()) bonus[r.rule_id] = Math.min(PARAMS.adaptation.sourceBonusMax, r.b || 0);
    return { weights, ctx, bonus };
  }

  log(kind, { ruleId = null, contextId = null, param = null, before = null, after = null, reason, meta = null }) {
    this.db.prepare('INSERT INTO adaptation_log(at,kind,rule_id,context_id,param,before,after,reason,meta) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(now(), kind, ruleId, contextId, param, before, after, reason, meta ? J(meta) : null);
  }

  /** Применить отзыв «подходит / не подходит». */
  applyFeedback({ ruleId, verdict, species, features, contexts, text, confidenceBefore, confidenceAfterFn }) {
    const changes = feedbackChanges({ ruleId, verdict, contexts }, this.adaptation());
    const verdictRu = verdict === 'fit' ? '«подходит»' : '«не подходит»';
    const kb = this.kb();
    const situation = [
      features?.length ? 'признаки: ' + features.map(f => kb.featureById[f]?.label || f).join(', ') : '',
      contexts?.length ? 'контекст: ' + contexts.map(c => kb.contextById[c]?.label || c).join(', ') : 'контекст не указан',
    ].filter(Boolean).join('; ');
    return this.tx(() => {
      const t = now();
      for (const ch of changes) {
        if (ch.param === 'weight') {
          this.db.prepare('INSERT INTO rule_adaptation(rule_id,weight,updated_at) VALUES(?,?,?) ON CONFLICT(rule_id) DO UPDATE SET weight=excluded.weight, updated_at=excluded.updated_at').run(ruleId, ch.after, t);
        } else {
          this.db.prepare('INSERT INTO rule_context_adj(rule_id,context_id,adj,updated_at) VALUES(?,?,?,?) ON CONFLICT(rule_id,context_id) DO UPDATE SET adj=excluded.adj, updated_at=excluded.updated_at').run(ruleId, ch.context, ch.after, t);
        }
        this.log('feedback', {
          ruleId, contextId: ch.context, param: ch.param === 'weight' ? 'weight' : 'context_adj', before: ch.before, after: ch.after,
          reason: `Отзыв ${verdictRu} (${situation})${ch.bounded ? ' — значение уже на границе, не изменилось' : ''}`,
          meta: { verdict, features, contexts },
        });
      }
      const confidenceAfter = confidenceAfterFn ? confidenceAfterFn() : null;
      this.db.prepare('INSERT INTO feedback(at,rule_id,species_id,verdict,features,contexts,text,confidence_before,confidence_after) VALUES(?,?,?,?,?,?,?,?,?)')
        .run(t, ruleId, species, verdict, J(features), J(contexts), text || '', confidenceBefore ?? null, confidenceAfter);
      return { changes, confidenceAfter };
    });
  }

  findSourceByDoi(doi) {
    const r = this.db.prepare('SELECT * FROM sources WHERE lower(doi)=lower(?)').get(doi);
    return r ? this.#sourceRow(r) : null;
  }

  linkExists(ruleId, sourceId) {
    return Boolean(this.db.prepare('SELECT 1 FROM rule_sources WHERE rule_id=? AND source_id=?').get(ruleId, sourceId));
  }

  /** Сохранить пользовательский источник (уже проверенный в Crossref) и привязать к правилу. */
  addUserSource({ ruleId, claim, work, existing, relevance, bonus, beforeBonus }) {
    return this.tx(() => {
      const t = now();
      let sourceId = existing?.id;
      if (!existing) {
        sourceId = 'user_' + crypto.createHash('sha1').update(work.doi).digest('hex').slice(0, 10);
        this.db.prepare(`INSERT INTO sources(id,doi,species_id,title,authors,year,journal,volume,issue,pages,url,type,summary,limitations,origin,verified_by,verified_at,added_at,relevance)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,'user','Crossref',?,?,?)`).run(
          sourceId, work.doi, this.kb().ruleById[ruleId].species, work.title, J(work.authors), work.year, work.journal, work.volume, work.issue, work.pages, work.url,
          'добавлено пользователем', '', 'Добавлено пользователем: метаданные подтверждены Crossref, но соответствие утверждению вручную не проверялось.',
          t.slice(0, 10), t, J(relevance));
      }
      const note = relevance.matched.length
        ? `в метаданных упомянут вид (${relevance.matched.join(', ')})`
        : 'в названии/аннотации не найдено упоминания вида — источник сохранён без усиления';
      this.db.prepare("INSERT INTO rule_sources(rule_id,source_id,claim,origin,bonus,note,added_at) VALUES(?,?,?,'user',?,?,?)").run(ruleId, sourceId, claim, bonus, note, t);
      this.log('source', {
        ruleId, param: 'source_bonus', before: beforeBonus, after: Math.min(PARAMS.adaptation.sourceBonusMax, beforeBonus + bonus),
        reason: `Добавлен источник DOI ${work.doi} («${work.title.slice(0, 90)}») — ${note}${relevance.matched.length && beforeBonus >= PARAMS.adaptation.sourceBonusMax ? '; лимит усиления уже достигнут, вклад учтётся, если другой источник отвяжут' : ''}`,
        meta: { doi: work.doi, sourceId, claim },
      });
      this._kb = null;
      return sourceId;
    });
  }

  removeUserSource(ruleId, sourceId) {
    const link = this.db.prepare("SELECT * FROM rule_sources WHERE rule_id=? AND source_id=? AND origin='user'").get(ruleId, sourceId);
    if (!link) return false;
    const before = this.adaptation().bonus[ruleId] || 0;
    this.tx(() => {
      this.db.prepare('DELETE FROM rule_sources WHERE rule_id=? AND source_id=?').run(ruleId, sourceId);
      const left = this.db.prepare('SELECT COUNT(*) AS n FROM rule_sources WHERE source_id=?').get(sourceId).n;
      if (!left) this.db.prepare("DELETE FROM sources WHERE id=? AND origin='user'").run(sourceId);
      this._kb = null;
      const after = this.adaptation().bonus[ruleId] || 0;
      this.log('source', { ruleId, param: 'source_bonus', before, after, reason: `Пользовательский источник ${sourceId} отвязан от правила` });
    });
    return true;
  }

  recordQuery(req, result) {
    this.db.prepare('INSERT INTO queries(at,species_id,features,contexts,text,status,reason,top_rule_id,top_confidence) VALUES(?,?,?,?,?,?,?,?,?)').run(
      now(), req.species, J(result.signal.features.map(f => f.id)), J(result.context.items.map(c => c.id)), (req.text || '').slice(0, 500),
      result.status, result.reason || null, result.top?.ruleId || null, result.top?.confidence ?? null);
  }

  /**
   * Сброс адаптации.
   * mode 'weights' — веса, поправки контекста и пользовательские источники возвращаются к исходным;
   *                  история отзывов архивируется, журнал адаптации сохраняется (чтобы было видно, что было до сброса).
   * mode 'all'     — дополнительно удаляются отзывы, журнал и история запросов (чистый лист).
   */
  reset(mode = 'weights') {
    const counts = {
      weights: this.db.prepare('SELECT COUNT(*) n FROM rule_adaptation').get().n,
      contextAdj: this.db.prepare('SELECT COUNT(*) n FROM rule_context_adj').get().n,
      userSources: this.db.prepare("SELECT COUNT(*) n FROM rule_sources WHERE origin='user'").get().n,
      feedback: this.db.prepare('SELECT COUNT(*) n FROM feedback WHERE archived=0').get().n,
    };
    this.tx(() => {
      this.db.exec('DELETE FROM rule_adaptation; DELETE FROM rule_context_adj;');
      this.db.exec("DELETE FROM rule_sources WHERE origin='user'; DELETE FROM sources WHERE origin='user';");
      if (mode === 'all') {
        this.db.exec('DELETE FROM feedback; DELETE FROM adaptation_log; DELETE FROM queries;');
      } else {
        this.db.exec('UPDATE feedback SET archived=1');
      }
      this.log('reset', {
        reason: mode === 'all'
          ? 'Полный сброс: адаптация, отзывы, журнал и история запросов удалены'
          : `Сброс адаптации: ${counts.weights} весов, ${counts.contextAdj} поправок контекста и ${counts.userSources} пользовательских источников возвращены к исходному состоянию; ${counts.feedback} отзывов перенесены в архив`,
        meta: { mode, counts },
      });
    });
    this._kb = null;
    return counts;
  }

  summary() {
    const one = (sql, ...a) => this.db.prepare(sql).get(...a);
    return {
      feedback: {
        total: one('SELECT COUNT(*) n FROM feedback WHERE archived=0').n,
        fit: one("SELECT COUNT(*) n FROM feedback WHERE archived=0 AND verdict='fit'").n,
        misfit: one("SELECT COUNT(*) n FROM feedback WHERE archived=0 AND verdict='misfit'").n,
        archived: one('SELECT COUNT(*) n FROM feedback WHERE archived=1').n,
      },
      userSources: one("SELECT COUNT(*) n FROM rule_sources WHERE origin='user'").n,
      queries: {
        total: one('SELECT COUNT(*) n FROM queries').n,
        insufficient: one("SELECT COUNT(*) n FROM queries WHERE status='insufficient'").n,
      },
      lastChange: one('SELECT at FROM adaptation_log ORDER BY id DESC LIMIT 1')?.at || null,
    };
  }

  feedbackByRule() {
    const out = {};
    for (const r of this.db.prepare('SELECT rule_id, verdict, COUNT(*) n FROM feedback WHERE archived=0 GROUP BY rule_id, verdict').all()) {
      (out[r.rule_id] ||= { fit: 0, misfit: 0 })[r.verdict] = r.n;
    }
    return out;
  }

  recentLog(limit = 100) {
    return this.db.prepare('SELECT * FROM adaptation_log ORDER BY id DESC LIMIT ?').all(limit).map(r => ({
      id: r.id, at: r.at, kind: r.kind, ruleId: r.rule_id, contextId: r.context_id, param: r.param, before: r.before, after: r.after, reason: r.reason, meta: P(r.meta),
    }));
  }

  recentFeedback(limit = 50) {
    return this.db.prepare('SELECT * FROM feedback ORDER BY id DESC LIMIT ?').all(limit).map(r => ({
      id: r.id, at: r.at, ruleId: r.rule_id, species: r.species_id, verdict: r.verdict, features: P(r.features), contexts: P(r.contexts),
      text: r.text, confidenceBefore: r.confidence_before, confidenceAfter: r.confidence_after, archived: Boolean(r.archived),
    }));
  }
}
