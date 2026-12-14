import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game/engine';
import { updateAI } from '../src/game/opponent';
import { baseThreats, counterResearch, counterUnit, defendBase, visibleMilitary } from '../src/game/ai-counters';
import { UNITS } from '../src/game/data';
import type { Building, Civilization, Unit, UnitKind } from '../src/game/types';

const step = (g: Game, n: number) => { for (let i = 0; i < Math.round(n * 10); i++) g.tick(.1); };
function field(civilization: Civilization = 'byzantines', age = 3) {
  const g = new Game(803, 'standard', { civilization: 'britons', enemyCivilization: civilization }); g.aiEnabled = false;
  g.state.units = []; g.state.buildings = []; g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2);
  g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9; g.state.players[2].age = age;
  for (const p of Object.values(g.state.players)) p.resources = { food: 1000, wood: 1000, gold: 1000, stone: 1000 };
  g.addBuilding('townCenter', 1, 8, 8); const town = g.addBuilding('townCenter', 2, 60, 50), barracks = g.addBuilding('barracks', 2, 55, 56), archery = g.addBuilding('archery', 2, 65, 56), stable = g.addBuilding('stable', 2, 70, 56);
  g.addBuilding('house', 2, 60, 60); g.addBuilding('outpost', 2, 74.5, 47.5); g.rebuildGrid();
  const enemy = (kind: UnitKind, x = 74.5, y = 50.5) => { const u = g.addUnit(kind, 1, x, y); u.stance = 'noAttack'; return u; };
  return { g, town, barracks, archery, stable, enemy };
}

test('counter choices use only currently visible living land soldiers, not hidden armies or enemy economic details', () => {
  const {g,enemy} = field(); const knight = enemy('knight'), archer = enemy('archer',75.5), hidden = enemy('paladin',20,20), passenger = enemy('cavalryArcher',74.5,51.5), worker = enemy('villager'), ship = enemy('galley'), dead = enemy('knight');
  passenger.garrisonedIn = 999; dead.hp = 0; g.state.opponentView.fog.fill(0); for (const u of [knight,archer,passenger,worker,ship,dead]) g.state.opponentView.fog[Math.floor(u.y)*g.state.size+Math.floor(u.x)] = 2;
  const seen = visibleMilitary(g); assert.deepEqual(seen.map(u=>u.id),[knight.id,archer.id]); assert.equal(counterUnit(g,'barracks',seen),'spearman'); assert.equal(counterUnit(g,'stable',seen),'camel'); assert.equal(counterUnit(g,'archery',seen),'skirmisher');
  hidden.x=22; hidden.y=22; hidden.kind='eliteMangudai'; g.state.players[1].resources.gold=50000; g.state.players[1].techs=['bracer','plateBardingArmor']; assert.deepEqual(visibleMilitary(g).map(u=>u.id),seen.map(u=>u.id));
  g.state.opponentView.fog.fill(1); assert.deepEqual(visibleMilitary(g),[]); assert.equal(counterUnit(g,'archery',visibleMilitary(g)),null);
});

test('counter production respects age, civilization availability and already researched unit tiers', () => {
  const {g,enemy} = field('britons',1); enemy('knight'); enemy('cavalryArcher'); let seen=visibleMilitary(g);
  for(const b of ['barracks','archery','stable'] as const)assert.equal(counterUnit(g,b,seen),null);
  g.completeResearch(2,'feudal'); assert.equal(counterUnit(g,'barracks',seen),'spearman'); assert.equal(counterUnit(g,'archery',seen),'skirmisher'); assert.equal(counterUnit(g,'stable',seen),null);
  g.completeResearch(2,'castleAge'); g.completeResearch(2,'pikeman'); g.completeResearch(2,'eliteSkirmisher'); assert.equal(counterUnit(g,'barracks',seen),'pikeman'); assert.equal(counterUnit(g,'archery',seen),'eliteSkirmisher'); assert.equal(counterUnit(g,'stable',seen),null);
  g.state.players[2].civilization='mongols'; assert.equal(counterUnit(g,'stable',seen),'camel'); g.completeResearch(2,'imperialAge'); g.completeResearch(2,'heavyCamel'); assert.equal(counterUnit(g,'stable',seen),'heavyCamel');
});

