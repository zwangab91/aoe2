import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Game} from '../src/game/engine';
import {BUILDINGS,CIVILIZATIONS,TECHS,UNITS} from '../src/game/data';
import {UNIT_COMBAT} from '../src/game/combat-classes';
import {UNIT_WEAPONS} from '../src/game/ranged-data';
import {attackDamage,gatherRate,isMountedArcher,techRequirement,unitRequirement,unitStats} from '../src/game/rules';
import {updateAI} from '../src/game/opponent';
import {playerView} from '../src/network/view';
import type {Building,Civilization,Owner,ResourceNode,Tech,Unit,UnitKind} from '../src/game/types';
const ref=JSON.parse(readFileSync(new URL('./fixtures/de-mongols-reference.json',import.meta.url),'utf8'));
const step=(g:Game,n:number)=>{for(let i=0;i<Math.round(n*10);i++)g.tick(.1);};
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
function field(owner:Owner=1){
 const g=new Game(803,'standard',{civilization:owner===1?'mongols':'britons',enemyCivilization:owner===2?'mongols':'britons',victory:'conquest'});g.aiEnabled=false;g.state.ai.nextThink=g.state.ai.nextRaid=g.state.fogTimer=1e9;
 g.state.units=[];g.state.buildings=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);
 for(const seat of [1,2] as const){g.addBuilding('townCenter',seat,seat===1?10:85,10);g.state.players[seat].resources={food:10000,wood:10000,gold:10000,stone:10000};}g.rebuildGrid();return g;
}

test('Mongols and regional Steppe Lancers match the current pinned roster, statistics, prices and counter classes',()=>{
 const g=field(),p=g.state.players[1];p.age=4;p.techs=Object.keys(TECHS) as Tech[];
 assert.equal(ref.primarySource.gameUpdate,188329);assert.equal(ref.primarySource.treeBlob,'f81c2fce341f2ff7db4fdd53e931a407791c9917');assert.match(ref.civilizationHelp,/20\/30%/);
 for(const [kind,r] of Object.entries(ref.units) as [UnitKind,any][]){const d=UNITS[kind];assert.deepEqual([d.hp,d.attack,d.range,d.speed,d.armor,d.pierceArmor,d.cooldown,d.trainTime,d.vision],[r.HP,r.Attack,r.Range,r.Speed,r.MeleeArmor,r.PierceArmor,r.ReloadTime,r.TrainTime,r.LineOfSight]);assert.deepEqual(d.cost,Object.fromEntries(Object.entries(r.Cost).map(([k,v])=>[k.toLowerCase(),v])));const classes=(a:any[])=>Object.fromEntries([...a].sort((a,b)=>Number(a.Amount!==0)-Number(b.Amount!==0)).map(a=>[a.Class,a.Amount]));assert.deepEqual(UNIT_COMBAT[kind as 'mangudai'].attacks,classes(r.Attacks));assert.deepEqual(UNIT_COMBAT[kind as 'mangudai'].armors,classes(r.Armours));}
 for(const [kind,r] of Object.entries(ref.techs) as [Tech,any][]){assert.deepEqual(TECHS[kind].cost,Object.fromEntries(Object.entries(r.Cost).map(([k,v])=>[k.toLowerCase(),v])));assert.equal(TECHS[kind].time,r.ResearchTime);}
 for(const [kind,available] of Object.entries(ref.availability.units))assert.equal(unitRequirement(kind as UnitKind,p)===null,available,kind);
 for(const [kind,available] of Object.entries(ref.availability.techs))assert.equal(techRequirement(kind as Tech,1,g.state)!=='Unavailable to this civilization.',available,kind);
 assert.equal(Object.keys(ref.availability.units).length,95);assert.equal(Object.keys(ref.availability.techs).length,149);
 for(const civilization of Object.keys(CIVILIZATIONS) as Civilization[]){p.civilization=civilization;for(const kind of ['mangudai','eliteMangudai','steppeLancer','eliteSteppeLancer'] as const)assert.equal(unitRequirement(kind,p)===null,civilization==='mongols',`${civilization} ${kind}`);}
});

