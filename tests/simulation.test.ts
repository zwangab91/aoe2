import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game/engine';
import { BUILDINGS, TECHS, UNITS } from '../src/game/data';
import { attackDamage, buildingStats, farmFood, gatherRate, unitStats } from '../src/game/rules';
import { findPath } from '../src/game/pathfinding';
import type { MatchOptions, Tech } from '../src/game/types';

function advance(g: Game, seconds: number) { for (let i=0;i<seconds*10;i++) g.tick(.1); }
function town(g: Game) { return g.buildings(1).find(b=>b.kind==='townCenter')!; }
function fixture(options: Partial<MatchOptions> = {}) {
  const g = new Game(803,'standard',options); g.state.ai.nextThink=1e9; g.state.ai.nextRaid=1e9;
  g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.rebuildGrid();return g;
}
function rich(g: Game) { g.state.players[1].resources={food:10000,wood:10000,gold:10000,stone:10000}; }

test('standard opening has three villagers, a scout, correct stockpiles and five population capacity',()=>{
  const a=new Game(53),b=new Game(53),c=new Game(54);
  assert.equal(a.serialize(),b.serialize());assert.notDeepEqual(a.state.nodes,c.state.nodes);
  for(const owner of [1,2] as const) {
    assert.equal(a.units(owner).filter(u=>u.kind==='villager').length,3);
    assert.equal(a.population(owner),4);assert.equal(a.capacity(owner),5);assert.equal(a.buildings(owner).length,1);
    assert.deepEqual(a.state.players[owner].resources,{food:200,wood:200,gold:100,stone:200});
  }
  assert.equal(a.state.nodes.filter(n=>n.kind==='relic').length,5);
  const entities=[...a.state.nodes,...a.state.units,...a.state.buildings];
  assert.equal(new Set(entities.map(e=>e.id)).size,entities.length);
});

test('all map variants have walkable starts and a path connecting bases across varied seeds',()=>{
  for(const map of ['arabia','blackForest','rivers'] as const) for(const seed of [1,53,803,999999]) {
    const g=new Game(seed,'standard',{map});
    for(const u of g.state.units) assert.equal(g.blocked[Math.floor(u.y)*g.state.size+Math.floor(u.x)],0);
    const start=g.units(1).find(u=>u.kind==='scout')!,enemy=g.buildings(2)[0];
    assert.ok(findPath(g.state.size,g.blocked,start,enemy,1,2).length>0,map+' must have a land route');
  }
});

test('training queues ahead of housing, takes 25 game seconds, and pauses when housed',()=>{
  const g=fixture(),tc=town(g);
  assert.equal(g.train(tc.id,'villager'),null);assert.equal(g.state.players[1].resources.food,150);
  assert.equal(g.train(tc.id,'villager'),null);assert.equal(g.train(tc.id,'villager'),null);
  advance(g,24);assert.equal(g.population(1),4);
  advance(g,1);assert.equal(g.population(1),5);assert.equal(tc.queue.length,2);
  assert.equal(g.train(tc.id,'villager'),null);assert.equal(g.state.players[1].resources.food,0);
  advance(g,30);assert.equal(g.population(1),5);assert.equal(tc.queue.length,3);assert.equal(tc.queue[0].elapsed,0);
  g.addBuilding('house',1,30,50);advance(g,25);assert.equal(g.population(1),6);
  assert.equal(g.cancelProduction(tc.id,0),true);assert.equal(g.state.players[1].resources.food,50);
  assert.equal(g.cancelProduction(tc.id,0),true);assert.equal(g.state.players[1].resources.food,100);assert.equal(tc.queue.length,0);
});

test('villagers gather at standard rates, carry to matching drop-offs, and resume',()=>{
  const g=fixture(),v=g.units(1)[0],tc=town(g);
  Object.assign(v,{x:tc.x+3.5,y:tc.y+.5});
  const node={entity:'resource' as const,id:g.state.nextId++,kind:'tree' as const,resource:'wood' as const,x:tc.x+4.5,y:tc.y+.5,amount:100,variant:1};
  g.state.nodes.push(node);g.rebuildGrid();g.setOrder(v,{type:'gather',target:node.id});advance(g,24);
  assert.ok(v.carrying>8 && v.carrying<10);assert.equal(g.state.players[1].resources.wood,200);
  advance(g,15);assert.ok(g.state.players[1].resources.wood>=210);assert.ok(['gather','return'].includes(v.order.type));
  assert.equal(gatherRate(g.state.players[1],node),.39);g.completeResearch(1,'doubleBitAxe');assert.ok(Math.abs(gatherRate(g.state.players[1],node)-.468)<1e-9);
});

