// Единый HTTP-сервер для всех пяти прототипов. Без внешних зависимостей (Node >= 22.5).
//
//   /                      — стартовая страница со списком приложений
//   /<app-id>/...          — статика приложения из apps/<app-id>/public/
//   /api/<app-id>/...      — API приложения, объявленное в apps/<app-id>/server.js
//   /api/health            — состояние сервера и настройки LLM (без ключей)
//
// Каждый apps/<id>/server.js экспортирует по умолчанию функцию setup(ctx), где
//   ctx.route(method, path, handler)  — path относительно /api/<id>, поддерживает :params
//   ctx.utils                         — общие утилиты (fetchText, parseFeed, llm, store, HttpError …)
//   ctx.dataDir                       — каталог для состояния приложения: data/<id>/ (в .gitignore)
//   ctx.appDir                        — каталог приложения
// handler(req) получает { method, path, params, query, body, headers, raw } и возвращает
// объект (ответ JSON 200) или { status, json } / { status, text, contentType }. Исключение HttpError → JSON-ошибка.

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as utils from './lib/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
utils.loadEnv(path.join(ROOT, '.env'));

const PORT = Number(process.env.PORT) || 3000;
const APPS_DIR = path.join(ROOT, 'apps');
const DATA_DIR = path.join(ROOT, 'data');
const LANDING_DIR = path.join(ROOT, 'server', 'landing');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2', '.md': 'text/markdown; charset=utf-8',
};

/** @type {Map<string, {method:string, re:RegExp, keys:string[], handler:Function}[]>} */
const routes = new Map();
const apps = [];

function compilePath(p) {
  const keys = [];
  const re = new RegExp('^' + p.replace(/\/+$/, '').replace(/:([A-Za-z_]\w*)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
  return { re, keys };
}

async function loadApps() {
  const dirs = fs.existsSync(APPS_DIR) ? fs.readdirSync(APPS_DIR, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort() : [];
  for (const id of dirs) {
    const appDir = path.join(APPS_DIR, id);
    let meta = { id, title: id, description: '' };
    const metaFile = path.join(appDir, 'app.json');
    if (fs.existsSync(metaFile)) {
      try { meta = { ...meta, ...JSON.parse(fs.readFileSync(metaFile, 'utf8')) }; } catch (e) { console.warn(`[${id}] bad app.json: ${e.message}`); }
    }
    apps.push(meta);
    const list = [];
    routes.set(id, list);
    const serverFile = path.join(appDir, 'server.js');
    if (!fs.existsSync(serverFile)) continue;
    const dataDir = path.join(DATA_DIR, id);
    fs.mkdirSync(dataDir, { recursive: true });
    const ctx = {
      id, appDir, dataDir, utils,
      route(method, p, handler) { list.push({ method: method.toUpperCase(), ...compilePath(p), handler }); },
      log: (...a) => console.log(`[${id}]`, ...a),
    };
    try {
      const mod = await import(pathToFileURL(serverFile).href);
      await (mod.default || mod.setup)(ctx);
      console.log(`  ✓ ${id}: ${list.length} API routes`);
    } catch (e) {
      console.error(`  ✗ ${id}: failed to load server.js —`, e);
    }
  }
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 5 * 1024 * 1024) throw new utils.HttpError(413, 'Слишком большой запрос');
    chunks.push(c);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return undefined;
  if ((req.headers['content-type'] || '').includes('application/json')) {
    try { return JSON.parse(raw); } catch { throw new utils.HttpError(400, 'Некорректный JSON'); }
  }
  return raw;
}

async function handleApi(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean); // ['api', id, ...rest]
  if (parts[1] === 'health') {
    return sendJson(res, 200, { ok: true, apps: apps.map(a => a.id), llm: utils.llm.info(), time: new Date().toISOString() });
  }
  const id = parts[1];
  const list = routes.get(id);
  if (!list) return sendJson(res, 404, { error: `Нет приложения ${id}` });
  const sub = '/' + parts.slice(2).map(decodeURIComponent).join('/');
  for (const r of list) {
    if (r.method !== req.method && !(r.method === 'GET' && req.method === 'HEAD')) continue;
    const m = sub.replace(/\/+$/, '').match(r.re) || (sub === '/' ? ''.match(r.re) : null);
    if (!m) continue;
    const params = Object.fromEntries(r.keys.map((k, i) => [k, m[i + 1]]));
    try {
      const body = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) ? await readBody(req) : undefined;
      const out = await r.handler({ method: req.method, path: sub, params, query: Object.fromEntries(url.searchParams), body, headers: req.headers, raw: req });
      if (out && typeof out === 'object' && 'status' in out && ('json' in out || 'text' in out)) {
        if ('json' in out) return sendJson(res, out.status, out.json);
        res.writeHead(out.status, { 'Content-Type': out.contentType || MIME['.txt'] });
        return res.end(out.text);
      }
      return sendJson(res, 200, out ?? { ok: true });
    } catch (e) {
      const status = e instanceof utils.HttpError ? e.status : 500;
      if (status >= 500) console.error(`[${id}] ${req.method} ${sub}:`, e);
      return sendJson(res, status, { error: e.message || 'Внутренняя ошибка', details: e.details });
    }
  }
  return sendJson(res, 404, { error: `Нет маршрута ${req.method} /api/${id}${sub}` });
}

async function serveFile(res, file) {
  try {
    const st = await fsp.stat(file);
    if (st.isDirectory()) return serveFile(res, path.join(file, 'index.html'));
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
    return true;
  } catch {
    return false;
  }
}

function safeJoin(base, rel) {
  const p = path.normalize(path.join(base, rel));
  return p.startsWith(base) ? p : null;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (url.pathname === '/apps.json') return sendJson(res, 200, apps);
    const parts = url.pathname.split('/').filter(Boolean);
    const app = apps.find(a => a.id === parts[0]);
    if (app) {
      if (parts.length === 1 && !url.pathname.endsWith('/')) { res.writeHead(301, { Location: `/${app.id}/` }); return res.end(); }
      const file = safeJoin(path.join(APPS_DIR, app.id, 'public'), decodeURIComponent(parts.slice(1).join('/')));
      if (file && await serveFile(res, file)) return;
    } else {
      const file = safeJoin(LANDING_DIR, decodeURIComponent(url.pathname));
      if (file && await serveFile(res, file)) return;
    }
    res.writeHead(404, { 'Content-Type': MIME['.txt'] });
    res.end('404 — не найдено');
  } catch (e) {
    console.error(e);
    if (!res.headersSent) sendJson(res, 500, { error: e.message });
  }
});

console.log('Загрузка приложений…');
await loadApps();
server.listen(PORT, () => {
  console.log(`\nГотово: http://localhost:${PORT}/`);
  for (const a of apps) console.log(`  http://localhost:${PORT}/${a.id}/  — ${a.title}`);
  const l = utils.llm.info();
  console.log(`LLM: ${l.enabled ? `${l.provider} / ${l.model}` : 'не настроена (работают встроенные правила)'}`);
});
