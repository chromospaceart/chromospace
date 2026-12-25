// Daily update of data/nfts.json. Runs in GitHub Actions (see .github/workflows/update-nfts.yml).
// Node 20+, needs `sharp`, `ffmpeg` and the GitHub CLI `gh`.
//
// 1. Reads what the wallet holds from the Ethereum blockchain (scripts/chain.mjs): the works already on the site,
//    each checked to be still there, plus every NFT received since the last run ("block" in data/nfts.json),
//    minus data/exclude.json. Hidden NFTs are remembered in "hidden", so taking one off the list shows it again.
// 2. With an OPENSEA_API_KEY secret, asks OpenSea for each token's current image (dynamic NFTs such as
//    LAYERS change over time, and some original hosts are gone) and for collection creators.
// 3. Names the artist from data/artists.json, then the token metadata, then the collection name.
// 4. Makes a small .webp thumbnail per token in thumbs/ (first frame for videos) and a large one in views/,
//    so the site shows a work from its own files and does not wait for OpenSea's image server.
// 5. Keeps a full-resolution copy of every image and video as assets of the GitHub release "archive"
//    (listed in data/archive.json), so the originals survive even if their hosts close.
// 6. Writes data/artists-report.json: what OpenSea says about who made each collection, for checking.
// If no Ethereum node can be reached, the script exits without touching existing data. For the first
// days it only leaves a warning; it fails (and GitHub sends an email) when the data is older than STALE_DAYS.

import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { ChainUnavailable, contractName, headBlock, held as heldNow, metadata, pool as each, transfersTo } from './chain.mjs';

const run = promisify(execFile);
const WALLET = '0xb884ad7ab6af74693fec7f364eb8bfb31fc7ecea';
const OS_API = 'https://api.opensea.io/api/v2';
const OS_KEY = process.env.OPENSEA_API_KEY || '';
const REPO = process.env.GITHUB_REPOSITORY || 'chromospaceart/chromospace';
const RELEASE = 'archive';
const ARCHIVE_ON = process.env.GITHUB_ACTIONS === 'true' && !!process.env.GH_TOKEN; // only inside GitHub Actions
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DATA = path.join(ROOT, 'data');
const THUMBS = path.join(ROOT, 'thumbs');
const VIEWS = path.join(ROOT, 'views');   // the large image shown in a work's sheet
const STALE_DAYS = 3;
const MAX_NEW_THUMBS = 400;
const PARALLEL = 6;
const THUMB_WIDTH = 640;
const VIEW_SIZE = 1600;
const ARCHIVE_MINUTES = 45;          // time budget per run; the rest continues the next night
const ARCHIVE_MAX_BYTES = 1.5e9;     // GitHub release assets must stay under 2 GB
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 chromospace-bot';
const GATEWAYS = ['https://ipfs.io/ipfs/', 'https://ipfs.filebase.io/ipfs/', 'https://w3s.link/ipfs/', 'https://dweb.link/ipfs/', 'https://gateway.pinata.cloud/ipfs/', 'https://4everland.io/ipfs/'];
// Contracts shared by many artists: the creator is looked up per token.
const SHARED = new Set([
  '0x3b3ee1931dc30c1957379fac9aba94d1c48a5405', // Foundation
  '0xabb3738f04dc2ec20f4ae4462c3d069d02ae045b', // KnownOrigin
  '0x495f947276749ce646f68ac8c248420045cb7b5e', // OpenSea Shared Storefront
  '0x7c78f67700e700b4005c8a3d920a1a99e6004800'  // Art Blocks Studio
]);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const lower = s => String(s || '').toLowerCase();
const started = Date.now();

