import { coins as cg, gecko, buyQuote, sellQuote, ApiError, ADDRESS } from './sources.mjs';
import { plain } from './rules.mjs';
const n = v => v === null || v === undefined || v === '' ? null : Number(v);
const cache = new Map();
function cached(key, ms, fn) {
  const hit = cache.get(key); if (hit && hit.until > Date.now()) return hit.value;
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  const value = fn(); cache.set(key, { until: Date.now() + ms, value }); value.catch(() => cache.delete(key)); return value;
}
export const MIN_VOLUME = 100000;
export function rank(list) {
  const ok = list.filter(c => n(c.total_volume) >= MIN_VOLUME && n(c.price_change_percentage_24h) !== null && n(c.current_price) > 0);
  const row = c => ({ id: c.id, symbol: plain(c.symbol).toUpperCase(), name: plain(c.name), image: c.image, price: n(c.current_price), change: n(c.price_change_percentage_24h), volume: n(c.total_volume), cap: n(c.market_cap),
    spark: (c.sparkline_in_7d?.price || []).filter((_, i) => i % 6 === 0) });
  const up = [...ok].sort((a, b) => b.price_change_percentage_24h - a.price_change_percentage_24h);
  return { gainers: up.filter(c => c.price_change_percentage_24h > 0).slice(0, 10).map(row), losers: up.filter(c => c.price_change_percentage_24h < 0).reverse().slice(0, 10).map(row), all: new Map(ok.map(c => [c.id, row(c)])) };
}
const load = () => cached('market', 5 * 60e3, async () => {
  const [m, t, news] = await Promise.all([cg('/coins/markets?vs_currency=usd&category=solana-ecosystem&order=volume_desc&per_page=250&page=1&sparkline=true'),
    gecko('/networks/solana/trending_pools?include=base_token').catch(() => null), cg('/news?per_page=6').catch(() => null)]);
  const r = rank(m), seen = new Set(), trending = [];
  for (const p of t?.data || []) {
    const a = t.included?.find(x => x.id === p.relationships.base_token.data.id)?.attributes, id = a?.coingecko_coin_id;
    if (!id || seen.has(id) || !r.all.has(id)) continue; seen.add(id); trending.push(r.all.get(id));
  }
  return { at: Date.now(), gainers: r.gainers, losers: r.losers, trending: trending.slice(0, 10), ids: new Set(r.all.keys()),
    news: (Array.isArray(news) ? news : news?.data || []).filter(x => /^https:\/\//.test(x.url)).slice(0, 5).map(x => ({ title: plain(x.title), url: x.url, source: plain(x.source_name), at: x.posted_at })) };
});
export const market = async () => { const { ids, ...rest } = await load(); return rest; };
export async function coin(id) {
  if (!/^[a-z0-9][a-z0-9-._]{0,80}$/.test(id || '') || !(await load()).ids.has(id)) throw new ApiError(404, 'That coin is not on this list.');
  return cached('c:' + id, 2 * 60e3, async () => {
    const c = await cg(`/coins/${encodeURIComponent(id)}?localization=false&tickers=false&community_data=false&developer_data=false`), mint = ADDRESS.test(c.platforms?.solana || '') ? c.platforms.solana : null;
    const [info, trip] = await Promise.all([mint ? gecko(`/networks/solana/tokens/${mint}/info`).catch(() => null) : null, mint ? roundTrip(mint) : { state: 'unknown' }]);
    const a = info?.data.attributes || {}, m = c.market_data || {};
    return { id, name: plain(c.name), symbol: plain(c.symbol).toUpperCase(), mint, price: n(m.current_price?.usd), cap: n(m.market_cap?.usd), volume: n(m.total_volume?.usd), change7d: n(m.price_change_percentage_7d), fromHigh: n(m.ath_change_percentage?.usd),
      holders: n(a.holders?.count), top10: n(a.holders?.distribution_percentage?.top_10), mintAuth: a.mint_authority ?? null, freeze: a.freeze_authority ?? null, trip };
  });
}
// What $100 in, then straight back out, would return.
async function roundTrip(mint) {
  const buy = await buyQuote(mint, 100e6);
  if (buy.state !== 'ok') return { state: buy.state };
  const sell = await sellQuote(mint, buy.out);
  return sell.state === 'ok' ? { state: 'ok', usd: sell.usd } : { state: sell.state };
}
