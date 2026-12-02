// A quiet dot field. A scan passes over it and each dot it reaches swells and takes color.
export function start(canvas, colors) {
  const g = canvas.getContext('2d'); if (!g) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)'), GAP = 26;
  let w = 0, h = 0, seen = true, queued = false;
  const draw = now => {
    queued = false;
    const [base, a, b] = colors(), step = 760, at = still.matches ? 300 : (now * 0.1 + 300) % step;
    g.clearRect(0, 0, w, h);
    for (let y = GAP / 2; y < h; y += GAP) for (let x = GAP / 2; x < w; x += GAP) {
      const d = ((x + y * 0.6 - at) % step + step) % step, lit = d < 45 ? 1 - d / 45 : d > step - 320 ? (d - step + 320) / 320 : 0; // scans repeat, so one is always on screen
      const side = w > 760 ? Math.min(1, Math.max(0.06, (x / w - 0.42) * 2.4)) : 0.14;
      g.globalAlpha = side * (0.45 + 0.55 * lit); g.fillStyle = lit > 0.04 ? (x / w + y / h > 1.15 ? b : a) : base;
      g.beginPath(); g.arc(x, y, 1.5 + lit * 4.2, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
    if (seen && !still.matches) ask();
  };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
  new ResizeObserver(() => { const r = Math.min(devicePixelRatio, 2); w = canvas.clientWidth; h = canvas.clientHeight; canvas.width = w * r; canvas.height = h * r; g.setTransform(r, 0, 0, r, 0, 0); ask(); }).observe(canvas);
  new IntersectionObserver(e => { seen = e[0].isIntersecting; if (seen) ask(); }).observe(canvas);
  return ask;
}
