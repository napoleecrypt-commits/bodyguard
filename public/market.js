const NS = 'http://www.w3.org/2000/svg';
export function startMarket({ el, usd, call, gauge, stat, held }) {
  const rows = document.querySelector('#rows'), tabs = document.querySelector('.tabs'), note = document.querySelector('#mnote');
  const price = v => v === null ? 'no data' : v >= 1 ? usd(v) : '$' + Number(v.toPrecision(3)).toLocaleString('en-US', { maximumFractionDigits: 12 });
  const short = v => v === null ? 'no data' : '$' + v.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 });
  const pct = v => v === null ? 'no data' : (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  function spark(v, w = 110, h = 30) {
    const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'polyline'); s.setAttribute('viewBox', `0 0 ${w} ${h}`); s.setAttribute('class', 'spark ' + (v.at(-1) >= v[0] ? 'up' : 'down')); s.setAttribute('aria-hidden', 'true'); s.setAttribute('preserveAspectRatio', 'none');
    const lo = Math.min(...v), hi = Math.max(...v); p.setAttribute('points', v.map((y, i) => `${(i / Math.max(1, v.length - 1) * w).toFixed(1)},${(h - 2 - (y - lo) / (hi - lo || 1) * (h - 4)).toFixed(1)}`).join(' ')); s.append(p); return s;
  }
  let data, tab = 'gainers';
  async function open(c, box, btn) {
    const was = !box.hidden; rows.querySelectorAll('.more').forEach(x => x.hidden = true); rows.querySelectorAll('button.mrow').forEach(x => x.setAttribute('aria-expanded', 'false')); if (was) return;
    box.hidden = false; btn.setAttribute('aria-expanded', 'true'); if (box.dataset.done) return;
    box.replaceChildren(el('p', { className: 'mut' }, 'Checking the way out with live quotes…'));
    try {
      const d = await call('/api/coin?' + new URLSearchParams({ id: c.id })), t = d.trip, share = t.state === 'ok' ? t.usd / 100 : t.state === 'none' ? 0 : null;
      const yes = v => v === 'no' ? 'No' : v ? 'Yes' : 'no data';
      box.replaceChildren(el('div', { className: 'mexit' }, gauge(share, 'Share you would get back'), el('div', {}, el('b', {}, t.state === 'ok' ? `$100 in, ${usd(t.usd)} straight back out` : t.state === 'none' ? 'No way found to buy and sell this right now' : 'Exit could not be checked right now'), el('p', { className: 'mut' }, 'Live quote to buy $100 and sell it at once.'))),
        c.spark.length > 1 ? el('div', { className: 'mchart' }, spark(c.spark, 500, 110), el('p', { className: 'mut' }, 'Last 7 days')) : '',
        el('div', { className: 'stats' }, stat('7 days', pct(d.change7d)), stat('From its high', pct(d.fromHigh)), stat('Market value', short(d.cap)), stat('Holders', d.holders?.toLocaleString('en-US') ?? 'no data'), stat('Top 10 hold', d.top10 === null ? 'no data' : d.top10.toFixed(1) + '%'), stat('More can be made', yes(d.mintAuth)), stat('Can be frozen', yes(d.freeze)), stat('24h volume', short(d.volume))),
        el('div', { className: 'act' }, el('a', { href: 'https://www.coingecko.com/en/coins/' + encodeURIComponent(c.id), target: '_blank', rel: 'noopener noreferrer' }, 'View on CoinGecko'), d.mint && el('a', { href: 'https://jup.ag/swap?' + new URLSearchParams({ sell: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', buy: d.mint }), target: '_blank', rel: 'noopener noreferrer' }, 'Open on Jupiter')));
      box.dataset.done = '1';
    } catch (e) { box.replaceChildren(el('p', { className: 'err' }, e.message)); }
  }
  function draw() {
    tabs.querySelectorAll('button').forEach(b => { b.setAttribute('aria-selected', b.dataset.k === tab); b.tabIndex = b.dataset.k === tab ? 0 : -1; });
    if (tab === 'news') return rows.replaceChildren(...(data.news.length ? data.news.map(x => el('a', { className: 'mnews', href: x.url, target: '_blank', rel: 'noopener noreferrer' }, el('b', {}, x.title), el('span', { className: 'mut' }, `${x.source || 'News'}, ${new Date(x.at).toLocaleString()}`))) : [el('p', { className: 'mut' }, 'No news right now.')]));
    const list = data[tab]; if (!list.length) return rows.replaceChildren(el('p', { className: 'mut' }, 'Nothing here right now.'));
    rows.replaceChildren(...list.flatMap((c, i) => {
      const box = el('div', { className: 'more', hidden: true }), btn = el('button', { className: 'mrow', type: 'button' }, el('span', { className: 'mut' }, i + 1), /^https:\/\/(coin-images|assets)\.coingecko\.com\//.test(c.image) ? el('img', { src: c.image, alt: '', width: 28, height: 28, loading: 'lazy' }) : el('span', {}),
        el('span', { className: 'mname' }, el('b', {}, c.symbol), el('small', {}, c.name), held().has(c.id) && el('em', {}, 'You hold this')), c.spark.length > 1 ? spark(c.spark) : el('span', {}), el('span', { className: 'num' }, price(c.price)), el('span', { className: 'num ' + (c.change >= 0 ? 'OK' : 'danger') }, pct(c.change)), el('span', { className: 'num vol' }, short(c.volume)));
      btn.setAttribute('aria-expanded', 'false'); btn.onclick = () => open(c, box, btn); return [btn, box];
    }));
  }
  async function load() {
    try {
      data = await call('/api/market');
      note.replaceChildren('Solana coins with at least $100K traded in 24 hours, from the 250 most traded. Updated ' + new Date(data.at).toLocaleTimeString() + '. Not a tip to buy: coins that jump fast often fall fast. Data by ', el('a', { href: 'https://www.coingecko.com/en/api' }, 'Coingecko API'), '.');
      if (![...rows.querySelectorAll('.more')].some(x => !x.hidden)) draw(); // never close what someone is reading
    } catch (e) { if (!data) rows.replaceChildren(el('p', { className: 'err' }, e.message)); }
  }
  for (const [k, t] of [['gainers', 'Top gainers'], ['losers', 'Top losers'], ['trending', 'Trending'], ['news', 'News']]) { const b = el('button', { type: 'button' }, t); b.dataset.k = k; b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', 'rows'); b.onclick = () => { if (data) { tab = k; draw(); } }; tabs.append(b); }
  rows.id = 'rows'; rows.setAttribute('role', 'tabpanel'); tabs.onkeydown = e => { const b = [...tabs.querySelectorAll('button')], i = b.indexOf(document.activeElement), d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d || i < 0) return; const nb = b[(i + d + b.length) % b.length]; nb.focus(); nb.click(); };
  rows.replaceChildren(el('p', { className: 'mut' }, 'Loading the market…')); load(); setInterval(load, 5 * 60e3); addEventListener('held', () => data && draw());
}
