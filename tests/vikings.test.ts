import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Game} from '../src/game/engine';
import {BUILDINGS,CIVILIZATIONS,TECHS,UNITS} from '../src/game/data';
import {UNIT_COMBAT} from '../src/game/combat-classes';
import {UNIT_VOLLEYS,UNIT_WEAPONS} from '../src/game/ranged-data';
import {attackDamage,classDamage,combatStats,garrisonHealRate,isInfantry,techRequirement,unitRequirement,unitStats} from '../src/game/rules';
import {BERSERK_REGEN_PER_SECOND,LONGSHIP_SECONDARY_ATTACKS} from '../src/game/vikings';
import {updateAI} from '../src/game/opponent';
import type {Building,Civilization,Owner,Tech,Unit,UnitKind} from '../src/game/types';
const ref=JSON.parse(readFileSync(new URL('./fixtures/de-vikings-reference.json',import.meta.url),'utf8'));
const step=(g:Game,n:number)=>{for(let i=0;i<Math.round(n*10);i++)g.tick(.1);};
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
function field(owner:Owner=1){
 const g=new Game(803,'standard',{civilization:owner===1?'vikings':'britons',enemyCivilization:owner===2?'vikings':'britons',map:'coastal'});g.aiEnabled=false;g.state.ai.nextThink=g.state.ai.nextRaid=g.state.fogTimer=1e9;
 g.state.units=[];g.state.buildings=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);
 for(let y=0;y<g.state.size;y++)for(let x=40;x<65;x++)g.state.terrain[y*g.state.size+x]=2;
 for(const seat of [1,2] as const){g.addBuilding('townCenter',seat,seat===1?10:80,10);g.addBuilding('castle',seat,seat===1?15:75,20);g.state.players[seat].resources={food:10000,wood:10000,gold:10000,stone:10000};}
 g.rebuildGrid();return g;
}

test('Vikings and regional Longships use the current pinned roster, prices, statistics and combat classes',()=>{
 const g=field(),p=g.state.players[1];p.age=4;p.techs=Object.keys(TECHS) as Tech[];
 assert.equal(ref.primarySource.gameUpdate,188329);assert.match(ref.civilizationHelp,/Infantry \+20% HP/);assert.doesNotMatch(ref.technologyHelp.chieftains,/gold|plunder/i);
 for(const [kind,r] of Object.entries(ref.units) as [UnitKind,any][]){const d=UNITS[kind];assert.deepEqual([d.hp,d.attack,d.speed,d.armor,d.pierceArmor,d.cooldown,d.trainTime,d.vision],[r.HP,r.Attack,r.Speed,r.MeleeArmor,r.PierceArmor,r.ReloadTime,r.TrainTime,r.LineOfSight]);assert.deepEqual(d.cost,Object.fromEntries(Object.entries(r.Cost).map(([k,v])=>[k.toLowerCase(),v])));assert.deepEqual(UNIT_COMBAT[kind as 'berserk'].attacks,Object.fromEntries(r.Attacks.map((a:any)=>[a.Class,a.Amount])));assert.deepEqual(UNIT_COMBAT[kind as 'berserk'].armors,Object.fromEntries(r.Armours.map((a:any)=>[a.Class,a.Amount])));}
 for(const [kind,r] of Object.entries(ref.techs) as [Tech,any][]){assert.deepEqual(TECHS[kind].cost,Object.fromEntries(Object.entries(r.Cost).map(([k,v])=>[k.toLowerCase(),v])));assert.equal(TECHS[kind].time,r.ResearchTime);}
 for(const [kind,available] of Object.entries(ref.availability.units))assert.equal(unitRequirement(kind as UnitKind,p)===null,available,kind);
 for(const [kind,available] of Object.entries(ref.availability.techs))assert.equal(techRequirement(kind as Tech,1,g.state)!=='Unavailable to this civilization.',available,kind);
 assert.equal(Object.keys(ref.availability.units).length,Object.values(UNITS).filter(u=>!u.scenarioOnly).length);assert.equal(Object.keys(ref.availability.techs).length,Object.values(TECHS).filter(t=>!t.legacy).length);
 for(const civilization of Object.keys(CIVILIZATIONS) as Civilization[]){p.civilization=civilization;assert.equal(unitRequirement('longship',p)===null,civilization==='vikings');assert.equal(unitRequirement('berserk',p)===null,civilization==='vikings');}
});

