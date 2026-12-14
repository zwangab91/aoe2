import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game/engine';
import { RoomClient } from '../src/network/client';
import { playerView } from '../src/network/view';

test('successive wire snapshots clear completed recall state without losing unit identity or movement interpolation', () => {
  const g = new Game(803); g.aiEnabled = false;
  const town = g.buildings(1).find(b => b.kind === 'townCenter')!, worker = g.units(1).find(u => u.kind === 'villager')!;
  g.setOrder(worker, { type: 'move', x: 40, y: 40 }); g.townBell(town.id);
  const client = new RoomClient({ room() {}, state() {}, connection() {} });
  const receive = () => client['receive'](JSON.parse(JSON.stringify(playerView(g.state, 1))));
  receive(); const displayed = client.game!.units(1).find(u => u.id === worker.id)!;
  assert.equal(displayed.shelter!.bell, town.id); const previous = { x: displayed.x, y: displayed.y };
  g.townBell(town.id); worker.x += .4; worker.y += .2; receive();
  assert.strictEqual(client.game!.get(worker.id), displayed);
  assert.equal(Object.hasOwn(displayed, 'shelter'), false);
  assert.equal(displayed.order.type, 'move'); assert.deepEqual({ x: displayed.x, y: displayed.y }, previous);
  client.frame(performance.now() + 1000);
  assert.deepEqual({ x: displayed.x, y: displayed.y }, { x: worker.x, y: worker.y });
  assert.equal(worker.shelter, undefined);
});
