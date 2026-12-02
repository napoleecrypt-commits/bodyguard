import test from 'node:test';
import assert from 'node:assert/strict';
import { phishing, bigSellers, judge } from '../lib/rules.mjs';
const levels = x => phishing(x).length;
test('phishing names', () => {
  assert.ok(levels({ name: 'Claim at jup-drop.com', symbol: 'X' }) >= 2);
  assert.equal(levels({ name: 'Fake', symbol: 'U​SDC', listed: false }), 1);
  assert.equal(levels({ name: 'Wrapped SOL', symbol: 'SOL' }), 0);
  assert.equal(levels({ name: 'USD Coin', symbol: 'USDC', coingeckoId: 'usd-coin' }), 0);
  assert.equal(levels({ name: 'Broccoli', symbol: 'Broccoli' }), 0);
});
const T = (o = {}) => ({ kind: 'sell', from_token_address: 'C', tx_from_address: 'H', tx_hash: '1', pool_address: 'P', from_token_amount: '50', volume_in_usd: '900', is_anomalous: false, ...o });
test('big sellers', () => {
  const H = [{ address: 'H', rank: 4, amount: '50' }];
  assert.deepEqual(bigSellers('C', H, [T(), T()], 'me').map(s => [s.rank, s.share]), [[4, 0.5]]);
  assert.equal(bigSellers('C', H, [T({ tx_from_address: 'Z' })], 'me').length, 0);
  assert.equal(bigSellers('C', H, [T({ is_anomalous: true })], 'me').length, 0);
  assert.equal(bigSellers('C', H, [T()], 'H').length, 0);
  assert.equal(bigSellers('C', H, [T({ from_token_amount: '2' })], 'me').length, 0);
});
test('verdicts', () => {
  const c = { value: 100, liquidity: 1000, exit: { state: 'ok', usd: 98 }, mint: 'no', freeze: 'no' };
  const s = (o, b) => judge({ ...c, ...o }, b).status;
  assert.equal(s({}), 'OK');
  assert.equal(s({ exit: { state: 'ok', usd: 70 } }), 'WATCH');
  assert.equal(s({ exit: { state: 'ok', usd: 20 } }), 'DANGER');
  assert.equal(s({ exit: { state: 'none' } }), 'DANGER');
  assert.equal(s({ exit: { state: 'unknown' } }), 'OK');
  assert.equal(s({ delegate: 'D' }), 'WATCH');
  assert.equal(s({ liquidity: 500 }, c), 'DANGER');
  assert.equal(s({ liquidity: null }, c), 'OK');
  assert.equal(s({ freeze: 'yes' }, c), 'DANGER');
});
