// On-chain analysis of one coin. Every point of risk has a number behind it. Missing data is never counted as safe.
const usd = v => '$' + v.toLocaleString('en-US', { maximumFractionDigits: v < 100 ? 2 : 0 });
const pct = v => Math.round(v * 100) + '%';
const N = v => v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v);

const STABLE = new Set(['USDC', 'USDT', 'USD1', 'PYUSD', 'USDG', 'FDUSD', 'USDS', 'USDE', 'CASH']);
// c: coin from a scan. x: { pools, holdersFirst, holdersLast, dev }
export function analyze(c, x = {}) {
  const why = [], missing = [];
  const add = (points, text, source) => why.push({ points, text, source });
  const CG = 'CoinGecko', JUP = 'Jupiter quote', SOL = 'Solana';
  // Dollar stablecoins are judged on their price and exit, because issuer powers are normal for them.
  const stable = !!c.coingeckoId && STABLE.has((c.symbol || '').toUpperCase()) && c.price > 0.5 && c.price < 1.5, major = !!x.major || stable;
  if (stable) { const off = Math.abs(c.price - 1); add(off >= 0.05 ? 50 : off >= 0.01 ? 20 : 0, off >= 0.01 ? `It trades at $${c.price.toFixed(3)}, away from $1.` : 'It trades close to $1.', CG); add(0, 'A stablecoin issuer may be able to create or freeze coins.', CG); }
  if (c.exit?.self) add(0, 'It is a dollar coin, so it is already worth dollars.', 'Your wallet');
  else if (c.exit?.state === 'frozen') { /* scored below as frozen */ }
  else if (c.exit?.state === 'none') add(55, 'No one will buy it at any price we can find right now.', JUP);
  else if (c.exit?.state === 'ok' && c.value > 0) { const lost = 1 - c.exit.usd / c.value; add(lost >= 0.5 ? 45 : lost >= 0.2 ? 28 : lost >= 0.05 ? 12 : 0, lost < 0.05 ? 'You could sell it all at close to the shown price.' : `Selling it all would lose about ${pct(lost)} of the shown value.`, JUP); }
  else missing.push('sell price');
  if (c.frozen) add(60, 'It is frozen in your wallet.', SOL);
  if (c.delegate) add(25, 'Another address is approved to move it.', SOL);
  for (const f of c.flags || []) {
    if (['link', 'bait'].includes(f.key)) add(45, f.text, CG); else if (f.key === 'lookalike') add(25, f.text, CG);
    else if (f.key === 'honeypot') add(60, f.text, CG); else if (f.key === 'trust') add(10, f.text, CG); else if (f.key === 'unasked') add(10, f.text, CG);
    else if (f.key.startsWith('power:')) add(f.level === 'danger' ? 40 : f.level === 'warn' ? 12 : 0, f.text, SOL);
  }
  if (!major) {
    const liq = N(c.liquidity);
    if (liq === null) missing.push('liquidity'); else add(liq < 10000 ? 22 : liq < 50000 ? 12 : liq < 250000 ? 5 : 0, `${usd(liq)} reported in its pools.`, CG);
    const top = N(c.top10);
    if (top === null) missing.push('top holders'); else add(top >= 80 ? 20 : top >= 50 ? 12 : top >= 30 ? 5 : 0, `Top 10 wallets hold ${top.toFixed(1)}%. Some may be exchanges or pools.`, CG);
    if (!c.mintAuth) missing.push('mint authority'); else add(c.mintAuth === 'no' ? 0 : 15, c.mintAuth === 'no' ? 'No more can be created.' : 'More can be created at any time.', CG);
    if (!c.freeze) missing.push('freeze authority'); else add(c.freeze === 'no' ? 0 : 15, c.freeze === 'no' ? 'It cannot be frozen.' : 'It can be frozen in your wallet.', CG);
    if (!c.sellersChecked) missing.push('big sellers'); else if (c.sellers?.length) add(Math.min(24, c.sellers.length * 12), `${c.sellers.length} top holder${c.sellers.length > 1 ? 's' : ''} recently sold 10% or more of their coins.`, CG); else add(0, 'No top holder sold 10% or more in recent large trades.', CG);
    const dev = N(x.dev); if (dev !== null && dev >= 5) add(dev >= 20 ? 15 : 8, `The creator still holds ${dev.toFixed(1)}%.`, CG);
    const born = (x.pools || []).map(p => Date.parse(p.created)).filter(Boolean);
    if (born.length) { const days = (Date.now() - Math.min(...born)) / 864e5; if (days < 7) add(days < 1 ? 15 : 8, `Its oldest main pool is ${days < 1 ? 'under a day' : Math.floor(days) + ' days'} old.`, CG); }
  }
  // Outlook: which way on-chain activity is leaning. A guess from pressure, not a price target.
  let lean = 0, votes = 0; const signs = [];
  if (!major) {
    const b = (x.pools || []).reduce((s, p) => s + (N(p.tx?.buyers) || 0), 0), s = (x.pools || []).reduce((t, p) => t + (N(p.tx?.sellers) || 0), 0);
    if (b + s >= 20) { const r = (b - s) / (b + s); votes++; if (r > 0.1) lean++; if (r < -0.1) lean--; signs.push(`${b.toLocaleString('en-US')} buyers and ${s.toLocaleString('en-US')} sellers in its main pools over 24 hours.`); }
    const h0 = N(x.holdersFirst), h1 = N(x.holdersLast);
    if (h0 > 0 && h1 !== null) { const r = h1 / h0 - 1; votes++; if (r > 0.02) lean++; if (r < -0.02) lean--; signs.push(`Holders ${r >= 0 ? 'up' : 'down'} ${Math.abs(r * 100).toFixed(1)}% over about 7 days.`); }
    if (c.sellersChecked) { votes++; if (c.sellers?.length) { lean--; signs.push('Top holders are selling.'); } }
  }
  const score = Math.min(100, why.reduce((t, w) => t + w.points, 0)), level = score >= 70 ? 'Extreme' : score >= 45 ? 'High' : score >= 25 ? 'Medium' : 'Low';
  const confidence = c.exit?.state === 'unknown' || missing.length >= 4 ? 'Low' : missing.length >= 2 ? 'Medium' : 'High';
  const outlook = votes < 2 ? 'Unclear' : lean <= -1 ? 'Weaker' : lean >= 1 ? 'Stronger' : 'Steady';
  let action, reason;
  if (c.frozen) [action, reason] = ['Stuck', 'It is frozen, so selling is not possible. Do not send more.'];
  else if (c.exit?.state === 'none') [action, reason] = ['Stuck', 'There is no way out right now. Do not add more, and check again later.'];
  else if (c.delegate) [action, reason] = ['Revoke first', 'Remove the approval before anything else.'];
  else if (c.exit?.state !== 'ok') [action, reason] = ['Check again', 'We could not get a sell price, so there is no call.'];
  else if (score >= 70) [action, reason] = ['Consider exiting', 'Several serious on-chain risks while you can still sell.'];
  else if (score >= 45) [action, reason] = ['Consider trimming', 'Risk is high. Selling part lowers what you could lose.'];
  else if (score >= 25 || outlook === 'Weaker') [action, reason] = ['Watch closely', outlook === 'Weaker' ? 'On-chain activity is leaning down.' : 'Some on-chain risk, nothing urgent.'];
  else [action, reason] = ['No on-chain reason to sell', stable ? 'A stablecoin. We checked its exit and its price.' : major ? 'A major coin with deep pools. Only its exit was checked.' : 'We found no major on-chain warning.'];
  if (confidence === 'Low' && action === 'No on-chain reason to sell') [action, reason] = ['Not enough data', 'Too much is missing to say it looks fine.'];
  return { score, level, confidence, missing, why: why.sort((a, b) => b.points - a.points), outlook, signs, action, reason };
}

// Checks an old prediction against what the price did. Under 3% either way counts as steady.
export function grade(p, price) {
  if (!(p.price > 0) || !(price > 0) || p.outlook === 'Unclear') return null;
  const move = price / p.price - 1, real = move > 0.03 ? 'Stronger' : move < -0.03 ? 'Weaker' : 'Steady';
  return { real, move, right: real === p.outlook };
}
