const $ = s => document.querySelector(s);
// Coin names are written by strangers, so everything goes in as text, never as HTML.
function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false)); return e;
}
const usd = v => v === null || v === undefined ? 'no data' : v > 0 && v < 0.01 ? '$' + v.toPrecision(3) : '$' + v.toLocaleString('en-US', { maximumFractionDigits: v < 1000 ? 2 : 0 });
const get = async (path, params) => {
  let r; try { r = await fetch(`${path}?${new URLSearchParams(params)}`); } catch { throw new Error('No connection. Try again.'); }
  const j = await r.json(); if (!r.ok) throw new Error(j.error); return j;
};
const logo = u => /^https:\/\//.test(u || '') ? el('img', { src: u, alt: '' }) : null;
const stat = (k, v) => el('div', {}, el('span', { className: 'mut' }, k), el('b', {}, v));
const card = (title, ...kids) => el('div', { className: 'card' }, title && el('h2', {}, title), ...kids);

async function run(form, out, fn) {
  const b = form.querySelector('button'); b.disabled = true;
  out.replaceChildren(el('p', { className: 'mut' }, 'Checking live data…'));
  try { out.replaceChildren(...await fn()); } catch (e) { out.replaceChildren(el('p', { className: 'err' }, e.message)); }
  b.disabled = false;
}

function claimsCard(claims) {
  if (!claims.length) return card('Claims', el('p', { className: 'mut' }, 'No claims we can read in that text. Here is the coin itself.'));
  return card('Claims', claims.map((c, i) => {
    const s = el('span', { className: 'stamp ' + (c.verdict === "CAN'T CHECK" ? 'CANT' : c.verdict) }, c.verdict);
    s.style.animationDelay = i * 0.25 + 's';
    return el('div', { className: 'claim' }, s, el('div', {}, el('p', {}, el('b', {}, `“${c.claim}”`)), el('p', { className: 'mut' }, c.why)));
  }));
}

function realCard(m) {
  if (!m) return null;
  return card(m.sure ? 'Most likely the real one' : 'Not sure which one is real',
    el('p', {}, m.sure ? 'This address has a CoinGecko coin page and the name matches.' : 'No matching coin here has a CoinGecko page. This one reports the most liquidity, which can be faked. Confirm the address before you buy.'),
    m.copies.length > 0 && el('p', {}, el('b', {}, `${m.copies.length} more with the same name:`)),
    m.copies.slice(0, 5).map(c => el('div', { className: 'row' }, el('div', { className: 'addr' }, c.address), el('div', {}, usd(c.liquidity), el('div', { className: 'mut' }, 'reported liquidity')))));
}

function coinCard(t) {
  const yes = v => v === 'no' ? 'Off' : v ? 'Still on' : 'no data';
  const c = card(null, el('div', { className: 'coin' }, logo(t.image), el('div', {}, el('h2', {}, `${t.name} (${t.symbol})`), el('div', { className: 'addr' }, t.address))),
    el('div', { className: 'grid' }, stat('Price', usd(t.price)), stat('24h', t.change.h24 === null ? 'no data' : t.change.h24 + '%'), stat('Market value', usd(t.marketCap)), stat('Liquidity', usd(t.liquidity)),
      stat('24h volume', usd(t.volume24h)), stat('Holders', t.holders?.toLocaleString('en-US') ?? 'no data'), stat('Top 10 hold', t.top10 === null ? 'no data' : t.top10.toFixed(1) + '%'), stat('More can be made', yes(t.mint)), stat('Can be frozen', yes(t.freeze))));
  if (t.pools[0]) get('/api/chart', { pool: t.pools[0].address }).then(p => c.append(el('p', { className: 'mut' }, 'Last 7 days'), line(p))).catch(() => c.append(el('p', { className: 'mut' }, 'Chart unavailable right now.')));
  return c;
}

function line(points) {
  const v = points.map(p => p[1]), lo = Math.min(...v), hi = Math.max(...v), ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'polyline');
  svg.setAttribute('viewBox', '0 0 600 120'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Price, last 7 days');
  path.setAttribute('points', v.map((y, i) => `${i / Math.max(1, v.length - 1) * 600},${115 - (y - lo) / (hi - lo || 1) * 110}`).join(' '));
  path.setAttribute('fill', 'none'); path.setAttribute('stroke', 'currentColor'); path.setAttribute('stroke-width', '2'); svg.append(path); return svg;
}

