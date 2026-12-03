import test from 'node:test';
import assert from 'node:assert/strict';
import { Agent } from '../lib/agent.mjs';
import { memoryStore, redisStore } from '../lib/store.mjs';
const coin = (o = {}) => ({ mint: 'C', symbol: 'CAT', value: 100, liquidity: 1000, deep: true, exit: { state: 'ok', usd: 98 }, flags: [], ...o });
const snap = (coins, o = {}) => ({ total: 100, holdings: 1, approvalsChecked: true, coins, bait: [], ...o });
const exitFlag = { level: 'danger', text: 'No way to sell this right now.', key: 'exit:none' };
const Q = 15 * 60e3;
test('logs a change once, notes recovery, survives outages, expires', async () => {
  let next = snap([coin()]), t = 1e12;
  const store = memoryStore(), a = new Agent({ scan: async () => { if (!next) throw new Error('down'); return next; }, store, now: () => t });
  const step = async () => { t += Q; await a.tick(); return a.get(g.id); };
  const g = await a.add('W'); assert.equal(g.log.length, 1);
  assert.equal((await a.tick()).checked, 0); // not due yet
  next = snap([coin({ exit: { state: 'none' }, flags: [exitFlag] })]); let x = await step();
  assert.match(x.log[0].text, /No way to sell/); assert.equal(x.log.length, 2);
  x = await step(); assert.equal(x.log.length, 2);
  next = snap([coin({ exit: { state: 'unknown' } })]); x = await step(); assert.equal(x.log.length, 2);
  next = null; x = await step(); assert.equal(x.error, 'down'); assert.equal(x.log.length, 2);
  next = snap([coin()]); x = await step(); assert.match(x.log[0].text, /warning is gone/); assert.equal(x.error, null);
  next = snap([coin()], { total: 50 }); x = await step(); assert.match(x.log[0].text, /moved from/);
  t += 7 * 864e5; await a.tick(); assert.equal(await store.count(), 0);
});
test('full agent refuses politely, and one visitor cannot take every spot', async () => {
  const a = new Agent({ scan: async () => snap([coin()]), store: memoryStore(), max: 1 });
  await a.add('A'); await assert.rejects(a.add('B'), e => e.full);
  const b = new Agent({ scan: async () => snap([coin()]), store: memoryStore(), perOwner: 2 });
  await b.add('A', null, 'me'); await b.add('B', null, 'me'); await assert.rejects(b.add('C', null, 'me'), /a day/); await b.add('C', null, 'you');
});
test('stopping a watch mid-check does not bring it back, and an email set mid-check is kept', async () => {
  let t = 1e12, hold; const store = memoryStore();
  const a = new Agent({ scan: () => new Promise(r => hold = () => r(snap([coin()]))), store, now: () => t });
  const first = a.add('W', snap([coin()])), g = await first; t += Q;
  let run = a.tick(); await new Promise(r => setTimeout(r, 5)); const fresh = await store.get(g.id); fresh.mail = { state: 'pending', token: 'x' }; await store.put(fresh); hold(); await run;
  assert.equal((await store.get(g.id)).mail.token, 'x');
  t += Q; run = a.tick(); await new Promise(r => setTimeout(r, 5)); await a.remove(g.id); hold(); await run;
  assert.equal(await store.get(g.id), null);
});
test('the hosted database speaks plain Redis commands', async () => {
  const sent = []; const s = redisStore('https://db.example', 'tok', { fetch: async (u, o) => { sent.push(JSON.parse(o.body)); return { ok: true, json: async () => JSON.parse(o.body).map(c => ({ result: c[0] === 'INCR' ? 1 : c[0] === 'HGET' ? JSON.stringify({ id: 'x' }) : 'OK' })) }; } });
  await s.put({ id: 'x', nextAt: 5, until: 9 }); assert.deepEqual(sent[0].map(c => c[0]), ['HSET', 'ZADD', 'ZADD']);
  assert.deepEqual(await s.get('x'), { id: 'x' }); assert.equal(await s.incr('k', 60), 1); assert.deepEqual(sent.at(-1)[1], ['EXPIRE', 'kv:k', '60', 'NX']);
});
