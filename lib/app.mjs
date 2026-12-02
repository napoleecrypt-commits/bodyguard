// The app's API, shared by the local server and the hosted function.
import { scan } from './scan.mjs';
import { ApiError, ADDRESS } from './sources.mjs';
import { market, coin } from './market.mjs';
import { Agent, recap } from './agent.mjs';
import { Mailer, mailReady, mailView } from './mail.mjs';
const hosted = !!process.env.VERCEL;
// Hosted functions keep no files or timers, so watching stays off there until a database is connected.
export const watchReady = !hosted;
const mailer = new Mailer(), agent = new Agent({ scan, mailer });
if (watchReady) { await agent.load(); agent.start(); }

const recent = new Map(); let running = 0;
function scanOnce(wallet) {
  if (!ADDRESS.test(wallet || '')) throw new ApiError(400, 'That is not a Solana address.');
  const hit = recent.get(wallet);
  if (hit && hit.at > Date.now() - 60000) return hit.p;
  if (running >= 3) throw new ApiError(429, 'Too many scans at once. Try again in a minute.');
  running++;
  const p = scan(wallet).finally(() => running--);
  recent.set(wallet, { at: Date.now(), p }); p.catch(() => recent.delete(wallet));
  if (recent.size > 200) recent.delete(recent.keys().next().value);
  return p;
}
const hits = new Map(); setInterval(() => hits.clear(), 60000).unref();
function limit(ip, kind, max) { const k = ip + kind, c = (hits.get(k) || 0) + 1; hits.set(k, c); if (c > max) throw new ApiError(429, 'Too many requests. Wait a minute.'); }
const view = g => ({ id: g.id, wallet: g.wallet, started: g.started, until: g.until, checks: g.checks, checkedAt: g.checkedAt, error: g.error, total: g.memory.total, log: g.log, recap: recap(g, Date.now()), calls: (g.calls || []).slice(0, 30), mail: mailView(g), mailReady: mailReady() });

async function body(req) {
  if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new ApiError(415, 'Send JSON.');
  let s = ''; for await (const c of req) { s += c; if (s.length > 1000) throw new ApiError(413, 'Too much data.'); }
  try { return JSON.parse(s) || {}; } catch { throw new ApiError(400, 'Bad request.'); }
}
async function api(req, url) {
  const ip = hosted ? req.headers['x-real-ip'] || 'unknown' : req.socket.remoteAddress, q = url.searchParams; // the host sets x-real-ip itself
  if (url.pathname === '/api/status' && req.method === 'GET') return { watch: watchReady };
  if (url.pathname === '/api/scan' && req.method === 'POST') { limit(ip, 's', 6); return { ...(await scanOnce((await body(req)).wallet)), watchReady }; }
  if (url.pathname === '/api/market' && req.method === 'GET') { limit(ip, 'm', 30); return market(); }
  if (url.pathname === '/api/coin' && req.method === 'GET') { limit(ip, 'c', 10); return coin(q.get('id')); }
  if (!watchReady && /^\/api\/(guard|mail)/.test(url.pathname)) throw new ApiError(503, 'Watching is not switched on here yet.');
  if (url.pathname === '/api/guard') {
    limit(ip, 'g', 60);
    if (req.method === 'POST') {
      limit(ip, 'n', 5);
      const b = await body(req);
      try { return view(await agent.add(b.wallet, await scanOnce(b.wallet))); } catch (e) { if (e.full) throw new ApiError(429, e.message); throw e; }
    }
    const g = agent.guards.get(q.get('id')); if (!g) throw new ApiError(404, 'That watch has ended.');
    if (req.method === 'PUT') return view(await agent.renew(g.id));
    if (req.method === 'DELETE') { await agent.remove(g.id); return { ok: true }; }
    if (req.method === 'GET') return view(g);
  }
  if (url.pathname.startsWith('/api/mail/') && req.method === 'POST') {
    limit(ip, 'e', 6); const b = await body(req), what = url.pathname.slice(10);
    const byToken = typeof b.token === 'string' && /^[0-9a-f]{48}$/.test(b.token) && [...agent.guards.values()].find(x => x.mail?.token === b.token);
    if (what === 'ask') { const g = agent.guards.get(b.id); if (!g) throw new ApiError(404, 'That watch has ended.'); await mailer.ask(g, b.email); await agent.save(); return view(g); }
    const g = byToken || (what === 'stop' && agent.guards.get(b.id)); // confirming needs the link from the email
    if (!g?.mail) throw new ApiError(404, 'These alerts have already stopped, or the watch has ended.');
    if (what === 'confirm') g.mail.state = 'on'; else if (what === 'stop') g.mail = null; else throw new ApiError(404, 'Not found.');
    await agent.save(); return { ok: true };
  }
  throw new ApiError(404, 'Not found.');
}

export async function handleApi(req, res) {
  const send = (status, b) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store, private' }); res.end(JSON.stringify(b)); };
  try {
    const url = new URL(req.url, 'http://x'), p = url.searchParams.get('__path');
    if (hosted && p !== null) url.pathname = '/api/' + p; // set by the rewrite in vercel.json
    send(200, await api(req, url));
  } catch (e) {
    if (!(e instanceof ApiError)) console.error(e);
    send(e instanceof ApiError ? e.status : 500, { error: e instanceof ApiError ? e.message : 'Something broke on our side.' });
  }
}
