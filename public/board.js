// The scoreboard page. Everything is inserted as text.
const $ = s => document.querySelector(s);
function el(tag, p = {}, ...kids) { const e = Object.assign(document.createElement(tag), p); e.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false)); return e; }
const price = v => v === null || v === undefined ? 'no data' : v >= 1 ? '$' + v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '$' + Number(v.toPrecision(3)).toLocaleString('en-US', { maximumFractionDigits: 12 });
const pct = v => (v > 0 ? '+' : '') + (v * 100).toFixed(1) + '%';
const when = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const rate = s => s.total ? Math.round(s.right / s.total * 100) + '%' : '–';
const tone = o => o === 'Stronger' ? 'OK' : o === 'Weaker' ? 'danger' : o === 'Unclear' ? 'mut' : 'warn';
const mark = r => r === true ? el('b', { className: 'OK' }, 'Right') : r === false ? el('b', { className: 'danger' }, 'Wrong') : el('span', { className: 'mut' }, 'Not scored');
const coin = k => el('div', { className: 'bcoin' }, el('b', {}, k.symbol || 'Unknown'), el('a', { href: 'https://www.geckoterminal.com/solana/pools/' + encodeURIComponent(k.pool), target: '_blank', rel: 'noopener noreferrer', className: 'mut' }, k.name || 'pool'));
function tile(label, s, note) { return el('div', { className: 'tile' }, el('span', { className: 'mut' }, label), el('b', {}, rate(s)), el('p', { className: 'mut' }, s.total ? `${s.right} of ${s.total} right` : 'No checked calls yet'), note && el('p', { className: 'mut' }, note)); }
async function load() {
  let v; try { const r = await fetch('/api/board'); v = await r.json(); if (!r.ok) throw new Error(v.error); }
  catch (e) { $('#score').replaceChildren(el('p', { className: 'err' }, e.message || 'No connection.')); return; }
  const base = v.baseline ? { right: v.baseline.right, total: v.baseline.total } : { right: 0, total: 0 };
  $('#score').replaceChildren(el('div', { className: 'tiles' }, tile('Egresso rules', v.rules), tile('AI (Gemini)', v.ai), tile('Always guessing one answer', base, v.baseline ? `Saying "${v.baseline.outlook}" every time. To be useful, a call has to beat this.` : 'Shown once calls are checked.')),
    el('p', { className: 'mut' }, v.at ? `Last round ${when(v.at)}. Next round around ${when(v.next)}. ${v.graded} checked, ${v.missed} missed.` : 'The first round has not run yet.', ' Data by ', el('a', { href: 'https://www.coingecko.com/en/api' }, 'Coingecko API'), '.'));
  $('#open').replaceChildren(v.open.length ? el('div', { className: 'btable' }, v.open.map(k => el('div', { className: 'brow' }, coin(k), el('div', {}, el('span', { className: 'mut' }, 'Called ' + when(k.at)), el('span', {}, 'at ' + price(k.price))),
    el('div', {}, el('span', { className: 'mut' }, 'Rules'), el('b', { className: tone(k.rules.outlook) }, k.rules.outlook)), el('div', {}, el('span', { className: 'mut' }, 'AI'), k.ai ? el('b', { className: tone(k.ai.outlook) }, k.ai.outlook) : el('span', { className: 'mut' }, 'no call')),
    el('p', { className: 'mut why' }, k.ai?.why || k.rules.signs?.[0] || '')))) : el('p', { className: 'mut' }, 'Nothing waiting right now.'));
  $('#done').replaceChildren(v.recent.length ? el('div', { className: 'btable' }, v.recent.map(k => el('div', { className: 'brow' }, coin(k), el('div', {}, el('span', { className: 'mut' }, 'Real move, ' + k.result.hours + 'h'), el('b', { className: tone(k.result.real) }, pct(k.result.move))),
    el('div', {}, el('span', { className: 'mut' }, 'Rules: ' + k.rules.outlook), mark(k.rules.right)), el('div', {}, el('span', { className: 'mut' }, 'AI: ' + (k.ai?.outlook || 'no call')), k.ai ? mark(k.ai.right) : el('span', { className: 'mut' }, '–')),
    el('p', { className: 'mut why' }, `${price(k.price)} on ${when(k.at)}, then ${price(k.result.price)}.`)))) : el('p', { className: 'mut' }, 'The first calls are checked 24 hours after they are made.'));
}
const root = document.documentElement, isDark = () => root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
const label = () => { $('#theme').textContent = isDark() ? 'Light' : 'Dark'; };
$('#theme').onclick = () => { root.dataset.theme = isDark() ? 'light' : 'dark'; try { localStorage.setItem('theme', root.dataset.theme); } catch {} label(); }; label();
load(); setInterval(load, 5 * 60e3);
