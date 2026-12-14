import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game/engine';
import { applyCommand } from '../src/game/commands';
import { animalLineClear } from '../src/game/deer';
import { playerView } from '../src/network/view';
import { sheepDirection } from '../src/render/sheep-motion';
import type { Owner, ResourceNode } from '../src/game/types';

function field() {
  const g = new Game(803); g.aiEnabled = false;
  g.state.units = []; g.state.nodes = []; g.state.buildings = []; g.state.terrain.fill(0);
  g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.fogTimer = 1e9;
  g.addBuilding('townCenter', 1, 5, 5); g.addBuilding('townCenter', 2, 90, 90); g.rebuildGrid(); return g;
}
function animal(g: Game, kind: 'sheep' | 'boar' = 'sheep', owner: Owner | 0 = 1, x = 40.5, y = 40.5) {
  const n: ResourceNode = { entity: 'resource', id: g.state.nextId++, kind, resource: 'food', amount: kind === 'sheep' ? 100 : 340, hp: kind === 'sheep' ? 7 : 75, x, y, owner, variant: 0 };
  g.state.nodes.push(n); return n;
}
const step = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) g.tick(.1); };
const close = (n: ResourceNode, x: number, y: number) => assert.ok(Math.hypot(n.x - x, n.y - y) <= .151, `Animal at ${n.x},${n.y}; expected ${x},${y}`);

test('sheep route around construction and execute queued destinations across Continue', () => {
  const g = field(), n = animal(g); g.addBuilding('house', 1, 44, 41); g.rebuildGrid();
  g.command([n.id], { x: 47.5, y: 40.5 }); g.command([n.id], { x: 47.5, y: 45.5 }, undefined, false, true);
  step(g, 2); assert.ok(n.animalRoute?.path.length); assert.ok(n.y < 40); assert.equal(n.herdQueue?.length, 1);
  const copy = Game.deserialize(g.serialize()); copy.aiEnabled = false;
  for (let i = 0; i < 250; i++) {
    const before = { x: n.x, y: n.y }; g.tick(.1); copy.tick(.1);
    assert.ok(animalLineClear(g.state.size, g.grids[1], before, n));
  }
  close(n, 47.5, 45.5); assert.equal(n.destination, null); assert.equal(n.herdQueue, undefined);
  assert.equal(n.hp, 7); assert.equal(n.amount, 100); assert.deepEqual(copy.get(n.id), n);
});

test('both owners can replace or stop sheep movement and the waypoint queue is bounded', () => {
  for (const owner of [1, 2] as Owner[]) {
    const g = field(), n = animal(g, 'sheep', owner);
    const send = (x: number, queued = false) => applyCommand(g, owner, { type: 'command', ids: [n.id], point: { x, y: 40.5 }, queued });
    assert.equal(send(44.5), null); for (let i = 0; i < 105; i++) send(45.5, true);
    assert.equal(n.herdQueue?.length, 100); step(g, 1);
    send(38.5); assert.equal(n.herdQueue, undefined); assert.equal(n.animalRoute, undefined); step(g, 1);
    send(50.5, true); const point = { x: n.x, y: n.y };
    assert.equal(applyCommand(g, owner, { type: 'stop', ids: [n.id] }), null); step(g, 5);
    assert.deepEqual({ x: n.x, y: n.y }, point); assert.equal(n.destination, null); assert.equal(n.herdQueue, undefined); assert.equal(n.animalRoute, undefined);
  }
});

test('owned sheep cross unlocked friendly gates, wait at locked gates and cannot cross rival gates or water', () => {
  for (const owner of [1, 2] as Owner[]) {
    const g = field(), n = animal(g, 'sheep', owner, 39.5);
    for (let y = 0; y < g.state.size; y++) if (y < 40 || y > 41) for (const x of [42, 43]) g.state.terrain[y * g.state.size + x] = 2;
    const gate = g.addBuilding('palisadeGate', owner, 43, 41); g.toggleGate(gate.id, owner); g.rebuildGrid();
    g.command([n.id], { x: 46.5, y: 40.5 }, undefined, false, false, undefined, owner); step(g, 8);
    assert.ok(n.x < 42); assert.equal(gate.gateOpen, false);
    g.toggleGate(gate.id, owner); let opened = false;
    for (let i = 0; i < 150; i++) { g.tick(.1); opened ||= gate.gateOpen; }
    close(n, 46.5, 40.5); assert.equal(opened, true);
    gate.owner = owner === 1 ? 2 : 1; g.rebuildGrid(); g.command([n.id], { x: 39.5, y: 40.5 }, undefined, false, false, undefined, owner); step(g, 15);
    assert.ok(n.x >= 44); assert.equal(gate.gateOpen, false);
    gate.hp = 0; for (let y = 40; y <= 41; y++) for (const x of [42, 43]) g.state.terrain[y * g.state.size + x] = 2;
    g.rebuildGrid(); step(g, 15); assert.ok(n.x >= 44);
  }
});

