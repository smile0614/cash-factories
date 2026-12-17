// Извлечение фактов из простого текста статьи Википедии (без LLM, на правилах).
// Факт — это предложение-источник + «опорное значение» внутри него (год, число или понятие),
// которое можно спрятать в пропуск, исказить для «правды или вымысла» или упорядочить на шкале времени.

const SKIP_SECTIONS = /^(примечани|литератур|ссылки|см\.? также|источник|комментари|библиограф|галере|фильмограф|дискограф|награды и звания|notes|references|external links|see also|further reading|bibliography|sources|citations|gallery|filmography|discography|footnotes)/i;

const ABBR = new Set(('г гг т д др им ул св см н э пр ок млн млрд тыс руб км кв ст стр изд вв в р чел мин макс англ нем франц фр лат греч итал исп рус укр пос пгт обл реж ред пер соч род дер нар ж м ' +
  'etc e.g i.e mr mrs ms dr st vs no jr sr inc co ltd prof gen col lt sgt rev fig vol pp ed eds approx est dept univ').split(/\s+/));

const MONTHS = 'январ|феврал|март|апрел|ма[йя]|июн|июл|август|сентябр|октябр|ноябр|декабр|january|february|march|april|may|june|july|august|september|october|november|december';
const MONTH_AFTER = new RegExp(`^\\s*(?:${MONTHS})`, 'i');
const MONTH_BEFORE = new RegExp(`(?:${MONTHS})[а-яa-z]*\\s*$`, 'i');

/** Разбить plain-text выдачу TextExtracts на разделы по заголовкам «== … ==». */
export function parseSections(extract = '') {
  const lines = String(extract).replace(/\r/g, '').split('\n');
  const sections = [{ heading: '', level: 1, text: '' }];
  for (const line of lines) {
    const m = line.match(/^(={2,6})\s*(.*?)\s*\1\s*$/);
    if (m) { sections.push({ heading: m[2], level: m[1].length, text: '' }); continue; }
    sections[sections.length - 1].text += line + '\n';
  }
  return sections
    .map((s, i) => ({ ...s, index: i, text: s.text.replace(/\n{2,}/g, '\n').trim(), skipped: Boolean(s.heading && SKIP_SECTIONS.test(s.heading)) }))
    .filter(s => s.text || s.heading);
}

/** Разбиение на предложения с учётом инициалов («М. В. Шидловский») и сокращений («г.», «им.»). */
export function splitSentences(text = '') {
  const out = [];
  const src = String(text).replace(/\s+/g, ' ').replace(/([\p{Ll}]{2}[.!?])([\p{Lu}][\p{Ll}])/gu, '$1 $2').trim();
  if (!src) return out;
  const re = /[.!?…]+["»”)]?\s+(?=[«"„(A-ZА-ЯЁ0-9])/g;
  let start = 0, m;
  while ((m = re.exec(src))) {
    const end = m.index + m[0].length;
    const before = src.slice(start, m.index + 1);
    const lastWord = (before.match(/([\p{L}.]+)\.$/u)?.[1] || '').toLowerCase();
    const bare = lastWord.replace(/\.$/, '');
    const single = /^\p{L}$/u.test(bare);
    if (single || ABBR.has(bare) || ABBR.has(lastWord)) continue; // инициал или сокращение — не конец предложения
    out.push(src.slice(start, end).trim());
    start = end;
  }
  const tail = src.slice(start).trim();
  if (tail) out.push(tail);
  return out;
}

const NUM_NBSP = /[\s  ]/;

