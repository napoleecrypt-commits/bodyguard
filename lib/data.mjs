import { pickReal } from './claims.mjs';
const KEY = process.env.COINGECKO_API_KEY;
const CG = KEY ? 'https://pro-api.coingecko.com/api/v3/onchain' : 'https://api.geckoterminal.com/api/v2';
const JUP = 'https://lite-api.jup.ag/swap/v1/quote';
const RPC = process.env.SOLANA_RPC || 'https://api.mainnet-beta.solana.com';
export const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const SOL = 'So11111111111111111111111111111111111111112';
export class ApiError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

const cache = new Map();
async function cached(key, ms, fn) {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  if (cache.size > 2000) cache.clear();
  const value = fn().catch(e => { cache.delete(key); throw e; });
  cache.set(key, { until: Date.now() + ms, value });
  return value;
}
async function json(url, opts = {}) {
  let r;
  try { r = await fetch(url, { ...opts, signal: AbortSignal.timeout(15000) }); }
  catch { throw new ApiError(502, 'A data source did not answer. Try again.'); }
  if (r.status === 429) throw new ApiError(429, 'Data limit reached. Wait a minute and try again.');
  if (r.status === 404) throw new ApiError(404, 'Coin not found on Solana.');
  if (!r.ok) throw Object.assign(new ApiError(502, 'A data source returned an error.'), { upstream: r.status });
  return r.json();
}
const gecko = (path, ms = 60000) => cached(path, ms, () =>
  json(CG + path, { headers: { accept: 'application/json', ...(KEY && { 'x-cg-pro-api-key': KEY }) } }));
const n = v => v === null || v === undefined || v === '' ? null : Number(v);

export async function token(address) {
  const base = `/networks/solana/tokens/${address}`;
  const [t, i] = await Promise.all([gecko(`${base}?include=top_pools`), gecko(`${base}/info`, 300000).catch(() => null)]);
  const a = t.data.attributes, info = i?.data.attributes || {};
  const pools = (t.included || []).map(p => ({ address: p.attributes.address, name: p.attributes.name,
    liquidity: n(p.attributes.reserve_in_usd) || 0, change: p.attributes.price_change_percentage, created: p.attributes.pool_created_at }))
    .sort((x, y) => y.liquidity - x.liquidity);
  const ch = pools[0]?.change || {};
  return { address, name: a.name, symbol: a.symbol, decimals: a.decimals, image: a.image_url,
    price: n(a.price_usd), marketCap: n(a.market_cap_usd) ?? n(a.fdv_usd), volume24h: n(a.volume_usd?.h24),
    liquidity: pools.length ? n(a.total_reserve_in_usd) : 0,
    change: Object.fromEntries(['m5', 'h1', 'h6', 'h24'].map(k => [k, n(ch[k])])),
    listed: !!a.coingecko_coin_id, holders: n(info.holders?.count), top10: n(info.holders?.distribution_percentage?.top_10),
    mint: info.mint_authority ?? null, freeze: info.freeze_authority ?? null, score: n(info.gt_score),
    pools: pools.slice(0, 5) };
}

export async function search(query) {
  const r = await gecko(`/search/pools?query=${encodeURIComponent(query)}&network=solana&include=base_token`);
  const info = new Map((r.included || []).map(x => [x.id, x.attributes]));
  const byToken = new Map();
  for (const p of r.data || []) {
    const a = info.get(p.relationships.base_token.data.id);
    if (!a) continue;
    const t = byToken.get(a.address) || { address: a.address, name: a.name, symbol: a.symbol, listed: !!a.coingecko_coin_id, liquidity: 0 };
    t.liquidity += n(p.attributes.reserve_in_usd) || 0;
    byToken.set(a.address, t);
  }
  return pickReal(query, [...byToken.values()]);
}

export async function chart(pool) {
  const r = await gecko(`/networks/solana/pools/${pool}/ohlcv/hour?limit=168`, 300000);
  return r.data.attributes.ohlcv_list.map(x => [x[0], x[4]]).reverse();
}

