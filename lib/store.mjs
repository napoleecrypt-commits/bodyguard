// Where watches, the scoreboard and counters live. On your computer: a file. On the hosted site: Upstash Redis.
// Both have the same shape, so the agent does not care which one it gets.
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';

// Guards are kept by id, with two sorted lists: when each is next due, and when each ends.
export function memoryStore({ file = null, legacy = null } = {}) {
  let data = null, saving = Promise.resolve();
  const load = async () => {
    if (data) return data;
    let raw = null; if (file) try { raw = JSON.parse(await readFile(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (!raw && legacy) try { raw = JSON.parse(await readFile(legacy, 'utf8')); } catch {}
    if (Array.isArray(raw)) raw = { guards: Object.fromEntries(raw.map(g => [g.id, g])), kv: {} }; // older files were a plain list
    data = { guards: raw?.guards || {}, kv: raw?.kv || {} }; return data;
  };
  const save = () => { if (!file) return; const dir = new URL('./', file), tmp = new URL('store.tmp', dir);
    return saving = saving.catch(() => {}).then(async () => { await mkdir(dir, { recursive: true }); await writeFile(tmp, JSON.stringify(data), { mode: 0o600 }); await rename(tmp, file); }); };
  const live = (k, now = Date.now()) => { const v = data.kv[k]; if (v && v.until && v.until < now) { delete data.kv[k]; return undefined; } return v; };
  return {
    async count() { return Object.keys((await load()).guards).length; },
    async get(id) { return structuredClone((await load()).guards[id] ?? null); },
    async put(g) { (await load()).guards[g.id] = structuredClone(g); await save(); },
    async del(id) { const d = await load(); const had = !!d.guards[id]; delete d.guards[id]; await save(); return had; },
    async due(now, k) { return Object.values((await load()).guards).filter(g => (g.nextAt ?? 0) <= now).sort((a, b) => (a.nextAt ?? 0) - (b.nextAt ?? 0)).slice(0, k).map(g => structuredClone(g)); },
    async expired(now) { return Object.values((await load()).guards).filter(g => g.until < now).map(g => g.id); },
    async kvGet(k) { await load(); return structuredClone(live(k)?.v ?? null); },
    async kvSet(k, v, ttlSec = 0) { (await load()).kv[k] = { v, until: ttlSec ? Date.now() + ttlSec * 1000 : 0 }; await save(); },
    async kvDel(k) { delete (await load()).kv[k]; await save(); },
    async incr(k, ttlSec) { await load(); const v = live(k); const n = (v?.v || 0) + 1; data.kv[k] = { v: n, until: v?.until || Date.now() + ttlSec * 1000 }; await save(); return n; },
  };
}

export function redisStore(url, token, { fetch: f = fetch } = {}) {
  url = url.replace(/\/$/, '');
  async function run(cmds) {
    let r; try { r = await f(url + '/pipeline', { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000), headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify(cmds) }); }
    catch { throw new Error('The database did not answer.'); }
    if (!r.ok) throw new Error('The database returned an error (' + r.status + ').');
    const out = await r.json(); const bad = out.find(x => x.error); if (bad) throw new Error('The database refused a command.');
    return out.map(x => x.result);
  }
  const one = async (...c) => (await run([c]))[0];
  const parse = s => s === null || s === undefined ? null : JSON.parse(s);
  return {
    async count() { return Number(await one('ZCARD', 'g:end')); },
    async get(id) { return parse(await one('HGET', 'g:all', id)); },
    async put(g) { await run([['HSET', 'g:all', g.id, JSON.stringify(g)], ['ZADD', 'g:due', String(g.nextAt ?? 0), g.id], ['ZADD', 'g:end', String(g.until), g.id]]); },
    async del(id) { const [n] = await run([['HDEL', 'g:all', id], ['ZREM', 'g:due', id], ['ZREM', 'g:end', id]]); return Number(n) > 0; },
    async due(now, k) {
      const ids = await one('ZRANGE', 'g:due', '-inf', String(now), 'BYSCORE', 'LIMIT', '0', String(k)); if (!ids?.length) return [];
      return (await one('HMGET', 'g:all', ...ids)).map(parse).filter(Boolean);
    },
    async expired(now) { return (await one('ZRANGE', 'g:end', '-inf', String(now), 'BYSCORE')) || []; },
    async kvGet(k) { return parse(await one('GET', 'kv:' + k)); },
    async kvSet(k, v, ttlSec = 0) { await one('SET', 'kv:' + k, JSON.stringify(v), ...(ttlSec ? ['EX', String(ttlSec)] : [])); },
    async kvDel(k) { await one('DEL', 'kv:' + k); },
    async incr(k, ttlSec) { const [n] = await run([['INCR', 'kv:' + k], ['EXPIRE', 'kv:' + k, String(ttlSec), 'NX']]); return Number(n); },
  };
}

// Vercel's Upstash connection names its settings KV_REST_API_*; Upstash itself uses UPSTASH_REDIS_REST_*.
export function makeStore(env = process.env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL, token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return { kind: 'redis', ...redisStore(url, token) };
  if (env.VERCEL) return null; // a hosted function has no lasting files
  return { kind: 'file', ...memoryStore({ file: new URL('../data/store.json', import.meta.url), legacy: new URL('../data/guards.json', import.meta.url) }) };
}
