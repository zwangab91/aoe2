import source from '../../assets/de-source.json';
import { BUILDINGS } from '../game/data';
import { buildingLevel, isGate, isAnimalCarcass } from '../game/rules';
import { sheepDirection, sheepStep } from './sheep-motion';
import type { Game } from '../game/engine';
import type { Building, BuildingKind, Civilization, NodeKind, ResourceNode, Unit, UnitKind } from '../game/types';

type Ctx = CanvasRenderingContext2D;
type Frame = [number,number,number,number,number,number,number,number];
type Part = [number|number[],number,number,number,number];
type Animation = { idle:number[]; walk?:number[][]; attack?:number[][]; sails?:(number|null)[][]; sailAt?:[number,number][] };
type Job = { task:number[][]; walk:number[][]; carry?:number[][]; attack?:number[][] };
type Construction = { image:string; frames:[number,number,number,number,number,number][] };
interface Pack {
  version:number; generation:string; tilePx:number;
  pages:Record<string,[string,string|null]>; frames:Record<string,Frame>;
  civilizations:Record<Civilization,{ buildings:Record<string,Record<string,Part[]>>; units:Record<string,Animation> }>;
  gaia:Record<string,number[]>; fish:Record<string,{frames:(number|null)[];ms:number}>;
  animals?:Partial<Record<NodeKind,Animation>>;
  villagers:Record<string,Record<string,Job>>;
  terrain:{tilePx:number;textures:Record<string,[string,number,string]>};
  construction?:{tilePx:number;buildings:Partial<Record<BuildingKind,Construction>>};
}
const COLORS:Record<number,string> = {0:'#d9d4c7',1:'#2f54e8',2:'#de3030'};
const resourceIds:Record<string,number> = source.resources;
const deadResourceIds:Partial<Record<NodeKind,number>> = source.deadResources;
const unitIds:Partial<Record<UnitKind,number>> = source.units;
const gaiaUnitIds:Partial<Record<UnitKind,number>> = source.gaiaUnits;
const buildingIds:Partial<Record<BuildingKind,number>> = source.buildings;
const cycle=(frames:number[],time:number,period=.11)=>frames[Math.floor(time/period)%frames.length];
const canvas=(w:number,h:number)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};

