import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
if (existsSync(new URL('.env', import.meta.url))) process.loadEnvFile(new URL('.env', import.meta.url));
const { handleApi } = await import('./lib/app.mjs');
const FILES = { '/': ['index.html', 'text/html'], '/board': ['board.html', 'text/html'], '/board.html': ['board.html', 'text/html'], '/board.js': ['board.js', 'text/javascript'], '/app.js': ['app.js', 'text/javascript'], '/theme.js': ['theme.js', 'text/javascript'], '/market.js': ['market.js', 'text/javascript'], '/gauge.js': ['gauge.js', 'text/javascript'], '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'], '/icon-180.png': ['icon-180.png', 'image/png'], '/icon-192.png': ['icon-192.png', 'image/png'], '/icon-512.png': ['icon-512.png', 'image/png'], '/icon.svg': ['icon.svg', 'image/svg+xml'], '/coingecko.svg': ['coingecko.svg', 'image/svg+xml'], '/cgapi-dark.svg': ['cgapi-dark.svg', 'image/svg+xml'], '/cgapi-light.svg': ['cgapi-light.svg', 'image/svg+xml'], '/jupiter.svg': ['jupiter.svg', 'image/svg+xml'], '/gemini.svg': ['gemini.svg', 'image/svg+xml'], '/mark.svg': ['mark.svg', 'image/svg+xml'], '/coin.js': ['coin.js', 'text/javascript'], '/mark-light.svg': ['mark-light.svg', 'image/svg+xml'], '/archivo.woff2': ['archivo.woff2', 'font/woff2'], '/solana.svg': ['solana.svg', 'image/svg+xml'], '/style.css': ['style.css', 'text/css'] };
const PORT = process.env.PORT || 4321;
http.createServer(async (req, res) => {
  try {
    const url = new URL('http://localhost' + (req.url.startsWith('/') ? req.url : '/' + req.url)), f = (req.method === 'GET' || req.method === 'HEAD') && FILES[url.pathname];
    if (!f) return await handleApi(req, res);
    const b = await readFile(new URL('public/' + f[0], import.meta.url));
    res.writeHead(200, { 'content-type': f[1] + '; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'no-cache', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
      'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https://coin-images.coingecko.com https://assets.coingecko.com; font-src 'self'; connect-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'", 'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-resource-policy': 'same-origin' });
    res.end(req.method === 'HEAD' ? undefined : b);
  } catch (e) { console.error(e); if (!res.headersSent) res.writeHead(400); res.end(); }
}).listen(PORT, process.env.HOST || '127.0.0.1', () => console.log(`Egresso on http://localhost:${PORT}`));
