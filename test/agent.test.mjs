import test from 'node:test';
import assert from 'node:assert/strict';
import { decide, Agent } from '../lib/agent.mjs';
const first = { sell: 1000, liquidity: 1e5, top10: 30, mint: 'no', freeze: 'no' };
const s = (x, floor = 500) => decide({ ...first, ...x }, first, floor).status;
test('decisions', () => {
  assert.equal(s({}), 'OK');
  assert.equal(s({ sell: 520 }), 'WATCH');
  assert.equal(s({ sell: 400 }), 'GET OUT');
  assert.equal(s({ sell: null }), 'GET OUT');
  assert.equal(s({ liquidity: 8e4 }), 'WATCH');
  assert.equal(s({ liquidity: 5e4 }), 'GET OUT');
  assert.equal(s({ top10: 36 }), 'WATCH');
  assert.equal(s({ freeze: 'yes' }), 'GET OUT');
  assert.equal(s({ top10: null, mint: null }), 'OK');
});
test('acts on its own, notes the change, survives a failed look', async () => {
  let next = first; const a = new Agent({ look: async () => { if (!next) throw new Error('down'); return next; } });
  a.save = async () => {};
  const w = await a.add({ address: 'x', amount: 1, floor: 500 });
  next = { ...first, sell: 100 }; await a.round();
  assert.equal(w.log[0].status, 'GET OUT'); assert.ok(w.log[0].changed);
  next = null; await a.round(); assert.equal(w.log[0].status, 'NO DATA');
});
