import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, resolve, sep } from 'node:path';
import { createRoomAPI } from './http';

const root = fileURLToPath(new URL('../dist/', import.meta.url)), api = createRoomAPI();
const mime: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8' };
const server = createServer(async (req, res) => {
  if (api.handle(req, res)) return;
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
  try {
    const url = new URL(req.url ?? '/', 'http://localhost'), path = decodeURIComponent(url.pathname), file = resolve(root, '.' + (path === '/' ? '/index.html' : path));
    if (!file.startsWith(root.endsWith(sep) ? root : root + sep) || !mime[extname(file)]) { res.writeHead(404); res.end(); return; }
    const data = await readFile(file); res.writeHead(200, { 'Content-Type': mime[extname(file)], 'Content-Length': data.length, 'Cache-Control': file.endsWith('index.html') || file.endsWith('pack.json') ? 'no-cache' : 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch { res.writeHead(404); res.end('Not found'); }
});
server.on('close', () => api.close());
const port = Number(process.env.AOE_PORT ?? 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('AOE_PORT must be a valid port.');
server.listen(port, '0.0.0.0', () => console.log(`Crown & Conquest: http://127.0.0.1:${port} (two-player rooms enabled)`));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { api.close(); server.close(); setTimeout(() => process.exit(0), 500).unref(); });
