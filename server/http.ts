import type { IncomingMessage, ServerResponse } from 'node:http';
import { StringDecoder } from 'node:string_decoder';
import { createGzip, constants } from 'node:zlib';
import { RoomError, RoomService } from './rooms';
import type { ServerMessage } from '../src/network/protocol';

function json(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(JSON.stringify(value));
}
function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  if (!req.headers['content-type']?.startsWith('application/json')) return Promise.reject(new RoomError('Send a JSON request.', 415));
  return new Promise((resolve, reject) => {
    let text = '', length = 0, failed = false; const decoder = new StringDecoder('utf8');
    req.on('data', (chunk: Buffer) => { length += chunk.length; if (length > 16384) { if (!failed) reject(new RoomError('Request is too large.', 413)); failed = true; return; } if (!failed) text += decoder.write(chunk); });
    req.on('end', () => {
      if (failed) return;
      try { const parsed = JSON.parse(text + decoder.end()); if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error(); resolve(parsed); }
      catch { reject(new RoomError('Invalid JSON request.')); }
    });
    req.on('error', reject);
  });
}
export function createRoomAPI(service = new RoomService(), automatic = true) {
  const timer = automatic ? setInterval(() => service.advance(), 50) : null; timer?.unref();
  const streams = new Map<ServerResponse, () => void>();
  const heartbeat = automatic ? setInterval(() => { for (const send of streams.values()) send(); }, 15000) : null; heartbeat?.unref();
  let publicWindow = Date.now(), publicCount = 0;
  async function route(req: IncomingMessage, res: ServerResponse, path: string) {
    try {
      if (req.headers.origin) {
        let origin: URL; try { origin = new URL(req.headers.origin); } catch { throw new RoomError('Invalid origin.', 403); }
        if (origin.host !== req.headers.host) throw new RoomError('Use this game’s own address.', 403);
      }
      if (path === '/api/health' && req.method === 'GET') { json(res, 200, { multiplayer: 1 }); return; }
      const match = /^\/api\/rooms\/([a-z2-9]{6})\/(join|stream|action)$/i.exec(path);
      if (req.method === 'POST' && (path === '/api/rooms' || match?.[2] === 'join')) {
        if (Date.now() - publicWindow > 60000) { publicWindow = Date.now(); publicCount = 0; }
        if (++publicCount > 60) throw new RoomError('Too many room requests. Try again shortly.', 429);
        const input = await body(req);
        const session = path === '/api/rooms' ? service.create(input.name, input.civilization, input.settings) : service.join(match![1], input.name, input.civilization);
        json(res, 200, { session }); return;
      }
      if (!match) throw new RoomError('Unknown game endpoint.', 404);
      const code = match[1], token = /^Bearer ([A-Za-z0-9_-]{32})$/.exec(req.headers.authorization ?? '')?.[1];
      if (!token) throw new RoomError('A valid room session is required.', 401);
      service.authenticate(code, token);
      if (match[2] === 'action' && req.method === 'POST') { const error = service.action(code, token, await body(req)); json(res, 200, { error }); return; }
      if (match[2] !== 'stream' || req.method !== 'GET') throw new RoomError('Method not supported.', 405);
      const gzip = /\bgzip\b/.test(req.headers['accept-encoding'] ?? '') ? createGzip({ level: 1, flush: constants.Z_SYNC_FLUSH }) : null;
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no', 'X-Content-Type-Options': 'nosniff', 'Vary': 'Accept-Encoding', ...(gzip ? { 'Content-Encoding': 'gzip' } : {}) }); res.flushHeaders();
      const output = gzip ?? res; if (gzip) { gzip.on('error', () => res.destroy()); gzip.pipe(res); }
      const write = (line: string) => {
        if (res.destroyed || res.writableEnded || output.destroyed || output.writableEnded) return;
        if (res.writableLength + (gzip?.writableLength ?? 0) > 1_000_000) { res.destroy(); return; }
        output.write(line);
      };
      streams.set(res, () => write('\n'));
      let disconnect = () => {};
      const stream = {
        send(message: ServerMessage) {
          write(JSON.stringify(message) + '\n');
        },
        close() { if (!output.destroyed) output.end(); },
      };
      res.on('close', () => { streams.delete(res); gzip?.destroy(); disconnect(); });
      disconnect = service.connect(code, token, stream); if (res.destroyed) disconnect();
    } catch (error) {
      if (!res.headersSent) json(res, error instanceof RoomError ? error.status : 500, { error: error instanceof RoomError ? error.message : 'The game server could not complete that request.' });
      else res.end();
    }
  }
  return {
    service,
    handle(req: IncomingMessage, res: ServerResponse): boolean {
      const path = (req.url ?? '/').split('?')[0]; if (!path.startsWith('/api/')) return false;
      void route(req, res, path); return true;
    },
    close() { if (timer) clearInterval(timer); if (heartbeat) clearInterval(heartbeat); service.close(); },
  };
}
