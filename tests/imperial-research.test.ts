import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { CIVILIZATIONS, TECHS } from '../src/game/data';
import { attackDamage, buildingStats, buildingVolley, combatStats, isMountedArcher, techRequirement, unitStats } from '../src/game/rules';
import { updateAI } from '../src/game/opponent';
import type { Civilization, Tech, Unit, UnitKind } from '../src/game/types';

const ref=JSON.parse(readFileSync(new URL('./fixtures/de-imperial-research-reference.json',import.meta.url),'utf8'));
const step=(g:Game,s:number)=>{for(let i=0;i<Math.round(s*10);i++)g.tick(.1);};
function field(civilization:Civilization='japanese'){
  const g=new Game(803,'standard',{civilization,enemyCivilization:civilization});g.aiEnabled=false;g.state.units=[];g.state.buildings=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);g.state.fogTimer=1e9;
  for(const owner of [1,2] as const){const p=g.state.players[owner];p.age=4;p.resources={food:10000,wood:10000,gold:10000,stone:10000};g.addBuilding('townCenter',owner,owner===1?8:80,8);}
  g.rebuildGrid();return g;
}

test('Imperial research prices, producers, availability and portrait indices match all eight current DE trees',()=>{
  assert.equal(ref.primarySource.gameUpdate,188329);const g=field(),p=g.state.players[1],ui=JSON.parse(readFileSync('assets/de-ui-source.json','utf8'));
  for(const tech of ['arrowslits','parthianTactics'] as const){const d=TECHS[tech],r=ref.technologies[tech];assert.deepEqual(d.cost,Object.fromEntries(Object.entries(r.Cost).map(([k,v])=>[k.toLowerCase(),v])));assert.equal(d.time,r.ResearchTime);
    for(const civ of Object.keys(CIVILIZATIONS) as Civilization[]){p.civilization=civ;const n=ref.trees[tech][civ];assert.equal(d.age,n.age_id);assert.equal(n.building_id,tech==='arrowslits'?209:87);assert.equal(techRequirement(tech,1,g.state)===null,n.node_status==='ResearchedCompleted');assert.equal(ui.icons['tech:'+tech],`img/Tech/${n.picture_index}.png`);assert.equal(n.link_id,null);}
    assert.deepEqual(d.requires,[],'neither technology requires a unit/tower upgrade');
  }
  assert.match(ref.help.arrowslits,/Watch Towers \+1, Guard Towers \+2, Keeps and Donjons \+3/);
  assert.match(ref.help.parthianTactics,/\+1 melee\/\+2 pierce armor; \+2 attack vs. Spearman/);
});

test('research enforces age and producer, refunds exact costs, and completes once after a partial save',()=>{
  for(const tech of ['arrowslits','parthianTactics'] as const){const g=field(),p=g.state.players[1],d=TECHS[tech],b=g.addBuilding(d.building,1,32.5,32.5),wrong=g.addBuilding('barracks',1,40.5,32.5);g.rebuildGrid();p.age=3;
    assert.match(g.research(b.id,tech)!,/Imperial/);p.age=4;assert.ok(g.research(wrong.id,tech));assert.equal(g.research(b.id,tech),null);assert.equal(g.research(b.id,tech),'Already researched or queued.');step(g,10);
    assert.equal(g.cancelProduction(b.id,0),true);assert.deepEqual(p.resources,{food:10000,wood:10000,gold:10000,stone:10000});assert.equal(g.research(b.id,tech),null);step(g,d.time-.1);assert.ok(!p.techs.includes(tech));
    const loaded=Game.deserialize(g.serialize());loaded.aiEnabled=false;step(loaded,.2);assert.equal(loaded.state.players[1].techs.filter(t=>t===tech).length,1);for(const [r,c] of Object.entries(d.cost))assert.equal(loaded.state.players[1].resources[r as 'food'],10000-c!);
    const unavailable=field(tech==='arrowslits'?'goths':'britons'),bad=unavailable.addBuilding(d.building,1,32.5,32.5);assert.equal(unavailable.research(bad.id,tech),'Unavailable to this civilization.');
  }
});

test('Arrowslits scales with tower upgrades in either research order and stacks with existing arrow technologies',()=>{
  for(const first of [true,false]){const g=field('britons'),p=g.state.players[1],tower=g.addBuilding('tower',1,40.5,40.5),future=g.addBuilding('tower',1,50.5,40.5);
    for(const [upgrade,base,bonus] of [[null,5,1],['guardTower',7,2],['keep',8,3]] as const){if(upgrade)g.completeResearch(1,upgrade);p.techs=p.techs.filter(t=>t!=='arrowslits');assert.equal(buildingStats('tower',p).attack,base);
      g.completeResearch(1,'arrowslits');assert.equal(buildingStats('tower',p).attack,base+bonus);assert.equal(combatStats(tower,p).attacks[3],base+bonus);assert.equal(combatStats(future,p).attacks[3],base+bonus);assert.equal(combatStats(tower,p).attacks[16],base);
      if(first&&upgrade)p.techs=p.techs.filter(t=>t!==upgrade);if(first&&upgrade)g.completeResearch(1,upgrade);assert.equal(buildingStats('tower',p).attack,base+bonus);
    }
    for(const t of ['fletching','bodkinArrow','bracer','chemistry','yeomen'] as Tech[])g.completeResearch(1,t);assert.equal(buildingStats('tower',p).attack,17);
    const loaded=Game.deserialize(g.serialize());assert.equal(buildingStats('tower',loaded.state.players[1]).attack,17);
  }
});

