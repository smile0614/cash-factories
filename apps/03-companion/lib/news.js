// Реальные новости города (Фонтанка, Петербург) с запасными федеральными лентами,
// классификация по темам и мнение персонажа строго в рамках заголовка и описания.
import { norm, hash, pick, clipPhrase, stemRe } from './text.js';

export const FEEDS = [
  { name: 'Фонтанка.ру', url: 'https://www.fontanka.ru/rss-feeds/rss.xml', scope: 'city', scopeLabel: 'Петербург' },
  { name: 'Би-би-си — Русская служба', url: 'https://feeds.bbci.co.uk/russian/rss.xml', scope: 'country', scopeLabel: 'Россия и мир' },
  { name: 'ТАСС', url: 'https://tass.ru/rss/v2.xml', scope: 'country', scopeLabel: 'Россия' },
];

const TOPIC_RULES = [
  { id: 'war', label: 'конфликты', sensitive: true, st: ['всу', 'сво(?![\\p{L}])', 'обстрел', 'беспилотник', 'дрон', 'ракет', 'фронт', 'военн', 'мобилиз', 'боев', 'атак'] },
  { id: 'incident', label: 'происшествия', sensitive: true, st: ['погиб', 'убит', 'убийств', 'задерж', 'арест', 'дтп', 'пожар', 'умер', 'скончал', 'изнасил', 'нападен', 'теракт', 'взрыв', 'авари', 'мошенни', 'следств', 'суд(?![\\p{L}])', 'суда', 'приговор', 'пострада', 'жертв', 'похищ', 'утонул'] },
  { id: 'heritage', label: 'старый город', st: ['снос', 'реконструкц', 'реставрац', 'историческ', 'памятник', 'охран', 'фасад', 'особняк', 'усадьб', 'наследи', 'доходн'] },
  { id: 'transport', label: 'транспорт', st: ['метро', 'станци', 'вестибюл', 'выход на', 'трамва', 'автобус', 'транспорт', 'дорог', 'мост', 'пробк', 'зсд', 'электрич', 'поезд', 'аэропорт', 'пулков', 'самокат', 'проезд'] },
  { id: 'culture', label: 'культура', st: ['выстав', 'музе', 'театр', 'концерт', 'фестивал', 'книг', 'библиот', 'кино', 'фильм', 'эрмитаж', 'филармон', 'афиш', 'спектакл', 'премьер', 'художник', 'писател', 'балет', 'опер', 'елк', 'новогодн'] },
  { id: 'weather', label: 'погода', st: ['погод', 'снег', 'мороз', 'оттепел', 'дожд', 'гололед', 'синоптик', 'температур', 'ветер', 'наводнен', 'холод', 'потепл', 'сугроб', 'метел'] },
  { id: 'animals', label: 'животные', st: ['кот(?![\\p{L}])', 'кошк', 'собак', 'животн', 'зоопарк', 'тюлен', 'птиц', 'енот'] },
  { id: 'health', label: 'здоровье', st: ['больниц', 'врач', 'здравоохран', 'грипп', 'орви', 'ковид', 'вакцин', 'поликлиник', 'медик', 'пациент'] },
  { id: 'utilities', label: 'коммуналка', st: ['без тепла', 'отоплен', 'горяч\\S* вод', 'коммунал', 'жкх', 'теплосет', 'водоканал', 'отключ', 'авари\\S* на сет', 'капремонт'] },
  { id: 'construction', label: 'стройка', st: ['строител', 'застрой', 'жилой комплекс', 'жк(?![\\p{L}])', 'новострой', 'девелопер', 'квартир', 'недвижим', 'жиль'] },
  { id: 'sport', label: 'спорт', st: ['матч', 'футбол', 'зенит', 'хоккей', 'ска(?![\\p{L}])', 'спорт', 'турнир', 'чемпион', 'олимпи', 'забег', 'марафон'] },
  { id: 'economy', label: 'экономика', st: ['цен(?![\\p{L}])', 'цены', 'рубл', 'курс', 'инфляц', 'зарплат', 'бизнес', 'банк', 'ипотек', 'налог', 'тариф', 'подорожа', 'экономик'] },
  { id: 'politics', label: 'политика', st: ['губернатор', 'беглов', 'закс', 'депутат', 'выбор', 'власт', 'правительств', 'госдум', 'путин', 'президент', 'министр', 'санкци', 'кремл', 'трамп', 'переговор', 'дипломат'] },
];
const CITY_CATEGORY_RANK = { 'Город': 0, 'Афиша Plus': 0, 'Образ жизни': 1, 'Строительство': 1, 'Авто': 2, 'Общество': 2, 'Спорт': 2, 'Технологии': 2, 'Недвижимость': 3, 'Бизнес': 3, 'Финансы': 3, 'Власть': 3, 'Политика': 4, 'Происшествия': 4 };

