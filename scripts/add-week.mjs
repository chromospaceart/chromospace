// Adds one week to the weekly chart on the home page.
//
//   node scripts/add-week.mjs --start 2026-12-07 --end 2026-12-13 --csv inbox/weekly/report.csv --sales 1502
//   node scripts/add-week.mjs --start 2026-12-07 --end 2026-12-13 --primary 9120 --secondary 301554 --sales 1502 --artists 235
//
// With --csv (one row per artist) the totals are added up from the file. Columns are found by name:
//   artist | handle | username | name      the artist
//   primary...                              primary sales in USD
//   secondary...                            secondary sales in USD
//   sales | count | n_sales                 number of sales (optional)
// --primary, --secondary, --sales, --artists and --chains "Ethereum,Tezos" override or complete the file.
// Result: the week in data/market.json and, with a CSV, the per-artist rows in data/weekly/<start>.json.
// Running it again for the same start date replaces that week.

import fs from 'node:fs/promises';
import path from 'node:path';
import { parseCSV } from './lib-csv.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const fail = m => { console.error('Error: ' + m); process.exit(1); };
const arg = (name) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : undefined; };
const money = v => { const s = String(v ?? '').replace(/[^0-9.,-]/g, ''); if (!s) return 0;
  // "1.234,56" (EU) or "1,234.56" (US)
  const eu = /,\d{1,2}$/.test(s) && !/\.\d{1,2}$/.test(s);
  return Number(eu ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')) || 0; };
const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !isNaN(Date.parse(d));

async function main() {
  const start = arg('start'), end = arg('end');
  if (!isDate(start) || !isDate(end)) fail('give --start and --end as dates like 2026-12-07');
  if (end < start) fail('--end is before --start');

  let primary, secondary, sales, artists, rows = null;
  const csv = arg('csv');
  if (csv) {
    const data = parseCSV(await fs.readFile(csv, 'utf8'));
    if (!data.length) fail(`${csv} has no rows`);
    const cols = Object.keys(data[0]);
    const find = re => cols.find(c => re.test(c));
    const cArtist = find(/artist|handle|username|^name$/), cPrim = find(/primary/), cSec = find(/secondary/), cSales = find(/^(sales|count|n_sales|num_sales|sales_count|#sales)$/);
    if (!cArtist || !cPrim || !cSec) fail(`could not find the artist / primary / secondary columns in ${csv}. Columns found: ${cols.join(', ')}. Pass the totals with --primary and --secondary instead, or rename the columns.`);
    rows = data.map(r => ({ artist: r[cArtist], primary: money(r[cPrim]), secondary: money(r[cSec]), ...(cSales ? { sales: Math.round(money(r[cSales])) } : {}) }))
      .filter(r => r.artist).map(r => ({ ...r, total: +(r.primary + r.secondary).toFixed(2) })).sort((a, b) => b.total - a.total);
    primary = rows.reduce((s, r) => s + r.primary, 0);
    secondary = rows.reduce((s, r) => s + r.secondary, 0);
    artists = rows.length;
    if (cSales) sales = rows.reduce((s, r) => s + (r.sales || 0), 0);
  }
  if (arg('primary') != null) primary = money(arg('primary'));
  if (arg('secondary') != null) secondary = money(arg('secondary'));
  if (arg('sales') != null) sales = Math.round(money(arg('sales')));
  if (arg('artists') != null) artists = Math.round(money(arg('artists')));
  if (primary == null || secondary == null) fail('no figures: pass --csv, or --primary and --secondary');

  const week = { start, end, primary: Math.round(primary), secondary: Math.round(secondary), total: arg('total') != null ? Math.round(money(arg('total'))) : Math.round(primary + secondary) };
  if (sales != null) week.sales = sales;
  if (artists != null) week.artists = artists;

  const file = path.join(ROOT, 'data', 'market.json');
  const data = JSON.parse(await fs.readFile(file, 'utf8'));
  const prev = (data.weeks || []).filter(w => w.start < start).sort((a, b) => a.start.localeCompare(b.start)).pop();
  const chains = arg('chains') ? arg('chains').split(',').map(s => s.trim()).filter(Boolean) : prev && prev.chains;
  if (chains) week.chains = chains;
  data.weeks = (data.weeks || []).filter(w => w.start !== start);
  data.weeks.push(week);
  data.weeks.sort((a, b) => a.start.localeCompare(b.start));
  await fs.writeFile(file, JSON.stringify(data, null, 1) + '\n');

  if (rows) {
    await fs.mkdir(path.join(ROOT, 'data', 'weekly'), { recursive: true });
    await fs.writeFile(path.join(ROOT, 'data', 'weekly', `${start}.json`), JSON.stringify({ start, end, artists: rows }, null, 1) + '\n');
  }
  console.log(`Week ${start} → ${end}: primary $${week.primary.toLocaleString('en-US')}, secondary $${week.secondary.toLocaleString('en-US')}, total $${week.total.toLocaleString('en-US')}` +
    (week.sales != null ? `, ${week.sales} sales` : '') + (week.artists != null ? `, ${week.artists} artists` : ''));
  if (prev) console.log(`Previous week (${prev.start}): total $${prev.total.toLocaleString('en-US')}`);
}
main().catch(e => fail(e.message));
