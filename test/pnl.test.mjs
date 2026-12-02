import test from 'node:test';
import assert from 'node:assert/strict';
import { readPnl } from '../lib/pnl.mjs';
import { recap } from '../lib/agent.mjs';
test('sales without a recorded buy are not called profit', () => {
  const t = o => ({ address: 'A', symbol: 'A', realized_pnl_usd: '10', unrealized_pnl_usd: null, total_buy_count: 1, total_sell_count: 1, total_buy_token_amount: '5', total_sell_token_amount: '5', total_sell_usd: '30', ...o });
  const r = readPnl({ total_tokens: 2, token_stats: [t({}), t({ address: 'B', realized_pnl_usd: '466', total_buy_token_amount: '0', total_sell_usd: '466' })] });
  assert.equal(r.realized, 10); assert.equal(r.unknownSales, 466);
});
test('recap only uses the last 24 hours', () => {
  const r = recap({ history: [{ at: 0, total: 1 }, { at: 1e8, total: 50 }, { at: 1.1e8, total: 40 }], log: [{ at: 0, level: 'danger' }, { at: 1.1e8, level: 'warn' }] }, 1.2e8);
  assert.deepEqual([r.start, r.now, r.low, r.high, r.danger, r.warn], [50, 40, 40, 50, 0, 1]);
});
