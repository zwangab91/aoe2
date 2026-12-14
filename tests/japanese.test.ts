import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { UNITS } from '../src/game/data';
import { UNIT_WEAPONS } from '../src/game/ranged-data';
import { attackDamage, buildingStats, buildingVolley, combatStats, gatherRate, unitStats } from '../src/game/rules';
import { updateAI } from '../src/game/opponent';
import { playerView } from '../src/network/view';
import type { Building, Owner, Unit, UnitKind } from '../src/game/types';
const ref=JSON.parse(readFileSync(new URL('./fixtures/de-japanese-reference.json',import.meta.url),'utf8'));
const step=(g:Game,s:number)=>{for(let i=0;i<Math.round(s*10);i++)g.tick(.1);};
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const stop=(g:Game,u:Unit)=>{u.stance='noAttack';g.setOrder(u,{type:'idle'});};
function field(owner:Owner=1){
 const g=new Game(803,'standard',{civilization:owner===1?'japanese':'britons',enemyCivilization:owner===2?'japanese':'britons'});
 g.aiEnabled=false;g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);g.state.fogTimer=1e9;
 for(const p of Object.values(g.state.players)){p.age=3;p.resources={food:10000,wood:10000,gold:10000,stone:10000};}
 for(const p of [1,2] as Owner[])for(let i=0;i<4;i++)g.addBuilding('house',p,25+i*3,25+p*4);
 g.rebuildGrid();return g;
}

test('Japanese current records supersede old fishing armor and Dock sight, with scoped charge and research evidence',()=>{
 assert.equal(ref.primarySource.gameUpdate,188329);assert.equal(ref.olderSource.gameUpdate,147949);assert.match(ref.civilizationHelp,/Galley-line \+4/);assert.doesNotMatch(ref.civilizationHelp,/pierce armor/);
 assert.equal(ref.units.samurai.MaxCharge,1);assert.equal(ref.units.samurai.ChargeType,1);
 for(const [id,range] of [[291,6],[560,7]]){const task=ref.olderUnits[id].ChargeTasks[0];assert.equal(task.ActionType,133);assert.equal(task.WorkValue1,2);assert.equal(task.WorkValue2,range);assert.equal(Number(task.WorkRange),1.25);}
 assert.ok(ref.olderEffects[59].EffectCommands.some((c:any)=>c.C===13&&c.D===4));assert.ok(ref.olderEffects[539].EffectCommands.some((c:any)=>c.C===102&&c.D===2));
});

test('both Japanese seats pay half for resource camps and normal prices for other buildings',()=>{
 for(const owner of [1,2] as Owner[]){const g=field(owner),v=g.addUnit('villager',owner,40.5,40.5),p=g.state.players[owner];
  for(const [i,kind] of (['mill','lumberCamp','miningCamp'] as const).entries()){const b=g.place(kind,42.5+i*4,42.5,[v.id],owner);assert.notEqual(typeof b,'string');if(typeof b==='string')assert.fail(b);assert.deepEqual(b.paidCost,{wood:50});}
  assert.equal(p.resources.wood,9850);assert.deepEqual(g.cost('building','house',owner),{wood:25});assert.deepEqual(g.cost('building','dock',owner),{wood:150});
  assert.equal(Game.deserialize(g.serialize()).state.players[owner].resources.wood,9850);
 }
});