test('both Mongol seats apply age HP before Bloodlines in either research order and preserve existing damage',()=>{
 for(const owner of [1,2] as const)for(const bloodlinesFirst of [false,true]){const g=field(owner),p=g.state.players[owner],u=g.addUnit('steppeLancer',owner,40,40);u.hp-=10;u.stance='noAttack';
  if(bloodlinesFirst)g.completeResearch(owner,'bloodlines');g.completeResearch(owner,'castleAge');if(!bloodlinesFirst)g.completeResearch(owner,'bloodlines');assert.equal(u.maxHp,92);assert.equal(u.hp,82);
  g.completeResearch(owner,'imperialAge');assert.equal(u.maxHp,98);assert.equal(u.hp,88);g.completeResearch(owner,'eliteSteppeLancer');assert.equal(u.kind,'eliteSteppeLancer');assert.equal(u.maxHp,124);assert.equal(u.hp,114);
  const s=Game.deserialize(g.serialize());assert.equal((s.get(u.id) as Unit).hp,114);assert.equal(unitStats('hussar',s.state.players[owner]).hp,118);assert.equal(unitStats('knight',p).hp,120);assert.equal(unitStats('mangudai',p).hp,80);
 }
 const g=field(),p=g.state.players[1];for(const age of [1,2,3,4]){p.age=age;assert.equal(unitStats('steppeLancer',p).hp,[60,60,72,78][age-1]);assert.equal(unitStats('scout',p).hp,[45,45,54,59][age-1]);}
});

test('Mongol hunters gather faster in actual work and keep ordinary food, wood and carrying rules',()=>{
 for(const owner of [1,2] as const)for(const kind of ['boar','deer'] as const){const g=field(owner),p=g.state.players[owner],n:ResourceNode={entity:'resource',id:g.state.nextId++,kind,resource:'food',x:40.5,y:40.5,amount:1000,hp:0,variant:0};g.state.nodes.push(n);const u=g.addUnit('villager',owner,40.5,40.5);g.setOrder(u,{type:'gather',target:n.id});step(g,10);near(u.carrying,5.712);assert.equal(p.resources.food,10000);const s=Game.deserialize(g.serialize());s.aiEnabled=false;step(s,10);near((s.get(u.id) as Unit).carrying,11.424);
  for(const resource of ['tree','sheep','berries','gold','stone'] as const){const source={...n,kind:resource};near(gatherRate(p,source),gatherRate({...p,civilization:'byzantines'},source));}
 }
});

test('Scout-line team sight reveals two extra tiles without granting the bonus to other mounted units',()=>{
 const g=field(),u=g.addUnit('scout',1,40.5,40.5);g.state.fog.fill(0);g.updateFog();const at=(x:number)=>g.state.fog[40*g.state.size+x];assert.equal(unitStats('scout',g.state.players[1]).vision,6);assert.equal(at(45),2);assert.equal(at(47),0);
 g.state.players[1].civilization='britons';g.state.fog.fill(0);g.updateFog();assert.equal(at(45),0);g.state.players[1].civilization='mongols';g.completeResearch(1,'imperialAge');g.completeResearch(1,'hussar');assert.equal(unitStats('hussar',g.state.players[1]).vision,12);assert.equal(unitStats('mangudai',g.state.players[1]).vision,6);assert.ok(g.get(u.id));
});

test('Mongol reload stacks with the Mangudai-specific Thumb Ring multiplier and excludes mounted gunpowder',()=>{
 const g=field(),p=g.state.players[1];for(const [kind,d] of Object.entries(UNITS) as [UnitKind,typeof UNITS.mangudai][])near(unitStats(kind,p).cooldown,d.cooldown*(isMountedArcher(kind)?.8:1));
 g.completeResearch(1,'thumbRing');near(unitStats('mangudai',p).cooldown,1.428);near(unitStats('eliteMangudai',p).cooldown,1.428);near(unitStats('cavalryArcher',p).cooldown,1.44);near(unitStats('conquistador',p).cooldown,UNITS.conquistador.cooldown);assert.equal(unitStats('mangudai',p).accuracy,100);
 const converted={...p,civilization:'britons' as const};near(unitStats('mangudai',converted).cooldown,1.785);
});

