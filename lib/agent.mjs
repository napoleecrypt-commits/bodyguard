// The agent: rescans each guarded wallet on its own, compares it with what it remembers, and logs only what changed.
import { randomUUID } from 'node:crypto';
import { grade } from './analyze.mjs';
const usd = v => '$' + v.toLocaleString('en-US', { maximumFractionDigits: v < 100 ? 2 : 0 });
const DAY = 864e5, TERM = 7 * DAY;

// memory: { total, coins: { mint: { symbol, keys, checked } } }
export function changes(memory, s) {
  const out = [], add = (level, text, key) => out.push({ level, text, key });
  if (memory.total > 1 && Math.abs(s.total / memory.total - 1) >= 0.1) add(s.total < memory.total ? 'warn' : 'info', `Your wallet moved from ${usd(memory.total)} to ${usd(s.total)}.`);
  for (const c of s.coins) {
    const m = memory.coins[c.mint];
    if (!m && c.value >= 1) add('info', `${c.symbol || 'A new coin'} is now in your top coins, shown at ${usd(c.value)}.`);
    for (const f of c.flags) if (!m || !m.keys.includes(f.key)) add(f.level, `${c.symbol || 'Unknown coin'}: ${f.text}`, f.key);
    if (m) for (const k of m.keys) {
      const kind = k.split(':')[0], known = kind === 'exit' ? c.exit && c.exit.state !== 'unknown' : ['frozen', 'delegate'].includes(kind) ? s.approvalsChecked : false;
      if (known && !c.flags.some(f => f.key.split(':')[0] === kind)) // worse or milder is reported above; gone means no warning of that kind is left
        add('info', `${c.symbol}: an earlier warning is gone (${k.split(':')[0]}).`);
    }
  }
  for (const b of s.bait) if (!memory.bait.includes(b.mint)) add('danger', `${b.symbol || 'A coin'} was sent to you and looks like bait: ${b.flags[0].text}`, 'bait');
  for (const p of s.poison || []) if (!(memory.poison || []).includes(p.fake)) add('danger', p.text, 'poison');
  return out;
}
export function remember(memory, s) {
  const coins = { ...(memory?.coins || {}) };
  for (const c of s.coins) {
    const old = coins[c.mint]?.keys || [], now = c.flags.map(f => f.key);
    // keep a warning we could not re-check this time, so a short outage does not repeat it later
    const kept = old.filter(k => { const kind = k.split(':')[0]; return (kind === 'exit' && (!c.exit || c.exit.state === 'unknown')) || (['frozen', 'delegate'].includes(kind) && !s.approvalsChecked) || (kind === 'seller' && !c.sellersChecked) || (kind === 'auth' && !c.deep) || (kind === 'liquidity' && c.liquidity === null); });
    coins[c.mint] = { symbol: c.symbol, keys: [...new Set([...now, ...kept])] };
  }
  return { total: s.total, coins, bait: [...new Set([...(memory?.bait || []), ...s.bait.map(b => b.mint)])], poison: [...new Set([...(memory?.poison || []), ...(s.poison || []).map(p => p.fake)])].slice(-200) };
}

const thin = (a, max) => { const step = Math.ceil(a.length / max) || 1; return a.filter((_, i) => i % step === 0 || i === a.length - 1); };
// What happened over the last 24 hours, from the agent's own records only.
export function recap(g, now) {
  const since = now - DAY, pts = g.history.filter(p => p.at >= since), log = g.log.filter(l => l.at >= since);
  return { from: pts[0]?.at ?? null, start: pts[0]?.total ?? null, now: pts.at(-1)?.total ?? null, low: pts.length ? Math.min(...pts.map(p => p.total)) : null, high: pts.length ? Math.max(...pts.map(p => p.total)) : null,
    danger: log.filter(l => l.level === 'danger').length, warn: log.filter(l => l.level === 'warn').length, points: thin(g.history, 200).map(p => [p.at, p.total]) };
}