test('hunting involves killing prey and boars retaliate; sheep can be herded',()=>{
  const g=fixture(),v=g.units(1)[0];Object.assign(v,{x:30.5,y:50.5});
  const boar={entity:'resource' as const,id:g.state.nextId++,kind:'boar' as const,resource:'food' as const,x:31.5,y:50.5,amount:340,hp:75,variant:0};
  g.state.nodes.push(boar);g.setOrder(v,{type:'gather',target:boar.id});advance(g,2.2);
  assert.ok(boar.hp<75);assert.ok(v.hp<v.maxHp);assert.equal(v.carrying,0);
  const sheep={...boar,id:g.state.nextId++,kind:'sheep' as const,x:35.5,amount:100,hp:7,owner:1 as const};
  g.state.nodes.push(sheep);g.command([sheep.id],{x:38.5,y:50.5});advance(g,3);assert.ok(sheep.x>36);
});

test('age research requires two different age buildings, correct costs, and actual elapsed time',()=>{
  const g=fixture(),tc=town(g);rich(g);
  assert.match(g.research(tc.id,'feudal')!,/two different/);
  g.addBuilding('mill',1,15,40);g.addBuilding('mill',1,18,40);assert.match(g.research(tc.id,'feudal')!,/two different/);
  g.addBuilding('lumberCamp',1,21,40);assert.equal(g.research(tc.id,'feudal'),null);
  assert.equal(g.state.players[1].resources.food,9500);assert.match(g.research(tc.id,'feudal')!,/Already/);
  advance(g,129);assert.equal(g.state.players[1].age,1);advance(g,1);assert.equal(g.state.players[1].age,2);
  assert.match(g.research(tc.id,'castleAge')!,/two different/);
  g.addBuilding('market',1,32,40);g.addBuilding('blacksmith',1,36,40);
  assert.equal(g.research(tc.id,'castleAge'),null);advance(g,160);assert.equal(g.state.players[1].age,3);
  assert.match(g.research(tc.id,'imperialAge')!,/two different/);
  g.addBuilding('castle',1,40,40);assert.equal(g.research(tc.id,'imperialAge'),null);advance(g,190);
  assert.equal(g.state.players[1].age,4);assert.equal(g.state.players[1].resources.food,7700);assert.equal(g.state.players[1].resources.gold,9000);
});

test('prerequisite upgrades change existing units and subsequent production without healing damage away',()=>{
  const g=fixture();rich(g);g.completeResearch(1,'feudal');g.completeResearch(1,'castleAge');
  const b=g.addBuilding('barracks',1,35.5,45.5),u=g.addUnit('militia',1,33.5,45.5);u.hp-=10;
  assert.match(g.research(b.id,'longSwordsman')!,/Man-at-Arms/);
  assert.equal(g.research(b.id,'manAtArms'),null);advance(g,40);assert.equal(u.kind,'manAtArms');assert.equal(u.maxHp-u.hp,10);
  g.addBuilding('house',1,40,35);assert.equal(g.train(b.id,'militia'),null);advance(g,21);assert.equal(g.units(1).filter(v=>v.kind==='manAtArms').length,2);
});

test('melee/pierce armor and specific bonuses produce meaningful counters',()=>{
  const g=fixture(),p=g.state.players[1],spear=g.addUnit('spearman',1,30,30),knight=g.addUnit('knight',2,31,30),archer=g.addUnit('archer',1,32,30),ram=g.addUnit('ram',2,33,30);
  assert.equal(attackDamage(spear,knight,g.state),16);
  assert.equal(attackDamage(archer,ram,g.state),1);
  const victim=g.addUnit('archer',2,34,30),skirm=g.addUnit('eliteSkirmisher',1,35,30);
  assert.equal(attackDamage(skirm,victim,g.state),7);
  const hp=g.units(1)[0].hp;g.completeResearch(1,'loom');assert.equal(g.units(1)[0].hp,hp+15);
  assert.equal(unitStats('villager',p).pierceArmor,2);
  g.completeResearch(1,'fletching');assert.equal(unitStats('archer',p).attack,5);assert.equal(unitStats('archer',p).range,5);
});

