import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
if (existsSync(new URL('.env', import.meta.url))) process.loadEnvFile(new URL('.env', import.meta.url));
const { scan } = await import('./lib/scan.mjs');
const { ApiError, ADDRESS } = await import('./lib/sources.mjs');
const { market, coin } = await import('./lib/market.mjs');
const { Agent, recap } = await import('./lib/agent.mjs');
const { Mailer, mailReady, mailView } = await import('./lib/mail.mjs');
const mailer = new Mailer(), agent = new Agent({ scan, mailer }); await agent.load(); agent.start();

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
  const ip = req.socket.remoteAddress, q = url.searchParams;
  if (url.pathname === '/api/scan' && req.method === 'POST') { limit(ip, 's', 6); return scanOnce((await body(req)).wallet); }
  if (url.pathname === '/api/market' && req.method === 'GET') { limit(ip, 'm', 30); return market(); }
  if (url.pathname === '/api/coin' && req.method === 'GET') { limit(ip, 'c', 10); return coin(q.get('id')); }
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
const FILES = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/theme.js': ['theme.js', 'text/javascript'], '/market.js': ['market.js', 'text/javascript'], '/gauge.js': ['gauge.js', 'text/javascript'], '/icon.svg': ['icon.svg', 'image/svg+xml'], '/coingecko.svg': ['coingecko.svg', 'image/svg+xml'], '/cgapi-dark.svg': ['cgapi-dark.svg', 'image/svg+xml'], '/cgapi-light.svg': ['cgapi-light.svg', 'image/svg+xml'], '/jupiter.svg': ['jupiter.svg', 'image/svg+xml'], '/mark.svg': ['mark.svg', 'image/svg+xml'], '/coin.js': ['coin.js', 'text/javascript'], '/mark-light.svg': ['mark-light.svg', 'image/svg+xml'], '/archivo.woff2': ['archivo.woff2', 'font/woff2'], '/solana.svg': ['solana.svg', 'image/svg+xml'], '/style.css': ['style.css', 'text/css'] };
const PORT = process.env.PORT || 4321;
http.createServer(async (req, res) => {
  const send = (status, type, body) => res.writeHead(status, { 'content-type': type + '; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': type === 'application/json' ? 'no-store, private' : 'no-cache', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
    'content-security-policy': "default-src 'self'; frame-ancestors 'none'; img-src 'self' data: https://coin-images.coingecko.com https://assets.coingecko.com; base-uri 'none'; form-action 'self'" }).end(body);
  try {
    const url = new URL(req.url, 'http://x');
    const f = req.method === 'GET' && FILES[url.pathname];
    if (f) return send(200, f[1], await readFile(new URL('public/' + f[0], import.meta.url)));
    send(200, 'application/json', JSON.stringify(await api(req, url)));
  } catch (e) {
    if (!(e instanceof ApiError)) console.error(e);
    send(e instanceof ApiError ? e.status : 500, 'application/json', JSON.stringify({ error: e instanceof ApiError ? e.message : 'Something broke on our side.' }));
  }
}).listen(PORT, process.env.HOST || '127.0.0.1', () => console.log(`Egresso on http://localhost:${PORT}`));
