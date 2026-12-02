import test from 'node:test';
import assert from 'node:assert/strict';
import { findSubject, checkClaims, pickReal } from '../lib/claims.mjs';
const d = { holders: 5000, liquidity: 20000, marketCap: 1e6, volume24h: 5000, change: { h24: 12 }, mint: 'no', freeze: 'yes', top10: 60, listed: false };
const v = text => checkClaims(text, d).map(c => c.verdict);
test('finds the coin', () => {
  assert.equal(findSubject('ape $WIF now').query, 'WIF');
  assert.equal(findSubject('bonk').query, 'bonk');
  assert.ok(findSubject('ca: DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263').address);
  assert.deepEqual(findSubject('this one is going to change your life trust me'), {});
});
test('numbers', () => {
  assert.deepEqual(v('100k holders'), ['CAP']);
  assert.deepEqual(v('5,000 holders'), ['TRUE']);
  assert.deepEqual(v('$20k liquidity'), ['TRUE']);
  assert.deepEqual(v('$5m mcap'), ['CAP']);
});
test('price moves need a time period', () => {
  assert.deepEqual(v('up 500% today'), ['CAP']);
  assert.deepEqual(v('up 12% in 24h'), ['TRUE']);
  assert.deepEqual(v('up 500%'), ["CAN'T CHECK"]);
});
test('safety and unprovable claims', () => {
  assert.deepEqual(v('mint revoked'), ['TRUE']);
  assert.deepEqual(v('freeze revoked'), ['CAP']);
  assert.deepEqual(v('top 10 holders own 20%'), ['CAP']);
  assert.deepEqual(v('LP burned, partnered with Google'), ["CAN'T CHECK", "CAN'T CHECK"]);
  assert.deepEqual(checkClaims('mint revoked', {}).map(c => c.verdict), ["CAN'T CHECK"]);
});
test('listed coin beats a bigger copy', () => {
  const r = pickReal('bonk', [{ address: 'a', symbol: 'BONK', listed: false, liquidity: 9 }, { address: 'b', symbol: 'Bonk', listed: true, liquidity: 1 }]);
  assert.equal(r.real.address, 'b'); assert.equal(r.copies.length, 1); assert.ok(r.sure);
});
