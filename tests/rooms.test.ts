import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomService, roomSettings, type RoomStream } from '../server/rooms';
import { DEFAULT_ROOM_SETTINGS, type RoomSession, type ServerMessage } from '../src/network/protocol';
import type { GameState } from '../src/game/types';

function setup() {
  let now = 0;
  const service = new RoomService(() => now), host = service.create('Host', 'britons'), guest = service.join(host.code, 'Guest', 'franks');
  const streams = [host, guest].map(session => {
    const received = { state: null as GameState | null, sequence: 0, messages: [] as string[], closeCount: 0 };
    const stream: RoomStream = { send(m) { received.messages.push(m.type); if (m.type === 'state') { received.state = m.state; received.sequence = m.sequence; } }, close() { received.closeCount++; } };
    return { received, stream, disconnect: service.connect(session.code, session.token, stream) };
  });
  const action = (seat: RoomSession, value: unknown) => service.action(seat.code, seat.token, value);
  const start = () => { action(host, { type: 'ready', ready: true }); action(guest, { type: 'ready', ready: true }); action(host, { type: 'start' }); return service.get(host.code).game!; };
  const advance = (seconds: number) => { for (let i = 0; i < seconds * 20; i++) { now += 50; service.advance(); } };
  return { service, host, guest, streams, action, start, advance, jump(seconds: number) { now += seconds * 1000; service.advance(); } };
}

test('Sudden Death room settings are host-controlled, clear readiness and reject the unsupported Nomad variant', () => {
  const f = setup(), settings = { ...DEFAULT_ROOM_SETTINGS, mode: 'suddenDeath', victory: 'standard' };
  assert.throws(() => f.action(f.guest, { type: 'settings', settings }), /Only the host/);
  f.action(f.host, { type: 'ready', ready: true }); f.action(f.guest, { type: 'ready', ready: true });
  assert.equal(f.action(f.host, { type: 'settings', settings }), null);
  const room = f.service.get(f.host.code); assert.equal(room.settings.mode, 'suddenDeath'); assert.equal(room.settings.victory, 'conquest');
  assert.ok(room.seats.every(s => !s!.ready));
  assert.throws(() => roomSettings({ ...settings, map: 'nomad' }), /Nomad requires Random Map/);
});

test('Sudden Death authority rejects retried construction through reconnect and delivers opposite results after either player loses their Town Center', () => {
  for (const victim of [1, 2] as const) {
    const f = setup(); f.action(f.host, { type: 'settings', settings: { ...DEFAULT_ROOM_SETTINGS, mode: 'suddenDeath' } }); const g = f.start();
    for (const seat of [f.host, f.guest]) {
      const worker = g.units(seat.owner).find(u => u.kind === 'villager')!, before = structuredClone(g.state.players[seat.owner].resources);
      const command = { type: 'command', id: 'extra-town', command: { type: 'place', kind: 'townCenter', point: { x: 45, y: 45 }, ids: [worker.id] } };
      assert.match(f.action(seat, command)!, /cannot be built in Sudden Death/); assert.match(f.action(seat, command)!, /cannot be built in Sudden Death/);
      const stream = f.streams[seat.owner - 1]; stream.disconnect(); f.service.connect(seat.code, seat.token, stream.stream);
      assert.match(f.action(seat, command)!, /cannot be built in Sudden Death/); assert.deepEqual(g.state.players[seat.owner].resources, before);
      assert.equal(stream.received.state!.options.mode, 'suddenDeath'); assert.equal(stream.received.state!.players[2].resources.wood, 0);
    }
    const seat = victim === 1 ? f.host : f.guest, town = g.buildings(victim)[0];
    assert.equal(f.action(seat, { type: 'command', id: 'lose-town', command: { type: 'delete', ids: [town.id] } }), null); f.advance(.05);
    assert.equal(f.service.info(f.service.get(f.host.code)).phase, 'finished');
    assert.equal(f.service.info(f.service.get(f.host.code)).winner, victim === 1 ? 2 : 1);
    assert.equal(f.streams[0].received.state!.status, victim === 1 ? 'defeat' : 'victory');
    assert.equal(f.streams[1].received.state!.status, victim === 2 ? 'defeat' : 'victory'); assert.ok(g.units(victim).length > 0);
  }
});

test('tick-based conquest and Regicide victories broadcast a final state before the periodic snapshot is due', () => {
  for (const mode of ['randomMap', 'regicide'] as const) {
    const f = setup(); f.action(f.host, { type: 'settings', settings: { ...DEFAULT_ROOM_SETTINGS, mode } }); const g = f.start();
    if (mode === 'regicide') g.units(2).find(u => u.kind === 'king')!.hp = 0;
    else for (const e of [...g.units(2), ...g.buildings(2)]) e.hp = 0;
    const sequence = f.streams[0].received.sequence; f.advance(.05);
    assert.equal(f.streams[0].received.state!.status, 'victory'); assert.equal(f.streams[1].received.state!.status, 'defeat');
    assert.equal(f.streams[0].received.sequence, sequence + 1); f.advance(1); assert.equal(f.streams[0].received.sequence, sequence + 1);
  }
});

test('a Viking guest retains paid Berserks, regional Guards and free economy upgrades through authenticated retries and reconnects', () => {
 const f=setup();assert.equal(f.action(f.guest,{type:'civilization',civilization:'vikings'}),null);const g=f.start();g.state.nodes=[];g.state.terrain.fill(0);g.completeResearch(2,'imperialAge');const p=g.state.players[2];p.resources={food:10000,wood:10000,gold:10000,stone:10000};const castle=g.addBuilding('castle',2,45,45),barracks=g.addBuilding('barracks',2,52,45);g.rebuildGrid();
 const command={type:'command',id:'viking-berserk',command:{type:'train',id:castle.id,kind:'berserk'}};assert.match(f.action(f.host,command)!,/own living/);assert.equal(f.action(f.guest,command),null);assert.equal(f.action(f.guest,command),null);f.advance(5);f.streams[1].disconnect();const packets:ServerMessage[]=[];f.service.connect(f.guest.code,f.guest.token,{send(m){packets.push(m);},close(){}});assert.equal(f.action(f.guest,command),null);f.advance(10);
 const berserks=g.units(2).filter(u=>u.kind==='berserk');assert.equal(berserks.length,1);assert.equal(berserks[0].maxHp,65);assert.ok(p.techs.includes('wheelbarrow')&&p.techs.includes('handCart'));
 assert.equal(f.action(f.guest,{type:'command',id:'viking-guard',command:{type:'train',id:barracks.id,kind:'varangianGuard'}}),null);f.advance(31);assert.equal(g.units(2).filter(u=>u.kind==='varangianGuard').length,1);assert.equal(g.units(2).find(u=>u.kind==='varangianGuard')!.maxHp,84);assert.equal(p.resources.food,9870);assert.equal(p.resources.gold,9935);assert.equal(f.streams[0].received.state!.players[2].resources.gold,0);assert.ok(packets.some(m=>m.type==='state'));
});

test('a Hunnic Nomad reward is private, survives a reconnect and cannot be duplicated by retried construction or rebuilding', () => {
  const f = setup(); f.action(f.guest, { type: 'civilization', civilization: 'huns' });
  f.action(f.host, { type: 'settings', settings: { ...DEFAULT_ROOM_SETTINGS, map: 'nomad' } }); const g = f.start();
  g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.fogTimer = 1e9;
  g.units(2).forEach((u, i) => { u.x = 42.5 + i; u.y = 46.5; }); g.rebuildGrid();
  const command = { type: 'command', id: 'nomad-first-town', command: { type: 'place', kind: 'townCenter', point: { x: 44, y: 44 }, ids: g.units(2).map(u => u.id) } };
  assert.match(f.action(f.host, command)!, /own living/); assert.equal(f.action(f.guest, command), null); assert.equal(f.action(f.guest, command), null);
  f.advance(5); f.streams[1].disconnect(); const packets: ServerMessage[] = []; f.service.connect(f.guest.code, f.guest.token, { send(m) { packets.push(m); }, close() {} });
  assert.equal(f.action(f.guest, command), null); f.advance(110); const horse = g.units(2).find(u => u.kind === 'horse')!; assert.ok(horse); assert.equal(g.population(2), 3);
  assert.deepEqual(g.state.players[2].resources, { food: 200, wood: 100, gold: 100, stone: 200 }); assert.equal(f.action(f.guest, command), null);
  assert.equal(g.units(2).filter(u => u.kind === 'horse').length, 1); assert.equal(f.streams[0].received.state!.players[2].nomadOpening, undefined);
  const last = packets.filter(m => m.type === 'state').at(-1)!; if (last.type === 'state') assert.deepEqual(last.state.players[1].nomadOpening, { settled: true, horsePending: null });
  const town = g.buildings(2)[0]; assert.equal(f.action(f.guest, { type: 'command', id: 'nomad-delete-town', command: { type: 'delete', ids: [town.id] } }), null); f.advance(.2);
  g.state.players[2].resources.wood += 275;
  assert.equal(f.action(f.guest, { ...command, id: 'nomad-rebuild-town' }), null); f.advance(110); assert.equal(g.buildings(2)[0].progress, 1); assert.equal(g.units(2).filter(u => u.kind === 'horse').length, 1);
});