test('civilization bonuses and unavailable technologies affect economy and combat',()=>{
  const g=fixture({civilization:'byzantines'});rich(g);g.completeResearch(1,'castleAge');
  assert.deepEqual(g.cost('unit','spearman'),{food:26,wood:18});
  assert.deepEqual(g.cost('tech','imperialAge'),{food:670,gold:536});
  assert.equal(buildingStats('house',g.state.players[1]).hp,1170);
  const s=g.addBuilding('stable',1,30,30);assert.match(g.research(s.id,'bloodlines')!,/Unavailable/);
  const f=fixture({civilization:'franks'});f.completeResearch(1,'feudal');assert.ok(f.state.players[1].techs.includes('horseCollar'));
  assert.equal(unitStats('knight',f.state.players[1]).hp,120);assert.equal(f.cost('building','castle').stone,552);
});

test('queued construction finishes in order and housing only applies when complete',()=>{
  const g=fixture(),v=g.units(1)[0],wood=g.state.players[1].resources.wood;
  g.state.fog.fill(2);
  const a=g.place('house',27,53,[v.id]),b=g.place('house',30,53,[v.id],1,true);
  assert.equal(typeof a,'object');assert.equal(typeof b,'object');assert.equal(g.capacity(1),5);
  assert.equal(g.state.players[1].resources.wood,wood-50);assert.equal(v.orders.length,1);advance(g,80);
  assert.equal(g.capacity(1),15);assert.equal(v.order.type,'idle');
  assert.match(g.place('house',27,53,[v.id]) as string,/obstructed|occupied/);
});

test('one villager works each finite farm and reseeding spends wood',()=>{
  const g=fixture();g.addBuilding('mill',1,17,43);const farm=g.addBuilding('farm',1,27.5,53.5),a=g.units(1)[0],b=g.units(1)[1];
  Object.assign(a,{x:27.5,y:51.5});Object.assign(b,{x:28.5,y:51.5});
  g.setOrder(a,{type:'gather',target:farm.id});g.setOrder(b,{type:'gather',target:farm.id});advance(g,1);
  assert.notEqual(b.order.type,'gather');assert.ok(a.carrying>0);
  const wood=g.state.players[1].resources.wood;farm.amount=0;advance(g,.2);
  assert.equal(g.state.players[1].resources.wood,wood-60);assert.equal(farm.amount,175);assert.equal(a.order.type,'build');
  g.completeResearch(1,'horseCollar');assert.equal(farmFood(g.state.players[1]),250);
});

test('garrisoned villagers fire from the town center, heal, and can ungarrison',()=>{
  const g=fixture(),tc=town(g),v=g.units(1)[0];v.hp=10;const enemy=g.addUnit('militia',2,tc.x+4,tc.y);
  enemy.stance='noAttack';advance(g,2);assert.equal(enemy.hp,40,'empty Town Center does not shoot');
  g.setOrder(v,{type:'garrison',target:tc.id});advance(g,6);
  assert.equal(v.garrisonedIn,tc.id);assert.ok(enemy.hp<40);assert.ok(v.hp>10);assert.equal(g.population(1),4);
  const saved=Game.deserialize(g.serialize());assert.equal(saved.get(v.id)?.entity,'unit');
  g.ungarrison(tc.id);assert.equal(v.garrisonedIn,null);assert.equal(tc.garrison.length,0);assert.equal(g.blocked[Math.floor(v.y)*g.state.size+Math.floor(v.x)],0);
});

test('repair consumes proportional building resources without exceeding maximum HP',()=>{
  const g=fixture(),v=g.units(1)[0],b=g.addBuilding('house',1,27,53);b.hp-=100;g.rebuildGrid();g.setOrder(v,{type:'repair',target:b.id});
  const wood=g.state.players[1].resources.wood;advance(g,20);assert.equal(b.hp,b.maxHp);assert.ok(g.state.players[1].resources.wood<wood);assert.ok(g.state.players[1].resources.wood>wood-3);
});

