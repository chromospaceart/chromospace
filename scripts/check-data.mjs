// Checks the data the site reads. Run before every commit:  node scripts/check-data.mjs
// Exits with an error if a JSON file is broken, an image is missing or a week does not add up.

import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const errors = [], notes = [];
const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !isNaN(Date.parse(d));
const exists = async p => { try { await fs.access(path.join(ROOT, p.split('?')[0])); return true; } catch { return false; } };
async function read(name, required) {
  try { return JSON.parse(await fs.readFile(path.join(ROOT, 'data', name), 'utf8')); }
  catch (e) { if (required || e.code !== 'ENOENT') errors.push(`data/${name}: ${e.message}`); return null; }
}

const sales = await read('sales.json', true);
if (sales) {
  const seen = new Set();
  for (const d of sales.days || []) {
    if (!isDate(d.date)) errors.push(`sales.json: bad date "${d.date}"`);
    if (seen.has(d.date)) errors.push(`sales.json: ${d.date} appears twice`); seen.add(d.date);
    if (!Array.isArray(d.sales) || !d.sales.length) errors.push(`sales.json: ${d.date} has no sales`);
    if (d.post && !(await exists(d.post))) errors.push(`sales.json ${d.date}: post image not found (${d.post})`);
    for (const s of d.sales || []) {
      const who = `sales.json ${d.date} ${s.artist || '?'}`;
      if (!s.artist) errors.push(`${who}: artist missing`);
      if (!s.price) errors.push(`${who}: price missing`);
      if (!['primary', 'secondary'].includes(s.type)) errors.push(`${who}: type "${s.type}"`);
      if (!s.image || !(await exists(s.image))) errors.push(`${who}: image not found (${s.image})`);
    }
  }
  notes.push(`sales: ${(sales.days || []).length} day(s), latest ${(sales.days || []).map(d => d.date).sort().pop() || 'none'}`);
}

const market = await read('market.json', true);
if (market) {
  const seen = new Set();
  for (const w of market.weeks || []) {
    if (!isDate(w.start) || !isDate(w.end) || w.end < w.start) errors.push(`market.json: bad week ${w.start} → ${w.end}`);
    if (seen.has(w.start)) errors.push(`market.json: week ${w.start} appears twice`); seen.add(w.start);
    for (const k of ['primary', 'secondary', 'total']) if (!(typeof w[k] === 'number' && w[k] >= 0)) errors.push(`market.json ${w.start}: ${k} is not a number`);
    if (Math.abs(w.primary + w.secondary - w.total) > 2) errors.push(`market.json ${w.start}: primary + secondary = ${w.primary + w.secondary}, total says ${w.total}`);
  }
  notes.push(`market: ${(market.weeks || []).length} week(s), latest ${(market.weeks || []).map(w => w.start).sort().pop() || 'none'}`);
}

const physical = await read('physical.json', false);
if (physical) {
  const ids = new Set();
  for (const p of physical.items || []) {
    if (ids.has(p.id)) errors.push(`physical.json: ${p.id} appears twice`); ids.add(p.id);
    for (const f of [p.image, p.thumb, ...(p.gallery || []).flatMap(g => [g.src, g.thumb])].filter(Boolean)) if (!(await exists(f))) errors.push(`physical.json ${p.id}: file not found (${f})`);
  }
  notes.push(`physical works: ${(physical.items || []).length}`);
}
for (const name of ['nfts.json', 'featured.json', 'artists.json', 'exclude.json']) await read(name, name === 'nfts.json');

// Copies of live works: every file is there and is the one that was checked.
const live = await read('live.json', false);
if (live) {
  const { createHash } = await import('node:crypto');
  const { readFile } = await import('node:fs/promises');
  const sums = live.checksums || {};
  for (const [file, want] of Object.entries(sums)) {
    if (!(await exists(file))) { errors.push(`live.json: file not found (${file})`); continue; }
    const sum = createHash('sha256').update(await readFile(new URL('../' + file, import.meta.url))).digest('hex');
    if (sum !== want) errors.push(`live.json: ${file} does not match its checksum`);
  }
  for (const [key, v] of Object.entries(live.items || {})) {
    if (v.off) continue;
    if (!v.file || !sums[v.file]) errors.push(`live.json ${key}: ${v.file} is not in checksums`);
  }
  notes.push(`live works with a copy: ${Object.values(live.items || {}).filter(v => v.file).length}`);
}

notes.forEach(n => console.log(n));
if (errors.length) { console.error(`\n${errors.length} problem(s):`); errors.forEach(e => console.error('  - ' + e)); process.exit(1); }
console.log('Data OK');
