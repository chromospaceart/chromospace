// Reads the wallet from the Ethereum blockchain itself, through public nodes that need no key.
// Used by scripts/update-nfts.mjs. Every request is tried on several nodes, so one that is down,
// slow or refuses to answer does not stop the update.

// Nodes for reading a contract, and nodes that also search past transfers over a range of blocks.
const CALL_NODES = ['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org', 'https://1rpc.io/eth', 'https://cloudflare-eth.com', 'https://rpc.mevblocker.io'];
const LOG_NODES = ['https://gateway.tenderly.co/public/mainnet', 'https://rpc.mevblocker.io'];
const LOG_RANGE = 1000;          // blocks per search: every node in LOG_NODES accepts it
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const TRANSFER_SINGLE = '0xc3d58168c5ae7397731d063d5bbf3d657854427343f4c083240f7aacaa2d0f62';
const TRANSFER_BATCH = '0x4a39dc06d4c0dbc64b70af90fd698a233a518aa5d07e595d983b8c0526c8f7fb';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const hex = n => '0x' + n.toString(16);
const word = v => BigInt(v).toString(16).padStart(64, '0');
const addressWord = a => a.toLowerCase().replace(/^0x/, '').padStart(64, '0');

export class ChainUnavailable extends Error {}   // no node answered
class Reverted extends Error {}                  // a node answered: the contract refuses the question

export async function pool(list, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; await fn(list[k], k); } }));
}

async function ask(node, method, params, ms) {
  const res = await fetch(node, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(ms) });
  const j = await res.json().catch(() => null);
  if (j && j.error && (j.error.code === 3 || /revert|invalid opcode|out of gas/i.test(j.error.message || ''))) throw new Reverted(j.error.message);
  if (!j || j.error || j.result === undefined || j.result === null) throw new Error(`HTTP ${res.status} ${(j && j.error && j.error.message) || 'no result'}`);
  return j.result;
}
async function rpc(method, params, nodes = CALL_NODES, rounds = 3, ms = 12000) {
  let last;
  for (let r = 0; r < rounds; r++) {
    for (const node of nodes) {
      try { return await ask(node, method, params, ms); }
      catch (e) { if (e instanceof Reverted) throw e; last = `${new URL(node).host}: ${e.message}`; }
    }
    await sleep(1500 * (r + 1));
  }
  throw new ChainUnavailable(`${method} failed on every node (${last})`);
}
const call = (to, data, nodes) => rpc('eth_call', [{ to, data }, 'latest'], nodes);

function text(result) {   // decodes a returned string
  const b = Buffer.from(String(result).slice(2), 'hex');
  if (b.length === 32) return b.toString('utf8').replace(/\0+$/, '');
  if (b.length < 64) return '';
  const at = Number(BigInt('0x' + b.subarray(0, 32).toString('hex')));
  const len = Number(BigInt('0x' + b.subarray(at, at + 32).toString('hex')));
  return b.subarray(at + 32, at + 32 + len).toString('utf8');
}

export const headBlock = async () => parseInt(await rpc('eth_blockNumber', []), 16);

// Every NFT sent to the wallet from block `from` to block `to`. Returns { transfers, upTo }: upTo is the
// last block read without a gap, where the next run starts again.
export async function transfersTo(wallet, from, to) {
  const me = '0x' + addressWord(wallet);
  const jobs = [];
  for (let b = from; b <= to; b += LOG_RANGE) {
    const end = Math.min(to, b + LOG_RANGE - 1);
    jobs.push({ b, end, topics: [TRANSFER, null, me] }, { b, end, topics: [[TRANSFER_SINGLE, TRANSFER_BATCH], null, null, me] });
  }
  const logs = [];
  let firstMissing = to + 1;
  await pool(jobs, 2, async ({ b, end, topics }) => {
    try { logs.push(...await rpc('eth_getLogs', [{ fromBlock: hex(b), toBlock: hex(end), topics }], LOG_NODES, 4, 15000)); }
    catch (e) { firstMissing = Math.min(firstMissing, b); console.warn(`  Blocks ${b}-${end} not read: ${e.message}`); }
    await sleep(150);
  });
  const found = [];
  for (const l of logs) {
    const contract = l.address.toLowerCase(), block = parseInt(l.blockNumber, 16);
    if (l.topics[0] === TRANSFER) {
      if (l.topics.length === 4) found.push({ contract, tokenId: BigInt(l.topics[3]).toString(), standard: 'ERC-721', block });   // with 3 topics it is a coin, not an NFT
      continue;
    }
    const words = (l.data.slice(2).match(/.{64}/g) || []).map(w => BigInt('0x' + w));
    if (l.topics[0] === TRANSFER_SINGLE) { if (words.length) found.push({ contract, tokenId: words[0].toString(), standard: 'ERC-1155', block }); continue; }
    const at = Number(words[0] / 32n), count = Number(words[at] || 0n);
    for (const id of words.slice(at + 1, at + 1 + count)) found.push({ contract, tokenId: id.toString(), standard: 'ERC-1155', block });
  }
  const dates = {};
  await pool([...new Set(found.map(f => f.block))], 3, async b => {
    const blk = await rpc('eth_getBlockByNumber', [hex(b), false]);
    dates[b] = new Date(parseInt(blk.timestamp, 16) * 1000).toISOString();
  });
  return { transfers: found.map(f => ({ ...f, key: `${f.contract}:${f.tokenId}`, date: dates[f.block] })), upTo: firstMissing - 1 };
}

// How many copies the wallet holds now: 0 when it holds none, null when no node could say.
export async function held(wallet, contract, tokenId, standard) {
  const once = async nodes => {
    try {
      if (standard === 'ERC-1155') return Number(BigInt(await call(contract, '0x00fdd58e' + addressWord(wallet) + word(tokenId), nodes)));
      return (await call(contract, '0x6352211e' + word(tokenId), nodes)).slice(-40).toLowerCase() === wallet.slice(2).toLowerCase() ? 1 : 0;
    } catch (e) { if (e instanceof Reverted) return 0; return null; }
  };
  const n = await once(CALL_NODES);
  if (n !== 0) return n;
  return once([...CALL_NODES].reverse());   // "not held" takes a work off the site: ask another node before believing it
}

export async function contractName(contract) {
  try { return text(await call(contract, '0x06fdde03')).trim(); } catch (e) { if (e instanceof Reverted) return ''; throw e; }
}

// The token's own metadata (name, artist, image...), or null when it cannot be read today.
export async function metadata(contract, tokenId, standard, addressesOf) {
  let uri;
  try { uri = text(await call(contract, (standard === 'ERC-1155' ? '0x0e89341c' : '0xc87b56dd') + word(tokenId))).trim(); }
  catch { return null; }
  if (!uri) return null;
  if (uri.startsWith('data:')) {
    const comma = uri.indexOf(','), body = uri.slice(comma + 1);
    if (uri.slice(0, comma).includes(';base64')) { try { return JSON.parse(Buffer.from(body, 'base64').toString('utf8')); } catch { return null; } }
    try { return JSON.parse(body); } catch {}
    try { return JSON.parse(decodeURIComponent(body)); } catch { return null; }
  }
  for (const url of addressesOf(uri.replace(/\{id\}/g, word(tokenId)))) {
    try {
      const res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
      if (!res.ok) continue;
      const md = await res.json();
      if (md && typeof md === 'object') return md;
    } catch {}
  }
  return null;
}