test('a Huns guest retains house-free capacity, paid Stable Tarkans and Elite research across authenticated retries and reconnects', () => {
  const f = setup(); assert.equal(f.action(f.guest, { type: 'civilization', civilization: 'huns' }), null);
  f.action(f.host, { type: 'settings', settings: { ...DEFAULT_ROOM_SETTINGS, populationLimit: 50 } }); const g = f.start(), p = g.state.players[2];
  assert.equal(p.resources.wood, 100); assert.equal(g.capacity(2), 50); assert.equal(g.buildings(2).some(b => b.kind === 'house'), false);
  g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9; g.state.units = []; g.state.buildings = []; g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2);
  g.addBuilding('townCenter', 1, 10, 10); g.addBuilding('townCenter', 2, 85, 85); g.completeResearch(2, 'castleAge'); p.resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
  const castle = g.addBuilding('castle', 2, 40, 40), stable = g.addBuilding('stable', 2, 48, 40); g.rebuildGrid();
  const marauders = { type: 'command', id: 'hun-marauders', command: { type: 'research', id: castle.id, kind: 'marauders' } };
  assert.match(f.action(f.host, marauders)!, /own living/); assert.equal(f.action(f.guest, marauders), null); assert.equal(f.action(f.guest, marauders), null); assert.equal(p.resources.wood, 9700); assert.equal(p.resources.gold, 9800);
  f.advance(5); f.streams[1].disconnect(); const messages: ServerMessage[] = []; let disconnect = f.service.connect(f.guest.code, f.guest.token, { send(m) { messages.push(m); }, close() {} });
  assert.equal(f.action(f.guest, marauders), null); assert.equal(castle.queue.length, 1);
  for (let i = 0; i < 500 && !p.techs.includes('marauders'); i++) f.advance(.1);
  const train = { type: 'command', id: 'hun-stable-one', command: { type: 'train', id: stable.id, kind: 'tarkan' } };
  assert.equal(f.action(f.guest, train), null); assert.equal(f.action(f.guest, train), null); for (let i = 0; i < 200 && !g.units(2).length; i++) f.advance(.1);
  assert.equal(g.units(2)[0].kind, 'tarkan'); g.completeResearch(2, 'imperialAge');
  const elite = { type: 'command', id: 'hun-elite', command: { type: 'research', id: castle.id, kind: 'eliteTarkan' } };
  assert.equal(f.action(f.guest, elite), null); assert.equal(f.action(f.guest, elite), null);
  for (let i = 0; i < 500 && castle.queue[0].elapsed < 40; i++) f.advance(.1);
  assert.equal(f.action(f.guest, { ...train, id: 'hun-stable-two' }), null); f.action(f.host, { type: 'pause', paused: true }); const queue = structuredClone(stable.queue);
  disconnect(); messages.length = 0; disconnect = f.service.connect(f.guest.code, f.guest.token, { send(m) { messages.push(m); }, close() {} });
  const snapshot = messages.find(m => m.type === 'state')!; if (snapshot.type === 'state') { assert.equal(snapshot.state.players[1].civilization, 'huns'); assert.deepEqual(snapshot.state.buildings.find(b => b.id === stable.id)!.queue, queue); }
  f.action(f.host, { type: 'pause', paused: false });
  for (let i = 0; i < 300 && (stable.queue.length || castle.queue.length); i++) f.advance(.1);
  assert.equal(g.units(2).filter(u => u.kind === 'eliteTarkan').length, 2); assert.deepEqual(p.resources, { food: 8880, wood: 9700, gold: 9180, stone: 10000 });
  assert.deepEqual(f.streams[0].received.state!.players[2].techs, []); assert.equal(g.capacity(2), 50); disconnect();
});

test('paid guest Atheism updates public objective time and enemy relic income without disclosing private research or charging retries', () => {
  const f = setup(); f.action(f.guest, { type: 'civilization', civilization: 'huns' }); f.action(f.host, { type: 'settings', settings: { ...DEFAULT_ROOM_SETTINGS, victory: 'standard' } }); const g = f.start(), p = g.state.players[2];
  g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9; g.state.units = []; g.state.buildings = []; g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2);
  g.addBuilding('townCenter', 1, 10, 10); g.addBuilding('townCenter', 2, 85, 85); const castle = g.addBuilding('castle', 2, 40, 40), monastery = g.addBuilding('monastery', 1, 55, 55); g.addBuilding('wonder', 1, 60, 60);
  const id = g.state.nextId++; g.state.nodes.push({ entity: 'resource', id, kind: 'relic', resource: 'gold', x: 55, y: 55, amount: 0, variant: 0 }); monastery.relics.push(id); g.completeResearch(2, 'imperialAge'); p.resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 }; g.rebuildGrid();
  const command = { type: 'command', id: 'hun-atheism', command: { type: 'research', id: castle.id, kind: 'atheism' } }; assert.match(f.action(f.host, command)!, /own living/); assert.equal(f.action(f.guest, command), null); assert.equal(f.action(f.guest, command), null);
  f.advance(10); f.streams[1].disconnect(); const messages: ServerMessage[] = []; const disconnect = f.service.connect(f.guest.code, f.guest.token, { send(m) { messages.push(m); }, close() {} }); assert.equal(f.action(f.guest, command), null);
  castle.queue[0].elapsed = 59.9; g.state.victoryTimers[1].wonder = 999.8; f.advance(.3); assert.equal(g.state.status, 'playing'); assert.ok(p.techs.includes('atheism'));
  for (const stream of f.streams.slice(0, 1)) { const v = stream.received.state!; assert.equal(v.observedVictoryDuration, 1500); assert.equal(v.observedRelicGoldRate, .25); assert.deepEqual(v.players[2].techs, []); assert.deepEqual(v.players[2].resources, { food: 0, wood: 0, gold: 0, stone: 0 }); }
  const latest = messages.filter(m => m.type === 'state').at(-1)!; if (latest.type === 'state') { assert.equal(latest.state.observedVictoryDuration, 1500); assert.ok(latest.state.players[1].techs.includes('atheism')); }
  const before = g.state.players[1].resources.gold, time = g.state.time; f.advance(3); assert.ok(Math.abs(g.state.players[1].resources.gold - before - (g.state.time - time) * .25) < 1e-7);
  assert.equal(f.action(f.guest, command), null); assert.deepEqual(p.resources, { food: 9500, wood: 9700, gold: 10000, stone: 10000 }); disconnect();
});

test('guest naval research, charge and in-flight bursts survive reconnects and retries without duplicate purchases or explosions', () => {
  const f = setup(), g = f.start(), p = g.state.players[2]; g.aiEnabled = false;
  g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9; g.state.units = []; g.state.buildings = []; g.state.nodes = [];
  g.state.terrain.fill(2); g.state.fog.fill(2); g.state.opponentView.fog.fill(2); p.civilization = 'goths'; p.age = 4;
  p.resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
  g.addBuilding('townCenter', 1, 10, 10); g.addBuilding('townCenter', 2, 85, 85); const university = g.addBuilding('university', 2, 80, 80);
  const ship = g.addUnit('fireShip', 2, 40.5, 40.5), target = g.addUnit('fishingShip', 1, 42.5, 40.5); ship.stance = target.stance = 'noAttack'; g.rebuildGrid();
  const research = { type: 'command', id: 'siphons-paid-once', command: { type: 'research', id: university.id, kind: 'siphons' } };
  assert.match(f.action(f.host, research)!, /own living/); assert.equal(f.action(f.guest, research), null); assert.equal(f.action(f.guest, research), null);
  assert.equal(p.resources.gold, 9825); f.advance(5); f.streams[1].disconnect(); const packets: ServerMessage[] = [];
  let disconnect = f.service.connect(f.guest.code, f.guest.token, { send(m) { packets.push(m); }, close() {} });
  assert.equal(f.action(f.guest, research), null); assert.equal(university.queue.length, 1);
  for (let i = 0; i < 600 && !p.techs.includes('siphons'); i++) f.advance(.1);
  assert.equal(ship.charge, 1);
  const inc = { type: 'command', id: 'incendiaries-paid-once', command: { type: 'research', id: university.id, kind: 'incendiaries' } };
  assert.equal(f.action(f.guest, inc), null); assert.equal(f.action(f.guest, inc), null);
  for (let i = 0; i < 600 && !p.techs.includes('incendiaries'); i++) f.advance(.1);
  assert.ok(p.techs.includes('incendiaries')); assert.deepEqual(p.resources, { food: 9700, wood: 10000, gold: 9500, stone: 10000 });
  const attack = { type: 'command', id: 'fire-burst-once', command: { type: 'command', ids: [ship.id], point: { x: target.x, y: target.y }, target: target.id } };
  assert.equal(f.action(f.guest, attack), null); f.advance(.1); assert.equal(g.state.projectiles.length, 1);
  f.action(f.host, { type: 'pause', paused: true }); const before = structuredClone(g.state.projectiles), charge = ship.charge;
  disconnect(); packets.length = 0; disconnect = f.service.connect(f.guest.code, f.guest.token, { send(m) { packets.push(m); }, close() {} });
  const snapshot = packets.find(m => m.type === 'state')!;
  if (snapshot.type === 'state') { assert.equal(snapshot.state.units.find(u => u.id === ship.id)!.charge, charge); assert.equal(snapshot.state.projectiles.length, 1); assert.equal(snapshot.state.players[1].resources.gold, 9500); }
  assert.equal(f.streams[0].received.state!.units.find(u => u.id === ship.id)!.charge, undefined); f.advance(1); assert.deepEqual(g.state.projectiles, before);
  f.action(f.host, { type: 'pause', paused: false }); assert.equal(f.action(f.guest, attack), null);
  f.action(f.guest, { type: 'command', id: 'stop-fire-after-launch', command: { type: 'stop', ids: [ship.id] } }); f.advance(1);
  assert.equal(g.state.projectiles.length, 0); assert.equal(target.hp, 47);
  const remove = { type: 'command', id: 'sink-once', command: { type: 'delete', ids: [ship.id] } };
  assert.equal(f.action(f.guest, remove), null); assert.equal(target.hp, 38); assert.equal(f.action(f.guest, remove), null); f.advance(.1);
  assert.equal(target.hp, 38); assert.equal(g.units(2).length, 0); assert.equal(p.resources.gold, 9500);
});