/** Adapter for the pinned public DE exports. Missing art retains the original fallback. */
export class DEAssets {
  pack:Pack|null=null;
  status:'loading'|'ready'|'unavailable'='loading';
  revision=0;
  readonly ready:Promise<void>;
  private images=new Map<string,HTMLImageElement>();
  private pending=new Map<string,Promise<void>>();
  private failed=new Set<string>();
  private tints=new Map<string,HTMLCanvasElement>();
  private imageBytes=0;
  private tintBytes=0;
  private headings=new WeakMap<Unit,number>();
  readonly stats={buildingDraws:0,unitDraws:0,resourceDraws:0,terrainDraws:0};
  constructor(readonly base=`${import.meta.env.BASE_URL}de-assets/`) {
    this.ready=fetch(base+'pack.json').then(async r=>{
      if(!r.ok)throw Error('No optional asset pack');
      const p=await r.json() as Pack;
      if(p.version!==1||p.generation!==source.generation)throw Error('Incompatible asset pack');
      this.pack=p;this.status='ready';this.revision++;
    }).catch(()=>{this.status='unavailable';});
  }
  get cacheBytes(){return this.imageBytes+this.tintBytes;}
  get pendingCount(){return this.pending.size;}
  get failedCount(){return this.failed.size;}
  private image(name:string|null):HTMLImageElement|undefined {
    if(!name)return;
    const cached=this.images.get(name);
    if(cached){this.images.delete(name);this.images.set(name,cached);return cached;}
    if(this.pending.has(name)||this.failed.has(name))return;
    const image=new Image();image.decoding='async';
    const promise=new Promise<void>(resolve=>{
      image.onload=()=>{
        const bytes=image.width*image.height*4;
        while(this.imageBytes+bytes>192*1024*1024&&this.images.size){const [key,old]=this.images.entries().next().value!;this.images.delete(key);this.imageBytes-=old.width*old.height*4;}
        this.images.set(name,image);this.imageBytes+=bytes;this.pending.delete(name);this.revision++;resolve();
      };
      image.onerror=()=>{this.failed.add(name);this.pending.delete(name);resolve();};
    });
    this.pending.set(name,promise);image.src=this.base+name;
  }
  async settle(){await this.ready;while(this.pending.size)await Promise.all([...this.pending.values()]);}
  private frameReady(id:number){
    const f=this.pack?.frames[id];if(!f)return false;
    const page=this.pack!.pages[f[0]],base=this.image(page[0]),mask=f[7]?this.image(page[1]):null;
    return !!base&&(!f[7]||!!mask);
  }
  private tint(id:number,color:string,mask:HTMLImageElement):HTMLCanvasElement {
    const key=id+':'+color;const cached=this.tints.get(key);
    if(cached){this.tints.delete(key);this.tints.set(key,cached);return cached;}
    const [,x,y,w,h]=this.pack!.frames[id],c=canvas(w,h),ctx=c.getContext('2d')!;
    ctx.drawImage(mask,x,y,w,h,0,0,w,h);ctx.globalCompositeOperation='multiply';ctx.fillStyle=color;ctx.fillRect(0,0,w,h);
    ctx.globalCompositeOperation='destination-in';ctx.drawImage(mask,x,y,w,h,0,0,w,h);
    while(this.tintBytes+w*h*4>32*1024*1024&&this.tints.size){const [k,old]=this.tints.entries().next().value!;this.tints.delete(k);this.tintBytes-=old.width*old.height*4;}
    this.tints.set(key,c);this.tintBytes+=w*h*4;return c;
  }
  blit(ctx:Ctx,id:number,color:string|null,x=0,y=0,ox=0,oy=0):boolean {
    if(!this.frameReady(id))return false;
    const [p,sx,sy,w,h,ax,ay,m]=this.pack!.frames[id],page=this.pack!.pages[p],image=this.image(page[0])!;
    const k=64/this.pack!.tilePx,dx=x+(ox-ax)*k,dy=y+(oy-ay)*k;
    ctx.drawImage(image,sx,sy,w,h,dx,dy,w*k,h*k);
    if(m&&color)ctx.drawImage(this.tint(id,color,this.image(page[1])!),dx,dy,w*k,h*k);
    return true;
  }
  constructionStage(kind:BuildingKind,progress:number):number {
    if(progress>=1)return -1;
    const count=this.pack?.construction?.buildings[kind]?.frames.length||3;
    return Math.min(count-1,Math.max(0,Math.floor(progress*count)));
  }
  drawConstruction(ctx:Ctx,b:Pick<Building,'kind'|'progress'>):boolean {
    const pack=this.pack?.construction,entry=pack?.buildings[b.kind];
    if(!pack||!entry||b.progress>=1)return false;
    const image=this.image(entry.image);if(!image)return false;
    const frame=entry.frames[this.constructionStage(b.kind,b.progress)];if(!frame)return false;
    const [x,y,w,h,ax,ay]=frame,k=64/pack.tilePx;
    ctx.drawImage(image,x,y,w,h,-ax*k,-ay*k,w*k,h*k);
    this.stats.buildingDraws++;return true;
  }
  drawBuilding(ctx:Ctx,b:Pick<Building,'kind'|'owner'|'id'> & Partial<Building>,civ:Civilization,age:number,level=0,shape=2):boolean {
    if(!this.pack)return false;
    if(b.kind==='farm'){
      if(!this.image(this.pack.terrain.textures.g_fm1[0]))return false;
      for(let y=0;y<3;y++)for(let x=0;x<3;x++){
        ctx.save();ctx.translate((x-y)*32,(x+y-3)*16);this.drawTerrain(ctx,'g_fm1',x+(b.x??0),y+(b.y??0));ctx.restore();
      }
      this.stats.buildingDraws++;return true;
    }
    let id=buildingIds[b.kind];if(id==null)return false;
    if(b.kind==='tower'&&level)id=level===1?234:235;
    if(b.kind==='wall'&&level)id=155;
    if(b.kind==='gate'&&level)id=488;
    const ages=this.pack.civilizations[civ]?.buildings[id];
    const parts=ages?.[age]??ages?.[1];if(!parts)return false;
    const variant=b.kind==='house'?Math.abs(b.id)%3:shape;
    const frame=(part:Part)=>Array.isArray(part[0])?(part[0][variant]??part[0][0]):part[0];
    // Request all parts before drawing any: a Town Center must never appear split.
    const ready=parts.map(p=>this.frameReady(frame(p)));if(ready.some(x=>!x))return false;
    for(let i=0;i<parts.length;i++){
      if(isGate(b.kind)&&b.gateOpen&&i===1)continue;
      const [,dx,dy,ox=0,oy=0]=parts[i];
      this.blit(ctx,frame(parts[i]),COLORS[b.owner],(dy+dx)*32,(dy-dx)*16,ox,oy);
    }
    this.stats.buildingDraws++;return true;
  }
  private angle(u:Unit,game:Game,count:number){
    const target=u.path[0]??('target' in u.order?game.get(u.order.target):u.order.type==='attackGround'?u.order:null);
    if(target){const dx=target.x-u.x,dy=target.y-u.y;if(Math.abs(dx)+Math.abs(dy)>.01)this.headings.set(u,Math.atan2((dx+dy)/2,dx-dy)/(Math.PI*2));}
    const turn=this.headings.get(u)??(u.facing===1?.125:.625);
    return (Math.round(turn*count)%count+count)%count;
  }
  drawUnit(ctx:Ctx,u:Unit,game:Game,time:number):boolean {
    if(!this.pack)return false;
    const staticId = gaiaUnitIds[u.kind], poses = staticId === undefined ? undefined : this.pack.gaia[staticId];
    if (poses?.length) {
      // The public Gaia export contains static poses, not a walking sequence.
      const result = this.blit(ctx, poses[this.angle(u, game, poses.length)], COLORS[u.owner]);
      if (result) this.stats.unitDraws++;
      return result;
    }
    let id=unitIds[u.kind];if(id==null)return false;
    if(u.kind==='trebuchet'&&u.packed)id=331;
    if(u.kind==='villager'&&u.id%2)id=293;
    const set=this.pack.civilizations[game.state.players[u.owner].civilization]?.units[id];if(!set)return false;
    const moving=u.path.length>0,color=COLORS[u.owner];
    let result=false;
    if(u.kind==='villager'){
      const target=u.order.type==='return'?game.get(u.order.resume):'target' in u.order?game.get(u.order.target):null;
      let job:string|undefined;
      if(['build','repair'].includes(u.order.type))job='builder';
      else if(u.order.type==='return')job=u.carryKind==='wood'?'lumberjack':u.carryKind==='gold'?'miner_gold':u.carryKind==='stone'?'miner_stone':'farmer';
      else if(u.order.type==='gather'&&target)job=({tree:'lumberjack',gold:'miner_gold',stone:'miner_stone',berries:'forager',farm:'farmer',boar:'hunter',deer:'hunter',sheep:'shepherd'} as Record<string,string>)[target.kind];
      const work=job&&this.pack.villagers[u.id%2?'female':'male'][job];
      if(work){
        const animation=moving?(u.carrying>0&&work.carry?work.carry:work.walk):work.task;
        const keys=animation[this.angle(u,game,animation.length)];
        result=this.blit(ctx,cycle(keys,time,moving?.11:.16),color);
      }
    }
    if(!result){
      const animation=moving?set.walk:(u.attackWindup || (u.order.type==='attack'||u.order.type==='attackGround')&&u.cooldown>0?set.attack:undefined);
      const angle=this.angle(u,game,animation?.length??set.idle.length);
      const id=animation?cycle(animation[angle],time,moving?.11:.14):set.idle[angle];
      // Ships have separately anchored sail layers and null frames at hidden angles.
      const sails=set.sails?.map((keys,i)=>({id:keys[angle],at:set.sailAt?.[i]??[0,0]}))??[];
      const ready=[id,...sails.map(s=>s.id).filter((n):n is number=>n!=null)].map(key=>this.frameReady(key));
      if(ready.every(Boolean)){
        result=this.blit(ctx,id,color);
        for(const sail of sails)if(sail.id!=null)this.blit(ctx,sail.id,color,0,0,sail.at[0],sail.at[1]);
      }
    }
    if(result)this.stats.unitDraws++;
    return result;
  }
  resourceFrame(node:Pick<ResourceNode,'kind'|'variant'|'amount'|'hp'|'sheepMotion'>,time=0):number|undefined {
    if (!this.pack || deadResourceIds[node.kind] !== undefined && node.amount <= 0) return;
    const direction = sheepDirection(node), animation = this.pack.animals?.[node.kind];
    if (direction !== undefined && animation) {
      const walk = node.sheepMotion?.moving ? animation.walk?.[direction] : undefined;
      if (walk?.length) return walk[sheepStep(node,time) % walk.length];
      if (animation.idle[direction] !== undefined) return animation.idle[direction];
    }
    const id=isAnimalCarcass(node)?deadResourceIds[node.kind]:node.kind==='tree'&&node.amount<=0?415:resourceIds[node.kind];
    const keys=id===undefined?undefined:this.pack.gaia[id];
    return keys?.[Math.abs(Math.floor(node.variant))%keys.length];
  }
  resourceCacheKey(node:Pick<ResourceNode,'kind'|'variant'|'amount'|'hp'|'sheepMotion'>,time=0):string|undefined {
    const frame=this.resourceFrame(node,time);
    return frame!==undefined && this.frameReady(frame) ? `frame:${frame}` : undefined;
  }
  drawResource(ctx:Ctx,node:Pick<ResourceNode,'kind'|'variant'|'amount'|'hp'|'owner'|'sheepMotion'>,time=0):boolean {
    if(!this.pack)return false;
    if(deadResourceIds[node.kind]!==undefined&&node.amount<=0)return true;
    if(node.kind==='deepFish'||node.kind==='shoreFish'){
      const fish=this.pack.fish[node.kind==='deepFish'?53:69];
      const frame=fish.frames[Math.floor((time*1000+node.variant*71)/fish.ms)%fish.frames.length];
      if(frame==null)return true;
      return this.blit(ctx,frame,null);
    }
    const frame=this.resourceFrame(node,time);
    if(frame===undefined)return false;
    const result=this.blit(ctx,frame,node.kind==='sheep'?COLORS[node.owner??0]:null);
    if(result)this.stats.resourceDraws++;return result;
  }
  drawTerrainBase(ctx:Ctx,key:string,minX:number,minY:number,maxX:number,maxY:number):boolean {
    const info=this.pack?.terrain.textures[key];if(!info)return false;
    const image=this.image(info[0]);if(!image)return false;
    const size=this.pack!.terrain.tilePx;
    ctx.save();ctx.transform(32/size,16/size,-32/size,16/size,0,0);
    ctx.fillStyle=ctx.createPattern(image,'repeat')!;
    ctx.fillRect(minX*size,minY*size,(maxX-minX)*size,(maxY-minY)*size);
    ctx.restore();this.stats.terrainDraws++;return true;
  }
  drawTerrain(ctx:Ctx,key:string,x:number,y:number,edges=0):boolean {
    const info=this.pack?.terrain.textures[key];if(!info)return false;
    const image=this.image(info[0]);if(!image)return false;
    const size=this.pack!.terrain.tilePx,repeat=info[1],sx=((Math.floor(x)%repeat)+repeat)%repeat*size,sy=((Math.floor(y)%repeat)+repeat)%repeat*size;
    ctx.save();ctx.transform(32/size,16/size,-32/size,16/size,0,0);
    // Project neighboring texels into the overlap, without stretching the tile.
    // Three source pixels cover both raster passes (tile cache and zoomed world),
    // including the minimum zoom. Repeating the atlas also handles its border.
    const bleed=3;
    const fill=(target:Ctx)=>{
      target.save();target.translate(-sx,-sy);target.fillStyle=target.createPattern(image,'repeat')!;
      target.fillRect(sx-bleed,sy-bleed,size+bleed*2,size+bleed*2);target.restore();
    };
    if(edges){
      const tile=canvas(size+bleed*2,size+bleed*2),out=tile.getContext('2d')!;out.translate(bleed,bleed);fill(out);out.globalCompositeOperation='destination-out';
      for(let side=0;side<4;side++)if(edges&(1<<side)){
        const pts=[[0,0,8,0],[size,0,size-8,0],[0,0,0,8],[0,size,0,size-8]][side];
        const fade=out.createLinearGradient(pts[0],pts[1],pts[2],pts[3]);fade.addColorStop(0,'#000');fade.addColorStop(1,'#0000');out.fillStyle=fade;out.fillRect(-bleed,-bleed,size+bleed*2,size+bleed*2);
      }
      ctx.drawImage(tile,-bleed,-bleed);
    }else fill(ctx);
    ctx.restore();this.stats.terrainDraws++;return true;
  }
  portrait(kind:UnitKind|BuildingKind,owner=1,level=0,civ:Civilization='britons',age=3):string|null {
    if(!this.pack)return null;
    const image=canvas(512,512),ctx=image.getContext('2d')!;ctx.translate(256,384);
    let drawn=false;
    if(kind in BUILDINGS)drawn=this.drawBuilding(ctx,{kind:kind as BuildingKind,owner:owner as 1|2,id:0},civ,age,level);
    else {
      const id=unitIds[kind as UnitKind],set=id==null?null:this.pack.civilizations[civ]?.units[id];
      if(set)drawn=this.blit(ctx,set.idle[Math.round(set.idle.length/8)],COLORS[owner]);
      const staticId = gaiaUnitIds[kind as UnitKind], poses = staticId === undefined ? undefined : this.pack.gaia[staticId];
      if (poses?.length) drawn = this.blit(ctx, poses[0], COLORS[owner]);
    }
    if(!drawn)return null;
    const pixels=ctx.getImageData(0,0,512,512).data;let minX=512,minY=512,maxX=0,maxY=0;
    for(let y=0;y<512;y++)for(let x=0;x<512;x++)if(pixels[(y*512+x)*4+3]>24){minX=Math.min(x,minX);minY=Math.min(y,minY);maxX=Math.max(x,maxX);maxY=Math.max(y,maxY);}
    if(maxX<=minX)return null;
    const result=canvas(160,144),out=result.getContext('2d')!;out.fillStyle='#263122';out.fillRect(0,0,160,144);
    const w=maxX-minX+1,h=maxY-minY+1,scale=Math.min(142/w,128/h);
    out.drawImage(image,minX,minY,w,h,80-w*scale/2,136-h*scale,w*scale,h*scale);return result.toDataURL('image/webp');
  }
  level(b:Building,game:Game){return buildingLevel(b.kind,game.state.players[b.owner]);}
}
export const deAssets=new DEAssets();
