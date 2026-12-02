import { gecko, rpc, sellQuote, ADDRESS, ApiError, SOL, NATIVE, USDC } from './sources.mjs';
import { analyze } from './analyze.mjs';
import { readPnl } from './pnl.mjs';
import { phishing, bigSellers, judge, plain } from './rules.mjs';
const n = v => v === null || v === undefined || v === '' ? null : Number(v);
const PROGRAMS = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'];
const soft = p => p.catch(() => null);

async function accounts(wallet) {
  const m = new Map();
  for (const programId of PROGRAMS) for (const x of (await rpc('getTokenAccountsByOwner', [wallet, { programId }, { encoding: 'jsonParsed' }])).value) {
    const i = x.account.data.parsed.info, a = m.get(i.mint) || { frozen: false, delegate: null };
    a.frozen ||= i.state === 'frozen'; a.delegate ||= i.delegate || null; m.set(i.mint, a);
  }
  return m;
}

// base: Map of mint -> first snapshot, when the agent is guarding. deep: how many of the biggest coins get the full check.
export async function scan(wallet, { base = null, deep = 10, analysis = deep > 0 } = {}) {
  if (!ADDRESS.test(wallet)) throw new ApiError(400, 'That is not a Solana address.');
  const [b, accts, tr, pl] = await Promise.all([gecko(`/wallets/${wallet}/balances?networks=solana`), soft(accounts(wallet)), soft(gecko(`/networks/solana/wallets/${wallet}/transfers`)), deep ? soft(gecko(`/wallets/${wallet}/pnl?networks=solana`)) : null]);
  const pnl = pl ? readPnl(pl.data.attributes) : null, pnlOf = new Map(pnl?.rows.map(r => [r.mint, r]));
  const a = b.data.attributes;
  const coins = a.balances.map(x => { const acct = accts?.get(x.address); const native = x.address === NATIVE;
    return { mint: x.address, native, name: plain(x.name), symbol: plain(x.symbol), coingeckoId: x.coingecko_coin_id, amount: n(x.balance), raw: x.balance_raw,
      pnl: pnlOf.get(x.address) || null, price: n(x.price_usd), value: n(x.value_usd), change24h: n(x.h24_price_change_percentage), liquidity: n(x.total_reserve_in_usd),
      frozen: acct?.frozen || false, delegate: acct?.delegate || null, phishing: native ? [] : phishing({ name: x.name, symbol: x.symbol, coingeckoId: x.coingecko_coin_id, listed: !!x.coingecko_coin_id }) }; });
  await Promise.all(coins.filter(c => c.value >= 1).slice(0, deep).map(async c => {
    c.deep = true;
    const skip = c.native || c.mint === USDC || c.mint === SOL || c.liquidity > 1e8;
    const p = `/networks/solana/tokens/${c.mint}`;
    const more = analysis && !skip ? Promise.all([soft(gecko(p + '?include=top_pools')), soft(gecko(p + '/holders_chart?days=7'))]) : null;
    const [info, holders, trades, exit] = await Promise.all([skip ? null : soft(gecko(p + '/info')), skip ? null : soft(gecko(p + '/top_holders?holders=40')),
      skip ? null : soft(gecko(p + '/trades?trade_volume_in_usd_greater_than=500')), c.mint === USDC ? { state: 'ok', usd: c.value } : sellQuote(c.native ? SOL : c.mint, c.raw)]);
    c.exit = exit; c.mintAuth = info?.data.attributes.mint_authority ?? null;
    c.freeze = info?.data.attributes.freeze_authority ?? null; c.top10 = n(info?.data.attributes.holders?.distribution_percentage?.top_10);
    const [tok, hc] = (await more) || [], list = hc?.data?.attributes?.token_holders_list || [];
    c.extra = { major: skip, dev: info?.data.attributes.developer_holding_percentage ?? null, pools: (tok?.included || []).map(p => ({ created: p.attributes.pool_created_at, tx: p.attributes.transactions?.h24 })), holdersFirst: list[0]?.[1] ?? null, holdersLast: list.at(-1)?.[1] ?? null };
    c.sellersChecked = skip || !!(holders && trades);
    c.sellers = holders && trades ? bigSellers(c.mint, holders.data.attributes.holders, trades.data.map(t => t.attributes), wallet) : [];
  }));
  for (const c of coins) { const bs = base?.get?.(c.mint);
    Object.assign(c, judge({ ...c, mint: c.mintAuth }, bs ? { ...bs, mint: bs.mintAuth } : null)); delete c.phishing;
    if (analysis && c.deep) c.analysis = analyze(c, c.extra); delete c.extra; }
  const held = new Set(coins.map(c => c.mint));
  const bait = [...new Map((tr?.data || []).map(t => t.attributes).filter(t => t.direction === 'in' && !held.has(t.token_address))
    .map(t => ({ mint: t.token_address, name: plain(t.name), symbol: plain(t.symbol), at: t.block_timestamp, flags: phishing({ name: t.name, symbol: t.symbol }) }))
    .filter(t => t.flags.length).map(t => [t.mint, t])).values()];
  const checked = coins.filter(c => c.exit?.state === 'ok' || c.exit?.state === 'none');
  const activity = (tr?.data || []).slice(0, 12).map(t => t.attributes).map(t => ({ dir: t.direction, symbol: plain(t.symbol), amount: n(t.amount), at: t.block_timestamp, other: t.direction === 'in' ? t.from_address : t.to_address,
    flagged: phishing({ name: t.name, symbol: t.symbol }).length > 0 }));
  return { wallet, pnl: pnl && { realized: pnl.realized, unknownSales: pnl.unknownSales, tokens: pnl.tokens }, activity, at: new Date().toISOString(), total: n(a.total_value_usd), holdings: a.total_holdings, shownCoins: coins.length,
    exit: { coins: checked.length, shown: checked.reduce((s, c) => s + c.value, 0), sell: checked.reduce((s, c) => s + (c.exit.usd || 0), 0), unknown: coins.filter(c => c.exit?.state === 'unknown').length },
    approvalsChecked: !!accts, transfersChecked: !!tr, coins, bait };
}