test('both seats earn free Wheelbarrow and Hand Cart at their age boundaries without costs or duplicate research after saving',()=>{
 for(const owner of [1,2] as const){let g=field(owner);const p=g.state.players[owner],town=g.buildings(owner)[0];assert.ok(!p.techs.includes('wheelbarrow'));g.addBuilding('mill',owner,25,30);g.addBuilding('barracks',owner,30,30);
  assert.equal(g.research(town.id,'feudal'),null);step(g,65);g=Game.deserialize(g.serialize());g.aiEnabled=false;step(g,65.1);const player=g.state.players[owner];assert.ok(player.techs.includes('wheelbarrow'));assert.ok(!player.techs.includes('handCart'));assert.equal(player.resources.food,9500);assert.equal(player.resources.wood,10000);near(unitStats('villager',player).speed,UNITS.villager.speed*1.1);
  const before={...player.resources};g.completeResearch(owner,'castleAge');assert.ok(player.techs.includes('handCart'));assert.deepEqual(player.resources,before);near(unitStats('villager',player).speed,UNITS.villager.speed*1.21);
  const loaded=Game.deserialize(g.serialize());assert.equal(loaded.state.players[owner].techs.filter(t=>t==='wheelbarrow').length,1);assert.equal(loaded.state.players[owner].techs.filter(t=>t==='handCart').length,1);assert.match(loaded.research(town.id,'handCart')!,/already/i);
 }
 const dm=new Game(803,'standard',{civilization:'vikings',mode:'deathMatch'});assert.ok(dm.state.players[1].techs.includes('wheelbarrow')&&dm.state.players[1].techs.includes('handCart'));
});

test('the Feudal infantry HP bonus updates damaged units without changing non-infantry or stacking again on later ages',()=>{
 const g=field(),p=g.state.players[1],militia=g.addUnit('militia',1,25,40);militia.hp-=10;militia.stance='noAttack';g.completeResearch(1,'feudal');assert.equal(militia.maxHp,48);assert.equal(militia.hp,38);
 for(const age of [1,2,3,4]){p.age=age;for(const [kind,d] of Object.entries(UNITS) as [UnitKind,typeof UNITS.berserk][])assert.equal(unitStats(kind,p).hp,isInfantry(kind)&&age>=2?Math.round(d.hp*1.2):d.hp,`${kind} ${age}`);}
 assert.equal(unitStats('berserk',p).hp,65);assert.equal(unitStats('eliteBerserk',p).hp,74);assert.equal(unitStats('horse',p).hp,50);
 g.completeResearch(1,'castleAge');assert.equal(militia.hp,38);g.completeResearch(1,'imperialAge');assert.equal(militia.hp,38);
});

test('Viking warship and Dock discounts respect ages, exclude economy ships and retain paid refunds through upgrades and saves',()=>{
 for(const owner of [1,2] as const){const g=field(owner),p=g.state.players[owner],dock=g.addBuilding('dock',owner,39,45);assert.equal(g.cost('building','dock',owner).wood,128);
  for(const age of [1,2,3,4]){p.age=age;const rate=age===1?1:1-.05*age;for(const kind of ['galley','longship','hulk','demolitionRaft'] as const){const base=UNITS[kind].cost;assert.deepEqual(g.cost('unit',kind,owner),Object.fromEntries(Object.entries(base).map(([k,n])=>[k,Math.round(n*rate)])));}for(const kind of ['fishingShip','tradeCog','transportShip'] as const)assert.deepEqual(g.cost('unit',kind,owner),UNITS[kind].cost);}
  p.age=3;assert.equal(g.train(dock.id,'longship'),null);assert.deepEqual(dock.queue[0].paidCost,{wood:85,gold:43});const stock={...p.resources};step(g,5);g.completeResearch(owner,'imperialAge');g.completeResearch(owner,'shipwright');assert.deepEqual(g.cost('unit','longship',owner),{wood:64,gold:40});
  const s=Game.deserialize(g.serialize());assert.equal(s.cancelProduction(dock.id,0,owner),true);assert.equal(s.state.players[owner].resources.wood,stock.wood+85);assert.equal(s.state.players[owner].resources.gold,stock.gold+43);
  assert.equal(g.cost('building','house',owner).wood,25);assert.equal(g.cost('building','dock',owner===1?2:1).wood,150);
 }
});

