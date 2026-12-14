import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { updateAI } from '../src/game/opponent';
import { CIVILIZATIONS, TECHS } from '../src/game/data';
import { applyCommand, validCommand } from '../src/game/commands';
import { intelligenceView, spiesGold, treasonSignals, TREASON_GOLD, TREASON_SECONDS } from '../src/game/intelligence';
import { playerView } from '../src/network/view';
import { techRequirement } from '../src/game/rules';
import type { Civilization, GameMode, Owner } from '../src/game/types';
const ref=JSON.parse(readFileSync('tests/fixtures/de-intelligence-reference.json','utf8'));
const step=(g:Game,seconds:number)=>{for(let i=0;i<Math.round(seconds*10);i++)g.tick(.1);};
function field(mode:GameMode='randomMap'){
 const g=new Game(803,'standard',{mode,civilization:'britons',enemyCivilization:'franks'});g.aiEnabled=false;g.state.ai.nextThink=g.state.ai.nextRaid=1e9;g.state.fogTimer=1e9;
 g.state.units=[];g.state.buildings=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(0);g.state.opponentView.fog.fill(0);
 for(const owner of [1,2] as Owner[]){g.state.players[owner].age=4;g.state.players[owner].resources={food:5000,wood:5000,gold:5000,stone:5000};g.addBuilding('townCenter',owner,owner===1?8:80,owner===1?8:80);if(mode==='regicide')g.addUnit('king',owner,owner===1?10.5:78.5,owner===1?14.5:70.5);}
 g.rebuildGrid();g.updateFog();return g;
}
test('Spies prices, time, Castle age and eight supported trees match the current DE reference; Treason timing stays explicitly provisional',()=>{
 const g=field(),p=g.state.players[1],ui=JSON.parse(readFileSync('assets/de-ui-source.json','utf8'));assert.equal(ref.primarySource.gameUpdate,188329);assert.deepEqual(TECHS.spies.cost,{gold:ref.technology.Cost.Gold});assert.equal(TECHS.spies.time,ref.technology.ResearchTime);assert.equal(TECHS.spies.building,'castle');assert.equal(ref.technology.Repeatable,false);
 for(const civ of Object.keys(CIVILIZATIONS) as Civilization[]){p.civilization=civ;const n=ref.trees[civ];assert.equal(n.building_id,82);assert.equal(n.age_id,TECHS.spies.age);assert.equal(n.node_status,'ResearchedCompleted');assert.equal(ui.icons['tech:spies'],`img/Tech/${n.picture_index}.png`);assert.equal(techRequirement('spies',1,g.state),null);}
 assert.match(ref.help,/Gold,200.*enemy Villager/s);assert.match(ref.help,/Gold,400.*Treason/s);assert.match(ref.help,/few seconds/);assert.equal(TREASON_GOLD,400);assert.match(ref.implementationBoundary.status,/Provisional/);assert.equal(TREASON_SECONDS,ref.implementationBoundary.treasonSeconds);
});
test('Spies counts living enemy villagers including passengers, snapshots the paid cost, refunds exactly and completes a saved queue once',()=>{
 let g=field();const castle=g.addBuilding('castle',1,16,8),carrier=g.addBuilding('castle',2,80,72),p=g.state.players[1];const a=g.addUnit('villager',2,60.5,60.5),b=g.addUnit('villager',2,80.5,72.5);b.garrisonedIn=carrier.id;carrier.garrison.push(b.id);g.addUnit('villager',1,10.5,10.5);g.addUnit('knight',2,55.5,55.5);const dead=g.addUnit('villager',2,62.5,62.5);dead.hp=0;
 assert.equal(spiesGold(g.state,1),400);p.age=3;assert.match(g.research(castle.id,'spies')!,/Imperial/);p.age=4;castle.progress=.5;assert.ok(g.research(castle.id,'spies'));castle.progress=1;assert.equal(g.research(castle.id,'spies'),null);assert.equal(p.resources.gold,4600);assert.ok(g.research(castle.id,'spies'));a.hp=0;assert.equal(g.cost('tech','spies').gold,200);assert.equal(g.cancelProduction(castle.id,0),true);assert.equal(p.resources.gold,5000);
 assert.equal(g.research(castle.id,'spies'),null);step(g,.4);g=Game.deserialize(g.serialize());g.aiEnabled=false;step(g,.7);assert.equal(g.state.players[1].resources.gold,4800);assert.equal(g.state.players[1].techs.filter(t=>t==='spies').length,1);assert.equal(g.state.players[1].research.length,0);assert.ok(g.isPointVisible(carrier));
 const free=field(),c=free.addBuilding('castle',1,16,8);assert.equal(free.cost('tech','spies').gold,0);assert.equal(free.research(c.id,'spies'),null);assert.equal(free.state.players[1].resources.gold,5000);
});
test('Spies shares direct enemy sight in both directions without recursive fog, uses each owner’s vision, and follows live movement and saved state',()=>{
 let g=field();g.addBuilding('castle',1,16,8);g.completeResearch(2,'townWatch');g.addUnit('scout',1,30.5,15.5);const scout=g.addUnit('scout',2,55.5,65.5);g.updateFog();const own=[...g.state.fog],other=[...g.state.opponentView.fog],union=own.map((n,i)=>n===2||other[i]===2?2:0);
 g.completeResearch(1,'spies');assert.deepEqual(g.state.fog,union);assert.deepEqual(g.state.opponentView.fog,other);g.completeResearch(2,'spies');assert.deepEqual(g.state.fog,union);assert.deepEqual(g.state.opponentView.fog,union);assert.equal(g.state.fog[45*g.state.size+45],0);
 scout.x=45.5;scout.y=65.5;g.updateFog();assert.ok(g.isPointVisible(scout));assert.ok(!g.isPointVisible({x:60.5,y:65.5}));const fog=[...g.state.fog];g=Game.deserialize(g.serialize());assert.deepEqual(g.state.fog,fog);assert.ok(g.isPointVisible(g.get(scout.id)!));g.get(scout.id)!.hp=0;g.updateFog();assert.equal(g.state.fog[65*g.state.size+45],1);
});
test('private views expose an eligible Spies quote while hiding economies, research, orders and passengers even after shared sight',()=>{
 const g=field();const castle=g.addBuilding('castle',2,72,80),host=g.addBuilding('castle',1,16,8),villager=g.addUnit('villager',1,15.5,8.5);villager.garrisonedIn=host.id;host.garrison.push(villager.id);g.addUnit('villager',1,20.5,20.5);
 g.state.players[2].age=3;assert.equal(intelligenceView(g.state,2).spiesGold,null);g.state.players[2].age=4;assert.equal(intelligenceView(g.state,2).spiesGold,400);castle.progress=.5;assert.equal(intelligenceView(g.state,2).spiesGold,null);castle.progress=1;
 const before=playerView(g.state,2);assert.equal(before.units.filter(u=>u.owner===2).length,0);assert.equal(before.observedIntelligence?.spiesGold,400);const client=Object.create(Game.prototype) as Game;client.state=before;assert.equal(client.cost('tech','spies').gold,400);
 g.completeResearch(2,'spies');const view=playerView(g.state,2);assert.ok(view.units.some(u=>u.owner===2));assert.ok(!view.units.some(u=>u.id===villager.id));assert.deepEqual(view.buildings.find(b=>b.id===host.id)!.garrison,[]);assert.deepEqual(view.players[2].resources,{food:0,wood:0,gold:0,stone:0});assert.deepEqual(view.players[2].techs,[]);assert.deepEqual(view.players[2].research,[]);assert.deepEqual(view.opponentView.fog,new Array(g.state.size**2).fill(0));assert.equal(view.observedIntelligence?.spiesGold,null);
 view.observedIntelligence!.kingSignals.push({x:1,y:1});assert.deepEqual(treasonSignals(g.state,2),[]);
});
test('Treason is an immediate repeatable paid signal: it does not research Spies, alter fog or disclose a hidden King and its cargo',()=>{
 const g=field('regicide'),castle=g.addBuilding('castle',1,16,8),enemy=g.addBuilding('castle',2,80,72),king=g.units(2).find(u=>u.kind==='king')!;king.garrisonedIn=enemy.id;enemy.garrison.push(king.id);g.state.players[1].age=1;g.updateFog();const fog=[...g.state.fog],p=g.state.players[1];
 assert.match(g.research(castle.id,'spies')!,/Treason/);assert.equal(g.treason(castle.id),null);assert.equal(p.resources.gold,4600);assert.equal(castle.queue.length,0);assert.deepEqual(p.techs,[]);assert.deepEqual(p.research,[]);assert.deepEqual(g.state.fog,fog);assert.deepEqual(treasonSignals(g.state,1),[{x:enemy.x,y:enemy.y}]);assert.ok(!g.isVisible(king));
 const own=playerView(g.state,1),opponent=playerView(g.state,2);assert.deepEqual(own.observedIntelligence?.kingSignals,[{x:enemy.x,y:enemy.y}]);assert.ok(!own.units.some(u=>u.id===king.id));assert.ok(!own.buildings.some(b=>b.id===enemy.id));assert.deepEqual(opponent.observedIntelligence?.kingSignals,[]);assert.equal(opponent.players[2].treasonUntil,0);
 step(g,4);assert.equal(g.treason(castle.id),null);assert.equal(p.resources.gold,4200);assert.ok(Math.abs(p.treasonUntil!-g.state.time-10)<1e-8);enemy.x=76;assert.deepEqual(treasonSignals(g.state,1),[{x:76,y:72}]);king.hp=0;assert.deepEqual(treasonSignals(g.state,1),[]);
});
test('saved Treason expiry continues once, malformed timers fail, and display-only quotes cannot override offline costs',()=>{
 let g=field('regicide');const castle=g.addBuilding('castle',1,16,8);g.treason(castle.id);step(g,4);g=Game.deserialize(g.serialize());g.aiEnabled=false;assert.equal(g.state.players[1].resources.gold,4600);assert.equal(treasonSignals(g.state,1).length,1);step(g,6.1);assert.deepEqual(treasonSignals(g.state,1),[]);assert.equal(g.state.players[1].resources.gold,4600);
 for(const until of [-1,'10',null,g.state.time+11]){const raw=JSON.parse(g.serialize());raw.players[1].treasonUntil=until;assert.throws(()=>Game.deserialize(JSON.stringify(raw)));}
 const h=field();h.addUnit('villager',2,60.5,60.5);const raw=JSON.parse(h.serialize());raw.observedIntelligence={spiesGold:0,kingSignals:[{x:10,y:10}]};const restored=Game.deserialize(JSON.stringify(raw));assert.equal(restored.state.observedIntelligence,undefined);assert.equal(restored.cost('tech','spies').gold,200);
});
test('Treason rejects invalid ownership, incomplete Castles, wrong modes and unaffordable uses atomically; Death Match keeps Spies purchasable',()=>{
 const g=field('regicide'),castle=g.addBuilding('castle',1,16,8),enemy=g.addBuilding('castle',2,72,80),check=(run:()=>unknown)=>{const before=g.serialize();assert.ok(run());assert.equal(g.serialize(),before);};
 check(()=>applyCommand(g,2,{type:'treason',id:castle.id}));check(()=>g.treason(enemy.id));check(()=>g.treason(g.buildings(1).find(b=>b.kind==='townCenter')!.id));castle.progress=.5;check(()=>g.treason(castle.id));castle.progress=1;g.state.players[1].resources.gold=399.999;check(()=>g.treason(castle.id));g.state.players[1].resources.gold=400;assert.equal(applyCommand(g,1,{type:'treason',id:castle.id,owner:2}),null);assert.equal(g.state.players[1].resources.gold,0);assert.equal(g.state.players[2].resources.gold,5000);assert.equal(validCommand({type:'treason',id:'1'},g.state.size),false);
 g.state.options.mode='randomMap';check(()=>g.treason(castle.id));g.state.status='victory';check(()=>g.treason(castle.id));const dm=new Game(803,'standard',{mode:'deathMatch'});assert.ok(!dm.state.players[1].techs.includes('spies'));assert.ok(!dm.isVisible(dm.units(2)[0]));
});

test('an Imperial opponent researches Spies at the dynamic price before using the newly shared sight',()=>{
 const g=new Game(803,'standard',{mode:'deathMatch'}),p=g.state.players[2],castle=g.addBuilding('castle',2,72,40),gold=p.resources.gold;for(let i=0;i<5;i++)g.addUnit('spearman',2,70.5+i,52.5);g.rebuildGrid();g.updateFog();assert.ok(!g.isPointVisible(g.units(1)[0],2));g.state.ai.nextThink=0;updateAI(g);assert.ok(p.research.includes('spies'));assert.equal(castle.queue[0].kind,'spies');assert.equal(p.resources.gold,gold-600);g.aiEnabled=false;step(g,1.1);assert.ok(p.techs.includes('spies'));assert.ok(g.isPointVisible(g.units(1)[0],2));
});
