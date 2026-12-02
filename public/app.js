const $ = s => document.querySelector(s);
// Coin names are written by strangers, so everything goes in as text, never as HTML.
function el(tag, p = {}, ...kids) { const e = Object.assign(document.createElement(tag), p); e.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false)); return e; }
const usd = v => v === null || v === undefined ? 'no price' : v > 0 && v < 0.01 ? 'under $0.01' : '$' + v.toLocaleString('en-US', { maximumFractionDigits: v < 1000 ? 2 : 0 });
async function call(path, opt) { let r; try { r = await fetch(path, opt); } catch { throw new Error('No connection. Try again.'); } const j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.error), { status: r.status }); return j; }
const ids = () => { try { return JSON.parse(localStorage.getItem('bg') || '[]'); } catch { return []; } };
const keep = v => { try { localStorage.setItem('bg', JSON.stringify(v)); } catch {} };

function row(c) {
  const state = c.deep || c.flags.length ? c.status : 'UNCHECKED';
  const sell = !c.deep ? null : c.exit?.state === 'ok' ? 'sells for ' + usd(c.exit.usd) : c.exit?.state === 'none' ? 'no sell route' : 'sell price unknown';
  return el('div', { className: 'row' }, el('span', { className: 'tag ' + state }, state === 'UNCHECKED' ? 'Not checked' : state),
    el('div', {}, el('b', {}, c.symbol || 'Unknown'), c.flags.map(f => el('p', { className: f.level }, f.text)), c.deep && !c.sellersChecked && el('p', { className: 'mut' }, 'Big sellers could not be checked.')),
    el('div', { className: 'num' }, usd(c.value), el('div', { className: 'mut' }, sell)));
}
function show(s) {
  const gap = s.exit.shown - s.exit.sell, coins = s.coins.filter(c => c.deep || c.flags.length), guard = el('button', {}, 'Guard this wallet for 24 hours');
  guard.onclick = async () => { guard.disabled = true; try { const g = await call('/api/guard', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wallet: s.wallet }) }); keep([g.id, ...ids()].slice(0, 10)); await guards(); $('#guards').scrollIntoView({ behavior: 'smooth' }); } catch (e) { $('#msg').replaceChildren(el('p', { className: 'err' }, e.message)); } guard.disabled = false; };
  $('#out').replaceChildren(
    el('div', { className: 'card' }, el('p', { className: 'addr' }, s.wallet), el('div', { className: 'two' },
      el('div', {}, el('span', { className: 'mut' }, `Shown value of ${s.exit.coins} checked coins`), el('div', { className: 'big' }, usd(s.exit.shown))),
      el('div', {}, el('span', { className: 'mut' }, 'What they would sell for now'), el('div', { className: 'big ' + (s.exit.shown && gap / s.exit.shown > 0.2 ? 'danger' : '') }, usd(s.exit.sell)))),
      el('p', { className: 'mut' }, `Whole wallet shows ${usd(s.total)} across ${s.holdings} holdings. We read the top ${s.shownCoins} and fully check the 10 biggest worth $1 or more. Each coin is priced as if sold alone.`),
      s.exit.unknown > 0 && el('p', { className: 'warn' }, `${s.exit.unknown} coins had no sell price this time and are not counted.`),
      !s.approvalsChecked && el('p', { className: 'warn' }, 'Frozen coins and approvals could not be checked this time.'),
      !s.transfersChecked && el('p', { className: 'warn' }, 'Incoming coins could not be checked this time.'), guard),
    s.bait.length > 0 && el('div', { className: 'card' }, el('h2', {}, 'Sent to you, looks like bait'), s.bait.map(b => el('div', { className: 'row' }, el('span', { className: 'tag DANGER' }, 'DANGER'), el('div', {}, el('b', {}, b.symbol || 'Unknown'), el('p', { className: 'addr' }, b.mint), b.flags.map(f => el('p', { className: 'danger' }, f.text))), el('div')))) || '',
    el('div', { className: 'card' }, el('h2', {}, 'Your coins'), coins.length ? coins.map(row) : el('p', {}, 'No coins worth $1 or more.')));
}
async function scan(wallet) {
  $('#go').disabled = true; $('#msg').replaceChildren(el('p', { className: 'mut' }, 'Scanning your coins and asking for real sell prices. This takes about 20 seconds.'));
  try { show(await call('/api/scan?' + new URLSearchParams({ wallet }))); $('#msg').replaceChildren(); } catch (e) { $('#msg').replaceChildren(el('p', { className: 'err' }, e.message)); }
  $('#go').disabled = false;
}
$('#f').onsubmit = e => { e.preventDefault(); scan($('#w').value.trim()); };
$('#connect').onclick = async () => {
  const p = window.phantom?.solana || window.solana;
  if (!p) return $('#msg').replaceChildren(el('p', { className: 'err' }, 'No Solana wallet found in this browser. Paste your address instead.'));
  try { const r = await p.connect(); $('#w').value = (r?.publicKey || p.publicKey).toString(); scan($('#w').value); } catch { $('#msg').replaceChildren(el('p', { className: 'err' }, 'Wallet connection was cancelled.')); }
};
async function guards() {
  const cards = await Promise.all(ids().map(async id => {
    let g; try { g = await call('/api/guard?id=' + id); } catch (e) { if (e.status === 404) keep(ids().filter(x => x !== id)); return null; }
    const stop = el('button', { className: 'ghost' }, 'Stop guarding'); stop.onclick = async () => { await call('/api/guard?id=' + id, { method: 'DELETE' }).catch(() => {}); keep(ids().filter(x => x !== id)); guards(); };
    return el('div', { className: 'card' }, el('h2', {}, 'Guard log'), el('p', { className: 'addr' }, g.wallet),
      el('p', { className: 'mut' }, `${g.checks} checks so far, last at ${new Date(g.checkedAt).toLocaleTimeString()}. Ends ${new Date(g.until).toLocaleString()}.`),
      g.error && el('p', { className: 'warn' }, `Last check failed: ${g.error} Showing the last good result.`),
      g.log.slice(0, 30).map(l => el('div', { className: 'log' }, el('time', {}, new Date(l.at).toLocaleTimeString()), el('span', { className: l.level }, l.text))), stop);
  }));
  $('#guards').replaceChildren(...cards.filter(Boolean));
}
guards(); setInterval(guards, 60000);