test('Arrowslits leaves Castle, Town Center, Bombard Tower and non-shooting buildings unchanged',()=>{
  const g=field(),p=g.state.players[1];const kinds=['castle','townCenter','bombardTower','outpost','gate','house'] as const;const before=kinds.map(k=>buildingStats(k,p));g.completeResearch(1,'arrowslits');assert.deepEqual(kinds.map(k=>buildingStats(k,p)),before);
});

test('Parthian Tactics improves class-36 archers and spearman counters without buffing gunpowder, cavalry or foot archers',()=>{
  const g=field(),p=g.state.players[1],spear=g.addUnit('halberdier',2,50,50),archer=g.addUnit('archer',2,50,52);
  const kinds=['cavalryArcher','heavyCavalryArcher','mountedCrossbowman','heavyMountedCrossbowman','conquistador','eliteConquistador','knight','missionary','archer'] as UnitKind[];
  for(const kind of kinds){const u=g.addUnit(kind,1,40,40);p.techs=[];const before=unitStats(kind,p),damage=attackDamage(u,spear,g.state),ordinary=attackDamage(u,archer,g.state);g.completeResearch(1,'parthianTactics');const after=unitStats(kind,p),eligible=isMountedArcher(kind);
    if(ref.unitClasses[kind])assert.equal(eligible,ref.unitClasses[kind].class===36);assert.equal(after.armor,before.armor+Number(eligible));assert.equal(after.pierceArmor,before.pierceArmor+2*Number(eligible));assert.equal(attackDamage(u,spear,g.state),damage+2*Number(eligible));assert.equal(attackDamage(u,archer,g.state),ordinary);
  }
  p.techs=['parthianTactics','paddedArcherArmor','leatherArcherArmor','ringArcherArmor'];const u=g.addUnit('cavalryArcher',1,40,40);assert.equal(unitStats(u.kind,p).armor,4);assert.equal(unitStats(u.kind,p).pierceArmor,6);g.completeResearch(1,'heavyCavalryArcher');assert.equal(u.kind,'heavyCavalryArcher');assert.equal(unitStats(u.kind,p).armor,5);assert.equal(combatStats(u,p).attacks[27],6);
  const loaded=Game.deserialize(g.serialize());assert.equal(unitStats((loaded.get(u.id) as Unit).kind,loaded.state.players[1]).pierceArmor,6);
});

test('tower and cavalry arrows preserve pre-research profiles in flight and apply new damage on subsequent volleys',()=>{
  for(const tech of ['arrowslits','parthianTactics'] as const){const g=field(),p=g.state.players[1],u=tech==='arrowslits'?g.addBuilding('tower',1,40.5,40.5):g.addUnit('cavalryArcher',1,40.5,40.5),target=g.addUnit('halberdier',2,44.5,40.5);target.stance='noAttack';target.hp=target.maxHp=1000;g.completeResearch(1,'thumbRing');g.rebuildGrid();g.command([u.id],target,target.id);
    for(let i=0;i<20&&!g.state.projectiles.length;i++)g.tick(.1);const shot=g.state.projectiles.find(s=>s.sourceId===u.id)!;assert.ok(shot);const attackClass=tech==='arrowslits'?3:27,before=shot.attacks[attackClass]!;g.completeResearch(1,tech);assert.equal(shot.attacks[attackClass],before);u.cooldown=100;
    const loaded=Game.deserialize(g.serialize());loaded.aiEnabled=false;assert.equal(loaded.state.projectiles.find(s=>s.id===shot.id)!.attacks[attackClass],before);step(loaded,1);const copy=loaded.get(u.id) as Unit;copy.cooldown=0;
    for(let i=0;i<20&&!loaded.state.projectiles.some(s=>s.sourceId===u.id);i++)loaded.tick(.1);const next=loaded.state.projectiles.find(s=>s.sourceId===u.id)!;assert.ok(next);assert.equal(next.attacks[attackClass],before+(tech==='arrowslits'?1:2));
  }
});

test('Arrowslits and Yasama keep separate attack and extra-arrow effects',()=>{
  const g=field(),p=g.state.players[1],tower=g.addBuilding('tower',1,40.5,40.5);g.completeResearch(1,'yasama');g.completeResearch(1,'keep');assert.equal(buildingVolley(tower,g.state),3);g.completeResearch(1,'arrowslits');assert.equal(buildingVolley(tower,g.state),3);assert.equal(buildingStats('tower',p).attack,11);
});

test('AI researches Imperial defenses and mounted-archer tactics only when relevant units are present',()=>{
  const g=field(),p=g.state.players[2],range=g.addBuilding('archery',2,30.5,30.5),university=g.addBuilding('university',2,36.5,30.5);p.techs=['crossbowman','arbalester','eliteSkirmisher'];g.addUnit('cavalryArcher',2,45,45);g.addBuilding('tower',2,40.5,30.5);g.rebuildGrid();g.state.ai.nextThink=0;updateAI(g);
  assert.equal(range.queue[0]?.kind,'parthianTactics');assert.equal(university.queue[0]?.kind,'arrowslits');
});