test('context orders repair siege and manually deliver carried resources',()=>{
  const g=fixture(),v=g.units(1)[0],ram=g.addUnit('ram',1,v.x+1,v.y);ram.hp-=20;
  const wood=g.state.players[1].resources.wood;g.command([v.id],ram,ram.id);advance(g,8);
  assert.equal(ram.hp,ram.maxHp);assert.ok(g.state.players[1].resources.wood<wood);
  v.carryKind='gold';v.carrying=7;const gold=g.state.players[1].resources.gold;
  g.command([v.id],town(g),town(g).id);advance(g,8);
  assert.equal(g.state.players[1].resources.gold,gold+7);assert.equal(v.carrying,0);
});

test('gates admit friendly units and reject enemies; lock blocks friendly passage',()=>{
  const g=fixture();g.state.units=[];g.state.buildings=[];g.state.terrain.fill(2);
  for(let x=5;x<40;x++)for(let y=20;y<22;y++)g.state.terrain[y*g.state.size+x]=0;
  const gate=g.addBuilding('gate',1,20,21);const friendly=g.addUnit('villager',1,17.5,20.5),enemy=g.addUnit('villager',2,17.5,21.5);g.rebuildGrid();
  g.setOrder(friendly,{type:'move',x:23.5,y:20.5});g.setOrder(enemy,{type:'move',x:23.5,y:21.5});advance(g,12);
  assert.ok(friendly.x>21);assert.ok(enemy.x<19);
  gate.gateLocked=true;g.rebuildGrid();g.setOrder(friendly,{type:'move',x:17.5,y:20.5});advance(g,10);assert.ok(friendly.x>21);
});

test('market price changes, fees, insufficient resources, and Guilds are enforced',()=>{
  const g=fixture();g.addBuilding('market',1,30,40);
  assert.equal(g.marketPrice('food',true),130);assert.equal(g.marketPrice('food',false),70);
  assert.equal(g.trade('food',false),null);assert.equal(g.state.players[1].resources.gold,170);assert.equal(g.state.market.food,97);
  assert.equal(g.trade('food',true),null);assert.equal(g.state.players[1].resources.gold,43);
  assert.match(g.trade('wood',true)!,/resources/);
  g.completeResearch(1,'guilds');assert.equal(g.marketPrice('food',true),115);assert.equal(g.marketPrice('food',false),85);
});

test('monks heal and convert, respecting Redemption and faith recovery',()=>{
  const g=fixture(),monk=g.addUnit('monk',1,35,48),ally=g.addUnit('militia',1,36,48),enemy=g.addUnit('knight',2,39,48);ally.hp=20;enemy.stance='noAttack';
  g.setOrder(monk,{type:'heal',target:ally.id});advance(g,4);assert.equal(ally.hp,30);
  g.setOrder(monk,{type:'convert',target:enemy.id});advance(g,12);assert.equal(enemy.owner,1);assert.ok(monk.faith<30);
  const siege=g.addUnit('ram',2,37,48);siege.stance='noAttack';monk.faith=100;g.setOrder(monk,{type:'convert',target:siege.id});advance(g,12);assert.equal(siege.owner,2);
  g.completeResearch(1,'redemption');g.setOrder(monk,{type:'convert',target:siege.id});advance(g,12);assert.equal(siege.owner,1);
});

test('relics are carried, deposited, generate gold, and drop when a monastery is destroyed',()=>{
  const g=fixture(),m=g.addBuilding('monastery',1,35.5,48.5),u=g.addUnit('monk',1,32.5,48.5);
  const relic={entity:'resource' as const,id:g.state.nextId++,kind:'relic' as const,resource:'gold' as const,x:31.5,y:48.5,amount:1,variant:0};g.state.nodes.push(relic);g.rebuildGrid();
  g.setOrder(u,{type:'relic',target:relic.id});advance(g,15);assert.deepEqual(m.relics,[relic.id]);assert.equal(relic.amount,0);assert.equal(u.relicId,null);
  const gold=g.state.players[1].resources.gold;advance(g,10);assert.ok(Math.abs(g.state.players[1].resources.gold-gold-5)<.001);
  const loaded=Game.deserialize(g.serialize());assert.deepEqual((loaded.get(m.id) as any).relics,[relic.id]);
  m.hp=0;g.tick(.1);assert.equal(relic.amount,1);
});

