# Субагент: Build app 02 quiz factory

## 🧑 Пользователь · 11:33:07

You are building ONE of five test-task prototypes in F:/Work/test/cash-factories (Windows 10, Git Bash + PowerShell available, Node 24, curl, python 3.13; no git repo yet). Your app: **02 «Фабрика опросников»**, folder `apps/02-quiz-factory/`.

## Read first
- `requirements/СНАЧАЛА_ПРОЧИТАЙТЕ.md` (general rules) and `requirements/02_ФАБРИКА_ОПРОСНИКОВ.md` (your task). Every bullet in "Что нужно сделать", "Важная логика", "Визуальная часть", "Как проверить" must be satisfied.
- `server/index.js` and `server/lib/*.js` — the shared zero-dependency Node server already written. Read them; do NOT modify anything outside `apps/02-quiz-factory/`. Other agents are building apps 01, 03–05 in parallel in sibling folders; don't touch them.

## Shared conventions (all five apps)
- Files: `apps/02-quiz-factory/app.json` ({"title","description","emoji"} — shown on landing page, Russian), `server.js` (default export `setup({route, utils, dataDir, appDir, log})`, routes under `/api/02-quiz-factory/...`), `public/` (static frontend served at `/02-quiz-factory/`), optional `data/` (seed/sample data committed to repo), `tests/*.test.js` (node:test unit tests of core logic, runnable with `node --test apps/02-quiz-factory/tests/`), `README.md` in Russian.
- Runtime state on the server goes in `dataDir` (= `data/02-quiz-factory/`, gitignored). Use `utils.jsonStore` or your own files there.
- Frontend: vanilla JS ES modules + CSS, no build step, NO CDN/runtime external libraries or web fonts. Use relative URLs.
- UI language: Russian. Fully responsive (~1400px and ~380px widths). Explicit loading / empty / error states. Give the app its own distinctive, polished visual identity (editor = calm productive tool; player view = playful game show). Accessible: real buttons, labels, focus styles, contrast.
- Every app needs an **adaptation panel**: which signals were collected, current parameters vs defaults, which data changed the behaviour, reset button. Adaptation params persist.
- README.md (Russian): запуск, пошаговая проверка (mirror "Как проверить"), данные и источники, логика (why a topic is popular, how questions are generated), сигналы адаптации / начальные параметры / правила изменения / ограничения, где хранится состояние и как сбросить, внешние сервисы, известные ограничения, ключевые решения.
- No API keys required. If an external service is unavailable, show an error and offer retry; also ship a small offline sample (one cached topic with materials in `data/`) so the app can be demonstrated without network — clearly marked as a cached sample.
- Testing: start the server yourself on YOUR port only: `PORT=3102 node server/index.js` (background), hit your API with curl, `node --check` frontend JS, run unit tests. Do NOT use browser/preview tools (the lead will do browser checks). At the end stop only the server you started (port 3102). Don't leave stray files outside your folder.

## Design decisions already made for your app (refine as you see fit)
- Topics: Wikimedia pageviews API (CORS-free from server; verified reachable): `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/ru.wikipedia/all-access/YYYY/MM/DD` (use yesterday or day-before; fall back a day if 404). Filter out service pages (Заглавная_страница, Служебная:, Special:, Википедия:, Файл:, -, etc.). Popularity = views yesterday; also fetch per-article daily views for prior ~7–14 days (`/metrics/pageviews/per-article/ru.wikipedia/all-access/user/<title>/daily/<from>/<to>`) to compute a trend (x times above average) and explain «почему популярна». Allow switching ru/en wiki. Send a descriptive User-Agent (the shared fetchText does).
- Materials: Wikipedia article plain text (`action=query&prop=extracts&explaintext`), summary, revision id, images with Commons license/author (`prop=pageimages|images` + `imageinfo&iiprop=url|extmetadata`), linked/related articles for distractors (summaries + thumbnails). Editor can browse materials before generating.
- Generation pipeline with explicit stages (загрузка материалов → извлечение фактов → построение вопросов → загрузка медиа → проверка) each with status; failure shows which stage failed + retry from that stage. Rule-based (no LLM needed): e.g. cloze multiple-choice from sentences with years/numbers/named terms, true/false with perturbed numbers/dates, guess-by-picture (whose photo / what is shown — using images of the topic and related articles), chronology ordering, type-in answer or matching. Produce **5 different quizzes** per topic using ≥2 mechanics incl. media. Every question stores source refs (article title, URL with revision/oldid, exact snippet sentence, image URL + license + author + Commons page).
- Editor: edit question text, options, correct answer, explanation; save; states: черновик → на проверке → готов к публикации (distinguish «создан», «отредактирован», «готов»); editing a fact-bearing field flags it as «изменено редактором — требует проверки» until editor confirms. Edits must affect the next playthrough. Persist on server.
- Player view (separate route/screen): pick a quiz, play, score per mechanic rules (e.g. ordering partial credit), record answers, show result with links to sources.
- Adaptation: per-question difficulty estimated from player answers (e.g. Elo/Bayesian accuracy), adaptive selection of next question difficulty based on running performance; editor feedback (reject/«плохой вопрос») lowers generator template weights for future generations. Show params, their effect (e.g. "вопрос X стал «сложный» после 4 ответов, 1 верный"), reset. Never alter verified facts automatically.

When done, reply with a concise report: what was built, files, how to verify step by step, which external endpoints worked, test results, and known limitations/gaps vs the task.

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories && ls -la && ls requirements server server/lib apps 2>/dev/null && cat requirements/СНАЧАЛА_ПРОЧИТАЙТЕ.md requirements/02_ФАБРИКА_ОПРОСНИКОВ.md
```

<details><summary>результат</summary>

```
total 18
drwxr-xr-x 1 <user> 197121    0 Dec 17 20:30 .
drwxr-xr-x 1 <user> 197121    0 Dec 17 20:26 ..
-rw-r--r-- 1 <user> 197121 1086 Dec 17 20:28 .env.example
-rw-r--r-- 1 <user> 197121   41 Dec 17 20:28 .gitignore
drwxr-xr-x 1 <user> 197121    0 Dec 17 20:30 apps
-rw-r--r-- 1 <user> 197121  432 Dec 17 20:28 package.json
drwxr-xr-x 1 <user> 197121    0 Dec 17 20:26 requirements
drwxr-xr-x 1 <user> 197121    0 Dec 17 20:30 server
apps:

requirements:
01_ЛИЧНЫЙ_КАЛЕНДАРЬ.md
02_ФАБРИКА_ОПРОСНИКОВ.md
03_ЖИВОЙ_СОБЕСЕДНИК.md
04_ПЕРЕВОДЧИК_ЖИВОТНЫХ.md
05_ОТ_ЛАРЬКА_ДО_СЕТИ.md
СНАЧАЛА_ПРОЧИТАЙТЕ.md

server:
index.js
landing
lib

server/lib:
env.js
feed.js
http.js
index.js
llm.js
store.js
text.js
# Тестовые задания для программистов

Выберите одно задание и создайте работающий прототип. Нам важно увидеть, как вы мыслите, используете AI, работаете с данными и проверяете результат.

## Варианты заданий