test('counter demand counts upgraded, garrisoned and queued recruits across producers without using dead units', () => {
  const {g,barracks,enemy}=field(); enemy('knight'); const seen=visibleMilitary(g),pike=g.addUnit('pikeman',2,50,50);pike.garrisonedIn=barracks.id;barracks.garrison.push(pike.id);
  assert.equal(counterUnit(g,'barracks',seen),'spearman'); assert.equal(g.train(barracks.id,'spearman'),null);assert.equal(counterUnit(g,'barracks',seen),null);
  const other=g.addBuilding('barracks',2,48,56);assert.equal(counterUnit(g,other.kind,seen),null);pike.hp=0;assert.equal(counterUnit(g,other.kind,seen),'spearman');
});

test('an observed local raid buys affordable discounted counters before optional research and worker production', () => {
  const {g,town,barracks,archery,stable,enemy}=field();enemy('knight');enemy('archer',75.5);const before={...g.state.players[2].resources};updateAI(g);
  assert.equal(barracks.queue[0].kind,'spearman');assert.equal(archery.queue[0].kind,'skirmisher');assert.equal(stable.queue[0].kind,'camel');assert.equal(town.queue[0].kind,'villager');
  const paid={food:0,wood:0,gold:0,stone:0};for(const b of [town,barracks,archery,stable])for(const [k,v] of Object.entries(b.queue[0].paidCost!))paid[k as keyof typeof paid]+=v;
  assert.deepEqual(barracks.queue[0].paidCost,{food:26,wood:18});assert.deepEqual(archery.queue[0].paidCost,{food:18,wood:26});assert.deepEqual(stable.queue[0].paidCost,{food:41,gold:45});for(const k of ['food','wood','gold','stone'] as const)assert.equal(g.state.players[2].resources[k],before[k]-paid[k]);
});

test('an exactly funded emergency counter is trained instead of spending its food on a villager or optional upgrade', () => {
  const {g,town,archery,enemy}=field('britons',2);enemy('archer');g.state.players[2].resources={food:25,wood:35,gold:0,stone:0};updateAI(g);assert.equal(archery.queue[0].kind,'skirmisher');assert.equal(town.queue.length,0);assert.deepEqual(g.state.players[2].resources,{food:0,wood:0,gold:0,stone:0});
  step(g,26.1);assert.equal(g.units(2).filter(u=>u.kind==='skirmisher').length,1);assert.deepEqual(g.state.players[2].resources,{food:0,wood:0,gold:0,stone:0});
});

test('several producers reserve counter quotas once and preserve already paid research and production queues', () => {
  const {g,barracks,archery,enemy}=field('goths',3);enemy('knight');const second=g.addBuilding('barracks',2,48,56),third=g.addBuilding('barracks',2,42,56);g.completeResearch(2,'anarchy');g.completeResearch(2,'eagleWarrior');
  assert.equal(g.train(archery.id,'archer'),null);const queued=structuredClone(archery.queue);updateAI(g);assert.equal(barracks.queue[0].kind,'spearman');assert.equal(second.queue[0].kind,'spearman');assert.notEqual(third.queue[0]?.kind,'spearman');assert.deepEqual(archery.queue,queued);
});

test('idle local defenders attack the observed raid position and do not get reassigned to a distant raid', () => {
  const {g,enemy}=field();const target=enemy('archer'),guard=g.addUnit('knight',2,64.5,50.5);g.state.ai.nextRaid=0;updateAI(g);assert.equal(g.state.ai.scout,null);assert.deepEqual(guard.order,{type:'attackMove',x:target.x,y:target.y});assert.equal(g.state.ai.raids,0);
  step(g,2);assert.ok(guard.x>65.5);target.x=20;target.y=20;g.state.opponentView.fog.fill(1);const order=structuredClone(guard.order);defendBase(g,baseThreats(g,visibleMilitary(g)));assert.deepEqual(guard.order,order);assert.equal(guard.order.type,'attackMove');
});

