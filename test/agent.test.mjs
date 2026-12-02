import test from 'node:test';
import assert from 'node:assert/strict';
import { Agent } from '../lib/agent.mjs';
const coin = (o = {}) => ({ mint: 'C', symbol: 'CAT', value: 100, liquidity: 1000, deep: true, exit: { state: 'ok', usd: 98 }, flags: [], ...o });
const snap = (coins, o = {}) => ({ total: 100, holdings: 1, approvalsChecked: true, coins, bait: [], ...o });
const exitFlag = { level: 'danger', text: 'No way to sell this right now.', key: 'exit' };
test('logs a change once, notes recovery, survives outages, expires', async () => {
  let next = snap([coin()]), t = 1e12;
  const a = new Agent({ scan: async () => { if (!next) throw new Error('down'); return next; }, store: { load: async () => [], save: async () => {} }, now: () => t });
  const g = await a.add('W');
  assert.equal(g.log.length, 1);
  next = snap([coin({ exit: { state: 'none' }, flags: [exitFlag] })]); await a.round();
  assert.match(g.log[0].text, /No way to sell/); assert.equal(g.log.length, 2);
  await a.round(); assert.equal(g.log.length, 2);
  next = snap([coin({ exit: { state: 'unknown' } })]); await a.round(); assert.equal(g.log.length, 2);
  next = null; await a.round(); assert.equal(g.error, 'down'); assert.equal(g.log.length, 2);
  next = snap([coin()]); await a.round(); assert.match(g.log[0].text, /warning is gone/); assert.equal(g.error, null);
  next = snap([coin()], { total: 50 }); await a.round(); assert.match(g.log[0].text, /moved from/);
  t += 9e7; await a.round(); assert.equal(a.guards.size, 1);
  t += 6e8; await a.round(); assert.equal(a.guards.size, 0);
});
test('full agent refuses politely', async () => {
  const a = new Agent({ scan: async () => snap([coin()]), store: { save: async () => {} }, max: 1 });
  await a.add('A'); await assert.rejects(a.add('B'), e => e.full);
});
