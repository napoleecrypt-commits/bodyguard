// The app's API, shared by the local server and the hosted function.
import { createHash, timingSafeEqual } from 'node:crypto';
import { scan } from './scan.mjs';
import { ApiError, ADDRESS } from './sources.mjs';
import { market, coin, checkCoin } from './market.mjs';
import { Agent, recap } from './agent.mjs';
import { Mailer, mailReady, mailView } from './mail.mjs';
import { makeStore, memoryStore } from './store.mjs';
import { Board } from './board.mjs';
import { brief, ask, facts, brainReady } from './brain.mjs';
const hosted = !!process.env.VERCEL;
// Watching and the scoreboard need somewhere lasting to keep things: a file here, a database when hosted.
const store = makeStore();
export const watchReady = !!store;
const scratch = store || memoryStore(); // limits and AI notes still work without a database, per copy
const mailer = new Mailer({ store: scratch }), agent = store && new Agent({ scan, mailer, store }), board = store && new Board({ store });
if (store?.kind === 'file') { agent.start(); const b = () => board.tick().catch(e => console.error('board:', e.message)); setTimeout(b, 5000).unref(); setInterval(b, 5 * 60e3).unref(); }
// With no timer running, a visit does the work that is due: new calls every 6 hours, checks once calls are a day old.
let boardAt = 0;
async function dueBoard() {
  if (Date.now() - boardAt < 5 * 60e3) return; boardAt = Date.now();
  try { await Promise.race([board.tick(), new Promise(r => setTimeout(r, 25e3))]); board.cache = null; } catch (e) { console.error('board:', e.message); }
}
// Until the timer runs, visits also check watches that are due: a quick check each, a few at a time.
let watchAt = 0;
async function dueWatches() {
  if (Date.now() - watchAt < 2 * 60e3) return; watchAt = Date.now();
  try { await agent.tick({ budget: 6e3, k: 3 }); } catch (e) { console.error('watch:', e.message); }
}
const hash = s => createHash('sha256').update(String(s) + (process.env.CRON_SECRET || 'egresso')).digest('hex').slice(0, 24);

const recent = new Map(); let running = 0;
// Limits kept in the shared store, so they hold across every copy of the hosted function.
const over = async (ip, kind, max, sec) => await scratch.incr(`rl:${kind}:${hash(ip)}:${Math.floor(Date.now() / 1000 / sec)}`, sec) > max;
const SCAN_CAP = () => Number(process.env.SCAN_DAILY_CAP || 300); // keeps the CoinGecko allowance safe from one busy bot
async function scanOnce(wallet, ip) {
  if (!ADDRESS.test(wallet || '')) throw new ApiError(400, 'That is not a Solana address.');
  const hit = recent.get(wallet);
  if (hit && hit.at > Date.now() - 60000) return hit.p;
  if (running >= 3) throw new ApiError(429, 'Too many scans at once. Try again in a minute.');
  if (ip && await over(ip, 'scan', 15, 600)) throw new ApiError(429, 'You have checked a lot of wallets. Try again in 10 minutes.');
  if (await scratch.incr('scans:' + new Date().toISOString().slice(0, 10), 86400) > SCAN_CAP()) throw new ApiError(429, 'Egresso has reached today\'s scan limit. Try again tomorrow.');
  running++;
  const p = scan(wallet).then(async s => {
    const f = facts(s); await scratch.kvSet('facts:' + wallet, f, 3600).catch(() => {}); // kept an hour so you can ask about it
    s.brief = await brief(s, { store: scratch }).catch(() => null); return s;
  }).finally(() => running--);
  recent.set(wallet, { at: Date.now(), p }); p.catch(() => recent.delete(wallet));
  if (recent.size > 200) recent.delete(recent.keys().next().value);
  return p;
}
const hits = new Map(); setInterval(() => hits.clear(), 60000).unref();
function limit(ip, kind, max) { const k = ip + kind, c = (hits.get(k) || 0) + 1; hits.set(k, c); if (c > max) throw new ApiError(429, 'Too many requests. Wait a minute.'); }
const view = g => ({ id: g.id, nextAt: g.nextAt, wallet: g.wallet, started: g.started, until: g.until, checks: g.checks, checkedAt: g.checkedAt, error: g.error, total: g.memory.total, log: g.log, recap: recap(g, Date.now()), calls: (g.calls || []).slice(0, 30), mail: mailView(g), mailReady: mailReady() });

async function body(req) {
  if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new ApiError(415, 'Send JSON.');
  let s = ''; for await (const c of req) { s += c; if (s.length > 1000) throw new ApiError(413, 'Too much data.'); }
  try { return JSON.parse(s) || {}; } catch { throw new ApiError(400, 'Bad request.'); }
}
function secretOk(req) {
  const want = process.env.CRON_SECRET, got = String(req.headers.authorization || '').replace(/^Bearer /, '');
  return !!want && want.length >= 16 && got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}