test('a guest Town Bell preserves private work bookmarks across reconnects and deduplicates both recall and return commands', () => {
  const f = setup(), g = f.start(), p = g.state.players[2]; g.aiEnabled = false;
  g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
  g.state.units = []; g.state.buildings = []; g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2);
  const town = g.addBuilding('townCenter', 2, 40, 40); g.addBuilding('townCenter', 1, 85, 80);
  const tree = { entity: 'resource' as const, id: g.state.nextId++, kind: 'tree' as const, resource: 'wood' as const, x: 48.5, y: 40.5, amount: 1000, variant: 0 };
  g.state.nodes.push(tree); const u = g.addUnit('villager', 2, 47.5, 40.5); u.carrying = 3; u.carryKind = 'wood'; u.stance = 'noAttack'; p.resources.wood = 1000;
  g.rebuildGrid(); g.setOrder(u, { type: 'gather', target: tree.id }); g.setOrder(u, { type: 'move', x: 65, y: 55 }, true);
  const original = structuredClone(u.order), queued = structuredClone(u.orders);
  const ring = { type: 'command', id: 'bell-recall-once', command: { type: 'townBell', id: town.id } };
  assert.match(f.action(f.host, ring)!, /own living/); assert.equal(f.action(f.guest, ring), null); assert.equal(f.action(f.guest, ring), null); assert.equal(town.bellRinging, true); f.advance(.2);
  const hostView = f.streams[0].received.state!; assert.equal(hostView.units.find(v => v.id === u.id)!.shelter, undefined); assert.equal(hostView.buildings.find(b => b.id === town.id)!.bellRinging, undefined);
  f.streams[1].disconnect(); const packets: ServerMessage[] = []; f.service.connect(f.guest.code, f.guest.token, { send(m) { packets.push(m); }, close() {} });
  assert.equal(f.action(f.guest, ring), null); assert.equal(town.bellRinging, true);
  for (let i = 0; i < 600 && !u.garrisonedIn; i++) f.advance(.1);
  assert.equal(u.garrisonedIn, town.id); assert.equal(p.resources.wood, 1003); assert.deepEqual(u.shelter!.order, original); assert.deepEqual(u.shelter!.orders, queued);
  const back = { type: 'command', id: 'bell-return-once', command: { type: 'townBell', id: town.id } };
  assert.equal(f.action(f.host, { type: 'pause', paused: true }), null); assert.throws(() => f.action(f.guest, back), /paused/i); assert.equal(town.bellRinging, true);
  assert.equal(f.action(f.guest, { type: 'pause', paused: false }), null);
  assert.equal(f.action(f.guest, back), null); assert.equal(f.action(f.guest, back), null); assert.equal(town.bellRinging, false); assert.equal(u.garrisonedIn, null); assert.equal(u.shelter, undefined);
  assert.deepEqual(u.order, original); assert.deepEqual(u.orders, queued);
  for (let i = 0; i < 1200 && p.resources.wood < 1013; i++) f.advance(.1);
  assert.equal(p.resources.wood, 1013); assert.deepEqual(u.order, queued[0]); assert.deepEqual(u.orders, []);
  const last = packets.filter(m => m.type === 'state').at(-1)!;
  if (last.type === 'state') { assert.equal(last.state.players[1].resources.wood, 1013); assert.equal(last.state.buildings.find(b => b.id === town.id)!.bellRinging, false); }
});

test('guest trade recovery retains cargo through endpoint deletion and reconnects without duplicate gold or private-route leaks', () => {
  for (const kind of ['tradeCart', 'tradeCog'] as const) {
    const f = setup(), g = f.start(), p = g.state.players[2], water = kind === 'tradeCog', building = water ? 'dock' : 'market', offset = water ? .5 : 0;
    g.aiEnabled = false; g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
    g.state.units = []; g.state.nodes = []; g.state.terrain.fill(water ? 2 : 0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2);
    p.resources.gold = 1000; p.gathered.gold = 0;
    const home = g.addBuilding(building, 2, 12 + offset, 32 + offset), partner = g.addBuilding(building, 1, 72 + offset, 32 + offset), u = g.addUnit(kind, 2, 16.5, 32.5);
    u.stance = 'noAttack'; g.rebuildGrid();
    const route = { type: 'command', id: 'trade-route-once', command: { type: 'command', ids: [u.id], point: { x: partner.x, y: partner.y }, target: partner.id } };
    assert.match(f.action(f.host, route)!, /own living/); assert.equal(f.action(f.guest, route), null); assert.equal(f.action(f.guest, route), null);
    for (let i = 0; i < 1800 && !(u.order.type === 'trade' && u.order.loaded > 0); i++) f.advance(.1);
    assert.equal(u.order.type, 'trade'); const earned = u.order.type === 'trade' ? u.order.loaded : 0; assert.ok(earned > 0);
    const remove = { type: 'command', id: 'trade-partner-deleted', command: { type: 'delete', ids: [partner.id] } };
    assert.match(f.action(f.guest, remove)!, /own living/); assert.equal(f.action(f.host, remove), null); f.advance(.2);
    assert.equal(p.resources.gold, 1000); assert.equal(u.order.type === 'trade' && u.order.loaded, earned);
    f.streams[1].disconnect(); const packets: ServerMessage[] = [];
    f.service.connect(f.guest.code, f.guest.token, { send(m) { packets.push(m); }, close() {} });
    assert.equal(f.action(f.guest, route), null); // A retried accepted command cannot restart the obsolete route.
    const returning = packets.filter(m => m.type === 'state').at(-1)!;
    if (returning.type === 'state') assert.equal(returning.state.units.find(v => v.id === u.id)?.order.type, 'trade');
    const enemyUnit = f.streams[0].received.state!.units.find(v => v.id === u.id)!;
    assert.deepEqual(enemyUnit.order, { type: 'idle' }); assert.deepEqual(enemyUnit.orders, []);
    assert.deepEqual(f.streams[0].received.state!.players[2].resources, { food: 0, wood: 0, gold: 0, stone: 0 });
    for (let i = 0; i < 1800 && u.order.type !== 'idle'; i++) f.advance(.1);
    assert.equal(u.order.type, 'idle'); assert.ok(Math.hypot(u.x - home.x, u.y - home.y) < 5);
    assert.equal(p.resources.gold, 1000 + earned); assert.equal(p.gathered.gold, earned);
    assert.equal(f.action(f.guest, route), null); f.advance(5); assert.equal(p.resources.gold, 1000 + earned);
    const final = packets.filter(m => m.type === 'state').at(-1)!;
    if (final.type === 'state') assert.equal(final.state.players[1].resources.gold, 1000 + earned);
  }
});

test('a Teuton guest buys unique research once, reconnects mid-upgrade and retains its native production and private bonuses',()=>{
 const f=setup();assert.equal(f.action(f.guest,{type:'civilization',civilization:'teutons'}),null);const g=f.start(),p=g.state.players[2];g.aiEnabled=false;g.state.ai.nextThink=g.state.ai.nextRaid=1e9;g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);g.state.fogTimer=1e9;
 g.completeResearch(2,'imperialAge');p.resources={food:10000,wood:10000,gold:10000,stone:10000};const castle=g.addBuilding('castle',2,42,42),u=g.addUnit('teutonicKnight',2,45,42);u.hp=70;u.stance='noAttack';g.rebuildGrid();
 const research={type:'command',id:'teuton-elite-once',command:{type:'research',id:castle.id,kind:'eliteTeutonicKnight'}};assert.match(f.action(f.host,research)!,/own living/);assert.equal(f.action(f.guest,research),null);assert.equal(f.action(f.guest,research),null);f.advance(20);
 f.streams[1].disconnect();const packets:ServerMessage[]=[];f.service.connect(f.guest.code,f.guest.token,{send(m){packets.push(m);},close(){}});assert.equal(f.action(f.guest,research),null);f.advance(30);
 assert.equal(u.kind,'eliteTeutonicKnight');assert.equal(u.hp,90);const train={type:'command',id:'teuton-train-once',command:{type:'train',id:castle.id,kind:'teutonicKnight'}};assert.equal(f.action(f.guest,train),null);assert.equal(f.action(f.guest,train),null);f.advance(12);assert.equal(g.units(2).filter(x=>x.kind==='eliteTeutonicKnight').length,2);
 assert.deepEqual(p.resources,{food:8965,wood:10000,gold:9470,stone:10000});const view=packets.filter(m=>m.type==='state').at(-1)!;if(view.type==='state'){assert.equal(view.state.players[1].civilization,'teutons');assert.ok(view.state.players[1].techs.includes('eliteTeutonicKnight'));assert.ok(view.state.players[1].techs.includes('herbalMedicine'));assert.equal(view.state.units.find(x=>x.id===u.id)!.owner,1);}
 assert.deepEqual(f.streams[0].received.state!.players[2].resources,{food:0,wood:0,gold:0,stone:0});assert.deepEqual(f.streams[0].received.state!.players[2].techs,[]);
});

test('guest Spies quotes hidden villagers, charges a paid queue once and retains shared sight with private economies after reconnect',()=>{
 const f=setup(),g=f.start(),p=g.state.players[2];g.aiEnabled=false;p.age=4;p.resources.gold=5000;const castle=g.addBuilding('castle',2,72,40);g.rebuildGrid();g.updateFog();f.advance(.2);
 const before=f.streams[1].received.state!;assert.equal(before.observedIntelligence?.spiesGold,600);assert.equal(before.units.some(u=>u.owner===2),false);
 const research={type:'command',id:'spies-once',command:{type:'research',id:castle.id,kind:'spies',owner:1}};assert.equal(f.action(f.guest,research),null);assert.equal(f.action(f.guest,research),null);assert.equal(p.resources.gold,4400);f.advance(1);assert.ok(p.techs.includes('spies'));
 const seen=f.streams[1].received.state!;assert.ok(seen.units.some(u=>u.owner===2));assert.deepEqual(seen.players[2].resources,{food:0,wood:0,gold:0,stone:0});assert.deepEqual(seen.players[2].research,[]);assert.deepEqual(seen.opponentView.fog,new Array(g.state.size**2).fill(0));
 f.streams[1].disconnect();const packets:ServerMessage[]=[];f.service.connect(f.guest.code,f.guest.token,{send(m){packets.push(m);},close(){}});assert.equal(f.action(f.guest,research),null);f.advance(.2);assert.equal(p.resources.gold,4400);const last=packets.filter(m=>m.type==='state').at(-1)!;if(last.type==='state'){assert.ok(last.state.players[1].techs.includes('spies'));assert.ok(last.state.buildings.some(b=>b.owner===2));}
});

