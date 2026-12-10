// Cuts the works out of a daily post image (the 2 x 2 sheet with cream mats).
//
//   node scripts/split-post.mjs inbox/daily/2026-12-10/post.jpg inbox/daily/2026-12-10
//
// Writes 01.png, 02.png ... in reading order.
// The crops are only as large as the post, so prefer the original images when you have them.
// Captions (artist, title, price, type) are not read here: transcribe them into sales.json.

import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const [src, out] = process.argv.slice(2);
if (!src || !out) { console.error('Usage: node scripts/split-post.mjs <post image> <output folder>'); process.exit(1); }

const { data, info } = await sharp(src).rotate().removeAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height, px = i => [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];

// The cream mats: bright and almost without colour.
const mat = new Uint8Array(W * H);
for (let i = 0; i < W * H; i++) {
  const [r, g, b] = px(i), max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max > 215 && (max - min) * 255 < 40 * max) mat[i] = 1;
}

// Bounding box of every connected cream area; the mats are the large ones.
const seen = new Uint8Array(W * H), stack = new Int32Array(W * H), boxes = [];
for (let start = 0; start < W * H; start++) {
  if (!mat[start] || seen[start]) continue;
  let n = 0, x0 = W, x1 = 0, y0 = H, y1 = 0;
  stack[n++] = start; seen[start] = 1;
  while (n) {
    const i = stack[--n], x = i % W, y = (i - x) / W;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (x > 0 && mat[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack[n++] = i - 1; }
    if (x < W - 1 && mat[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack[n++] = i + 1; }
    if (y > 0 && mat[i - W] && !seen[i - W]) { seen[i - W] = 1; stack[n++] = i - W; }
    if (y < H - 1 && mat[i + W] && !seen[i + W]) { seen[i + W] = 1; stack[n++] = i + W; }
  }
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  if (w * h > W * H * 0.04) boxes.push({ x: x0, y: y0, w, h });
}
// A work with a white background is a cream area of its own, inside its mat: keep only the outer boxes.
const inside = (a, b) => a !== b && a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
for (let k = boxes.length - 1; k >= 0; k--) if (boxes.some(b => inside(boxes[k], b))) boxes.splice(k, 1);
if (!boxes.length) { console.error('No mats found: is this a daily post sheet?'); process.exit(1); }
const rowH = Math.max(...boxes.map(b => b.h));
boxes.sort((a, b) => Math.round(a.y / rowH) - Math.round(b.y / rowH) || a.x - b.x);   // reading order

await fs.mkdir(out, { recursive: true });
const median = a => a.sort((p, q) => p - q)[a.length >> 1];
let i = 0;
for (const { x, y, w, h } of boxes) {
  const name = String(++i).padStart(2, '0');
  // The mat colour, from a patch near its corner; the work is whatever differs from it.
  const patch = [[], [], []];
  for (let yy = 8; yy < 18; yy++) for (let xx = 8; xx < 18; xx++) px((y + yy) * W + x + xx).forEach((v, c) => patch[c].push(v));
  const colour = patch.map(median);
  const cols = new Int32Array(w), rows = new Int32Array(h);
  for (let yy = 6; yy < h - 6; yy++) for (let xx = 6; xx < w - 6; xx++) {
    const p = px((y + yy) * W + x + xx);
    if (Math.abs(p[0] - colour[0]) + Math.abs(p[1] - colour[1]) + Math.abs(p[2] - colour[2]) > 30) { cols[xx]++; rows[yy]++; }
  }
  const hit = (a, t) => { const k = []; a.forEach((v, j) => { if (v > t) k.push(j); }); return k; };
  const cx = hit(cols, h * 0.25), ry = hit(rows, w * 0.12);
  if (!cx.length || !ry.length) { console.log(`${name}: nothing found inside the mat, skipped`); continue; }
  // Step inside the thin gold frame (left, top) and its drop shadow (right, bottom). Both scale with the sheet.
  const near = Math.ceil(W * 0.0035), far = Math.ceil(W * 0.0105);
  const left = x + cx[0] + near, right = x + cx[cx.length - 1] - far, top = y + ry[0] + near, bottom = y + ry[ry.length - 1] - far;
  await sharp(src).rotate().extract({ left, top, width: right - left, height: bottom - top }).png().toFile(path.join(out, `${name}.png`));
  console.log(`${name}.png  ${right - left} x ${bottom - top}`);
}