test('paid Mangudai and Lancer upgrades retain queues, damage, ages and one-time spending through Continue',()=>{
 for(const owner of [1,2] as const)for(const [kind,elite,building] of [['mangudai','eliteMangudai','castle'],['steppeLancer','eliteSteppeLancer','stable']] as const){let g=field(owner);g.completeResearch(owner,'castleAge');const b=g.addBuilding(building,owner,35,35);g.addBuilding('house',owner,45,45);assert.equal(g.train(b.id,kind),null);step(g,UNITS[kind].trainTime+.1);const first=g.units(owner)[0];first.hp-=10;first.stance='noAttack';g.completeResearch(owner,'imperialAge');assert.equal(g.research(b.id,elite),null);assert.equal(g.train(b.id,kind),null);step(g,20);g=Game.deserialize(g.serialize());g.aiEnabled=false;step(g,TECHS[elite].time-20+.1);const upgraded=g.get(first.id) as Unit;assert.equal(upgraded.kind,elite);assert.equal(upgraded.maxHp-upgraded.hp,10);step(g,UNITS[kind].trainTime+.1);assert.equal(g.units(owner).filter(u=>u.kind===elite).length,2);
  const cost=UNITS[kind].cost,upgrade=TECHS[elite].cost;for(const resource of ['food','wood','gold','stone'] as const)assert.equal(g.state.players[owner].resources[resource],10000-2*(cost[resource]??0)-(upgrade[resource]??0));
 }
});

test('Mangudai release saved arrows after their pinned delay and retain siege counters after the shooter dies',()=>{
 const g=field();g.completeResearch(1,'castleAge');g.completeResearch(1,'thumbRing');const u=g.addUnit('mangudai',1,40.5,40.5),target=g.addUnit('ram',2,44,40.5);u.stance=target.stance='noAttack';g.rebuildGrid();g.command([u.id],target,target.id);step(g,.4);assert.equal(g.state.projectiles.length,0);step(g,.1);assert.equal(g.state.projectiles.length,1);const damage=attackDamage(u,target,g.state);assert.equal(damage,3);assert.equal(UNIT_WEAPONS.mangudai?.accuracy,95);assert.equal(UNIT_WEAPONS.mangudai?.delay,ref.units.mangudai.AttackDelaySeconds);assert.equal(UNIT_WEAPONS.mangudai?.speed,7);
 const s=Game.deserialize(g.serialize());s.aiEnabled=false;assert.deepEqual(s.state.projectiles,g.state.projectiles);s.deleteEntity(u.id);step(s,1);assert.equal((s.get(target.id) as Unit).hp,UNITS.ram.hp-damage);assert.equal(s.state.projectiles.length,0);
 const elite=g.addUnit('eliteMangudai',1,40,45);assert.equal(attackDamage(elite,target,g.state),5);const lancer=g.addUnit('steppeLancer',1,42,45),spear=g.addUnit('spearman',2,43,45),skirm=g.addUnit('eliteSkirmisher',2,43,44);assert.ok(attackDamage(spear,lancer,g.state)>=17);assert.ok(attackDamage(skirm,u,g.state)>UNITS.eliteSkirmisher.attack);
});

test('Steppe Lancers hit from one tile away without switching to projectile combat',()=>{
 const g=field();g.completeResearch(1,'castleAge');const u=g.addUnit('steppeLancer',1,40.5,40.5),v=g.addUnit('villager',2,41.5,40.5);u.stance=v.stance='noAttack';g.rebuildGrid();g.command([u.id],v,v.id);step(g,.1);assert.equal(v.hp,16);near(u.x,40.5);assert.equal(g.state.projectiles.length,0);
});

