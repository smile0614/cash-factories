const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', mdash: '—', ndash: '–', hellip: '…', copy: '©', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“',
  minus: '−', deg: '°', times: '×', divide: '÷', plusmn: '±', middot: '·', bull: '•', trade: '™', reg: '®', euro: '€', pound: '£',
  shy: '', thinsp: ' ', ensp: ' ', emsp: ' ', prime: '′', frac12: '½', frac14: '¼', frac34: '¾', sup2: '²', sup3: '³',
  le: '≤', ge: '≥', ne: '≠', asymp: '≈', larr: '←', rarr: '→', sect: '§', numero: '№', bdquo: '„', sbquo: '‚' };

export function decodeEntities(s = '') {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

export function stripHtml(s = '') {
  return decodeEntities(String(s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ').trim();
}

/** Нижний регистр, слова из букв/цифр длиной >= 3, ё → е. */
export function tokenize(s = '') {
  return (String(s).toLowerCase().replace(/ё/g, 'е').match(/[\p{L}\p{N}]{3,}/gu) || []);
}

export function truncate(s = '', n = 200) {
  s = String(s);
  return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s;
}