test('new obstacles invalidate a moving sheep route without crossing corners or leaving the map', () => {
  const g = field(), n = animal(g); g.command([n.id], { x: 48.5, y: 40.5 }); step(g, 2);
  g.addBuilding('wall', 2, 43.5, 40.5); g.addBuilding('wall', 2, 42.5, 41.5); g.rebuildGrid();
  for (let i = 0; i < 180; i++) { const before = { x: n.x, y: n.y }; g.tick(.1); assert.ok(animalLineClear(g.state.size, g.grids[1], before, n)); }
  close(n, 48.5, 40.5);
  g.command([n.id], { x: -100, y: 500 }); assert.ok(n.destination!.x >= 1 && n.destination!.y < g.state.size - 1);
});

test('claiming sheep cancels prior orders and neither rival commands nor private routes leak through views', () => {
  const g = field(), n = animal(g, 'sheep', 2); g.command([n.id], { x: 50.5, y: 40.5 }, undefined, false, false, undefined, 2);
  g.command([n.id], { x: 50.5, y: 45.5 }, undefined, false, true, undefined, 2); step(g, 1);
  const own = playerView(g.state, 2).nodes.find(e => e.id === n.id)!, rival = playerView(g.state, 1).nodes.find(e => e.id === n.id)!;
  assert.equal(own.owner, 1); assert.equal(own.herdQueue?.length, 1); assert.equal(own.animalRoute, undefined);
  assert.equal(rival.destination, null); assert.equal(rival.herdQueue, undefined); assert.equal(rival.animalRoute, undefined);
  const guard = g.addUnit('scout', 1, n.x, n.y + 1); guard.stance = 'noAttack'; step(g, .1);
  assert.equal(n.owner, 1); assert.equal(n.destination, null); assert.equal(n.herdQueue, undefined); assert.equal(n.animalRoute, undefined);
  assert.match(applyCommand(g, 2, { type: 'command', ids: [n.id], point: { x: 50, y: 50 } })!, /own living/);
});

test('hunting draws a boar around a building and invalid prey stops its pursuit', () => {
  const g = field(), n = animal(g, 'boar', 0), hunter = g.addUnit('villager', 1, 44.5, 40.5); hunter.stance = 'noAttack';
  g.addBuilding('wall', 2, 42.5, 40.5); g.rebuildGrid(); g.command([hunter.id], n, n.id); step(g, .1);
  assert.equal(n.hp, 72); g.setOrder(hunter, { type: 'idle' }); let turned = false;
  for (let i = 0; i < 80; i++) { const before = { x: n.x, y: n.y }; g.tick(.1); turned ||= Math.abs(n.y - 40.5) > .4; assert.ok(animalLineClear(g.state.size, g.blocked, before, n)); }
  assert.equal(turned, true); assert.ok(hunter.hp < hunter.maxHp); assert.ok(hunter.hp > 0);
  hunter.garrisonedIn = g.buildings(1)[0].id; g.buildings(1)[0].garrison.push(hunter.id); const point = { x: n.x, y: n.y }; step(g, 3);
  assert.deepEqual({ x: n.x, y: n.y }, point); assert.equal(n.target, null); assert.equal(n.animalRoute, undefined);
});

test('boars cannot bite through a blocked diagonal and carcasses stop all movement', () => {
  const g = field(), n = animal(g, 'boar', 0, 40.9, 40.9), u = g.addUnit('villager', 1, 41.1, 41.1); u.stance = 'noAttack'; n.target = u.id;
  g.addBuilding('wall', 2, 41.5, 40.5); g.addBuilding('wall', 2, 40.5, 41.5); g.rebuildGrid(); step(g, .1);
  assert.equal(u.hp, u.maxHp);
  const sheep = animal(g, 'sheep', 1, 50.5, 50.5); g.command([sheep.id], { x: 55.5, y: 50.5 }); g.command([sheep.id], { x: 55.5, y: 55.5 }, undefined, false, true); step(g, 1);
  const point = { x: sheep.x, y: sheep.y }; sheep.hp = 0; step(g, 4);
  assert.deepEqual({ x: sheep.x, y: sheep.y }, point); assert.equal(sheep.destination, null); assert.equal(sheep.herdQueue, undefined); assert.equal(sheep.animalRoute, undefined); assert.ok(Math.abs(sheep.amount - 99) < 1e-7);
});

