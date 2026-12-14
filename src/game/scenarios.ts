import type { Game } from './engine';
import type { Owner, ScenarioId, Tech, UnitKind } from './types';
import { TECHS, CIVILIZATIONS } from './data';

export const GAME_MODES = {
  randomMap: { name: 'Random Map', description: 'Build an economy from three villagers. Explore a seeded map, advance through four ages, and defeat your rival.' },
  deathMatch: { name: 'Death Match', description: 'Begin in the Imperial Age with researched technologies and vast stockpiles: 20,000 food and wood, 10,000 gold, 5,000 stone.' },
  regicide: { name: 'Regicide', description: 'Protect your King. Begin with a Castle and ten villagers. Kill the enemy King to win, even if their army survives.' },
  suddenDeath: { name: 'Sudden Death', description: 'Protect your only Town Center. Destroy the enemy Town Center to win, even if their army survives. Additional Town Centers cannot be built.' },
  campaign: { name: 'Historical Campaign', description: 'Follow a sequence of authored missions with unique armies, objectives, scripted events and persistent progression.' },
};
export const SCENARIOS: Record<ScenarioId,{title:string;subtitle:string;year:string;briefing:string;hint:string;seed:number;duration?:number}> = {
  orleansRoad: { title:'The Road to Orléans', subtitle:'I · A convoy through hostile country',year:'April 1429',seed:1429,
    briefing:'The city on the Loire is surrounded. Lead the French commander and her escort through hostile country to the Town Center at Orléans. Keep the commander alive; the road ahead is watched by English patrols.',
    hint:'Select your escort and right-click east along the road. The commander wears a gold crest. Keep infantry ahead of her and use cavalry against archers.' },
  orleansSiege: { title:'Breaking the Siege', subtitle:'II · Silence the siege forts',year:'May 1429',seed:1430,
    briefing:'The convoy has arrived, but English siege forts still control the approaches. Build your army and destroy the three marked Watch Towers. Protect the French commander and your Town Center while reinforcements arrive from the east.',
    hint:'Infantry can shelter inside rams. Use the rams against the marked towers and protect them from melee troops. Your Castle Age workshops can build reinforcements.' },
  orleansRelief: { title:'Bells of Deliverance', subtitle:'III · Hold the city',year:'May 1429',seed:1431,duration:540,
    briefing:'The final counterattack approaches. Hold Orléans for nine game minutes while the relief force gathers. The Town Center and French commander must survive. Waves approach from the eastern road; repair defenses and replace losses.',
    hint:'Garrison the commander in your Castle. Build defenses on the eastern approach and keep villagers repairing them. Spears protect your siege from cavalry.' },
};
export const SCENARIO_ORDER = Object.keys(SCENARIOS) as ScenarioId[];

