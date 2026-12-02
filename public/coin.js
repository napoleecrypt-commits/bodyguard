// Our own engraved coin: hatch lines on a turning disc with the Solana mark engraved on it.
export function coin(canvas, color) {
  const g = canvas.getContext('2d'); if (!g) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)'), R = 100, T = 15;
  const BARS = [[[18.2, 0], [94.6, 0], [78, 21], [1.4, 21]], [[1.4, 31.5], [78, 31.5], [94.6, 52.5], [18.2, 52.5]], [[18.2, 63], [94.6, 63], [78, 84], [1.4, 84]]].map(b => b.map(([x, y]) => [(x - 48) * 1.22, (y - 42) * 1.22]));
  let w = 0, h = 0, seen = true, queued = false;
  const draw = now => {
    queued = false; const k = Math.min(w, h) / 250, a = still.matches ? 0.5 : Math.sin(now / 2600) * 0.85, c = Math.cos(a), s = Math.sin(a), tilt = 0.12;
    const P = (x, y, z) => [w / 2 + k * (x * c + z * s), h / 2 + k * (y + tilt * (z * c - x * s))];
    const path = (pts, close) => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); if (close) g.closePath(); };
    const ring = (r, z) => Array.from({ length: 90 }, (_, i) => P(r * Math.cos(i / 45 * Math.PI), r * Math.sin(i / 45 * Math.PI), z));
    const [ink, paper] = color(); g.clearRect(0, 0, w, h); g.strokeStyle = ink; g.lineJoin = 'round';
    path(ring(R, -T), true); g.fillStyle = paper; g.fill(); g.lineWidth = 1.2; g.stroke();
    for (let i = 0; i < 120; i++) { const t = i / 60 * Math.PI, x = R * Math.cos(t), y = R * Math.sin(t); path([P(x, y, -T), P(x, y, T)]); g.lineWidth = i % 2 ? 0.8 : 1.6; g.stroke(); }
    path(ring(R, T), true); g.fillStyle = paper; g.fill(); g.lineWidth = 1.5; g.stroke(); path(ring(R - 9, T), true); g.lineWidth = 1; g.stroke();
    g.save(); path(ring(R - 12, T), true); g.clip(); g.lineWidth = 0.9;
    for (let y = -R; y < R; y += 4) { path(Array.from({ length: 25 }, (_, i) => { const x = -R + i * R / 12; return P(x, y + Math.sin(x / 26) * 3, T); })); g.stroke(); }
    for (const d of BARS) { path(d.map(([x, y]) => P(x, y, T)), true); g.fillStyle = paper; g.fill(); g.lineWidth = 1.5; g.stroke(); g.save(); g.clip(); g.lineWidth = 1.1; for (let x = -130; x < 130; x += 3.2) { path([P(x, 60, T), P(x + 95, -60, T)]); g.stroke(); } g.restore(); }
    g.restore(); if (seen && !still.matches) ask();
  };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
  new ResizeObserver(() => { const r = Math.min(devicePixelRatio, 2); w = canvas.clientWidth; h = canvas.clientHeight; canvas.width = w * r; canvas.height = h * r; g.setTransform(r, 0, 0, r, 0, 0); ask(); }).observe(canvas);
  new IntersectionObserver(e => { seen = e[0].isIntersecting; if (seen) ask(); }).observe(canvas);
  return ask;
}