test('guest Treason charges once per command and reconnects with its own expiring King signal while the host sees no private timer',()=>{
 const f=setup();assert.equal(f.action(f.host,{type:'settings',settings:{...DEFAULT_ROOM_SETTINGS,mode:'regicide'}}),null);const g=f.start(),p=g.state.players[2],castle=g.buildings(2).find(b=>b.kind==='castle')!;p.resources.gold=1000;g.aiEnabled=false;g.updateFog();
 const signal={type:'command',id:'treason-once',command:{type:'treason',id:castle.id,owner:1}};assert.equal(f.action(f.host,signal),'You can only command your own living units and buildings.');assert.equal(f.action(f.guest,signal),null);assert.equal(f.action(f.guest,signal),null);assert.equal(p.resources.gold,600);f.advance(3);
 const view=f.streams[1].received.state!;assert.equal(view.observedIntelligence?.kingSignals.length,1);assert.ok(!view.units.some(u=>u.owner===2&&u.kind==='king'));assert.equal(f.streams[0].received.state!.players[2].treasonUntil,0);assert.deepEqual(f.streams[0].received.state!.observedIntelligence?.kingSignals,[]);
 const pausedTime=g.state.time,pausedExpiry=p.treasonUntil;assert.equal(f.action(f.host,{type:'pause',paused:true}),null);f.advance(12);assert.equal(g.state.time,pausedTime);assert.equal(p.treasonUntil,pausedExpiry);assert.equal(f.streams[1].received.state!.observedIntelligence?.kingSignals.length,1);assert.equal(p.resources.gold,600);assert.equal(f.action(f.guest,{type:'pause',paused:false}),null);
 const expiry=p.treasonUntil;f.streams[1].disconnect();const packets:ServerMessage[]=[];f.service.connect(f.guest.code,f.guest.token,{send(m){packets.push(m);},close(){}});assert.equal(f.action(f.guest,signal),null);assert.equal(p.treasonUntil,expiry);f.advance(4);const last=packets.filter(m=>m.type==='state').at(-1)!;if(last.type==='state'){assert.deepEqual(last.state.observedIntelligence?.kingSignals,[]);assert.equal(last.state.players[1].resources.gold,600);}
});

test('tribute charges the authenticated guest once, respects paid research and reconnects without exposing the rival stockpile',()=>{
  const f=setup(),g=f.start(),p=g.state.players[2],host=g.state.players[1];g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);
  p.age=4;p.resources={food:2000,wood:2000,gold:2000,stone:2000};host.resources={food:1000,wood:1000,gold:1000,stone:1000};const market=g.addBuilding('market',2,50,40);g.rebuildGrid();
  const gift={type:'command',id:'tribute-food',command:{type:'tribute',resource:'food',amount:500,owner:1}};
  assert.equal(f.action(f.guest,gift),null);assert.equal(f.action(f.guest,gift),null);assert.equal(p.resources.food,1350);assert.equal(host.resources.food,1500);
  assert.equal(f.action(f.host,{...gift,id:'no-host-market'}),'Build a market first.');
  const coinage={type:'command',id:'tribute-coinage',command:{type:'research',id:market.id,kind:'coinage'}};
  assert.equal(f.action(f.guest,coinage),null);assert.equal(f.action(f.guest,coinage),null);assert.equal(p.resources.food,1150);assert.equal(p.resources.gold,1900);f.advance(42);assert.ok(p.techs.includes('coinage'));
  assert.equal(f.action(f.guest,{type:'command',id:'tribute-wood',command:{type:'tribute',resource:'wood',amount:500}}),null);assert.equal(p.resources.wood,1400);assert.equal(host.resources.wood,1500);
  const banking={type:'command',id:'tribute-banking',command:{type:'research',id:market.id,kind:'banking'}};assert.equal(f.action(f.guest,banking),null);f.advance(42);assert.ok(p.techs.includes('banking'));assert.equal(p.resources.food,850);assert.equal(p.resources.gold,1700);
  const gold={type:'command',id:'tribute-gold',command:{type:'tribute',resource:'gold',amount:500}};assert.equal(f.action(f.guest,gold),null);assert.equal(p.resources.gold,1200);assert.equal(host.resources.gold,1500);
  f.streams[1].disconnect();const packets:ServerMessage[]=[];f.service.connect(f.guest.code,f.guest.token,{send(m){packets.push(m);},close(){}});assert.equal(f.action(f.guest,gold),null);f.advance(.2);assert.equal(p.resources.gold,1200);assert.equal(host.resources.gold,1500);
  const guestView=packets.filter(m=>m.type==='state').at(-1)!;assert.equal(guestView.type,'state');if(guestView.type==='state'){assert.deepEqual(guestView.state.players[1].resources,p.resources);assert.ok(guestView.state.players[1].techs.includes('banking'));assert.deepEqual(guestView.state.players[2].resources,{food:0,wood:0,gold:0,stone:0});}
  assert.deepEqual(f.streams[0].received.state!.players[1].resources,host.resources);assert.deepEqual(f.streams[0].received.state!.players[2].techs,[]);
});

test('a Japanese guest researches Imperial attack technologies once and retains them across reconnects',()=>{
  const f=setup();assert.equal(f.action(f.guest,{type:'civilization',civilization:'japanese'}),null);const g=f.start(),p=g.state.players[2];p.age=4;p.resources={food:10000,wood:10000,gold:10000,stone:10000};g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);
  const range=g.addBuilding('archery',2,30.5,30.5),university=g.addBuilding('university',2,36.5,30.5);g.addUnit('cavalryArcher',2,40,40);g.addBuilding('tower',2,40.5,30.5);g.rebuildGrid();g.updateFog();
  for(const [id,kind] of [[range.id,'parthianTactics'],[university.id,'arrowslits']] as const){const command={type:'command',id:'imperial-'+kind,command:{type:'research',id,kind}};assert.equal(f.action(f.guest,command),null);assert.equal(f.action(f.guest,command),null);assert.match(f.action(f.host,{...command,id:'foreign-'+kind})!,/own living/);}
  assert.deepEqual(p.resources,{food:9550,wood:9750,gold:9750,stone:10000});f.advance(15);assert.ok(p.techs.includes('arrowslits'));assert.ok(!p.techs.includes('parthianTactics'));
  f.streams[1].disconnect();const packets:ServerMessage[]=[];f.service.connect(f.guest.code,f.guest.token,{send(m){packets.push(m);},close(){}});f.advance(24);
  assert.equal(p.techs.filter(t=>t==='arrowslits').length,1);assert.equal(p.techs.filter(t=>t==='parthianTactics').length,1);const latest=packets.filter(m=>m.type==='state').at(-1)!;assert.equal(latest.type,'state');if(latest.type==='state'){assert.ok(latest.state.players[1].techs.includes('parthianTactics'));assert.deepEqual(latest.state.players[1].resources,p.resources);}
});

test('a Byzantine guest trains and upgrades Guards once, earns combat income, and reconnects with the same private stockpile',()=>{
  const f=setup();assert.equal(f.action(f.guest,{type:'civilization',civilization:'byzantines'}),null);
  const g=f.start(),p=g.state.players[2];p.age=4;p.resources={food:10000,wood:10000,gold:10000,stone:10000};g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);
  const b=g.addBuilding('barracks',2,30.5,30.5),u=g.addUnit('varangianGuard',2,40,40),e=g.addUnit('knight',1,40.7,40);u.stance=e.stance='noAttack';g.rebuildGrid();g.updateFog();
  const train={type:'command',id:'guard-train',command:{type:'train',id:b.id,kind:'varangianGuard'}};
  assert.equal(f.action(f.guest,train),null);assert.equal(f.action(f.guest,train),null);assert.equal(b.queue.length,1);assert.equal(p.resources.gold,9955);
  assert.match(f.action(f.host,{...train,id:'foreign-guard'})!,/own living/);
  const elite={type:'command',id:'guard-elite',command:{type:'research',id:b.id,kind:'eliteVarangianGuard'}};
  assert.equal(f.action(f.guest,elite),null);assert.equal(f.action(f.guest,elite),null);assert.equal(p.resources.gold,9480);f.advance(48);assert.equal(u.kind,'eliteVarangianGuard');
  const attack={type:'command',id:'guard-attack',command:{type:'command',ids:[u.id],point:{x:e.x,y:e.y},target:e.id}};
  assert.equal(f.action(f.guest,attack),null);assert.equal(f.action(f.guest,attack),null);f.advance(.5);assert.ok(p.resources.gold>9480);assert.ok(e.hp<e.maxHp);
  const before=p.resources.gold;f.streams[1].disconnect();const packets:ServerMessage[]=[];f.service.connect(f.guest.code,f.guest.token,{send(m){packets.push(m);},close(){}});
  assert.equal(f.action(f.guest,attack),null);assert.equal(p.resources.gold,before);f.advance(.2);
  const latest=packets.filter(m=>m.type==='state').at(-1)!;assert.equal(latest.type,'state');if(latest.type==='state'){assert.equal(latest.state.players[1].resources.gold,p.resources.gold);assert.equal(latest.state.units.find(v=>v.id===u.id)!.kind,'eliteVarangianGuard');}
});

test('a guest trains, boards and crosses a wall with a Siege Tower; retries and reconnects preserve private cargo',()=>{
  const f=setup(),g=f.start(),p=g.state.players[2];g.state.nodes=[];g.state.units=[];g.state.terrain.fill(0);p.age=3;p.resources={food:10000,wood:10000,gold:10000,stone:10000};
  const workshop=g.addBuilding('siegeWorkshop',2,30,34),tower=g.addUnit('siegeTower',2,36.5,40.5),passenger=g.addUnit('archer',2,35.5,40.5),wall=g.addBuilding('wall',1,40.5,40.5);
  passenger.stance='noAttack';g.addBuilding('outpost',1,36.5,44.5);g.addBuilding('outpost',2,43.5,44.5);g.rebuildGrid();g.updateFog();
  const train={type:'command',id:'guest-tower',command:{type:'train',id:workshop.id,kind:'siegeTower'}};
  assert.equal(f.action(f.guest,train),null);assert.equal(f.action(f.guest,train),null);assert.equal(workshop.queue.length,1);assert.equal(p.resources.wood,9900);assert.equal(p.resources.gold,9880);
  assert.match(f.action(f.host,{...train,id:'foreign-tower'})!,/own living/);
  const board={type:'command',id:'board-tower',command:{type:'command',ids:[passenger.id],point:{x:tower.x,y:tower.y},target:tower.id}};
  assert.equal(f.action(f.guest,board),null);assert.equal(f.action(f.guest,board),null);f.advance(.2);assert.deepEqual(tower.cargo,[passenger.id]);
  const rival=f.streams[0].received.state!;assert.deepEqual(rival.units.find(u=>u.id===tower.id)!.cargo,[]);assert.ok(!rival.units.some(u=>u.id===passenger.id));
  const cross={type:'command',id:'cross-wall',command:{type:'command',ids:[tower.id],point:{x:wall.x,y:wall.y},target:wall.id}};
  assert.equal(f.action(f.guest,cross),null);f.advance(.5);assert.equal(tower.order.type,'unload');
  f.streams[1].disconnect();const packets:ServerMessage[]=[];f.service.connect(f.guest.code,f.guest.token,{send(m){packets.push(m);},close(){}});
  assert.equal(f.action(f.guest,cross),null);f.advance(5);assert.equal(passenger.garrisonedIn,null);assert.ok(passenger.x>41);assert.ok(tower.x<40);assert.equal(tower.cargo.length,0);
  const shown=packets.filter(m=>m.type==='state').at(-1)!;assert.equal(shown.type,'state');if(shown.type==='state')assert.equal(shown.state.units.find(u=>u.id===passenger.id)!.owner,1);
  f.advance(22);assert.equal(g.units(2).filter(u=>u.kind==='siegeTower').length,2);assert.equal(workshop.queue.length,0);
});

