// A door's opening is data: the share of a coin's shown value you could sell for right now.
const NS = 'http://www.w3.org/2000/svg';
const n = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
export function door(share, label) { // share 0..1, or null when unknown
  const s = n('svg', { viewBox: '4 2 92 144', class: 'door ' + (share === null ? 'unknown' : share < 0.5 ? 'shut' : share < 0.8 ? 'narrow' : 'open'), role: 'img', 'aria-label': label });
  const open = share === null ? 0 : Math.max(0, Math.min(1, share));
  s.append(n('rect', { x: 8, y: 6, width: 84, height: 138, rx: 3, class: 'frame' }), n('rect', { x: 14, y: 12, width: 72, height: 132, class: 'light' }));
  const g = n('g', { class: 'leaf' }), w = 72 - 58 * open, lean = 11 * open; // a wider opening shows a thinner, angled leaf
  g.append(n('path', { d: `M14 12 L${14 + w} ${12 + lean} V${144 - lean * 0.2} L14 144Z`, class: 'panel' }), n('rect', { x: 14 + w * 0.68, y: 82, width: Math.max(2, w * 0.2), height: 5, rx: 2, class: 'bar' }));
  s.append(g);
  if (share === null) { const t = n('text', { x: 50, y: 88, 'text-anchor': 'middle', class: 'q' }); t.textContent = '?'; s.append(t); }
  return s;
}