test('paid Drill changes actual Workshop movement, leaves Trebuchets unchanged and retains additive Ram cargo speed',()=>{
 let g=field();g.completeResearch(1,'imperialAge');const castle=g.addBuilding('castle',1,25,25),ram=g.addUnit('ram',1,40.5,40.5),treb=g.addUnit('trebuchet',1,40.5,60.5);ram.stance=treb.stance='noAttack';assert.equal(g.research(castle.id,'drill'),null);step(g,30);g=Game.deserialize(g.serialize());g.aiEnabled=false;step(g,30.1);const p=g.state.players[1];assert.deepEqual(p.resources,{food:10000,wood:9500,gold:9550,stone:10000});
 for(const [kind,d] of Object.entries(UNITS) as [UnitKind,typeof UNITS.ram][]){const base=unitStats(kind,{...p,techs:p.techs.filter(t=>t!=='drill')}).speed;near(unitStats(kind,p).speed,base*(d.building==='siegeWorkshop'?1.5:1));};
 const r=g.get(ram.id) as Unit,t=g.get(treb.id) as Unit;g.command([r.id],{x:50.5,y:40.5});g.command([t.id],{x:50.5,y:60.5});step(g,2);assert.ok(r.x>42.2&&r.x<42.4);assert.ok(t.x>42&&t.x<42.2);near(unitStats('siegeRam',p,{cargo:[1,2,3,4,5,6],packed:false,militaryKills:0}).speed,1.2);
});

test('paid Nomads preserves completed housing across deletion, combat losses, saving and repeated cleanup',()=>{
 for(const owner of [1,2] as const){let g=field(owner);g.completeResearch(owner,'castleAge');const castle=g.addBuilding('castle',owner,25,25),old=g.addBuilding('house',owner,35,35);g.deleteEntity(old.id,owner);step(g,.1);const before=g.capacity(owner);assert.equal(g.research(castle.id,'nomads'),null);step(g,20);g=Game.deserialize(g.serialize());g.aiEnabled=false;step(g,20.1);assert.equal(g.capacity(owner),before);assert.deepEqual(g.state.players[owner].resources,{food:10000,wood:9700,gold:9850,stone:10000});
  const a=g.addBuilding('house',owner,40,40),b=g.addBuilding('house',owner,45,45),unfinished=g.addBuilding('house',owner,50,50,false);g.rebuildGrid();const capacity=g.capacity(owner);g.deleteEntity(a.id,owner);assert.equal(g.capacity(owner),capacity);g=Game.deserialize(g.serialize());g.aiEnabled=false;step(g,.1);assert.equal(g.capacity(owner),capacity);assert.equal(g.state.players[owner].nomadsHousing,5);
  (g.get(b.id) as Building).hp=1;const foe=g.addUnit('knight',owner===1?2:1,46,45);foe.stance='noAttack';g.updateFog();g.command([foe.id],b,b.id,false,false,undefined,foe.owner);step(g,3);assert.equal(g.get(b.id),undefined);assert.equal(g.capacity(owner),capacity);assert.equal(g.state.players[owner].nomadsHousing,10);g.deleteEntity(unfinished.id,owner);step(g,1);assert.equal(g.state.players[owner].nomadsHousing,10);
  g.deleteEntity(castle.id,owner);step(g,.1);assert.equal(g.capacity(owner),capacity-(BUILDINGS.castle.population??0));const s=Game.deserialize(g.serialize());s.aiEnabled=false;step(s,1);assert.equal(s.capacity(owner),g.capacity(owner));assert.equal(s.state.players[owner].nomadsHousing,10);
 }
});