/** Найти годы с контекстом («в 1909 году», «In 1908,»). Диапазоны «1914—1919» пропускаются — их нельзя честно спрятать в пропуск. */
export function findYears(sentence, { maxYear = new Date().getFullYear() + 5 } = {}) {
  const out = [];
  const re = /(?<![\p{L}\p{N}\-–—/.,])(1[0-9]{3}|20[0-9]{2})(?![\p{N}])/gu;
  let m;
  while ((m = re.exec(sentence))) {
    const y = Number(m[1]);
    if (y < 1000 || y > maxYear) continue;
    const before = sentence.slice(Math.max(0, m.index - 14), m.index);
    const after = sentence.slice(m.index + 4, m.index + 16);
    if (/^\s*[-–—]\s*\d/.test(after) || /\d\s*[-–—]\s*$/.test(before)) continue; // диапазон
    if (/^\s*[-–—]\s*(?:\d|н\.)/.test(after)) continue;
    if (/^\s*(?:км|м|кг|т|человек|руб|\$|%|metres|km|people)/i.test(after)) continue;
    if (/\(\s*$/.test(before) && /^\s*\)/.test(after)) continue; // «(1917)» — год в скобках-перечне, без контекста
    const ctxAfter = /^\s*(?:г\.|гг\.|год|года|году|годах|годом|годы|-м|-х|-е|-го|s\b|,|\.|;)/i.test(after) || /^(?:-м|-х)/.test(after);
    const ctxBefore = /(?:\b|\s)(?:в|во|с|со|к|до|после|около|года|году|in|on|since|by|until|from|around|of|during|early|late|mid)\s*$/iu.test(before) || MONTH_BEFORE.test(before) || /\d\s*$/.test(before);
    if (!ctxAfter && !ctxBefore) continue;
    out.push({ value: y, text: m[1], start: m.index, end: m.index + 4 });
  }
  return out;
}

/** Числа, не являющиеся годами и датами: «12 406 экземпляров», «24 лошадиных силы», «26-летний». */
export function findNumbers(sentence) {
  const out = [];
  const years = findYears(sentence);
  const re = /(?<![\p{L}\p{N}\-–—/.,:])(\d{1,3}(?:[   ]\d{3})+|\d+(?:[.,]\d+)?)(?![\p{N}/])/gu;
  let m;
  while ((m = re.exec(sentence))) {
    const raw = m[1];
    const start = m.index, end = start + raw.length;
    if (years.some(y => y.start === start)) continue;
    const plain = raw.replace(/[   ]/g, '').replace(',', '.');
    const value = Number(plain);
    if (!Number.isFinite(value) || value < 2) continue;
    if (/^\d{4}$/.test(raw) && value >= 1000 && value <= 2099) continue; // похоже на год без контекста — двусмысленно
    const after = sentence.slice(end, end + 18);
    if (MONTH_AFTER.test(after)) continue; // «26 мая» — день месяца
    if (/^[.,]\d/.test(after) || /^\s*[-–—]\s*\d/.test(after)) continue;
    if (!/^(?:-[\p{L}]+|\s?%|\s+[\p{L}$€£])/u.test(after)) continue; // нужно слово или единица после числа
    if (/^\s+(?:и|или|and|or|из|of|в|на)(?![\p{L}])/iu.test(after)) continue;
    if (/^-(?:й|я|е|го|му|м|х|ой|ий|ая|ое|ым|th|st|nd|rd)(?![\p{L}])/iu.test(after)) continue; // порядковые: «3-й степени»
    out.push({ value, text: raw, start, end });
  }
  return out;
}

const norm = s => String(s).toLowerCase().replace(/ё/g, 'е');

/** Отображаемое имя статьи: без уточнения в скобках, «Фамилия, Имя Отчество» → «Имя Отчество Фамилия». */
export function displayTitle(title = '') {
  let t = String(title).replace(/_/g, ' ').replace(/\s*\([^)]*\)\s*$/, '').trim();
  const m = t.match(/^([^,]+),\s*(.+)$/);
  if (m && !/\d/.test(t)) t = `${m[2]} ${m[1]}`;
  return t;
}

function stemRegexFor(title) {
  const base = String(title).replace(/_/g, ' ').replace(/\s*\([^)]*\)\s*$/, '').trim();
  let words = base.split(',')[0].split(/\s+/).filter(Boolean); // для персон — фамилия
  if (!words.length || words.length > 4) return null;
  if (words.length === 1 && words[0].length < 4) return null;
  const parts = words.map(w => {
    const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (w.length <= 3 || !/^[\p{L}-]+$/u.test(w)) return esc(w);
    const cut = w.length > 6 ? 2 : 1;
    return esc(w.slice(0, w.length - cut)) + '[\\p{L}]{0,4}';
  });
  return new RegExp(`(?<![\\p{L}\\p{N}])${parts.join('\\s+')}(?![\\p{L}])`, 'u');
}