function exitCard(t) {
  const amt = el('input', { type: 'number', min: 1, value: 100, ariaLabel: 'Dollar amount' }), out = el('div');
  const f = el('form', { className: 'inline' }, amt, el('button', {}, 'Test my exit'));
  f.onsubmit = e => { e.preventDefault(); run(f, out, async () => {
    const r = await get('/api/exit', { mint: t.address, usd: amt.value });
    if (r.back === null) return [el('p', { className: 'err' }, 'No route found to buy and sell this amount.')];
    return [el('p', {}, `Buy ${usd(r.usd)} and sell straight away, and you get about `, el('b', {}, usd(r.back)), ` back (${((r.back / r.usd - 1) * 100).toFixed(1)}%).`)];
  }); };
  return card('Can you get out?', f, out);
}

$('#f-check').onsubmit = e => { e.preventDefault(); run(e.target, $('#r-check'), async () => {
  const r = await get('/api/check', { q: $('#q').value });
  return [claimsCard(r.claims), realCard(r.match), coinCard(r.token), exitCard(r.token)].filter(Boolean);
}); };

$('#f-bags').onsubmit = e => { e.preventDefault(); run(e.target, $('#r-bags'), async () => {
  const r = await get('/api/bags', { wallet: $('#w').value.trim() });
  if (!r.rows.length) return [el('p', {}, 'No priced coins worth $1 or more in this wallet.')];
  return [card(null, el('div', { className: 'grid' }, el('div', {}, el('span', { className: 'mut' }, 'Shows'), el('div', { className: 'big' }, usd(r.shown))), el('div', {}, el('span', { className: 'mut' }, 'Would sell for'), el('div', { className: 'big' }, usd(r.sell)))),
    el('p', { className: 'mut' }, `Top ${r.rows.length} coins. ${r.skipped} other coins are not counted.`)),
    card('Your coins', r.rows.map(c => el('div', { className: 'row' }, el('div', {}, el('b', {}, c.symbol || 'Unknown'), el('div', { className: 'mut' }, c.why || '')), el('div', {}, usd(c.sell), el('div', { className: 'mut' }, 'shows ' + usd(c.shown))))))];
}); };

// Watch ids live only in this browser; the agent itself runs on the server.
const ids = () => { try { return JSON.parse(localStorage.getItem('cap') || '[]'); } catch { return []; } };
const keep = v => { try { localStorage.setItem('cap', JSON.stringify(v)); } catch {} };
async function feed() {
  const cards = await Promise.all(ids().map(async id => {
    let w; try { w = await get('/api/watch', { id }); } catch (e) { if (/not found/i.test(e.message)) keep(ids().filter(x => x !== id)); return null; }
    const stop = el('button', {}, 'Stop guarding');
    stop.onclick = async () => { await fetch('/api/watch?id=' + id, { method: 'DELETE' }); keep(ids().filter(x => x !== id)); feed(); };
    return card(`${w.name} (${w.symbol})`, el('p', { className: 'mut' }, `${w.amount.toLocaleString('en-US')} coins, limit ${usd(w.floor)}`),
      w.log.slice(0, 8).map(l => el('div', { className: 'claim' }, el('span', { className: 'stamp ' + l.status.split(' ').pop().replace('DATA', 'NO') }, l.status),
        el('div', {}, l.reasons.map(r => el('p', {}, r)), el('p', { className: 'addr' }, `${new Date(l.at).toLocaleTimeString()} · ${l.sources.join(' · ')}`)))), stop);
  }));
  $('#feed').replaceChildren(...cards.filter(Boolean));
}
$('#f-guard').onsubmit = e => { e.preventDefault(); run(e.target, $('#r-guard'), async () => {
  const r = await fetch('/api/watch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address: $('#g-a').value.trim(), amount: $('#g-n').value, floor: $('#g-f').value }) });
  const j = await r.json(); if (!r.ok) throw new Error(j.error);
  keep([j.id, ...ids()]); await feed(); return [];
}); };
feed(); setInterval(feed, 60000);

function route() {
  const p = ['check', 'bags'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'guard';
  for (const x of ['guard', 'check', 'bags']) $('#p-' + x).hidden = p !== x;
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.hash === '#' + p));
}
addEventListener('hashchange', route); route();