test('paid Samurai production, refunds and elite research preserve damage, charge and a saved queue',()=>{
 for(const owner of [1,2] as Owner[]){const g=field(owner),castle=g.addBuilding('castle',owner,42,42),p=g.state.players[owner];
  assert.equal(g.train(castle.id,'samurai'),null);assert.equal(g.train(castle.id,'samurai'),null);assert.equal(g.cancelProduction(castle.id,1,owner),true);step(g,9.1);
  const u=g.units(owner)[0];assert.equal(u.kind,'samurai');assert.equal(u.hp,70);assert.equal(u.charge,1);stop(g,u);u.hp-=12;u.charge=.25;
  assert.equal(g.research(castle.id,'eliteSamurai'),'Requires Imperial Age.');g.completeResearch(owner,'imperialAge');assert.equal(g.research(castle.id,'eliteSamurai'),null);step(g,30);
  const loaded=Game.deserialize(g.serialize());loaded.aiEnabled=false;step(loaded,30);const elite=loaded.get(u.id) as Unit;
  assert.equal(elite.kind,'eliteSamurai');assert.equal(elite.hp,68);assert.equal(elite.charge,1);assert.equal(loaded.train(castle.id,'samurai'),null);step(loaded,9.1);
  assert.equal(loaded.units(owner).filter(u=>u.kind==='eliteSamurai').length,2);assert.deepEqual(loaded.state.players[owner].resources,{food:9160,wood:10000,gold:9290,stone:10000});
  assert.equal(loaded.train(loaded.addBuilding('barracks',owner,55,42).id,'samurai'),'Select the correct production building.');assert.equal(p.resources.food,9205);
 }
});

test('Samurai charge boosts only an eligible attack approach, stacks with Squires and extends for the elite',()=>{
 for(const [kind,distance,charged,squires,order,speed] of [
  ['samurai',5,true,false,'attack',1.25],['samurai',5,true,true,'attack',1.375],['samurai',5,false,false,'attack',1],
  ['samurai',1.5,true,false,'attack',1],['samurai',6.5,true,false,'attack',1],['eliteSamurai',6.5,true,false,'attack',1.25],
  ['samurai',5,true,false,'move',1],['samurai',5,true,false,'building',1],
 ] as [UnitKind,number,boolean,boolean,string,number][]){
  const g=field(),u=g.addUnit(kind,1,40.5,40.5),target=order==='building'?g.addBuilding('house',2,46,40):g.addUnit('militia',2,40.5+distance,40.5);
  if(target.entity==='unit')stop(g,target);u.charge=charged?1:0;if(squires)g.completeResearch(1,'squires');g.rebuildGrid();
  g.command([u.id],target,order==='move'?undefined:target.id);g.tick(.1);const moved=Math.hypot(u.x-40.5,u.y-40.5);assert.ok(Math.abs(moved-speed*.1)<1e-7,JSON.stringify({kind,distance,charged,squires,order,moved,expected:speed*.1}));
 }
});

test('a charged Samurai strike uses unique-unit counters, spends charge once and resumes recharge after saving',()=>{
 const g=field(),u=g.addUnit('samurai',1,40.5,40.5),target=g.addUnit('jaguarWarrior',2,41,40.5);stop(g,target);g.command([u.id],target,target.id);g.tick(.1);
 assert.equal(target.hp,45);assert.equal(u.charge,0);near(u.cooldown,1.9*.75);stop(g,u);step(g,15);near(u.charge!,.5);
 const loaded=Game.deserialize(g.serialize());loaded.aiEnabled=false;const copy=loaded.get(u.id) as Unit;near(copy.charge!,.5);step(loaded,15);assert.equal(copy.charge,1);
 loaded.command([copy.id],target,target.id);loaded.tick(.1);assert.equal((loaded.get(target.id) as Unit).hp,25);assert.equal(copy.charge,0);
});

test('charge survives elite research and conversion, and malformed charge cannot enter a saved game',()=>{
 const g=field(),u=g.addUnit('samurai',1,40.5,40.5);u.charge=.4;stop(g,u);g.completeResearch(1,'eliteSamurai');near(u.charge,.4);
 const caster=g.addUnit('monk',2,44.5,40.5);g.command([caster.id],u,u.id,false,false,undefined,2);step(g,12);assert.equal(u.owner,2);assert.ok(u.charge!>.4&&u.charge!<1);
 const saved=JSON.parse(g.serialize()),original=saved.units.find((x:any)=>x.id===u.id);for(const value of [-.1,1.01,null,'1']){const bad=structuredClone(saved);bad.units.find((x:any)=>x.id===u.id).charge=value;assert.throws(()=>Game.deserialize(JSON.stringify(bad)));}
 delete original.charge;assert.equal((Game.deserialize(JSON.stringify(saved)).get(u.id) as Unit).charge,1);
 const bad=JSON.parse(g.serialize());bad.units.find((x:any)=>x.id===caster.id).charge=1;assert.throws(()=>Game.deserialize(JSON.stringify(bad)));
});