test('a Goth guest unlocks Barracks Huskarls through authoritative paid research and retries charge once', () => {
  const f = setup(); assert.equal(f.action(f.guest, { type: 'civilization', civilization: 'goths' }), null);
  const g = f.start(), p = g.state.players[2]; p.age = 3;
  p.resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
  g.state.nodes = []; g.state.terrain.fill(0);
  const castle = g.addBuilding('castle', 2, 50, 50), barracks = g.addBuilding('barracks', 2, 57, 50); g.rebuildGrid();
  const train = { type: 'command', id: 'goth-locked', command: { type: 'train', id: barracks.id, kind: 'huskarl' } };
  assert.equal(f.action(f.guest, train), 'Requires Anarchy.');
  const research = { type: 'command', id: 'goth-anarchy', command: { type: 'research', id: castle.id, kind: 'anarchy' } };
  assert.equal(f.action(f.guest, research), null); assert.equal(f.action(f.guest, research), null);
  assert.equal(p.resources.food, 9550); assert.equal(p.resources.gold, 9750); assert.equal(castle.queue.length, 1);
  f.advance(24); assert.ok(p.techs.includes('anarchy'));
  const unlocked = { ...train, id: 'goth-unlocked' }; assert.equal(f.action(f.guest, unlocked), null); assert.equal(f.action(f.guest, unlocked), null);
  assert.equal(barracks.queue.length, 1); assert.equal(p.resources.food, 9494); assert.equal(p.resources.gold, 9724);
  assert.match(f.action(f.host, { ...train, id: 'foreign-huskarl' })!, /own living/);
  f.advance(7); assert.ok(g.units(2).some(u => u.kind === 'huskarl'));
  const view = f.streams[1].received.state!;
  assert.equal(view.players[1].civilization, 'goths'); assert.ok(view.players[1].techs.includes('anarchy'));
  assert.ok(view.units.some(u => u.kind === 'huskarl' && u.owner === 1));
});

test('a Goth guest builds a palisade gate and retries never duplicate the price or lock toggle',()=>{
 const f=setup();f.action(f.guest,{type:'civilization',civilization:'goths'});const g=f.start(),p=g.state.players[2];
 g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);p.resources={food:1000,wood:1000,gold:1000,stone:1000};
 const v=g.addUnit('villager',2,38.5,40.5);g.rebuildGrid();g.updateFog();
 const place={type:'command',id:'wooden-gate',command:{type:'place',kind:'palisadeGate',point:{x:40,y:40},ids:[v.id]}};
 assert.equal(f.action(f.guest,place),null);assert.equal(f.action(f.guest,place),null);assert.equal(p.resources.wood,970);
 const gates=g.buildings(2).filter(b=>b.kind==='palisadeGate');assert.equal(gates.length,1);const gate=gates[0];f.advance(18);assert.equal(gate.progress,1);
 const lock={type:'command',id:'lock-wooden-gate',command:{type:'gate',id:gate.id}};
 assert.equal(f.action(f.guest,lock),null);assert.equal(f.action(f.guest,lock),null);assert.equal(gate.gateLocked,true);
 assert.match(f.action(f.host,{...lock,id:'foreign-wooden-gate'})!,/own living/);f.advance(.2);
 const shown=f.streams[1].received.state!.buildings.find(b=>b.id===gate.id)!;assert.equal(shown.owner,1);assert.equal(shown.kind,'palisadeGate');assert.equal(shown.gateLocked,true);
 assert.equal(f.action(f.guest,{...lock,id:'unlock-wooden-gate'}),null);assert.equal(gate.gateLocked,false);
});

test('room codes, secret seats, host settings and readiness guard the same authoritative opening', () => {
  const f = setup(), room = f.service.get(f.host.code);
  assert.match(f.host.code, /^[A-Z2-9]{6}$/); assert.notEqual(f.host.token, f.guest.token); assert.equal(f.host.token.length, 32);
  assert.throws(() => f.service.join(f.host.code, 'Third', 'britons'), /full/);
  assert.throws(() => f.service.authenticate(f.host.code, f.guest.token.slice(1)), /valid/);
  assert.equal(JSON.stringify(f.service.info(room)).includes(f.host.token), false);
  assert.throws(() => f.action(f.guest, { type: 'settings', settings: DEFAULT_ROOM_SETTINGS }), /host/);
  assert.throws(() => f.action(f.guest, { type: 'start' }), /host/);
  assert.throws(() => f.action(f.host, { type: 'start' }), /ready/);
  f.action(f.host, { type: 'ready', ready: true }); f.action(f.guest, { type: 'ready', ready: true });
  f.action(f.guest, { type: 'civilization', civilization: 'spanish' }); assert.ok(room.seats.every(s => !s!.ready));
  f.action(f.host, { type: 'settings', settings: { ...DEFAULT_ROOM_SETTINGS, map: 'coastal', populationLimit: 75 } });
  const game = f.start(); assert.equal(game.aiEnabled, false); assert.equal(game.state.options.start, 'standard');
  assert.equal(game.state.options.map, 'coastal'); assert.equal(game.state.options.populationLimit, 75); assert.equal(game.state.players[2].civilization, 'spanish');
  assert.throws(() => f.action(f.host, { type: 'settings', settings: DEFAULT_ROOM_SETTINGS }), /locked/);
  f.advance(2); assert.ok(Math.abs(game.state.time - 3.4) < .001); assert.ok(game.units(2).every(u => u.order.type === 'idle'));
  const [a, b] = f.streams.map(s => s.received.state!);
  assert.equal(a.time, b.time); assert.equal(a.players[1].civilization, 'britons'); assert.equal(b.players[1].civilization, 'spanish');
  assert.deepEqual(a.units.filter(u => u.owner === 2), []); assert.deepEqual(b.units.filter(u => u.owner === 2), []);
  assert.equal(a.players[2].resources.food, 0); assert.equal(b.players[2].resources.food, 0);
  assert.deepEqual(b.units.filter(u => u.owner === 1).map(u => u.id), game.units(2).map(u => u.id));
});

test('a guest scout pushes neutral deer through authoritative commands without exposing the animal route', () => {
  const f = setup(), g = f.start(); g.state.units = []; g.state.nodes = []; g.state.terrain.fill(0);
  g.addBuilding('outpost', 2, 44.5, 45.5);
  const scout = g.addUnit('scout', 2, 36.5, 40.5); scout.stance = 'noAttack';
  const n = { entity: 'resource' as const, id: g.state.nextId++, kind: 'deer' as const, resource: 'food' as const, amount: 140, hp: 5, x: 40.5, y: 40.5, variant: 0, owner: 0 as const };
  g.state.nodes.push(n); g.rebuildGrid(); g.updateFog();
  const move = { type: 'command', id: 'push-deer', command: { type: 'command', ids: [scout.id], point: { x: 39.5, y: 40.5 } } };
  assert.match(f.action(f.host, { ...move, id: 'foreign-push' })!, /own living/);
  assert.equal(f.action(f.guest, move), null); assert.equal(f.action(f.guest, move), null); f.advance(6);
  assert.ok(n.x > 43); assert.equal(n.hp, 5); assert.equal(n.amount, 140); assert.equal(n.owner, 0);
  const view = f.streams[1].received.state!, shown = view.nodes.find(r => r.id === n.id)!;
  assert.ok(shown.x > 43); assert.equal(shown.deer, undefined); assert.equal(shown.destination, null); assert.equal(shown.target, null);
  const rejoined = { send(_m: ServerMessage) {}, close() {} }; f.service.connect(f.guest.code, f.guest.token, rejoined); f.advance(1);
  assert.ok(g.state.nodes.some(r => r.id === n.id && r.hp === 5));
});

test('a guest queues sheep routes once, reconnects, and keeps private waypoints out of the rival view', () => {
  const f = setup(), g = f.start(); g.state.units = []; g.state.nodes = []; g.state.terrain.fill(0);
  g.addBuilding('house', 2, 44, 41); g.addBuilding('outpost', 1, 41.5, 37.5);
  const n = { entity: 'resource' as const, id: g.state.nextId++, kind: 'sheep' as const, resource: 'food' as const, amount: 100, hp: 7, x: 40.5, y: 40.5, variant: 0, owner: 2 as const };
  g.state.nodes.push(n); g.rebuildGrid(); g.updateFog();
  const move = { type: 'command', id: 'herd-sheep', command: { type: 'command', ids: [n.id], point: { x: 47.5, y: 40.5 } } };
  const queue = { type: 'command', id: 'queue-sheep', command: { type: 'command', ids: [n.id], point: { x: 47.5, y: 44.5 }, queued: true } };
  assert.equal(f.action(f.guest, move), null); assert.equal(f.action(f.guest, queue), null); assert.equal(f.action(f.guest, queue), null);
  assert.match(f.action(f.host, { ...move, id: 'foreign-sheep' })!, /own living/); f.advance(2);
  const own = f.streams[1].received.state!.nodes.find(e => e.id === n.id)!, rival = f.streams[0].received.state!.nodes.find(e => e.id === n.id)!;
  assert.equal(own.owner, 1); assert.equal(own.herdQueue?.length, 1); assert.equal(own.animalRoute, undefined);
  assert.equal(rival.herdQueue, undefined); assert.equal(rival.animalRoute, undefined); assert.equal(rival.destination, null);
  let resumed: GameState | undefined;
  f.service.connect(f.guest.code, f.guest.token, { send(m) { if (m.type === 'state') resumed = m.state; }, close() {} }); f.advance(20);
  const shown = resumed!.nodes.find(e => e.id === n.id)!;
  assert.ok(Math.hypot(shown.x - 47.5, shown.y - 44.5) <= .151); assert.equal(shown.destination, null); assert.equal(shown.herdQueue, undefined); assert.equal(shown.amount, 100);
});

