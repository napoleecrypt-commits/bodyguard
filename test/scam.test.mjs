import test from 'node:test';
import assert from 'node:assert/strict';
import { powers, poisoning, unasked, geckoFlags, verdict, nameFlags } from '../lib/scam.mjs';
const T22 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const ext = (...e) => ({ mintAuthority: null, freezeAuthority: null, extensions: e.map(([extension, state]) => ({ extension, state })) });
const keys = f => f.map(x => x.level + ':' + x.key);

test('hidden coin powers: take-back, sale tax, blocked transfers', () => {
  const p = powers(ext(['permanentDelegate', { delegate: 'X' }], ['transferFeeConfig', { newerTransferFee: { transferFeeBasisPoints: 2500 }, olderTransferFee: { transferFeeBasisPoints: 0 }, transferFeeConfigAuthority: 'X' }], ['transferHook', { programId: 'P' }]), T22, false);
  assert.deepEqual(keys(p.flags), ['danger:power:take', 'danger:power:fee', 'warn:power:feeup', 'danger:power:hook']);
  assert.match(p.flags[1].text, /25%/); assert.equal(p.program, 'token-2022');
  // A listed issuer (a dollar coin, a tokenized stock) with the same power gets a note, not a warning.
  assert.equal(powers(ext(['permanentDelegate', { delegate: 'X' }]), T22, true).flags[0].level, 'info');
  // An unused hook and a zero tax are not warnings.
  assert.deepEqual(powers(ext(['transferHook', { programId: null }], ['transferFeeConfig', { newerTransferFee: { transferFeeBasisPoints: 0 } }]), T22, false).flags, []);
  assert.deepEqual(keys(powers(ext(['nonTransferable', {}]), T22, false).flags), ['danger:power:nosend']);
  assert.deepEqual(powers({ mintAuthority: 'A', freezeAuthority: null }, 'x', false), { program: 'token', mintAuth: 'yes', freeze: 'no', flags: [] });
});

const W = 'Wa11etAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA1';
const REAL = 'Fr1endXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXQ9zK', FAKE = 'Fr1endYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYQ9zK';
const tx = (direction, other, at, o = {}) => ({ direction, from_address: direction === 'in' ? other : W, to_address: direction === 'in' ? W : other, block_timestamp: at, tx_hash: at, symbol: 'USDC', token_address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', ...o });
test('fake lookalike addresses are caught, and paying one is the worst case', () => {
  const list = [tx('in', FAKE, '2026-12-02'), tx('out', REAL, '2026-12-01')];
  const p = poisoning(W, list); assert.equal(p.length, 1); assert.equal(p[0].fake, FAKE); assert.equal(p[0].paid, false); assert.match(p[0].text, /Never copy addresses/);
  const paid = poisoning(W, [tx('out', FAKE, '2026-12-03'), ...list]); assert.equal(paid[0].paid, true); assert.match(paid[0].text, /Check that this was really yours/);
  assert.deepEqual(poisoning(W, [tx('out', REAL, '1'), tx('in', REAL, '2')]), []); // the real address sending back is fine
});
test('coins that arrived without you paying are marked unasked-for; swaps are not', () => {
  const g = unasked([tx('in', FAKE, 'a', { token_address: 'ScamMintXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX', symbol: 'FREE' }), tx('in', REAL, 'b', { token_address: 'BoughtMintXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX', tx_hash: 's' }), tx('out', 'PoolXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX', 'c', { tx_hash: 's' })]);
  assert.deepEqual([...g.keys()], ['ScamMintXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX']);
});
test('CoinGecko honeypot and trust flags, and one verdict', () => {
  assert.deepEqual(keys(geckoFlags({ is_honeypot: true, gt_score: 12 })), ['danger:honeypot', 'warn:trust']);
  assert.deepEqual(geckoFlags({ is_honeypot: 'unknown', gt_score: null }), []);
  assert.equal(verdict([{ level: 'warn' }]).label, 'Be careful'); assert.equal(verdict([{ level: 'info' }]).label, 'No trap found');
  assert.ok(nameFlags('Claim at jup-drop.xyz', 'CLAIM').length >= 2); assert.deepEqual(nameFlags('x', 'USDC', true), []);
});
