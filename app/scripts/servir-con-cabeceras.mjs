// Sirve `dist/` con las cabeceras de `vercel.json`, para probar en local lo que Vercel aplica en
// producción (la CSP de T-01 sobre todo); `vite preview` no lee `vercel.json`.
// Uso: npm run build && node scripts/servir-con-cabeceras.mjs [puerto]
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { resolve, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(fileURLToPath(import.meta.url), '../..');
const dist = join(raiz, 'dist');
const puerto = Number(process.argv[2] ?? 4173);
const cabeceras = JSON.parse(readFileSync(join(raiz, 'vercel.json'), 'utf-8'))
  .headers.find((h) => h.source === '/(.*)').headers;
const tipos = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.txt': 'text/plain', '.json': 'application/json',
};

createServer((req, res) => {
  const ruta = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([\\/])+/, '');
  let fichero = join(dist, ruta);
  if (!fichero.startsWith(dist) || !existsSync(fichero) || statSync(fichero).isDirectory()) {
    fichero = join(dist, 'index.html'); // SPA: como el rewrite por defecto de Vercel
  }
  for (const { key, value } of cabeceras) res.setHeader(key, value);
  res.setHeader('Content-Type', tipos[extname(fichero)] ?? 'application/octet-stream');
  res.end(readFileSync(fichero));
}).listen(puerto, '127.0.0.1', () => console.log(`dist con cabeceras de vercel.json en http://127.0.0.1:${puerto}`));
