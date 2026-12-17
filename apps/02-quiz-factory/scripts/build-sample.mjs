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
  if (!res.ok) throw new Error(`HTTP ${res.status} ${img.thumb}`);
  fs.writeFileSync(path.join(mediaDir, name), Buffer.from(await res.arrayBuffer()));
  return { ...img, originalThumb: img.thumb, thumb: `sample-media/${name}` };
}
const images = [];
for (const img of m.images.slice(0, 6)) { try { images.push(await download(img)); } catch (e) { console.warn(e.message); } }
const related = [];
let relImgs = 0;
for (const r of m.related) {
  if (r.image && relImgs < 12) {
    try { related.push({ ...r, image: await download(r.image) }); relImgs++; continue; } catch (e) { console.warn(e.message); }
  }
  related.push({ ...r, image: null });
}

let popularity = null;
try {
  const top = await wiki.topArticles(w);
  const a = top.articles.find(x => x.article === m.title.replace(/ /g, '_'));
  if (a) {
    const series = await wiki.dailySeries(w, a.article, top.date);
    popularity = { views: a.views, rank: a.rank, date: top.date, series, ...explainPopularity(series, a.views), source: { name: 'Wikimedia Pageviews API', url: top.url } };
  }
} catch (e) { console.warn('popularity:', e.message); }

const out = { ...m, images, related, popularity, sample: true, sampleNote: `Кэшированный пример: материалы статьи «${m.title}» сохранены ${m.fetchedAt.slice(0, 10)} и работают без сети.` };
fs.writeFileSync(path.join(outDir, 'materials.json'), JSON.stringify(out, null, 1));
console.log(`Готово: ${m.title}, rev ${m.revid}, изображений ${images.length} + ${relImgs}, популярность: ${popularity ? popularity.views : '—'}`);