test('trebuchets deploy before firing and pack before moving; siege splash damages nearby units',()=>{
  const g=fixture(),u=g.addUnit('trebuchet',1,34.5,48.5),target=g.addBuilding('castle',2,45,49);g.rebuildGrid();
  g.setOrder(u,{type:'attack',target:target.id});advance(g,4);assert.equal(target.hp,target.maxHp);advance(g,2);assert.equal(target.hp,target.maxHp);assert.ok(g.state.projectiles.some(p=>p.sourceId===u.id));assert.equal(u.packed,false);advance(g,3.6);assert.ok(target.hp<target.maxHp);
  const x=u.x;g.setOrder(u,{type:'move',x:30.5,y:48.5});advance(g,4);assert.equal(u.x,x);advance(g,3);assert.ok(u.x<x);assert.equal(u.packed,true);
  const mang=g.addUnit('mangonel',1,50,40),enemy=g.addUnit('militia',2,55,40),friend=g.addUnit('militia',1,55.3,40);
  enemy.stance=friend.stance='noAttack';g.setOrder(mang,{type:'attack',target:enemy.id});g.updateFog();advance(g,.1);assert.equal(friend.hp,friend.maxHp);advance(g,1.5);assert.ok(friend.hp<friend.maxHp);
});

test('queued waypoints and stand-ground orders retain their command semantics',()=>{
  const g=fixture(),v=g.units(1)[0];Object.assign(v,{x:30.5,y:48.5});
  g.setOrder(v,{type:'move',x:34.5,y:48.5});g.setOrder(v,{type:'move',x:34.5,y:53.5},true);advance(g,15);
  assert.ok(Math.hypot(v.x-34.5,v.y-53.5)<.7);assert.equal(v.orders.length,0);
  const archer=g.addUnit('archer',1,35.5,48.5),enemy=g.addUnit('militia',2,40.5,48.5);enemy.stance='noAttack';archer.stance='standGround';advance(g,5);assert.equal(archer.x,35.5);
  enemy.x=38.5;advance(g,3);assert.ok(enemy.hp<40);assert.equal(archer.x,35.5);
});

test('conquest, standard relic/wonder victory, resign, and terminal state work independently',()=>{
  const g=fixture();town(g).hp=0;g.tick(.1);assert.equal(g.state.status,'playing','villagers can survive a lost TC');
  for(const e of [...g.units(2),...g.buildings(2)])e.hp=0;g.tick(.1);assert.equal(g.state.status,'victory');const ended=g.state.time;advance(g,2);assert.equal(g.state.time,ended);
  const w=fixture({victory:'standard'});w.addBuilding('wonder',1,35.5,40.5);w.state.victoryTimers[1].wonder=999.9;w.tick(.1);assert.equal(w.state.status,'victory');
  const r=fixture({victory:'standard'}),m=r.addBuilding('monastery',1,35.5,40.5);r.state.nodes.push({entity:'resource',id:999999,kind:'relic',resource:'gold',amount:0,x:30,y:30,variant:0});m.relics=[999999];r.state.victoryTimers[1].relic=999.9;r.tick(.1);assert.equal(r.state.status,'victory');
  const lose=fixture();lose.resign();assert.equal(lose.state.status,'defeat');
});

test('A* avoids diagonal corner cutting',()=>{
  const grid=new Uint8Array(100);for(let y=0;y<9;y++)grid[y*10+4]=1;
  const path=findPath(10,grid,{x:1.5,y:1.5},{x:8.5,y:1.5});assert.ok(path.some(p=>p.y===9.5));assert.deepEqual(path.at(-1),{x:8.5,y:1.5});
  let prev={x:1.5,y:1.5};for(const p of path){assert.equal(grid[Math.floor(p.y)*10+Math.floor(p.x)],0);if(p.x!==prev.x&&p.y!==prev.y){assert.equal(grid[Math.floor(prev.y)*10+Math.floor(p.x)],0);assert.equal(grid[Math.floor(p.y)*10+Math.floor(prev.x)],0);}prev=p;}
});