test('either human can pay for training, cancel, and issue orders; retries never charge twice', () => {
  const f = setup(), game = f.start(), a = game.buildings(1).find(b => b.kind === 'townCenter')!, b = game.buildings(2).find(b => b.kind === 'townCenter')!;
  const before = game.state.players[2].resources.food;
  const order = { type: 'command', id: 'guest-train-1', command: { type: 'train', id: b.id, kind: 'villager' } };
  assert.equal(f.action(f.guest, order), null); assert.equal(f.action(f.guest, order), null);
  assert.equal(b.queue.length, 1); assert.equal(game.state.players[2].resources.food, before - 50);
  assert.match(f.action(f.guest, { ...order, id: 'foreign', command: { ...order.command, id: a.id }, owner: 1 })!, /own living/);
  f.advance(1);
  assert.equal(f.action(f.guest, { type: 'command', id: 'cancel', command: { type: 'cancel', id: b.id, index: 0 } }), null);
  assert.equal(game.state.players[2].resources.food, before); assert.equal(b.queue.length, 0);
  assert.equal(f.action(f.guest, { ...order, id: 'guest-train-2' }), null);
  f.advance(15); assert.equal(game.units(2).filter(u => u.kind === 'villager').length, 4);
  assert.equal(game.state.players[2].resources.food, before - 50);
  const v = game.units(2).find(u => u.kind === 'villager')!, point = { x: v.x + 2, y: v.y + 1 };
  assert.equal(f.action(f.guest, { type: 'command', id: 'move', command: { type: 'command', ids: [v.id], point } }), null);
  assert.equal(v.order.type, 'move');
});

test('a housed guest queues once through retries and the authority resumes production after housing', () => {
  const f = setup(), game = f.start(), town = game.buildings(2).find(b => b.kind === 'townCenter')!;
  game.state.nodes = []; game.state.terrain.fill(0); game.addUnit('villager', 2, town.x + 4, town.y + 4); game.rebuildGrid();
  assert.equal(game.population(2), game.capacity(2)); const food = game.state.players[2].resources.food;
  const order = { type: 'command', id: 'housed-villager', command: { type: 'train', id: town.id, kind: 'villager' } };
  assert.equal(f.action(f.guest, order), null); assert.equal(f.action(f.guest, order), null);
  assert.equal(town.queue.length, 1); assert.equal(game.state.players[2].resources.food, food - 50); f.advance(2);
  assert.equal(town.queue[0].elapsed, 0);
  const view = f.streams[1].received.state!;
  assert.equal(view.buildings.find(b => b.id === town.id)!.queue[0].elapsed, 0); assert.equal(view.players[1].resources.food, food - 50);
  game.addBuilding('house', 2, town.x + 8, town.y + 8); game.rebuildGrid(); f.advance(15);
  assert.equal(game.population(2), 6); assert.equal(town.queue.length, 0); assert.equal(game.state.players[2].resources.food, food - 50);
  assert.equal(f.action(f.guest, order), null); assert.equal(town.queue.length, 0, 'late retry cannot create a second purchase');
});

test('a Celt guest trains its own Woad Raiders through the authority and receives the correct private view', () => {
  const f = setup(); f.action(f.guest, { type: 'civilization', civilization: 'celts' });
  const game = f.start(), p = game.state.players[2]; p.age = 3;
  const town = game.buildings(2).find(b => b.kind === 'townCenter')!;
  const castle = game.addBuilding('castle', 2, town.x + 7, town.y);
  game.state.nodes = []; game.state.terrain.fill(0); game.rebuildGrid();
  const food = p.resources.food, gold = p.resources.gold;
  assert.equal(f.action(f.guest, { type: 'command', id: 'woad', command: { type: 'train', id: castle.id, kind: 'woadRaider' } }), null);
  assert.match(f.action(f.host, { type: 'command', id: 'foreign-woad', command: { type: 'train', id: castle.id, kind: 'woadRaider' } })!, /own living/);
  f.advance(6.1);
  const unit = game.units(2).find(u => u.kind === 'woadRaider')!; assert.ok(unit);
  assert.equal(p.resources.food, food - 70); assert.equal(p.resources.gold, gold - 25);
  const guest = f.streams[1].received.state!, host = f.streams[0].received.state!;
  assert.equal(guest.players[1].civilization, 'celts'); assert.equal(guest.units.find(u => u.id === unit.id)?.owner, 1);
  assert.equal(host.units.some(u => u.id === unit.id), false, 'unseen enemy army remains hidden');
});

test('both human seats travel at simulation speed across waypoints and receive the authoritative positions', () => {
  const f = setup(), game = f.start(); game.state.units = []; game.state.nodes = []; game.state.terrain.fill(0); game.rebuildGrid();
  const units = [game.addUnit('villager', 1, 30.5, 30.5), game.addUnit('villager', 2, 30.5, 40.5)];
  for (const [i, seat] of [f.host, f.guest].entries()) assert.equal(f.action(seat, { type: 'command', id: 'march', command: { type: 'command', ids: [units[i].id], point: { x: 60.5, y: units[i].y } } }), null);
  f.advance(10);
  for (const [i, u] of units.entries()) {
    assert.ok(Math.abs(u.x - 30.5 - .8 * game.state.time) < 1e-7); assert.equal(u.y, i ? 40.5 : 30.5);
    assert.equal(f.streams[i].received.state!.units.find(v => v.id === u.id)?.x, u.x);
  }
});

test('shared pause and dropped streams freeze time; reconnect preserves queues, seat and fog', () => {
  const f = setup(), game = f.start(), town = game.buildings(2).find(b => b.kind === 'townCenter')!;
  f.action(f.guest, { type: 'command', id: 'train', command: { type: 'train', id: town.id, kind: 'villager' } });
  f.advance(1); const time = game.state.time, elapsed = town.queue[0].elapsed, fog = [...game.state.opponentView.fog];
  f.action(f.guest, { type: 'pause', paused: true }); f.advance(2); assert.equal(game.state.time, time);
  assert.throws(() => f.action(f.host, { type: 'command', id: 'stopped', command: { type: 'train', id: game.buildings(1)[0].id, kind: 'villager' } }), /paused/);
  f.action(f.host, { type: 'pause', paused: false }); f.streams[1].disconnect();
  assert.deepEqual(f.service.info(f.service.get(f.host.code)).waitingFor, ['Guest']); f.jump(60);
  assert.equal(game.state.time, time); assert.equal(town.queue[0].elapsed, elapsed);
  const packets: ServerMessage[] = [], disconnect = f.service.connect(f.guest.code, f.guest.token, { send(m) { packets.push(m); }, close() {} });
  const state = packets.find(m => m.type === 'state'); assert.equal(state?.type, 'state'); if (state?.type !== 'state') return;
  assert.deepEqual(state.state.fog, fog); assert.equal(state.state.buildings.find(b => b.id === town.id)!.queue[0].elapsed, elapsed);
  f.advance(.1); assert.ok(game.state.time > time && game.state.time < time + .3); disconnect();
});

test('a replacement stream cannot be disconnected by its old tab closing', () => {
  const f = setup(); f.start();
  const closeNew = f.service.connect(f.host.code, f.host.token, { send() {}, close() {} });
  assert.ok(f.streams[0].received.messages.includes('replaced')); assert.equal(f.streams[0].received.closeCount, 1);
  f.streams[0].disconnect(); assert.equal(f.service.info(f.service.get(f.host.code)).paused, false);
  f.advance(.2); assert.ok(f.service.get(f.host.code).game!.state.time > 0);
  closeNew(); assert.equal(f.service.info(f.service.get(f.host.code)).paused, true);
});

test('leaving and resigning produce opposite final results; lobby seats can be reopened', () => {
  const f = setup(); f.action(f.guest, { type: 'leave' }); assert.throws(() => f.service.authenticate(f.guest.code, f.guest.token), /valid/);
  const replacement = f.service.join(f.host.code, 'New rival', 'byzantines'); f.service.connect(replacement.code, replacement.token, { send() {}, close() {} });
  f.action(f.host, { type: 'ready', ready: true }); f.action(replacement, { type: 'ready', ready: true }); f.action(f.host, { type: 'start' });
  f.action(replacement, { type: 'leave' }); assert.equal(f.streams[0].received.state!.status, 'victory'); assert.equal(f.service.info(f.service.get(f.host.code)).winner, 1);
  const g = setup(); g.start(); g.action(g.host, { type: 'command', id: 'resign', command: { type: 'resign' } });
  assert.equal(g.streams[0].received.state!.status, 'defeat'); assert.equal(g.streams[1].received.state!.status, 'victory');
  const h = setup(); h.action(h.host, { type: 'leave' }); assert.equal(h.service.rooms.size, 0); assert.ok(h.streams[1].received.messages.includes('closed'));
});