export function initializeMode(g:Game) {
  const mode=g.state.options.mode;
  if(mode==='deathMatch') for(const owner of [1,2] as Owner[]) {
    const p=g.state.players[owner],civ=CIVILIZATIONS[p.civilization];
    p.resources={food:20000,wood:20000,gold:10000,stone:5000};
    for(const t of Object.keys(TECHS) as Tech[]) if(t!=='spies'&&!TECHS[t].legacy&&!civ.unavailable.includes(t)&&(!TECHS[t].civilization||TECHS[t].civilization===p.civilization))g.completeResearch(owner,t);
    g.state.ai.nextRaid=120;
  }
  if(mode==='regicide') for(const owner of [1,2] as Owner[]) {
    const tc=g.buildings(owner)[0],castle=g.addBuilding('castle',owner,tc.x,tc.y-9);
    for(let i=0;i<7;i++)g.addUnit('villager',owner,tc.x-4.5+i,tc.y+5.5);
    const king=g.addUnit('king',owner,tc.x+3.5,tc.y);king.stance='noAttack';
    if(owner===2)g.setOrder(king,{type:'garrison',target:castle.id});
  }
  if(mode==='campaign') initializeScenario(g,g.state.options.scenario!);
  if(mode!=='randomMap') { g.state.events=[]; g.notify(mode==='campaign'?SCENARIOS[g.state.options.scenario!].briefing:GAME_MODES[mode].description); }
}
function initializeScenario(g:Game,id:ScenarioId) {
  g.state.units=[];g.state.buildings=[];
  const p=g.state.players[1];p.civilization='franks';g.state.players[2].civilization='britons';
  const start=id==='orleansRelief'?{x:54,y:48}:{x:24,y:48};
  // A continuous road and clear construction/spawn zones make the authored
  // mission routes independent of random forest placement.
  g.state.nodes=g.state.nodes.filter(n=>!(Math.abs(n.y-48)<5&&n.x>18&&n.x<82)&&![[24,48],[54,48],[72,48],[54,39],[32,40],[58,40],[64,56],[73,45]].some(([x,y])=>Math.hypot(n.x-x,n.y-y)<8));
  for(let x=19;x<82;x++)for(let y=46;y<=49;y++)g.state.terrain[y*g.state.size+x]=1;
  for(const o of [1,2] as Owner[]) {g.completeResearch(o,'feudal');g.completeResearch(o,'castleAge');g.completeResearch(o,'manAtArms');g.completeResearch(o,'crossbowman');}
  const hero=g.addUnit('commander',1,start.x,start.y+3);hero.stance='defensive';
  const addArmy=(owner:Owner,x:number,y:number,kinds:UnitKind[])=>kinds.forEach((kind,i)=>g.addUnit(kind,owner,x+i%5,y+Math.floor(i/5)));
  let targets:number[]=[];
  if(id==='orleansRoad') {
    const city=g.addBuilding('townCenter',1,72,48);targets=[city.id];p.resources={food:0,wood:0,gold:0,stone:0};
    g.addBuilding('house',1,68,53);g.addBuilding('house',1,75,53);
    addArmy(1,22,51,['knight','knight','manAtArms','manAtArms','manAtArms','manAtArms','crossbowman','crossbowman','crossbowman','crossbowman']);
    addArmy(2,38,47,['spearman','spearman','archer','archer']);addArmy(2,60,47,['militia','militia','archer','archer']);
    g.addBuilding('outpost',2,57.5,42.5);
  } else {
    const tc=g.addBuilding('townCenter',1,start.x,start.y);targets=[tc.id];
    g.addBuilding('castle',1,start.x,start.y-9);g.addBuilding('barracks',1,start.x+6.5,start.y-2.5);g.addBuilding('blacksmith',1,start.x-6.5,start.y-2.5);g.addBuilding('siegeWorkshop',1,start.x-7,start.y+5);g.addBuilding('mill',1,start.x-5,start.y+2);
    p.resources={food:1600,wood:1800,gold:1400,stone:900};
    addArmy(1,start.x-2,start.y+5,['villager','villager','villager','villager','villager','villager','pikeman','pikeman','pikeman','pikeman','knight','knight','knight','knight','crossbowman','crossbowman','crossbowman','crossbowman']);
    if(id==='orleansSiege') {
      targets=[[48.5,44.5],[58.5,52.5],[70.5,44.5]].map(([x,y])=>g.addBuilding('tower',2,x,y).id);
      for(const x of [32,34,36])g.addUnit('ram',1,x,50.5);
      for(const x of [48,58,69])addArmy(2,x,46,['manAtArms','manAtArms','archer']);
    } else {
      g.addBuilding('tower',1,61.5,45.5);g.addBuilding('tower',1,61.5,50.5);g.addUnit('mangonel',1,58,48);
    }
  }
  g.state.scenario={id,heroId:hero.id,targets,flags:[],nextWave:id==='orleansSiege'?100:60,waves:0};
  g.state.ai.nextThink=1e9;g.state.ai.nextRaid=1e9;
}
export function updateScenario(g:Game) {
  const s=g.state.scenario;if(!s)return;
  const hero=g.get(s.heroId);if(!hero||hero.entity!=='unit'||hero.owner!==1||hero.hp<=0)return;
  if(s.id==='orleansRoad'&&hero.x>44&&!s.flags.includes('ambush')) {
    s.flags.push('ambush');g.notify('An English patrol blocks the road! Protect the commander.','battle',{x:52,y:48});
    for(let i=0;i<5;i++){const p=g.openPoint({x:51+i,y:44},2),u=g.addUnit(i<3?'archer':'manAtArms',2,p.x,p.y);g.setOrder(u,{type:'attackMove',x:hero.x,y:hero.y});}
  }
  if(s.id==='orleansRoad'||g.state.time<s.nextWave)return;
  s.waves++;s.nextWave+=s.id==='orleansRelief'?60:100;
  const count=(g.state.difficulty==='relaxed'?3:g.state.difficulty==='veteran'?7:5)+Math.min(3,Math.floor(s.waves/3));
  const destination=s.id==='orleansRelief'?{x:54,y:48}:{x:24,y:48};
  for(let i=0;i<count;i++){const p=g.openPoint({x:80+i%3,y:46+Math.floor(i/3)},2),kind:UnitKind=i===0&&s.waves%3===0?'ram':i%3===0?'knight':i%2?'crossbowman':'manAtArms',u=g.addUnit(kind,2,p.x,p.y);g.setOrder(u,{type:'attackMove',...destination});}
  g.notify('English reinforcements approach from the eastern road.','battle',{x:80,y:48});
}
export function scenarioObjectives(g:Game):{text:string;done:boolean}[] {
  const s=g.state.scenario;if(!s)return[];
  const hero=g.get(s.heroId),alive=hero?.entity==='unit'&&hero.owner===1&&hero.hp>0;
  const city=s.id==='orleansRoad'?g.get(s.targets[0]):g.buildings(1).find(b=>b.kind==='townCenter');
  const survival={text:'Keep the French commander alive',done:!!alive};
  if(s.id==='orleansRoad')return [{text:'Escort the commander to Orléans in the east',done:!!alive&&!!city&&!hero.garrisonedIn&&Math.hypot(hero.x-city.x,hero.y-city.y)<6},survival];
  if(s.id==='orleansSiege')return s.targets.map((id,i)=>{const fort=g.get(id);return {text:`Destroy siege fort ${i+1}`,done:!fort||fort.entity==='building'&&fort.hp<=0};}).concat([survival,{text:'Protect your Town Center',done:!!city}]);
  const left=Math.max(0,540-Math.floor(g.state.time));
  return [{text:`Hold Orléans · ${Math.floor(left/60)}:${String(left%60).padStart(2,'0')} remaining`,done:left===0},{text:'Protect the Town Center',done:!!city},survival];
}
export function scenarioWinner(g:Game):Owner|null {
  const s=g.state.scenario;if(!s)return null;
  const hero=g.get(s.heroId);
  if(hero?.entity!=='unit'||hero.owner!==1||hero.hp<=0||!g.buildings(1).some(b=>b.kind==='townCenter'))return 2;
  return scenarioObjectives(g).every(o=>o.done)?1:null;
}