async function getJSON(url, headers = {}, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { accept: 'application/json', 'user-agent': UA, ...headers }, signal: AbortSignal.timeout(30000) });
      if (res.status === 429) { await sleep(4000 * (i + 1)); continue; }
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.json();
    } catch (e) {
      if (i === tries - 1) throw e;
      await sleep(2000 * (i + 1));
    }
  }
  throw new Error(`Gave up on ${url}`);
}
const osGet = p => getJSON(OS_API + p, { 'x-api-key': OS_KEY });

/* ---------- URLs ---------- */
function ipfsPath(u) {
  if (u.startsWith('ipfs://')) return u.slice(7).replace(/^ipfs\//, '');
  const m = u.match(/^https?:\/\/[^/]+\/ipfs\/(.+)$/);
  if (m) return m[1];
  const sub = u.match(/^https?:\/\/(b[a-z2-7]{50,})\.ipfs\.[^/]+\/?(.*)$/);
  return sub ? sub[1] + (sub[2] ? '/' + sub[2] : '') : null;
}
function candidates(u) {
  if (!u || typeof u !== 'string') return [];
  if (u.startsWith('data:')) return [u];
  if (u.startsWith('ar://')) return ['https://arweave.net/' + u.slice(5)];
  const p = ipfsPath(u);
  if (p) return [...new Set([u.startsWith('http') ? u : null, ...GATEWAYS.map(g => g + p)].filter(Boolean))];
  return [u];
}
function publicUrl(u) {
  if (!u) return '';
  const p = ipfsPath(u);
  const url = p ? GATEWAYS[0] + p : (candidates(u)[0] || '');
  return url.startsWith('data:') && url.length > 4000 ? '' : url;
}
// OpenSea's image CDN (i2c.seadn.io) answers a link without a width with a 500 px square crop of the
// work. With ?w= it keeps the proportions (it serves 750, 1000, 2000 or 4000 px, never larger than the
// image it holds). So every link to it carries a width. Its copy is a re-encoded one, not the original.
const isSeaCdn = u => typeof u === 'string' && /^https?:\/\/i2c\.seadn\.io\//.test(u);
const seaSized = (u, w) => isSeaCdn(u) ? u.split('?')[0] + '?w=' + w : (u || '');
const SEA_VIEW = 1600, SEA_MAX = 4000;   // asking for 1600 returns the 2000 px version

/* ---------- Artists ---------- */
// The artist named by the token's own metadata, or ''.
function artistInMetadata(md) {
  const attr = Array.isArray(md.attributes) && md.attributes.find(a => /^(artist|creator|created by|artist name)$/i.test(String(a.trait_type || '')));
  const fromMd = md.artist || md.created_by || md.creator || md.artist_name || (attr && attr.value);
  if (fromMd && typeof fromMd === 'string' && !/^0x[0-9a-f]{40}$/i.test(fromMd.trim())) return fromMd.trim();
  return '';
}
function artistFor(by, collection, contract, key, map, before) {
  if (map.tokens[key]) return map.tokens[key];
  if (map.contracts[contract]) return map.contracts[contract];
  if (by) return by;
  if (map.collections[collection]) return map.collections[collection];
  if (before) return before;   // already on the site under this name
  const named = collection.match(/\bby\s+(.+)$/i);
  if (named) return named[1].trim();
  return collection || 'Unattributed';
}

/* ---------- Downloads ---------- */
async function download(url) {
  if (url.startsWith('data:')) {
    const comma = url.indexOf(',');
    const meta = url.slice(5, comma), body = url.slice(comma + 1);
    return { buf: meta.includes(';base64') ? Buffer.from(body, 'base64') : Buffer.from(decodeURIComponent(body)), type: meta.split(';')[0] };
  }
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'image/*,video/*,*/*;q=0.8' }, redirect: 'follow', signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const type = (res.headers.get('content-type') || '').toLowerCase();
  if (/text\/html|json/.test(type)) throw new Error(`not an image (${type})`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > 150 * 1024 * 1024) throw new Error('file too large for a thumbnail');
  return { buf, type };
}
async function toWebp(input, file, width = THUMB_WIDTH, height = Math.round(THUMB_WIDTH * 1.25), quality = 80) {
  await sharp(input, { animated: false, limitInputPixels: 4e8 })
    .rotate()
    .resize({ width, height, fit: 'inside', withoutEnlargement: true })
    .webp({ quality })
    .toFile(file);
}
async function videoFrame(buf) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cs-'));
  const src = path.join(dir, 'in'), out = path.join(dir, 'frame.png');
  try {
    await fs.writeFile(src, buf);
    try { await run('ffmpeg', ['-v', 'error', '-y', '-ss', '1', '-i', src, '-frames:v', '1', out], { timeout: 90000 }); }
    catch { await run('ffmpeg', ['-v', 'error', '-y', '-i', src, '-frames:v', '1', out], { timeout: 90000 }); }
    return await fs.readFile(out);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}