async function api(req, url) {
  const ip = hosted ? req.headers['x-real-ip'] || 'unknown' : req.socket.remoteAddress, q = url.searchParams; // the host sets x-real-ip itself
  if (url.pathname === '/api/status' && req.method === 'GET') return { watch: watchReady, brain: brainReady(), board: !!board, mail: mailReady() };
  if (url.pathname === '/api/scan' && req.method === 'POST') { limit(ip, 's', 6); return { ...(await scanOnce((await body(req)).wallet, ip)), watchReady }; }
  if (url.pathname === '/api/market' && req.method === 'GET') { limit(ip, 'm', 30); return market(); }
  if (url.pathname === '/api/coin' && req.method === 'GET') { limit(ip, 'c', 10); return coin(q.get('id')); }
  if (url.pathname === '/api/check' && req.method === 'GET') { limit(ip, 'k', 8); if (await over(ip, 'check', 40, 3600)) throw new ApiError(429, 'That is a lot of checks. Try again in an hour.'); return checkCoin(q.get('mint')); }
  if (url.pathname === '/api/board' && req.method === 'GET') { limit(ip, 'b', 30); if (!board) throw new ApiError(503, 'The scoreboard is not switched on here yet.'); if (hosted) { await dueBoard(); await dueWatches(); } return board.view(); }
  if (url.pathname === '/api/ask' && req.method === 'POST') {
    limit(ip, 'a', 4); const b = await body(req);
    if (!brainReady()) throw new ApiError(503, 'The AI is not switched on yet.');
    if (!ADDRESS.test(b.wallet || '')) throw new ApiError(400, 'That is not a Solana address.');
    if (typeof b.question !== 'string' || b.question.trim().length < 3) throw new ApiError(400, 'Ask a question about this wallet.');
    if (await over(ip, 'ask', 20, 3600)) throw new ApiError(429, 'That is a lot of questions. Try again in an hour.');
    const f = await scratch.kvGet('facts:' + b.wallet); if (!f) throw new ApiError(404, 'Scan this wallet again first, then ask.');
    const answer = await ask(f, b.question, { store: scratch }); if (!answer) throw new ApiError(503, 'The AI did not answer. Try again in a minute.');
    return { answer };
  }
  // The timer: GitHub Actions calls this every few minutes with the secret, so watching goes on when nobody has the page open.
  if (url.pathname === '/api/tick') {
    if (!secretOk(req)) throw new ApiError(404, 'Not found.');
    if (!agent) throw new ApiError(503, 'No database is connected.');
    const r = await agent.tick({ budget: 40e3 }); let b = false; try { b = await board.tick(); } catch (e) { console.error('board:', e.message); }
    return { ...r, board: b };
  }
  if (!watchReady && /^\/api\/(guard|mail)/.test(url.pathname)) throw new ApiError(503, 'Watching is not switched on here yet.');
  if (url.pathname === '/api/guard') {
    limit(ip, 'g', 60);
    if (req.method === 'POST') {
      limit(ip, 'n', 5);
      const b = await body(req);
      try { return view(await agent.add(b.wallet, await scanOnce(b.wallet, ip), hash(ip))); } catch (e) { if (e.full) throw new ApiError(429, e.message); throw e; }
    }
    if (hosted && req.method === 'GET') await dueWatches();
    const g = await agent.get(q.get('id')); if (!g) throw new ApiError(404, 'That watch has ended.');
    if (req.method === 'PUT') return view(await agent.renew(g.id));
    if (req.method === 'DELETE') { await agent.remove(g.id); return { ok: true }; }
    if (req.method === 'GET') return view(g);
  }
  if (url.pathname.startsWith('/api/mail/') && req.method === 'POST') {
    limit(ip, 'e', 6); const b = await body(req), what = url.pathname.slice(10);
    if (what === 'ask') { const g = await agent.get(b.id); if (!g) throw new ApiError(404, 'That watch has ended.'); if (g.mail?.token) await store.kvDel('mail:' + g.mail.token); await mailer.ask(g, b.email); await store.kvSet('mail:' + g.mail.token, g.id); await store.put(g); return view(g); }
    const byToken = typeof b.token === 'string' && /^[0-9a-f]{48}$/.test(b.token) ? await store.kvGet('mail:' + b.token) : null;
    const g = await agent.get(byToken || (what === 'stop' ? b.id : null)); // confirming needs the link from the email
    if (!g?.mail) throw new ApiError(404, 'These alerts have already stopped, or the watch has ended.');
    if (what === 'confirm') g.mail.state = 'on'; else if (what === 'stop') { await store.kvDel('mail:' + g.mail.token); g.mail = null; } else throw new ApiError(404, 'Not found.');
    await store.put(g); return { ok: true };
  }
  throw new ApiError(404, 'Not found.');
}
export async function handleApi(req, res) {
  const send = (status, b) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store, private', 'content-security-policy': "default-src 'none'; frame-ancestors 'none'", 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'cross-origin-resource-policy': 'same-origin' }); res.end(JSON.stringify(b)); };
  try {
    const url = new URL('http://x' + (req.url.startsWith('/') ? req.url : '/' + req.url)), p = url.searchParams.get('__path');
    if (hosted && p !== null) url.pathname = '/api/' + p; // set by the rewrite in vercel.json
    send(200, await api(req, url));
  } catch (e) {
    if (!(e instanceof ApiError)) console.error(e);
    send(e instanceof ApiError ? e.status : 500, { error: e instanceof ApiError ? e.message : 'Something broke on our side.' });
  }
}
