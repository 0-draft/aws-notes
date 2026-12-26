/**
 * Serve dist/ under the base path GitHub Pages uses, for the browser tests.
 *
 *   node scripts/serve-dist.mjs [port]
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const DIST = new URL('../dist/', import.meta.url).pathname;
const BASE = '/aws-notes/bill';
const PORT = Number(process.argv[2] ?? 4321);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml',
};

createServer(async (req, res) => {
  const path = decodeURIComponent((req.url ?? '/').split('?')[0]);
  // normalize() before joining, so ../ cannot climb out of dist.
  const rel = path.startsWith(`${BASE}/`) ? normalize(path.slice(BASE.length)) : null;
  try {
    if (!rel) throw new Error('outside the base path');
    const file = join(DIST, rel.endsWith('/') ? `${rel}index.html` : rel);
    const body = await readFile(file);
    res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
    res.end(body);
  } catch {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain');
    res.end('not found');
  }
}).listen(PORT, () => {
  console.log(`serving dist on http://localhost:${PORT}${BASE}/`);
});