export function classify(item) {
  const t = norm(`${item.title} ${item.description || ''}`);
  const tt = norm(item.title);
  const cats = (item.categories || []).map(norm);
  let topic = null;
  for (const r of TOPIC_RULES) if (r.st.some((s) => stemRe(s).test(tt))) { topic = r; break; }
  if (!topic) for (const r of TOPIC_RULES) if (r.st.some((s) => stemRe(s).test(t))) { topic = r; break; }
  if (cats.includes('происшествия') && (!topic || !topic.sensitive)) topic = TOPIC_RULES.find((r) => r.id === 'incident');
  const sensitive = Boolean(topic?.sensitive);
  return { topic: topic?.id || 'general', topicLabel: topic?.label || 'разное', sensitive };
}

export function normalizeItems(items, feedsMeta = FEEDS) {
  const seen = new Set();
  const out = [];
  for (const it of items) {
    const feed = feedsMeta.find((f) => f.url === it.feedUrl || f.name === it.source) || {};
    const id = hash(it.link || it.title);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id, title: it.title, summary: (it.description || '').slice(0, 320), link: it.link, source: feed.name || it.source,
      scope: feed.scope || 'country', scopeLabel: feed.scopeLabel || '', published: it.published, category: (it.categories || [])[0] || null,
      ...classify(it), real: true,
    });
  }
  return out;
}

/** Отбор для показа: сначала городские (с ограничением на происшествия и политику), затем федеральные. */
export function selectItems(all, { city = 14, country = 8 } = {}) {
  const byDate = (a, b) => (b.published || '').localeCompare(a.published || '');
  const cityItems = all.filter((i) => i.scope === 'city').sort(byDate);
  const picked = [];
  let heavy = 0;
  for (const it of cityItems.sort((a, b) => (CITY_CATEGORY_RANK[a.category] ?? 2) - (CITY_CATEGORY_RANK[b.category] ?? 2) || byDate(a, b))) {
    const isHeavy = it.sensitive || ['politics'].includes(it.topic);
    if (isHeavy && heavy >= 3) continue;
    if (isHeavy) heavy++;
    picked.push(it);
    if (picked.length >= city) break;
  }
  picked.sort(byDate);
  const countryItems = all.filter((i) => i.scope !== 'city').sort(byDate).slice(0, country);
  return [...picked, ...countryItems];
}