/** Найти упоминания связанных статей в предложении (по основе слова — учитывает падежи). */
export function findEntities(sentence, relatedTitles = [], topicTitle = '') {
  const out = [];
  const topicNorm = norm(displayTitle(topicTitle));
  // основы слов названия темы: упоминание самой темы (или однокоренного — «Дзержинск» для «Дзержинский») — плохой пропуск
  const topicStems = norm(displayTitle(topicTitle)).split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 4).map(w => w.slice(0, Math.max(4, w.length - 3)));
  for (const title of relatedTitles) {
    const disp = displayTitle(title);
    if (!disp || norm(disp) === topicNorm) continue;
    const re = stemRegexFor(title);
    if (!re) continue;
    const m = sentence.match(re);
    if (!m) continue;
    if (!/^[\p{Lu}0-9]/u.test(m[0])) continue; // только имена собственные — нарицательные слишком двусмысленны
    if (topicStems.some(st => norm(m[0]).split(/\s+/).some(w => w.startsWith(st)) || norm(disp).split(/\s+/).some(w => w.startsWith(st)))) continue;
    out.push({ value: disp, title, text: m[0], start: m.index, end: m.index + m[0].length });
  }
  return out;
}

function sentenceQuality(s, sectionIndex) {
  let q = 1;
  const len = s.length;
  if (len < 50) q -= 0.5; else if (len > 260) q -= 0.6; else if (len > 200) q -= 0.2;
  if (sectionIndex === 0) q += 0.3;
  if (/[:;]/.test(s)) q -= 0.15;
  if ((s.match(/\(/g) || []).length > 1) q -= 0.25;
  if (/^[^\p{Lu}«"0-9]/u.test(s)) q -= 0.4;
  if (/\b(он|она|они|его|её|их|это|этот|эта|he|she|they|it|this)\b/iu.test(s.slice(0, 18))) q -= 0.2; // местоимение в начале — без контекста непонятно
  if (/[=<>{}|]/.test(s)) q -= 1;
  return Math.round(q * 100) / 100;
}

/**
 * Извлечь факты из статьи.
 * @param {{title:string, extract:string, related?:{title:string}[]}} material
 * @returns {{facts:object[], sentences:number, sections:object[]}}
 */
export function extractFacts({ title = '', extract = '', related = [] }) {
  const sections = parseSections(extract);
  const relatedTitles = related.map(r => r.title);
  const facts = [];
  let sentenceCount = 0;
  let n = 0;
  for (const sec of sections) {
    if (sec.skipped) continue;
    for (const sentence of splitSentences(sec.text)) {
      sentenceCount++;
      if (sentence.length < 35 || sentence.length > 320) continue;
      const quality = sentenceQuality(sentence, sec.index);
      if (quality <= 0.2) continue;
      const base = { sentence, section: sec.heading || 'Вступление', sectionIndex: sec.index, quality };
      const years = findYears(sentence);
      const yearValues = new Set(years.map(y => y.value));
      for (const y of years) {
        if (years.filter(o => o.value === y.value).length > 1) continue;
        facts.push({ id: `f${++n}`, kind: 'year', ...base, value: y.value, valueText: y.text, start: y.start, end: y.end, ambiguity: yearValues.size });
      }
      for (const num of findNumbers(sentence)) {
        facts.push({ id: `f${++n}`, kind: 'number', ...base, value: num.value, valueText: num.text, start: num.start, end: num.end });
      }
      for (const e of findEntities(sentence, relatedTitles, title).slice(0, 2)) {
        facts.push({ id: `f${++n}`, kind: 'entity', ...base, value: e.value, valueText: e.text, relatedTitle: e.title, start: e.start, end: e.end });
      }
    }
  }
  return { facts, sentences: sentenceCount, sections: sections.map(s => ({ heading: s.heading, level: s.level, skipped: s.skipped, chars: s.text.length })) };
}

/** Предложение с пропуском вместо опорного значения. */
export function blankOut(fact, placeholder = '____') {
  return fact.sentence.slice(0, fact.start) + placeholder + fact.sentence.slice(fact.end);
}

export { norm };
