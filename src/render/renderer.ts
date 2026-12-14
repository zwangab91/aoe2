import { buildingLevel, isGate, isAnimalCarcass } from '../game/rules';
import { BUILDINGS, UNITS } from '../game/data';
import { Game } from '../game/engine';
import { buildingAppearance, hiddenBuildings } from '../game/visibility';
import type { Building, BuildingKind, BuildingMemory, Entity, Point, ResourceNode, Unit } from '../game/types';
import { drawBuilding, drawResource, drawUnit, iso, polygon } from './art';
import { sheepDirection, sheepStep } from './sheep-motion';
import { deAssets } from './de-assets';
import { tileMask } from './tile-mask';
import { treasonSignals } from '../game/intelligence';

export interface RenderOptions {
  selected: Set<number>; hover: number | null; showHealth: boolean;
  placement: { kind: BuildingKind; x: number; y: number; valid: boolean } | null;
  drag: { start: Point; end: Point } | null;
  marker: { x: number; y: number; time: number; attack: boolean } | null;
}
const hash = (x: number, y: number, seed = 0) => {
  let h = Math.imul(x + seed, 374761393) ^ Math.imul(y, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177);
  return ((h ^ h >>> 16) >>> 0) / 4294967295;
};

export class Renderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  minimap: HTMLCanvasElement;
  miniCtx: CanvasRenderingContext2D;
  width = 0; height = 0; zoom = 1;
  camera: Point = { x: 15.5, y: 28 };
  sprites = new Map<string, HTMLCanvasElement>();
  unitSprites = new Map<string, HTMLCanvasElement>();
  masks = new WeakMap<HTMLCanvasElement, Uint8ClampedArray>();
  frame = 0;
  lastMini = -1;
  mapSize = 96;
  assets = deAssets;
  private assetRevision = -1;
  private minimapDirty = true;
  constructor(canvas: HTMLCanvasElement, minimap: HTMLCanvasElement) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.minimap = minimap; this.miniCtx = minimap.getContext('2d')!;
    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.width = rect.width; this.height = rect.height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(rect.width * dpr); this.canvas.height = Math.round(rect.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Assigning a canvas dimension clears its pixels, even when it is unchanged.
    // Keep the fixed minimap bitmap while its CSS size changes responsively.
    if (this.minimap.width !== 480 || this.minimap.height !== 272) {
      this.minimap.width = 480; this.minimap.height = 272;
    }
    this.minimapDirty = true;
  }
  worldToScreen(x: number, y: number, z = 0): Point {
    const p = iso(x - this.camera.x, y - this.camera.y, z);
    return { x: this.width / 2 + p[0] * this.zoom, y: this.height / 2 + p[1] * this.zoom };
  }
  screenToWorld(x: number, y: number): Point {
    const a = (x - this.width / 2) / (32 * this.zoom), b = (y - this.height / 2) / (16 * this.zoom);
    return { x: (a + b) / 2 + this.camera.x, y: (b - a) / 2 + this.camera.y };
  }
  pan(dx: number, dy: number) {
    const a = dx / (32 * this.zoom), b = dy / (16 * this.zoom);
    this.camera.x = Math.max(1, Math.min(this.mapSize - 1, this.camera.x + (a + b) / 2));
    this.camera.y = Math.max(1, Math.min(this.mapSize - 1, this.camera.y + (b - a) / 2));
  }
  setZoom(value: number, anchor?: Point) {
    const before = anchor ? this.screenToWorld(anchor.x, anchor.y) : null;
    this.zoom = Math.min(1.65, Math.max(.55, value));
    if (before && anchor) {
      const after = this.screenToWorld(anchor.x, anchor.y);
      this.camera.x += before.x - after.x; this.camera.y += before.y - after.y;
    }
  }
  center(point: Point) { this.camera = { x: point.x, y: point.y }; }

  hitTest(game: Game, sx: number, sy: number): Entity | undefined {
    const candidates: { entity: Entity; depth: number; distance: number }[] = [];
    for (const entity of [...game.state.units, ...game.state.buildings, ...game.state.nodes]) {
      if (!game.isSelectable(entity)) continue;
      const p = this.worldToScreen(entity.x, entity.y);
      const depth = entity.x + entity.y + (entity.entity === 'building' ? ['farm','fishTrap'].includes(entity.kind) ? -15 : BUILDINGS[entity.kind].size / 2 - .6 : 0);
      if (entity.entity === 'unit') {
        const dx = sx - p.x, dy = sy - (p.y - 17 * this.zoom);
        if (Math.abs(dx) < (UNITS[entity.kind].domain === 'water' ? 43 : 13) * this.zoom && Math.abs(dy) < (UNITS[entity.kind].domain === 'water' ? 44 : 22) * this.zoom) candidates.push({ entity, depth, distance: dx * dx + dy * dy });
      } else if (entity.entity === 'building') {
        const localX = (sx - p.x) / this.zoom, localY = (sy - p.y) / this.zoom;
        if (Math.abs(localX) < 256 && localY > -384 && localY < 128 && this.pixelHit(this.buildingSprite(entity,game), localX + 256, localY + 384)) candidates.push({ entity, depth, distance: Math.abs(localX) + Math.abs(localY) });
      } else {
        const localX = (sx - p.x) / this.zoom, localY = (sy - p.y) / this.zoom;
        const shoal = entity.kind === 'deepFish' || entity.kind === 'shoreFish';
        if (shoal ? (localX/26)**2 + (localY/12)**2 < 1 : Math.abs(localX) < 100 && localY > -200 && localY < 56 && this.pixelHit(this.resourceSprite(entity,game.state.time), localX + 100, localY + 200)) candidates.push({ entity, depth, distance: localX * localX + localY * localY });
      }
    }
    return candidates.sort((a, b) => b.depth - a.depth || a.distance - b.distance)[0]?.entity;
  }

  private pixelHit(sprite: HTMLCanvasElement, x: number, y: number): boolean {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= sprite.width || y >= sprite.height) return false;
    let mask = this.masks.get(sprite);
    if (!mask) { mask = sprite.getContext('2d')!.getImageData(0, 0, sprite.width, sprite.height).data; this.masks.set(sprite, mask); }
    return mask[(y * sprite.width + x) * 4 + 3] > 70;
  }

  private resourceSprite(node: Pick<ResourceNode,'kind'|'variant'|'amount'|'hp'|'owner'|'sheepMotion'>,time=0): HTMLCanvasElement {
    const direction=sheepDirection(node), facing=direction===undefined?'static':direction>=3&&direction<=5?'left':'right';
    const pose=deAssets.resourceCacheKey(node,time)??`fallback:${node.kind==='sheep'?0:node.variant}:${facing}:${sheepStep(node,time)%4}`;
    const key = `resource:${node.kind}:${node.amount<=0}:${isAnimalCarcass(node)}:${node.owner??0}:${pose}`;
    let sprite = this.sprites.get(key);
    if (!sprite) {
      sprite = document.createElement('canvas'); sprite.width = 200; sprite.height = 256;
      const ctx = sprite.getContext('2d')!; ctx.translate(100, 200);
      if(!deAssets.drawResource(ctx,node,time))drawResource(ctx,{...node,id:0},time);
      this.sprites.set(key, sprite);
    }
    return sprite;
  }
  private buildingSprite(building: Building | BuildingMemory, game:Game): HTMLCanvasElement {
    const { civilization, age, level, shape } = building.entity === 'memory' ? building : buildingAppearance(building, game.state);
    const stage=['farm','fishTrap'].includes(building.kind)?-1:deAssets.constructionStage(building.kind,building.progress);
    const key = `${building.kind}:${building.owner}:${isGate(building.kind) && building.gateOpen}:${level}:${civilization}:${age}:${shape}:${building.kind==='house'?building.id%3:0}:${stage}`;
    let sprite = this.sprites.get(key);
    if (!sprite) {
      sprite = document.createElement('canvas'); sprite.width = 512; sprite.height = 512;
      const ctx = sprite.getContext('2d')!; ctx.translate(256, 384);
      if(stage>=0){
        if(!deAssets.drawConstruction(ctx,building))drawBuilding(ctx,{...building,progress:(stage+.5)/3},0,level);
      }else if(!deAssets.drawBuilding(ctx,{kind:building.kind,owner:building.owner,id:building.id,gateOpen:building.gateOpen},civilization,age,level,shape))drawBuilding(ctx, { ...building, progress: 1 },0,level);
      this.sprites.set(key, sprite);
    }
    return sprite;
  }

  private unitSprite(unit: Unit, time: number): HTMLCanvasElement {
    const moving = unit.path.length > 0;
    const working = (unit.order.type === 'gather' || unit.order.type === 'build') && unit.work > 0;
    const attacking = unit.cooldown > 0;
    const phase = moving || working ? Math.floor(((time * (working ? 9 : 11) + (moving ? unit.id : 0)) % (Math.PI * 2)) / (Math.PI * 2) * 8) : 0;
    const key = [unit.kind,unit.owner,unit.facing,moving,working,attacking,phase,unit.carrying > 0 ? unit.carryKind : '',unit.packed].join(':');
    let sprite = this.unitSprites.get(key);
    if (!sprite) {
      sprite = document.createElement('canvas'); sprite.width=120; sprite.height=140;
      const ctx=sprite.getContext('2d')!;ctx.translate(60,110);
      drawUnit(ctx,{...unit,id:0},phase*Math.PI*2/8/(working?9:11),moving);
      if (this.unitSprites.size >= 512) this.unitSprites.delete(this.unitSprites.keys().next().value!);
      this.unitSprites.set(key,sprite);
    }
    return sprite;
  }

  private terrainSprite(type: number, variant: number, patch: number, above: boolean, below: boolean, x=0,y=0,edges=0): HTMLCanvasElement {
    const texture=type===0?'g_grs':type===1?'g_ds3':type===2?'g_wtr':type===4?'g_bch':null;
    const key = deAssets.status==='ready'&&texture?`de-terrain:${texture}:${x%16}:${y%16}:${edges}`:`terrain:${type}:${variant}:${patch}:${above}:${below}`;
    let sprite=this.sprites.get(key);if(sprite)return sprite;
    sprite=document.createElement('canvas');sprite.width=80;sprite.height=48;
    const ctx=sprite.getContext('2d')!;ctx.translate(40,8);const r=variant/8;
    if(edges)deAssets.drawTerrain(ctx,'g_grs',x,y);
    if(texture&&deAssets.drawTerrain(ctx,texture,x,y,edges)){this.sprites.set(key,sprite);return sprite;}
    const color=type===-1?'#000000':type===2?`rgb(${63+r*5},${97+r*7},${95+r*6})`:type===1?`rgb(${137+r*8+patch},${132+r*7+patch},${92+r*8})`:type===4?`rgb(${146+r*8},${144+r*7},${105+r*5})`:type===3?'#a8a68b':`rgb(${110+r*3+patch},${130+r*4+patch},${78+r*3+patch})`;
    polygon(ctx,[[0,0],[32,16],[0,32],[-32,16]],color,color,.65);
    if(type!==-1&&type!==3) {
      ctx.save();ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(32,16);ctx.lineTo(0,32);ctx.lineTo(-32,16);ctx.closePath();ctx.clip();
      for(let i=0;i<650;i++){const x=hash(i,variant+17)*64-32,y=hash(i+701,variant+31)*32,n=hash(i+2000,variant+51);ctx.fillStyle=type===2?(n>.5?'#c2d4af12':'#113b4318'):n>.62?'#dfc98525':n>.25?'#203e241a':'#715b3220';ctx.fillRect(x,y,1+n*2,.6+n);}
      ctx.restore();
    }
    if(type===3){
      for(let j=0;j<4;j++){const a=iso(j/4,0),b=iso(j/4,1);ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.strokeStyle='#656e5c55';ctx.lineWidth=.8;ctx.stroke();}
      if(!above){ctx.beginPath();ctx.moveTo(...iso(0,0,5));ctx.lineTo(...iso(1,0,5));ctx.strokeStyle='#c4c3a6';ctx.lineWidth=5;ctx.stroke();}
      if(!below){ctx.beginPath();ctx.moveTo(...iso(0,1,5));ctx.lineTo(...iso(1,1,5));ctx.strokeStyle='#888e77';ctx.lineWidth=5;ctx.stroke();}
    }else if(type!==2&&type!==-1){
      for(let i=0;i<28;i++){const a=hash(variant+i*17,1),b=hash(variant,1+i*13),q=iso(a,b);
        if(type===0&&a>.3){ctx.strokeStyle=i%2?'#c0c08b45':'#4b693b35';ctx.lineWidth=.8;ctx.beginPath();ctx.moveTo(q[0]-2,q[1]);ctx.lineTo(q[0]-3,q[1]-3);ctx.moveTo(q[0],q[1]);ctx.lineTo(q[0]+1,q[1]-4);ctx.stroke();}
        else{ctx.fillStyle=type===1?'#d6c79735':'#80914b35';ctx.fillRect(q[0],q[1],2,1);}
      }
    }
    this.sprites.set(key,sprite);return sprite;
  }

  draw(game: Game, options: RenderOptions, realTime: number) {
    const ctx = this.ctx, state = game.state, z = this.zoom;
    if(this.assetRevision!==deAssets.revision){this.sprites.clear();this.masks=new WeakMap();this.assetRevision=deAssets.revision;}
    this.mapSize = state.size;
    ctx.fillStyle = '#000000'; ctx.fillRect(0, 0, this.width, this.height);
    const corners = [[-160, -160], [this.width + 160, -160], [-160, this.height + 180], [this.width + 160, this.height + 180]].map(([x, y]) => this.screenToWorld(x, y));
    const minX = Math.max(0, Math.floor(Math.min(...corners.map(p => p.x)))), maxX = Math.min(state.size - 1, Math.ceil(Math.max(...corners.map(p => p.x))));
    const minY = Math.max(0, Math.floor(Math.min(...corners.map(p => p.y)))), maxY = Math.min(state.size - 1, Math.ceil(Math.max(...corners.map(p => p.y))));
    ctx.save(); ctx.translate(this.width / 2, this.height / 2); ctx.scale(z, z);
    const camera = iso(this.camera.x, this.camera.y); ctx.translate(-camera[0], -camera[1]);
    const ground=deAssets.drawTerrainBase(ctx,'g_grs',minX,minY,maxX+1,maxY+1);
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const p = iso(x,y), type=state.terrain[y*state.size+x], fog=state.fog[y*state.size+x];
      if (fog === 0) continue;
      const variant=Math.floor(hash(x,y,state.seed)*8), patch=Math.round(Math.sin(x*.6+y*.18)*4+Math.cos(y*.5-x*.2)*3);
      const above=type===3&&y>0&&state.terrain[(y-1)*state.size+x]===3, below=type===3&&state.terrain[(y+1)*state.size+x]===3;
      const edges=type===1?[[x-1,y],[x+1,y],[x,y-1],[x,y+1]].reduce((bits,[xx,yy],i)=>bits|(state.terrain[yy*state.size+xx]!==type?1<<i:0),0):0;
      if(type!==0||!ground)ctx.drawImage(this.terrainSprite(type,variant,patch,above,below,x,y,edges),p[0]-40,p[1]-8);
      if (type === 2) {
        ctx.strokeStyle='rgba(169,195,170,.10)';ctx.lineWidth=1;
        const xx=p[0]-7+Math.sin(realTime*.4+x)*4;ctx.beginPath();ctx.moveTo(xx,p[1]+15);ctx.lineTo(xx+14,p[1]+16);ctx.stroke();
      }
    }
    // Composite each fog region once, after terrain overlap. Shared tile edges
    // must not darken twice or let a later visible tile paint into unseen land.
    ctx.fillStyle='#000000';ctx.fill(tileMask(state.fog,state.size,minX,minY,maxX,maxY,0));
    ctx.fillStyle='#00000070';ctx.fill(tileMask(state.fog,state.size,minX,minY,maxX,maxY,1));
    const visible = [...state.nodes, ...state.buildings, ...state.units, ...hiddenBuildings(state)].filter(e => {
      if (e.entity === 'unit' && e.garrisonedIn || e.entity === 'resource' && e.amount <= 0 && e.kind !== 'tree') return false;
      const p = iso(e.x, e.y);
      const sx = (p[0] - camera[0]) * z + this.width / 2, sy = (p[1] - camera[1]) * z + this.height / 2;
      if (sx < -180 || sy < -40 || sx > this.width + 180 || sy > this.height + 180) return false;
      return e.entity === 'memory' || game.isVisible(e);
    }).sort((a, b) => {
      const da = a.x + a.y + (a.entity === 'building' || a.entity === 'memory' ? ['farm','fishTrap'].includes(a.kind) ? -15 : BUILDINGS[a.kind].size / 2 - .6 : 0);
      const db = b.x + b.y + (b.entity === 'building' || b.entity === 'memory' ? ['farm','fishTrap'].includes(b.kind) ? -15 : BUILDINGS[b.kind].size / 2 - .6 : 0);
      return da - db;
    });
    for (const entity of visible) {
      const p = iso(entity.x, entity.y), selected = entity.entity !== 'memory' && options.selected.has(entity.id), hovered = entity.entity !== 'memory' && options.hover === entity.id;
      ctx.save(); ctx.translate(...p);
      if (selected || hovered) {
        const owner = entity.entity === 'resource' ? 0 : entity.owner;
        ctx.strokeStyle = owner === 2 ? '#e4a187' : selected ? '#e5dc9d' : '#efebcb9c'; ctx.fillStyle = owner === 2 ? '#c6635d1f' : '#e7d99d16'; ctx.lineWidth = selected ? 1.8 : 1;
        ctx.beginPath();
        if (entity.entity === 'building') {
          const half = BUILDINGS[entity.kind].size / 2 + .15;
          ctx.moveTo(...iso(-half, -half)); ctx.lineTo(...iso(half, -half)); ctx.lineTo(...iso(half, half)); ctx.lineTo(...iso(-half, half)); ctx.closePath();
        } else ctx.ellipse(0, 1, entity.entity === 'unit' ? 14 : 22, entity.entity === 'unit' ? 7 : 11, 0, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
      }
      if (entity.entity === 'resource') {
        if (state.fog[Math.floor(entity.y) * state.size + Math.floor(entity.x)] === 1) ctx.globalAlpha = .48;
        if(!['deepFish','shoreFish'].includes(entity.kind)||!deAssets.drawResource(ctx,entity,realTime))ctx.drawImage(this.resourceSprite(entity,state.time), -100, -200);
      } else if (entity.entity === 'building' || entity.entity === 'memory') {
        ctx.save(); ctx.scale(1.03, .5); ctx.fillStyle = '#26342624'; ctx.beginPath(); ctx.ellipse(8, 6, BUILDINGS[entity.kind].size * 29, BUILDINGS[entity.kind].size * 17, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        ctx.globalAlpha=entity.entity === 'memory' ? .48 : 1;
        ctx.drawImage(this.buildingSprite(entity,game), -256, -384);
        ctx.globalAlpha=1;
        if (entity.entity === 'building' && entity.hp < entity.maxHp * .5 && entity.progress === 1) this.smoke(ctx, entity.id, realTime);
      } else {
        if(!deAssets.drawUnit(ctx,entity,game,realTime))ctx.drawImage(this.unitSprite(entity,realTime),-60,-110);
        if (entity.relicId) { ctx.fillStyle = '#f4d97d'; ctx.fillRect(-2, -48, 4, 12); ctx.fillRect(-5, -45, 10, 3); }
      }
      if (entity.entity !== 'resource' && entity.entity !== 'memory' && (selected || hovered || options.showHealth || state.time - entity.lastHit < 5 || entity.entity === 'building' && entity.progress < 1)) {
        const building = entity.entity === 'building';
        const width = building ? 54 : 27;
        const y = building ? entity.kind === 'farm' ? -20 : entity.kind === 'townCenter' || entity.kind === 'castle' ? -130 : -83 : ['knight', 'scout', 'ram'].includes(entity.kind) ? -65 : -53;
        ctx.fillStyle = '#182b24d9'; ctx.fillRect(-width / 2 - 1, y - 1, width + 2, 6);
        ctx.fillStyle = entity.hp / entity.maxHp > .5 ? entity.owner === 1 ? '#98b791' : '#c57e68' : '#d7ad63';
        ctx.fillRect(-width / 2, y, width * Math.max(0, entity.hp / entity.maxHp), 4);
        if (building && entity.progress < 1) { ctx.fillStyle = '#ceb77d'; ctx.fillRect(-width / 2, y + 8, width * entity.progress, 2); }
      }
      ctx.restore();
    }
    for (const entity of state.buildings) if (entity.owner === 1 && options.selected.has(entity.id) && entity.rally) {
      const p = iso(entity.rally.x, entity.rally.y); ctx.strokeStyle = '#ddcb8b'; ctx.setLineDash([4, 5]); ctx.lineWidth = 1;
      const start = iso(entity.x, entity.y); ctx.beginPath(); ctx.moveTo(...start); ctx.lineTo(...p); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(...p); ctx.lineTo(p[0], p[1] - 24); ctx.stroke(); polygon(ctx, [[p[0], p[1] - 24], [p[0] + 16, p[1] - 20], [p[0], p[1] - 15]], '#cdb676');
    }
    if (options.placement) {
      const { kind, x, y, valid } = options.placement, p = iso(x, y), half = BUILDINGS[kind].size / 2;
      ctx.save(); ctx.translate(...p); ctx.globalAlpha = .6;
      const player=game.state.players[1];
      if(!deAssets.drawBuilding(ctx,{kind,owner:1,id:-1},player.civilization,player.age,buildingLevel(kind,player)))drawBuilding(ctx, { kind, owner: 1, progress: 1, id: -1 }, realTime);
      polygon(ctx, [iso(-half, -half), iso(half, -half), iso(half, half), iso(-half, half)], valid ? '#89bd7f45' : '#cb605d65', valid ? '#b3d89d' : '#ed9c88', 2);
      ctx.restore();
    }
    for (const shot of state.projectiles) {
      if (!game.isPointVisible(projectilePosition(shot))) continue;
      const t = Math.min(1, shot.elapsed / shot.duration), start = iso(shot.x, shot.y), end = iso(shot.tx, shot.ty);
      const arc = Math.sin(t * Math.PI) * Math.min(180, Math.abs(shot.arc) * Math.hypot(end[0] - start[0], end[1] - start[1]));
      const x = start[0] + (end[0] - start[0]) * t, y = start[1] + (end[1] - start[1]) * t - arc - 18 * (shot.ground ? 1 - t : 1);
      ctx.save();
      if (shot.visual === 'fire') {
        // Original fallback effect; native DE projectile sprites are not installed.
        const direction = Math.atan2(end[1] - start[1], end[0] - start[0]);
        ctx.translate(x, y); ctx.rotate(direction);
        polygon(ctx, [[5, 0], [-3, -5], [-15, -2], [-9, 1], [-14, 4], [-2, 4]], '#ef7f29');
        ctx.fillStyle = '#ffe0a2'; ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill();
      } else if (shot.visual === 'stone' || shot.visual === 'cannon' || shot.visual === 'bullet') {
        ctx.fillStyle = '#0005'; ctx.beginPath(); ctx.ellipse(x, y + arc + 18, 4, 2, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = shot.visual === 'stone' ? '#96846a' : shot.visual === 'bullet' ? '#ead6ac' : '#292a25';
        ctx.strokeStyle = '#191a17'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(x, y, shot.visual === 'stone' ? 4.5 : shot.visual === 'bullet' ? 1.8 : 3.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else {
        ctx.translate(x, y); ctx.rotate(shot.visual === 'axe' ? t * Math.PI * 8 : Math.atan2(end[1] - start[1], end[0] - start[0]));
        ctx.strokeStyle = '#ceb988'; ctx.lineWidth = shot.visual === 'bolt' ? 2 : 1.5;
        ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(3, 0); ctx.stroke();
        ctx.fillStyle = '#c5cbd0'; ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(0, shot.visual === 'axe' ? -5 : -2); ctx.lineTo(0, shot.visual === 'axe' ? 5 : 2); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    for (const effect of state.effects) {
      const start = iso(effect.x, effect.y), t = 1 - effect.life / effect.maxLife;
      const targetPoint = { x: effect.tx ?? effect.x, y: effect.ty ?? effect.y };
      const point = effect.kind === 'arrow' ? { x: effect.x + (targetPoint.x - effect.x) * t, y: effect.y + (targetPoint.y - effect.y) * t } : effect.kind === 'hit' ? targetPoint : effect;
      if (!game.isPointVisible(point)) continue;
      ctx.save();
      if (effect.kind === 'arrow') {
        const target = iso(effect.tx!, effect.ty!), x = start[0] + (target[0] - start[0]) * t, y = start[1] + (target[1] - start[1]) * t - Math.sin(t * Math.PI) * 35 - 20;
        ctx.strokeStyle = '#e6d8a7'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - (target[0] - start[0]) * .06, y - (target[1] - start[1]) * .06 + 2); ctx.stroke();
      } else if (effect.kind === 'hit') {
        const target = iso(targetPoint.x, targetPoint.y, 18); ctx.globalAlpha = 1 - t; ctx.strokeStyle = '#f4d8a1'; ctx.lineWidth = 2;
        for (let i = 0; i < 5; i++) { const a = i * 1.25; ctx.beginPath(); ctx.moveTo(target[0] + Math.cos(a) * 3, target[1] + Math.sin(a) * 3); ctx.lineTo(target[0] + Math.cos(a) * (8 + t * 8), target[1] + Math.sin(a) * (8 + t * 8)); ctx.stroke(); }
      } else {
        ctx.globalAlpha = 1 - t; ctx.strokeStyle = effect.kind === 'complete' ? '#e5d49b' : '#9e9877'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(start[0], start[1], 15 + t * 40, 7 + t * 20, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }
    if (options.marker && realTime - options.marker.time < .8) {
      const marker = options.marker, p = iso(marker.x, marker.y), t = (realTime - marker.time) / .8;
      ctx.globalAlpha = 1 - t; ctx.strokeStyle = marker.attack ? '#edab89' : '#eee3af'; ctx.lineWidth = 1.5;
      for (let i = 0; i < 2; i++) { ctx.beginPath(); ctx.ellipse(p[0], p[1], 8 + i * 6 + t * 12, 4 + i * 3 + t * 6, 0, 0, Math.PI * 2); ctx.stroke(); }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    if (options.drag) {
      const { start, end } = options.drag; ctx.fillStyle = '#d5dbb41a'; ctx.strokeStyle = '#e3d9a6'; ctx.lineWidth = 1;
      ctx.fillRect(start.x, start.y, end.x - start.x, end.y - start.y); ctx.strokeRect(start.x + .5, start.y + .5, end.x - start.x, end.y - start.y);
    }
    if (++this.frame % 5 === 0 || this.minimapDirty) { this.drawMinimap(game); this.minimapDirty = false; }
  }

  private smoke(ctx: CanvasRenderingContext2D, id: number, time: number) {
    for (let i = 0; i < 4; i++) {
      const t = (time * .35 + i / 4 + id * .17) % 1;
      ctx.fillStyle = `rgba(45,43,35,${(1 - t) * .35})`; ctx.beginPath(); ctx.ellipse(10 + Math.sin(t * 5) * 8, -48 - t * 50, 4 + t * 12, 5 + t * 11, 0, 0, Math.PI * 2); ctx.fill();
    }
  }

  miniPoint(x: number, y: number): Point { const scale = 60 / this.mapSize; return { x: 240 + (x - y) * 3.7 * scale, y: 16 + (x + y) * 2 * scale }; }
  miniToWorld(x: number, y: number): Point {
    // The canvas is contained in a responsive panel. Ignore its letterbox margins.
    const { clientWidth: width, clientHeight: height, clientLeft, clientTop } = this.minimap;
    const fit = Math.min(width / 480, height / 272);
    const pixelX = (x - clientLeft - (width - 480 * fit) / 2) / fit;
    const pixelY = (y - clientTop - (height - 272 * fit) / 2) / fit;
    const scale = 60 / this.mapSize;
    const a = (pixelX - 240) / (3.7 * scale), b = (pixelY - 16) / (2 * scale);
    return { x: Math.max(0, Math.min(this.mapSize - 1, (a + b) / 2)), y: Math.max(0, Math.min(this.mapSize - 1, (b - a) / 2)) };
  }
  drawMinimap(game: Game) {
    const ctx = this.miniCtx, { size, terrain, fog } = game.state, scale = 60 / size;
    ctx.clearRect(0, 0, 480, 272);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const p = this.miniPoint(x, y), f = fog[y * size + x], type = terrain[y * size + x];
      const color = f === 0 ? '#000000' : type === 2 ? '#608f91' : type === 3 ? '#bebda1' : type === 1 ? '#a5a079' : '#7e8c5e';
      polygon(ctx, [[p.x, p.y], [p.x + 3.9 * scale, p.y + 2.1 * scale], [p.x, p.y + 4.2 * scale], [p.x - 3.9 * scale, p.y + 2.1 * scale]], color);
      if (f === 1) polygon(ctx, [[p.x, p.y], [p.x + 4 * scale, p.y + 2 * scale], [p.x, p.y + 4 * scale], [p.x - 4 * scale, p.y + 2 * scale]], '#00000070');
    }
    for (const node of game.state.nodes) if (node.amount > 0 && game.isVisible(node)) {
      const p = this.miniPoint(node.x, node.y); ctx.fillStyle = node.kind === 'tree' ? '#3f5b3e' : node.kind === 'gold' ? '#d1b566' : node.kind === 'stone' ? '#b6bc9d' : '#8d7155'; ctx.fillRect(p.x - 1.5, p.y - 1, 3, 3);
    }
    for (const entity of [...game.state.buildings, ...game.state.units, ...hiddenBuildings(game.state)]) if (entity.entity === 'memory' || game.isVisible(entity) && !(entity.entity === 'unit' && entity.garrisonedIn)) {
      const p = this.miniPoint(entity.x, entity.y); ctx.fillStyle = entity.entity === 'memory' ? '#834f47' : entity.owner === 1 ? '#8dcedd' : '#e28d76';
      const r = entity.entity === 'building' || entity.entity === 'memory' ? BUILDINGS[entity.kind].size * 1.9 : 2.6;
      ctx.fillRect(p.x - r / 2, p.y - r / 2, r, r);
    }
    if (game.state.time % 1 < .5) for (const signal of treasonSignals(game.state,1)) {
      const p=this.miniPoint(signal.x,signal.y);ctx.strokeStyle='#ff4444';ctx.lineWidth=3;
      ctx.beginPath();ctx.moveTo(p.x-6,p.y-6);ctx.lineTo(p.x+6,p.y+6);ctx.moveTo(p.x+6,p.y-6);ctx.lineTo(p.x-6,p.y+6);ctx.stroke();
    }
    if(game.state.scenario)for(const id of game.state.scenario.targets){const target=game.get(id);if(!target)continue;const p=this.miniPoint(target.x,target.y);ctx.strokeStyle='#ffdd76';ctx.lineWidth=2;ctx.beginPath();ctx.arc(p.x,p.y,8,0,Math.PI*2);ctx.stroke();}
    const corners = [[0, 0], [this.width, 0], [this.width, this.height], [0, this.height]].map(([x, y]) => this.screenToWorld(x, y)).map(p => this.miniPoint(p.x, p.y));
    ctx.strokeStyle = '#f2e4ae'; ctx.lineWidth = 1.7; ctx.beginPath(); corners.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)); ctx.closePath(); ctx.stroke();
  }
}
import { projectilePosition } from '../game/projectiles';
