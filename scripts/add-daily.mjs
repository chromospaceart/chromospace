// Adds one day of sales to the home page.
//
//   node scripts/add-daily.mjs inbox/daily/2026-12-10
//
// The folder holds the images of the works and one data file:
//   sales.json  [{ "artist": "@handle", "title": "...", "price": "350 tez", "type": "primary", "url": "", "image": "01.png" }, ...]
//   sales.csv   artist,title,price,type,url,image      (url and image are optional)
// Without an "image" value, images are paired with the rows in file-name order.
// The date comes from the folder name, or from --date YYYY-MM-DD.
// The post itself (the sheet with the four works) is kept too: pass --post <image>, or leave it in the folder as post.jpg.
// Result: sales/<date>/NN.webp and sales/<date>/post.webp (max 1000 px, no metadata) and a new entry in data/sales.json.
// Running it again for the same date replaces that day (the post is kept when no new one is given).

import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { parseCSV } from './lib-csv.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const IMG = /\.(png|jpe?g|webp|gif|avif)$/i;
const fail = m => { console.error('Error: ' + m); process.exit(1); };

async function main() {
  const args = process.argv.slice(2), opt = {};
  let dir;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--date' || args[i] === '--post') opt[args[i].slice(2)] = args[++i];
    else if (args[i].startsWith('--')) fail(`unknown option ${args[i]}`);
    else dir ??= args[i];
  }
  if (!dir) fail('give the folder, e.g. node scripts/add-daily.mjs inbox/daily/2026-12-10');
  const date = opt.date ?? path.basename(path.resolve(dir));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date))) fail(`"${date}" is not a date like 2026-12-10: rename the folder or pass --date`);

  const files = (await fs.readdir(dir)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  let rows;
  if (files.includes('sales.json')) {
    const j = JSON.parse(await fs.readFile(path.join(dir, 'sales.json'), 'utf8'));
    rows = Array.isArray(j) ? j : j.sales;
  } else if (files.includes('sales.csv')) {
    rows = parseCSV(await fs.readFile(path.join(dir, 'sales.csv'), 'utf8'));
  } else fail(`no sales.json or sales.csv in ${dir}. Write one from the post (artist, title, price, type), then run again.`);
  if (!Array.isArray(rows) || !rows.length) fail('the data file lists no sales');

  const isPost = f => /^post\./i.test(f);
  const images = files.filter(f => IMG.test(f) && !isPost(f));
  const inFolder = files.find(f => IMG.test(f) && isPost(f));
  const postSrc = opt.post ? path.resolve(opt.post) : inFolder ? path.join(dir, inFolder) : null;
  if (postSrc) { try { await fs.access(postSrc); } catch { fail(`post image "${postSrc}" not found`); } }
  const outDir = path.join(ROOT, 'sales', date), postRel = `sales/${date}/post.webp`;
  const oldPost = postSrc ? null : await fs.readFile(path.join(ROOT, postRel)).catch(() => null);
  await fs.rm(outDir, { recursive: true, force: true });
  await fs.mkdir(outDir, { recursive: true });
  if (postSrc) await sharp(postSrc, { animated: false }).rotate().resize({ width: 1000, height: 1000, fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 }).toFile(path.join(ROOT, postRel));
  else if (oldPost) await fs.writeFile(path.join(ROOT, postRel), oldPost);
  const hasPost = !!(postSrc || oldPost);

  const sales = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], n = String(i + 1).padStart(2, '0');
    let artist = String(r.artist || r.handle || '').trim();
    if (!artist) fail(`sale ${n}: artist is missing`);
    if (!artist.startsWith('@') && !/\s/.test(artist)) artist = '@' + artist;
    const type = String(r.type || '').trim().toLowerCase();
    if (!['primary', 'secondary'].includes(type)) fail(`sale ${n} (${artist}): type must be "primary" or "secondary", got "${r.type || ''}"`);
    const price = String(r.price || '').trim();
    if (!price) fail(`sale ${n} (${artist}): price is missing`);
    const src = r.image ? r.image : images[i];
    if (!src) fail(`sale ${n} (${artist}): no image. The folder has ${images.length} image(s) for ${rows.length} sale(s).`);
    const srcPath = path.join(dir, src);
    try { await fs.access(srcPath); } catch { fail(`sale ${n} (${artist}): image "${src}" not found in ${dir}`); }
    const out = path.join(outDir, `${n}.webp`);
    await sharp(srcPath, { animated: false }).rotate().resize({ width: 1000, height: 1000, fit: 'inside', withoutEnlargement: true }).webp({ quality: 86 }).toFile(out);
    const sale = { artist, title: String(r.title || '').trim(), price, type, image: `sales/${date}/${n}.webp` };
    if (r.url && /^https?:\/\//.test(String(r.url).trim())) sale.url = String(r.url).trim();
    sales.push(sale);
  }
  if (!rows.some(r => r.image) && images.length !== rows.length) console.warn(`Note: ${images.length} images in the folder, ${rows.length} sales in the data file.`);

  const file = path.join(ROOT, 'data', 'sales.json');
  const data = JSON.parse(await fs.readFile(file, 'utf8'));
  data.days = (data.days || []).filter(d => d.date !== date);
  data.days.push(hasPost ? { date, post: postRel, sales } : { date, sales });
  data.days.sort((a, b) => b.date.localeCompare(a.date));
  await fs.writeFile(file, JSON.stringify(data, null, 1) + '\n');
  console.log(`Added ${date}: ${sales.length} sales${hasPost ? ', with the post' : ', no post image'}`);
  sales.forEach(s => console.log(`  ${s.artist} · ${s.title} · ${s.price} · ${s.type}`));
}
main().catch(e => fail(e.message));
