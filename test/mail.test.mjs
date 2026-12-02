import test from 'node:test';
import assert from 'node:assert/strict';
import { Mailer, validEmail, mask, defuse, mailView } from '../lib/mail.mjs';
import { changes, remember } from '../lib/agent.mjs';
import { judge } from '../lib/rules.mjs';
const guard = () => ({ wallet: 'AAAA11112222BBBB' });
const bad = { level: 'danger', text: 'CAT: No way to sell this right now.', key: 'exit:none' };

test('addresses and masking', () => {
  assert.ok(validEmail('a.b+c@mail.co')); for (const v of ['x', 'a@b', 'a b@c.co', 'a@c.co,b@d.co', 'a@c.co\nBcc: z@z.co', null]) assert.equal(validEmail(v), false);
  assert.equal(mask('napolee@gmail.com'), 'n***@g***.com');
});
test('coin names cannot become links', () => { const t = defuse('Claim at https://evil.com or jup-drop.xyz now'); assert.ok(!/https?:|evil\.com|drop\.xyz/.test(t)); });
test('nothing is sent before the owner confirms, then at most 3 a day', async () => {
  const out = []; let t = 1e12; const m = new Mailer({ send: async x => out.push(x), ready: () => true, now: () => t }), g = guard();
  await m.ask(g, 'a@b.co'); assert.equal(out.length, 1); await m.alert(g, [bad]); assert.equal(out.length, 1);
  assert.ok(!JSON.stringify(mailView(g)).includes(g.mail.token));
  await assert.rejects(m.ask(guard(), 'A@b.co'), /just emailed/);
  g.mail.state = 'on'; for (let i = 0; i < 5; i++) await m.alert(g, [bad]); assert.equal(out.length, 4);
  t += 9e7; await m.alert(g, []); assert.equal(out.length, 5);
});
test('small changes are not emailed and a failed send is retried', async () => {
  let fail = true; const out = []; const m = new Mailer({ send: async x => { if (fail) throw new Error('down'); out.push(x); }, ready: () => true }), g = guard();
  g.mail = { to: 'a@b.co', state: 'on', token: 't', sent: [], queue: [] };
  await m.alert(g, [{ level: 'info', text: 'x' }]); assert.equal(g.mail.queue.length, 0);
  await m.alert(g, [bad]); assert.equal(g.mail.error, 'down'); fail = false; await m.alert(g, []); assert.equal(out.length, 1);
});
test('off until it is set up', async () => { await assert.rejects(new Mailer({ ready: () => false }).ask(guard(), 'a@b.co'), /not switched on/); });

const snap = (o, base) => { const c = { mint: 'C', symbol: 'CAT', value: 100, liquidity: 1000, deep: true, sellersChecked: true, mintAuth: 'no', freeze: 'no', ...o }; c.flags = judge({ ...c, mint: c.mintAuth }, base).flags; return { total: 100, holdings: 1, approvalsChecked: true, coins: [c], bait: [] }; };
const step = (m, s) => [changes(m, s).map(e => e.text).join(' '), remember(m, s)];
test('a worse exit is always reported', () => {
  let m = remember(null, snap({ exit: { state: 'ok', usd: 70 } })), out;
  [out, m] = step(m, snap({ exit: { state: 'ok', usd: 5 } })); assert.match(out, /95%/); assert.doesNotMatch(out, /gone/);
  [out, m] = step(m, snap({ exit: { state: 'none' } })); assert.match(out, /No way to sell/);
  [out, m] = step(m, snap({ exit: { state: 'none' } })); assert.equal(out, '');
  [out, m] = step(m, snap({ exit: { state: 'ok', usd: 99 } })); assert.match(out, /gone/);
});
test('a worse liquidity drop is reported', () => {
  const base = { liquidity: 1000 }, e = { exit: { state: 'ok', usd: 99 } }; let m = remember(null, snap({ ...e, liquidity: 800 }, base)), out;
  [out, m] = step(m, snap({ ...e, liquidity: 10 }, base)); assert.match(out, /99%/);
});
test('warnings not re-checked are not repeated', () => {
  const base = { liquidity: 1000, mint: 'no', freeze: 'no' }, e = { exit: { state: 'ok', usd: 99 } }; let m = remember(null, snap(e, base)), out;
  [out, m] = step(m, snap({ ...e, mintAuth: 'yes' }, base)); assert.match(out, /More coins/);
  [out, m] = step(m, snap({ ...e, deep: false, mintAuth: null, sellersChecked: undefined }, base));
  [out, m] = step(m, snap({ ...e, mintAuth: 'yes' }, base)); assert.equal(out, '');
});
