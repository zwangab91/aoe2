import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createRoomAPI } from '../server/http';
import type { RoomSession, ServerMessage } from '../src/network/protocol';

test('HTTP rooms authenticate both streams, protect private views and reject foreign or malformed requests', async () => {
  const api = createRoomAPI(undefined, false), server = createServer((req, res) => { if (!api.handle(req, res)) { res.statusCode = 404; res.end(); } });
  server.listen(0, '127.0.0.1'); await once(server, 'listening'); const address = server.address(); assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`, abort = new AbortController();
  const post = (path: string, value: unknown, session?: RoomSession, headers: Record<string, string> = {}) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session.token}` } : {}), ...headers }, body: JSON.stringify(value) });
  async function stream(session: RoomSession, encoding: 'gzip' | 'identity') {
    const response = await fetch(`${base}/api/rooms/${session.code}/stream`, { headers: { Authorization: `Bearer ${session.token}`, 'Accept-Encoding': encoding }, signal: abort.signal }); assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-encoding'), encoding === 'gzip' ? 'gzip' : null);
    const reader = response.body!.getReader(), decoder = new TextDecoder(); let buffer = '';
    return async (type: ServerMessage['type']) => {
      for (;;) {
        let end: number;
        while ((end = buffer.indexOf('\n')) >= 0) { const line = buffer.slice(0, end); buffer = buffer.slice(end + 1); if (!line) continue; const packet = JSON.parse(line) as ServerMessage; if (packet.type === type) return packet; }
        const next = await reader.read(); assert.equal(next.done, false); buffer += decoder.decode(next.value, { stream: true });
      }
    };
  }
  try {
    assert.deepEqual(await (await fetch(base + '/api/health')).json(), { multiplayer: 1 });
    const host = (await (await post('/api/rooms', { name: 'Élise', civilization: 'britons' })).json()).session as RoomSession;
    const guest = (await (await post(`/api/rooms/${host.code}/join`, { name: '<Rival>', civilization: 'franks' })).json()).session as RoomSession;
    const actionPath = `/api/rooms/${host.code}/action`;
    assert.equal((await post(actionPath, { type: 'ready', ready: true })).status, 401);
    assert.equal((await post(actionPath, { type: 'ready', ready: true }, { ...host, token: 'x'.repeat(32) })).status, 401);
    assert.equal((await post(actionPath, { type: 'ready', ready: true }, host, { Origin: 'https://unrelated.example' })).status, 403);
    assert.equal((await post(actionPath, { padding: 'x'.repeat(17000) }, host)).status, 413);
    assert.equal((await post(`/api/rooms/${host.code}/join`, { name: 'Third', civilization: 'franks' })).status, 409);
    const invalid = await fetch(base + actionPath, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${host.token}` }, body: '{bad' }); assert.equal(invalid.status, 400);
    const a = await stream(host, 'gzip'), b = await stream(guest, 'identity'); assert.equal((await a('room')).type, 'room'); assert.equal((await b('room')).type, 'room');
    await post(actionPath, { type: 'ready', ready: true }, host); await post(actionPath, { type: 'ready', ready: true }, guest); await post(actionPath, { type: 'start' }, host);
    const view = await b('state'); assert.equal(view.type, 'state'); if (view.type !== 'state') return;
    assert.equal(view.state.players[1].civilization, 'franks'); assert.equal(view.state.players[2].resources.food, 0);
    assert.equal(view.state.buildings.filter(b => b.owner === 2).length, 0);
    const room = api.service.get(host.code), town = room.game!.buildings(2).find(b => b.kind === 'townCenter')!, food = room.game!.state.players[2].resources.food;
    const order = { type: 'command', id: 'http-train', command: { type: 'train', id: town.id, kind: 'villager' } };
    await post(actionPath, order, guest); await post(actionPath, order, guest); assert.equal(town.queue.length, 1); assert.equal(room.game!.state.players[2].resources.food, food - 50);
    const foreign = await (await post(actionPath, { ...order, id: 'forged', command: { ...order.command, id: room.game!.buildings(1)[0].id }, owner: 1 }, guest)).json(); assert.match(foreign.error, /own living/);
    await post(actionPath, { type: 'command', id: 'quit', command: { type: 'resign' } }, guest); assert.equal(room.game!.state.status, 'victory');
  } finally { abort.abort(); api.close(); server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
});