test('Nomads retains newly built and converted-away housing while respecting the ceiling and ownership privacy',()=>{
 const g=field();g.completeResearch(1,'castleAge');g.completeResearch(1,'nomads');const worker=g.addUnit('villager',1,40.5,40.5);const result=g.place('house',42,42,[worker.id]);assert.equal(typeof result,'object');step(g,35);const house=g.get((result as Building).id) as Building;assert.equal(house.progress,1);const capacity=g.capacity(1);g.completeResearch(2,'redemption');const monk=g.addUnit('monk',2,house.x+1,house.y);monk.stance='noAttack';g.rebuildGrid();g.command([monk.id],house,house.id,false,false,undefined,2);step(g,20);assert.equal(house.owner,2);assert.equal(g.capacity(1),capacity);assert.equal(g.state.players[1].nomadsHousing,5);assert.equal(playerView(g.state,1).players[1].nomadsHousing,5);assert.equal(playerView(g.state,2).players[2].nomadsHousing,undefined);assert.ok(!playerView(g.state,2).players[2].techs.includes('nomads'));
 g.state.options.populationLimit=25;for(let i=0;i<8;i++){const h=g.addBuilding('house',1,55,55);g.deleteEntity(h.id);step(g,.1);}assert.equal(g.state.players[1].nomadsHousing,25);assert.equal(g.capacity(1),25);g.deleteEntity(g.buildings(1)[0].id);step(g,.1);assert.equal(g.capacity(1),25);
});

test('Nomads saved housing rejects malformed totals and old saves continue without invented retained capacity',()=>{
 const g=field();g.completeResearch(1,'nomads');const raw=JSON.parse(g.serialize());assert.equal(Game.deserialize(JSON.stringify(raw)).capacity(1),5);
 for(const amount of [-5,1,2.5,Infinity,'5',null,205]){const s=structuredClone(raw);s.players[1].nomadsHousing=amount;assert.throws(()=>Game.deserialize(JSON.stringify(s)));}
 const valid=structuredClone(raw);valid.players[1].nomadsHousing=10;assert.equal(Game.deserialize(JSON.stringify(valid)).capacity(1),15);valid.players[1].techs=[];assert.throws(()=>Game.deserialize(JSON.stringify(valid)));
});

test('a House deleted just before Nomads completes earns no retrospective housing during cleanup or Continue',()=>{
 for(const save of [false,true]){let g=field();g.completeResearch(1,'castleAge');const castle=g.addBuilding('castle',1,25,25),house=g.addBuilding('house',1,40,40);assert.equal(g.research(castle.id,'nomads'),null);castle.queue[0].elapsed=castle.queue[0].duration-.05;g.deleteEntity(house.id);assert.equal(g.capacity(1),25);if(save){g=Game.deserialize(g.serialize());g.aiEnabled=false;}step(g,.1);assert.ok(g.state.players[1].techs.includes('nomads'));assert.equal(g.capacity(1),25);assert.equal(g.state.players[1].nomadsHousing,undefined);}
});

test('Mongol AI pays for unique research and trains its upgraded unique and regional cavalry',()=>{
 const first=field(2);first.completeResearch(2,'castleAge');const castle=first.addBuilding('castle',2,35,35);first.addUnit('villager',2,50,50);first.state.ai.nextThink=0;updateAI(first);assert.ok(castle.queue.some(q=>q.kind==='nomads'));step(first,40.1);assert.ok(first.state.players[2].techs.includes('nomads'));assert.equal(first.state.players[2].resources.wood<=9700,true);
 const g=field(2);g.completeResearch(2,'imperialAge');for(const [kind,available] of Object.entries(ref.availability.techs))if(available)g.completeResearch(2,kind as Tech);const c=g.addBuilding('castle',2,35,35),stable=g.addBuilding('stable',2,45,45);g.addUnit('villager',2,55,55);g.addUnit('trebuchet',2,30,40);g.addUnit('trebuchet',2,30,45);g.state.ai.nextThink=0;updateAI(g);assert.ok(c.queue.some(q=>q.kind==='eliteMangudai'));assert.ok(stable.queue.some(q=>q.kind==='eliteSteppeLancer'));step(g,30);assert.ok(g.units(2).some(u=>u.kind==='eliteMangudai'));assert.ok(g.units(2).some(u=>u.kind==='eliteSteppeLancer'));
});
