// «Музейные штампы» видов: круглая печать с латинским названием по кругу и эмодзи в центре.
import { esc } from './util.js';

let uid = 0;

export function speciesStamp(sp, { size = 74 } = {}) {
  const id = `arc-${sp.id}-${++uid}`;
  const latin = String(sp.latin || '').toUpperCase();
  return `<svg class="stamp" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true" style="--sp:${esc(sp.color)}">
    <defs><path id="${id}" d="M50 50 m-36 0 a36 36 0 1 1 72 0 a36 36 0 1 1 -72 0"/></defs>
    <circle class="ring" cx="50" cy="50" r="47" stroke-width="2.5"/>
    <circle class="ring" cx="50" cy="50" r="29" stroke-width="1" stroke-dasharray="1.5 2.5"/>
    <text font-size="9.5" font-family="Georgia, serif" letter-spacing="1.5"><textPath href="#${id}" startOffset="2%">${esc(latin)} · ${esc(latin)}</textPath></text>
    <text x="50" y="62" font-size="32" text-anchor="middle">${esc(sp.emoji)}</text>
  </svg>`;
}

export const QUILL = `<svg class="quill" viewBox="0 0 64 64" aria-hidden="true"><path d="M54 6C36 10 22 24 16 44l-4 12 3 1 4-11c2 0 6-1 9-3-3 0-5-1-6-2 3 0 8-1 12-4-3 0-5-1-6-2 4-1 9-3 13-7-3 0-5-1-6-2 7-3 13-9 15-20z" fill="#2a2017"/></svg>`;
