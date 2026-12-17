// Превращает выгрузку сессии Claude Code (JSONL) в читаемый Markdown для папки ai-history/.
//
//   node tools/export-history.js <папка-распакованной-выгрузки> [ai-history]
//
// Сохраняются: сообщения пользователя, тексты ответов, вызовы инструментов (сокращённо) и их результаты (сокращённо).
// Отбрасываются: системные подсказки, служебные записи, «мысли», изображения.
// Удаляются личные данные: e-mail-адреса и имя пользователя ОС в путях.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const OS_USER = os.userInfo().username;
const userRe = OS_USER.length >= 3 ? new RegExp(`\\b${OS_USER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g') : null;

const [src, out = 'ai-history'] = process.argv.slice(2);
if (!src) { console.error('Укажите папку распакованной выгрузки'); process.exit(1); }

const scrub = s => String(s)
  .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '<email>')
  .replace(/([A-Za-z]:[\\/]+Users[\\/]+)[^\\/\s"'`]+/gi, '$1<user>')
  .replace(/(\/[a-z]\/Users\/)[^/\s"'`]+/gi, '$1<user>')
  .replace(userRe || /$^/, '<user>');
const cut = (s, n) => (s.length > n ? s.slice(0, n) + `\n… [сокращено, всего ${s.length} симв.]` : s);
const strip = s => s.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').trim();
const fence = (s, lang = '') => '```' + lang + '\n' + s.replace(/```/g, '``​`') + '\n```';

function toolInput(name, input) {
  if (!input || typeof input !== 'object') return '';
  if (name === 'Bash' || name === 'PowerShell') return fence(cut(input.command || '', 1500), name === 'Bash' ? 'bash' : 'powershell');
  if (name === 'Write') return `\`${input.file_path}\` (${(input.content || '').length} симв.)\n\n` + fence(cut(input.content || '', 1200));
  if (name === 'Edit') return `\`${input.file_path}\`\n\n` + fence(cut(`- ${input.old_string}\n+ ${input.new_string}`, 1200), 'diff');
  if (name === 'Read') return `\`${input.file_path}\``;
  if (name === 'Agent') return `**${input.description || ''}**\n\n` + fence(cut(input.prompt || '', 6000));
  if (name === 'SendMessage') return `→ ${input.to}\n\n` + fence(cut(input.message || '', 3000));
  return fence(cut(JSON.stringify(input, null, 1), 800), 'json');
}

function resultText(c) {
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.map(b => (b.type === 'text' ? b.text : b.type === 'image' ? '[изображение]' : '')).join('\n');
  return '';
}

function convert(file, title) {
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
  const md = [`# ${title}`, ''];
  for (const l of lines) {
    let o; try { o = JSON.parse(l); } catch { continue; }
    const m = o.message;
    if (!m || (o.type !== 'user' && o.type !== 'assistant')) continue;
    const time = o.timestamp ? ` · ${o.timestamp.slice(11, 19)}` : '';
    if (typeof m.content === 'string') {
      const t = strip(m.content);
      if (!t) continue;
      const isAgent = /agent-message|Subagent hand-back|task-notification/.test(t);
      if (/^\[SYSTEM NOTIFICATION/.test(t) || /<task-notification>/.test(t)) continue;
      md.push(`## ${isAgent ? '📨 Отчёт субагента' : o.type === 'user' ? '🧑 Пользователь' : '🤖 Claude'}${time}`, '', cut(t, 12000), '');
      continue;
    }
    for (const b of m.content || []) {
      if (b.type === 'text' && b.text.trim()) {
        const t = strip(b.text);
        if (!t || /^\[SYSTEM NOTIFICATION/.test(t)) continue;
        md.push(`## ${o.type === 'user' ? (/agent-message|hand-back/.test(t) ? '📨 Отчёт субагента' : '🧑 Пользователь') : '🤖 Claude'}${time}`, '', cut(t, 12000), '');
      } else if (b.type === 'tool_use') {
        md.push(`**🔧 ${b.name}**`, '', toolInput(b.name, b.input), '');
      } else if (b.type === 'tool_result') {
        const t = strip(resultText(b.content));
        if (t) md.push('<details><summary>результат</summary>', '', fence(cut(t, 1500)), '', '</details>', '');
      }
    }
  }
  return scrub(md.join('\n'));
}

const sessionDir = fs.readdirSync(src).find(d => fs.statSync(path.join(src, d)).isDirectory());
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, '00-main.md'), convert(path.join(src, 'transcript.jsonl'), 'Основной диалог (координатор)'));
const subDir = path.join(src, sessionDir, 'subagents');
const subs = fs.existsSync(subDir) ? fs.readdirSync(subDir).filter(f => f.endsWith('.jsonl')) : [];
const order = [];
for (const f of subs) {
  const meta = JSON.parse(fs.readFileSync(path.join(subDir, f.replace('.jsonl', '.meta.json')), 'utf8'));
  const desc = meta.description || f;
  const num = (desc.match(/app (\d\d)/) || [])[1] || '99';
  order.push({ f, desc, num });
}
order.sort((a, b) => a.num.localeCompare(b.num));
for (const { f, desc, num } of order) {
  const name = `${num}-subagent.md`;
  fs.writeFileSync(path.join(out, name), convert(path.join(subDir, f), `Субагент: ${desc}`));
  console.log(`  ✓ ${name} — ${desc}`);
}
console.log(`  ✓ 00-main.md`);