test('a moving hunter and pursuing boar continue the same route after a save', () => {
  const g = field(), n = animal(g, 'boar', 0), hunter = g.addUnit('villager', 1, 44.5, 40.5); hunter.stance = 'noAttack';
  g.addBuilding('house', 1, 43, 41); g.rebuildGrid(); g.command([hunter.id], n, n.id); step(g, .1);
  g.command([hunter.id], { x: 48.5, y: 44.5 }); step(g, 1.5); assert.ok(n.animalRoute?.path.length);
  const copy = Game.deserialize(g.serialize()); copy.aiEnabled = false;
  step(g, 6); step(copy, 6); assert.deepEqual(copy.get(n.id), n); assert.deepEqual(copy.get(hunter.id), hunter); assert.ok(n.x > 42);
  hunter.x = 70; hunter.y = 70; const point = { x: n.x, y: n.y }; step(g, 2);
  assert.deepEqual({ x: n.x, y: n.y }, point); assert.equal(n.target, null); assert.equal(n.animalRoute, undefined);
});

test('older animal saves initialize routes and malformed route or waypoint state is rejected', () => {
  const g = field(), n = animal(g); g.command([n.id], { x: 46.5, y: 40.5 }); g.command([n.id], { x: 46.5, y: 44.5 }, undefined, false, true); step(g, .1);
  const valid = JSON.parse(g.serialize());
  for (const update of [{ goal: { x: -1, y: 4 } }, { path: [{ x: 3, y: Infinity }] }, { path: null }, { retry: -1 }, { retry: 2 }]) {
    const bad = structuredClone(valid); Object.assign(bad.nodes[0].animalRoute, update); assert.throws(() => Game.deserialize(JSON.stringify(bad)));
  }
  for (const queue of [null, [{ x: -1, y: 4 }], Array.from({ length: 101 }, () => ({ x: 4, y: 4 }))]) {
    const bad = structuredClone(valid); bad.nodes[0].herdQueue = queue; assert.throws(() => Game.deserialize(JSON.stringify(bad)));
  }
  const legacy = structuredClone(valid); delete legacy.nodes[0].animalRoute; delete legacy.nodes[0].herdQueue;
  const loaded = Game.deserialize(JSON.stringify(legacy)); loaded.aiEnabled = false; step(loaded, 12); close(loaded.get(n.id) as ResourceNode, 46.5, 40.5);
});

test('sheep pose follows actual route headings, stops at obstacles and retains its facing through saves', () => {
  const g = field(), n = animal(g); g.addBuilding('house', 1, 44, 41); g.rebuildGrid(); g.command([n.id], { x: 47.5, y: 40.5 }); step(g, .1);
  assert.equal(n.sheepMotion?.moving, true); assert.ok(Math.abs(n.sheepMotion!.facing + Math.PI / 4) < 1e-7); assert.equal(sheepDirection(n), 0);
  const copy = Game.deserialize(g.serialize()); copy.aiEnabled = false; step(g, 16); step(copy, 16); assert.deepEqual(copy.get(n.id), n); assert.equal(n.sheepMotion?.moving, false);
  for (const [goal, expected] of [[{ x: 50.5, y: n.y }, 1], [{ x: n.x, y: 45.5 }, 3], [{ x: 45.5, y: n.y }, 5], [{ x: n.x, y: 38.5 }, 7]] as const) {
    g.command([n.id], goal); step(g, .1); assert.equal(sheepDirection(n), expected); assert.equal(n.sheepMotion?.moving, true);
    applyCommand(g, 1, { type: 'stop', ids: [n.id] }); assert.equal(n.sheepMotion?.moving, false);
  }
  g.command([n.id], { x: 55.5, y: 40.5 }); for (let y=0;y<g.state.size;y++)g.state.terrain[y*g.state.size+50]=2; g.rebuildGrid(); step(g, 2); assert.equal(n.sheepMotion?.moving, false);
  const shown=playerView(g.state,2).nodes.find(e=>e.id===n.id)!; assert.deepEqual(shown.sheepMotion,n.sheepMotion); assert.equal(shown.animalRoute,undefined); assert.equal(shown.destination,null);
});

test('legacy sheep acquire motion state on movement and malformed saved display state is rejected', () => {
  const g=field(),n=animal(g);g.command([n.id],{x:45.5,y:40.5});const raw=JSON.parse(g.serialize());assert.equal(raw.nodes[0].sheepMotion,undefined);
  const old=Game.deserialize(JSON.stringify(raw));old.aiEnabled=false;step(old,.2);assert.equal((old.get(n.id) as ResourceNode).sheepMotion?.moving,true);
  const valid=JSON.parse(old.serialize());
  for(const motion of [null,{facing:4,moving:true},{facing:-4,moving:false},{facing:0,moving:1},{facing:Infinity,moving:true}]){
    const bad=structuredClone(valid);bad.nodes[0].sheepMotion=motion;assert.throws(()=>Game.deserialize(JSON.stringify(bad)));
  }
  const wrong=structuredClone(valid);wrong.nodes[0].kind='deer';assert.throws(()=>Game.deserialize(JSON.stringify(wrong)));
});
