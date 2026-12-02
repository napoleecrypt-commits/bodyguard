// The only file that talks to the outside. Hosts are fixed and the CoinGecko key never leaves the server.
export class ApiError extends Error { constructor(status, msg, upstream) { super(msg); this.status = status; this.upstream = upstream; } }
export const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const SOL = 'So11111111111111111111111111111111111111112', NATIVE = '11111111111111111111111111111111', USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const env = k => process.env[k];
async function json(url, opts = {}) {
  let r; try { r = await fetch(url, { ...opts, redirect: 'error', signal: AbortSignal.timeout(20000) }); }
  catch { throw new ApiError(502, 'A data source did not answer.'); }
  if (!r.ok) throw new ApiError(r.status === 429 ? 429 : 502, r.status === 429 ? 'A data limit was reached. Try again in a minute.' : 'A data source returned an error.', r.status);
  try { return await r.json(); } catch { throw new ApiError(502, 'A data source returned bad data.'); }
}
export const coins = path => json('https://pro-api.coingecko.com/api/v3' + path, { headers: { accept: 'application/json', 'x-cg-pro-api-key': env('COINGECKO_API_KEY') || '' } });
export const gecko = path => json('https://pro-api.coingecko.com/api/v3/onchain' + path, { headers: { accept: 'application/json', 'x-cg-pro-api-key': env('COINGECKO_API_KEY') || '' } });
export async function rpc(method, params) {
  const r = await json(env('SOLANA_RPC') || 'https://api.mainnet-beta.solana.com', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  if (r.error) throw new ApiError(502, 'Solana did not answer.'); return r.result;
}
// Jupiter free limits: 1 request a second with a key, 1 every 2 seconds without.
let line = Promise.resolve();
function quote(input, output, amount) {
  const gap = env('JUPITER_API_KEY') ? 1100 : 2100;
  const run = line.then(async () => {
    try {
      const q = await json(`https://api.jup.ag/swap/v1/quote?inputMint=${input}&outputMint=${output}&amount=${amount}&slippageBps=100`, { headers: env('JUPITER_API_KEY') ? { 'x-api-key': env('JUPITER_API_KEY') } : {} });
      return { state: 'ok', out: q.outAmount };
    } catch (e) { return { state: e.upstream === 400 ? 'none' : 'unknown' }; } // an outage must never look like "you can't sell"
  });
  line = run.then(() => new Promise(r => setTimeout(r, gap)));
  return run;
}
export const buyQuote = (mint, usdcRaw) => quote(USDC, mint, usdcRaw);
export const sellQuote = async (mint, raw) => { const q = await quote(mint, USDC, raw); return q.state === 'ok' ? { state: 'ok', usd: Number(q.out) / 1e6 } : q; };
