// CoinGecko counts coins you received without buying as costing nothing. That is not proven profit, so it is kept apart.
const n = v => v === null || v === undefined || v === '' ? null : Number(v);
export function readPnl(a) {
  const rows = a.token_stats.map(t => {
    const bought = n(t.total_buy_token_amount) || 0, sold = n(t.total_sell_token_amount) || 0;
    return { mint: t.address, symbol: t.symbol, realized: n(t.realized_pnl_usd), unrealized: n(t.unrealized_pnl_usd), buys: t.total_buy_count, sells: t.total_sell_count,
      soldUsd: n(t.total_sell_usd) || 0, known: bought > 0 && sold <= bought * 1.01 };
  });
  const known = rows.filter(r => r.known);
  return { realized: known.reduce((s, r) => s + (r.realized || 0), 0), unknownSales: rows.filter(r => !r.known).reduce((s, r) => s + r.soldUsd, 0), tokens: a.total_tokens, rows };
}