test('Japanese infantry reload changes at Feudal Age and cavalry-archer arrows cancel the bonus against skirmishers',()=>{
 const g=field(),p=g.state.players[1];p.age=1;near(unitStats('militia',p).cooldown,2);g.completeResearch(1,'feudal');near(unitStats('militia',p).cooldown,1.5);near(unitStats('knight',p).cooldown,1.8);
 const ca=g.addUnit('cavalryArcher',1,40,40),archer=g.addUnit('archer',2,44,40),skirm=g.addUnit('skirmisher',2,44,45);stop(g,archer);stop(g,skirm);
 assert.equal(combatStats(ca,p).attacks[15],2);assert.equal(combatStats(ca,p).attacks[38],-2);assert.equal(attackDamage(ca,archer,g.state),8);assert.equal(attackDamage(ca,skirm,g.state),3);
 g.command([ca.id],archer,archer.id);step(g,2);assert.equal(archer.hp,22);stop(g,ca);
});

test('Japanese fishing HP and current age work rates stack with naval research without retaining obsolete armor or Dock sight',()=>{
 const g=field(),p=g.state.players[1];for(let y=0;y<g.state.size;y++)for(let x=40;x<56;x++)g.state.terrain[y*g.state.size+x]=2;
 const ship=g.addUnit('fishingShip',1,43.5,44.5),dock=g.addBuilding('dock',1,39.5,44.5);g.rebuildGrid();
 assert.equal(ship.hp,UNITS.fishingShip.hp*2);assert.equal(unitStats('fishingShip',p).pierceArmor,UNITS.fishingShip.pierceArmor);assert.equal(buildingStats('dock',p).vision,buildingStats('dock',{...p,civilization:'britons'}).vision);
 const fish={entity:'resource' as const,id:g.state.nextId++,kind:'deepFish' as const,resource:'food' as const,x:43.5,y:44.5,amount:225,variant:0};g.state.nodes.push(fish);
 for(const age of [1,2,3,4]){p.age=age;near(gatherRate(p,fish,'fishingShip'),.49*(1+.05*age));}
 for(const t of ['fishingLines','gillnets'] as const)g.completeResearch(1,t);near(gatherRate(p,fish,'fishingShip'),.49*1.2*1.1**2);
 g.command([ship.id],fish,fish.id);step(g,10);assert.ok(ship.carrying>7&&ship.carrying<7.2);assert.ok(fish.amount<218);
 for(const k of ['galley','warGalley','galleon'] as const)assert.equal(unitStats(k,p).vision,UNITS[k].vision!+4);assert.equal(unitStats('fireShip',p).vision,UNITS.fireShip.vision);
 assert.equal(g.train(dock.id,'fishingShip'),null);step(g,40.1);assert.equal(g.units(1).filter(u=>u.kind==='fishingShip').length,2);
});

test('paid Yasama adds actual tower projectiles, raises the garrison cap and leaves Castles unchanged',()=>{
 const g=field(),castle=g.addBuilding('castle',1,30,50),tower=g.addBuilding('tower',1,40.5,40.5),target=g.addUnit('knight',2,44.5,40.5);target.hp=target.maxHp=1000;stop(g,target);
 assert.equal(buildingVolley(tower,g.state),1);assert.equal(g.research(castle.id,'yasama'),null);step(g,40.1);assert.equal(buildingVolley(tower,g.state),3);assert.equal(buildingVolley(castle,g.state),5);
 tower.cooldown=0;g.state.projectiles=[];g.command([tower.id],target,target.id);g.tick(.1);assert.equal(g.state.projectiles.filter(p=>p.sourceId===tower.id).length,3);
 for(let i=0;i<5;i++){const u=g.addUnit('handCannoneer',1,40,40);u.garrisonedIn=tower.id;tower.garrison.push(u.id);}g.completeResearch(1,'fletching');assert.equal(buildingVolley(tower,g.state),7);
 for(const t of ['guardTower','keep'] as const){g.completeResearch(1,t);assert.equal(buildingVolley(tower,g.state),7);}
 assert.equal(g.state.players[1].resources.food,9700);assert.equal(g.state.players[1].resources.wood,9700);
});

