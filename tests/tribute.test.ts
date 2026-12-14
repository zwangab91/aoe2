import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { CIVILIZATIONS, TECHS } from '../src/game/data';
import { applyCommand, validCommand } from '../src/game/commands';
import { tributeRate, techRequirement } from '../src/game/rules';
import type { Civilization, Resource } from '../src/game/types';

const ref=JSON.parse(readFileSync(new URL('./fixtures/de-tribute-reference.json',import.meta.url),'utf8'));
const step=(g:Game,seconds:number)=>{for(let i=0;i<Math.round(seconds*10);i++)g.tick(.1);};
function field(){
  const g=new Game(803,'standard',{civilization:'britons',enemyCivilization:'franks'});g.aiEnabled=false;
  g.state.units=[];g.state.buildings=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);g.state.fogTimer=1e9;
  for(const owner of [1,2] as const){g.state.players[owner].age=4;g.state.players[owner].resources={food:10000,wood:10000,gold:10000,stone:10000};g.addBuilding('townCenter',owner,owner===1?8:80,8);}
  g.rebuildGrid();return g;
}

test('tribute research matches pinned DE prices, producer, prerequisites and all eight civilization trees',()=>{
  const g=field(),p=g.state.players[1],ui=JSON.parse(readFileSync('assets/de-ui-source.json','utf8'));assert.equal(ref.primarySource.gameUpdate,188329);
  for(const tech of ['coinage','banking'] as const){
    const d=TECHS[tech],record=ref.technologies[tech];assert.deepEqual(d.cost,Object.fromEntries(Object.entries(record.Cost).map(([k,v])=>[k.toLowerCase(),v])));assert.equal(d.time,record.ResearchTime);assert.equal(d.building,'market');assert.deepEqual(d.requires,tech==='banking'?['coinage']:[]);
    for(const civ of Object.keys(CIVILIZATIONS) as Civilization[]){
      p.civilization=civ;p.techs=tech==='banking'?['coinage']:[];const n=ref.trees[tech][civ];assert.equal(n.node_status,'ResearchedCompleted');assert.equal(d.age,n.age_id);assert.equal(n.building_id,84);assert.equal(techRequirement(tech,1,g.state),null);assert.equal(ui.icons['tech:'+tech],`img/Tech/${n.picture_index}.png`);if(tech==='banking')assert.equal(n.link_id,23);
    }
  }
  assert.match(ref.help.market,/Required to send resources.*30%/s);assert.match(ref.help.coinage,/20%/);assert.match(ref.help.banking,/free/);
});

test('each resource transfers in full while only the sender pays its researched fee',()=>{
  for(const owner of [1,2] as const)for(const tech of [null,'coinage','banking'] as const)for(const amount of [100,500])for(const resource of ['food','wood','gold','stone'] as Resource[]){
    const g=field(),recipient=owner===1?2:1,p=g.state.players[owner],other=g.state.players[recipient];g.addBuilding('market',owner,30,30);if(tech)g.completeResearch(owner,tech);g.completeResearch(recipient,'banking');
    const gathered=structuredClone([p.gathered,other.gathered]),market=structuredClone(g.state.market),fee=tech==='banking'?0:tech==='coinage'?.2:.3;
    assert.equal(tributeRate(p),fee);assert.equal(g.tributeCost(amount,owner),amount+amount*fee);assert.equal(g.tribute(resource,amount,owner),null);
    assert.equal(p.resources[resource],10000-amount-amount*fee);assert.equal(other.resources[resource],10000+amount);assert.deepEqual([p.gathered,other.gathered],gathered);assert.deepEqual(g.state.market,market);
    assert.ok(g.state.events.some(e=>e.owner===owner&&e.text.includes('Sent '+amount)));assert.ok(g.state.events.some(e=>e.owner===recipient&&e.text.includes('sent you '+amount)));
  }
});

