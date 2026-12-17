// Портрет Вари в SVG: выражение лица строится из настроения (валентность, энергия, эмоция).
// Рыжий пучок с карандашом, круглые очки, полосатый шарф — реставратор из Петербурга.

const EMO_BG = {
  inspired: '#f6d9a8', happy: '#f3e0b5', serene: '#d8e8dc', lively: '#f4dcb6', calm: '#dfe6e8', sleepy: '#e0e0ef',
  wired: '#f3d2c2', pensive: '#dde2ec', tired: '#e4e2e6', irritated: '#f0cbbf', anxious: '#efd6cb', sad: '#d6dfee',
};
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/**
 * @param {{valence:number, energy:number, emotion:string}} m
 * @param {{size?:number, id?:string, title?:string}} o
 */
export function portraitSVG(m, { size = 220, id = 'p', title = 'Портрет Вари' } = {}) {
  const v = clamp(m?.valence ?? 0.2, -1, 1);
  const e = clamp(m?.energy ?? 0, -1, 1);
  const emo = m?.emotion || 'calm';
  const bg = EMO_BG[emo] || '#e8e2d6';
  // рот: изгиб от валентности, ширина от энергии
  const smile = v * 9; // >0 улыбка
  const mw = 13 + Math.max(0, e) * 3;
  const mouthY = 139;
  const mouth = `M ${100 - mw} ${mouthY - smile * 0.25} Q 100 ${mouthY + smile} ${100 + mw} ${mouthY - smile * 0.25}`;
  const open = (emo === 'inspired' || (v > 0.55 && e > 0.3));
  // глаза: раскрытость от энергии
  const eyeRy = clamp(4.2 + e * 2.2, 1.4, 6);
  // брови: внутренний край вверх — грусть/тревога; вниз — раздражение
  let browIn = 0, browOut = 0;
  if (emo === 'irritated' || emo === 'wired') { browIn = 4; browOut = -2; }
  else if (emo === 'sad' || emo === 'anxious' || emo === 'pensive') { browIn = -4; browOut = 2; }
  else if (v > 0.4) { browIn = -1.5; browOut = -1.5; }
  const blush = clamp(v * 0.7, 0, 0.55);
  const lid = e < -0.35 || emo === 'sleepy' || emo === 'tired';
  const tea = ['serene', 'calm', 'sleepy', 'tired'].includes(emo);
  const t = (s) => String(s).replace(/[<&"]/g, '');
  return `<svg viewBox="0 0 200 220" width="${size}" height="${Math.round(size * 1.1)}" role="img" aria-label="${t(title)}" class="portrait-svg emo-${emo}">
  <defs>
    <clipPath id="${id}-c"><circle cx="100" cy="104" r="96"/></clipPath>
    <pattern id="${id}-scarf" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(-20)">
      <rect width="14" height="14" fill="#c0643c"/><rect width="7" height="14" fill="#e9d8b4"/>
    </pattern>
  </defs>
  <circle cx="100" cy="104" r="96" fill="${bg}" class="p-bg"/>
  <g clip-path="url(#${id}-c)">
    <!-- окно-силуэт Петербурга -->
    <path d="M10 150 L10 120 L30 120 L30 108 L44 108 L44 122 L58 122 L58 96 L62 88 L66 96 L66 124 L80 124 L80 150 Z" fill="#000" opacity=".06"/>
    <path d="M128 150 L128 116 L146 116 L146 100 L150 70 L154 100 L154 112 L176 112 L176 150 Z" fill="#000" opacity=".06"/>
    <!-- волосы сзади -->
    <ellipse cx="100" cy="96" rx="54" ry="58" fill="#7d3a20"/>
    <!-- шея и плечи -->
    <rect x="86" y="150" width="28" height="26" rx="8" fill="#ecc3a5"/>
    <path d="M28 220 C34 182 62 168 100 168 C138 168 166 182 172 220 Z" fill="#2f5d6e"/>
    <path d="M58 176 C76 166 124 166 142 176 L136 196 C116 186 84 186 64 196 Z" fill="url(#${id}-scarf)"/>
    <path d="M118 184 L130 214 L114 216 L108 188 Z" fill="url(#${id}-scarf)"/>
    <!-- лицо -->
    <ellipse cx="100" cy="112" rx="40" ry="46" fill="#f3d2b8"/>
    <ellipse cx="60" cy="116" rx="7" ry="10" fill="#ecc3a5"/>
    <ellipse cx="140" cy="116" rx="7" ry="10" fill="#ecc3a5"/>
    <!-- чёлка и пучок с карандашом -->
    <path d="M60 104 C58 70 82 56 104 58 C128 60 144 76 140 104 C132 88 118 80 100 82 C86 84 70 92 60 104 Z" fill="#8a4126"/>
    <circle cx="100" cy="40" r="20" fill="#8a4126"/>
    <rect x="96" y="12" width="5" height="44" rx="2" fill="#d9a13b" transform="rotate(28 100 36)"/>
    <path d="M110 4 L113.5 12 L106.6 12 Z" fill="#f3d2b8" transform="rotate(28 100 36)"/>
    <!-- румянец -->
    <ellipse cx="76" cy="130" rx="8" ry="5" fill="#e48a7a" opacity="${blush.toFixed(2)}" class="p-blush"/>
    <ellipse cx="124" cy="130" rx="8" ry="5" fill="#e48a7a" opacity="${blush.toFixed(2)}" class="p-blush"/>
    <!-- брови -->
    <path d="M72 ${96 + browOut} L90 ${96 + browIn}" stroke="#5e2a17" stroke-width="3.2" stroke-linecap="round" class="p-brow"/>
    <path d="M110 ${96 + browIn} L128 ${96 + browOut}" stroke="#5e2a17" stroke-width="3.2" stroke-linecap="round" class="p-brow"/>
    <!-- глаза -->
    <g class="p-eyes">
      <ellipse cx="82" cy="111" rx="4" ry="${eyeRy.toFixed(1)}" fill="#2b2b33"/>
      <ellipse cx="118" cy="111" rx="4" ry="${eyeRy.toFixed(1)}" fill="#2b2b33"/>
      <circle cx="83.4" cy="109" r="1.2" fill="#fff" opacity=".8"/>
      <circle cx="119.4" cy="109" r="1.2" fill="#fff" opacity=".8"/>
    </g>
    ${lid ? '<path d="M75 108 Q82 104 89 108 M111 108 Q118 104 125 108" stroke="#c89a7c" stroke-width="4" fill="none"/>' : ''}
    <!-- очки -->
    <circle cx="82" cy="111" r="13" fill="#ffffff" fill-opacity=".12" stroke="#33302e" stroke-width="2.4"/>
    <circle cx="118" cy="111" r="13" fill="#ffffff" fill-opacity=".12" stroke="#33302e" stroke-width="2.4"/>
    <path d="M95 110 Q100 106 105 110" stroke="#33302e" stroke-width="2.4" fill="none"/>
    <!-- нос и рот -->
    <path d="M100 116 Q97 124 101 126" stroke="#c98d72" stroke-width="2" fill="none" stroke-linecap="round"/>
    ${open
      ? `<path d="${mouth} Q 100 ${mouthY + smile + 6} ${100 - mw} ${mouthY - smile * 0.25} Z" fill="#8c3b34" stroke="#7a2f2a" stroke-width="2"/>`
      : `<path d="${mouth}" stroke="#8c3b34" stroke-width="3" fill="none" stroke-linecap="round" class="p-mouth"/>`}
    ${tea ? `<g class="p-tea"><rect x="146" y="176" width="26" height="22" rx="5" fill="#fffaf0" stroke="#7c6a55" stroke-width="2"/><path d="M172 182 q8 0 8 7 t-8 7" stroke="#7c6a55" stroke-width="2" fill="none"/><path class="steam" d="M154 170 q-4 -6 0 -12 t0 -12 M164 170 q-4 -6 0 -12 t0 -12" stroke="#9aa6ad" stroke-width="2" fill="none" stroke-linecap="round"/></g>` : ''}
  </g>
  <circle cx="100" cy="104" r="96" fill="none" stroke="#1f2d3d" stroke-opacity=".15" stroke-width="2"/>
</svg>`;
}

/**
 * Карта настроения: X — валентность (неприятно → приятно), Y — энергия (вяло → бодро).
 * Показывает базовую линию характера, след последних изменений и текущую точку.
 */
export function moodMapSVG(mood, { size = 200 } = {}) {
  const pad = 14, w = 200, inner = w - pad * 2;
  const X = (v) => pad + ((v + 1) / 2) * inner;
  const Y = (e) => pad + ((1 - e) / 2) * inner;
  const cur = mood.current;
  const trail = [...(mood.log || [])].slice(0, 12).reverse().map((l) => l.after);
  const pts = [...trail, cur].map((p) => `${X(p.valence).toFixed(1)},${Y(p.energy).toFixed(1)}`).join(' ');
  const b = mood.baseline || { valence: 0.3, energy: 0.1 };
  return `<svg viewBox="0 0 ${w} ${w}" width="${size}" height="${size}" role="img" aria-label="Карта настроения: валентность ${cur.valence}, энергия ${cur.energy}" class="mood-map">
    <rect x="${pad}" y="${pad}" width="${inner}" height="${inner}" rx="12" fill="var(--paper-2)" stroke="var(--line)"/>
    <rect x="${w / 2}" y="${pad}" width="${inner / 2}" height="${inner / 2}" rx="0" fill="#f2c46b" opacity=".18"/>
    <rect x="${w / 2}" y="${w / 2}" width="${inner / 2}" height="${inner / 2}" fill="#8fc0a5" opacity=".18"/>
    <rect x="${pad}" y="${pad}" width="${inner / 2}" height="${inner / 2}" fill="#e08b6b" opacity=".16"/>
    <rect x="${pad}" y="${w / 2}" width="${inner / 2}" height="${inner / 2}" fill="#8b9fc8" opacity=".18"/>
    <line x1="${w / 2}" y1="${pad}" x2="${w / 2}" y2="${w - pad}" stroke="var(--line)" stroke-dasharray="3 4"/>
    <line x1="${pad}" y1="${w / 2}" x2="${w - pad}" y2="${w / 2}" stroke="var(--line)" stroke-dasharray="3 4"/>
    <text x="${w - pad - 4}" y="${pad + 13}" text-anchor="end" class="mm-l">воодушевление</text>
    <text x="${pad + 4}" y="${pad + 13}" class="mm-l">раздражение</text>
    <text x="${pad + 4}" y="${w - pad - 6}" class="mm-l">грусть</text>
    <text x="${w - pad - 4}" y="${w - pad - 6}" text-anchor="end" class="mm-l">покой</text>
    <circle cx="${X(b.valence)}" cy="${Y(b.energy)}" r="7" fill="none" stroke="var(--ink-soft)" stroke-dasharray="2 2"><title>Базовая линия характера</title></circle>
    ${trail.length ? `<polyline points="${pts}" fill="none" stroke="var(--ink-soft)" stroke-opacity=".45" stroke-width="1.6" stroke-linejoin="round"/>` : ''}
    ${trail.map((p, i) => `<circle cx="${X(p.valence)}" cy="${Y(p.energy)}" r="2.2" fill="var(--ink-soft)" opacity="${(0.2 + (i / trail.length) * 0.5).toFixed(2)}"/>`).join('')}
    <circle cx="${X(cur.valence)}" cy="${Y(cur.energy)}" r="9" fill="${mood.color || '#d9a13b'}" class="mm-dot" stroke="#fff" stroke-width="2.5"/>
  </svg>`;
}