const day = t => new Date(t).toISOString().slice(0, 10);
export class Agent {
  // store: see store.mjs. Each check reads the watch fresh, so a page and the timer can work on it at the same time.
  constructor({ scan, store, mailer = null, max = 25, perOwner = 3, every = 15 * 60e3, deepEvery = 3 * 60 * 60e3, now = Date.now }) { Object.assign(this, { scan, store, mailer, max, perOwner, every, deepEvery, now }); }
  get(id) { return typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id) ? this.store.get(id) : null; }
  async add(wallet, first, owner) {
    await this.expire();
    if (await this.store.count() >= this.max) throw Object.assign(new Error('All watch spots are taken right now. You can still scan.'), { full: true });
    if (owner && await this.store.incr(`own:${owner}:${day(this.now())}`, 86400) > this.perOwner) throw Object.assign(new Error(`You can start ${this.perOwner} watches a day, so spots stay open for others. You can still scan.`), { full: true });
    const s = first || await this.scan(wallet);
    const g = { id: randomUUID(), wallet, started: this.now(), until: this.now() + TERM, nextAt: this.now() + this.every, checks: 0, deepAt: 0, base: {}, memory: null, log: [], history: [] };
    this.apply(g, s, true); await this.store.put(g); return g;
  }
  apply(g, s, deep) {
    const events = g.memory ? changes(g.memory, s) : s.coins.flatMap(c => c.flags.map(f => ({ level: f.level, text: `${c.symbol || 'Unknown coin'}: ${f.text}` }))).concat(s.bait.map(b => ({ level: 'danger', text: `${b.symbol || 'A coin'} was sent to you and looks like bait.` })), (s.poison || []).map(p => ({ level: 'danger', text: p.text })));
    if (!g.memory) events.unshift({ level: 'info', text: `Watching started. Wallet shows ${usd(s.total)} across ${s.holdings} holdings.` });
    for (const c of s.coins) g.base[c.mint] ??= { liquidity: c.liquidity, mintAuth: c.mintAuth ?? null, freeze: c.freeze ?? null };
    for (const c of s.coins) if (c.deep) { const b = g.base[c.mint]; b.mintAuth ??= c.mintAuth; b.freeze ??= c.freeze; }
    g.memory = remember(g.memory, s); g.history = [...(g.history || []), { at: this.now(), total: s.total }].slice(-900); g.checks++; g.checkedAt = this.now(); g.error = null; if (deep) g.deepAt = this.now();
    // Predictions: kept with the price at the time, then checked 24 hours later against the real price.
    g.calls ??= [];
    for (const k of g.calls) if (!k.result && this.now() - k.at >= DAY) { const c = s.coins.find(c => c.mint === k.mint); const r = c && grade(k, c.price); if (r) k.result = { ...r, at: this.now() }; else if (this.now() - k.at >= 2 * DAY) k.result = { missed: true }; }
    for (const c of s.coins) if (c.analysis && c.analysis.outlook !== 'Unclear' && !g.calls.some(k => k.mint === c.mint && this.now() - k.at < DAY)) g.calls.unshift({ at: this.now(), mint: c.mint, symbol: c.symbol, outlook: c.analysis.outlook, action: c.analysis.action, score: c.analysis.score, price: c.price });
    g.calls = g.calls.slice(0, 100); if (s.coins.some(c => c.analysis)) g.analysisAt = this.now();
    g.log = [...events.map(e => ({ at: this.now(), ...e })), ...g.log].slice(0, 200);
    return events;
  }
  async renew(id) { const g = await this.get(id); if (!g) return null; g.until = this.now() + TERM; await this.store.put(g); return g; }
  async remove(id) { const g = await this.store.get(id); if (g?.mail?.token) await this.store.kvDel('mail:' + g.mail.token); return this.store.del(id); }
  async expire() { for (const id of await this.store.expired(this.now())) await this.remove(id); }
  async check(g, allowDeep = true) {
    const deep = allowDeep && this.now() - g.deepAt >= this.deepEvery; let events = [];
    try { events = this.apply(g, await this.scan(g.wallet, { base: new Map(Object.entries(g.base)), deep: deep ? 10 : 0, analysis: deep && this.now() - (g.analysisAt || 0) >= 6 * 36e5 }), deep); }
    catch (e) { g.error = e.message; }
    g.nextAt = this.now() + this.every;
    const fresh = await this.store.get(g.id); if (!fresh) return; // stopped while we were checking
    g.until = fresh.until; g.mail = fresh.mail; // these belong to the person, not the check
    if (events.length) await this.mailer?.alert(g, events).catch(() => {});
    await this.store.put(g);
  }
  // Checks the watches that are due, inside a time budget so a hosted function never runs out of time.
  async tick({ budget = 40e3, k = 10 } = {}) {
    if (this.busy) return { checked: 0 }; this.busy = true; const t0 = Date.now(); let checked = 0;
    try {
      await this.expire();
      for (const g of await this.store.due(this.now(), k)) { const used = Date.now() - t0; if (used > budget) break; await this.check(g, used < budget - 30e3); checked++; }
    } finally { this.busy = false; }
    return { checked };
  }
  start(ms = 60e3) { setInterval(() => this.tick().catch(console.error), ms).unref(); }
}