test('tribute rejects invalid lots, insufficient balances and missing or unfinished Markets without changing either player',()=>{
  const g=field(),check=(run:()=>unknown)=>{const before=g.serialize();assert.ok(run());assert.equal(g.serialize(),before);};
  check(()=>g.tribute('food',100));const market=g.addBuilding('market',1,30,30);market.progress=.5;check(()=>g.tribute('food',100));market.progress=1;market.hp=0;check(()=>g.tribute('food',100));market.hp=100;
  for(const amount of [-500,0,1,99,100.1,501,NaN,Infinity])check(()=>g.tribute('food',amount));
  for(const resource of ['silver','__proto__','toString'])check(()=>g.tribute(resource as Resource,100));
  check(()=>g.tribute('food',100,3 as any));g.state.players[1].resources.food=129.999;check(()=>g.tribute('food',100));g.state.players[1].resources.food=130;assert.equal(g.tribute('food',100),null);assert.equal(g.state.players[1].resources.food,0);
  g.state.players[1].resources.food=1000;g.state.players[2].resigned=true;check(()=>g.tribute('food',100));g.state.players[2].resigned=false;g.state.status='victory';check(()=>g.tribute('food',100));
});

test('Coinage and Banking enforce age and paid prerequisites, refund exactly and continue saved research once',()=>{
  let g=field();const market=g.addBuilding('market',1,30,30),wrong=g.addBuilding('university',1,38.5,30.5);let p=g.state.players[1];p.age=2;
  assert.match(g.research(market.id,'coinage')!,/Castle/);p.age=3;assert.ok(g.research(wrong.id,'coinage'));assert.equal(g.research(market.id,'coinage'),null);step(g,10);assert.equal(g.cancelProduction(market.id,0),true);assert.deepEqual(p.resources,{food:10000,wood:10000,gold:10000,stone:10000});
  p.age=4;assert.match(g.research(market.id,'banking')!,/Coinage/);assert.equal(g.research(market.id,'coinage'),null);step(g,35);assert.equal(g.tributeCost(100),130);
  g=Game.deserialize(g.serialize());g.aiEnabled=false;step(g,35.1);p=g.state.players[1];assert.equal(p.techs.filter(t=>t==='coinage').length,1);assert.equal(g.tributeCost(100),120);assert.equal(p.resources.food,9800);assert.equal(p.resources.gold,9900);
  p.age=3;assert.match(g.research(market.id,'banking')!,/Imperial/);p.age=4;assert.equal(g.research(market.id,'banking'),null);step(g,35);assert.equal(g.tributeCost(500),600);
  g=Game.deserialize(g.serialize());g.aiEnabled=false;step(g,35.1);p=g.state.players[1];assert.equal(p.techs.filter(t=>t==='banking').length,1);assert.equal(g.tributeCost(500),500);assert.equal(p.resources.food,9500);assert.equal(p.resources.gold,9700);
  assert.equal(g.tribute('stone',500),null);const restored=Game.deserialize(g.serialize());assert.equal(restored.state.players[1].resources.stone,9500);assert.equal(restored.state.players[2].resources.stone,10500);assert.equal(restored.tributeCost(100),100);
});

test('tribute and Market exchange fees remain separate and only authenticated actors can pay',()=>{
  const g=field();g.addBuilding('market',1,30,30);g.addBuilding('market',2,40,30);
  g.completeResearch(1,'guilds');assert.equal(g.marketPrice('food',true),115);assert.equal(g.tributeCost(100),130);
  g.completeResearch(2,'banking');assert.equal(g.tributeCost(100,2),100);assert.equal(g.marketPrice('food',true,2),130);
  assert.equal(applyCommand(g,2,{type:'tribute',resource:'wood',amount:100,owner:1,recipient:2}),null);assert.equal(g.state.players[2].resources.wood,9900);assert.equal(g.state.players[1].resources.wood,10100);
  for(const command of [{type:'tribute',resource:'gold',amount:'100'},{type:'tribute',resource:'gold',amount:1e9},{type:'tribute',resource:'__proto__',amount:100}]){assert.equal(validCommand(command,g.state.size),false);const before=g.serialize();assert.equal(applyCommand(g,1,command),'Invalid command.');assert.equal(g.serialize(),before);}
  assert.equal(applyCommand(g,0 as any,{type:'tribute',resource:'food',amount:100}),'Invalid command.');
});