test('base defense preserves active paths, queued work, scouts, garrisons, cargo and human orders', () => {
  const {g,barracks,enemy}=field();enemy('archer');const scout=g.addUnit('scout',2,64,50),busy=g.addUnit('knight',2,65,50),queued=g.addUnit('knight',2,66,50),worker=g.addUnit('villager',2,67,50),inside=g.addUnit('pikeman',2,68,50),carrier=g.addUnit('ram',2,69,50),human=g.addUnit('knight',1,65,51);g.state.ai.scout=scout.id;g.setOrder(busy,{type:'move',x:60,y:30});queued.orders=[{type:'move',x:60,y:35}];inside.garrisonedIn=barracks.id;carrier.cargo=[inside.id];
  const snapshots=[scout,busy,queued,worker,inside,carrier,human].map(u=>structuredClone(u));defendBase(g,baseThreats(g,visibleMilitary(g)));[scout,busy,queued,worker,inside,carrier,human].forEach((u,i)=>assert.deepEqual(u,snapshots[i]));
});

test('defenders reject an inaccessible observed enemy and distant sightings do not trigger emergency recruitment', () => {
  const {g,enemy}=field();const guard=g.addUnit('knight',2,64.5,50.5),target=enemy('archer');for(let y=0;y<g.state.size;y++)g.state.terrain[y*g.state.size+68]=2;g.rebuildGrid();defendBase(g,baseThreats(g,visibleMilitary(g)));assert.equal(guard.order.type,'idle');
  target.x=90;target.y=90;assert.deepEqual(baseThreats(g,visibleMilitary(g)),[]);assert.equal(counterUnit(g,'archery',visibleMilitary(g)),'skirmisher');
});

test('visible cavalry and archers prioritize paid upgrades for counter lines already in the army', () => {
  const {g,barracks,archery,stable,enemy}=field('byzantines',4);enemy('knight');enemy('archer',75.5);for(let i=0;i<2;i++){g.addUnit('spearman',2,40+i,50);g.addUnit('skirmisher',2,40+i,52);}g.addUnit('camel',2,40,54);
  assert.deepEqual(counterResearch(g,'stable',visibleMilitary(g)),['heavyCamel']);updateAI(g);assert.equal(barracks.queue[0].kind,'pikeman');assert.equal(archery.queue[0].kind,'eliteSkirmisher');assert.equal(stable.queue[0].kind,'heavyCamel');assert.equal(barracks.queue[0].type,'tech');
  const s=Game.deserialize(g.serialize());s.aiEnabled=false;step(s,105.1);assert.equal(s.units(2).filter(u=>u.kind==='pikeman').length,2);assert.equal(s.units(2).filter(u=>u.kind==='eliteSkirmisher').length,2);assert.equal(s.units(2).filter(u=>u.kind==='heavyCamel').length,1);
});

test('saving keeps paid counter queues and defense destinations without charging again or rescouting the defender', () => {
  let {g,archery,enemy}=field('britons',2);enemy('archer');g.state.players[2].resources={food:25,wood:35,gold:0,stone:0};updateAI(g);step(g,10);const q=structuredClone(archery.queue);g=Game.deserialize(g.serialize());g.aiEnabled=false;assert.deepEqual((g.get(archery.id) as Building).queue,q);step(g,16.1);const u=g.units(2).find(u=>u.kind==='skirmisher')!;updateAI(g);assert.equal(g.state.ai.scout,null);assert.equal(u.order.type,'attackMove');const order=structuredClone(u.order);g=Game.deserialize(g.serialize());g.aiEnabled=false;assert.deepEqual((g.get(u.id) as Unit).order,order);step(g,3);assert.ok(Math.hypot((g.get(u.id) as Unit).x-u.x,(g.get(u.id) as Unit).y-u.y)>.5);assert.deepEqual(g.state.players[2].resources,{food:0,wood:0,gold:0,stone:0});
});
