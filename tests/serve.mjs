// Static server for the end-to-end tests and local development (npm run serve): serves app/ like Cloudflare's asset handler with
// not_found_handling = "single-page-application" (unknown paths without a file extension get index.html).
// The Worker's server-side extras (titles, share images) are tested separately in build/check_worker.mjs.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { context } from '../build/bundle.mjs';

const ROOT = fileURLToPath(new URL('../app/', import.meta.url));
const PORT = Number(process.env.PORT || 4173);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };

const bundler = await context();           // app.js / cards-worker.js are rebuilt from app/src when requested
await bundler.rebuild();

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/app.js' || path === '/cards-worker.js') await bundler.rebuild();
  let file = normalize(join(ROOT, path));
  if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  try { if ((await stat(file)).isDirectory()) file = join(file, 'index.html'); }
  catch { if (TYPES[extname(path)]) { res.writeHead(404).end('not found'); return; } file = join(ROOT, 'index.html'); }   // /rule/702.19b is a page
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
  } catch { res.writeHead(404).end('not found'); }
}).listen(PORT, () => console.log(`serving app/ on http://localhost:${PORT}`));
