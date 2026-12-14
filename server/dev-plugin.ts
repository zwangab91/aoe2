import type { Plugin } from 'vite';
import { createRoomAPI } from './http';

export function multiplayer(): Plugin {
  return { name: 'two-player-rooms', configureServer(server) {
    const api = createRoomAPI(); server.middlewares.use((req, res, next) => { if (!api.handle(req, res)) next(); });
    server.httpServer?.once('close', () => api.close());
  } };
}
