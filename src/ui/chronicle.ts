import { drawBuilding, drawResource, drawUnit } from '../render/art';
import { deAssets } from '../render/de-assets';
let landscape:string;
let revision=-1;
/** Original scene composition; the optional DE pack supplies its sprites. */
export function menuLandscape() {
 if(landscape&&revision===deAssets.revision)return landscape;
 revision=deAssets.revision;
 const c=document.createElement('canvas');c.width=1400;c.height=1000;const ctx=c.getContext('2d')!;
 const sky=ctx.createLinearGradient(0,0,0,1000);sky.addColorStop(0,'#24302d');sky.addColorStop(.45,'#5e7054');sky.addColorStop(1,'#999367');ctx.fillStyle=sky;ctx.fillRect(0,0,1400,1000);
 let seed=1429;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 for(let i=0;i<26000;i++){const x=rand()*1400,y=rand()*1000;ctx.fillStyle=i%2?'#d9ca8f12':'#10281915';ctx.fillRect(x,y,1+rand()*4,1+rand()*2);}
 const scenery=(x:number,y:number,scale:number,draw:()=>void)=>{ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);draw();ctx.restore();};
 for(let i=0;i<90;i++)scenery(90+rand()*1200,220+rand()*240,.6+rand()*.9,()=>{const node={kind:'tree' as const,variant:i%6,amount:100,id:i};if(!deAssets.drawResource(ctx,node))drawResource(ctx,node);});
 const buildings=[['castle',850,590,2.8],['monastery',1170,540,1.7],['townCenter',610,660,1.7],['barracks',1040,760,1.8],['house',580,830,1.8],['house',810,850,1.5],['mill',1200,930,1.7]] as const;
 for(const [kind,x,y,scale] of buildings)scenery(x,y,scale,()=>{const b={kind,owner:1 as const,progress:1,id:1};if(!deAssets.drawBuilding(ctx,b,'britons',3))drawBuilding(ctx,b);});
 for(let i=0;i<15;i++)scenery(700+rand()*400,650+rand()*300,1.3,()=>{
   const kind=i%3?'manAtArms':'knight',set=deAssets.pack?.civilizations.britons.units[i%3?75:38];
   if(!set||!deAssets.blit(ctx,set.idle[2],'#2f54e8'))drawUnit(ctx,{kind,owner:1,id:i,facing:1,order:{type:'idle'},carrying:0,carryKind:'food',work:0,cooldown:0},0,false);
 });
 const shade=ctx.createLinearGradient(0,0,1400,0);shade.addColorStop(0,'#111811f5');shade.addColorStop(.35,'#111811d0');shade.addColorStop(.7,'#17221630');shade.addColorStop(1,'#11181110');ctx.fillStyle=shade;ctx.fillRect(0,0,1400,1000);
 const vignette=ctx.createRadialGradient(820,500,180,700,500,900);vignette.addColorStop(0,'#0000');vignette.addColorStop(1,'#0d130ca0');ctx.fillStyle=vignette;ctx.fillRect(0,0,1400,1000);
 return landscape=c.toDataURL('image/webp',.88);
}
export function campaignMap() {return `<svg class="campaign-map-art" viewBox="0 0 880 510" role="img" aria-label="Illustrated map of the Loire campaign, from the convoy road to Orléans">
<defs><pattern id="paper" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M2 5h2m12 11h1M9 22h2" stroke="#6e4d2720"/></pattern><filter id="map-shadow"><feDropShadow dx="2" dy="4" stdDeviation="3" flood-opacity=".25"/></filter></defs>
<rect width="880" height="510" fill="#bba371"/><path d="M160 -10 220 35 201 64 237 89 213 118 255 144 230 183 278 201 261 230 298 257 280 288 308 326 299 366 337 402 367 457 445 480 481 520H890V-10Z" fill="#d9c18a" stroke="#87663c" stroke-width="3" filter="url(#map-shadow)"/><path d="m184 101 25 4m-6 24 21 2m29 121 21 6m-12 51 20 4" stroke="#f2ddb1" fill="none" stroke-width="3"/>
<path d="M815 80Q670 140 615 235T460 302Q392 288 326 320" fill="none" stroke="#8b9a88" stroke-width="8"/><path d="M815 80Q670 140 615 235T460 302Q392 288 326 320" fill="none" stroke="#c6d1ac" stroke-width="2"/>
<path d="M615 235 670 285 640 350 698 404M460 302 480 390 430 450M615 235 530 182 474 119" fill="none" stroke="#98795066" stroke-width="1.4"/>
<path d="M720 360Q640 330 615 235Q600 213 564 207Q590 236 615 235" fill="none" stroke="#8b3829" stroke-width="3" stroke-dasharray="6 7"/>
<g font-family="Georgia,serif" fill="#654b2d"><text x="690" y="390" font-size="16" font-style="italic">The convoy road</text><text x="505" y="170" font-size="23">ORLÉANS</text><text x="640" y="108" font-size="24" letter-spacing="5">FRANCE</text><text x="356" y="358" font-size="18" transform="rotate(-13 356 358)">Loire</text><text x="114" y="300" font-size="16" transform="rotate(-70 114 300)" opacity=".65">BAY OF BISCAY</text><text x="735" y="40" font-size="13">1429</text></g>
<g fill="#806442" stroke="#ad8a55" stroke-width="1"><path d="m400 90 12-21 11 21m4 3 14-25 13 25m-52 22 12-21 11 21M720 445l12-21 11 21m4 3 14-25 13 25M330 200l12-21 11 21m-3 15 14-25 13 25"/></g>
<g stroke="#775a36" fill="none" transform="translate(120 410)"><circle r="31"/><path d="M0-44 9-9 44 0 9 9 0 44-9 9-44 0-9-9Z"/><path d="M0-35V35M-35 0H35"/><text x="-5" y="-48" fill="#775a36" stroke="none" font-family="Georgia">N</text></g><rect width="880" height="510" fill="url(#paper)"/>
</svg>`;}
