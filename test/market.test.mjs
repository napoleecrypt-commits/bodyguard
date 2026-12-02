import test from 'node:test';
import assert from 'node:assert/strict';
import { rank } from '../lib/market.mjs';
test('gainers and losers skip thin or unknown coins', () => {
  const c = (id, ch, vol = 1e6) => ({ id, symbol: id, name: id, current_price: 1, total_volume: vol, price_change_percentage_24h: ch });
  const r = rank([c('a', 5), c('b', 50), c('c', -9), c('d', 900, 10), c('e', null), c('f', -2)]);
  assert.deepEqual(r.gainers.map(x => x.id), ['b', 'a']); assert.deepEqual(r.losers.map(x => x.id), ['c', 'f']);
});
