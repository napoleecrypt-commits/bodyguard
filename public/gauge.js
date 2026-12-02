const NS = 'http://www.w3.org/2000/svg';
const n = (t, a = {}, text) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (text) e.textContent = text; return e; };
let uid = 0;
// An engraved coin, filled up to the share of its shown value you could sell for. share 0..1, or null when unknown.
export function gauge(share, label) {
  const s = n('svg', { viewBox: '0 0 100 100', class: 'gauge ' + (share === null ? 'unknown' : share < 0.5 ? 'low' : share < 0.8 ? 'mid' : 'high'), role: 'img', 'aria-label': label }), id = 'g' + uid++;
  const clip = n('clipPath', { id }); clip.append(n('circle', { cx: 50, cy: 50, r: 40 })); s.append(clip);
  s.append(n('circle', { cx: 50, cy: 50, r: 47, class: 'rim' }));
  const lines = n('g', { 'clip-path': `url(#${id})` }), top = 90 - 80 * Math.max(0, Math.min(1, share ?? 0));
  for (let y = 89; y > 10; y -= 4) lines.append(n('path', { d: `M8 ${y} Q29 ${y - 3} 50 ${y} T92 ${y}`, class: y >= top ? 'full' : 'empty' }));
  s.append(lines, n('circle', { cx: 50, cy: 50, r: 40, class: 'face' }));
  if (share === null || share === 0) s.append(n('text', { x: 50, y: 62, 'text-anchor': 'middle' }, share === null ? '?' : '0'));
  return s;
}
// Example only: a constant-product pool with little money in it, before fees.
export function curve(root, money) {
  const V = 900, L = 165.8, W = 460, H = 250, out = v => v * L / (L + v), X = v => 8 + v / V * (W - 16), Y = v => H - 26 - v / V * (H - 46);
  const svg = n('svg', { viewBox: `0 0 ${W} ${H}`, class: 'curve', 'aria-hidden': 'true' });
  const pts = f => Array.from({ length: 61 }, (_, i) => { const v = V * i / 60; return `${X(v).toFixed(1)},${Y(f(v)).toFixed(1)}`; });
  svg.append(n('line', { x1: 8, x2: W - 8, y1: Y(0), y2: Y(0), class: 'axis' }));
  const gap = n('path', { class: 'lost' }), got = n('line', { class: 'stem' }), a = n('circle', { r: 4.5, class: 'dotA' }), b = n('circle', { r: 5.5, class: 'dotB' });
  svg.append(gap, n('polyline', { points: pts(v => v).join(' '), class: 'shown' }), n('polyline', { points: pts(out).join(' '), class: 'real' }), got, a, b,
    n('text', { x: 8, y: H - 6 }, 'Sell a little'), n('text', { x: W - 8, y: H - 6, 'text-anchor': 'end' }, 'Sell it all'));
  const range = Object.assign(document.createElement('input'), { type: 'range', min: 1, max: 100, value: 100, ariaLabel: 'Share of the example coin to sell' });
  const make = (cls, k) => { const d = document.createElement('div'), t = document.createElement('span'), v = document.createElement('b'); d.className = cls; t.textContent = k; d.append(t, v); return [d, v]; };
  const [d1, v1] = make('k1', 'Wallet shows'), [d2, v2] = make('k2', 'You would get'), [d3, v3] = make('k3', 'Lost selling'), head = document.createElement('div'); head.className = 'keys'; head.append(d1, d2, d3);
  const draw = () => { const v = V * range.value / 100, o = out(v); v1.textContent = money(v); v2.textContent = money(o); v3.textContent = Math.round((1 - o / v) * 100) + '%';
    a.setAttribute('cx', X(v)); a.setAttribute('cy', Y(v)); b.setAttribute('cx', X(v)); b.setAttribute('cy', Y(o)); for (const [k, q] of [['x1', X(v)], ['x2', X(v)], ['y1', Y(v)], ['y2', Y(o)]]) got.setAttribute(k, q);
    const up = [], dn = []; for (let i = 0; i <= 40; i++) { const q = v * i / 40; up.push(`${X(q)},${Y(q)}`); dn.unshift(`${X(q)},${Y(out(q))}`); } gap.setAttribute('d', 'M' + up.concat(dn).join('L') + 'Z'); range.setAttribute('aria-valuetext', `Wallet shows ${money(v)}, you would get ${money(o)}`); };
  range.oninput = () => { touched = true; draw(); }; root.append(head, svg, range); draw();
  // One gentle pass when it scrolls into view, until someone takes the slider.
  let touched = false; if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  new IntersectionObserver((e, ob) => { if (!e[0].isIntersecting) return; ob.disconnect(); let t0; const step = t => { t0 ??= t; if (touched) return; const p = Math.min(1, (t - t0) / 2200); range.value = 5 + 95 * (1 - (1 - p) ** 3); draw(); if (p < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); }, { threshold: 0.5 }).observe(root);
}
