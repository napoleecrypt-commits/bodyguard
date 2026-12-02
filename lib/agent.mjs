// The guard: watches a coin on its own, decides, and logs why. Plain rules decide, so every number is real.
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
const DIR = new URL('../data/', import.meta.url), FILE = new URL('watches.json', DIR);
const pct = (now, then) => then > 0 ? (now / then - 1) * 100 : null;
const usd = v => '$' + v.toLocaleString('en-US', { maximumFractionDigits: v < 100 ? 2 : 0 });

// now/first: {sell, liquidity, top10, mint, freeze}. sell is null when no route exists.
export function decide(now, first, floor) {
  const danger = [], warn = [];
  if (now.sell === null) danger.push('No sell route found right now.');
  else if (now.sell < floor) danger.push(`You would get ${usd(now.sell)}, under your ${usd(floor)} limit.`);
  else if (now.sell < floor * 1.15) warn.push(`You would get ${usd(now.sell)}, close to your ${usd(floor)} limit.`);
  const liq = pct(now.liquidity, first.liquidity);
  if (liq !== null && liq <= -40) danger.push(`Reported liquidity is down ${(-liq).toFixed(0)}% since we started.`);
  else if (liq !== null && liq <= -15) warn.push(`Reported liquidity is down ${(-liq).toFixed(0)}% since we started.`);
  if (now.top10 !== null && first.top10 !== null && now.top10 - first.top10 >= 5) warn.push(`Top 10 wallets went from ${first.top10.toFixed(1)}% to ${now.top10.toFixed(1)}%.`);
  if (first.mint === 'no' && now.mint && now.mint !== 'no') danger.push('Mint authority was switched on.');
  if (first.freeze === 'no' && now.freeze && now.freeze !== 'no') danger.push('Freeze authority was switched on.');
  if (danger.length) return { status: 'GET OUT', reasons: danger.concat(warn) };
  if (warn.length) return { status: 'WATCH', reasons: warn };
  return { status: 'OK', reasons: [`You would get ${usd(now.sell)}, above your ${usd(floor)} limit.`] };
}

export class Agent {
  constructor({ look, every = 300000, max = 25 }) { this.look = look; this.every = every; this.max = max; this.watches = new Map(); this.busy = false; }
  async load() {
    try { for (const w of JSON.parse(await readFile(FILE, 'utf8'))) this.watches.set(w.id, w); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  save() {
    return this.saving = (this.saving || Promise.resolve()).catch(() => {}).then(async () => {
      await mkdir(DIR, { recursive: true });
      const tmp = new URL('watches.tmp', DIR);
      await writeFile(tmp, JSON.stringify([...this.watches.values()])); await rename(tmp, FILE);
    });
  }
  async add({ address, amount, floor }) {
    if (this.watches.size >= this.max) throw Object.assign(new Error('The agent is full right now.'), { full: true });
    const w = { id: randomUUID(), address, amount, floor, first: null, log: [] };
    await this.check(w);                       // a failed first look means nothing is saved
    this.watches.set(w.id, w); await this.save(); return w;
  }
  async remove(id) { const ok = this.watches.delete(id); if (ok) await this.save(); return ok; }
  async check(w) {
    const now = await this.look(w.address, w.amount);
    w.first ??= now; w.name = now.name; w.symbol = now.symbol;
    const d = decide(now, w.first, w.floor);
    const changed = w.log[0] && w.log[0].status !== d.status;
    w.log.unshift({ at: new Date().toISOString(), ...d, changed: !!changed, sell: now.sell, liquidity: now.liquidity, sources: now.sources });
    w.log.length = Math.min(w.log.length, 100);
  }
  async round() {
    if (this.busy) return; this.busy = true;
    try {
      for (const w of [...this.watches.values()]) {
        try { await this.check(w); }
        catch (e) { w.log.unshift({ at: new Date().toISOString(), status: 'NO DATA', reasons: [e.message], changed: false, sources: [] }); w.log.length = Math.min(w.log.length, 100); }
      }
      if (this.watches.size) await this.save();
    } finally { this.busy = false; }
  }
  start() { setInterval(() => this.round().catch(console.error), this.every).unref(); }
}
