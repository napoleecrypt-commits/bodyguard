// Egresso's rules. Every verdict here is Egresso's own, worked out from CoinGecko, Solana and Jupiter data.
const WELL_KNOWN = new Set(['SOL','WSOL','USDC','USDT','BTC','WBTC','ETH','WETH','BONK','WIF','JUP','JTO','PYTH','RAY','ORCA','TRUMP','PENGU','FARTCOIN','POPCAT','PUMP','USD1','PYUSD','MSOL','JITOSOL']);
const LINK = /(https?:|www\.|\b[a-z0-9-]+\.(com|net|org|io|xyz|app|site|fun|gg|co|top|live|click|link|info|finance)\b|t\.me)/i;
const BAIT = /\b(claim|airdrop|reward|voucher|visit|bonus|giveaway|redeem)\b/i;
export const plain = s => String(s ?? '').normalize('NFKC').replace(/[\p{Cf}\p{Cc}]/gu, '').trim();
// Letters from other alphabets that look Latin, so "ВОNK" with a Cyrillic В is still read as BONK.
const LOOK = { А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', Х: 'X', У: 'Y', І: 'I', Ј: 'J', Ѕ: 'S', а: 'A', в: 'B', е: 'E', к: 'K', м: 'M', н: 'H', о: 'O', р: 'P', с: 'C', т: 'T', х: 'X', у: 'Y', і: 'I', ј: 'J', ѕ: 'S',
  Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X', ο: 'O', ι: 'I', υ: 'U', ν: 'V' };
export const skeleton = s => plain(s).normalize('NFKD').replace(/\p{M}/gu, '').replace(/./gu, ch => LOOK[ch] || ch).replace(/^\$/, '').toUpperCase();

// listed: false means CoinGecko told us it has no page. Transfers don't say, so they leave it undefined.
export function phishing({ name, symbol, coingeckoId, listed }) {
  if (coingeckoId) return [];                       // has its own CoinGecko page
  const n = plain(name), s = plain(symbol), out = [];
  if (LINK.test(n) || LINK.test(s)) out.push({ level: 'danger', key: 'link', text: 'The coin name contains a website link. Do not open it.' });
  if (BAIT.test(n) || BAIT.test(s)) out.push({ level: 'danger', key: 'bait', text: 'The coin name offers a reward or claim, a common scam bait.' });
  if (listed === false && WELL_KNOWN.has(skeleton(symbol))) out.push({ level: 'warn', key: 'lookalike', text: `It uses the well-known symbol ${s}, but CoinGecko links no coin page to this address. Check the address.` });
  return out;
}

// holders: top holders now. trades: recent large trades. Finds top holders who sold 10%+ of what they had.
export function bigSellers(coin, holders, trades, own) {
  const held = new Map(holders.map(h => [h.address, { rank: h.rank, amount: Number(h.amount) }])), sold = new Map();
  const seen = new Set();
  for (const t of trades) {
    if (t.kind !== 'sell' || t.from_token_address !== coin || t.is_anomalous || t.tx_from_address === own) continue;
    if (!held.has(t.tx_from_address)) continue;
    const key = [t.tx_hash, t.pool_address, t.from_token_amount].join(); if (seen.has(key)) continue; seen.add(key);
    const s = sold.get(t.tx_from_address) || { amount: 0, usd: 0 };
    s.amount += Number(t.from_token_amount); s.usd += Number(t.volume_in_usd); sold.set(t.tx_from_address, s);
  }
  return [...sold].map(([address, s]) => { const h = held.get(address); return { address, rank: h.rank, usd: s.usd, share: s.amount / (s.amount + h.amount) }; })
    .filter(s => s.share >= 0.1).sort((a, b) => b.usd - a.usd);
}

// coin: what we see now. base: what we saw when watching started (or null on a first scan).
export function judge(coin, base) {
  const f = [...(coin.phishing || [])], add = (level, text, key) => f.push({ level, text, key });
  if (coin.frozen) add('danger', 'This coin is frozen in your wallet. You cannot sell it.', 'frozen');
  if (coin.delegate) add('warn', `Another address is approved to move this coin: ${coin.delegate}.`, 'delegate:' + coin.delegate);
  if (coin.exit?.state === 'none') add('danger', 'No way to sell this right now.', 'exit:none');
  if (coin.exit?.state === 'ok' && coin.value > 0) {
    const r = coin.exit.usd / coin.value, pct = Math.round((1 - r) * 100);
    if (r < 0.5) add('danger', `Selling it all now would lose about ${pct}% of the shown value.`, r < 0.2 ? 'exit:most' : 'exit:half');
    else if (r < 0.8) add('warn', `Selling it all now would lose about ${pct}% of the shown value.`, 'exit:part');
  }
  for (const s of coin.sellers || []) add(s.share >= 0.5 ? 'danger' : 'warn', `Top holder #${s.rank} recently sold about ${Math.round(s.share * 100)}% of their coins.`, 'seller:' + s.address);
  if (base) {
    const drop = base.liquidity > 0 && coin.liquidity !== null ? 1 - coin.liquidity / base.liquidity : 0;
    if (drop >= 0.4) add('danger', `Reported liquidity fell ${Math.round(drop * 100)}% since watching started.`, drop >= 0.7 ? 'liquidity:most' : 'liquidity:half');
    else if (drop >= 0.15) add('warn', `Reported liquidity fell ${Math.round(drop * 100)}% since watching started.`, 'liquidity:part');
    for (const [k, l] of [['mint', 'More coins can now be created.'], ['freeze', 'Coins can now be frozen.']])
      if (base[k] === 'no' && coin[k] && coin[k] !== 'no') add('danger', l, 'auth:' + k);
  }
  return { status: f.some(x => x.level === 'danger') ? 'DANGER' : f.length ? 'WATCH' : 'OK', flags: f };
}
