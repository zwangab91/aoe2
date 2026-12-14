import { AGE_NAMES, BUILDINGS, CIVILIZATIONS, TECHS, UNITS } from '../game/data';
import { adjustedCost, unitHasProducer } from '../game/rules';
import type { Game } from '../game/engine';
import type { BuildingKind, Civilization, Tech, UnitKind } from '../game/types';
import { deAssets } from '../render/de-assets';
import { createPortrait } from '../render/art';
import { icon } from './icons';
import { deUI } from './de-ui';
const pictures=new Map<string,string>();
const sharedUpgrade=(kind:UnitKind)=>!!UNITS[kind].upgrade&&!!TECHS[UNITS[kind].upgrade!].upgrades?.length;
export function technologyTree(game:Game,civilization:Civilization,filter:BuildingKind|'all'='all') {
 const picture=(kind:UnitKind|BuildingKind)=>{const key=`${kind}:${civilization}:${deAssets.revision}`;if(pictures.size>400)pictures.clear();if(!pictures.has(key))pictures.set(key,createPortrait(kind,1,0,civilization,3));return pictures.get(key)!;};
 const artwork=(kind:UnitKind|BuildingKind)=>deUI.image(`${kind in BUILDINGS?'building':'unit'}:${kind}`,`<img src="${picture(kind)}" alt=""/>`);
 const civ=CIVILIZATIONS[civilization],current=game.state.players[1],p={...current,civilization,techs:current.civilization===civilization?current.techs:[]};
 const cost=(kind:UnitKind|Tech,type:'unit'|'tech')=>kind==='spies'?'200 gold / enemy villager':Object.entries(adjustedCost(type,kind,p)).map(([r,n])=>`${n} ${r}`).join(' · ');
 const groups=(Object.keys(BUILDINGS) as BuildingKind[]).filter(b=>(filter==='all'||b===filter)&&((Object.keys(UNITS) as UnitKind[]).some(u=>!UNITS[u].scenarioOnly&&!UNITS[u].base&&unitHasProducer(u,b))||(Object.keys(TECHS) as Tech[]).some(t=>!TECHS[t].legacy&&TECHS[t].building===b)));
 const branches=groups.map(building=>{
  const units=(Object.keys(UNITS) as UnitKind[]).filter(u=>!UNITS[u].scenarioOnly&&(!UNITS[u].base||sharedUpgrade(u)||!!UNITS[u].additionalBuildings?.[building])&&unitHasProducer(u,building)&&(!UNITS[u].civilization||UNITS[u].civilization===civilization));
  const techs=(Object.keys(TECHS) as Tech[]).filter(t=>!TECHS[t].legacy&&TECHS[t].building===building&&(!TECHS[t].civilization||TECHS[t].civilization===civilization));
  return `<section class="tree-branch"><h3>${artwork(building)}${BUILDINGS[building].name}</h3><div class="tree-age-row">${[1,2,3,4].map(age=>`<div class="tree-age-cell">${units.filter(u=>UNITS[u].age===age).map(u=>{const d=UNITS[u],unlock=d.additionalBuildings?.[building],nodeId=`unit-${u}${unlock?'-'+building:''}`,unavailable=civ.unavailableUnits.includes(u)||civ.unavailableUnits.includes(d.base??u)||!!d.upgrade&&civ.unavailable.includes(d.upgrade),parents=[...(d.requires??[]),...(d.upgrade?[d.upgrade]:[]),...(unlock?[unlock]:[])].map(t=>'tech-'+t);return `<button class="tech-entry tree-node unit-node ${unavailable?'unavailable':d.upgrade&&p.techs.includes(d.upgrade)?'researched':''}" data-node="${nodeId}" data-parents="${parents.join(' ')}" data-action="tree-detail" data-kind="unit:${u}" title="${d.description}">${artwork(u)}<strong>${d.name}</strong><small>${unavailable?'Unavailable':cost(u,'unit')}${unlock&&!unavailable?' · '+TECHS[unlock].name:''}${!unavailable&&civ.unavailableBuildings?.includes(building)?' · Captured '+BUILDINGS[building].name:''}</small>${unavailable?'<span class="tree-cross">×</span>':''}</button>`;}).join('')}${techs.filter(t=>TECHS[t].age===age).map(t=>{
    const d=TECHS[t],unavailable=civ.unavailable.includes(t),done=p.techs.includes(t),parents=(d.requires??[]).map(t=>'tech-'+t);
    for(const pair of d.upgrades??[])parents.push(!sharedUpgrade(pair.from)&&UNITS[pair.from].upgrade?'tech-'+UNITS[pair.from].upgrade:'unit-'+pair.from);
    if(d.upgradeFrom){const previous=UNITS[d.upgradeFrom].upgrade;parents.push(previous&&!sharedUpgrade(d.upgradeFrom)?'tech-'+previous:'unit-'+d.upgradeFrom);}
    return `<button class="tech-entry tree-node ${d.upgradeTo?'upgrade-node':'research-node'} ${unavailable?'unavailable':done?'researched':''}" data-node="tech-${t}" data-parents="${[...new Set(parents)].join(' ')}" data-action="tree-detail" data-kind="tech:${t}" title="${d.description}">${deUI.image('tech:'+t,d.upgradeTo?`<img src="${picture(d.upgradeTo)}" alt=""/>`:`<span class="research-glyph">${icon(t.includes('Age')||t==='feudal'?'crown':'gear')}</span>`)}<strong>${d.name}</strong><small>${unavailable?'Unavailable':done?'Researched':cost(t,'tech')}</small>${unavailable?'<span class="tree-cross">×</span>':''}</button>`;
  }).join('')}</div>`).join('')}</div></section>`;
 }).join('');
 const buildingBranch=filter==='all'?'':(()=>{
  const d=BUILDINGS[filter],unavailable=civ.unavailableBuildings?.includes(filter),price=Object.entries(adjustedCost('building',filter,p)).map(([r,n])=>`${n} ${r}`).join(' · ');
  return `<section class="tree-branch"><h3>${artwork(filter)}${d.name}</h3><div class="tree-age-row">${[1,2,3,4].map(age=>`<div class="tree-age-cell">${age===d.age?`<button class="tech-entry tree-node unit-node building-node ${unavailable?'unavailable':''}" data-node="building-${filter}" data-parents="" data-action="tree-detail" data-kind="building:${filter}" title="${d.description}">${artwork(filter)}<strong>${d.name}</strong><small>${unavailable?'Unavailable':price}</small>${unavailable?'<span class="tree-cross">×</span>':''}</button>`:''}</div>`).join('')}</div></section>`;
 })();
 return `<div class="modal-heading tree-heading"><span class="eyebrow">CIVILIZATIONS & ADVANCEMENT</span><h2 id="dialog-title">Technology tree</h2><button class="icon-button dialog-close" data-action="close" aria-label="Close technology tree">${icon('close')}</button></div><div class="tree-layout"><aside class="tree-sidebar"><label>CIVILIZATION<select id="tree-civilization">${Object.entries(CIVILIZATIONS).map(([id,c])=>`<option value="${id}" ${id===civilization?'selected':''}>${c.name}</option>`).join('')}</select></label><p class="civilization-bonuses">${civ.description}</p><label>BUILDING<select id="tree-building"><option value="all">All branches</option>${Object.entries(BUILDINGS).map(([id,b])=>`<option value="${id}" ${id===filter?'selected':''}>${b.name}</option>`).join('')}</select></label><div class="tree-key"><span><i class="key-unit"></i>Unit</span><span><i class="key-tech"></i>Technology</span><span><i class="key-done"></i>Researched</span><span>× Unavailable</span></div><p id="tree-info" aria-live="polite">Select a card for its effects and requirements. Lines connect prerequisite technologies and unit upgrades.</p></aside><div class="tree-scroll" tabindex="0" aria-label="Technology branches; scroll to explore"><div class="tree-content"><div class="tree-age-head">${AGE_NAMES.map((age,i)=>`<div><span>${['I','II','III','IV'][i]}</span>${age}</div>`).join('')}</div><svg class="tree-connections" aria-hidden="true"></svg>${branches||buildingBranch||'<p class="tree-empty">This building has no production or research branch.</p>'}</div></div></div>`;
}
export function connectTechnologyTree(focusFirstAge=false) {
 const root=document.querySelector<HTMLElement>('.tree-content'),svg=document.querySelector<SVGSVGElement>('.tree-connections');if(!root||!svg)return;
 const r=root.getBoundingClientRect(),nodes=new Map<string,HTMLElement>();root.querySelectorAll<HTMLElement>('[data-node]').forEach(n=>nodes.set(n.dataset.node!,n));
 svg.setAttribute('width',String(root.scrollWidth));svg.setAttribute('height',String(root.scrollHeight));
 const paths:string[]=[];
 for(const node of nodes.values())for(const parent of (node.dataset.parents??'').split(' ')){const from=nodes.get(parent);if(!from)continue;const a=from.getBoundingClientRect(),b=node.getBoundingClientRect();const x1=a.right-r.left,y1=a.top+a.height/2-r.top,x2=b.left-r.left,y2=b.top+b.height/2-r.top;paths.push(`<path d="M${x1},${y1} C${x1+24},${y1} ${x2-24},${y2} ${x2},${y2}"/>`);}
 svg.innerHTML=paths.join('');
 if(focusFirstAge){
  const scroll=root.parentElement,cell=Array.from(root.querySelectorAll<HTMLElement>('.tree-age-cell')).find(c=>c.querySelector('.tree-node'));
  if(scroll&&cell&&scroll.scrollWidth>scroll.clientWidth)scroll.scrollLeft=Math.max(0,cell.getBoundingClientRect().left-r.left-20);
 }
}