test('room lifecycle, request limits and invalid options are bounded', () => {
  const f = setup();
  for (const patch of [{ mode: 'campaign' }, { map: 'unknown' }, { seed: NaN }, { populationLimit: 999 }, { victory: 'strongholds' }]) assert.throws(() => roomSettings({ ...DEFAULT_ROOM_SETTINGS, ...patch }), /Invalid/);
  assert.equal(roomSettings({ ...DEFAULT_ROOM_SETTINGS, mode: 'regicide', victory: 'standard' }).victory, 'conquest');
  for (const mode of ['deathMatch', 'regicide'] as const) { const r = setup(); r.action(r.host, { type: 'settings', settings: { ...DEFAULT_ROOM_SETTINGS, mode } }); assert.equal(r.start().state.options.mode, mode); }
  for (let i = 0; i < 30; i++) f.action(f.host, { type: 'ready', ready: true });
  assert.throws(() => f.action(f.host, { type: 'ready', ready: false }), /Too many/); f.advance(1); f.action(f.host, { type: 'ready', ready: false });
  f.streams.forEach(s => s.disconnect()); f.jump(599); assert.equal(f.service.rooms.size, 1); f.jump(1); assert.equal(f.service.rooms.size, 0);
  const service = new RoomService(() => 0); for (let i = 0; i < 32; i++) service.create('Player', 'franks');
  assert.throws(() => service.create('Overflow', 'franks'), /room limit/); service.close(); assert.equal(service.rooms.size, 0);
});

test('an Aztec guest receives its opening, trains Eagles once per command and publishes Jaguar kill damage to both seats', () => {
  const f = setup(); f.action(f.guest, { type: 'civilization', civilization: 'aztecs' });
  const g = f.start(), p = g.state.players[2]; assert.equal(p.resources.gold, 150);
  assert.equal(g.units(2).filter(u => u.kind === 'eagleScout').length, 1);
  g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.fogTimer = 1e9;
  p.resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 }; g.completeResearch(2, 'feudal');
  const b = g.addBuilding('barracks', 2, 50, 50); g.addBuilding('house', 2, 55, 55); g.rebuildGrid();
  const train = { type: 'command', id: 'aztec-eagle', command: { type: 'train', id: b.id, kind: 'eagleScout' } };
  assert.equal(f.action(f.guest, train), null); assert.equal(f.action(f.guest, train), null);
  assert.equal(b.queue.length, 1); assert.equal(b.queue[0].duration, 40); assert.equal(p.resources.gold, 9950); assert.equal(p.resources.food, 9980);
  assert.match(f.action(f.host, { ...train, id: 'foreign-eagle' })!, /own living/);
  const jag = g.addUnit('jaguarWarrior', 2, 42, 42), victim = g.addUnit('militia', 1, 42.4, 42); victim.hp = 1; victim.stance = 'noAttack';
  const attack = { type: 'command', id: 'aztec-jaguar-attack', command: { type: 'command', ids: [jag.id], point: { x: victim.x, y: victim.y }, target: victim.id } };
  assert.equal(f.action(f.guest, attack), null); f.advance(.3);
  assert.equal(jag.militaryKills, 1);
  const guest = f.streams[1].received.state!, host = f.streams[0].received.state!;
  assert.equal(guest.players[1].civilization, 'aztecs'); assert.equal(guest.units.find(u => u.id === jag.id)?.owner, 1);
  assert.equal(guest.units.find(u => u.id === jag.id)?.militaryKills, 1);
  assert.equal(host.units.find(u => u.id === jag.id)?.observedCombat?.attack, 16);
  assert.equal(host.players[2].resources.gold, 0);
});

test('a guest buys Heresy once and authoritative conversion kills its unit without granting it to the host', () => {
  const f = setup(), g = f.start(), p = g.state.players[2]; p.age = 3;
  p.resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
  g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.fogTimer = 1e9;
  const monastery = g.addBuilding('monastery', 2, 52, 50); g.rebuildGrid();
  const research = { type: 'command', id: 'guest-heresy', command: { type: 'research', id: monastery.id, kind: 'heresy' } };
  assert.equal(f.action(f.guest, research), null); assert.equal(f.action(f.guest, research), null);
  assert.equal(p.resources.gold, 9000); assert.equal(monastery.queue.length, 1); f.advance(36); assert.ok(p.techs.includes('heresy'));
  const monk = g.addUnit('monk', 1, 44, 44), target = g.addUnit('militia', 2, 48, 44); target.stance = 'noAttack';
  const cast = { type: 'command', id: 'host-convert-heresy', command: { type: 'command', ids: [monk.id], point: { x: target.x, y: target.y }, target: target.id } };
  assert.equal(f.action(f.host, cast), null); f.advance(7);
  assert.equal(target.owner, 2); assert.equal(g.get(target.id), undefined); assert.equal(p.lost, 1); assert.equal(g.state.players[1].kills, 1);
  assert.ok(monk.faith < 50); assert.ok(f.streams[1].received.state!.players[1].techs.includes('heresy'));
  for (const stream of f.streams) assert.ok(!stream.received.state!.units.some(u => u.id === target.id));
});

test('an Aztec guest captures a host Stable and trains one Xolotl despite a retried paid command', () => {
  const f=setup();assert.equal(f.action(f.guest,{type:'civilization',civilization:'aztecs'}),null);
  const g=f.start(),p=g.state.players[2];p.age=3;p.resources={food:10000,wood:10000,gold:10000,stone:10000};
  g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);g.state.fogTimer=1e9;
  const stable=g.addBuilding('stable',1,44.5,40.5),monk=g.addUnit('monk',2,40,40.5);g.addBuilding('house',2,36,35);g.rebuildGrid();g.completeResearch(2,'redemption');
  const train={type:'command',id:'guest-xolotl',command:{type:'train',id:stable.id,kind:'xolotlWarrior'}};
  assert.match(f.action(f.guest,{...train,id:'uncaptured-stable'})!,/own living/);
  assert.equal(f.action(f.guest,{type:'command',id:'capture-stable',command:{type:'command',ids:[monk.id],point:{x:stable.x,y:stable.y},target:stable.id}}),null);
  f.advance(15);assert.equal(stable.owner,2);
  assert.equal(f.action(f.guest,train),null);assert.equal(f.action(f.guest,train),null);assert.equal(stable.queue.length,1);
  assert.equal(p.resources.food,9940);assert.equal(p.resources.gold,9925);assert.match(f.action(f.host,{...train,id:'former-owner-train'})!,/own living/);
  f.advance(16);assert.equal(g.units(2).filter(u=>u.kind==='xolotlWarrior').length,1);
  assert.ok(f.streams[1].received.state!.units.some(u=>u.kind==='xolotlWarrior'&&u.owner===1));
});

test('an Aztec guest buys Heavy Warships and a Catapult once through retries, with private upgraded fleet snapshots', () => {
  const f=setup();assert.equal(f.action(f.guest,{type:'civilization',civilization:'aztecs'}),null);
  const g=f.start(),p=g.state.players[2];p.age=4;p.resources={food:10000,wood:10000,gold:10000,stone:10000};
  g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);g.state.fogTimer=1e9;
  for(let y=0;y<g.state.size;y++)for(let x=40;x<56;x++)g.state.terrain[y*g.state.size+x]=2;
  const dock=g.addBuilding('dock',2,39.5,40.5),researchDock=g.addBuilding('dock',2,39.5,50.5);
  g.addBuilding('house',2,34,40);g.addBuilding('house',2,34,45);g.completeResearch(2,'warGalley');
  const fire=g.addUnit('fireShip',2,47,43),hulk=g.addUnit('warHulk',2,49,46),galley=g.addUnit('warGalley',2,45,46);
  for(const u of [fire,hulk,galley])u.stance='noAttack';g.rebuildGrid();
  const research={type:'command',id:'guest-heavy-warships',command:{type:'research',id:researchDock.id,kind:'galleon'}};
  const train={type:'command',id:'guest-catapult',command:{type:'train',id:dock.id,kind:'catapultGalleon'}};
  for(const order of [research,train]){assert.equal(f.action(f.guest,order),null);assert.equal(f.action(f.guest,order),null);}
  assert.deepEqual(p.resources,{food:10000,wood:9375,gold:9585,stone:10000});assert.equal(dock.queue.length,1);assert.equal(researchDock.queue.length,1);
  assert.match(f.action(f.host,{...train,id:'foreign-catapult'})!,/own living/);f.advance(39);
  assert.equal(fire.kind,'fastFireShip');assert.equal(hulk.kind,'carrack');assert.equal(galley.kind,'warGalley');
  assert.equal(g.units(2).filter(u=>u.kind==='catapultGalleon').length,1);assert.ok(!g.units(2).some(u=>u.kind==='galleon'));
  assert.equal(f.action(f.guest,train),null);assert.equal(dock.queue.length,0);
  const view=f.streams[1].received.state!;assert.equal(view.players[1].civilization,'aztecs');assert.ok(view.players[1].techs.includes('galleon'));
  assert.ok(view.units.some(u=>u.kind==='catapultGalleon'&&u.owner===1));assert.equal(view.players[2].resources.gold,0);
});

test('a Japanese guest trains a Samurai once and its charged strike synchronizes without exposing enemy charge',()=>{
 const f=setup();assert.equal(f.action(f.guest,{type:'civilization',civilization:'japanese'}),null);
 const g=f.start(),p=g.state.players[2];p.age=3;p.resources={food:10000,wood:10000,gold:10000,stone:10000};
 g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);g.state.fogTimer=1e9;
 const castle=g.addBuilding('castle',2,52,50);g.addBuilding('house',2,46,50);g.rebuildGrid();
 const train={type:'command',id:'guest-samurai',command:{type:'train',id:castle.id,kind:'samurai'}};
 assert.equal(f.action(f.guest,train),null);assert.equal(f.action(f.guest,train),null);assert.equal(castle.queue.length,1);assert.equal(p.resources.food,9955);assert.equal(p.resources.gold,9970);
 assert.match(f.action(f.host,{...train,id:'foreign-samurai'})!,/own living/);f.advance(6);const u=g.units(2).find(u=>u.kind==='samurai')!;assert.ok(u);Object.assign(u,{x:40.5,y:40.5});
 const target=g.addUnit('jaguarWarrior',1,41,40.5);target.stance='noAttack';
 const attack={type:'command',id:'guest-charge',command:{type:'command',ids:[u.id],point:{x:target.x,y:target.y},target:target.id}};
 assert.equal(f.action(f.guest,attack),null);assert.equal(f.action(f.guest,attack),null);f.advance(.1);assert.equal(target.hp,45);assert.ok(u.charge!<.01);
 const guest=f.streams[1].received.state!,host=f.streams[0].received.state!;assert.equal(guest.players[1].civilization,'japanese');assert.equal(guest.units.find(x=>x.id===u.id)?.owner,1);
 assert.ok(guest.units.find(x=>x.id===u.id)!.charge!<.01);assert.equal(host.units.find(x=>x.id===u.id)?.charge,undefined);assert.equal(guest.units.filter(x=>x.kind==='samurai').length,1);
});