const REACTIONS = {
  culture: [
    'Такие новости я люблю — город живёт не только пробками. Если это правда интересно, я бы сходила.',
    'Ох, это по моей части — всё, где есть искусство, книги или сцена, меня сразу цепляет.',
  ],
  heritage: [
    'Тут я сразу напрягаюсь — профессиональная деформация. Когда речь о старых зданиях, мне важно одно: чтобы с ними обращались бережно и обратимо, а не «как проще».',
    'Всё, что касается старого города, я принимаю близко к сердцу. Надеюсь, там думают не только о сроках, но и о том, что потом уже не вернуть.',
  ],
  transport: [
    'Как человек, который полжизни проводит в трамвае, читаю такое с личным интересом.',
    'Транспортные новости у нас — как погода: касаются всех и всех немного раздражают.',
  ],
  weather: [
    'Погодные новости для меня — это прежде всего вопрос «пойду ли я в прорубь и дойду ли до мастерской, не упав».',
    'Ну, Петербург верен себе. Я, как морж, отношусь к этому философски, но гололёд не люблю никто.',
  ],
  animals: ['Новости про животных — моя слабость. Корик, кстати, смотрит через плечо и делает вид, что ему неинтересно.'],
  health: ['Про здоровье я всегда вспоминаю Дашу — она медсестра и учила меня не паниковать от заголовков, а смотреть, что пишут врачи.'],
  utilities: ['Сочувствую всем, кого это коснулось, — я по нашему дому знаю, как это: «отключили на пару часов» иногда длится с утра до вечера.'],
  construction: ['Новостройки я не люблю ругать огульно — людям нужно где-то жить. Меня волнует только, чтобы рядом не исчезало старое.'],
  sport: ['В спорте я разбираюсь на уровне «прорубь и велосипед», так что тут скорее слушатель, чем эксперт.'],
  economy: ['С цифрами и экономикой у меня отношения сложные — я в этом не специалист и умничать не буду.'],
  politics: ['В политике я не эксперт и спорить по одному заголовку не возьмусь — сначала хочется прочитать, что там на самом деле.'],
  incident: [
    'Тяжёлая новость. Подробностей я не знаю — в заголовке их нет, а домысливать в таких историях нечестно. Сочувствую всем, кого это коснулось.',
    'Грустно такое читать. Гадать о подробностях не буду — знаю только то, что написано в заголовке.',
  ],
  war: ['Про такое мне трудно говорить лёгким тоном. Знаю только то, что в заголовке, и додумывать не хочу.'],
  general: [
    'Пока знаю только заголовок, так что и мнение у меня осторожное.',
    'Любопытно. Честно, кроме заголовка я ничего об этом не знаю, так что выводы делать рано.',
  ],
};

/**
 * Мнение о новости: опирается только на заголовок/описание, черты персонажа и настроение; ничего не добавляет от себя.
 * @returns {{text:string, topic:string, sensitive:boolean}}
 */
export function newsOpinion(item, { rng = Math.random, recent, formal = false, mood } = {}) {
  const parts = [];
  const summary = item.summary && norm(item.summary) !== norm(item.title) ? clipPhrase(item.summary, 22) : '';
  parts.push(`${item.scope === 'city' ? 'Про наш город' : 'Новость'} от «${item.source}»: «${item.title}».${summary ? ` В описании сказано: «${summary}${summary.length < item.summary.length ? '…' : ''}».` : ''}`);
  parts.push(pick(REACTIONS[item.topic] || REACTIONS.general, rng, { recent, key: `news-${item.topic}` }));
  if (mood && !item.sensitive && mood.valence < -0.25) parts.push('Хотя у меня сегодня настроение такое, что я всё читаю немного мрачнее, чем надо.');
  parts.push(item.sensitive
    ? 'Если {хочешь|хотите} подробностей — лучше открыть источник, ссылка под новостью.'
    : pick(['Больше в заметке ничего не знаю — подробности по ссылке на источник.', 'Это всё, что я знаю: дальше — только по ссылке на источник, выдумывать не буду.'], rng, { recent, key: 'news-honest' }));
  return { text: parts.join(' '), topic: item.topic, sensitive: item.sensitive };
}

/** Короткое упоминание новости по инициативе персонажа. */
export function newsMention(item) {
  const lead = item.scope === 'city' ? 'Кстати, читала сегодня на «Фонтанке»' : `Кстати, видела новость (${item.source})`;
  return `${lead}: «${item.title}». ${item.sensitive ? 'Невесёлое, конечно.' : 'Хочешь, обсудим?'}`;
}

export function newsMoodImpact(item) {
  if (item.sensitive) return { dv: -0.12, de: 0.02, label: `тяжёлая новость: «${clipPhrase(item.title, 8)}…»` };
  if (['culture', 'animals', 'heritage'].includes(item.topic) && item.topic !== 'heritage') return { dv: 0.08, de: 0.05, label: `новость: «${clipPhrase(item.title, 8)}…»` };
  if (item.topic === 'heritage') return { dv: -0.03, de: 0.1, label: `новость о старом городе: «${clipPhrase(item.title, 8)}…»` };
  return { dv: 0, de: 0.03, label: `новость: «${clipPhrase(item.title, 8)}…»` };
}