const quote = (input, output, amount) => cached(`q${input}${output}${amount}`, 30000, async () => {
  try { return await json(`${JUP}?inputMint=${input}&outputMint=${output}&amount=${amount}&slippageBps=100`); }
  catch (e) { if (e.upstream === 400) return null; throw e; } // only a real "no route" counts as no exit; an outage must not
});

export async function exit(address, usd) {
  const buy = await quote(USDC, address, Math.round(usd * 1e6));
  if (!buy) return { usd, back: null };
  const sell = await quote(address, USDC, buy.outAmount);
  return { usd, back: sell ? Number(sell.outAmount) / 1e6 : null };
}

const rpc = (method, params) => json(RPC, { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }).then(r => {
    if (r.error) throw new ApiError(502, 'Could not read that wallet.'); return r.result; });

export const bags = wallet => cached('w' + wallet, 60000, async () => {
  const programs = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'];
  const [sol, ...accts] = await Promise.all([rpc('getBalance', [wallet]),
    ...programs.map(programId => rpc('getTokenAccountsByOwner', [wallet, { programId }, { encoding: 'jsonParsed' }]))]);
  const held = new Map([[SOL, { mint: SOL, raw: BigInt(sol.value), ui: sol.value / 1e9, frozen: false }]]);
  for (const x of accts.flatMap(r => r.value)) {
    const i = x.account.data.parsed.info;
    if (i.tokenAmount.amount === '0' || i.tokenAmount.decimals === 0) continue;
    const h = held.get(i.mint) || { mint: i.mint, raw: 0n, ui: 0, frozen: false };
    h.raw += BigInt(i.tokenAmount.amount); h.ui += Number(i.tokenAmount.uiAmountString); h.frozen ||= i.state === 'frozen';
    held.set(i.mint, h);
  }
  const all = [...held.values()].filter(h => h.raw > 0n);
  const mints = all.slice(0, 90), priced = new Map();
  for (let k = 0; k < mints.length; k += 30) {
    const r = await gecko(`/networks/solana/tokens/multi/${mints.slice(k, k + 30).map(h => h.mint).join(',')}`);
    for (const t of r.data || []) priced.set(t.attributes.address, t.attributes);
  }
  const rows = mints.map(h => { const a = priced.get(h.mint); const price = n(a?.price_usd);
    return { ...h, name: a?.name, symbol: a?.symbol, image: a?.image_url, liquidity: n(a?.total_reserve_in_usd),
      shown: price === null ? null : price * h.ui }; })
    .filter(h => h.shown !== null).sort((a, b) => b.shown - a.shown);
  const top = rows.filter(r => r.shown >= 1).slice(0, 10);
  for (const r of top) {
    if (r.frozen) { r.sell = 0; r.why = 'Frozen: it cannot be sold.'; continue; }
    if (r.mint === USDC) { r.sell = r.ui; continue; }
    const q = await quote(r.mint, USDC, r.raw.toString());
    r.sell = q ? Number(q.outAmount) / 1e6 : 0;
    const gap = r.shown ? 1 - r.sell / r.shown : 0;
    r.why = !q ? 'No sell route found.' : gap > 0.2 ? 'Thin pools: selling moves the price a lot.' : gap > 0.05 ? 'Some loss from slippage.' : 'Sells close to the shown price.';
  }
  return { wallet, shown: top.reduce((s, r) => s + r.shown, 0), sell: top.reduce((s, r) => s + r.sell, 0),
    rows: top.map(({ raw, ...r }) => r), skipped: all.length - top.length };
});

// One look at a coin for the agent: what `amount` coins would sell for, and the state of the market.
export async function look(address, amount) {
  const t = await token(address);
  const raw = BigInt(Math.floor(amount * 10 ** t.decimals));
  const q = raw > 0n ? await quote(address, USDC, raw.toString()) : null;
  const base = `/networks/solana/tokens/${address}`;
  return { name: t.name, symbol: t.symbol, sell: q ? Number(q.outAmount) / 1e6 : null, liquidity: t.liquidity, top10: t.top10, mint: t.mint, freeze: t.freeze,
    sources: [`CoinGecko /onchain${base}`, `CoinGecko /onchain${base}/info`, 'Jupiter swap quote'] };
}