test('guest production storage charges once, keeps recruits private, survives shared pause/rejoin and releases through authenticated commands',()=>{
 const f=setup(),g=f.start(),p=g.state.players[2];g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);p.age=4;p.resources={food:1000,wood:1000,gold:1000,stone:1000};const b=g.addBuilding('barracks',2,40.5,40.5);g.addBuilding('outpost',1,44.5,40.5);g.rebuildGrid();g.updateFog();
 const hold={type:'command',id:'hold-recruits',command:{type:'command',ids:[b.id],point:{x:b.x,y:b.y},target:b.id,owner:1}};assert.match(f.action(f.host,hold)!,/own living/);assert.equal(f.action(f.guest,hold),null);assert.equal(f.action(f.guest,hold),null);assert.equal(b.rallyTarget,b.id);
 const train={type:'command',id:'train-held',command:{type:'train',id:b.id,kind:'militia'}};assert.equal(f.action(f.guest,train),null);assert.equal(f.action(f.guest,train),null);assert.equal(p.resources.food,950);assert.equal(p.resources.gold,980);f.advance(5);const progress=b.queue[0].elapsed;assert.equal(f.action(f.host,{type:'pause',paused:true}),null);f.advance(12);assert.equal(b.queue[0].elapsed,progress);assert.equal(f.action(f.guest,{type:'pause',paused:false}),null);f.advance(10);assert.equal(b.garrison.length,1);const id=b.garrison[0];
 const rival=f.streams[0].received.state!;assert.ok(!rival.units.some(u=>u.id===id));assert.deepEqual(rival.buildings.find(x=>x.id===b.id)!.garrison,[]);assert.equal(rival.buildings.find(x=>x.id===b.id)!.rallyTarget,null);
 f.streams[1].disconnect();const messages:ServerMessage[]=[];f.service.connect(f.guest.code,f.guest.token,{send(m){messages.push(m);},close(){}});assert.equal(f.action(f.guest,train),null);f.advance(.2);assert.equal(p.resources.food,950);assert.equal(b.garrison.length,1);const view=messages.filter(m=>m.type==='state').at(-1)!;if(view.type==='state'){assert.deepEqual(view.state.buildings.find(x=>x.id===b.id)!.garrison,[id]);assert.equal(view.state.units.find(u=>u.id===id)!.owner,1);}
 const release={type:'command',id:'release-held',command:{type:'ungarrison',id:b.id,owner:1}};assert.match(f.action(f.host,release)!,/own living/);assert.equal(f.action(f.guest,release),null);assert.equal(f.action(f.guest,release),null);f.advance(.2);assert.equal(b.garrison.length,0);assert.equal(g.units(2).filter(u=>u.kind==='militia').length,1);assert.equal(g.units(2).find(u=>u.id===id)!.garrisonedIn,null);assert.equal(p.resources.food,950);
});

test('selective release authenticates both occupant and host, deduplicates retries and preserves remaining occupants on rejoin',()=>{
 const f=setup(),g=f.start(),b=g.addBuilding('castle',2,40,40),units=[g.addUnit('militia',2,40,40),g.addUnit('militia',2,40,40)];
 for(const u of units){u.garrisonedIn=b.id;b.garrison.push(u.id);}g.addBuilding('outpost',1,44.5,40.5);g.rebuildGrid();g.updateFog();const resources={...g.state.players[2].resources};
 const release={type:'command',id:'release-one',command:{type:'ungarrison',id:b.id,unitId:units[1].id,owner:1}};
 assert.match(f.action(f.host,release)!,/own living/);assert.equal(f.action(f.guest,release),null);assert.equal(f.action(f.guest,release),null);assert.deepEqual(b.garrison,[units[0].id]);assert.equal(units[1].garrisonedIn,null);f.advance(.2);
 assert.ok(!f.streams[0].received.state!.units.some(u=>u.id===units[0].id));assert.deepEqual(f.streams[0].received.state!.buildings.find(x=>x.id===b.id)!.garrison,[]);
 f.streams[1].disconnect();const packets:ServerMessage[]=[];f.service.connect(f.guest.code,f.guest.token,{send(m){packets.push(m);},close(){}});assert.equal(f.action(f.guest,release),null);f.advance(.2);
 const view=packets.filter(m=>m.type==='state').at(-1)!;if(view.type==='state'){assert.deepEqual(view.state.buildings.find(x=>x.id===b.id)!.garrison,[units[0].id]);assert.equal(view.state.units.find(u=>u.id===units[0].id)!.owner,1);assert.equal(view.state.units.find(u=>u.id===units[1].id)!.garrisonedIn,null);}
 assert.deepEqual(g.state.players[2].resources,resources);assert.match(f.action(f.guest,{...release,id:'stale-release'})!,/no longer garrisoned/);assert.deepEqual(b.garrison,[units[0].id]);
});

test('a guest queues an individual shore landing once and reconnects with private passenger identity before unloading only that unit',()=>{
 const f=setup(),g=f.start();g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);g.state.fogTimer=1e9;
 for(let y=0;y<g.state.size;y++)for(let x=40;x<56;x++)g.state.terrain[y*g.state.size+x]=2;
 const ship=g.addUnit('transportShip',2,40.5,45.5),units=[0,1,2].map(()=>{const u=g.addUnit('militia',2,ship.x,ship.y);u.garrisonedIn=ship.id;ship.cargo.push(u.id);return u;});g.rebuildGrid();const resources={...g.state.players[2].resources};
 const command={type:'command',id:'one-passenger',command:{type:'unloadUnit',id:ship.id,unitId:units[1].id,point:{x:62.5,y:45.5},owner:1}};
 assert.match(f.action(f.host,command)!,/own living/);assert.match(f.action(f.host,{...command,id:'spoofed-passenger',command:{...command.command,ids:[]}})!,/own living/);assert.equal(f.action(f.guest,command),null);assert.equal(f.action(f.guest,command),null);f.advance(2);assert.equal(ship.order.type,'unload');
 assert.deepEqual(f.streams[0].received.state!.units.find(u=>u.id===ship.id)!.order,{type:'idle'});assert.ok(!f.streams[0].received.state!.units.some(u=>units.some(p=>p.id===u.id)));
 f.streams[1].disconnect();const packets:ServerMessage[]=[];f.service.connect(f.guest.code,f.guest.token,{send(m){packets.push(m);},close(){}});assert.equal(f.action(f.guest,command),null);f.advance(.2);const sailing=packets.filter(m=>m.type==='state').at(-1)!;if(sailing.type==='state'){const order=sailing.state.units.find(u=>u.id===ship.id)!.order;assert.equal(order.type,'unload');if(order.type==='unload')assert.equal(order.unitId,units[1].id);}
 f.advance(25);assert.deepEqual(ship.cargo,[units[0].id,units[2].id]);assert.equal(units[1].garrisonedIn,null);assert.ok(units[1].x>=56);assert.equal(f.action(f.guest,command),null);assert.deepEqual(ship.cargo,[units[0].id,units[2].id]);assert.deepEqual(g.state.players[2].resources,resources);
});


test('Nomad rooms preserve paid first-town construction and guest resources through retries, early-age rejection and reconnect', () => {
  const f = setup(); assert.equal(f.action(f.host, { type: 'settings', settings: { ...DEFAULT_ROOM_SETTINGS, map: 'nomad' } }), null); const g = f.start();
  assert.equal(g.state.buildings.length, 0); assert.equal(g.population(2), 3); assert.equal(g.state.players[2].resources.wood, 475);
  g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(0); g.state.opponentView.fog.fill(1); g.state.fogTimer = 1e9;
  for (const [i, u] of g.units(2).entries()) { u.x = 41.5 + i; u.y = 46.5; } g.rebuildGrid();
  const build = { type: 'command', id: 'nomad-town', command: { type: 'place', kind: 'townCenter', ids: g.units(2).map(u => u.id), point: { x: 44, y: 44 } } };
  assert.match(f.action(f.host, build)!, /own living/); assert.equal(f.action(f.guest, build), null); assert.equal(f.action(f.guest, build), null);
  const town = g.buildings(2)[0]; assert.deepEqual(g.state.players[2].resources, { food: 200, wood: 200, gold: 100, stone: 200 });
  assert.match(f.action(f.guest, { ...build, id: 'nomad-extra', command: { ...build.command, point: { x: 52, y: 44 } } })!, /Castle Age/);
  f.advance(15); assert.ok(town.progress > 0 && town.progress < 1); f.action(f.host, { type: 'pause', paused: true }); const progress = town.progress;
  f.streams[1].disconnect(); const messages: ServerMessage[] = []; f.service.connect(f.guest.code, f.guest.token, { send(m) { messages.push(m); }, close() {} });
  const shown = messages.find(m => m.type === 'state')!; assert.equal(shown.type, 'state'); if (shown.type === 'state') { assert.equal(shown.state.options.map, 'nomad'); assert.equal(shown.state.buildings.find(b => b.id === town.id)!.progress, progress); assert.equal(shown.state.players[1].resources.wood, 200); assert.equal(shown.state.players[2].resources.wood, 0); }
  assert.equal(f.action(f.guest, build), null); assert.equal(g.buildings(2).length, 1); f.action(f.host, { type: 'pause', paused: false }); f.advance(120); assert.equal(town.progress, 1); assert.equal(g.capacity(2), 5);
  const train = { type: 'command', id: 'nomad-villager', command: { type: 'train', id: town.id, kind: 'villager' } }; assert.equal(f.action(f.guest, train), null); assert.equal(f.action(f.guest, train), null); f.advance(26); assert.equal(g.population(2), 4); assert.equal(g.state.players[2].resources.food, 150); assert.equal(g.state.status, 'playing');
});