test('Berserks regenerate through orders, saving, garrisoning and a change of owner, without exceeding maximum health',()=>{
 const g=field();g.completeResearch(1,'castleAge');const u=g.addUnit('berserk',1,25,40);u.hp=20;u.stance='noAttack';g.command([u.id],{x:30,y:40});step(g,3);near(u.hp,22);
 let s=Game.deserialize(g.serialize());s.aiEnabled=false;step(s,3);const restored=s.get(u.id) as Unit;near(restored.hp,24);assert.equal(BERSERK_REGEN_PER_SECOND,ref.olderUnits[692].Creatable.RearAttackModifier/60);
 const castle=s.buildings(1).find(b=>b.kind==='castle')!;restored.x=castle.x;restored.y=castle.y;restored.garrisonedIn=castle.id;castle.garrison.push(restored.id);s.setOrder(restored,{type:'idle'});step(s,3);near(restored.hp,24+2+3*garrisonHealRate('castle',s.state.players[1]));
 s.ungarrison(castle.id);restored.owner=2;restored.x=75;restored.y=45;s.setOrder(restored,{type:'idle'});const before=restored.hp;step(s,3);near(restored.hp,before+2);restored.hp=restored.maxHp-.1;step(s,1);assert.equal(restored.hp,restored.maxHp);
});

test('paid Berserk production and Elite research retain queued upgrades, damage and one-time spending across saving',()=>{
 for(const owner of [1,2] as const){let g=field(owner);g.completeResearch(owner,'castleAge');const castle=g.buildings(owner).find(b=>b.kind==='castle')!;assert.equal(g.train(castle.id,'berserk'),null);step(g,14.1);const first=g.units(owner)[0];first.hp=20;first.stance='noAttack';g.completeResearch(owner,'imperialAge');assert.equal(g.research(castle.id,'eliteBerserk'),null);assert.equal(g.train(castle.id,'berserk'),null);step(g,20);
  g=Game.deserialize(g.serialize());g.aiEnabled=false;const health=(g.get(first.id) as Unit).hp;step(g,25.1);const elite=g.get(first.id) as Unit;assert.equal(elite.kind,'eliteBerserk');assert.equal(elite.maxHp,74);near(elite.hp,health+25.1*BERSERK_REGEN_PER_SECOND+9);step(g,14.1);assert.equal(g.units(owner).filter(u=>u.kind==='eliteBerserk').length,2);assert.deepEqual(g.state.players[owner].resources,{food:8795,wood:10000,gold:9485,stone:10000});}
});

test('Chieftains adds only the current cavalry and camel counters, and defeating a worker does not grant obsolete plunder gold',()=>{
 let g=field();g.completeResearch(1,'castleAge');const castle=g.buildings(1).find(b=>b.kind==='castle')!,berserk=g.addUnit('berserk',1,25,40),knight=g.addUnit('knight',2,30,40),camel=g.addUnit('camel',2,30,42),spear=g.addUnit('spearman',2,30,44);for(const u of g.state.units)u.stance='noAttack';
 const before=[attackDamage(berserk,knight,g.state),attackDamage(berserk,camel,g.state),attackDamage(berserk,spear,g.state)];assert.equal(g.research(castle.id,'chieftains'),null);step(g,20);g=Game.deserialize(g.serialize());g.aiEnabled=false;step(g,20.1);const b=g.get(berserk.id) as Unit;
 assert.deepEqual([attackDamage(b,g.get(knight.id) as Unit,g.state),attackDamage(b,g.get(camel.id) as Unit,g.state),attackDamage(b,g.get(spear.id) as Unit,g.state)],[before[0]+5,before[1]+4,before[2]]);
 const worker=g.addUnit('villager',2,26,40);worker.hp=1;worker.stance='noAttack';const gold=g.state.players[1].resources.gold;g.command([b.id],worker,worker.id);step(g,3);assert.equal(g.get(worker.id),undefined);assert.equal(g.state.players[1].resources.gold,gold);assert.equal(gold,9550);
});

test('Bogsveigar changes only Archer-line and Longship attacks after paid research and preserves its price through Continue',()=>{
 let g=field();g.completeResearch(1,'imperialAge');const p=g.state.players[1],castle=g.buildings(1).find(b=>b.kind==='castle')!;const kinds=['archer','crossbowman','arbalester','longship','eliteLongship','longbowman','skirmisher','cavalryArcher','hulk','berserk'] as const;const before=kinds.map(k=>unitStats(k,p).attack);
 assert.equal(g.research(castle.id,'bogsveigar'),null);step(g,20);g=Game.deserialize(g.serialize());g.aiEnabled=false;step(g,20.1);kinds.forEach((kind,i)=>assert.equal(unitStats(kind,g.state.players[1]).attack,before[i]+Number(i<5),kind));assert.deepEqual(g.state.players[1].resources,{food:9350,wood:10000,gold:9500,stone:10000});
});

