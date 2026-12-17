// Снимает скриншоты приложений через Chrome/Edge в headless-режиме по протоколу DevTools.
// Без зависимостей: используется встроенный в Node WebSocket.
//
//   node tools/screenshots.js [сценарий.json] [--base=http://localhost:3000] [--only=01]
//
// Сценарий — массив шагов: { name, url, width?, height?, fullPage?, wait?, steps?: [ { eval, wait? } ], clearStorage? }
// Каждый шаг eval выполняется в странице (можно async-выражения). Скриншоты пишутся в screenshots/<name>.png.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const args = Object.fromEntries(process.argv.slice(2).filter(a => a.startsWith('--')).map(a => a.slice(2).split('=')));
const scenarioFile = process.argv.slice(2).find(a => !a.startsWith('--')) || 'tools/screenshots.scenario.json';
const BASE = args.base || 'http://localhost:3000';
const OUT = path.resolve(args.out || 'screenshots');
const BROWSERS = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  const exe = BROWSERS.find(p => fs.existsSync(p));
  if (!exe) throw new Error('Не найден Chrome/Edge. Укажите путь в CHROME_PATH.');
  const scenario = JSON.parse(fs.readFileSync(scenarioFile, 'utf8')).filter(s => !args.only || s.name.startsWith(args.only));
  fs.mkdirSync(OUT, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'shots-'));
  const port = 9300 + Math.floor(Math.random() * 500);
  const proc = spawn(exe, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', '--force-device-scale-factor=1', 'about:blank'], { stdio: 'ignore' });
  try {
    let wsUrl;
    for (let i = 0; i < 50 && !wsUrl; i++) {
      await sleep(200);
      try { wsUrl = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {}
    }
    if (!wsUrl) throw new Error('Браузер не запустился');
    const ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const pending = new Map();
    ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
    const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, m => m.error ? rej(new Error(`${method}: ${m.error.message}`)) : res(m.result)); ws.send(JSON.stringify({ id: i, method, params })); });
    const evaluate = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, replMode: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    await send('Page.enable'); await send('Runtime.enable');
    for (const s of scenario) {
      const width = s.width || 1440, height = s.height || 900;
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
      if (s.url) {
        await send('Page.navigate', { url: BASE + s.url });
        await sleep(s.wait ?? 2500);
      }
      for (const st of s.steps || []) {
        try { await evaluate(st.eval); } catch (e) { console.warn(`  ! ${s.name}: ${e.message}`); }
        await sleep(st.wait ?? 600);
      }
      let clip;
      if (s.fullPage) {
        const h = await evaluate('Math.min(document.documentElement.scrollHeight, 6000)');
        await send('Emulation.setDeviceMetricsOverride', { width, height: h, deviceScaleFactor: 1, mobile: width < 600 });
        await sleep(400);
      }
      const shot = await send('Page.captureScreenshot', { format: 'png', clip });
      fs.writeFileSync(path.join(OUT, `${s.name}.png`), Buffer.from(shot.data, 'base64'));
      console.log(`  ✓ ${s.name}.png`);
    }
    ws.close();
  } finally {
    proc.kill();
    await sleep(300);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  }
}

main().catch(e => { console.error(e.message); process.exit(1); });