test('a combined army crosses an actual river and defeats defended strongholds through combat',()=>{
  const g=new Game(803,'relaxed',{start:'settlement',map:'rivers',victory:'strongholds'});
  g.state.ai.nextThink=1e9;g.state.units=g.units(1).filter(u=>u.kind==='villager');
  g.state.buildings=g.state.buildings.filter(b=>b.owner===1||b.kind==='townCenter'||b.kind==='castle');g.rebuildGrid();
  const army=[];
  for(let i=0;i<12;i++)army.push(g.addUnit('knight',1,24.5+i%3,26.5+Math.floor(i/3)));
  for(let i=0;i<5;i++)army.push(g.addUnit('ram',1,23.5,26.5+i));
  const enemy=g.buildings(2).find(b=>b.kind==='townCenter')!;
  g.command(army.map(u=>u.id),enemy,undefined,true);let crossed=false;
  // Continue scouting toward the second stronghold. The army must no longer
  // acquire the unseen Castle merely because it is inside attack range.
  g.command(army.map(u=>u.id),g.buildings(2).find(b=>b.kind==='castle')!,undefined,true,true);
  for(let i=0;i<5000&&g.state.status==='playing';i++){g.tick(.1);crossed ||= army.some(u=>u.x>33);}
  assert.ok(crossed);assert.ok(g.state.players[1].kills>=2);assert.equal(g.state.status,'victory');
  assert.ok(army.some(u=>u.hp<u.maxHp),'castle arrows must deal real damage');
});

test('save round trips deterministically, migrates v1, and rejects invalid orders and prototype names',()=>{
  const g=fixture();g.train(town(g).id,'villager');advance(g,7);const loaded=Game.deserialize(g.serialize());
  advance(g,20);advance(loaded,20);assert.deepEqual(loaded.state.units,g.state.units);assert.deepEqual(loaded.state.players,g.state.players);
  assert.throws(()=>Game.deserialize('{'),/valid JSON/);assert.throws(()=>Game.deserialize('{"version":99}'),/incompatible/);
  for(const change of [(b:any)=>b.units[0].kind='__proto__',(b:any)=>b.units[0].orders=[{type:'move',x:1e20,y:2}],(b:any)=>b.units[0].garrisonedIn=77,(b:any)=>b.units[0].faith=-1,(b:any)=>b.nextId=1]){
    const broken=JSON.parse(g.serialize());change(broken);assert.throws(()=>Game.deserialize(JSON.stringify(broken)),/damaged/);
  }
  const old=new Game(803,'standard',{start:'settlement'});const legacy:any=JSON.parse(old.serialize());legacy.version=1;delete legacy.options;delete legacy.market;
  const migrated=Game.deserialize(JSON.stringify(legacy));assert.equal(migrated.state.version,12);assert.equal(migrated.state.options.victory,'strongholds');assert.doesNotThrow(()=>migrated.tick(.1));
});

test('every trainable variant and technology has an executable upgrade chain',()=>{
  for(const [kind,d] of Object.entries(UNITS)){assert.ok(Number.isFinite(d.hp)&&d.hp>0);assert.ok(BUILDINGS[d.building]);if(d.upgrade){assert.ok(TECHS[d.upgrade].upgradeTo===kind||TECHS[d.upgrade].upgrades?.some(pair=>pair.to===kind));assert.ok(d.base);}}
  for(const [kind,d] of Object.entries(TECHS)){for(const prereq of d.requires??[])assert.ok(TECHS[prereq as Tech],kind);assert.ok(d.time>0);}
});

test('AI grows from the standard economy, reaches Feudal, builds military and raids without granted resources',()=>{
  const g=new Game(803,'veteran');let arrived=false;
  for(let i=0;i<15000;i++){g.tick(.1);arrived ||= g.state.ai.raids>0 && g.units(2).filter(u=>u.kind!=='villager'&&g.isVisible(u)).length>=4;}
  assert.ok(g.state.players[2].gathered.food>1000,JSON.stringify(g.state.players[2]));
  assert.ok(g.state.players[2].gathered.wood>500);
  assert.ok(g.state.players[2].age>=2);
  assert.ok(g.state.ai.raids>0,'AI must produce an army and launch it');
  assert.ok(arrived,'at least four raiders must actually enter sight of the player base');
  assert.ok(g.buildings(2).some(b=>b.kind==='archery'));
});