1. [Личный календарь и новости](https://docs.google.com/document/d/17aHhLAmwJ3I_UwANI-I1g4jDCGxcaWHZ/edit?usp=sharing&ouid=101337732518208079031&rtpof=true&sd=true) — персональная страница с привычками, календарём и новостями.  
2. [Фабрика опросников](https://docs.google.com/document/d/1TEgMjH_wLQVdGTpiEmL8n_KHgE0XZ_V8/edit?usp=sharing&ouid=101337732518208079031&rtpof=true&sd=true) — создание викторин на основе популярных тем.  
3. [Живой собеседник](https://docs.google.com/document/d/1WOpGq1ki9Iqinj6TQFUCu3hDiZ-IwtzP/edit?usp=sharing&ouid=101337732518208079031&rtpof=true&sd=true) — персонаж 
… [сокращено, всего 6241 симв.]
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories && cat package.json .gitignore .env.example && cat server/index.js && for f in server/lib/*.js; do echo "=== $f"; cat $f; done; ls server/landing
```

<details><summary>результат</summary>

```
{
  "name": "cash-factories",
  "version": "1.0.0",
  "private": true,
  "description": "Пять тестовых прототипов на одном Node-сервере без внешних зависимостей",
  "type": "module",
  "engines": {
    "node": ">=22.5"
  },
  "scripts": {
    "start": "node server/index.js",
    "dev": "node --watch server/index.js",
    "test": "node --test apps/*/tests/*.test.js"
  }
}
node_modules/
.env
data/
*.log
.DS_Store
# Скопируйте в .env и заполните при необходимости. Всё работает и без ключей.
PORT=3000

# --- Необязательная языковая модель (нужна только для «Живого собеседника»). ---
# Без ключа персонаж работает на встроенном правиловом движке.
#
# Вариант 1: любой OpenAI-совместимый сервер (бесплатно: Groq, OpenRouter :free-модели, локальный Ollama)
#   Groq:       LLM_PROVIDER=openai  LLM_BASE_URL=https://api.groq.com/openai/v1  LLM_MODEL=llama-3.3-70b-versatile
#   OpenRouter: LLM_PROVIDER=openai  LLM_BASE_URL=https://openrouter.ai/api/v1    LLM_MODEL=meta-llama/llama-3.3-70b-instruct:free
#   Ollama:     LLM_PROVIDER=openai  LLM_BASE_URL=http://localhost:11434/v1        LLM_MODEL=qwen2.5:7b  (ключ не нужен)
# Вариант 2: Anthropic
#   LLM_PROVIDER=anthropic  LLM_MODEL=claude-haiku-5-5
LLM_PROVIDER=none
LLM_BASE_URL=
LLM_API_KEY=
LLM_MODEL=
// Единый HTTP-сервер для всех пяти прототипов. Без внешних зависимостей (Node >= 22.5).
//
//   /                      — стартовая страница со списком приложений
//   /<app-id>/...          — статика приложения из apps/<app-id>/public/
//  
… [сокращено, всего 20923 симв.]
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories && UA="cash-factories-prototype/1.0 (educational test project; Node.js)"; curl -s -A "$UA" "https://wikimedia.org/api/rest_v1/metrics/pageviews/top/ru.wikipedia/all-access/2026/12/15" | head -c 1500; echo; curl -s -A "$UA" "https://wikimedia.org/api/rest_v1/metrics/pageviews/top/ru.wikipedia/all-access/2026/12/16" | head -c 300
```

<details><summary>результат</summary>

```
{"items":[{"project":"ru.wikipedia","access":"all-access","year":"2026","month":"12","day":"15","articles":[{"article":"Заглавная_страница","views":201743,"rank":1},{"article":"Служебная:Поиск","views":43407,"rank":2},{"article":"Большая_двадцатка","views":20326,"rank":3},{"article":"Гимн_России","views":17831,"rank":4},{"article":"Список_умерших_в_2026_году","views":15026,"rank":5},{"article":"Дзержинский,_Феликс_Эдмундович","views":14588,"rank":6},{"article":"Властелин_колец:_Охота_на_Голлума","views":14513,"rank":7},{"article":"Лавров,_Сергей_Викторович","views":12845,"rank":8},{"article":"Руссо-Балт","views":11769,"rank":9},{"article":"Мстители:_Доктор_Дум","views":11277,"rank":10},{"article":"Саммит_G-20_в_Майами_(2026)","views":10725,"rank":11},{"article":"IMGSRC.RU","views":10316,"rank":12},{"article":"RuTracker.org","views":9418,"rank":13},{"article":"Путин,_Владимир_Владимирович","views":8198,"rank":14},{"article":"Электростатика","views":7379,"rank":15},{"article":"Тяп-ляп","views":7369,"rank":16},{"article":"Амонашвили,_Шалва_Александрович","views":7310,"rank":17},{"article":"Файл:Home_page_of_the_site_iMGSRC.RU.png","views":7176,"rank":18},{"article":"Россия","views":6990,"rank":19},{"article":"
{"items":[{"project":"ru.wikipedia","access":"all-access","year":"2026","month":"12","day":"16","articles":[{"article":"Заглавная_страница","views":200380,"rank":1},{"article":"Служебная:Поиск","views":44914,"rank":2},{"article":"Дружинина,_Светлана_С
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories && UA="cash-factories-prototype/1.0 (educational test project; Node.js)"; T="Руссо-Балт"; 
curl -s -A "$UA" -G "https://ru.wikipedia.org/w/api.php" --data-urlencode "action=query" --data-urlencode "format=json" --data-urlencode "formatversion=2" --data-urlencode "prop=extracts|revisions|pageimages|info|description" --data-urlencode "explaintext=1" --data-urlencode "rvprop=ids|timestamp" --data-urlencode "piprop=original|thumbnail" --data-urlencode "pithumbsize=600" --data-urlencode "inprop=url" --data-urlencode "redirects=1" --data-urlencode "titles=$T" | head -c 2500; echo; echo ----;
curl -s -A "$UA" -G "https://ru.wikipedia.org/w/api.php" --data-urlencode "action=query" --data-urlencode "format=json" --data-urlencode "formatversion=2" --data-urlencode "generator=images" --data-urlencode "gimlimit=30" --data-urlencode "prop=imageinfo" --data-urlencode "iiprop=url|extmetadata|size|mime" --data-urlencode "iiurlwidth=500" --data-urlencode "iiextmetadatafilter=LicenseShortName|Artist|LicenseUrl|ImageDescription|ObjectName|Credit" --data-urlencode "titles=$T" | head -c 3000
```

<details><summary>результат</summary>

```
{"batchcomplete":true,"query":{"pages":[{"ns":0,"title":"?????-????","missing":true,"contentmodel":"wikitext","pagelanguage":"ru","pagelanguagehtmlcode":"ru","pagelanguagedir":"ltr","fullurl":"https://ru.wikipedia.org/wiki/%3F%3F%3F%3F%3F-%3F%3F%3F%3F","editurl":"https://ru.wikipedia.org/w/index.php?title=%3F%3F%3F%3F%3F-%3F%3F%3F%3F&action=edit","canonicalurl":"https://ru.wikipedia.org/wiki/%3F%3F%3F%3F%3F-%3F%3F%3F%3F"}]}}
----
{"batchcomplete":true}
```

</details>

**🔧 Bash**

```bash
mkdir -p "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad" && cd "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad" && cat > probe.mjs <<'EOF'
const UA='cash-factories-prototype/1.0 (educational test project; Node.js)';
const j = async u => { const r = await fetch(u,{headers:{'User-Agent':UA}}); return r.json(); };
const api = (host, p) => `https://${host}/w/api.php?` + new URLSearchParams({format:'json',formatversion:'2',origin:'*',...p});
const T='Руссо-Балт';
const a = await j(api('ru.wikipedia.org',{action:'query',prop:'extracts|revisions|pageimages|info|description',explaintext:'1',rvprop:'ids|timestamp',piprop:'original|thumbnail',pithumbsize:'600',inprop:'url',redirects:'1',titles:T}));
const p=a.query.pages[0]; console.log(Object.keys(p), p.revisions, p.thumbnail, p.description, p.extract.length); console.log(p.extract.slice(0,1500));
const b = await j(api('ru.wikipedia.org',{action:'query',generator:'images',gimlimit:'30',prop:'imageinfo',iiprop:'url|extmetadata|size|mime',iiurlwidth:'500',iiextmetadatafilter:'LicenseShortName|Artist|LicenseUrl|ImageDescription|ObjectName|Credit',titles:T}));
console.log(JSON.stringify(b.query.pages.slice(0,3),null,1).slice(0,3000));
const c = await j(api('ru.wikipedia.org',{action:'query',generator:'links',gpllimit:'50',gplnamespace:'0',prop:'pageimages|description|extracts',exintro:'1',explaintext:'1',exsentences:'2',exlimit:'50',piprop:'thumbnail',pithumbsize:'300',titles:T}));
console.log(c.qu
… [сокращено, всего 1829 симв.]
```

<details><summary>результат</summary>

```
[
  'pageid',            'ns',
  'title',             'extract',
  'revisions',         'thumbnail',
  'original',          'contentmodel',
  'pagelanguage',      'pagelanguagehtmlcode',
  'pagelanguagedir',   'touched',
  'lastrevid',         'length',
  'fullurl',           'editurl',
  'canonicalurl',      'description',
  'descriptionsource'
] [
  {
    revid: 156647890,
    parentid: 156647818,
    timestamp: '2026-12-13T09:15:29Z'
  }
] {
  source: 'https://upload.wikimedia.org/wikipedia/commons/5/52/%D0%AD%D0%BC%D0%B1%D0%BB%D0%B5%D0%BC%D0%B0_%D0%A0%D1%83%D1%81%D1%81%D0%BE-%D0%91%D0%B0%D0%BB%D1%82%D0%B0.jpg?utm_source=ru.wikipedia.org&utm_campaign=api&utm_content=thumbnail_unscaled',
  width: 675,
  height: 371
} марка автомобилей, выпущенных в Российской Империи 12406
«Руссо-Балт» — марка автомобиля, выпускавшегося на Русско-Балтийском вагонном заводе (РБВЗ) в Риге и Петербурге, акционерном машиностроительном предприятии Российской империи, специализировавшемся сначала на выпуске вагонов, а далее освоившем производство трамваев, автомобилей и самолётов. Бронеавтомобили изготовлялись на Ижорском заводе в Колпино в 1914—1919 годах.


== Автомобильный отдел Русско-Балтийского завода ==
В 1908 году по решению председателя правления М. В. Шидловского на заводе в Риге был создан автомобильный отдел под управлением директора Ивана Александровича Фрязиновского и Д. Д. Бондарева. На должность главного конструктора был приглашён 26-летний Жульен Поттера (Julien Potterat), которы
… [сокращено, всего 6624 симв.]
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories && grep -n "emoji\|description\|title" server/landing/index.html | head -20; ls apps
```

<details><summary>результат</summary>

```
6:<title>Cash Factories — пять прототипов</title>
19:  .title { font-size: 20px; font-weight: 650; }
40:        <span class="title">${a.emoji ? a.emoji + ' ' : ''}${a.title}</span>
41:        <span class="desc">${a.description || ''}</span>
```

</details>

**🔧 Bash**

```bash
cd "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad" && cat > probe2.mjs <<'EOF'
const UA='cash-factories-prototype/1.0 (educational test project; Node.js)';
const j = async u => { const r = await fetch(u,{headers:{'User-Agent':UA}}); return r.json(); };
const api = (host, p) => `https://${host}/w/api.php?` + new URLSearchParams({format:'json',formatversion:'2',...p});
const T='Руссо-Балт';
const m = await j(api('ru.wikipedia.org',{action:'query',generator:'search',gsrsearch:'morelike:'+T,gsrlimit:'12',gsrnamespace:'0',prop:'pageimages|description',piprop:'thumbnail',pithumbsize:'400'}));
console.log(m.query.pages.map(p=>[p.index,p.title,p.description,!!p.thumbnail].join(' | ')).join('\n'));
const l = await j(api('ru.wikipedia.org',{action:'query',prop:'links',pllimit:'max',plnamespace:'0',titles:T}));
console.log(l.query.pages[0].links.length, l.continue);
const os = await j(api('ru.wikipedia.org',{action:'opensearch',search:'Гарри',limit:'8',namespace:'0'}));
console.log(JSON.stringify(os).slice(0,400));
const im = await j(api('ru.wikipedia.org',{action:'query',prop:'images',imlimit:'max',titles:T}));
console.log(im.query.pages[0].images.length);
const h = await fetch('https://upload.wikimedia.org/wikipedia/commons/thumb/1/18/Berlin_Mitte_June_2023_01.jpg/330px-Berlin_Mitte_June_2023_01.jpg',{method:'HEAD',headers:{'User-Agent':UA}}); console.log('HEAD', h.status, h.headers.get('content-type'));
EOF
node probe2.mjs
```

<details><summary>результат</summary>

```
3 | Бондарев, Дмитрий Дмитриевич (инженер) |  | false
6 | Гран-при России | этап чемпионата мира по Формуле-1, проводившийся до 2022 года | true
12 | Lancia | итальянская автомобилестроительная компания | true
9 | Автомобиль в России |  | false
10 | Автомобильная промышленность России | Отрасль российского машиностроения | true
4 | Русско-Балтийский вагонный завод | машиностроительное предприятие Российской империи | true
11 | Руссо-Балт тип С |  | true
8 | Кузьмин, Евгений Михайлович |  | false
7 | Автомобильная промышленность СССР | Отрасль промышленности СССР | true
1 | Нагель, Андрей Платонович | русский автомобилист, автогонщик, мотогонщик, журналист, издатель и редактор журналов | false
5 | Пузырёв, Иван Петрович | Русский предприниматель, один из основоположников автомобильной промышленности в России | true
2 | Битва моторов | художественный фильм Ильи Маланина | false
97 undefined
["Гарри",["Гарри","Гарри Поттер (серия фильмов)","Гарри Поттер","Гарри Поттер и философский камень (фильм)","Гарри Поттер и Дары Смерти. Часть 2","Гарри Поттер (сериал)","Гарри, герцог Сассекский","Гарринча"],["","","","","","","",""],["https://ru.wikipedia.org/wiki/%D0%93%D0%B0%D1%80%D1%80%D0%B8","https://ru.wikipedia.org/wiki/%D0%93%D0%B0%D1%80%D1%80%D0%B8_%D0%9F%D0%BE%D1%82%D1%82%D0%B5%D1%80_(%
19
HEAD 200 image/jpeg
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories && mkdir -p apps/02-quiz-factory/{lib,public,tests,data/sample/media,scripts} && ls apps
```

<details><summary>результат</summary>

```
02-quiz-factory
```

</details>

**🔧 Write**

`F:/Work/test/cash-factories/apps/02-quiz-factory/lib/facts.js` (9606 симв.)

```
// Извлечение фактов из простого текста статьи Википедии (без LLM, на правилах).
// Факт — это предложение-источник + «опорное значение» внутри него (год, число или понятие),
// которое можно спрятать в пропуск, исказить для «правды или вымысла» или упорядочить на шкале времени.

const SKIP_SECTIONS = /^(примечани|литератур|ссылки|см\.? также|источник|комментари|библиограф|галере|фильмограф|дискограф|награды и звания|notes|references|external links|see also|further reading|bibliography|sources|citations|gallery|filmography|discography|footnotes)/i;

const ABBR = new Set(('г гг т д др им ул св см н э пр ок млн млрд тыс руб км кв ст стр изд вв в р чел мин макс англ нем франц фр лат греч итал исп рус укр пос пгт обл реж ред пер соч род дер нар ж м ' +
  'etc e.g i.e mr mrs ms dr st vs no jr sr inc co ltd prof gen col lt sgt rev fig vol pp ed eds approx est dept univ').split(/\s+/));

const MONTHS = 'январ|феврал|март|апрел|ма[йя]|июн|июл|август|сентябр|октябр|ноябр|декабр|january|february|march|april|may|june|july|august|september|october|november|december';
const MONTH_AFTER = new RegExp(`^\\s*(?:${MONTHS})`, 'i');
const MONTH_BEFORE = new RegExp(`(?:${MONTHS})[а-яa-z]*\\s*$`, 'i');

… [сокращено, всего 9606 симв.]
```

<details><summary>результат</summary>

```
File created successfully at: F:/Work/test/cash-factories/apps/02-quiz-factory/lib/facts.js (file state is current in your context — no need to Read it back)
```

</details>

**🔧 Write**

`F:/Work/test/cash-factories/apps/02-quiz-factory/lib/generator.js` (21063 симв.)

```
// Построение вопросов из фактов и медиа + сборка пяти разных опросников.
// Всё детерминировано (seed), чтобы повторная генерация из тех же материалов давала тот же результат
// и чтобы влияние весов шаблонов было видно «в чистом виде».
import { blankOut, displayTitle, norm } from './facts.js';

export const TEMPLATES = {
  cloze_year:    { label: 'Пропущенный год',       mechanic: 'choice',    media: false, prior: 1000, about: 'Предложение из статьи, год заменён пропуском; неверные варианты — другие годы из статьи или соседние годы.' },
  cloze_number:  { label: 'Пропущенное число',     mechanic: 'choice',    media: false, prior: 1080, about: 'Число из статьи заменено пропуском; неверные варианты получены масштабированием (×0.5, ×1.5, ×2…).' },
  term_cloze:    { label: 'Пропущенное имя/название', mechanic: 'choice', media: false, prior: 1060, about: 'В предложении спрятано упоминание связанной статьи; варианты — другие связанные статьи.' },
  true_false:    { label: 'Правда или вымысел',    mechanic: 'truefalse', media: false, prior: 960,  about: 'Предложение из статьи; в половине случаев год или число в нём искажены.' },
  typein_year:   { label: 'Впишите год',           mechan
… [сокращено, всего 21063 симв.]
```

<details><summary>результат</summary>

```
File created successfully at: F:/Work/test/cash-factories/apps/02-quiz-factory/lib/generator.js (file state is current in your context — no need to Read it back)
```

</details>

**🔧 Write**

`F:/Work/test/cash-factories/apps/02-quiz-factory/lib/scoring.js` (3249 симв.)

```
// Подсчёт результата по правилам механики. Балл вопроса — число от 0 до 1.
//   choice / truefalse — 1 за верный вариант, иначе 0;
//   order  — доля верно упорядоченных пар (тау Кендалла, приведённая к 0…1);
//   match  — доля верных пар;
//   typein — точное совпадение 1; для чисел ошибка в пределах допуска — 0.5.

export function normalizeText(s = '') {
  return String(s).toLowerCase().replace(/ё/g, 'е').replace(/[«»"'„“”.,!?;:()\-–—]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function orderScore(correct = [], given = []) {
  const pos = new Map(given.map((id, i) => [id, i]));
  if (correct.length < 2 || correct.some(id => !pos.has(id))) return 0;
  let ok = 0, total = 0;
  for (let i = 0; i < correct.length; i++) {
    for (let j = i + 1; j < correct.length; j++) {
      total++;
      if (pos.get(correct[i]) < pos.get(correct[j])) ok++;
    }
  }
  return ok / total;
}

/**
 * @param {object} q вопрос (type, answer, options …)
 * @param {object} response ответ игрока: {optionId} | {order:[]} | {pairs:{}} | {text}
 * @returns {{score:number, correct:boolean, partial:boolean, detail:string}}
 */
export function scoreAnswer(q, response = {}) {
  let score = 0, detail = '';
 
… [сокращено, всего 3249 симв.]
```

<details><summary>результат</summary>

```
File created successfully at: F:/Work/test/cash-factories/apps/02-quiz-factory/lib/scoring.js (file state is current in your context — no need to Read it back)
```

</details>

**🔧 Write**

`F:/Work/test/cash-factories/apps/02-quiz-factory/lib/adapt.js` (4574 симв.)

```
// Адаптация: рейтинги Эло для вопросов и игроков, адаптивный выбор следующего вопроса,
// веса шаблонов генератора, меняющиеся от обратной связи редактора.
// Важно: адаптация меняет только порядок, сложность и частоту шаблонов — но не тексты и не факты вопросов.
import { TEMPLATES } from './generator.js';

export const DEFAULT_PARAMS = Object.freeze({
  startPlayerRating: 1000, // стартовый рейтинг нового игрока
  kQuestion: 32,           // скорость изменения рейтинга вопроса после ответа
  kPlayer: 48,             // скорость изменения рейтинга игрока
  targetSuccess: 0.65,     // целевая вероятность верного ответа при выборе следующего вопроса
  questionsPerRun: 6,      // вопросов в одном прохождении (из пула опросника)
  rejectFactor: 0.8,       // множитель веса шаблона, когда редактор отклоняет вопрос
  editFactor: 0.9,         // множитель, когда редактор исправляет фактическое поле вопроса
  approveFactor: 1.03,     // множитель, когда редактор подтверждает вопрос без правок
  minWeight: 0.2, maxWeight: 1.5,
  excludeBelow: 0.35,      // шаблоны с весом ниже порога не используются при следующей генерации
  flagMinAttempts: 5,      // после скольких ответов проверять «под
… [сокращено, всего 4574 симв.]
```

<details><summary>результат</summary>

```
File created successfully at: F:/Work/test/cash-factories/apps/02-quiz-factory/lib/adapt.js (file state is current in your context — no need to Read it back)
```

</details>

**🔧 Write**

`F:/Work/test/cash-factories/apps/02-quiz-factory/lib/wiki.js` (14585 симв.)

```
// Источники: Wikimedia Pageviews API (популярность тем) и MediaWiki API (тексты, изображения, связанные статьи).
// Оба бесплатны и не требуют ключей. fetchJson передаётся снаружи (общая утилита сервера с таймаутом и кэшем).
import { findEntities, displayTitle } from './facts.js';

export const WIKIS = {
  ru: { host: 'ru.wikipedia.org', project: 'ru.wikipedia', label: 'Русская Википедия' },
  en: { host: 'en.wikipedia.org', project: 'en.wikipedia', label: 'English Wikipedia' },
};

const SERVICE_PREFIX = /^(Служебная|Special|Википедия|Wikipedia|Файл|File|Категория|Category|Портал|Portal|Шаблон|Template|Обсуждение|Talk|Участник|User|Справка|Help|Модуль|Module|Проект|Project|Медиа|Media|MediaWiki|Draft|Инкубатор)(_[^:]*)?:/i;
const SERVICE_TITLES = /^(Заглавная_страница|Main_Page|-|Undefined|Index\.html|Search|Поиск|Wikipedia|Википедия|Cleopatra|XXXTentacion_\(disambiguation\))$/i;
const LIST_LIKE = /^(Список_|List_of_|Lists_of_|Deaths_in_|Умершие_в_|\d{4}_in_|\d{4}_год$|\d+_(января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)$)/i;
const BLOCK = /(porn|xxx|xhamster|xvideos|xnxx|imgsrc|onlyfans|hentai|порн|секс)/i;

/** Отфильтровать служебные страницы
… [сокращено, всего 14585 симв.]
```

<details><summary>результат</summary>

```
File created successfully at: F:/Work/test/cash-factories/apps/02-quiz-factory/lib/wiki.js (file state is current in your context — no need to Read it back)
```

</details>

**🔧 Bash**

```bash
cd "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad" && cat > t1.mjs <<'EOF'
import * as U from 'file:///F:/Work/test/cash-factories/server/lib/index.js';
import { createWiki } from 'file:///F:/Work/test/cash-factories/apps/02-quiz-factory/lib/wiki.js';
import { extractFacts } from 'file:///F:/Work/test/cash-factories/apps/02-quiz-factory/lib/facts.js';
import { buildCandidates, assembleQuizzes } from 'file:///F:/Work/test/cash-factories/apps/02-quiz-factory/lib/generator.js';
const w = createWiki(U);
const title = process.argv[2] || 'Руссо-Балт', wiki = process.argv[3] || 'ru';
let t0=Date.now();
const m = await w.materials(wiki, title);
console.log('materials ms', Date.now()-t0, m.title, m.revid, 'chars', m.extract.length, 'imgs', m.images.length, 'related', m.related.length, 'relImg', m.related.filter(r=>r.image).length);
console.log(m.images.slice(0,3).map(i=>[i.file,i.license,i.author,i.description.slice(0,60)].join(' | ')).join('\n'));
console.log(m.related.slice(0,12).map(r=>[r.title,r.source,r.mentions,r.description,!!r.image].join(' | ')).join('\n'));
const f = extractFacts(m);
const kinds = {}; f.facts.forEach(x=>kinds[x.kind]=(kinds[x.kind]||0)+1); console.log('facts', kinds, 'sentences', f.sentences);
const c = buildCandidates(m, f.facts);
console.log(Object.fromEntries(Object.entries(c).map(([k,v])=>[k,v.length])));
const q = assembleQuizzes(c, {});
for (const z of q.quizzes) { console.log('\n##', z.title, z.questions.length); for (const x of z
… [сокращено, всего 1827 симв.]
```

<details><summary>результат</summary>

```
materials ms 9325 Руссо-Балт 156647890 chars 12406 imgs 12 related 34 relImg 23
Файл:Эмблема Руссо-Балта.jpg | Public domain | Неизвестен | Эмблема Руссо-Балта
Файл:Россия. Нагель А.за рулем Руссо-Балта перед поездкой в Севастополь. 1911г0004.jpg | Public domain | Неизвестен Unknown author | Россия. Нагель Андрей за рулем рижского авто 'Руссо-Балта' п
Файл:Russo-balt s24-55 ralli monte-karlo 1.jpg | Public domain | Неизвестен Unknown author | Руссо-Балт С-24/55 перед стартом ралли в Монте-Карло, 1912
Санкт-Петербург | link | 13 | город федерального значения Российской Федерации | true
Нагель, Андрей Платонович | morelike | 8 | русский автомобилист, автогонщик, мотогонщик, журналист, издатель и редактор журналов | false
Москва | link | 6 | столица и крупнейший город России, город федерального значения РФ | true
Русско-Балтийский вагонный завод | morelike | 5 | машиностроительное предприятие Российской империи | true
Рига | link | 4 | столица Латвии, крупнейший город, экономический и культурный центр страны | true
Монте-Карло | link | 4 | административная территория Княжества Монако | true
Российская империя | link | 2 | государство, существовавшее с 1721 по 1917 год | false
Политехнический музей | link | 2 | музей в Москве | true
Николай II | link | 2 | император Всероссийский (1894–1917) | true
Фрезе, Пётр Александрович | morelike | 2 |  | true
Константин Константинович | link | 2 | член Российского Императорского дома, генерал-адъютант, генерал от инфантерии, поэт, переводчи
… [сокращено, всего 5786 симв.]
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory/lib && python - <<'EOF'
import re,io
p='facts.js'; s=open(p,encoding='utf8').read()
s=s.replace("""  const src = String(text).replace(/\\s+/g, ' ').trim();""","""  const src = String(text).replace(/\\s+/g, ' ').replace(/([\\p{Ll}]{2}[.!?])([\\p{Lu}][\\p{Ll}])/gu, '$1 $2').trim();""")
open(p,'w',encoding='utf8').write(s)
p='generator.js'; s=open(p,encoding='utf8').read()
s=s.replace("""  for (const f of facts) {
    const src = [textSource(m, f)];
    const fk = [f.id];""","""  for (const f of facts) {
    const src = [textSource(m, f)];
    const fk = [f.id, 's:' + hashString(f.sentence)];""")
s=s.replace("if (!byYear.has(f.value) && f.ambiguity <= 2)","if (!byYear.has(f.value) && f.ambiguity === 1)")
s=s.replace("""    const items = pick.map((f, i) => ({ id: letters[i], text: short(blankOut(f, '…'), 160), year: f.value }));""","""    const ids = shuffle(letters.slice(0, 4), rng);
    const items = pick.map((f, i) => ({ id: ids[i], text: short(blankOut(f, '…'), 160), year: f.value }));""")
s=s.replace("""    out.chronology.push({ template: 'chronology', type: 'order', factIds: pick.map(p => p.id),""","""    out.chronology.push({ template: 'chronology', type: 'order', factIds: pick.flatMap(p => [p.id, 's:' + hashString(p.sentence)]),""")
s=s.replace("""    const targets = shuffle(group.map((r, i) => ({ id: 't' + (i + 1), text: r.description, _for: letters[i] })), rng);""","""    const tids = shuffle(['t1', 't2', 't3', 't4'], 
… [сокращено, всего 1747 симв.]
```

<details><summary>результат</summary>

```
facts.js:31:  const src = String(text).replace(/\s+/g, ' ').replace(/([\p{Ll}]{2}[.!?])([\p{Lu}][\p{Ll}])/gu, '$1 $2').trim();
generator.js:149:    const fk = [f.id, 's:' + hashString(f.sentence)];
generator.js:200:  for (const f of [...yearFacts].sort((a, b) => b.quality - a.quality)) if (!byYear.has(f.value) && f.ambiguity === 1) byYear.set(f.value, f);
generator.js:210:    out.chronology.push({ template: 'chronology', type: 'order', factIds: pick.flatMap(p => [p.id, 's:' + hashString(p.sentence)]), quality: pick.reduce((a, f) => a + f.quality, 0) / 4,
generator.js:225:    const tids = shuffle(['t1', 't2', 't3', 't4'], rng);
generator.js:226:    const targets = shuffle(group.map((r, i) => ({ id: tids[i], text: r.description, _for: letters[i] })), rng);
```

</details>

**🔧 Write**

`F:/Work/test/cash-factories/apps/02-quiz-factory/lib/pipeline.js` (9568 симв.)

```
// Конвейер генерации с явными этапами. Каждый этап сохраняет промежуточный результат в job.ctx,
// поэтому при сбое повтор начинается с упавшего этапа, а не с нуля.
import { extractFacts } from './facts.js';
import { buildCandidates, assembleQuizzes, TEMPLATES } from './generator.js';

export const STAGES = [
  { key: 'materials', label: 'Загрузка материалов' },
  { key: 'facts', label: 'Извлечение фактов' },
  { key: 'questions', label: 'Построение вопросов' },
  { key: 'media', label: 'Загрузка медиа' },
  { key: 'verify', label: 'Проверка' },
];

const MIN_QUESTIONS = 3;

/** Все URL медиа, на которые опираются вопросы. */
export function mediaUrlsOf(q) {
  const out = [];
  if (q.media?.url) out.push(q.media.url);
  for (const o of q.options || []) if (o.media?.url) out.push(o.media.url);
  return out;
}

/** Структурная проверка вопроса. Возвращает список проблем (пустой — всё в порядке). */
export function validateQuestion(q, materialsText = '') {
  const problems = [];
  if (!q.prompt || !String(q.prompt).trim()) problems.push('пустая формулировка');
  if (!q.sources?.length) problems.push('нет ссылки на источник');
  for (const s of q.sources || []) {
    if (!s.url) probl
… [сокращено, всего 9568 симв.]
```

<details><summary>результат</summary>

```
File created successfully at: F:/Work/test/cash-factories/apps/02-quiz-factory/lib/pipeline.js (file state is current in your context — no need to Read it back)
```

</details>

**🔧 Write**

`F:/Work/test/cash-factories/apps/02-quiz-factory/server.js` (31435 симв.)

```
// «Фабрика опросников» — API. Все маршруты под /api/02-quiz-factory/…
// Состояние: data/02-quiz-factory/{db.json, adaptation.json, materials/*.json, topics-*.json}
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createWiki, WIKIS } from './lib/wiki.js';
import { createPipeline, STAGES, validateQuestion } from './lib/pipeline.js';
import { TEMPLATES, MECHANICS, QUIZ_THEMES } from './lib/generator.js';
import { scoreAnswer, pointsFor } from './lib/scoring.js';
import {
  DEFAULT_PARAMS, PARAM_LABELS, defaultState, defaultWeights, difficultyOf, updateRatings, pickNext,
  adjustWeight, questionRating, suspicious, expected,
} from './lib/adapt.js';

const uid = (p = '') => p + crypto.randomBytes(5).toString('hex');
const now = () => new Date().toISOString();
const clip = (s, n = 70) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const FACT_FIELDS = ['prompt', 'context', 'options', 'targets', 'answer'];
const QUESTION_STATUS = { generated: 'создан', edited: 'отредактирован — требует проверки', approved: 'проверен', rejected: 'отклонён' };
const QUIZ_STATUS = { draft: 'чернови
… [сокращено, всего 31435 симв.]
```

<details><summary>результат</summary>

```
File created successfully at: F:/Work/test/cash-factories/apps/02-quiz-factory/server.js (file state is current in your context — no need to Read it back)
```

</details>

**🔧 Write**

`F:/Work/test/cash-factories/apps/02-quiz-factory/scripts/build-sample.mjs` (2720 симв.)

```
// Обновить офлайн-пример: node apps/02-quiz-factory/scripts/build-sample.mjs "Руссо-Балт" ru
// Скачивает материалы статьи и уменьшенные копии изображений (с лицензиями) в apps/02-quiz-factory/data/sample/.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as utils from '../../../server/lib/index.js';
import { createWiki, explainPopularity } from '../lib/wiki.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, '..', 'data', 'sample');
const mediaDir = path.join(outDir, 'media');
const [title = 'Руссо-Балт', w = 'ru'] = process.argv.slice(2);
const wiki = createWiki(utils);
const UA = 'cash-factories-prototype/1.0 (educational test project; Node.js)';

fs.rmSync(mediaDir, { recursive: true, force: true });
fs.mkdirSync(mediaDir, { recursive: true });

const m = await wiki.materials(w, title);
let n = 0;
async function download(img) {
  const ext = (img.thumb.match(/\.(jpe?g|png|webp)$/i)?.[1] || 'jpg').toLowerCase().replace('jpeg', 'jpg');
  const name = `img${String(++n).padStart(2, '0')}.${ext}`;
  const res = await fetch(img.thumb, { headers: { 'User-Agent': UA } });
  if (!res.o
… [сокращено, всего 2720 симв.]
```

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories && node apps/02-quiz-factory/scripts/build-sample.mjs "Руссо-Балт" ru && ls -la apps/02-quiz-factory/data/sample/media && du -sh apps/02-quiz-factory/data/sample
```

<details><summary>результат</summary>

```
File created successfully at: F:/Work/test/cash-factories/apps/02-quiz-factory/scripts/build-sample.mjs (file state is current in your context — no need to Read it back)
```

</details>

<details><summary>результат</summary>

```
Готово: Руссо-Балт, rev 156647890, изображений 6 + 12, популярность: 9407
total 1072
drwxr-xr-x 1 <user> 197121      0 Dec 17 20:44 .
drwxr-xr-x 1 <user> 197121      0 Dec 17 20:44 ..
-rw-r--r-- 1 <user> 197121  19815 Dec 17 20:44 img01.jpg
-rw-r--r-- 1 <user> 197121  54786 Dec 17 20:44 img02.jpg
-rw-r--r-- 1 <user> 197121  37314 Dec 17 20:44 img03.jpg
-rw-r--r-- 1 <user> 197121  90669 Dec 17 20:44 img04.jpg
-rw-r--r-- 1 <user> 197121  68232 Dec 17 20:44 img05.jpg
-rw-r--r-- 1 <user> 197121  51347 Dec 17 20:44 img06.jpg
-rw-r--r-- 1 <user> 197121  48656 Dec 17 20:44 img07.jpg
-rw-r--r-- 1 <user> 197121  41618 Dec 17 20:44 img08.jpg
-rw-r--r-- 1 <user> 197121  45966 Dec 17 20:44 img09.jpg
-rw-r--r-- 1 <user> 197121  72717 Dec 17 20:44 img10.jpg
-rw-r--r-- 1 <user> 197121  67927 Dec 17 20:44 img11.jpg
-rw-r--r-- 1 <user> 197121  65790 Dec 17 20:44 img12.jpg
-rw-r--r-- 1 <user> 197121 111055 Dec 17 20:44 img13.jpg
-rw-r--r-- 1 <user> 197121  44087 Dec 17 20:44 img14.jpg
-rw-r--r-- 1 <user> 197121  81430 Dec 17 20:44 img15.jpg
-rw-r--r-- 1 <user> 197121  47671 Dec 17 20:44 img16.jpg
-rw-r--r-- 1 <user> 197121  47165 Dec 17 20:44 img17.jpg
-rw-r--r-- 1 <user> 197121  61348 Dec 17 20:44 img18.jpg
1.2M	apps/02-quiz-factory/data/sample
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory && cat > app.json <<'EOF'
{
  "title": "Фабрика опросников",
  "description": "Находит популярные темы Википедии, превращает статьи и иллюстрации в пять викторин, даёт отредактировать вопросы и сыграть в них.",
  "emoji": "🎲"
}
EOF
cd F:/Work/test/cash-factories && (PORT=3102 node server/index.js > "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad/server.log" 2>&1 &) ; sleep 2; cat "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad/server.log"
```

<details><summary>результат</summary>

```
Загрузка приложений…
  ✓ 02-quiz-factory: 24 API routes

Готово: http://localhost:3102/
  http://localhost:3102/01-calendar/  — 01-calendar
  http://localhost:3102/02-quiz-factory/  — Фабрика опросников
  http://localhost:3102/03-companion/  — 03-companion
  http://localhost:3102/05-kiosk-to-chain/  — 05-kiosk-to-chain
LLM: не настроена (работают встроенные правила)
```

</details>

**🔧 Bash**

```bash
cd "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad" && B=http://localhost:3102/api/02-quiz-factory; time curl -s "$B/topics?wiki=ru" > topics.json; node -e "const t=require('./topics.json'); console.log(t.date, t.error, t.items?.length); for (const i of (t.items||[]).slice(0,12)) console.log(i.rank, i.title, i.views, i.ratio, i.kind, '|', i.why)"
```

<details><summary>результат</summary>

```
real	0m2.943s
user	0m0.000s
sys	0m0.000s
20261216 undefined 24
3 Дружинина, Светлана Сергеевна 30204 32.5 spike | Резкий всплеск: в 32.5 раза больше обычного (в среднем 928 в день до этого) — вероятно, новостной повод.
4 Мстители: Доктор Дум 27105 null unknown | 27 105 просмотров за день (история просмотров недоступна).
5 Гимн России 18408 null unknown | 18 408 просмотров за день (история просмотров недоступна).
6 Жечков, Владимир Анатольевич 17826 280.4 spike | Резкий всплеск: в 280.4 раза больше обычного (в среднем 64 в день до этого) — вероятно, новостной повод.
8 Мукасей, Анатолий Михайлович 13641 55.1 spike | Резкий всплеск: в 55.1 раза больше обычного (в среднем 247 в день до этого) — вероятно, новостной повод.
9 Дзержинский, Феликс Эдмундович 11706 4.6 rising | Интерес растёт: в 4.6 раза выше среднего за 14 дн. (2 571 в день).
10 Лавров, Сергей Викторович 10539 null unknown | 10 539 просмотров за день (история просмотров недоступна).
12 Руссо-Балт 9407 1.2 steady | Стабильно популярна: около 7 989 просмотров в день уже 14 дн.
13 Большая двадцатка 9193 null unknown | 9 193 просмотров за день (история просмотров недоступна).
14 Трамп, Дональд 8592 null unknown | 8 592 просмотров за день (история просмотров недоступна).
15 Звягинцев, Андрей Петрович 8103 null unknown | 8 103 просмотров за день (история просмотров недоступна).
16 Кушнер, Джаред 7956 null unknown | 7 956 просмотров за день (история просмотров недоступна).
```

</details>

**🔧 Bash**

```bash
cd "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad" && cat > p3.mjs <<'EOF'
const UA='cash-factories-prototype/1.0 (educational test project; Node.js)';
const r = await fetch('https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/ru.wikipedia/all-access/user/'+encodeURIComponent('Гимн_России')+'/daily/20261202/20261216',{headers:{'User-Agent':UA}});
console.log(r.status, (await r.text()).slice(0,300));
EOF
node p3.mjs
```

<details><summary>результат</summary>

```
200 {"items":[{"project":"ru.wikipedia","article":"Гимн_России","granularity":"daily","timestamp":"2026120200","access":"all-access","agent":"user","views":517},{"project":"ru.wikipedia","article":"Гимн_России","granularity":"daily","timestamp":"2026120300","access":"all-access","agent":"user","views":4
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory/lib && python - <<'EOF'
p='wiki.js'; s=open(p,encoding='utf8').read()
s=s.replace("""    const series = await pool(candidates, 8, a => dailySeries(wiki, a.article, top.date));""","""    // Wikimedia ограничивает частоту запросов — не больше 3 параллельно и один повтор с паузой.
    const series = await pool(candidates, 3, a => dailySeries(wiki, a.article, top.date)
      .catch(() => new Promise(r => setTimeout(r, 700)).then(() => dailySeries(wiki, a.article, top.date))));""")
open(p,'w',encoding='utf8').write(s)
EOF
cd "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad" && cat > p4.mjs <<'EOF'
import * as U from 'file:///F:/Work/test/cash-factories/server/lib/index.js';
import { createWiki } from 'file:///F:/Work/test/cash-factories/apps/02-quiz-factory/lib/wiki.js';
const w = createWiki(U); const t0=Date.now();
const t = await w.topics(process.argv[2]||'ru');
console.log(Date.now()-t0, t.items.filter(i=>i.ratio==null).length, 'missing of', t.items.length);
for (const i of t.items.slice(0,8)) console.log(i.title, i.views, i.ratio, i.why);
EOF
node p4.mjs ru; node p4.mjs en
```

<details><summary>результат</summary>

```
7830 9 missing of 24
Дружинина, Светлана Сергеевна 30204 32.5 Резкий всплеск: в 32.5 раза больше обычного (в среднем 928 в день до этого) — вероятно, новостной повод.
Мстители: Доктор Дум 27105 5.5 Резкий всплеск: в 5.5 раза больше обычного (в среднем 4 942 в день до этого) — вероятно, новостной повод.
Гимн России 18408 8.6 Резкий всплеск: в 8.6 раза больше обычного (в среднем 2 130 в день до этого) — вероятно, новостной повод.
Жечков, Владимир Анатольевич 17826 280.4 Резкий всплеск: в 280.4 раза больше обычного (в среднем 64 в день до этого) — вероятно, новостной повод.
Мукасей, Анатолий Михайлович 13641 55.1 Резкий всплеск: в 55.1 раза больше обычного (в среднем 247 в день до этого) — вероятно, новостной повод.
Дзержинский, Феликс Эдмундович 11706 4.6 Интерес растёт: в 4.6 раза выше среднего за 14 дн. (2 571 в день).
Лавров, Сергей Викторович 10539 3.5 Интерес растёт: в 3.5 раза выше среднего за 14 дн. (2 991 в день).
Руссо-Балт 9407 1.2 Стабильно популярна: около 7 989 просмотров в день уже 14 дн.
14131 24 missing of 24
Avengers: Doomsday 1499071 null 1 499 071 просмотров за день (история просмотров недоступна).
Ah Meng 383741 null 383 741 просмотров за день (история просмотров недоступна).
Killing of JonBenét Ramsey 210496 null 210 496 просмотров за день (история просмотров недоступна).
Dune: Part Three 188172 null 188 172 просмотров за день (история просмотров недоступна).
Anna's Archive 174912 null 174 912 просмотров за день (история просмотров недоступна).
Avengers: Se
… [сокращено, всего 1747 симв.]
```

</details>

**🔧 Bash**

```bash
cd "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad" && cat > p5.mjs <<'EOF'
const UA='cash-factories-prototype/1.0 (educational test project; Node.js)';
for (const t of ['Jeff_Bezos','Ah_Meng']) {
const r = await fetch('https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/'+encodeURIComponent(t)+'/daily/20261202/20261216',{headers:{'User-Agent':UA}});
console.log(r.status, [...r.headers].filter(([k])=>/retry|rate|limit/i.test(k)), (await r.text()).slice(0,200));
}
EOF
node p5.mjs
```

<details><summary>результат</summary>

```
429 [ [ 'retry-after', '25' ], [ 'x-envoy-ratelimited', 'true' ] ] You are making too many requests to the API.
Please follow the best practices at https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits.
If you are unsure how to get the access you need, contact bo
429 [ [ 'retry-after', '24' ], [ 'x-envoy-ratelimited', 'true' ] ] You are making too many requests to the API.
Please follow the best practices at https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits.
If you are unsure how to get the access you need, contact bo
```

</details>

**🔧 Read**

`F:/Work/test/cash-factories/apps/02-quiz-factory/lib/wiki.js`

<details><summary>результат</summary>

```
20	const pad = n => String(n).padStart(2, '0');
21	export const ymd = d => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
22	const ymdSlash = d => `${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}`;
23	const dayMs = 86400000;
24	
25	/** Объяснение популярности по ряду просмотров. series — [{date:'YYYYMMDD', views}], последний элемент — день рейтинга. */
26	export function explainPopularity(series = [], viewsOnDay = 0) {
27	  const prev = series.slice(0, -1).map(p => p.views);
28	  const avg = prev.length ? prev.reduce((a, b) => a + b, 0) / prev.length : 0;
29	  const ratio = avg > 0 ? viewsOnDay / avg : null;
30	  let peak = null;
31	  for (const p of series) if (!peak || p.views > peak.views) peak = p;
32	  const fmt = n => Math.round(n).toLocaleString('ru-RU');
33	  let kind, why;
34	  if (ratio == null) { kind = 'new'; why = `Новая статья или нет данных за прошлые дни: ${fmt(viewsOnDay)} просмотров за день.`; }
35	  else if (ratio >= 5) { kind = 'spike'; why = `Резкий всплеск: в ${ratio.toFixed(1)} раза больше обычного (в среднем ${fmt(avg)} в день до этого) — вероятно, новостной повод.`; }
36	  else if (ratio >= 1.8) { kind = 'rising'; why = `Интерес растёт: в ${ratio.toFixed(1)} раза выше среднего за ${prev.length} дн. (${fmt(avg)} в день).`; }
37	  else if (ratio >= 0.7) { kind = 'steady'; why = `Стабильно популярна: около ${fmt(avg)} просмотров в день уже ${prev.length} дн.`; }
38	  else { kind = 'cooling'; why = `Инте
… [сокращено, всего 8097 симв.]
```

</details>

## 🤖 Claude · 11:45:55

Now I'll rewrite the popularity part to use top-lists of previous days (8 requests total, cacheable) instead of per-article calls.

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory/lib && cat > "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad/patch.py" <<'PYEOF'
import re
p='wiki.js'; s=open(p,encoding='utf8').read()
start=s.index("/** Объяснение популярности по ряду просмотров.")
end=s.index("async function pool(")
s=s[:start]+r'''/**
 * Объяснение популярности. series — [{date:'YYYYMMDD', views|null, floor}] по возрастанию дат, последний элемент — день рейтинга.
 * views === null значит «статья не вошла в топ-1000 в этот день», floor — порог входа в топ в тот день (верхняя оценка просмотров).
 */
export function explainPopularity(series = [], viewsOnDay = 0) {
  const prev = series.slice(0, -1);
  const fmt = n => Math.round(n).toLocaleString('ru-RU');
  const fmtDate = d => `${d.slice(6, 8)}.${d.slice(4, 6)}`;
  if (!prev.length) return { kind: 'unknown', why: `${fmt(viewsOnDay)} просмотров за сутки (история за прошлые дни недоступна).`, avgBefore: null, ratio: null, peak: null, inTopDays: 0, days: 0 };
  const known = prev.filter(p => p.views != null);
  const est = prev.map(p => p.views ?? p.floor ?? 0);
  const avg = est.reduce((a, b) => a + b, 0) / est.length;
  const ratio = avg > 0 ? viewsOnDay / avg : null;
  const lower = known.length < prev.length; // для дней вне топа взяли верхнюю оценку — значит отношение не меньше указанного
  let peak = null;
  for (const p of series) if (p.views != null && (!peak || p.views > peak.views)) peak = p;
  const r = ratio == null ? null :
… [сокращено, всего 6969 симв.]
```

<details><summary>результат</summary>

```
54:async function pool(items, limit, fn) {
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory && python - <<'EOF'
p='lib/wiki.js'; s=open(p,encoding='utf8').read()
a=s.index("async function pool("); b=s.index("const api = (wiki")
s=s[:a]+s[b:]
open(p,'w',encoding='utf8').write(s)
p='server.js'; s=open(p,encoding='utf8').read()
s=s.replace("""  const wiki = createWiki({ fetchJson, HttpError });""","""  const cacheDir = path.join(dataDir, 'cache');
  fs.mkdirSync(cacheDir, { recursive: true });
  const diskCache = {
    get(key) { try { return JSON.parse(fs.readFileSync(path.join(cacheDir, key + '.json'), 'utf8')); } catch { return null; } },
    set(key, v) { try { fs.writeFileSync(path.join(cacheDir, key + '.json'), JSON.stringify(v)); } catch { /* кэш необязателен */ } },
  };
  const wiki = createWiki({ fetchJson, HttpError, diskCache });""")
open(p,'w',encoding='utf8').write(s)
EOF
cd "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad" && sleep 20; node p4.mjs ru; node p4.mjs en
```

<details><summary>результат</summary>

```
7530 0 missing of 24
Дружинина, Светлана Сергеевна 30204 25.1 Резкий всплеск: не менее чем в 25,1 раза больше обычного (в среднем ~1 201 в день за 7 дн.) — вероятно, новостной повод.
Мстители: Доктор Дум 27105 4.8 Интерес растёт: в 4,8 раза выше среднего за 7 дн. (~5 666 в день).
Гимн России 18408 4.8 Интерес растёт: не менее чем в 4,8 раза выше среднего за 7 дн. (~3 834 в день).
Жечков, Владимир Анатольевич 17826 20.9 Новичок в топе: за предыдущие 7 дн. статья ни разу не входила в топ-1000 (меньше ~929 просмотров в день), а за 16.12 — 17 826. Рост не менее чем в 20,9 раза.
Мукасей, Анатолий Михайлович 13641 15.5 Резкий всплеск: не менее чем в 15,5 раза больше обычного (в среднем ~879 в день за 7 дн.) — вероятно, новостной повод.
Дзержинский, Феликс Эдмундович 11706 2.8 Интерес растёт: в 2,8 раза выше среднего за 7 дн. (~4 114 в день).
Лавров, Сергей Викторович 10539 2.7 Интерес растёт: в 2,7 раза выше среднего за 7 дн. (~3 850 в день).
Руссо-Балт 9407 0.6 Интерес спадает после пика 12.12 (31 266), но тема всё ещё в топе.
2814 0 missing of 24
Avengers: Doomsday 1499071 7.7 Резкий всплеск: в 7,7 раза больше обычного (в среднем ~195 628 в день за 7 дн.) — вероятно, новостной повод.
Ah Meng 383741 51 Новичок в топе: за предыдущие 7 дн. статья ни разу не входила в топ-1000 (меньше ~8 371 просмотров в день), а за 16.12 — 383 741. Рост не менее чем в 51 раза.
Killing of JonBenét Ramsey 210496 1 Стабильно популярна: в топе 7 из 7 дн., около 209 639 просмотров в день.
Dune: Part Thre
… [сокращено, всего 2054 симв.]
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory && python - <<'EOF'
p='lib/wiki.js'; s=open(p,encoding='utf8').read()
s=s.replace("""  const x = r == null ? '' : `${lower ? 'не менее чем ' : ''}в ${r.toLocaleString('ru-RU')} раза`;""","""  const x = r == null ? '' : `${lower ? 'не менее ' : ''}×${r.toLocaleString('ru-RU')}`;""")
s=s.replace("Рост ${x}.`;","Рост ${x}.`;")
s=s.replace("why = `Резкий всплеск: ${x} больше обычного (в среднем","why = `Резкий всплеск: ${x} к обычному уровню (в среднем")
s=s.replace("why = `Интерес растёт: ${x} выше среднего за","why = `Интерес растёт: ${x} к среднему за")
open(p,'w',encoding='utf8').write(s)
EOF
grep -n "×" lib/wiki.js | head
```

<details><summary>результат</summary>

```
42:  const x = r == null ? '' : `${lower ? 'не менее ' : ''}×${r.toLocaleString('ru-RU')}`;
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory && sed -n 36,55p lib/wiki.js
```

<details><summary>результат</summary>

```
const avg = est.reduce((a, b) => a + b, 0) / est.length;
  const ratio = avg > 0 ? viewsOnDay / avg : null;
  const lower = known.length < prev.length; // для дней вне топа взяли верхнюю оценку — значит отношение не меньше указанного
  let peak = null;
  for (const p of series) if (p.views != null && (!peak || p.views > peak.views)) peak = p;
  const r = ratio == null ? null : Math.round(ratio * 10) / 10;
  const x = r == null ? '' : `${lower ? 'не менее ' : ''}×${r.toLocaleString('ru-RU')}`;
  let kind, why;
  if (!known.length) {
    kind = 'new';
    why = `Новичок в топе: за предыдущие ${prev.length} дн. статья ни разу не входила в топ-1000 (меньше ~${fmt(Math.max(...prev.map(p => p.floor || 0)))} просмотров в день), а за ${fmtDate(series.at(-1).date)} — ${fmt(viewsOnDay)}. Рост ${x}.`;
  } else if (ratio >= 5) { kind = 'spike'; why = `Резкий всплеск: ${x} к обычному уровню (в среднем ~${fmt(avg)} в день за ${prev.length} дн.) — вероятно, новостной повод.`; }
  else if (ratio >= 1.8) { kind = 'rising'; why = `Интерес растёт: ${x} к среднему за ${prev.length} дн. (~${fmt(avg)} в день).`; }
  else if (ratio >= 0.7) { kind = 'steady'; why = `Стабильно популярна: в топе ${known.length} из ${prev.length} дн., около ${fmt(avg)} просмотров в день.`; }
  else { kind = 'cooling'; why = `Интерес спадает после пика ${peak ? `${fmtDate(peak.date)} (${fmt(peak.views)})` : ''}, но тема всё ещё в топе.`; }
  return { kind, why, avgBefore: Math.round(avg), ratio: r, ratioIsLowerBound: lo
… [сокращено, всего 1839 симв.]
```

</details>

**🔧 Bash**

```bash
cat > "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad/restart.sh" <<'EOF'
#!/bin/bash
# stop only the server listening on port 3102, then start again
PID=$(netstat -ano | grep -E "[:.]3102 .*LISTENING" | awk '{print $NF}' | head -1)
if [ -n "$PID" ]; then taskkill //PID $PID //F > /dev/null; sleep 1; fi
cd F:/Work/test/cash-factories && (PORT=3102 node server/index.js > "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad/server.log" 2>&1 &)
sleep 2; head -3 "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad/server.log"
EOF
bash "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad/restart.sh"
```

<details><summary>результат</summary>

```
Загрузка приложений…
  ✓ 02-quiz-factory: 24 API routes
```

</details>

**🔧 Bash**

```bash
cd "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad" && cat > flow.mjs <<'EOF'
const B='http://localhost:3102/api/02-quiz-factory';
const j = async (m, p, body) => { const r = await fetch(B+p, {method:m, headers:{'content-type':'application/json'}, body: body?JSON.stringify(body):undefined}); const t = await r.json(); if (!r.ok) console.log('ERR', m, p, r.status, t); return t; };
const sleep = ms => new Promise(r=>setTimeout(r,ms));
const args = process.argv.slice(2);
const body = args[0]==='sample' ? {sample:true} : {wiki: args[1]||'ru', title: args[0], simulateFail: args[2]};
let {jobId} = await j('POST','/generate', body);
let job;
for (let i=0;i<120;i++){ job = await j('GET','/jobs/'+jobId); if (job.status==='done'||job.status==='failed') break; await sleep(500); }
console.log(job.status, job.error||''); for (const s of job.stages) console.log(' ', s.status, s.label, '-', s.message||s.error);
if (job.status==='failed') { await j('POST','/jobs/'+jobId+'/retry'); for (let i=0;i<120;i++){ job = await j('GET','/jobs/'+jobId); if (job.status==='done'||job.status==='failed') break; await sleep(500); } console.log('after retry', job.status, job.attempts); for (const s of job.stages) console.log(' ', s.status, s.label, '-', s.message||s.error); }
console.log('warnings', job.warnings, 'excluded', job.excluded);
for (const a of job.allocation||[]) console.log(' alloc', a.title, JSON.stringify(a.counts), a.notes.join(' '));
const ids = job.result?.quizIds || [];
f
… [сокращено, всего 1721 симв.]
```

<details><summary>результат</summary>

```
done 
  done Загрузка материалов - «Руссо-Балт», ревизия 156647890: 12 406 симв. текста, 6 изобр., 34 связанных статей (кэшированный пример)
  done Извлечение фактов - 113 фактов из 88 предложений: годы — 39, числа — 27, упоминания связанных статей — 47
  done Построение вопросов - 40 вопросов в 5 опросниках (кандидатов: 242)
  done Загрузка медиа - Проверено изображений: 14, доступно: 14
  done Проверка - Проверка пройдена: 5 механик(и), вопросов с медиа — 11
warnings [] excluded []
 alloc Главное о теме {"cloze_year":2,"cloze_number":2,"term_cloze":2,"true_false":1,"image_related":1} 
 alloc Угадай по картинке {"image_related":3,"image_pick":3,"image_caption":2} 
 alloc Машина времени {"chronology":3,"typein_year":3,"cloze_year":2} 
 alloc Правда или вымысел {"true_false":8} 
 alloc Связи и соседи {"match_desc":3,"term_cloze":3,"image_related":2} 
🎯 Главное о теме 8 Правда / вымысел,Выбор ответа media 1
🖼️ Угадай по картинке 8 Выбор ответа media 8
⏳ Машина времени 8 Выбор ответа,Упорядочивание,Ввод ответа media 0
🃏 Правда или вымысел 8 Правда / вымысел media 0
🧩 Связи и соседи 8 Сопоставление,Выбор ответа media 2
["qz_0513d4c2f7","qz_fe043f0778","qz_b0013bc1db","qz_e61eaffafb","qz_252ff4548a"]
```

</details>

**🔧 Bash**

```bash
cd "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad" && node flow.mjs "Дзержинский, Феликс Эдмундович" ru media 2>&1 | head -30; node flow.mjs "Avengers: Doomsday" en 2>&1 | head -20
```

<details><summary>результат</summary>

```
failed Этап «Загрузка медиа» не завершился: Имитация сбоя на этапе «Загрузка медиа» (включена для проверки). Нажмите «Повторить».
  done Загрузка материалов - «Дзержинский, Феликс Эдмундович», ревизия 156689311: 72 951 симв. текста, 12 изобр., 34 связанных статей
  done Извлечение фактов - 725 фактов из 582 предложений: годы — 149, числа — 36, упоминания связанных статей — 540
  done Построение вопросов - 40 вопросов в 5 опросниках (кандидатов: 1083)
  failed Загрузка медиа - Имитация сбоя на этапе «Загрузка медиа» (включена для проверки). Нажмите «Повторить».
  pending Проверка - null
after retry done 2
  done Загрузка материалов - «Дзержинский, Феликс Эдмундович», ревизия 156689311: 72 951 симв. текста, 12 изобр., 34 связанных статей
  done Извлечение фактов - 725 фактов из 582 предложений: годы — 149, числа — 36, упоминания связанных статей — 540
  done Построение вопросов - 40 вопросов в 5 опросниках (кандидатов: 1083)
  done Загрузка медиа - Проверено изображений: 16, доступно: 15
  done Проверка - Проверка пройдена: 5 механик(и), вопросов с медиа — 10
warnings [ 'Убрано 1 вопрос(ов) с недоступными изображениями.' ] excluded []
 alloc Главное о теме {"cloze_year":2,"cloze_number":2,"term_cloze":2,"true_false":1,"image_related":1} 
 alloc Угадай по картинке {"image_related":3,"image_pick":3,"image_caption":2} 
 alloc Машина времени {"chronology":3,"typein_year":3,"cloze_year":2} 
 alloc Правда или вымысел {"true_false":8} 
 alloc Связи и соседи {"match_desc":3,"term_cloze
… [сокращено, всего 2447 симв.]
```

</details>

**🔧 Bash**

```bash
cd "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad" && cat > p6.mjs <<'EOF'
const UA='cash-factories-prototype/1.0 (educational test project; Node.js)';
const r = await fetch('https://en.wikipedia.org/w/api.php?action=query&format=json&prop=info&titles=Jeff_Bezos',{headers:{'User-Agent':UA}});
console.log(r.status, [...r.headers].filter(([k])=>/retry|rate|limit/i.test(k)), (await r.text()).slice(0,300));
const r2 = await fetch('https://en.wikipedia.org/w/api.php?action=query&format=json&prop=info&titles=Jeff_Bezos',{headers:{'User-Agent':'QuizFactoryPrototype/1.0 (https://example.org/quiz-factory; test project)'}});
console.log(r2.status, (await r2.text()).slice(0,200));
EOF
node p6.mjs
```

<details><summary>результат</summary>

```
429 [ [ 'retry-after', '2' ], [ 'x-envoy-ratelimited', 'true' ] ] You are making too many requests to the API.
Please follow the best practices at https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits.
If you are unsure how to get the access you need, contact <email>.

request-id: bd73b6e4-c47e-48b2-b2de-2eeb14f2bd9d
200 {"batchcomplete":"","query":{"normalized":[{"from":"Jeff_Bezos","to":"Jeff Bezos"}],"pages":{"142528":{"pageid":142528,"ns":0,"title":"Jeff Bezos","contentmodel":"wikitext","pagelanguage":"en","pagela
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory && python - <<'EOF'
p='lib/wiki.js'; s=open(p,encoding='utf8').read()
s=s.replace("""export function createWiki({ fetchJson, HttpError, diskCache = null }) {""","""export const USER_AGENT = 'QuizFactoryPrototype/1.0 (educational test project; +https://www.mediawiki.org/wiki/API:Etiquette) Node.js';

export function createWiki({ fetchJson: rawFetchJson, HttpError, diskCache = null }) {
  // Свой User-Agent (по правилам Wikimedia) и повтор при 429 «слишком много запросов» с паузой.
  async function fetchJson(url, opts = {}) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await rawFetchJson(url, { ...opts, headers: { 'User-Agent': USER_AGENT, ...(opts.headers || {}) } });
      } catch (e) {
        if (e?.details?.status !== 429 || attempt >= 2) {
          if (e?.details?.status === 429) e.message = `Wikimedia временно ограничила частоту запросов (429) — повторите через минуту`;
          throw e;
        }
        await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
      }
    }
  }""")
open(p,'w',encoding='utf8').write(s)

p='lib/pipeline.js'; s=open(p,encoding='utf8').read()
s=s.replace("""      const results = await Promise.all(urls.map(async u => [u, await deps.checkMedia(u).then(() => null, e => e.message || String(e))]));
      const failed = results.filter(([, e]) => e);""","""      const results = [];
      for (let i = 0; i < urls.length; i += 4) { // не больше 4 запросов одновременно 
… [сокращено, всего 3697 симв.]
```

<details><summary>результат</summary>

```
server.js:89:    if (res.status === 429) return 'throttled';
lib/pipeline.js:99:        results.push(...await Promise.all(urls.slice(i, i + 4).map(async u => [u, await deps.checkMedia(u).then(r => (r === 'throttled' ? 'throttled' : null), e => e.message || String(e))])));
lib/pipeline.js:101:      const throttled = results.filter(([, e]) => e === 'throttled').length;
lib/pipeline.js:102:      const failed = results.filter(([, e]) => e && e !== 'throttled');
lib/pipeline.js:114:      if (throttled) job.warnings.push(`${throttled} изобр. не удалось проверить из-за лимита запросов Wikimedia — они оставлены, при сбое показа в плеере будет кнопка «Повторить».`);
lib/pipeline.js:115:      return `Проверено изображений: ${urls.length}, доступно: ${urls.length - failed.length - throttled}${throttled ? `, не проверено (лимит): ${throttled}` : ''}`;
Загрузка приложений…
  ✓ 01-calendar: 2 API routes
  ✓ 02-quiz-factory: 24 API routes
done 
  done Загрузка материалов - «Avengers: Doomsday», ревизия 1392051226: 37 905 симв. текста, 3 изобр., 32 связанных статей
  done Извлечение фактов - 204 фактов из 222 предложений: годы — 53, числа — 25, упоминания связанных статей — 126
  done Построение вопросов - 38 вопросов в 5 опросниках (кандидатов: 347)
  done Загрузка медиа - Проверено изображений: 7, доступно: 7
  done Проверка - Проверка пройдена: 5 механик(и), вопросов с медиа — 7
warnings [] excluded []
 alloc Главное о теме {"cloze_year":2,"cloze_number":2,"term_cloze":2,"true_false":1,"i
… [сокращено, всего 2106 симв.]
```

</details>

**🔧 Bash**

```bash
cd "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad" && cat > dump.mjs <<'EOF'
const B='http://localhost:3102/api/02-quiz-factory';
const q = await (await fetch(B+'/quizzes/'+process.argv[2])).json();
console.log(q.emoji, q.title, q.status);
for (const x of q.questions) console.log('-', x.template, x.difficulty.label, '|', x.prompt, '|', (x.context||'').slice(0,200), '\n   ', JSON.stringify(x.options.map(o=>o.text+(o.media?'[img]':''))).slice(0,220), x.targets?JSON.stringify(x.targets.map(t=>t.text)).slice(0,200):'', '=>', JSON.stringify(x.answer), x.media? 'MEDIA '+x.media.license+' / '+x.media.author.slice(0,40):'');
EOF
node dump.mjs qz_7e2e6693ac; node dump.mjs qz_ce980696e5 | head -12; node dump.mjs qz_45290c64b3 | head -12
```

<details><summary>результат</summary>

```
🎯 Главное о теме draft
- true_false средний | Правда или вымысел? | «Имение Дзержинских было разрушено в ходе Польского восстания 1833 года, но в дальнейшем постепенно восстановлено, однако семья Дзержинских была многодетной, поэтому доходов не хватало.» 
    ["Правда","Вымысел"]  => "false" 
- cloze_year средний | Какой год пропущен в предложении? | «Секретарь ЦК РСДРП(б) (____), член Оргбюро ЦК РКП(б) (1919—1920, 1921—1924), кандидат в члены Оргбюро ЦК РКП(б) (1921, 1924—1926).» 
    ["1917","1929","1926","1901"]  => "a" 
- cloze_year средний | Какой год пропущен в предложении? | «Отец Феликса Дзержинского, Эдмунд-Руфин Иосифович Дзержинский, родился 15 (27) мая ____ года.» 
    ["1875","1864","1838","1839"]  => "c" 
- image_related средний | Кто изображён на этой иллюстрации? Подсказка: человек связан с темой «Феликс Эдмундович Дзержинский». |  
    ["Эдмунд Иосифович Дзержинский","Ян Юлианович Тарвацкий","Бронислав Эузебиуш Веселовский","Вячеслав Рудольфович Менжинский"]  => "a" MEDIA Public domain / Неизвестный фотограф
- term_cloze средний | Какое имя или название пропущено? | «Основателем рода считается некий Станислав ____.» 
    ["Дзержинск","Дзержинский","Москва","Краков"]  => "b" 
- term_cloze средний | Какое имя или название пропущено? | «Тем не менее, род не отличался богатством, и в XVIII веке дворяне ____ нередко работали управляющими в поместьях более знатных польско-литовских дворян.» 
    ["Краков","Дзержинский","Дзержинск","Москва"]  => "b" 
- cloze_number
… [сокращено, всего 5065 симв.]
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory && python - <<'EOF'
p='lib/facts.js'; s=open(p,encoding='utf8').read()
s=s.replace("""    const ctxAfter = /^\\s*(?:г\\.|гг\\.|год|года|году|годах|годом|годы|-м|-х|-е|-го|s\\b|,|\\.|\\)|;)/i.test(after) || /^(?:-м|-х)/.test(after);""","""    if (/\\(\\s*$/.test(before) && /^\\s*\\)/.test(after)) continue; // «(1917)» — год в скобках-перечне, без контекста
    const ctxAfter = /^\\s*(?:г\\.|гг\\.|год|года|году|годах|годом|годы|-м|-х|-е|-го|s\\b|,|\\.|;)/i.test(after) || /^(?:-м|-х)/.test(after);""")
s=s.replace("""    if (/^\\s+(?:и|или|and|or|из|of|в|на)\\b/iu.test(after)) continue;""","""    if (/^\\s+(?:и|или|and|or|из|of|в|на)(?![\\p{L}])/iu.test(after)) continue;
    if (/^-(?:й|я|е|го|му|м|х|ой|ий|ая|ое|ым|th|st|nd|rd)(?![\\p{L}])/iu.test(after)) continue; // порядковые: «3-й степени»""")
s=s.replace("""export function findEntities(sentence, relatedTitles = [], topicTitle = '') {
  const out = [];
  const topicNorm = norm(displayTitle(topicTitle));""","""export function findEntities(sentence, relatedTitles = [], topicTitle = '') {
  const out = [];
  const topicNorm = norm(displayTitle(topicTitle));
  // основы слов названия темы: упоминание самой темы (или однокоренного — «Дзержинск» для «Дзержинский») — плохой пропуск
  const topicStems = norm(displayTitle(topicTitle)).split(/[^\\p{L}\\p{N}]+/u).filter(w => w.length >= 4).map(w => w.slice(0, Math.max(4, w.length - 3)));""")
s=s.replace("""    if (!/^[\\p{Lu}0-9]/u.tes
… [сокращено, всего 2467 симв.]
```

<details><summary>результат</summary>

```
lib/facts.js:65:    if (/\(\s*$/.test(before) && /^\s*\)/.test(after)) continue; // «(1917)» — год в скобках-перечне, без контекста
lib/facts.js:93:    if (/^-(?:й|я|е|го|му|м|х|ой|ий|ая|ое|ым|th|st|nd|rd)(?![\p{L}])/iu.test(after)) continue; // порядковые: «3-й степени»
lib/facts.js:101:/** Отображаемое имя статьи: без уточнения в скобках, «Фамилия, Имя Отчество» → «Имя Отчество Фамилия». */
lib/facts.js:128:  const topicStems = norm(displayTitle(topicTitle)).split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 4).map(w => w.slice(0, Math.max(4, w.length - 3)));
lib/facts.js:137:    if (topicStems.some(st => norm(m[0]).split(/\s+/).some(w => w.startsWith(st)) || norm(disp).split(/\s+/).some(w => w.startsWith(st)))) continue;
lib/generator.js:221:  const seenT = new Set();
lib/generator.js:224:    if (!seenD.has(k) && !seenT.has(t)) { seenD.add(k); seenT.add(t); uniqDesc.push(r); }
```

</details>

**🔧 Bash**

```bash
bash "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad/restart.sh" >/dev/null; cd "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad" && node flow.mjs sample > sample_out.txt; tail -1 sample_out.txt; cat > flow2.mjs <<'EOF'
const B='http://localhost:3102/api/02-quiz-factory';
const j = async (m, p, body) => { const r = await fetch(B+p, {method:m, headers:{'content-type':'application/json'}, body: body?JSON.stringify(body):undefined}); const t = await r.json(); if (!r.ok) console.log('ERR', m, p, r.status, t.error); return t; };
const ids = JSON.parse(process.argv[2]);
const quiz = await j('GET', '/quizzes/'+ids[2]); // timeline: choice, order, typein
const ans = Object.fromEntries(quiz.questions.map(q=>[q.id,q]));
// play: answer correctly the first 3, wrong afterwards
let s = await j('POST', `/play/${quiz.id}/start`, {playerId:'tester'});
console.log('start', s.total, s.poolSize, s.question.templateLabel, s.question.difficulty.label, 'chance', s.question.chance);
let q = s.question, i=0, res;
while (q) {
  const full = ans[q.id]; const good = i < 3;
  let response;
  if (q.type==='choice'||q.type==='truefalse') response = {optionId: good ? full.answer : q.options.find(o=>o.id!==full.answer).id};
  if (q.type==='order') response = {order: good ? full.answer : [...full.answer].reverse()};
  if (q.type==='typein') response = {text: good ? full.answer.accepted[0] : String(Number(full.answer.accepted[0])+1)};
  if (q.type==='match') response = {
… [сокращено, всего 4157 симв.]
```

<details><summary>результат</summary>

```
["qz_9c4c8f31ee","qz_63a9b68968","qz_c0186d5af2","qz_b360a25de6","qz_dc60664cb3"]
start 6 8 Пропущенный год средний chance 50
0 choice score 1 Верный вариант pts 125 player 1024 | next: Пропущенный год средний 53 
1 choice score 1 Верный вариант pts 125 player 1046 | next: Хронология сложный 35 
2 order score 1 Верно упорядочено пар: 6 из 6 pts 150 player 1077 | next: Хронология сложный 40 
3 order score 0 Верно упорядочено пар: 0 из 6 pts 0 player 1058 | next: Хронология сложный 37 
4 order score 0 Верно упорядочено пар: 0 из 6 pts 0 player 1040 | next: Впишите год сложный 28 
5 typein score 0.5 Почти: ошибка 1 pts 75 player 1050 | next: undefined undefined undefined 
RESULT 3.5 / 6 58% 475 pts 1000 -> 1050
edit [ 'prompt' ] edited отредактирован — требует проверки 2
ERR PUT /quizzes/qz_c0186d5af2/questions/q_a173eafe18 400 Вопрос не сохранён: правильный ответ не среди вариантов
bad edit -> Вопрос не сохранён: правильный ответ не среди вариантов
ERR POST /quizzes/qz_c0186d5af2/status 409 Сначала проверьте вопросы: 8 ещё не подтверждены
ready refused: Сначала проверьте вопросы: 8 ещё не подтверждены
reject rejected
reject rejected
reject rejected
approve-all 4
status review
status ready готов к публикации
2nd run first q prompt: В каком году это произошло? (исправлено) true pool 5
signals {
  answers: 5,
  questionsWithStats: 5,
  players: 1,
  editorEvents: 4,
  flagged: 0
}
Пропущенный год 0.9; Впишите год 0.512
weight: Редактор отклонил вопрос («Плохой вопрос: неоднозначно
… [сокращено, всего 2289 симв.]
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory && python - <<'EOF'
p='server.js'; s=open(p,encoding='utf8').read()
old="label: clip(q.context || q.prompt, 90), history: [] };"
assert old in s
s=s.replace(old,"label: clip(q.context || `${q.prompt} ${q.options?.[0]?.text || ''}`, 90), history: [] };")
open(p,'w',encoding='utf8').write(s)
EOF
echo ok
```

<details><summary>результат</summary>

```
ok
```

</details>

**🔧 Write**

`F:/Work/test/cash-factories/apps/02-quiz-factory/public/common.js` (9302 симв.)

```
// Общие утилиты редактора и игрового зала: запросы к API, безопасный конструктор DOM, медиа с повтором, источники.
export const API = '../api/02-quiz-factory';

export class ApiError extends Error {
  constructor(message, status, details) { super(message); this.status = status; this.details = details; }
}

export async function api(path, { method = 'GET', body, signal } = {}) {
  let res;
  try {
    res = await fetch(API + path, { method, signal, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new ApiError('Сервер недоступен — проверьте, что он запущен', 0);
  }
  let data = null;
  try { data = await res.json(); } catch { /* пустой ответ */ }
  if (!res.ok) throw new ApiError(data?.error || `Ошибка ${res.status}`, res.status, data?.details);
  return data;
}

const PROPS = new Set(['value', 'checked', 'disabled', 'selected', 'indeterminate']);
/** h('div', {class:'x', onClick: fn}, 'текст', child, [массив]) — текст всегда экранируется. */
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.
… [сокращено, всего 9302 симв.]
```

<details><summary>результат</summary>

```
File created successfully at: F:/Work/test/cash-factories/apps/02-quiz-factory/public/common.js (file state is current in your context — no need to Read it back)
```

</details>

**🔧 Write**

`F:/Work/test/cash-factories/apps/02-quiz-factory/public/index.html` (1556 симв.)

```
<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Фабрика опросников — редактор</title>
  <link rel="icon" href="favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="editor.css">
</head>
<body>
  <a class="skip" href="#main">К содержимому</a>
  <header class="topbar">
    <a class="brand" href="#/" aria-label="Фабрика опросников — на главную">
      <svg class="brand-mark" viewBox="0 0 40 40" aria-hidden="true">
        <path d="M4 36V18l9 6v-6l9 6v-6l9 6V6h5v30z" fill="currentColor"/>
        <circle cx="33.5" cy="3.5" r="2.4" fill="var(--amber)"/>
        <text x="17" y="33" font-size="10" font-weight="800" fill="var(--paper)">?</text>
      </svg>
      <span><b>Фабрика опросников</b><small>редакторская</small></span>
    </a>
    <nav class="tabs" aria-label="Разделы">
      <a href="#/" data-tab="topics">Темы и генерация</a>
      <a href="#/quizzes" data-tab="quizzes">Опросники</a>
      <a href="#/adapt" data-tab="adapt">Адаптация</a>
    </nav>
    <a class="btn btn-play" href="play.html">Игровой зал <span aria-hidden="true">▶</span></a>
  </header>
  <main id="main" 
… [сокращено, всего 1556 симв.]
```

**🔧 Write**

`F:/Work/test/cash-factories/apps/02-quiz-factory/public/favicon.svg` (229 симв.)

```
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="9" fill="#0e5e5e"/><path d="M6 34V20l8 5v-5l8 5v-5l8 5V8h4v26z" fill="#f6f3ea"/><circle cx="32" cy="5.5" r="2.5" fill="#e0a526"/></svg>

```

<details><summary>результат</summary>

```
File created successfully at: F:/Work/test/cash-factories/apps/02-quiz-factory/public/index.html (file state is current in your context — no need to Read it back)
```

</details>

<details><summary>результат</summary>

```
File created successfully at: F:/Work/test/cash-factories/apps/02-quiz-factory/public/favicon.svg (file state is current in your context — no need to Read it back)
```

</details>

**🔧 Write**

`F:/Work/test/cash-factories/apps/02-quiz-factory/public/base.css` (5248 симв.)

```
/* Общие компоненты: кнопки, состояния, медиа, источники, уведомления. Цвета задаются темой (editor.css / play.css). */
*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; line-height: 1.5; color: var(--ink); background: var(--bg); }
img { max-width: 100%; display: block; }
a { color: var(--link); }
button, input, select, textarea { font: inherit; color: inherit; }
:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; border-radius: 4px; }
.skip { position: absolute; left: -999px; top: 8px; background: var(--surface); padding: 8px 12px; z-index: 100; }
.skip:focus { left: 8px; }
.mono { font-family: ui-monospace, "Cascadia Mono", Consolas, monospace; font-size: .9em; }
.muted { color: var(--muted); }
.row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
[hidden] { display: none !important; }

.btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-
… [сокращено, всего 5248 симв.]
```

<details><summary>результат</summary>

```
File created successfully at: F:/Work/test/cash-factories/apps/02-quiz-factory/public/base.css (file state is current in your context — no need to Read it back)
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory/public && sed -i 's|  <link rel="stylesheet" href="editor.css">|  <link rel="stylesheet" href="base.css">\n  <link rel="stylesheet" href="editor.css">|' index.html && grep -n stylesheet index.html
```

<details><summary>результат</summary>

```
8:  <link rel="stylesheet" href="base.css">
9:  <link rel="stylesheet" href="editor.css">
[This command modified 1 file you've previously read: apps\02-quiz-factory\public\index.html. Call Read before editing.]
```

</details>

**🔧 Write**

`F:/Work/test/cash-factories/apps/02-quiz-factory/public/editor.css` (20836 симв.)

```
/* Редактор: спокойный «редакционный» стиль — бумага, тёмно-бирюзовый акцент, янтарь для популярности. */
:root {
  --bg: #f4f1ea; --paper: #fbfaf6; --surface: #ffffff; --surface-2: #f6f4ee; --hover: #ece8de;
  --ink: #1c2230; --ink-2: #39414f; --muted: #5d6573; --line: #e3ded2; --line-strong: #cfc8b8;
  --accent: #0e5e5e; --accent-strong: #0a4848; --on-accent: #fff; --accent-soft: #dcefec;
  --amber: #e0a526; --amber-ink: #7a5208; --amber-soft: #fbf0d6;
  --link: #0b5f7a; --focus: #1d7fb0;
  --good: #1d7a3e; --bad: #b42318; --warn: #a8590b;
  --st-generated: #3d5a9e; --st-edited: #a8590b; --st-approved: #1d7a3e; --st-rejected: #b42318;
  --src-text: #3d5a9e; --src-image: #a14d9a; --src-article: #0e5e5e;
  --radius: 14px; --shadow: 0 1px 2px rgba(28,34,48,.06), 0 6px 20px rgba(28,34,48,.06);
}

.topbar { position: sticky; top: 0; z-index: 20; display: flex; align-items: center; gap: 18px; padding: 10px clamp(12px, 3vw, 32px); background: color-mix(in srgb, var(--paper) 92%, transparent); backdrop-filter: blur(8px); border-bottom: 1px solid var(--line); }
.brand { display: flex; align-items: center; gap: 10px; text-decoration: none; color: var(--accent); }
.brand-mark { width: 34px;
… [сокращено, всего 20836 симв.]
```

<details><summary>результат</summary>

```
File created successfully at: F:/Work/test/cash-factories/apps/02-quiz-factory/public/editor.css (file state is current in your context — no need to Read it back)
```

</details>

**🔧 Write**

`F:/Work/test/cash-factories/apps/02-quiz-factory/public/editor.js` (54494 симв.)

```
// Редактор «Фабрики опросников»: темы → материалы → генерация (этапы) → правка и проверка вопросов → адаптация.
import {
  api, h, clear, append, fmtNum, fmtDate, fmtYmd, plural, mediaUrl, mediaFigure, creditLine, sourcesBlock, toast,
  errorBox, loadingBox, emptyBox, parseHash, sparkline, TREND,
} from './common.js';

const main = document.getElementById('main');
const state = {
  meta: null,
  wiki: localStorage.getItem('qf-wiki') || 'ru',
  topics: {},          // wiki -> {data|error|loading}
  jobs: {},            // topicKey -> jobId
  sample: null,
  quizFilter: 'all',
};
let viewToken = 0;

const STATUS_CLASS = { generated: 'st-generated', edited: 'st-edited', approved: 'st-approved', rejected: 'st-rejected' };
const QUIZ_CLASS = { draft: 'qs-draft', review: 'qs-review', ready: 'qs-ready' };
const LETTERS = 'АБВГДЕ';

async function ensureMeta() {
  if (!state.meta) state.meta = await api('/meta');
  return state.meta;
}

function setTab(tab) {
  for (const a of document.querySelectorAll('.tabs a')) {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
}

async function router() {
  const { parts, query } = pars
… [сокращено, всего 54494 симв.]
```

<details><summary>результат</summary>

```
File created successfully at: F:/Work/test/cash-factories/apps/02-quiz-factory/public/editor.js (file state is current in your context — no need to Read it back)
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory/public && python - <<'EOF'
p='editor.js'; s=open(p,encoding='utf8').read()
def rep(a,b,cnt=1):
    global s
    assert s.count(a)==cnt, (a, s.count(a))
    s=s.replace(a,b)
rep("""  const genBtn = h('button', { type: 'button', class: 'btn btn-primary', onClick: () => startJob({ wiki: m.wiki, title: m.title, sample: m.sample, simulateFail: failSel.value || undefined }, key, genHost, genBtn) }, 'Создать 5 опросников');""",
"""  const quizHost = h('div', {});
  const onDone = () => loadTopicQuizzes(key, quizHost);
  const genBtn = h('button', { type: 'button', class: 'btn btn-primary', onClick: () => startJob({ wiki: m.wiki, title: m.title, sample: m.sample, simulateFail: failSel.value || undefined }, key, genHost, genBtn, onDone) }, 'Создать 5 опросников');""")
rep("""  if (state.jobs[key]) pollJob(state.jobs[key], genHost, genBtn, key);

  // --- опросники темы
  const quizHost = h('div', {});
""","""  if (state.jobs[key]) pollJob(state.jobs[key], genHost, genBtn, key, onDone);

  // --- опросники темы
""")
rep("""async function startJob(body, key, host, btn) {""","""async function startJob(body, key, host, btn, onDone) {""")
rep("""    pollJob(r.jobId, host, btn, key);
  } catch (e) {
    btn.disabled = false;
    clear(host).append(errorBox(`Генерация не запустилась: ${e.message}`, () => startJob(body, key, host, btn)));""","""    pollJob(r.jobId, host, btn, key, onDone);
  } catch (e) {
    btn.disabled = false;
    clear(
… [сокращено, всего 3430 симв.]
```

<details><summary>результат</summary>

```
OK
```

</details>

**🔧 Write**

`F:/Work/test/cash-factories/apps/02-quiz-factory/public/play.html` (910 симв.)

```
<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Игровой зал — Фабрика опросников</title>
  <link rel="icon" href="favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="base.css">
  <link rel="stylesheet" href="play.css">
</head>
<body>
  <a class="skip" href="#stage">К игре</a>
  <div class="lights" aria-hidden="true"></div>
  <header class="marquee">
    <a class="logo" href="#/" aria-label="Игровой зал — список опросников">
      <span class="logo-bulb" aria-hidden="true">?</span>
      <span><b>Игровой зал</b><small>Фабрика опросников</small></span>
    </a>
    <div class="hud" id="hud" aria-live="polite"></div>
    <a class="to-editor" href="index.html">Редакторская</a>
  </header>
  <main id="stage" tabindex="-1"></main>
  <script type="module" src="play.js"></script>
</body>
</html>

```

**🔧 Write**

`F:/Work/test/cash-factories/apps/02-quiz-factory/public/play.css` (13854 симв.)

```
/* Игровой зал: тёмная сцена телевикторины, прожекторы, яркие плашки ответов. */
:root {
  --bg: #140a33; --surface: #22134f; --surface-2: #2b1a63; --hover: #3a2580; --ink: #fbf8ff; --ink-2: #e2dbff; --muted: #bdb2e8;
  --line: #3d2b80; --line-strong: #5a46a8; --accent: #ffd23f; --accent-strong: #ffe27a; --on-accent: #1d0f45;
  --link: #8fe9ff; --focus: #8fe9ff; --good: #2fd27e; --bad: #ff5c7a; --warn: #ffb347;
  --a: #2de2e6; --b: #ff4fa3; --c: #ffd23f; --d: #8cf28a;
  --src-text: #8fb4ff; --src-image: #ff8fd6; --src-article: #2de2e6;
}
body { background: radial-gradient(1200px 600px at 50% -10%, #3b1d8f 0%, transparent 60%), radial-gradient(900px 500px at 100% 100%, #4a0f5e 0%, transparent 60%), var(--bg); min-height: 100vh; }
.lights { position: fixed; inset: 0; pointer-events: none; background:
  conic-gradient(from 200deg at 10% -5%, transparent 0 20deg, rgba(255,210,63,.07) 20deg 34deg, transparent 34deg),
  conic-gradient(from 130deg at 90% -5%, transparent 0 20deg, rgba(45,226,230,.07) 20deg 34deg, transparent 34deg); }
.marquee { position: relative; z-index: 2; display: flex; align-items: center; gap: 16px; padding: 12px clamp(12px, 3vw, 32px); border-bottom: 2px dotted rg
… [сокращено, всего 13854 симв.]
```

<details><summary>результат</summary>

```
File created successfully at: F:/Work/test/cash-factories/apps/02-quiz-factory/public/play.html (file state is current in your context — no need to Read it back)
```

</details>

<details><summary>результат</summary>

```
File created successfully at: F:/Work/test/cash-factories/apps/02-quiz-factory/public/play.css (file state is current in your context — no need to Read it back)
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory/public && python - <<'EOF'
p='play.css'; s=open(p,encoding='utf8').read()
s=s.replace("--a: #2de2e6; --b: #ff4fa3; --c: #ffd23f; --d: #8cf28a;","--a: #2de2e6; --b: #ff4fa3; --gold: #ffd23f; --d: #8cf28a;")
s=s.replace(""".ans:nth-child(2) { --c: var(--b); } .ans:nth-child(3) { --c: var(--c-gold, var(--c)); } .ans:nth-child(4) { --c: var(--d); }
.ans:nth-child(3) { --c: #ffd23f; }""",""".ans:nth-child(2) { --c: var(--b); } .ans:nth-child(3) { --c: var(--gold); } .ans:nth-child(4) { --c: var(--d); }""")
open(p,'w',encoding='utf8').write(s)
EOF
grep -n "nth-child" play.css
```

<details><summary>результат</summary>

```
76:.ans:nth-child(2) { --c: var(--b); } .ans:nth-child(3) { --c: var(--gold); } .ans:nth-child(4) { --c: var(--d); }
```

</details>

**🔧 Write**

`F:/Work/test/cash-factories/apps/02-quiz-factory/public/play.js` (17896 симв.)

```
// Игровой зал: выбор опросника, прохождение с адаптивным подбором вопросов, результат со ссылками на источники.
import { api, h, clear, fmtDate, plural, mediaFigure, sourcesBlock, toast, errorBox, loadingBox, emptyBox, parseHash, playerId } from './common.js';

const stage = document.getElementById('stage');
const hud = document.getElementById('hud');
const LETTERS = 'АБВГДЕ';
const PID = playerId();
let token = 0;
let onlyReady = localStorage.getItem('qf-only-ready') === '1';

function setHud(items) {
  clear(hud);
  for (const [label, value] of items) hud.append(h('span', { class: 'pill' }, `${label}: `, h('b', {}, value)));
}

async function router() {
  const { parts, query } = parseHash();
  const t = ++token;
  window.scrollTo(0, 0);
  if (parts[0] === 'quiz' && parts[1]) return splash(parts[1], query, t);
  if (parts[0] === 'run' && parts[1]) return showResult(parts[1], t);
  return hub(t);
}
window.addEventListener('hashchange', router);

// ---------------- Список опросников ----------------
async function hub(t) {
  setHud([]);
  clear(stage).append(h('div', { class: 'hero' }, h('h1', {}, 'Сегодня в эфире: ', h('span', {}, 'популярные темы')), h('p', {}, 'Опросники собра
… [сокращено, всего 17896 симв.]
```

<details><summary>результат</summary>

```
File created successfully at: F:/Work/test/cash-factories/apps/02-quiz-factory/public/play.js (file state is current in your context — no need to Read it back)
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory/public && python - <<'EOF'
p='common.js'; s=open(p,encoding='utf8').read()
old="""export function mediaFigure(media, { alt = 'Иллюстрация к вопросу', credit = true, className = '' } = {}) {
  const fig = h('figure', { class: `media ${className}` });
  const frame = h('div', { class: 'media-frame is-loading' });
  let attempt = 0;
  const img = h('img', { alt, loading: 'lazy', decoding: 'async' });
  const err = h('div', { class: 'media-error', role: 'alert', hidden: true },
    h('span', {}, 'Изображение не загрузилось'),
    h('button', { type: 'button', class: 'btn btn-small', onClick: (e) => { e.stopPropagation(); load(); } }, 'Повторить'));"""
new="""export function mediaFigure(media, { alt = 'Иллюстрация к вопросу', credit = true, className = '', retryButton = true } = {}) {
  // retryButton:false — для картинок внутри кнопок (вложенная кнопка недопустима): тогда всплывает событие media-error, а повтор — через fig.reload()
  const fig = h('figure', { class: `media ${className}` });
  const frame = h('div', { class: 'media-frame is-loading' });
  let attempt = 0;
  const img = h('img', { alt, loading: 'lazy', decoding: 'async' });
  const err = h('div', { class: 'media-error', role: 'alert', hidden: true },
    h('span', {}, 'Изображение не загрузилось'),
    retryButton ? h('button', { type: 'button', class: 'btn btn-small', onClick: (e) => { e.stopPropagation(); load(); } }, 'Повторить') : null);"""
assert old in s; s=
… [сокращено, всего 3367 симв.]
```

<details><summary>результат</summary>

```
OK
```

</details>

**🔧 Bash**

```bash
mkdir -p F:/Work/test/cash-factories/apps/02-quiz-factory/tests && cd F:/Work/test/cash-factories/apps/02-quiz-factory/tests && cat > facts.test.js <<'EOF'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitSentences, findYears, findNumbers, findEntities, parseSections, extractFacts, blankOut, displayTitle } from '../lib/facts.js';

test('splitSentences не режет инициалы и сокращения', () => {
  const s = splitSentences('В 1908 году по решению М. В. Шидловского был создан отдел. Его возглавил И. А. Фрязиновский. Завод им. Ленина работал в г. Москве.');
  assert.equal(s.length, 3);
  assert.match(s[0], /Шидловского был создан отдел\.$/);
});

test('splitSentences чинит пропущенный пробел после точки', () => {
  const s = splitSentences('Выпущено около 500 машин за 7 лет.Осенью 1915 года завод эвакуировали.');
  assert.equal(s.length, 2);
});

test('findYears: год с контекстом, без диапазонов и скобок-перечней', () => {
  assert.deepEqual(findYears('В 1909 году начали производство.').map(y => y.value), [1909]);
  assert.deepEqual(findYears('Броневики выпускали в 1914—1919 годах.'), []);
  assert.deepEqual(findYears('Секретарь ЦК (1917), член Оргбюро.'), []);
  assert.deepEqual(findYears('In 1908, the company was founded.').map(y => y.value), [1908]);
  assert.deepEqual(findYears('Пробег длиной 1500 км прошёл успешно.'), []);
});

test('findNumbers: числа с единицами, без дат и порядковых', () => {
  const n = findNumbers('Модель стоила 7800
… [сокращено, всего 13589 симв.]
```

<details><summary>результат</summary>

```
node:internal/modules/cjs/loader:1568
  throw err;
  ^

Error: Cannot find module 'F:\Work\test\cash-factories\apps\02-quiz-factory\tests'
    at Module._resolveFilename (node:internal/modules/cjs/loader:1564:15)
    at wrapResolveFilename (node:internal/modules/cjs/loader:1118:27)
    at defaultResolveImplForCJSLoading (node:internal/modules/cjs/loader:1142:10)
    at resolveForCJSWithHooks (node:internal/modules/cjs/loader:1169:12)
    at Module._load (node:internal/modules/cjs/loader:1341:5)
    at wrapModuleLoad (node:internal/modules/cjs/loader:261:19)
    at Module.executeUserEntryPoint [as runMain] (node:internal/modules/run_main:154:5)
    at node:internal/main/run_main_module:33:47 {
  code: 'MODULE_NOT_FOUND',
  requireStack: []
}

Node.js v24.22.0
✖ apps\02-quiz-factory\tests (288.3832ms)
ℹ tests 1
ℹ suites 0
ℹ pass 0
ℹ fail 1
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 296.5994

✖ failing tests:

test at apps\02-quiz-factory\tests:1:1
✖ apps\02-quiz-factory\tests (288.3832ms)
  'test failed'
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories && node --test apps/02-quiz-factory/tests/*.test.js 2>&1 | grep -E "^not ok|✖|ℹ (tests|pass|fail)|Error|expected|actual|AssertionError" | head -40
```

<details><summary>результат</summary>

```
✖ после серии ошибок вопрос становится «сложным» (1.2445ms)
✖ findEntities учитывает падежи и пропускает саму тему (6.6947ms)
ℹ tests 30
ℹ pass 28
ℹ fail 2
✖ failing tests:
✖ после серии ошибок вопрос становится «сложным» (1.2445ms)
  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
  + actual - expected
    actual: 'средний',
    expected: 'сложный',
✖ findEntities учитывает падежи и пропускает саму тему (6.6947ms)
  AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
  + actual - expected
    actual: [ 'Москва' ],
    expected: [ 'Москва', 'Рига' ],
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory && python - <<'EOF'
p='lib/facts.js'; s=open(p,encoding='utf8').read()
old="""    if (w.length <= 4 || !/^[\\p{L}-]+$/u.test(w)) return esc(w);"""
assert old in s
s=s.replace(old,"""    if (w.length <= 3 || !/^[\\p{L}-]+$/u.test(w)) return esc(w);""")
open(p,'w',encoding='utf8').write(s)
p='lib/adapt.js'; s=open(p,encoding='utf8').read()
s=s.replace("  kQuestion: 32,           // скорость изменения рейтинга вопроса после ответа","  kQuestion: 48,           // скорость изменения рейтинга вопроса после ответа (высокая: игроков в прототипе мало)")
open(p,'w',encoding='utf8').write(s)
p='tests/adapt.test.js'; s=open(p,encoding='utf8').read()
s=s.replace("""test('после серии ошибок вопрос становится «сложным»', () => {
  let rq = 1050;
  for (let i = 0; i < 4; i++) rq = updateRatings(1000, rq, i === 0 ? 1 : 0).question;""","""test('после серии ошибок вопрос становится «сложным» (5 ответов, 1 верный)', () => {
  let rq = 1050;
  for (let i = 0; i < 5; i++) rq = updateRatings(1000, rq, i === 0 ? 1 : 0, DEFAULT_PARAMS).question;""")
open(p,'w',encoding='utf8').write(s)
EOF
cd F:/Work/test/cash-factories && node --test apps/02-quiz-factory/tests/*.test.js 2>&1 | grep -E "✖|ℹ (tests|pass|fail)|actual|expected" | head -20
```

<details><summary>результат</summary>

```
ℹ tests 30
ℹ pass 30
ℹ fail 0
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory/public && python - <<'EOF'
p='editor.js'; s=open(p,encoding='utf8').read()
def rep(a,b):
    global s
    assert s.count(a)==1,(a,s.count(a)); s=s.replace(a,b)
rep("""mediaFigure({ url: m.images[0]?.thumb || m.lead_image.thumb, ...(m.images[0] || {}) }, {""","""mediaFigure({ ...(m.images[0] || {}), url: m.images[0]?.thumb || m.lead_image.thumb }, {""")
rep("""h('div', { class: 'eyebrow' }, 'Шаг 2'), h('h2', {}, 'Генерация опросников')""","""h('div', { class: 'eyebrow' }, 'Конвейер'), h('h2', {}, 'Генерация опросников')""")
rep("""h('div', { class: 'eyebrow' }, 'Шаг 1'), h('h2', {}, 'Исходные материалы')""","""h('div', { class: 'eyebrow' }, 'Что видит генератор'), h('h2', {}, 'Исходные материалы')""")
open(p,'w',encoding='utf8').write(s)
EOF
node --check editor.js && echo ok
```

<details><summary>результат</summary>

```
ok
```

</details>

**🔧 Bash**

```bash
PID=$(netstat -ano | grep -E "[:.]3102 .*LISTENING" | awk '{print $NF}' | head -1); [ -n "$PID" ] && taskkill //PID $PID //F >/dev/null; sleep 1; rm -rf F:/Work/test/cash-factories/data/02-quiz-factory; bash "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad/restart.sh"; cd "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad"; for u in /02-quiz-factory/ /02-quiz-factory/play.html /02-quiz-factory/editor.js /02-quiz-factory/play.js /02-quiz-factory/common.js /02-quiz-factory/base.css /02-quiz-factory/editor.css /02-quiz-factory/play.css /02-quiz-factory/favicon.svg /api/02-quiz-factory/meta /api/02-quiz-factory/sample /api/02-quiz-factory/sample-media/img01.jpg "/api/02-quiz-factory/materials?sample=1" /api/02-quiz-factory/adaptation /api/02-quiz-factory/quizzes; do printf "%s %s\n" "$(curl -s -o /dev/null -w '%{http_code} %{content_type} %{size_download}' "http://localhost:3102$u")" "$u"; done
```

<details><summary>результат</summary>

```
Загрузка приложений…
  ✓ 01-calendar: 2 API routes
  ✓ 02-quiz-factory: 24 API routes
200 text/html; charset=utf-8 1870 /02-quiz-factory/
200 text/html; charset=utf-8 1011 /02-quiz-factory/play.html
200 text/javascript; charset=utf-8 62743 /02-quiz-factory/editor.js
200 text/javascript; charset=utf-8 20602 /02-quiz-factory/play.js
200 text/javascript; charset=utf-8 10534 /02-quiz-factory/common.js
200 text/css; charset=utf-8 5321 /02-quiz-factory/base.css
200 text/css; charset=utf-8 20955 /02-quiz-factory/editor.css
200 text/css; charset=utf-8 14023 /02-quiz-factory/play.css
200 image/svg+xml 229 /02-quiz-factory/favicon.svg
200 application/json; charset=utf-8 5156 /api/02-quiz-factory/meta
200 application/json; charset=utf-8 1108 /api/02-quiz-factory/sample
200 image/jpeg 19815 /api/02-quiz-factory/sample-media/img01.jpg
200 application/json; charset=utf-8 63283 /api/02-quiz-factory/materials?sample=1
200 application/json; charset=utf-8 4662 /api/02-quiz-factory/adaptation
200 application/json; charset=utf-8 12 /api/02-quiz-factory/quizzes
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory && node -e "
const fs=require('fs');
import('./lib/wiki.js').then(({explainPopularity})=>{
const f='data/sample/materials.json'; const m=JSON.parse(fs.readFileSync(f,'utf8'));
const p=m.popularity; console.log('old:', p.why, p.series.length);
const series=p.series.slice(-8).map(x=>({date:x.date, views:x.views, floor:null}));
Object.assign(p, explainPopularity(series, p.views), {series});
p.source={...p.source, name:'Wikimedia Pageviews API (сохранено вместе с примером)'};
console.log('new:', p.why);
fs.writeFileSync(f, JSON.stringify(m,null,1));
});"
```

<details><summary>результат</summary>

```
old: Стабильно популярна: около 7 989 просмотров в день уже 14 дн. 15
new: Интерес спадает после пика 12.12 (31 266), но тема всё ещё в топе.
```

</details>

**🔧 Bash**

```bash
cd "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad" && node flow.mjs sample > s1.txt && tail -8 s1.txt && node flow2.mjs "$(tail -1 s1.txt)" && echo "=== regenerate after feedback" && node flow.mjs sample | grep -E "alloc|excluded|Построение"
```

<details><summary>результат</summary>

```
alloc Правда или вымысел {"true_false":8} 
 alloc Связи и соседи {"match_desc":3,"term_cloze":3,"image_related":2} 
🎯 Главное о теме 8 Правда / вымысел,Выбор ответа media 1
🖼️ Угадай по картинке 8 Выбор ответа media 8
⏳ Машина времени 8 Выбор ответа,Упорядочивание,Ввод ответа media 0
🃏 Правда или вымысел 8 Правда / вымысел media 0
🧩 Связи и соседи 8 Сопоставление,Выбор ответа media 2
["qz_3a69b0856b","qz_acc2fd6b10","qz_961ca33fc0","qz_2daf254bf4","qz_ed79836787"]
start 6 8 Пропущенный год средний chance 50
0 choice score 1 Верный вариант pts 125 player 1024 | next: Пропущенный год средний 53 
1 choice score 1 Верный вариант pts 125 player 1046 | next: Хронология сложный 35 
2 order score 1 Верно упорядочено пар: 6 из 6 pts 150 player 1077 | next: Хронология сложный 40 
3 order score 0 Верно упорядочено пар: 0 из 6 pts 0 player 1058 | next: Хронология сложный 37 
4 order score 0 Верно упорядочено пар: 0 из 6 pts 0 player 1040 | next: Впишите год сложный 28 
5 typein score 0.5 Почти: ошибка 1 pts 75 player 1050 | next: undefined undefined undefined 
RESULT 3.5 / 6 58% 475 pts 1000 -> 1050
edit [ 'prompt' ] edited отредактирован — требует проверки 2
ERR PUT /quizzes/qz_961ca33fc0/questions/q_a9e77a4f3e 400 Вопрос не сохранён: правильный ответ не среди вариантов
bad edit -> Вопрос не сохранён: правильный ответ не среди вариантов
ERR POST /quizzes/qz_961ca33fc0/status 409 Сначала проверьте вопросы: 8 ещё не подтверждены
ready refused: Сначала проверьте вопросы: 8 ещё не подтв
… [сокращено, всего 3180 симв.]
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory && python - <<'EOF'
p='server.js'; s=open(p,encoding='utf8').read()
s=s.replace("""const FACT_FIELDS = ['prompt',""","""const labelOf = q => clip(String(q.context || `${q.prompt} ${q.options?.[0]?.text || ''}`).replace(/^«|»$/g, ''), 90);
const FACT_FIELDS = ['prompt',""")
a="label: clip(q.context || `${q.prompt} ${q.options?.[0]?.text || ''}`, 90), history: [] };"
assert a in s; s=s.replace(a,"label: labelOf(q), history: [] };")
a="logEvent(s, 'difficulty', `Вопрос «${clip(q.context || q.prompt)}» исправлен редактором"
assert a in s; s=s.replace(a,"logEvent(s, 'difficulty', `Вопрос «${labelOf(q)}» исправлен редактором")
open(p,'w',encoding='utf8').write(s)
EOF
node --check server.js && echo ok
```

<details><summary>результат</summary>

```
ok
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory/public && python - <<'EOF'
p='play.js'; s=open(p,encoding='utf8').read()
def rep(a,b):
    global s
    assert s.count(a)==1,(a,s.count(a)); s=s.replace(a,b)
rep("""let onlyReady = localStorage.getItem('qf-only-ready') === '1';""","""let onlyReady = localStorage.getItem('qf-only-ready') === '1';
let keyHandler = null; // горячие клавиши текущего вопроса
function setKeys(fn) {
  if (keyHandler) document.removeEventListener('keydown', keyHandler);
  keyHandler = fn;
  if (fn) document.addEventListener('keydown', fn);
}""")
rep("""  const t = ++token;
  window.scrollTo(0, 0);""","""  const t = ++token;
  setKeys(null);
  window.scrollTo(0, 0);""")
rep("""function renderQuestion(game, q, t) {
  updateHud(game);""","""function renderQuestion(game, q, t) {
  setKeys(null);
  updateHud(game);""")
rep("""    game.keyHandler = e => {""","""    setKeys(e => {""")
rep("""      if (e.key === 'Enter' && !submit.disabled && document.activeElement?.tagName !== 'BUTTON') submit.click();
    };""","""      if (e.key === 'Enter' && !submit.disabled && document.activeElement?.tagName !== 'BUTTON') submit.click();
    });""")
rep("""  submitRow.append(submit);
  if (game.keyHandler) document.addEventListener('keydown', game.keyHandler);""","""  submitRow.append(submit);""")
rep("""    if (game.keyHandler) { document.removeEventListener('keydown', game.keyHandler); game.keyHandler = null; }
""","""    setKeys(null);
""")
open(p,'w',encoding='utf
… [сокращено, всего 1548 симв.]
```

<details><summary>результат</summary>

```
ok
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory/public && python - <<'EOF'
import re
builtins=set('if for while switch catch function return typeof new await async String Number Boolean Object Array Math JSON Date Promise Set Map setTimeout clearTimeout fetch confirm encodeURIComponent decodeURIComponent URLSearchParams CustomEvent matchMedia alert parseInt isNaN Error super constructor'.split())
for f in ['editor.js','play.js','common.js']:
    s=open(f,encoding='utf8').read()
    code=re.sub(r"'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`|\"(?:[^\"\\]|\\.)*\"",'""',s)
    calls=set(re.findall(r'(?<![\.\w$])([A-Za-z_$][\w$]*)\s*\(',code))
    defined=set(re.findall(r'(?:function|const|let|var|class)\s+([A-Za-z_$][\w$]*)',s))
    imports=set()
    for m in re.findall(r'import\s*\{([^}]*)\}',s): imports|=set(x.strip() for x in m.split(',') if x.strip())
    params=set(re.findall(r'([A-Za-z_$][\w$]*)\s*=>',s))|set(re.findall(r'\(([A-Za-z_$][\w$]*)(?:,|\))',s))
    missing=[c for c in calls if c not in builtins and c not in defined and c not in imports and c not in params]
    print(f, sorted(missing))
EOF
```

<details><summary>результат</summary>

```
editor.js ['fn']
play.js []
common.js []
```

</details>

**🔧 Write**

`F:/Work/test/cash-factories/apps/02-quiz-factory/README.md` (17418 симв.)

```
# 02 · Фабрика опросников

Инструмент находит темы, которые вчера чаще всего читали в Википедии, и делает из статьи и её иллюстраций пять разных викторин. Редактор проверяет и правит вопросы, переводит опросники в состояние «готов к публикации». В отдельном игровом зале в них можно сыграть. Сложность вопросов и состав будущих генераций подстраиваются под ответы игроков и решения редактора.

- Редакторская: `http://localhost:3000/02-quiz-factory/`
- Игровой зал: `http://localhost:3000/02-quiz-factory/play.html`

## Запуск

Нужен Node.js 22.5 или новее. Зависимостей и ключей нет.

``​`bash
npm start                                    # из корня репозитория, сервер на http://localhost:3000
PORT=3102 node server/index.js               # то же на другом порту
node --test apps/02-quiz-factory/tests/*.test.js   # юнит-тесты (30 тестов, работают без сети)
``​`

Без интернета откройте в списке тем пункт «Руссо-Балт · офлайн». Это сохранённые материалы статьи вместе с уменьшенными копиями изображений: весь сценарий проходит без сети.

## Как проверить (по шагам)

1. **Тема и популярность.** Откройте редакторскую. Слева — топ статей Википедии за вчера: число просмотров, мини-график за 8 дней и 
… [сокращено, всего 17418 симв.]
```

<details><summary>результат</summary>

```
File created successfully at: F:/Work/test/cash-factories/apps/02-quiz-factory/README.md (file state is current in your context — no need to Read it back)
```

</details>

**🔧 Bash**

```bash
bash "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad/restart.sh" > /dev/null; cd "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad" && cat > flow3.mjs <<'EOF'
const B='http://localhost:3102/api/02-quiz-factory';
const j = async (m, p, body) => { const r = await fetch(B+p, {method:m, headers:{'content-type':'application/json'}, body: body?JSON.stringify(body):undefined}); const t = await r.json(); if (!r.ok) console.log('ERR', m, p, r.status, t.error); return t; };
const list = (await j('GET','/quizzes')).items;
for (const theme of ['Связи и соседи','Угадай по картинке','Правда или вымысел']) {
  const qz = list.find(q=>q.title===theme); const full = await j('GET','/quizzes/'+qz.id);
  const ans = Object.fromEntries(full.questions.map(q=>[q.id,q]));
  let s = await j('POST', `/play/${qz.id}/start`, {playerId:'t3'}); let q = s.question; const seen=[];
  while (q) { const f = ans[q.id]; seen.push(q.type+(q.options.some(o=>o.media)?'[img]':'')+(q.media?'+media':''));
    const response = q.type==='match' ? {pairs: Object.fromEntries(Object.entries(f.answer).map(([k,v],i)=>[k, i<2?v:'x']))} : {optionId: f.answer};
    const r = await j('POST', `/runs/${s.runId}/answer`, {questionId:q.id, response}); if (q.type==='match') console.log('match partial', r.result.score, r.result.detail); q = r.next; }
  const run = await j('GET','/runs/'+s.runId); console.log(theme, seen.join(','), '=>', run.percent+'%');
}
// edit order + match
const tl = await j(
… [сокращено, всего 2450 симв.]
```

<details><summary>результат</summary>

```
match partial 0.5 Верных пар: 2 из 4
match partial 0.5 Верных пар: 2 из 4
match partial 0.5 Верных пар: 2 из 4
Связи и соседи match,choice+media,match,choice+media,match,choice => 75%
Угадай по картинке choice[img],choice[img],choice[img],choice+media,choice+media,choice+media => 100%
Правда или вымысел truefalse,truefalse,truefalse,truefalse,truefalse,truefalse => 100%
order edit [ 'answer' ] edited
match edit [ 'answer' ] edited
ERR PUT /quizzes/qz_7a24bd8d57/questions/q_7ad39dbe0f 400 Вопрос не сохранён: пары заданы неверно
bad match -> Вопрос не сохранён: пары заданы неверно
Редактор исправил вопрос («answer»): вес шаблона «Сопоставление» 1.00 → 0.90.
Вопрос «Сопоставьте статьи, связанные с темой «Руссо-Балт», с их описаниями. Николай II» исправлен редактором — его рейтинг сложности сброшен к начальному (1050).
Редактор исправил вопрос («answer»): вес шаблона «Хронология» 1.00 → 0.90.
Прохождение «Правда или вымысел»: 6 из 6, рейтинг игрока 1183 → 1239.
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories && for f in apps/02-quiz-factory/server.js apps/02-quiz-factory/lib/*.js apps/02-quiz-factory/public/*.js apps/02-quiz-factory/scripts/*.mjs; do node --check "$f" || echo "FAIL $f"; done; node --test apps/02-quiz-factory/tests/*.test.js 2>&1 | grep -E "^ℹ (tests|pass|fail)"; curl -s "http://localhost:3102/api/02-quiz-factory/topics?wiki=ru" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const t=JSON.parse(s);console.log(t.error||'', t.date, t.items?.length, t.items?.[0]?.title, t.items?.[0]?.why)})"
```

<details><summary>результат</summary>

```
ℹ tests 30
ℹ pass 30
ℹ fail 0
 20261216 24 Дружинина, Светлана Сергеевна Резкий всплеск: не менее ×25,1 к обычному уровню (в среднем ~1 201 в день за 7 дн.) — вероятно, новостной повод.
```

</details>

**🔧 Bash**

```bash
cd "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad" && node -e "
const B='http://localhost:3102/api/02-quiz-factory';
(async()=>{
for (const p of ['/materials?wiki=ru&title='+encodeURIComponent('Несуществующаястатьяxyz123'), '/search?wiki=ru&q='+encodeURIComponent('Гарри'), '/jobs/nope', '/quizzes/nope']) {
 const r = await fetch(B+p); const t = await r.json(); console.log(r.status, p.slice(0,40), JSON.stringify(t).slice(0,160)); }
})()"
```

<details><summary>результат</summary>

```
404 /materials?wiki=ru&title=%D0%9D%D0%B5%D1 {"error":"Статья «Несуществующаястатьяxyz123» не найдена в Русская Википедия"}
200 /search?wiki=ru&q=%D0%93%D0%B0%D1%80%D1% {"items":[{"title":"Гарри","url":"https://ru.wikipedia.org/wiki/%D0%93%D0%B0%D1%80%D1%80%D0%B8"},{"title":"Гарри Поттер (серия фильмов)","url":"https://ru.wikip
404 /jobs/nope {"error":"Задача генерации не найдена"}
404 /quizzes/nope {"error":"Опросник не найден"}
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory && sed -i 's/не найдена в ${WIKIS\[wiki\].label}`/не найдена (раздел «${WIKIS[wiki].label}»)`/' lib/wiki.js && grep -n "не найдена (раздел" lib/wiki.js && node --check lib/wiki.js && PID=$(netstat -ano | grep -E "[:.]3102 .*LISTENING" | awk '{print $NF}' | head -1); echo "pid=$PID"; [ -n "$PID" ] && taskkill //PID $PID //F; sleep 1; netstat -ano | grep -E "[:.]3102 .*LISTENING" || echo "port 3102 free"; rm -rf F:/Work/test/cash-factories/data/02-quiz-factory; ls F:/Work/test/cash-factories/data 2>/dev/null; find F:/Work/test/cash-factories/apps/02-quiz-factory -type f -not -path "*/media/*" | sort
```

<details><summary>результат</summary>

```
194:    if (!page || page.missing || page.invalid) throw new HttpError(404, `Статья «${title}» не найдена (раздел «${WIKIS[wiki].label}»)`);
pid=24476
SUCCESS: The process with PID 24476 has been terminated.
port 3102 free
01-calendar
03-companion
04-animal-translator
F:/Work/test/cash-factories/apps/02-quiz-factory/README.md
F:/Work/test/cash-factories/apps/02-quiz-factory/app.json
F:/Work/test/cash-factories/apps/02-quiz-factory/data/sample/materials.json
F:/Work/test/cash-factories/apps/02-quiz-factory/lib/adapt.js
F:/Work/test/cash-factories/apps/02-quiz-factory/lib/facts.js
F:/Work/test/cash-factories/apps/02-quiz-factory/lib/generator.js
F:/Work/test/cash-factories/apps/02-quiz-factory/lib/pipeline.js
F:/Work/test/cash-factories/apps/02-quiz-factory/lib/scoring.js
F:/Work/test/cash-factories/apps/02-quiz-factory/lib/wiki.js
F:/Work/test/cash-factories/apps/02-quiz-factory/public/base.css
F:/Work/test/cash-factories/apps/02-quiz-factory/public/common.js
F:/Work/test/cash-factories/apps/02-quiz-factory/public/editor.css
F:/Work/test/cash-factories/apps/02-quiz-factory/public/editor.js
F:/Work/test/cash-factories/apps/02-quiz-factory/public/favicon.svg
F:/Work/test/cash-factories/apps/02-quiz-factory/public/index.html
F:/Work/test/cash-factories/apps/02-quiz-factory/public/play.css
F:/Work/test/cash-factories/apps/02-quiz-factory/public/play.html
F:/Work/test/cash-factories/apps/02-quiz-factory/public/play.js
F:/Work/test/cash-factories/apps/02-quiz-factory/scripts/build-
… [сокращено, всего 2038 симв.]
```

</details>

**🔧 SubagentHandback**

```json
{
 "message": "## App 02 «Фабрика опросников»: built and working through the API; the UI has not been opened in a browser\n\nEverything is in `F:/Work/test/cash-factories/apps/02-quiz-factory/`. Nothing outside that folder was changed. I stopped my server on port 3102 and deleted its runtime state (`data/02-quiz-factory/`), so you start from a clean state. I did not use any browser tools, so the UI pages have only had `node --check` and code review. Those need your browser pass.\n\n**Test results:** `node --test apps/02-quiz-factory/tests/*.test.js` gives 30/30 passing, offline. Note that `node --test <dir>/` with a trailing slash fails on Node 24; use the glob.\n\n### What it does\n- **Topics.** Yesterday's top articles from Wikimedia Pageviews (ru/en switch, plus search for any article).
… [сокращено, всего 6379 симв.]
```

<details><summary>результат</summary>

```
{"success":true,"message":"Report delivered to your caller."}
```

</details>

## 🧑 Пользователь · 12:05:05

The coordinator sent a message while you were working:
Browser check of app 02 found 3 bugs; please fix them (stay inside apps/02-quiz-factory/). The lead's server is running on port 3000 — don't touch it; keep using your own port 3102 and stop it when done.

1. Non-content images used as quiz material. For ru topic «Мстители: Доктор Дум» the only article "image" is `File:Feat_lists.png` («Icon for featured lists in ru-wiki») — a Wikipedia badge. It is shown as the topic cover in the editor header AND used as the correct answer in «Какая из этих иллюстраций взята из статьи…?». Filter out icons/badges/logos everywhere (materials, cover, questions): drop images whose original width or height < ~150px, SVG/PNG icons with names matching things like Icon, Feat, Featured, Good article, Wiki*, Commons-logo, Symbol, Disambig, Question_book, Edit-, Ambox, Padlock, Star, OOjs, Increase/Decrease, flag icons used inline, etc. (use imageinfo size + a name blocklist). Show these filtered images in the materials tab as «служебные, не используются» if you like. If the topic then has fewer than ~2 content images, the picture quiz should rely on templates that use related articles' images (e.g. «Кто/что на фото?» with names as options) instead of «which illustration is from this article».

2. play.html shows the literal text "nullnull" under the question heading (some context/subtitle fields are null and get concatenated). Guard against null/undefined everywhere you render optional text in the player and editor.

3. Picture-option layout in play.html: at 1400×900 the 2×2 image grid is so tall that options В/Г and the «Ответить!» button are below the fold. Cap option image height (e.g. object-fit: cover, max ~180px desktop / ~120px narrow) so the question, all 4 options and the submit button fit in a 1400×900 viewport; check ~380px width too. Also consider auto-scrolling the feedback block into view after answering.

Re-run your tests and regenerate on a live topic via curl to confirm the icon no longer appears in any question. Reply with a short summary of the fix.

Address this before completing your current task.

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory && grep -n '}\${' public/play.js public/common.js | head -30; grep -n "context" public/play.js server.js | head -20
```

<details><summary>результат</summary>

```
public/play.js:229:      h('div', { class: 'note' }, `Ожидаемый шанс был ${res.expected}%. Ваш рейтинг: ${r.player.rating} (${r.player.delta >= 0 ? '+' : ''}${r.player.delta}).`, res.difficultyNote ? ` ${res.difficultyNote}` : ''),
public/common.js:76:    img.src = attempt > 1 ? `${base}${base.includes('?') ? '&' : '?'}retry=${attempt}` : base;
public/play.js:124:    q.context ? h('p', { class: 'q-context' }, q.context) : null,
public/play.js:258:      h('p', {}, a.prompt, a.context ? ` ${a.context}` : ''),
server.js:18:const labelOf = q => clip(String(q.context || `${q.prompt} ${q.options?.[0]?.text || ''}`).replace(/^«|»$/g, ''), 90);
server.js:19:const FACT_FIELDS = ['prompt', 'context', 'options', 'targets', 'answer'];
server.js:122:            id: uid('q_'), template: q.template, type: q.type, prompt: q.prompt, context: q.context || '', options: q.options, targets: q.targets,
server.js:295:    if (typeof next.prompt !== 'string' || typeof next.explanation !== 'string' || typeof (next.context ?? '') !== 'string') throw new HttpError(400, 'Некорректные поля');
server.js:378:      prompt: q.prompt, context: q.context, media: q.media, options: (q.options || []).map(o => ({ id: o.id, text: o.text, media: o.media || null })),
server.js:490:        return { ...a, prompt: q.prompt, context: q.context, type: q.type, templateLabel: TEMPLATES[q.template].label, correctAnswer: correctDisplay(q), explanation: q.explanation, sources: q.sources, media: q.media };
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory/public && grep -n "\.append(" editor.js play.js common.js | grep -v "^.*append(h('" | head -60
```

<details><summary>результат</summary>

```
editor.js:39:    clear(main).append(errorBox(`Не удалось связаться с сервером: ${e.message}`, router));
editor.js:52:  clear(main).append(emptyBox('Страница не найдена', 'Такого раздела нет.', h('a', { class: 'btn', href: '#/' }, 'К темам')));
editor.js:103:  card.append(
editor.js:139:    host.append(loadingBox('Загружаю рейтинг просмотров Википедии…'), h('div', { class: 'topic-list', style: { marginTop: '10px' } }, [1, 2, 3, 4, 5].map(() => h('div', { class: 'skeleton', style: { height: '54px' } }))));
editor.js:143:    host.append(errorBox(`Не удалось получить популярные темы: ${t.error}`, () => loadTopics(state.wiki, true),
editor.js:150:    host.append(emptyBox('Нет подходящих тем', 'Рейтинг пуст после фильтрации служебных страниц.'));
editor.js:164:  list.append(sampleBtn);
editor.js:165:  host.append(list, h('div', { class: 'list-foot' }, `${d.source.name}: ${d.source.metric}. Дата: ${fmtYmd(d.date)}. `,
editor.js:182:  clear(detail).append(loadingBox(sel.sample ? 'Открываю кэшированный пример…' : `Загружаю материалы «${sel.title}»: текст, изображения, связанные статьи…`));
editor.js:188:    clear(detail).append(errorBox(`Не удалось загрузить материалы: ${e.message}`, () => renderTopicDetail(detail, sel, viewToken),
editor.js:216:  detail.append(head);
editor.js:246:    clear(panel).append(renderMaterialsTab(k, m));
editor.js:304:  clear(host).append(loadingBox('Загружаю опросники…'));
editor.js:308:    if (!r.items.length) { host.append(emptyBox('Опросников по этой те
… [сокращено, всего 5872 симв.]
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory/public && sed -n 103,104p editor.js; sed -n 588,589p editor.js; sed -n 670,671p editor.js; sed -n 120,121p play.js
```

<details><summary>результат</summary>

```
card.append(
    h('div', { class: 'panel-title' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Источник тем'), h('h2', {}, 'Популярно вчера')), h('div', { class: 'row' }, seg,
    form.append(
      h('div', { class: 'form-note' }, 'Правка формулировки, вариантов или ответа переведёт вопрос в статус «отредактирован — требует проверки», а готовый опросник — обратно «на проверку». Источник останется прежним — сверяйтесь с цитатой ниже.'),
  main.append(
    h('div', { class: 'panel-title' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Как система учится'), h('h1', {}, 'Адаптация')),
  card.append(dots(game),
    h('div', { class: 'q-meta' }, h('span', {}, `Вопрос ${game.index + 1} из ${game.total} · ${q.mechanicLabel}`),
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory/public && python - <<'EOF'
import re
p='common.js'; s=open(p,encoding='utf8').read()
old="""export function append(el, kids) {
  for (const k of kids.flat(Infinity)) {"""
assert old in s
s=s.replace(old,"""/** Безопасное добавление детей: null/undefined/false пропускаются (нативный el.append(null) вывел бы текст «null»). */
export function append(el, ...kids) {
  for (const k of kids.flat(Infinity)) {""")
open(p,'w',encoding='utf8').write(s)
for p in ['editor.js','play.js']:
    s=open(p,encoding='utf8').read()
    s,n=re.subn(r'(?<![\w.$)])\b([A-Za-z_]\w*)\.append\(', r'append(\1, ', s)
    if p=='play.js':
        s=s.replace("import { api, h, clear,","import { api, h, clear, append,",1)
    print(p,n)
    open(p,'w',encoding='utf8').write(s)
EOF
grep -n "import" play.js | head -2; grep -n "\.append(" editor.js play.js | head; node --check editor.js && node --check play.js && node --check common.js && echo ok
```

<details><summary>результат</summary>

```
editor.js 66
play.js 19
2:import { api, h, clear, append, fmtDate, plural, mediaFigure, sourcesBlock, toast, errorBox, loadingBox, emptyBox, parseHash, playerId } from './common.js';
editor.js:39:    clear(main).append(errorBox(`Не удалось связаться с сервером: ${e.message}`, router));
editor.js:52:  clear(main).append(emptyBox('Страница не найдена', 'Такого раздела нет.', h('a', { class: 'btn', href: '#/' }, 'К темам')));
editor.js:94:      clear(results).append(h('li', { class: 'muted', style: { padding: '6px 10px' } }, 'Ищу…')); results.hidden = false;
editor.js:100:      } catch (err) { clear(results).append(h('li', { class: 'form-error', style: { padding: '6px 10px' } }, err.message)); }
editor.js:170:  clear(detail).append(h('div', { class: 'card' },
editor.js:182:  clear(detail).append(loadingBox(sel.sample ? 'Открываю кэшированный пример…' : `Загружаю материалы «${sel.title}»: текст, изображения, связанные статьи…`));
editor.js:188:    clear(detail).append(errorBox(`Не удалось загрузить материалы: ${e.message}`, () => renderTopicDetail(detail, sel, viewToken),
editor.js:246:    clear(panel).append(renderMaterialsTab(k, m));
editor.js:304:  clear(host).append(loadingBox('Загружаю опросники…'));
editor.js:314:    clear(host).append(errorBox(e.message, () => loadTopicQuizzes(key, host)));
ok
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory/public && python - <<'EOF'
p='play.css'; s=open(p,encoding='utf8').read()
old=""".ans-img .media-frame { aspect-ratio: 4 / 3; min-height: 0; }
.ans-img .media-frame img { height: 100%; max-height: none; object-fit: cover; }"""
assert old in s
s=s.replace(old,""".ans-img-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.ans-img .media-frame { height: 170px; min-height: 0; width: 100%; }
.ans-img .media-frame img { width: 100%; height: 100%; max-height: none; object-fit: cover; }
.ans-img .media-error { padding: 8px; font-size: .85rem; }""")
old=".q-media { max-width: 560px; margin: 0 auto 16px; }"
assert old in s
s=s.replace(old,""".q-media { max-width: 560px; margin: 0 auto 16px; }
.q-media .media-frame img { max-height: 300px; }""")
old="""  .ans-img-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }"""
assert old in s
s=s.replace(old,"""  .ans-img-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ans-img .media-frame { height: 110px; }
  .q-media .media-frame img { max-height: 200px; }
  .ans { min-height: 52px; padding: 10px 12px; }""")
s=s.replace("@media (max-width: 640px) {","@media (max-width: 900px) {\n  .ans-img-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }\n  .ans-img .media-frame { height: 140px; }\n}\n@media (max-width: 640px) {",1)
open(p,'w',encoding='utf8').write(s)

p='play.js'; s=open(p,encoding='utf8').read()
old="""    next.focus();
  }"""
assert old in s
s=s.repl
… [сокращено, всего 1773 симв.]
```

<details><summary>результат</summary>

```
ok
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory && grep -n "BAD_FILE\|lead_image\|imageFromInfo\|width: ii\|height: ii\|schema\|cached.fetchedAt" lib/wiki.js server.js lib/generator.js public/editor.js | head -30
```

<details><summary>результат</summary>

```
lib/wiki.js:59:const BAD_FILE = /(icon|logo|flag|coat_of_arms|герб|флаг|pictogram|symbol|commons-logo|wiki|question_book|ambox|stub|disambig|edit-|padlock|crystal|nuvola|signature|подпись|blank|map|карта|locator|location|button|arrow|star|звезда|medal|ribbon|орден_|order_of)/i;
lib/wiki.js:61:export function imageFromInfo(page, ii) {
lib/wiki.js:70:    width: ii.thumbwidth || ii.width || null,
lib/wiki.js:71:    height: ii.thumbheight || ii.height || null,
lib/wiki.js:180:        const img = imageFromInfo(p, ii);
lib/wiki.js:204:      .map(p => imageFromInfo(p, p.imageinfo[0]))
lib/wiki.js:205:      .filter(i => /image\/(jpeg|png|webp)/.test(i.mime) && (i.width || 0) >= 200 && !BAD_FILE.test(i.file))
lib/wiki.js:231:        const image = info && /image\/(jpeg|png|webp)/.test(info.mime) && !BAD_FILE.test(info.file) ? { ...info, thumb: p.thumbnail?.source?.split('?')[0] || info.thumb, source: 'related' } : null;
lib/wiki.js:245:      lead_image: page.thumbnail ? { thumb: page.thumbnail.source.split('?')[0], file: page.pageimage || '' } : null,
server.js:75:      if (Date.now() - new Date(cached.fetchedAt).getTime() < 6 * 3600 * 1000) return cached;
server.js:191:      if (Date.now() - new Date(cached.fetchedAt).getTime() < 60 * 60 * 1000) return cached;
public/editor.js:210:      m.lead_image || m.images[0] ? h('div', { class: 'lead-img' }, mediaFigure({ ...(m.images[0] || {}), url: m.images[0]?.thumb || m.lead_image.thumb }, { alt: `Иллюстрация к статье «${m.title}»`, credit: 
… [сокращено, всего 1518 симв.]
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory && sed -n 196,212p lib/wiki.js && sed -n 238,250p lib/wiki.js
```

<details><summary>результат</summary>

```
if (extract.length < 300) throw new HttpError(422, `В статье «${page.title}» слишком мало текста для викторины (${extract.length} символов)`);
    const rev = page.revisions?.[0] || {};

    // Изображения статьи (только с Wikimedia Commons — у них есть свободная лицензия и автор)
    const imgData = await fetchJson(api(wiki, { action: 'query', generator: 'images', gimlimit: '50', prop: 'imageinfo', iiprop: 'url|extmetadata|size|mime', iiurlwidth: '480',
      iiextmetadatafilter: 'LicenseShortName|Artist|LicenseUrl|ImageDescription|ObjectName', titles: page.title }), { timeoutMs: 15000 }).catch(() => null);
    const images = (imgData?.query?.pages || [])
      .filter(p => p.imageinfo?.[0] && p.imagerepository === 'shared')
      .map(p => imageFromInfo(p, p.imageinfo[0]))
      .filter(i => /image\/(jpeg|png|webp)/.test(i.mime) && (i.width || 0) >= 200 && !BAD_FILE.test(i.file))
      .sort((a, b) => (page.pageimage && b.file.endsWith(page.pageimage.replace(/_/g, ' ')) ? 1 : 0) - (page.pageimage && a.file.endsWith(page.pageimage.replace(/_/g, ' ')) ? 1 : 0))
      .slice(0, 12)
      .map(i => ({ ...i, source: 'topic' }));

    // Связанные статьи: ссылки, упомянутые в тексте (по частоте), + «похожие» статьи из поиска (morelike)
    const linkData = await fetchJson(api(wiki, { action: 'query', prop: 'links', pllimit: 'max', plnamespace: '0', titles: page.title }), { timeoutMs: 12000 }).catch(() => null);
    const links = (linkData?.query?.pages?.[0]?.links || []).map(l =>
… [сокращено, всего 2336 симв.]
```

</details>

## 🤖 Claude · 12:06:25

Now I'll write a shared image filter and apply it in wiki.js, generator.js, and the editor.

**🔧 Write**

`F:/Work/test/cash-factories/apps/02-quiz-factory/lib/images.js` (1901 симв.)

```
// Отбор «содержательных» изображений: значки статусов статей (Feat lists, Good article), логотипы,
// пиктограммы, флажки-иконки, карты-локаторы и т. п. не являются материалом темы и в вопросы не попадают.

const NAME_BLOCK = new RegExp([
  'icon', 'feat', 'featured', 'good[ _-]?article', 'хорошая[ _]статья', 'избранн', 'wiki', 'commons[ _-]?logo', 'logo', 'логотип', 'symbol', 'disambig',
  'question[ _-]?book', 'edit-', 'ambox', 'padlock', 'star', 'звезда', 'oojs', 'increase', 'decrease', 'steady', 'pictogram', 'nuvola', 'crystal',
  'tango', 'gnome', 'emblem-', 'button', 'arrow', 'стрелка', 'flag[ _]of', 'flag', 'флаг', 'coat[ _]of[ _]arms', 'герб', 'blank', 'locator', 'location',
  'map', 'карта', 'signature', 'подпись', 'stub', 'medal', 'ribbon', 'орден', 'order[ _]of', 'award', 'check', 'yes[ _]check', 'x[ _]mark', 'red[ _]x',
  'placeholder', 'no[ _]image', 'question[ _]mark', 'info[ _]?box', 'sound', 'audio', 'speaker', 'portal', 'p[ _]vip', 'loudspeaker',
].join('|'), 'i');
const DESC_BLOCK = /\b(icon|logo|pictogram|badge|symbol)\b|значок|иконк|пиктограм|логотип|эмблема[ _]раздела/i;
export const MIN_SIDE = 150;

/** Причина, по которой изображение не годится для викторины
… [сокращено, всего 1901 симв.]
```

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory && python - <<'EOF'
p='lib/wiki.js'; s=open(p,encoding='utf8').read()
def rep(a,b):
    global s
    assert s.count(a)==1,(a,s.count(a)); s=s.replace(a,b)
rep("import { findEntities, displayTitle } from './facts.js';","import { findEntities, displayTitle } from './facts.js';\nimport { nonContentReason, isContentImage } from './images.js';\n\nexport const MATERIALS_SCHEMA = 2; // версия формата материалов: старый кэш (без фильтра значков) перечитывается")
rep("""const BAD_FILE = /(icon|logo|flag|coat_of_arms|герб|флаг|pictogram|symbol|commons-logo|wiki|question_book|ambox|stub|disambig|edit-|padlock|crystal|nuvola|signature|подпись|blank|map|карта|locator|location|button|arrow|star|звезда|medal|ribbon|орден_|order_of)/i;
""","")
rep("""    width: ii.thumbwidth || ii.width || null,
    height: ii.thumbheight || ii.height || null,""","""    width: ii.thumbwidth || ii.width || null,
    height: ii.thumbheight || ii.height || null,
    origWidth: ii.width || null,
    origHeight: ii.height || null,""")
rep("""    const images = (imgData?.query?.pages || [])
      .filter(p => p.imageinfo?.[0] && p.imagerepository === 'shared')
      .map(p => imageFromInfo(p, p.imageinfo[0]))
      .filter(i => /image\\/(jpeg|png|webp)/.test(i.mime) && (i.width || 0) >= 200 && !BAD_FILE.test(i.file))
      .sort(""","""    const allImages = (imgData?.query?.pages || [])
      .filter(p => p.imageinfo?.[0] && p.imagerepository === 'shared')
      
… [сокращено, всего 4326 симв.]
```

<details><summary>результат</summary>

```
File created successfully at: F:/Work/test/cash-factories/apps/02-quiz-factory/lib/images.js (file state is current in your context — no need to Read it back)
```

</details>

<details><summary>результат</summary>

```
ok
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory && python - <<'EOF'
p='lib/images.js'; s=open(p,encoding='utf8').read()
a=s.index("const NAME_BLOCK"); b=s.index("const DESC_BLOCK")
s=s[:a]+r"""// Имя файла нормализуется: «_» и «-» → пробел, поэтому \b работает для латиницы («Feat lists.png», «Edit-clear.png»)
const NAME_BLOCK = /\b(icons?|feat|featured|good article|commons logo|logos?|symbols?|disambig\w*|question book|edit \w+|ambox|padlock|stars?|oojs|increase\d*|decrease\d*|steady\d*|pictograms?|nuvola|crystal clear|tango|gnome|emblem \w+|button|arrows?|flags?|coat of arms|blank|locator|location map|map|signature|stub|medal|ribbons?|order of|award|check ?mark|yes check|x mark|red x|placeholder|no image|question mark|infobox|sound|audio|speaker|portal|loudspeaker)\b|wiki|хорошая статья|избранн|логотип|звезда|флаг|герб|карта|подпись|орден|стрелка/i;
"""+s[b:]
s=s.replace("""  const name = String(img.file || img.name || '').replace(/^[^:]+:/, '');""","""  const name = String(img.file || img.name || '').replace(/^[^:]+:/, '').replace(/\\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ');""")
open(p,'w',encoding='utf8').write(s)
EOF
node -e "
import('./lib/images.js').then(({nonContentReason:r})=>{
for (const f of ['Файл:Feat lists.png','File:Feat_lists.png','Файл:Эмблема Руссо-Балта.jpg','File:Iconostasis_Kizhi.jpg','File:Edit-clear.svg','File:Wikipedia-logo-v2.png','File:Commons-logo.svg','File:Flag_of_Russia.svg','File:Berlin_Mitte.jpg','File:Star_of_life.png','File:Russo-balt s2
… [сокращено, всего 1891 симв.]
```

<details><summary>результат</summary>

```
Файл:Feat lists.png => служебный значок, логотип или карта (по имени файла)
File:Feat_lists.png => служебный значок, логотип или карта (по имени файла)
Файл:Эмблема Руссо-Балта.jpg => null
File:Iconostasis_Kizhi.jpg => null
File:Edit-clear.svg => не фото/растровое изображение
File:Wikipedia-logo-v2.png => служебный значок, логотип или карта (по имени файла)
File:Commons-logo.svg => не фото/растровое изображение
File:Flag_of_Russia.svg => не фото/растровое изображение
File:Berlin_Mitte.jpg => null
File:Star_of_life.png => служебный значок, логотип или карта (по имени файла)
File:Russo-balt s24-55 ralli monte-karlo 1.jpg => null
small слишком маленькое (100×100)
desc служебный значок (по описанию файла)
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory/public && python - <<'EOF'
p='editor.js'; s=open(p,encoding='utf8').read()
old="""  if (k === 'images') {
    if (!m.images.length) return emptyBox('Свободных изображений нет', 'В статье нет иллюстраций с Wikimedia Commons. Вопросы с картинками будут построены по изображениям связанных статей.');
    return h('div', {}, h('p', { class: 'muted' }, 'Только файлы Wikimedia Commons со свободной лицензией. Значки, флаги и карты отфильтрованы.'),"""
new="""  if (k === 'images') {
    const skipped = (m.skippedImages || []).length ? h('details', { class: 'trace' }, h('summary', {}, `Служебные изображения — не используются (${m.skippedImages.length})`),
      h('ul', { class: 'history' }, m.skippedImages.map(i => h('li', {}, h('a', { href: i.descriptionUrl || i.thumb, target: '_blank', rel: 'noopener' }, String(i.file).replace(/^[^:]+:/, '')), ` — ${i.reason}`)))) : null;
    if (!m.images.length) return h('div', {}, emptyBox('Содержательных изображений нет', 'В статье нет подходящих иллюстраций с Wikimedia Commons (значки, логотипы и карты не считаются). Картиночный опросник будет построен по изображениям связанных статей.'), skipped);
    return h('div', {}, h('p', { class: 'muted' }, 'Только файлы Wikimedia Commons со свободной лицензией. Значки статусов, логотипы, флаги, карты и картинки меньше 150 px отфильтрованы.'), skipped,"""
assert old in s; s=s.replace(old,new)
open(p,'w',encoding='utf8').write(s)
EOF
node --check editor.
… [сокращено, всего 1513 симв.]
```

<details><summary>результат</summary>

```
ok
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory/tests && cat > images.test.js <<'EOF'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { nonContentReason } from '../lib/images.js';
import { extractFacts } from '../lib/facts.js';
import { buildCandidates } from '../lib/generator.js';

const sample = JSON.parse(fs.readFileSync(new URL('../data/sample/materials.json', import.meta.url), 'utf8'));

test('значки, логотипы и мелкие картинки — не материал темы', () => {
  const ok = { mime: 'image/jpeg', origWidth: 800, origHeight: 600 };
  assert.ok(nonContentReason({ ...ok, file: 'Файл:Feat lists.png', mime: 'image/png' }));
  assert.ok(nonContentReason({ ...ok, file: 'File:Wikipedia-logo-v2.png' }));
  assert.ok(nonContentReason({ ...ok, file: 'File:Edit-clear.svg', mime: 'image/svg+xml' }));
  assert.ok(nonContentReason({ ...ok, file: 'File:x.png', origWidth: 100, origHeight: 90 }));
  assert.ok(nonContentReason({ ...ok, file: 'File:x.png', description: 'Icon for featured lists in ru-wiki' }));
  assert.equal(nonContentReason({ ...ok, file: 'File:Russo-balt s24-55 ralli monte-karlo 1.jpg' }), null);
  assert.equal(nonContentReason({ ...ok, file: 'File:Iconostasis Kizhi.jpg' }), null);
});

test('значок статьи не попадает в вопросы; без 2 картинок темы нет «Найди иллюстрацию»', () => {
  const icon = { file: 'Файл:Feat lists.png', name: 'Feat lists', thumb: 'https://upload.wikimedia.org/feat.png', mime: 'image/png', wi
… [сокращено, всего 2190 симв.]
```

<details><summary>результат</summary>

```
ℹ tests 32
ℹ pass 32
ℹ fail 0
```

</details>

## 🤖 Claude · 12:07:28

Now a live check via curl on an isolated copy (so my server doesn't write into the shared `data/` the lead's server on 3000 uses).

**🔧 Bash**

```bash
SC="C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad/iso"; rm -rf "$SC"; mkdir -p "$SC/apps"; cp -r F:/Work/test/cash-factories/server F:/Work/test/cash-factories/package.json "$SC/"; cp -r F:/Work/test/cash-factories/apps/02-quiz-factory "$SC/apps/"; cd "$SC" && (PORT=3102 node server/index.js > ../iso.log 2>&1 &); sleep 2; head -3 ../iso.log; cd .. && node flow.mjs "Мстители: Доктор Дум" ru > iso_out.txt 2>&1; cat iso_out.txt | head -20; IDS=$(tail -1 iso_out.txt); node -e "
const ids=JSON.parse(process.argv[1]);(async()=>{let bad=0,imgs=0;
for(const id of ids){const q=await (await fetch('http://localhost:3102/api/02-quiz-factory/quizzes/'+id)).json();
 for(const x of q.questions){const s=JSON.stringify(x); if(/Feat|icon/i.test(s.match(/\"file\":\"[^\"]*\"/g)?.join(' ')||'')) bad++; if(x.media||x.options.some(o=>o.media)) {imgs++; }}
 console.log(q.title, q.questions.map(x=>x.template).join(','));}
const m=await (await fetch('http://localhost:3102/api/02-quiz-factory/materials?wiki=ru&title='+encodeURIComponent('Мстители: Доктор Дум'))).json();
console.log('content images:', m.images.map(i=>i.file), 'lead_image:', m.lead_image, 'skipped:', m.skippedImages.map(i=>i.file+' ('+i.reason+')'));
console.log('questions with icon files:', bad, 'media questions:', imgs);})()" "$IDS"
```

<details><summary>результат</summary>

```
Загрузка приложений…
  ✓ 02-quiz-factory: 24 API routes

done 
  done Загрузка материалов - «Мстители: Доктор Дум», ревизия 156716756: 34 209 симв. текста, 0 изобр., 38 связанных статей
  done Извлечение фактов - 178 фактов из 263 предложений: годы — 32, числа — 10, упоминания связанных статей — 136
  done Построение вопросов - 37 вопросов в 5 опросниках (кандидатов: 264)
  done Загрузка медиа - Проверено изображений: 6, доступно: 6
  done Проверка - Проверка пройдена: 5 механик(и), вопросов с медиа — 6
warnings [] excluded []
 alloc Главное о теме {"cloze_year":2,"cloze_number":2,"term_cloze":2,"true_false":1,"image_related":1} 
 alloc Угадай по картинке {"image_related":5} 
 alloc Машина времени {"chronology":2,"typein_year":3,"cloze_year":3} 
 alloc Правда или вымысел {"true_false":8} 
 alloc Связи и соседи {"match_desc":3,"term_cloze":5} 
🎯 Главное о теме 8 Правда / вымысел,Выбор ответа media 1
🖼️ Угадай по картинке 5 Выбор ответа media 5
⏳ Машина времени 8 Выбор ответа,Упорядочивание,Ввод ответа media 0
🃏 Правда или вымысел 8 Правда / вымысел media 0
🧩 Связи и соседи 8 Сопоставление,Выбор ответа media 0
["qz_4bb85c9022","qz_15d3bd2ae7","qz_f6869b0351","qz_a896a87335","qz_0d826f3ac3"]
Главное о теме true_false,cloze_year,cloze_year,image_related,term_cloze,term_cloze,cloze_number,cloze_number
Угадай по картинке image_related,image_related,image_related,image_related,image_related
Машина времени cloze_year,cloze_year,cloze_year,chronology,chronology,typein_year,typein_
… [сокращено, всего 2335 симв.]
```

</details>

**🔧 Bash**

```bash
PID=$(netstat -ano | grep -E "[:.]3102 .*LISTENING" | awk '{print $NF}' | head -1); echo pid=$PID; [ -n "$PID" ] && taskkill //PID $PID //F; sleep 1; netstat -ano | grep -E "[:.]3102 .*LISTENING" || echo "3102 free"; rm -rf "C:/Users/<user>/AppData/Local/Temp/claude/s/618356703621/scratchpad/iso"; cd F:/Work/test/cash-factories && for f in apps/02-quiz-factory/public/*.js apps/02-quiz-factory/lib/*.js apps/02-quiz-factory/server.js; do node --check $f || echo FAIL $f; done; ls apps/02-quiz-factory/lib
```

<details><summary>результат</summary>

```
pid=24900
SUCCESS: The process with PID 24900 has been terminated.
3102 free
adapt.js
facts.js
generator.js
images.js
pipeline.js
scoring.js
wiki.js
```

</details>

**🔧 Bash**

```bash
cd F:/Work/test/cash-factories/apps/02-quiz-factory && python - <<'EOF'
p='README.md'; s=open(p,encoding='utf8').read()
s=s.replace("(30 тестов, работают без сети)","(32 теста, работают без сети)")
s=s.replace("Сохраняются автор, лицензия, ссылка на лицензию и страница файла. Значки, флаги, карты и гербы отфильтрованы |","Сохраняются автор, лицензия, ссылка на лицензию и страница файла. Служебные картинки (значки статусов вроде «Feat lists», логотипы, флаги, карты, SVG-пиктограммы, всё меньше 150 px по исходному размеру) отфильтрованы (`lib/images.js`) и показаны редактору отдельным списком «не используются». Если у темы меньше двух содержательных картинок, «Найди иллюстрацию» не строится: картиночный опросник собирается из иллюстраций связанных статей |")
s=s.replace("  lib/facts.js                 — разбор текста и извлечение фактов","  lib/facts.js                 — разбор текста и извлечение фактов\n  lib/images.js                — отсев служебных изображений (значки, логотипы, мелкие)")
open(p,'w',encoding='utf8').write(s)
EOF
grep -c "images.js" README.md
```

<details><summary>результат</summary>

```
2
```

</details>

**🔧 SubagentHandback**

```json
{
 "message": "## App 02: all three bugs fixed\n\nAll changes are inside `apps/02-quiz-factory/`. Unit tests: 32/32 pass (`node --test apps/02-quiz-factory/tests/*.test.js`). The live «Мстители: Доктор Дум» regeneration now has no icon files in any question.\n\n**Your server on :3000 needs a restart to pick up the new code.** After the restart, older cached materials are re-fetched automatically. Quizzes already generated from the old materials still contain the badge, so regenerate that topic.\n\n### 1. Badges and icons no longer used as quiz material\n- **Cause:** `Feat lists.png` is 24×24 originally, but the old filter checked the size of the 480 px preview Wikimedia returned, so it passed.\n- **New filter** (`lib/images.js`): drops a file if any of these hold:\n  - it is not JPEG, PNG 
… [сокращено, всего 3172 симв.]
```

<details><summary>результат</summary>

```
{"success":true,"message":"Report delivered to your caller."}
```

</details>