test('paid Kataparuto speeds explicit deployment, saved packing, attack deployment and movement packing',()=>{
 const g=field(),p=g.state.players[1],castle=g.addBuilding('castle',1,32,50),u=g.addUnit('trebuchet',1,40.5,40.5);stop(g,u);
 assert.equal(g.research(castle.id,'kataparuto'),'Requires Imperial Age.');g.completeResearch(1,'imperialAge');assert.equal(g.research(castle.id,'kataparuto'),null);step(g,60.1);near(unitStats('trebuchet',p,u).cooldown,10*.75);
 g.setOrder(u,{type:'unpack'});step(g,1.2);assert.equal(u.packed,true);step(g,.1);assert.equal(u.packed,false);
 g.setOrder(u,{type:'pack'});step(g,.7);const loaded=Game.deserialize(g.serialize());loaded.aiEnabled=false;const copy=loaded.get(u.id) as Unit;step(loaded,.6);assert.equal(copy.packed,true);
 const target=loaded.addBuilding('house',2,50,40);loaded.command([copy.id],target,target.id);step(loaded,1.3);assert.equal(copy.packed,false);step(loaded,UNIT_WEAPONS.trebuchet!.delay+.2);assert.ok(loaded.state.projectiles.some(p=>p.sourceId===copy.id));
 loaded.command([copy.id],{x:44.5,y:40.5});step(loaded,1.2);assert.equal(copy.packed,false);step(loaded,.2);assert.equal(copy.packed,true);assert.ok(copy.x>40.5);
 loaded.setOrder(copy,{type:'attackGround',x:50,y:40});step(loaded,1.3);assert.equal(copy.packed,false);
 assert.equal(p.resources.wood,9450);assert.equal(p.resources.gold,9700);
});

test('Japanese AI buys Yasama in Castle Age, then elite Samurai and Kataparuto in Imperial Age',()=>{
 const g=field(2),p=g.state.players[2],castle=g.addBuilding('castle',2,42,42);g.rebuildGrid();
 updateAI(g);assert.equal(castle.queue[0]?.kind,'yasama');assert.deepEqual(castle.queue[0]?.paidCost,{food:300,wood:300});
 step(g,40.1);assert.ok(p.techs.includes('yasama'));assert.ok(!p.techs.includes('eliteSamurai'));assert.ok(!p.techs.includes('kataparuto'));
 g.completeResearch(2,'imperialAge');g.completeResearch(2,'conscription');updateAI(g);
 assert.equal(castle.queue[0]?.kind,'eliteSamurai');assert.deepEqual(castle.queue[0]?.paidCost,{food:750,gold:650});
 step(g,60.1);assert.ok(p.techs.includes('eliteSamurai'));updateAI(g);
 assert.equal(castle.queue[0]?.kind,'kataparuto');assert.deepEqual(castle.queue[0]?.paidCost,{wood:550,gold:300});
 step(g,60.1);assert.ok(p.techs.includes('kataparuto'));assert.equal(castle.queue.length,0);
});

test('Japanese AI produces Samurai and cavalry archers, and snapshots expose charge only to its owner',()=>{
 const g=field(2),p=g.state.players[2];p.age=4;g.state.ai.raids=1;
 for(const t of ['eliteSamurai','yasama','kataparuto','conscription','crossbowman','arbalester','eliteSkirmisher'] as const)g.completeResearch(2,t);
 const castle=g.addBuilding('castle',2,42,42),archery=g.addBuilding('archery',2,50,42);g.addUnit('trebuchet',2,45,46);g.addUnit('trebuchet',2,46,46);g.rebuildGrid();updateAI(g);
 assert.equal(castle.queue[0]?.kind,'eliteSamurai');assert.equal(archery.queue[0]?.kind,'cavalryArcher');step(g,7);const u=g.units(2).find(u=>u.kind==='eliteSamurai')!;assert.ok(u);u.charge=.35;
 assert.equal(playerView(g.state,2).units.find(x=>x.id===u.id)?.charge,.35);assert.equal(playerView(g.state,1).units.find(x=>x.id===u.id)?.charge,undefined);
});
