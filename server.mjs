import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
if (existsSync(new URL('.env', import.meta.url))) process.loadEnvFile(new URL('.env', import.meta.url));
const { token, search, chart, exit, bags, look, ApiError } = await import('./lib/data.mjs');
const { findSubject, checkClaims } = await import('./lib/claims.mjs');

const { Agent } = await import('./lib/agent.mjs');
const agent = new Agent({ look });
await agent.load(); agent.start();

const ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const addr = v => { if (!ADDR.test(v || '')) throw new ApiError(400, 'That is not a Solana address.'); return v; };
const FILES = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] };
const hits = new Map();
setInterval(() => hits.clear(), 60000).unref();

async function body(req) {
  let s = '';
  for await (const c of req) { s += c; if (s.length > 4000) throw new ApiError(413, 'Too much data.'); }
  try { return JSON.parse(s); } catch { throw new ApiError(400, 'Bad request.'); }
}

async function api(path, q, req) {
  if (path === '/api/watch' && req.method === 'POST') {
    if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new ApiError(415, 'Send JSON.');
    const b = await body(req), amount = Number(b?.amount), floor = Number(b?.floor);
    if (!(amount > 0 && amount < 1e15 && floor > 0 && floor < 1e9)) throw new ApiError(400, 'Enter how many coins you hold and your dollar limit.');
    try { return await agent.add({ address: addr(b.address), amount, floor }); }
    catch (e) { if (e.full) throw new ApiError(429, e.message); throw e; }
  }
  if (path === '/api/watch') {
    const id = q.get('id');
    if (req.method === 'DELETE') { if (!await agent.remove(id)) throw new ApiError(404, 'Watch not found.'); return { ok: true }; }
    const w = agent.watches.get(id);
    if (!w) throw new ApiError(404, 'Watch not found.');
    return w;
  }
  if (path === '/api/check') {
    const text = (q.get('q') || '').slice(0, 2000);
    const s = findSubject(text);
    if (!s.address && !s.query) throw new ApiError(400, 'No coin found. Add a $ticker or the coin address.');
    const found = s.address ? null : await search(s.query);
    if (found && !found.real) throw new ApiError(404, `No Solana coin found for "${s.query}".`);
    const t = await token(s.address || found.real.address);
    return { token: t, match: found && { sure: found.sure, copies: found.copies }, claims: checkClaims(text, t) };
  }
  if (path === '/api/chart') return chart(addr(q.get('pool')));
  if (path === '/api/exit') {
    const usd = Number(q.get('usd'));
    if (!(usd >= 1 && usd <= 1e6)) throw new ApiError(400, 'Enter an amount from $1 to $1,000,000.');
    return exit(addr(q.get('mint')), usd);
  }
  if (path === '/api/bags') return bags(addr(q.get('wallet')));
  throw new ApiError(404, 'Not found.');
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const send = (status, type, body) => res.writeHead(status, { 'content-type': type + '; charset=utf-8', 'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'self'; img-src https: data:; style-src 'self'" }).end(body);
  try {
    if (FILES[url.pathname]) {
      const [f, type] = FILES[url.pathname];
      return send(200, type, await readFile(new URL('public/' + f, import.meta.url)));
    }
    const ip = req.socket.remoteAddress, c = (hits.get(ip) || 0) + 1;
    hits.set(ip, c);
    if (c > 60) throw new ApiError(429, 'Too many requests. Wait a minute.');
    send(200, 'application/json', JSON.stringify(await api(url.pathname, url.searchParams, req)));
  } catch (e) {
    if (!(e instanceof ApiError)) console.error(e);
    send(e.status || 500, 'application/json', JSON.stringify({ error: e instanceof ApiError ? e.message : 'Something broke on our side.' }));
  }
}).listen(process.env.PORT || 4321, process.env.HOST || '127.0.0.1', () => console.log(`Cap on http://localhost:${process.env.PORT || 4321}`));