test('Longship paid upgrades preserve damage and launch one current primary arrow plus three separately saved secondary shots',()=>{
 let g=field();g.completeResearch(1,'castleAge');const p=g.state.players[1],dock=g.addBuilding('dock',1,39,45);assert.equal(g.train(dock.id,'longship'),null);step(g,25.1);const ship=g.units(1)[0];ship.hp-=20;ship.stance='noAttack';g.completeResearch(1,'imperialAge');assert.equal(g.research(dock.id,'eliteLongship'),null);step(g,30);g=Game.deserialize(g.serialize());g.aiEnabled=false;step(g,30.1);const elite=g.get(ship.id) as Unit;assert.equal(elite.kind,'eliteLongship');assert.equal(elite.hp,110);assert.equal(elite.maxHp,130);assert.deepEqual(g.state.players[1].resources,{food:9250,wood:9915,gold:9482,stone:10000});
 for(const tech of ['fletching','bodkinArrow','bracer','chemistry','bogsveigar'] as const)g.completeResearch(1,tech);elite.x=45.5;elite.y=45.5;const target=g.addUnit('transportShip',2,50.5,45.5);target.hp=target.maxHp=1000;target.stance='noAttack';g.rebuildGrid();g.updateFog();g.command([elite.id],target,target.id);step(g,.1);
 assert.equal(g.state.projectiles.length,4);assert.equal(UNIT_VOLLEYS.eliteLongship?.count,ref.olderUnits[533].Creatable.TotalProjectiles);assert.equal(UNIT_WEAPONS.eliteLongship?.speed,Number(ref.olderUnits[512].Speed));const shots=g.state.projectiles;assert.equal(shots[0].attacks[3],12);for(const shot of shots.slice(1))assert.deepEqual(shot.attacks,LONGSHIP_SECONDARY_ATTACKS);
 const armor=combatStats(target,g.state.players[2]).armors,damage=shots.reduce((n,s)=>n+classDamage(s.attacks,armor),0);g.setOrder(elite,{type:'idle'});const saved=g.serialize();g=Game.deserialize(saved);g.aiEnabled=false;assert.deepEqual(g.state.projectiles,shots);g.deleteEntity(elite.id);step(g,1.1);near((g.get(target.id) as Unit).hp,1000-damage);assert.equal(g.state.projectiles.length,0);
});

test('Viking AI buys its unique research and produces upgraded infantry and Longships when research queues are clear',()=>{
 const first=field(2);first.completeResearch(2,'castleAge');const firstCastle=first.buildings(2).find(b=>b.kind==='castle')!;first.addUnit('villager',2,25,75);first.state.ai.nextThink=0;updateAI(first);assert.ok(firstCastle.queue.some(q=>q.kind==='chieftains'));step(first,40.1);assert.ok(first.state.players[2].techs.includes('chieftains'));
 const g=field(2);g.completeResearch(2,'imperialAge');const p=g.state.players[2],castle=g.buildings(2).find(b=>b.kind==='castle')!;for(const [kind,available] of Object.entries(ref.availability.techs))if(available)g.completeResearch(2,kind as Tech);
 for(const kind of ['mill','lumberCamp','miningCamp','barracks','archery','blacksmith','market','university'] as const)g.addBuilding(kind,2,10+Object.keys(BUILDINGS).indexOf(kind)*2,75);const dock=g.addBuilding('dock',2,39,60);g.addUnit('villager',2,25,75);g.addUnit('trebuchet',2,25,65);g.addUnit('trebuchet',2,28,65);g.addUnit('catapultGalleon',2,46,60);g.addUnit('catapultGalleon',2,50,60);for(let i=0;i<6;i++)g.addUnit('fishingShip',2,46+i,66);g.state.ai.nextThink=0;updateAI(g);
 assert.ok(castle.queue.some(q=>q.kind==='eliteBerserk'));assert.ok(dock.queue.some(q=>q.kind==='eliteLongship'));assert.ok(p.techs.includes('wheelbarrow')&&p.techs.includes('handCart'));step(g,30);assert.ok(g.units(2).some(u=>u.kind==='eliteBerserk'));assert.ok(g.units(2).some(u=>u.kind==='eliteLongship'));
});