const thumbFailures = [];
// Makes the thumbnail and, from the same download, the large view. Returns { url, view }: view is 'made',
// 'animated' (a moving image keeps its own address: a still would freeze it) or '' (could not be made).
async function makeThumb(sources, file, label, viewFile) {
  const reasons = [];
  for (const src of sources) {
    for (const url of candidates(src)) {
      try {
        const { buf, type } = await download(url);
        let img = buf, video = false;
        try { await toWebp(img, file); }
        catch (e) {
          if (/video|octet-stream|mp4|quicktime|webm/.test(type) || !type) { img = await videoFrame(buf); video = true; await toWebp(img, file); }
          else throw e;
        }
        let view = '';
        if (viewFile) {
          try {
            const meta = await sharp(img, { limitInputPixels: 4e8 }).metadata();
            if (!video && ((meta.pages || 1) > 1 || /image\/gif/.test(type) || /\.gif($|\?)/i.test(url))) view = 'animated';
            else { await toWebp(img, viewFile, VIEW_SIZE, VIEW_SIZE, 82); view = 'made'; }
          } catch { view = ''; }
        }
        return { url, view };
      } catch (e) { reasons.push(`${url.slice(0, 70)} → ${e.message}`); }
    }
  }
  thumbFailures.push(`${label}: ${reasons.slice(0, 3).join(' | ') || 'no image url'}`);
  return null;
}
const pool = (tasks, n) => each(tasks, n, t => t());

/* ---------- Archive of originals (GitHub release assets) ---------- */
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/avif': 'avif',
  'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'model/gltf-binary': 'glb', 'model/gltf+json': 'gltf' };
