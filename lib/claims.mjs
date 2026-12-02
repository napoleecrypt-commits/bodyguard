// Finds checkable claims in a message and compares them with live data.
// Verdicts are Cap's own rules, not CoinGecko fields.
export const ADDRESS = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/;
const STOP = new Set(['THE','AND','FOR','BUY','NOW','SOL','USD','USDC','USDT','ATH','DEX','CEX','NFA','DYOR','LFG','GEM','NEW','CEO','NOT','YOU','ALL','OUT','GET','CA','MC','LP','APE','HODL','FOMO','COIN','TOKEN','SOLANA']);

export function findSubject(text) {
  const t = text.trim();
  const address = t.match(ADDRESS)?.[0];
  if (address) return { address };
  const ticker = t.match(/\$([A-Za-z][A-Za-z0-9]{1,11})\b/)?.[1];
  if (ticker) return { query: ticker };
  if (t.split(/\s+/).length <= 3 && t.length <= 40) return { query: t };
  const caps = (t.match(/\b[A-Z][A-Z0-9]{2,11}\b/g) || []).find(w => !STOP.has(w));
  return caps ? { query: caps } : {};
}

const UNIT = { k: 1e3, thousand: 1e3, m: 1e6, mil: 1e6, million: 1e6, b: 1e9, billion: 1e9 };
const NUM = String.raw`(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|mil|million|m|b|billion)?\b\+?`;
const num = (n, u) => Number(n.replace(/,/g, '')) * (UNIT[(u || '').toLowerCase()] || 1);
const usd = n => '$' + Math.round(n).toLocaleString('en-US');
const at = (claimed, actual) => actual >= claimed * 0.9 ? 'TRUE' : 'CAP';
const nil = v => v === null || v === undefined || Number.isNaN(v);

function windowFor(text) {
  if (/\b(5\s*m(in(ute)?s?)?)\b/i.test(text)) return ['m5', '5 minutes'];
  if (/\b(1\s*h|1\s*hour|an hour|last hour|past hour)\b/i.test(text)) return ['h1', '1 hour'];
  if (/\b6\s*h(ours?)?\b/i.test(text)) return ['h6', '6 hours'];
  if (/\b(24\s*h(ours?|rs?)?|today|1\s*day|a day)\b/i.test(text)) return ['h24', '24 hours'];
  return null;
}

export function checkClaims(text, d) {
  const out = [];
  const add = (claim, verdict, why) => out.push({ claim: claim.trim(), verdict, why });
  const each = (re, fn) => { for (const m of text.matchAll(re)) fn(m); };
  const amount = (m, actual, label, show) => {
    const claimed = num(m[1], m[2]);
    if (nil(actual)) return add(m[0], "CAN'T CHECK", `No ${label} data for this coin.`);
    add(m[0], at(claimed, actual), `Live ${label}: ${show(actual)}.`);
  };
  each(new RegExp(String.raw`(?<!top\s*)(?<![\d.,])` + NUM + String.raw`\s*holders\b`, 'gi'), m =>
    amount(m, d.holders, 'holder count', n => n.toLocaleString('en-US')));
  each(new RegExp(String.raw`\$` + NUM + String.raw`\s*(?:in\s+)?(?:liquidity|liq)\b`, 'gi'), m => amount(m, d.liquidity, 'pool liquidity', usd));
  each(new RegExp(String.raw`\$` + NUM + String.raw`\s*(?:market\s*cap|mcap|mc)\b`, 'gi'), m => amount(m, d.marketCap, 'market value', usd));
  each(new RegExp(String.raw`\$` + NUM + String.raw`\s*(?:in\s+)?(?:24h\s+)?volume\b`, 'gi'), m => amount(m, d.volume24h, '24-hour volume', usd));
  each(/\b(up|down|pumped|dumped|dropped|gained)\s+(?:by\s+)?(\d[\d,]*(?:\.\d+)?)\s*%[^.!?,\n]{0,30}/gi, m => {
    const w = windowFor(m[0]);
    if (!w) return add(m[0], "CAN'T CHECK", 'It gives no time period. Ask: up since when?');
    const actual = d.change?.[w[0]];
    if (nil(actual)) return add(m[0], "CAN'T CHECK", `No ${w[1]} price data.`);
    const down = /down|dump|drop/i.test(m[1]);
    add(m[0], at(num(m[2]), down ? -actual : actual), `Live ${w[1]} change: ${actual > 0 ? '+' : ''}${actual}%.`);
  });
  each(/\b(?:mint(?:\s+authority)?\s+(?:is\s+)?(?:renounced|revoked|disabled|burned|burnt|off)|no\s+mint)\b/gi, m =>
    d.mint === 'no' ? add(m[0], 'TRUE', 'Nobody can create more of this coin.')
    : d.mint ? add(m[0], 'CAP', 'Mint authority is still on, so more can be created.')
    : add(m[0], "CAN'T CHECK", 'No mint authority data.'));
  each(/\b(?:freeze(?:\s+authority)?\s+(?:is\s+)?(?:renounced|revoked|disabled|off)|no\s+freeze|can'?t\s+be\s+frozen)\b/gi, m =>
    d.freeze === 'no' ? add(m[0], 'TRUE', 'Nobody can freeze your coins.')
    : d.freeze ? add(m[0], 'CAP', 'Freeze authority is still on.')
    : add(m[0], "CAN'T CHECK", 'No freeze authority data.'));
  each(/\btop\s*10\s*(?:holders?|wallets?)?\s*(?:only\s+)?(?:hold|own)s?\s*(?:only\s+|just\s+)?(\d+(?:\.\d+)?)\s*%/gi, m =>
    nil(d.top10) ? add(m[0], "CAN'T CHECK", 'No holder breakdown.')
    : add(m[0], d.top10 <= num(m[1]) * 1.1 ? 'TRUE' : 'CAP', `Top 10 wallets hold ${d.top10.toFixed(1)}%.`));
  each(/\b(?:listed\s+on\s+coingecko|on\s+coingecko)\b/gi, m =>
    add(m[0], d.listed ? 'TRUE' : 'CAP', d.listed ? 'It has a CoinGecko coin page.' : 'This address has no CoinGecko coin page.'));
  each(/\b(?:(?:liquidity|lp)\s+(?:is\s+)?(?:locked|burned|burnt)|partner(?:ed|ship)\s+with\s+[^.!?\n]{2,40}|guaranteed|100%\s+safe|can'?t\s+lose|next\s+\d+x|\d+x\s+(?:soon|incoming|guaranteed)|backed\s+by\s+[^.!?\n]{2,40})/gi, m =>
    add(m[0], "CAN'T CHECK", 'Market data cannot prove this. Treat it as unproven.'));
  return out;
}

// Groups search results by coin and picks the most likely real one.
export function pickReal(query, tokens) {
  const q = query.toLowerCase();
  const same = tokens.filter(t => t.symbol?.toLowerCase() === q || t.name?.toLowerCase() === q);
  const pool = (same.length ? same : tokens).slice()
    .sort((a, b) => (b.listed - a.listed) || (b.liquidity - a.liquidity));
  return { real: pool[0] || null, copies: same.length ? pool.slice(1) : [], sure: !!pool[0]?.listed && same.length > 0 };
}