function extFor(type, url) {
  if (EXT[type]) return EXT[type];
  const m = String(url).split('?')[0].match(/\.([a-z0-9]{2,5})$/i);
  return m ? m[1].toLowerCase() : 'bin';
}
async function saveOriginal(url, dir, base) {
  if (url.startsWith('data:')) {
    const { buf, type } = await download(url);
    const file = path.join(dir, `${base}.${extFor(type, '')}`);
    await fs.writeFile(file, buf);
    return { file, bytes: buf.length };
  }
  const res = await fetch(url, { headers: { 'user-agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(15 * 60000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (/text\/html|json/.test(type)) throw new Error(`not a media file (${type})`);
  const len = Number(res.headers.get('content-length') || 0);
  if (len > ARCHIVE_MAX_BYTES) throw new Error('larger than 1.5 GB');
  const file = path.join(dir, `${base}.${extFor(type, url)}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(file));
  const { size } = await fs.stat(file);
  if (size < 200) throw new Error('empty file');
  return { file, bytes: size };
}
// True when one of the sources answers with a file (not a web page) within a few seconds.
async function reachable(sources) {
  for (const src of sources) {
    for (const url of candidates(src)) {
      if (url.startsWith('data:')) return true;
      try {
        const res = await fetch(url, { headers: { 'user-agent': UA, range: 'bytes=0-0' }, redirect: 'follow', signal: AbortSignal.timeout(12000) });
        const type = (res.headers.get('content-type') || '').toLowerCase();
        if (res.body) res.body.cancel().catch(() => {});
        if (res.ok && !/text\/html|json/.test(type)) return true;
      } catch {}
    }
  }
  return false;
}
async function ensureRelease() {
  try { await run('gh', ['release', 'view', RELEASE, '-R', REPO]); }
  catch {
    await run('gh', ['release', 'create', RELEASE, '-R', REPO, '--title', 'Archive of original files',
      '--notes', 'Full-resolution copies of the images and videos of every NFT in the Chromospace collection. Updated automatically every night; the list is in data/archive.json.']);
  }
}
async function archiveOne(item, sources, kind, entry, archiveFailures) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cs-arch-'));
  const base = `${item.contract.slice(2, 10)}-${item.tokenId.slice(0, 40).replace(/[^0-9a-z]/gi, '')}-${kind}`;
  const reasons = [];
  try {
    for (const src of sources) {
      for (const url of candidates(src)) {
        try {
          const { file, bytes } = await saveOriginal(url, dir, base);
          await run('gh', ['release', 'upload', RELEASE, file, '--clobber', '-R', REPO], { timeout: 30 * 60000, maxBuffer: 1e7 });
          entry[kind] = path.basename(file);
          entry[kind + 'Bytes'] = bytes;
          entry[kind + 'Source'] = url;
          return true;
        } catch (e) { reasons.push(`${url.slice(0, 70)} → ${e.message}`); }
      }
    }
    archiveFailures.push(`${item.title} (${kind}): ${reasons.slice(0, 2).join(' | ') || 'no source'}`);
    return false;
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}

async function readJSON(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return fallback; }
}

/* ---------- Main ---------- */
async function main() {
  const previous = await readJSON(path.join(DATA, 'nfts.json'), { items: [] });
  const artistsFile = await readJSON(path.join(DATA, 'artists.json'), {});
  const lowerKeys = o => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [lower(k), v]));
  const map = { tokens: lowerKeys(artistsFile.tokens), contracts: lowerKeys(artistsFile.contracts), collections: artistsFile.collections || {} };
  const exclude = await readJSON(path.join(DATA, 'exclude.json'), {});
  const exContracts = new Set((exclude.contracts || []).map(lower));
  const exCollections = new Set((exclude.collections || []).map(lower));
  const keepKeys = new Set((exclude.keep || []).map(lower));
  const exTokens = new Set((exclude.tokens || []).map(lower));
  const archive = await readJSON(path.join(DATA, 'archive.json'), { items: {} });
  archive.release = RELEASE;
  archive.base = `https://github.com/${REPO}/releases/download/${RELEASE}/`;
  const prevByKey = new Map(previous.items.filter(i => i.key).map(i => [i.key, i]));

  // OpenSea: current images and collection slugs.
  const osNft = {};
  if (OS_KEY) {
    try {
      let next = '';
      for (let p = 0; p < 40; p++) {
        const j = await osGet(`/chain/ethereum/account/${WALLET}/nfts?limit=200${next ? '&next=' + encodeURIComponent(next) : ''}`);
        for (const n of (j && j.nfts) || []) {
          osNft[`${lower(n.contract)}:${n.identifier}`] = {
            display: n.display_image_url || n.image_url || '',
            original: isSeaCdn(n.original_image_url) ? '' : (n.original_image_url || ''),
            animation: n.original_animation_url || n.display_animation_url || n.animation_url || '',
            standard: { erc721: 'ERC-721', erc1155: 'ERC-1155' }[lower(n.token_standard)] || '',
            slug: n.collection || '', name: n.name || '', url: n.opensea_url || ''
          };
        }
        if (!j || !j.next) break;
        next = j.next; await sleep(300);
      }
      console.log(`OpenSea: ${Object.keys(osNft).length} NFTs listed`);
    } catch (e) { console.warn('OpenSea not available:', e.message); }
  } else {
    console.log('No OPENSEA_API_KEY secret: skipping OpenSea');
  }

  // What the wallet holds, from the blockchain.
  console.log('Reading NFTs held by', WALLET);
  const head = await headBlock();
  // The first run after the change of source has no block to start from: count back from the last update.
  const since = previous.block || head - Math.ceil((Date.now() - new Date(previous.updated || 0)) / 12000) - 600;
  const { transfers, upTo } = await transfersTo(WALLET, since - 50, head);
  const arrived = {};
  for (const t of transfers) if (!arrived[t.key] || t.date > arrived[t.key]) arrived[t.key] = t.date;
  console.log(`  blocks ${since - 50}-${head}: ${transfers.length} incoming transfers`);

  const wasHidden = previous.hidden || {}, hidden = {};
  const tokens = new Map();   // key → { key, contract, tokenId, standard, collection, prev }
  for (const i of previous.items) tokens.set(i.key, { key: i.key, contract: i.contract, tokenId: i.tokenId, standard: i.standard, collection: i.collection, prev: i });
  const add = (key, standard, collection) => { if (!tokens.has(key)) { const [contract, tokenId] = key.split(':'); tokens.set(key, { key, contract, tokenId, standard, collection }); } };
  for (const [key, h] of Object.entries(wasHidden)) add(key, h.standard, h.collection);
  for (const t of transfers) add(t.key, t.standard);
  for (const [key, o] of Object.entries(osNft)) if (o.standard) add(key, o.standard);   // OpenSea may know one we missed

  const held = [];
  let left = 0, unsure = 0;
  await each([...tokens.values()], 5, async t => {
    if (t.collection === undefined) t.collection = await contractName(t.contract);
    const { key, contract, tokenId, standard, collection, prev } = t;
    const received = arrived[key] || (prev && prev.acquired) || (wasHidden[key] && wasHidden[key].acquired) || null;
    if (exTokens.has(key) || (!keepKeys.has(key) && (exContracts.has(contract) || exCollections.has(lower(collection))))) {
      hidden[key] = { collection, standard, acquired: received };
      return;
    }
    const copies = await heldNow(WALLET, contract, tokenId, standard);
    if (copies === 0) { if (prev) { left++; console.log(`  No longer in the wallet: ${prev.title} (${key})`); } return; }
    if (copies === null) { unsure++; if (!prev) return; }
    // A work already on the site keeps what is known of it; a new or incomplete one is read from its metadata.
    const complete = prev && !prev.pending && prev.image && prev.thumb && prev.title !== `${collection || 'Token'} #${tokenId}`;
    const md = complete ? null : await metadata(contract, tokenId, standard, candidates);
    if (!prev) console.log(`  New: ${(md && md.name) || key} (${collection})${md ? '' : ', metadata not readable today'}`);
    held.push({ ...t, received, copies: copies === null ? prev.copies || 1 : copies, md });
  });
  console.log(`  ${held.length} tokens held, ${Object.keys(hidden).length} hidden, ${left} left the wallet${unsure ? `, ${unsure} could not be checked` : ''}`);
  if (left > 20 && left > previous.items.length / 4) throw new Error(`${left} works seem to have left the wallet at once; refusing to remove them. If it is true, remove them from data/nfts.json by hand once.`);
  held.sort((a, b) => a.key.localeCompare(b.key));

  await fs.mkdir(THUMBS, { recursive: true });
  await fs.mkdir(VIEWS, { recursive: true });
  const usedIds = new Set(previous.items.map(i => i.id));
  let next = Math.max(0, ...[...usedIds].map(id => Number(String(id).replace(/\D/g, '')) || 0)) + 1;
  const items = [], thumbJobs = [], sourcesByKey = {};

  for (const n of held) {
    const { key, contract, tokenId, collection, prev } = n;
    const saved = archive.items[key] || {};
    const md = n.md || (prev ? { name: prev.title, description: prev.note, animation_url: prev.animation, artist: prev.by,
      image: [prev.image, saved.imageSource].find(u => u && !isSeaCdn(u)) } : {});
    const osn = osNft[key] || {};
    const metaImages = [
      md.image, md.image_url,
      md.image_data && `data:image/svg+xml;utf8,${encodeURIComponent(md.image_data)}`
    ];
    const thumbSources = [...new Set([seaSized(osn.display, SEA_VIEW), ...metaImages, md.animation_url].filter(x => typeof x === 'string' && x))];
    sourcesByKey[key] = {
      // The original: the file named by the token's own metadata, then what OpenSea says the original is.
      // OpenSea's re-encoded copy comes last, at its largest size, for works whose original host is gone.
      image: [...new Set([...metaImages, osn.original, seaSized(osn.display, SEA_MAX)].filter(x => typeof x === 'string' && x))],
      animation: [...new Set([osn.animation, md.animation_url].filter(x => typeof x === 'string' && x && !/\.html?($|\?)/i.test(x)))]
    };

    let id = prev && prev.id;
    if (!id) { while (usedIds.has(`CS-N${String(next).padStart(3, '0')}`)) next++; id = `CS-N${String(next).padStart(3, '0')}`; usedIds.add(id); next++; }

    const by = artistInMetadata(md);
    const item = {
      id, key, category: 'nft',
      title: md.name || osn.name || `${collection || 'Token'} #${tokenId}`,
      artist: artistFor(by, collection, contract, key, map, prev && prev.artist),
      pending: n.md === null && (!prev || prev.pending) ? true : undefined,   // metadata not read yet: try again next night
      by: by || undefined,   // the artist named by the metadata, kept for the nights when it is not read
      collection, contract, tokenId,
      standard: n.standard,
      copies: n.copies > 1 ? n.copies : undefined,
      acquired: n.received ? n.received.slice(0, 10) : null,
      thumb: '', thumbSource: '',
      image: seaSized(osn.display, SEA_VIEW) || (prev && prev.image) || publicUrl(md.image || md.image_url || ''),
      animation: publicUrl(md.animation_url || '') || (prev && prev.animation) || '',
      opensea: osn.url || (prev && prev.opensea) || '',
      slug: osn.slug || (prev && prev.slug) || '',
      note: String(md.description || '').slice(0, 600)
    };
    items.push(item);

    const thumbName = `${contract.slice(2, 10)}-${tokenId.slice(0, 40).replace(/[^0-9a-z]/gi, '')}.webp`;
    const thumbFile = path.join(THUMBS, thumbName);
    let exists = false;
    try { await fs.access(thumbFile); exists = true; } catch {}
    // Remake the thumbnail when a better source (OpenSea's current image) is available.
    const preferred = thumbSources[0] || '';
    const viewFile = path.join(VIEWS, thumbName);
    let viewExists = false;
    try { await fs.access(viewFile); viewExists = true; } catch {}
    if (viewExists) item.view = `views/${thumbName}`;
    else if (prev && prev.noView) item.noView = prev.noView;
    const thumbCurrent = exists && prev && prev.thumbSource && (prev.thumbSource === preferred || !osn.display);
    if (thumbCurrent && (viewExists || item.noView)) {
      item.thumb = `thumbs/${thumbName}`; item.thumbSource = prev.thumbSource;
    } else if (thumbSources.length) {
      if (exists) { item.thumb = `thumbs/${thumbName}`; item.thumbSource = (prev && prev.thumbSource) || ''; }
      thumbJobs.push(async () => {
        const tmp = thumbFile + '.tmp.webp', viewTmp = viewFile + '.tmp.webp';
        const made = await makeThumb(thumbSources, tmp, item.title, viewTmp);
        if (!made) { await fs.rm(tmp, { force: true }); await fs.rm(viewTmp, { force: true }); return; }
        await fs.rename(tmp, thumbFile); item.thumb = `thumbs/${thumbName}`; item.thumbSource = made.url;
        if (made.view === 'made') { await fs.rename(viewTmp, viewFile); item.view = `views/${thumbName}`; delete item.noView; }
        else {
          await fs.rm(viewTmp, { force: true });
          if (made.view === 'animated') { await fs.rm(viewFile, { force: true }); delete item.view; item.noView = 'animated'; }
        }
      });
    }
  }
  console.log(`  ${items.length} works on the site, ${thumbJobs.length} thumbnails to make`);
  if (!items.length && previous.items.length) throw new Error('No tokens read; refusing to wipe existing data');

  await pool(thumbJobs.slice(0, MAX_NEW_THUMBS), PARALLEL);

  items.sort((a, b) => (b.acquired || '').localeCompare(a.acquired || '') || a.id.localeCompare(b.id));
  const keep = new Set(items.map(i => i.thumb).filter(Boolean).map(t => path.basename(t)));
  for (const f of await fs.readdir(THUMBS)) {
    if (f.endsWith('.webp') && !keep.has(f)) await fs.unlink(path.join(THUMBS, f));
  }
  const keepViews = new Set(items.map(i => i.view).filter(Boolean).map(t => path.basename(t)));
  for (const f of await fs.readdir(VIEWS)) {
    if (f.endsWith('.webp') && !keepViews.has(f)) await fs.unlink(path.join(VIEWS, f));
  }

  const save = async () => {
    await fs.writeFile(path.join(DATA, 'nfts.json'), JSON.stringify({
      _readme: 'Generated every day by scripts/update-nfts.mjs. Do not edit by hand: change data/artists.json or data/exclude.json instead.',
      source: 'Ethereum blockchain (public nodes)' + (OS_KEY ? ' + OpenSea' : ''),
      updated: new Date().toISOString(),
      wallet: WALLET,
      block: Math.max(upTo, previous.block || 0),
      items,
      hidden
    }, null, 1) + '\n');
    archive._readme = 'Full-resolution originals, kept as assets of the GitHub release "archive". Download link = base + file name. Written automatically.';
    archive.updated = new Date().toISOString();
    await fs.writeFile(path.join(DATA, 'archive.json'), JSON.stringify(archive, null, 1) + '\n');
  };
  await save();
  console.log(`Saved ${items.length} NFTs, ${items.filter(i => i.thumb).length} with a thumbnail, ${items.filter(i => i.view).length} with a large view.`);
  if (thumbFailures.length) {
    console.log(`\n${thumbFailures.length} thumbnails could not be made:`);
    thumbFailures.slice(0, 60).forEach(f => console.log('  - ' + f));
  }

  // Who made what, according to OpenSea (for checking data/artists.json).
  if (OS_KEY) {
    try {
      const report = {}, accounts = {};
      const username = async addr => {
        if (!addr) return '';
        if (!(addr in accounts)) { const a = await osGet(`/accounts/${addr}`).catch(() => null); accounts[addr] = (a && a.username) || ''; await sleep(250); }
        return accounts[addr];
      };
      const byContract = {};
      items.forEach(i => (byContract[i.contract] = byContract[i.contract] || []).push(i));
      for (const [contract, list] of Object.entries(byContract)) {
        const slug = list.find(i => i.slug)?.slug || '';
        const col = slug ? await osGet(`/collections/${slug}`).catch(() => null) : null;
        await sleep(250);
        const entry = {
          collection: list[0].collection, opensea_collection: (col && col.name) || '', slug,
          owner: (col && col.owner) || '', owner_username: await username(col && col.owner),
          artist_on_site: [...new Set(list.map(i => i.artist))].join(' / '),
          works: list.length, examples: list.slice(0, 3).map(i => i.title)
        };
        if (SHARED.has(contract)) {
          entry.creators = {};
          for (const i of list) {
            const d = await osGet(`/chain/ethereum/contract/${contract}/nfts/${i.tokenId}`).catch(() => null);
            const c = d && d.nft && d.nft.creator;
            entry.creators[i.title] = c ? (await username(c)) || c : '';
            await sleep(250);
          }
        }
        report[contract] = entry;
      }
      await fs.writeFile(path.join(DATA, 'artists-report.json'), JSON.stringify(report, null, 1) + '\n');
      console.log(`Artist report written for ${Object.keys(report).length} collections.`);
    } catch (e) { console.warn('Artist report failed:', e.message); }
  }

  // Archive of originals.
  if (ARCHIVE_ON) {
    try { await ensureRelease(); } catch (e) { console.warn('Archive skipped, release not available:', e.message); return; }
    const archiveFailures = [];
    let done = 0;
    for (const item of items) {
      if ((Date.now() - started) / 60000 > ARCHIVE_MINUTES) { console.log('Archive time budget used; continuing next run.'); break; }
      const entry = archive.items[item.key] || (archive.items[item.key] = { title: item.title });
      entry.title = item.title;
      const src = sourcesByKey[item.key];
      // Saved from OpenSea's CDN without a width: that file is the 500 px square crop. Save it again.
      let cropped = '';
      if (entry.image && isSeaCdn(entry.imageSource) && !/[?&]w=\d/.test(entry.imageSource)) {
        cropped = entry.image;
        for (const k of ['image', 'imageBytes', 'imageSource']) delete entry[k];
      }
      if (!entry.image && src.image.length) { if (await archiveOne(item, src.image, 'image', entry, archiveFailures)) done++; }
      if (cropped && entry.image && entry.image !== cropped) {
        try { await run('gh', ['release', 'delete-asset', RELEASE, cropped, '-y', '-R', REPO]); } catch {}
      }
      // Saved from OpenSea's copy because the original did not answer that night: when it answers, take it.
      const originals = src.image.filter(u => !isSeaCdn(u));
      if (!cropped && entry.image && isSeaCdn(entry.imageSource) && originals.length && await reachable(originals)) {
        const fresh = {};
        if (await archiveOne(item, originals, 'image', fresh, [])) {
          const old = entry.image;
          Object.assign(entry, fresh); done++;
          if (old !== entry.image) { try { await run('gh', ['release', 'delete-asset', RELEASE, old, '-y', '-R', REPO]); } catch {} }
        }
      }
      if (!entry.animation && src.animation.length) { if (await archiveOne(item, src.animation, 'animation', entry, archiveFailures)) done++; }
      if (done && done % 20 === 0) await save();
    }
    // Mark entries of NFTs that left the wallet (their files stay in the release).
    const current = new Set(items.map(i => i.key));
    for (const k of Object.keys(archive.items)) if (!current.has(k)) archive.items[k].left_wallet = true;
    await save();
    const total = Object.values(archive.items).filter(e => e.image).length;
    console.log(`Archive: ${done} new files, ${total} NFTs with an original image saved.`);
    if (archiveFailures.length) {
      console.log(`\n${archiveFailures.length} originals could not be saved:`);
      archiveFailures.slice(0, 40).forEach(f => console.log('  - ' + f));
    }
  }
}

main().catch(async e => {
  const { updated } = await readJSON(path.join(DATA, 'nfts.json'), {});
  const days = (Date.now() - new Date(updated || 0)) / 86400000;
  // Public nodes have bad days. Nothing was touched, and the next night starts again from the same block.
  if (e instanceof ChainUnavailable && days < STALE_DAYS) {
    console.log(`::warning::NFT update skipped today, the site keeps the data of ${updated}: ${e.message}`);
    return;
  }
  console.error('Update failed:', e.message);
  process.exit(1);
});
