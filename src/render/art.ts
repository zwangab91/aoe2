import { deAssets } from './de-assets';
import { isGate, isAnimalCarcass } from '../game/rules';
import { sheepDirection, sheepStep } from './sheep-motion';
import { BUILDINGS, UNITS } from '../game/data';
import type { Building, BuildingKind, ResourceNode, Unit, UnitKind, Civilization } from '../game/types';

export const TILE_W = 64;
export const TILE_H = 32;
type Ctx = CanvasRenderingContext2D;
type Vec = [number, number];
const blue = { dark: '#244c67', mid: '#346e8b', light: '#6399ae', flag: '#76b5d0' };
const red = { dark: '#713b34', mid: '#984b40', light: '#ba7060', flag: '#d27761' };

export const iso = (x: number, y: number, z = 0): Vec => [(x - y) * 32, (x + y) * 16 - z];
export function polygon(ctx: Ctx, points: Vec[], fill: string, stroke?: string, width = 1) {
  ctx.beginPath(); ctx.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
}
function line(ctx: Ctx, a: Vec, b: Vec, color: string, width = 1) {
  ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
}
function ellipse(ctx: Ctx, x: number, y: number, rx: number, ry: number, color: string) {
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
}
function box(ctx: Ctx, x: number, y: number, w: number, d: number, h: number, left = '#bdad8b', right = '#8f8268', top = '#d3c5a3', z = 0) {
  polygon(ctx, [iso(x, y + d, z), iso(x + w, y + d, z), iso(x + w, y + d, z + h), iso(x, y + d, z + h)], left, '#514f3b', .6);
  polygon(ctx, [iso(x + w, y + d, z), iso(x + w, y, z), iso(x + w, y, z + h), iso(x + w, y + d, z + h)], right, '#514f3b', .6);
  polygon(ctx, [iso(x, y, z + h), iso(x + w, y, z + h), iso(x + w, y + d, z + h), iso(x, y + d, z + h)], top, '#665d45', .6);
}
function roof(ctx: Ctx, x: number, y: number, w: number, d: number, base: number, height: number, owner: number, thatch = false) {
  const colors = thatch ? { dark: '#685d35', mid: '#b19955', light: '#c7b06c' } : { dark: '#52392c', mid: '#895c3b', light: '#bb8959' };
  const e = .15;
  const left = iso(x - e, y + d + e, base), right = iso(x + w + e, y + d + e, base), apex = iso(x + w / 2, y + d + e, base + height);
  polygon(ctx, [left, right, apex], '#d3c09a', '#524a34', 1);
  line(ctx, left, apex, '#5c4b31', 3); line(ctx, apex, right, '#5c4b31', 3);
  line(ctx, iso(x + w / 2, y + d + e, base + 2), apex, '#5c4b31', 2);
  polygon(ctx, [iso(x - e, y - e, base), iso(x + w / 2, y - e, base + height), apex, left], colors.mid, colors.dark);
  polygon(ctx, [iso(x + w / 2, y - e, base + height), iso(x + w + e, y - e, base), right, apex], colors.dark, colors.dark);
  // Individually drawn roof courses give the buildings an illustrated, tiled finish.
  for (let i = 1; i < 7; i++) {
    const t = i / 7;
    line(ctx, iso(x - e + (w / 2 + e) * t, y - e, base + height * t), iso(x - e + (w / 2 + e) * t, y + d + e, base + height * t), colors.light + '90', .8);
    line(ctx, iso(x + w + e - (w / 2 + e) * t, y - e, base + height * t), iso(x + w + e - (w / 2 + e) * t, y + d + e, base + height * t), colors.mid, .8);
  }
  for (let i = 1; i < d * 8; i++) {
    const yy = y - e + i / (d * 8) * (d + 2 * e);
    line(ctx, iso(x - e, yy, base), iso(x + w / 2, yy, base + height), '#15292224', .55);
  }
  for (let row=1;row<13;row++) {const t=row/13;for(let yy=y-e+(row%2)*.07;yy<y+d+e;yy+=.15){
    const end=Math.min(yy+.12,y+d+e),shade=((row*17+Math.round(yy*100))%4===0)?'#e0bd8150':'#20180e35';
    line(ctx,iso(x-e+(w/2+e)*t,yy,base+height*t),iso(x-e+(w/2+e)*t,end,base+height*t),shade,1.5);
    line(ctx,iso(x+w+e-(w/2+e)*t,yy,base+height*t),iso(x+w+e-(w/2+e)*t,end,base+height*t),shade,1.2);
  }}
  line(ctx, iso(x + w / 2, y - e, base + height), apex, colors.light, 2);
}
function masonry(ctx: Ctx, x: number, y: number, w: number, d: number, h: number, z = 0) {
  for(let row=0;row<Math.floor(h/6);row++)for(let col=0;col<Math.ceil(w/.3);col++) {
    const xx=x+col*.3+(row%2)*.15,ww=Math.min(.27,x+w-xx);if(ww<=0)continue;
    polygon(ctx,[iso(xx,y+d,z+row*6+1),iso(xx+ww,y+d,z+row*6+1),iso(xx+ww,y+d,z+row*6+5),iso(xx,y+d,z+row*6+5)],(row*11+col*7)%3?'#f0e3bf13':'#242a2420');
  }
  for (let height = 9; height < h; height += 9) {
    line(ctx, iso(x, y + d, height + z), iso(x + w, y + d, height + z), '#4b483a33', .8);
    line(ctx, iso(x + w, y, height + z), iso(x + w, y + d, height + z), '#443d343b', .8);
    for (let xx = .15 + (Math.round(height / 9) % 2) * .25; xx < w; xx += .5) line(ctx, iso(x + xx, y + d, height + z), iso(x + xx, y + d, height - 8 + z), '#625a4344', .7);
    for (let yy = .15 + (Math.round(height / 9) % 2) * .25; yy < d; yy += .5) line(ctx, iso(x + w, y + yy, height + z), iso(x + w, y + yy, height - 8 + z), '#463e3338', .7);
  }
}
function timber(ctx: Ctx, x: number, y: number, w: number, d: number, h: number) {
  for (let i = 0; i <= w; i += w / 3) line(ctx, iso(x + i, y + d, 2), iso(x + i, y + d, h), '#675236', 3.5);
  for (let i = 0; i <= d; i += d / 3) line(ctx, iso(x + w, y + i, 2), iso(x + w, y + i, h), '#59462e', 3.5);
  for (const z of [3, h * .55, h - 1]) {
    line(ctx, iso(x, y + d, z), iso(x + w, y + d, z), '#675236', 3);
    line(ctx, iso(x + w, y, z), iso(x + w, y + d, z), '#59462e', 3);
  }
  line(ctx, iso(x, y + d, h * .55), iso(x + w / 3, y + d, h), '#6a5537', 2);
  line(ctx, iso(x + w, y, h * .55), iso(x + w, y + d / 3, h), '#59462e', 2);
}
function window(ctx: Ctx, x: number, y: number, z: number, side = 'front', width = .25, height = 12) {
  if (side === 'front') polygon(ctx, [iso(x, y, z), iso(x + width, y, z), iso(x + width, y, z + height), iso(x, y, z + height)], '#29342f', '#dfcea3', 1.6);
  else polygon(ctx, [iso(x, y, z), iso(x, y + width, z), iso(x, y + width, z + height), iso(x, y, z + height)], '#29332d', '#bbae89', 1.6);
}
function door(ctx: Ctx, x: number, y: number, width = .45, height = 22) {
  const a = iso(x, y), b = iso(x + width, y), c = iso(x + width, y, height), d = iso(x, y, height);
  polygon(ctx, [a, b, c, [c[0] - 4, c[1] - 4], [d[0] + 3, d[1] - 4], d], '#493e2e', '#b3a17d', 2);
  for (let t = .1; t < width; t += .12) line(ctx, iso(x + t, y, 1), iso(x + t, y, height), '#7c6845', 1);
  line(ctx, iso(x, y, 8), iso(x + width, y, 8), '#262d28', 1.5);
}
function flag(ctx: Ctx, x: number, y: number, z: number, owner: number, time: number, large = false) {
  const p = iso(x, y, z), length = large ? 28 : 18, height = large ? 44 : 29;
  line(ctx, p, [p[0], p[1] - height], '#403d2b', 1.5);
  const wave = Math.sin(time * 3 + x) * 2;
  polygon(ctx, [[p[0] + 1, p[1] - height + 1], [p[0] + length, p[1] - height + 4 + wave], [p[0] + length - 5, p[1] - height + 11 + wave], [p[0] + length, p[1] - height + 18 + wave], [p[0] + 1, p[1] - height + 15]], owner === 1 ? '#76b4cf' : '#c57460', owner === 1 ? '#285b75' : '#773e31', .7);
  line(ctx, [p[0] + 6, p[1] - height + 4], [p[0] + 6, p[1] - height + 12], '#e9d8a6', 1.5);
  line(ctx, [p[0] + 3, p[1] - height + 8], [p[0] + 11, p[1] - height + 8], '#e9d8a6', 1.5);
  ellipse(ctx, p[0], p[1] - height - 1, 2, 2, '#cbb278');
}
function barrel(ctx: Ctx, x: number, y: number) {
  const p = iso(x, y);
  ctx.fillStyle = '#7b5735'; ctx.fillRect(p[0] - 5, p[1] - 10, 10, 9);
  ellipse(ctx, p[0], p[1] - 1, 5, 2.5, '#503f2c'); ellipse(ctx, p[0], p[1] - 10, 5, 2.5, '#a17d48');
  line(ctx, [p[0] - 5, p[1] - 7], [p[0] + 5, p[1] - 7], '#3e4134', 1.2);
  line(ctx, [p[0] - 5, p[1] - 3], [p[0] + 5, p[1] - 3], '#3e4134', 1.2);
}
function crenels(ctx: Ctx, x: number, y: number, w: number, d: number, height: number) {
  box(ctx, x, y, w, d, height, '#b4b49b', '#7d877b', '#d1d0b7');
  masonry(ctx, x, y, w, d, height);
  box(ctx, x - .06, y - .06, w + .12, d + .12, 7, '#c8c6ad', '#8e9788', '#d8d4b8', height - 1);
  for (let i = 0; i < w; i += .38) {
    box(ctx, x + i, y, .22, .2, 8, '#c8c6ad', '#929a89', '#dfdbc0', height + 6);
    box(ctx, x + i, y + d - .2, .22, .2, 8, '#c8c6ad', '#929a89', '#dfdbc0', height + 6);
  }
  for (let i = .4; i < d - .2; i += .38) {
    box(ctx, x, y + i, .2, .22, 8, '#c8c6ad', '#929a89', '#dfdbc0', height + 6);
    box(ctx, x + w - .2, y + i, .2, .22, 8, '#c8c6ad', '#929a89', '#dfdbc0', height + 6);
  }
}

export function drawBuilding(ctx: Ctx, building: Pick<Building, 'kind' | 'owner' | 'progress' | 'id'> & Partial<Pick<Building, 'gateOpen'>>, time = 0, level = 0) {
  const { kind, owner } = building, size = BUILDINGS[kind].size, s = size / 2;
  ctx.save();
  if (kind !== 'dock' && kind !== 'fishTrap') polygon(ctx, [iso(-s - .1, -s - .1), iso(s + .1, -s - .1), iso(s + .1, s + .1), iso(-s - .1, s + .1)], kind === 'farm' ? '#77664a' : '#897e5c', '#a2946b', 1);
  if (building.progress < 1) {
    polygon(ctx, [iso(-s, -s), iso(s, -s), iso(s, s), iso(-s, s)], '#857650');
    for (let i = -s; i <= s; i += .65) {
      line(ctx, iso(i, -s), iso(i, s), '#a69568', 1.5);
      line(ctx, iso(-s, i), iso(s, i), '#a69568', 1.5);
    }
    const h = 15 + building.progress * 38;
    for (const [x, y] of [[-s, -s], [s, -s], [s, s], [-s, s]]) {
      line(ctx, iso(x, y), iso(x, y, h), '#675034', 4);
      line(ctx, iso(x - .15, y, h), iso(x + .15, y, h), '#c7a772', 3);
    }
    line(ctx, iso(-s, s, h * .7), iso(s, s, h * .7), '#a28955', 4);
    line(ctx, iso(s, -s, h * .7), iso(s, s, h * .7), '#a28955', 4);
    box(ctx, -.6, -.2, 1.2, .65, 7, '#b5ac87', '#807b62', '#d3c49b');
    flag(ctx, -s, s, h, owner, time); ctx.restore(); return;
  }
  if (kind === 'outpost') {
    for (const [x,y] of [[-.35,-.35],[.35,-.35],[.35,.35],[-.35,.35]]) line(ctx,iso(x,y),iso(x,y,57),'#71553a',4);
    line(ctx,iso(-.35,.35,4),iso(.35,.35,48),'#9c7849',2); line(ctx,iso(.35,.35,4),iso(-.35,.35,48),'#9c7849',2);
    box(ctx,-.5,-.5,1,1,8,'#9c7a4d','#634d33','#bfa477',48); roof(ctx,-.55,-.55,1.1,1.1,67,17,owner,true); flag(ctx,0,0,86,owner,time);
  } else if (kind === 'bombardTower') {
    crenels(ctx,-.7,-.7,1.4,1.4,72); door(ctx,-.2,.71,.4,21);
    const p=iso(0,.5,70); line(ctx,[p[0]-5,p[1]+2],[p[0]+27,p[1]+11],'#303b35',11); ellipse(ctx,p[0]+27,p[1]+11,4,6,'#151e19'); flag(ctx,-.4,-.3,84,owner,time);
  } else if (kind === 'dock') {
    for (const x of [-1.2, .7]) {
      box(ctx,x,-1.4,.5,2.8,8,'#94744e','#594c36','#b1996d');
      for (let y=-1.35;y<1.4;y+=.22) line(ctx,iso(x,y,9),iso(x+.5,y,9),'#5f5239',1);
      for (const y of [-1.25,1.25]) line(ctx,iso(x+.25,y,-5),iso(x+.25,y,20),'#70563a',5);
    }
    box(ctx,-1.25,-1.35,2.5,.75,22); roof(ctx,-1.4,-1.5,2.8,1,23,24,owner,true);
    const p=iso(.1,.5,8); ellipse(ctx,p[0],p[1],13,7,'#b7aa78'); ellipse(ctx,p[0],p[1],8,4,'#63573f');
    flag(ctx,-1.15,-.8,45,owner,time);
  } else if (kind === 'fishTrap') {
    polygon(ctx,[iso(-.45,-.45),iso(.45,-.45),iso(.45,.45),iso(-.45,.45)],'#879c7560','#c1b787',2);
    for (let i=-.4;i<=.45;i+=.16) { line(ctx,iso(i,-.4),iso(i,.4),'#c1b787',.8); line(ctx,iso(-.4,i),iso(.4,i),'#c1b787',.8); }
    for (const [x,y] of [[-.45,-.45],[.45,-.45],[.45,.45],[-.45,.45]]) line(ctx,iso(x,y,-3),iso(x,y,12),'#b69865',3);
    flag(ctx,-.4,-.4,12,owner,time);
  } else if (kind === 'wall' || kind === 'palisade' || isGate(kind)) {
    const wood = kind === 'palisade' || kind === 'palisadeGate';
    if (isGate(kind)) {
      if (wood) { box(ctx,-.95,-.85,.55,.55,35,'#a08050','#6d5739','#b59460'); box(ctx,.4,.4,.55,.55,35,'#a08050','#6d5739','#b59460'); }
      else { crenels(ctx, -.95, -.85, .55, .55, 43 + level * 10); crenels(ctx, .4, .4, .55, .55, 43 + level * 10); }
      line(ctx, iso(-.4, -.3, 35 + level * 10), iso(.4, .4, 35 + level * 10), wood ? '#876943' : '#b9b699', 7);
      if (!building.gateOpen) for (let i = -.3; i <= .4; i += .13) line(ctx, iso(i, i), iso(i, i, 32), '#65533b', 4);
    } else {
      box(ctx, -.45, -.45, .9, .9, wood ? 23 : 35 + level * 10, wood ? '#a08050' : '#b7b49a', wood ? '#6d5739' : '#818b7a', wood ? '#b59460' : '#c9c5a7');
      if (wood) for (let i = -.4; i < .5; i += .2) line(ctx, iso(i,.46),iso(i,.46,29), '#6c5739', 2);
      else { masonry(ctx,-.45,-.45,.9,.9,35+level*10); for (const x of [-.4,.25]) box(ctx,x,.25,.15,.2,8,'#b8b7a0','#878f7d','#d0c8aa',35+level*10); }
    }
  } else if (kind === 'market') {
    box(ctx, -1.6, -1.6, 3.2, 1.2, 36); roof(ctx,-1.7,-1.7,3.4,1.4,37,27,owner,true);
    for (const x of [-1.3,.4]) {
      box(ctx,x,.2,1,.9,16,'#a38a59','#705e40','#c0a478');
      roof(ctx,x-.05,.1,1.1,1.1,28,8,owner);
      for (let i=0;i<4;i++) { const p=iso(x+.15+i*.2,1,19); ellipse(ctx,p[0],p[1],4,3,i%2?'#c0a34e':'#ad6551'); }
    }
    flag(ctx,0,-1,70,owner,time);
  } else if (kind === 'monastery' || kind === 'university' || kind === 'wonder') {
    const w = kind === 'wonder' ? 3.6 : 2.2, h = kind === 'wonder' ? 65 : 42;
    box(ctx,-w/2,-1.2,w,2.4,h); masonry(ctx,-w/2,-1.2,w,2.4,h);
    roof(ctx,-w/2-.1,-1.3,w+.2,2.6,h+1,30,owner);
    door(ctx,-.3,1.21,.6,30);
    for (const x of [-.8,.5]) window(ctx,x,1.22,27,'front',.25,16);
    if (kind !== 'university') {
      box(ctx,-.4,-1.1,.8,.8,h+56); roof(ctx,-.5,-1.2,1,1,h+57,25,owner);
      const p=iso(0,-.7,h+90); line(ctx,[p[0],p[1]+8],[p[0],p[1]-8],'#d5bc79',3); line(ctx,[p[0]-5,p[1]-3],[p[0]+5,p[1]-3],'#d5bc79',3);
    } else { box(ctx,-1.2,.5,.45,.45,72); roof(ctx,-1.3,.4,.65,.65,73,20,owner); }
    flag(ctx,w/2,1.3,10,owner,time);
  } else if (kind === 'siegeWorkshop') {
    box(ctx,-1.6,-1.1,3.2,2.2,42); roof(ctx,-1.7,-1.2,3.4,2.4,43,28,owner);
    door(ctx,-.65,1.11,1.3,36);
    for (const x of [-1.5,1.5]) { const p=iso(x,1.6); ellipse(ctx,p[0],p[1]-8,10,13,'#584b34'); ellipse(ctx,p[0],p[1]-8,7,10,'#a28b57'); line(ctx,[p[0]-7,p[1]-8],[p[0]+7,p[1]-8],'#584b34',2); }
    flag(ctx,0,-.3,75,owner,time);
  } else if (kind === 'farm') {
    for (let row = 0; row < 8; row++) {
      const y = -s + .15 + row * .23;
      line(ctx, iso(-s + .08, y), iso(s - .08, y), '#4e472f', 3);
      for (let col = 0; col < 11; col++) {
        const x = -s + .15 + col * .16;
        const p = iso(x, y);
        const sway = Math.sin(time * 1.2 + row + col) * 1;
        line(ctx, p, [p[0] + sway, p[1] - 6 - (col % 3)], '#d2bd6c', 1.2);
        line(ctx, [p[0] + sway, p[1] - 6], [p[0] + sway + 2, p[1] - 8], '#e3ce7c', 1.2);
      }
    }
    for (let i = -s; i <= s; i += .65) line(ctx, iso(i, s), iso(i, s, 8), '#b1a078', 2);
    line(ctx, iso(-s, s, 5), iso(s, s, 5), '#c2ae7c', 1.5);
  } else if (kind === 'townCenter') {
    box(ctx, -1.6, -1.6, 3.2, 3.2, 5, '#aaa58a', '#747b6a', '#b8b090');
    box(ctx, -.85, -1.5, 1.7, 1.75, 65, '#d4c6a5', '#a19476', '#d3c6a2');
    masonry(ctx, -.85, -1.5, 1.7, 1.75, 65);
    window(ctx, -.55, .27, 42); window(ctx, .22, .27, 42);
    window(ctx, .86, -.95, 42, 'side'); window(ctx, .86, -.25, 42, 'side');
    roof(ctx, -.95, -1.6, 1.9, 1.95, 65, 36, owner);
    box(ctx, -1.65, .05, 3.3, 1.35, 34, '#d3c09a', '#aa9976', '#c5b58c');
    timber(ctx, -1.65, .05, 3.3, 1.35, 34);
    window(ctx, -1.3, 1.41, 13); window(ctx, 1.1, 1.41, 13);
    door(ctx, -.28, 1.42, .56, 25);
    roof(ctx, -1.75, -.03, 3.5, 1.5, 35, 24, owner);
    // A portico, steps, and banners make the settlement center immediately legible.
    box(ctx, -.58, 1.4, 1.16, .55, 3, '#c9bea0', '#9c9277', '#d0c5a7');
    for (const x of [-.58, .58]) line(ctx, iso(x, 1.75), iso(x, 1.75, 27), '#79623f', 3);
    roof(ctx, -.7, 1.1, 1.4, .8, 26, 12, owner);
    flag(ctx, 0, -.75, 101, owner, time, true);
    barrel(ctx, -1.7, 1.6); barrel(ctx, 1.65, .7);
  } else if (kind === 'castle' || kind === 'tower') {
    if (kind === 'castle') {
      box(ctx, -1.6, -1.5, 3.2, 3, 40, '#bab99e', '#858c7c', '#d5cfad'); masonry(ctx, -1.6, -1.5, 3.2, 3, 40);
      crenels(ctx, -.7, -.85, 1.4, 1.4, 82); window(ctx, -.3, .56, 58, 'front', .3, 17);
      flag(ctx, -.05, -.1, 100, owner, time, true);
      crenels(ctx, -1.8, -1.7, .85, .85, 63); crenels(ctx, 1, -1.7, .85, .85, 63);
      crenels(ctx, -1.8, 1, .85, .85, 58); crenels(ctx, 1, 1, .85, .85, 58);
      window(ctx, -1.55, 1.86, 32, 'front', .2, 15); window(ctx, 1.26, 1.86, 32, 'front', .2, 15);
      door(ctx, -.45, 1.51, .9, 30);
      box(ctx, -.65, 1.53, 1.3, .7, 3, '#bab99e', '#858c7c', '#c5bea0');
    } else {
      box(ctx, -.68, -.68, 1.36, 1.36, 5, '#a7ad99', '#768173', '#bbbca5');
      crenels(ctx, -.55, -.55, 1.1, 1.1, 76+level*12);
      if (level) { box(ctx,-.65,-.65,1.3,1.3,7,'#b7b49b','#788476','#d4ceb3',52); window(ctx,-.15,.56,72,'front',.2,12); }
      window(ctx, -.15, .56, 49, 'front', .2, 14); window(ctx, .56, -.12, 49, 'side', .2, 14);
      door(ctx, -.15, .56, .3, 19); flag(ctx, 0, 0, 91+level*12, owner, time);
    }
  } else if (kind === 'mill') {
    box(ctx, -.65, -.6, 1.3, 1.2, 48, '#c7b997', '#9a8e70', '#d7c6a0'); masonry(ctx, -.65, -.6, 1.3, 1.2, 20); timber(ctx, -.65, -.6, 1.3, 1.2, 48);
    roof(ctx, -.75, -.7, 1.5, 1.4, 49, 30, owner, true); door(ctx, -.25, .61, .4, 22);
    const center = iso(-.1, .7, 48);
    ctx.save(); ctx.translate(...center); ctx.rotate(time * .3);
    for (let blade = 0; blade < 4; blade++) {
      ctx.rotate(Math.PI / 2);
      polygon(ctx, [[-2, 2], [2, 2], [3, -41], [-9, -41], [-9, -12], [-2, -12]], '#c6b88e', '#65573a', 1);
      for (let yy = -15; yy > -40; yy -= 5) line(ctx, [-9, yy], [3, yy], '#726347', .8);
      line(ctx, [0, 3], [0, -43], '#61513a', 2);
    }
    ellipse(ctx, 0, 0, 4, 4, '#493c2b'); ctx.restore(); barrel(ctx, .85, .5);
  } else if (kind === 'house') {
    box(ctx, -.75, -.65, 1.5, 1.3, 30, '#d0c3a0', '#a79876', '#d7c69b'); timber(ctx, -.75, -.65, 1.5, 1.3, 30);
    roof(ctx, -.82, -.73, 1.64, 1.46, 31, 27, owner, true);
    box(ctx, .42, -.45, .25, .25, 26, '#adac96', '#7d8375', '#c9c1a5', 30);
    door(ctx, -.18, .66, .4, 22); window(ctx, -.6, .66, 13, 'front', .2, 8);
    barrel(ctx, .8, .7);
    flag(ctx, -.9, .8, 0, owner, time);
  } else if (kind === 'lumberCamp' || kind === 'miningCamp') {
    box(ctx, -.75, -.7, 1.5, .85, 21, '#a38b59', '#736242', '#b9a374');
    roof(ctx, -.8, -.8, 1.6, 1.05, 22, 18, owner, true);
    if (kind === 'lumberCamp') {
      for (let i = 0; i < 5; i++) {
        const p = iso(-.65 + i * .23, .65);
        line(ctx, p, [p[0] + 20, p[1] - 10], '#705235', 7);
        ellipse(ctx, p[0], p[1], 3.5, 3.5, '#c0a36b'); ellipse(ctx, p[0], p[1], 1.5, 1.5, '#947343');
      }
      box(ctx, .5, .3, .4, .6, 9, '#ad8b56', '#735933', '#c6a468');
    } else {
      box(ctx, -.5, .4, 1, .6, 11, '#8a7953', '#64583d', '#ad9a6d');
      for (let i = 0; i < 4; i++) { const p = iso(-.3 + i * .2, .7, 13); polygon(ctx, [[p[0] - 5, p[1]], [p[0] - 3, p[1] - 7], [p[0] + 4, p[1] - 8], [p[0] + 6, p[1]]], '#a6aa95'); }
      line(ctx, iso(.7, .5), iso(.8, .4, 26), '#745537', 3);
    }
    flag(ctx, -.8, .9, 0, owner, time);
  } else {
    const w = kind === 'blacksmith' ? 1.5 : 2.35, d = kind === 'blacksmith' ? 1.35 : 2;
    box(ctx, -w / 2, -d / 2, w, d, 36, '#c9bd97', '#998b6a', '#d7c7a0');
    timber(ctx, -w / 2, -d / 2, w, d, 36); door(ctx, -.3, d / 2 + .01, .6, 26);
    roof(ctx, -w / 2 - .08, -d / 2 - .08, w + .16, d + .16, 37, 30, owner);
    window(ctx, -w / 2 + .15, d / 2 + .01, 15, 'front', .25, 10);
    if (kind === 'barracks') {
      const p = iso(1.25, 1.25);
      line(ctx, [p[0] - 9, p[1] + 2], [p[0] + 3, p[1] - 32], '#6c5034', 2);
      line(ctx, [p[0] + 9, p[1] + 2], [p[0] - 3, p[1] - 32], '#6c5034', 2);
      polygon(ctx, [[p[0] - 6, p[1] - 16], [p[0] + 6, p[1] - 16], [p[0] + 5, p[1] - 6], [p[0], p[1] - 1], [p[0] - 5, p[1] - 6]], owner === 1 ? blue.mid : red.mid, '#c7b078', 1.5);
    }
    if (kind === 'archery') {
      const p = iso(1.3, 1.1); line(ctx, [p[0], p[1]], [p[0], p[1] - 25], '#7c6343', 3);
      for (const [r, c] of [[12, '#c9b78b'], [8, '#9f5344'], [4, '#c9b78b'], [2, '#9f5344']] as [number, string][]) ellipse(ctx, p[0], p[1] - 23, r * .7, r, c);
    }
    if (kind === 'stable') {
      for (const x of [-1.4, -.8, -.2, .4, 1]) line(ctx, iso(x, 1.45), iso(x, 1.45, 12), '#a38d59', 2.5);
      line(ctx, iso(-1.4, 1.45, 9), iso(1, 1.45, 9), '#c1ac76', 2.2);
      drawHorse(ctx, 8, 27, 1, '#87714d');
    }
    if (kind === 'blacksmith') {
      box(ctx, .5, -.5, .4, .45, 48, '#8c8e7c', '#626e62', '#b9b59a');
      const p = iso(.85, .7);
      ellipse(ctx, p[0], p[1] - 4, 9, 5, '#645540');
      polygon(ctx, [[p[0] - 12, p[1] - 16], [p[0] + 12, p[1] - 16], [p[0] + 7, p[1] - 11], [p[0] + 3, p[1] - 10], [p[0] + 5, p[1] - 4], [p[0] - 5, p[1] - 4], [p[0] - 3, p[1] - 10], [p[0] - 8, p[1] - 10]], '#464d43', '#9b9e86');
    }
    flag(ctx, -.2, -.3, 70, owner, time); barrel(ctx, -w / 2 - .2, d / 2);
  }
  ctx.restore();
}

function drawHorse(ctx: Ctx, x: number, y: number, facing: number, coat: string, phase = 0) {
  ctx.save(); ctx.translate(x, y); ctx.scale(facing, 1);
  for (const [xx, offset] of [[-7, 0], [-4, Math.PI], [6, Math.PI], [9, 0]]) {
    const step = Math.sin(phase + offset) * 3;
    line(ctx, [xx, -9], [xx + step, -1], '#514738', 3);
    line(ctx, [xx + step, -1], [xx + step + 2, 0], '#2c3029', 2);
  }
  ellipse(ctx, 0, -14, 14, 7, coat);
  polygon(ctx, [[6, -15], [10, -31], [15, -31], [18, -23], [23, -21], [22, -17], [14, -19], [12, -10]], coat, '#4f4a35', .8);
  line(ctx, [10, -28], [8, -17], '#302f26', 3);
  polygon(ctx, [[11, -30], [12, -36], [15, -31]], coat);
  line(ctx, [-12, -15], [-18, -9], '#39392c', 3);
  ellipse(ctx, 16, -27, .9, 1, '#22291f');
  line(ctx, [15, -20], [5, -14], '#b8a277', 1);
  ctx.restore();
}

export function drawUnit(ctx: Ctx, unit: Pick<Unit, 'kind' | 'owner' | 'facing' | 'id' | 'order' | 'carrying' | 'carryKind' | 'work' | 'cooldown'> & Partial<Pick<Unit, 'packed'>>, time: number, moving = false, large = false) {
  const { owner, facing } = unit, colors = owner === 1 ? blue : red, definition = UNITS[unit.kind];
  const base = definition.base ?? unit.kind;
  const kind = base === 'conquistador' ? 'handCannoneer' : base === 'commander' ? 'knight' : base === 'longbowman' || base === 'cavalryArcher' || base === 'mountedCrossbowman' ? 'archer' : base === 'cataphract' || base === 'camel' ? 'knight' : base;
  const phase = moving ? time * 11 + unit.id : 0;
  ctx.save(); if (large) ctx.scale(2.6, 2.6);
  ellipse(ctx, 0, 1, kind === 'knight' || kind === 'scout' || kind === 'ram' ? 17 : 8, 4, '#26372c35');
  ctx.scale(facing, 1);
  if (definition.domain === 'water') {
    if (large) ctx.scale(.6,.6);
    ctx.translate(0,Math.sin(phase*.5)*1.2);
    const small = kind === 'fishingShip', scale = small ? .65 : 1;
    ctx.scale(scale,scale);
    ellipse(ctx,0,1,44,13,'#b9e5d730');
    polygon(ctx,[[-44,-12],[-23,5],[19,7],[44,-14],[24,-24],[-22,-25]],'#725236','#332f24',2);
    polygon(ctx,[[-37,-15],[-20,-1],[18,1],[36,-16],[19,-21],[-20,-22]],'#b89862','#52452f',1.5);
    line(ctx,[-24,2],[22,3],colors.mid,4);
    if (kind === 'demolitionRaft') {
      for (const x of [-17,0,17]) { ellipse(ctx,x,-13,8,10,'#846849'); line(ctx,[x-7,-17],[x+7,-17],'#44483c',2); line(ctx,[x-7,-9],[x+7,-9],'#44483c',2); }
      line(ctx,[0,-20],[8,-29],'#dab16a',2); ellipse(ctx,8,-29,3,3,'#e99444');
    } else {
      line(ctx,[-4,-9],[-4,-75], '#604932',3);
      line(ctx,[-28,-64],[25,-64],'#8a7049',3);
      polygon(ctx,[[-25,-62],[23,-62],[17,-31],[-19,-32]],'#e6ddbb','#a99c76',1);
      polygon(ctx,[[-8,-61],[2,-61],[0,-31],[-8,-32]],colors.mid);
      polygon(ctx,[[-3,-77],[17,-73],[-3,-68]],colors.mid,colors.dark,1);
      line(ctx,[-4,-74],[-30,-17],'#c9b58a',1); line(ctx,[-4,-74],[29,-14],'#c9b58a',1);
      if (kind === 'transportShip' || kind === 'tradeCog') {
        box(ctx,-.2,-.1,.6,.35,8,'#9f8660','#6d583c','#c7aa78',10);
        if (kind === 'tradeCog') for (const x of [-20,-10,0]) ellipse(ctx,x,-14,4,5,'#d1b768');
      }
      if (kind === 'cannonGalleon') { line(ctx,[20,-17],[46,-25],'#343e39',8); ellipse(ctx,46,-25,4,5,'#182926'); }
      if (kind === 'dromon' || kind === 'catapultGalleon') {
        line(ctx,[12,-17],[27,-42],'#6d4d2d',4); line(ctx,[30,-17],[16,-36],'#b69b68',3);
        line(ctx,[20,-28],[38,-46],'#9f7e4d',4); ellipse(ctx,38,-46,5,3,kind === 'catapultGalleon' ? '#7e8279' : '#d58b3a');
      }
      if (kind === 'hulk') {
        polygon(ctx,[[18,-22],[33,-25],[37,-12],[20,-9]],'#796347','#423a2d',1.5);
        for (const y of [-23,-17,-11]) { line(ctx,[27,y],[45,y-5],'#454e4b',3); line(ctx,[31,y-5],[35,y+2],'#b7a675',2); }
      }
      if (kind === 'fireGalley') { line(ctx,[23,-17],[43,-22],'#4a4e39',4); if (unit.cooldown>0) polygon(ctx,[[42,-26],[58,-31],[49,-23],[57,-20],[42,-20]],'#e6a04d'); }
      if (kind === 'galley') for (const x of [-23,-9,7]) line(ctx,[x,2],[x-12,12], '#d6bc85',2);
      if (small) { line(ctx,[19,-20],[39,-36],'#6d5636',2); polygon(ctx,[[26,-32],[41,-35],[34,-14]],'#d2c29170','#d2c291',1); }
    }
    ctx.restore(); return;
  }
  if (kind === 'tradeCart') {
    drawHorse(ctx,14,-5,.75,'#9c8058',phase);
    polygon(ctx,[[-28,-15],[-4,-20],[1,-3],[-22,2]],'#ab8d5c','#57472f',2);
    for (const x of [-24,-3]) { ellipse(ctx,x,0,5,7,'#463e2c'); ellipse(ctx,x,0,2,4,'#bb9c63'); }
    polygon(ctx,[[-29,-16],[-6,-21],[-3,-34],[-24,-31]],colors.mid,colors.dark,1);
    ctx.restore(); return;
  }
  if (kind === 'horse') { drawHorse(ctx, 0, -1, 1, '#9b8f7b', phase); ctx.restore(); return; }
  const mounted = base === 'missionary' || ['cavalry','camel','cavalryArcher'].includes(definition.class);
  if (definition.class === 'siege' && kind !== 'ram') {
    ctx.scale(.75,.75);
    for (const x of [-17,17]) { ellipse(ctx,x,0,6,9,'#443e2f'); ellipse(ctx,x,-1,3,6,'#a08b5b'); }
    polygon(ctx,[[-23,-7],[4,-21],[23,-7],[-4,6]],'#a88d58','#51452f',2);
    if (kind === 'siegeTower') {
      polygon(ctx,[[-19,-9],[-19,-70],[9,-81],[9,-19]],'#a08250','#4b3c28',2);
      polygon(ctx,[[9,-19],[9,-81],[25,-68],[25,-6]],'#725939','#3d3020',2);
      for (const y of [-23,-39,-55,-70]) line(ctx,[-19,y],[9,y-11],'#c4a877',3);
      line(ctx,[-17,-66],[7,-25],'#654a2c',4); line(ctx,[-17,-19],[7,-72],'#654a2c',4);
      polygon(ctx,[[-22,-71],[7,-83],[29,-69],[1,-56]],'#b49965','#4b3c28',2);
      polygon(ctx,[[-10,-66],[-10,-51],[-1,-54],[-1,-70]],colors.mid,colors.dark);
      line(ctx,[21,-70],[21,-96],'#4c3924',2); polygon(ctx,[[21,-96],[36,-92],[21,-86]],colors.mid,colors.dark);
    } else if (kind === 'trebuchet') {
      line(ctx,[-15,-7],[0,-53],'#6c5536',5); line(ctx,[14,-7],[0,-53],'#6c5536',5);
      line(ctx,[-14,unit.packed ? -28 : -76],[15,-23],'#b29a69',6);
      polygon(ctx,[[5,-30],[19,-33],[22,-20],[8,-17]],'#615b49','#b8ad88');
      if (!unit.packed) line(ctx,[-14,-76],[-23,-45],'#d0bb86',1);
    } else if (kind === 'bombardCannon') {
      line(ctx,[-12,-15],[25,-32],'#38483e',13); ellipse(ctx,25,-32,6,7,'#16281f');
    } else if (kind === 'scorpion') {
      line(ctx,[-18,-29],[18,-12],'#634b31',3); line(ctx,[0,-16],[15,-42],'#baa676',3);
      line(ctx,[-18,-29],[18,-12],'#cbb78c',1); line(ctx,[4,-23],[20,-49],'#b5bba3',2);
    } else {
      line(ctx,[-10,-8],[5,-45],'#b49a62',5); ellipse(ctx,5,-45,9,4,'#574c34'); ellipse(ctx,5,-48,6,4,'#a3aa98');
    }
    ctx.restore(); return;
  }
  if (kind === 'king') {
    polygon(ctx,[[-5,-25],[5,-25],[10,0],[-9,0]],colors.dark,'#a98a4d'); polygon(ctx,[[-4,-24],[3,-24],[4,-1],[-4,-1]],'#d7c49d'); ellipse(ctx,0,-29,4,5,'#d1ad7e'); polygon(ctx,[[-5,-32],[-6,-39],[-2,-36],[0,-40],[3,-36],[6,-39],[5,-32]],'#d5b15d','#75592c'); line(ctx,[9,0],[11,-31],'#d1b26b',2);ctx.restore();return;
  }
  if (kind === 'petard') {
    line(ctx,[-4,-12],[-6,0],'#514437',4); line(ctx,[4,-12],[7,-1],'#514437',4); polygon(ctx,[[-6,-26],[5,-26],[7,-11],[-6,-11]],colors.mid); ellipse(ctx,0,-31,4,5,'#cfad79'); ellipse(ctx,0,-35,5,2,'#6a5033');
    ctx.save(); ctx.translate(8,-12); barrel(ctx,0,0); ctx.restore(); line(ctx,[8,-23],[13,-28],'#c7ac6b',1); ellipse(ctx,13,-28,2,2,'#f0bf57'); ctx.restore(); return;
  }
  if (definition.class === 'monk') {
    if (mounted) { drawHorse(ctx, -2, -1, 1, '#9b8f7b', phase); ctx.translate(0, -20); }
    polygon(ctx,[[-5,-27],[5,-27],[10,0],[-9,0]],'#d4c8a3','#625d48');
    polygon(ctx,[[-5,-27],[2,-27],[4,-1],[-3,-1]],colors.mid);
    ellipse(ctx,0,-31,4,5,'#d3b88b'); ellipse(ctx,0,-34,5,3,'#8c8570');
    line(ctx,[10,1],[12,-38],'#9c7849',2); line(ctx,[8,-33],[16,-33],'#d8c586',2);
    ctx.restore(); return;
  }
  if (kind === 'ram') {
    ctx.scale(.6, .6);
    for (const [x, y] of [[-1, -.3], [1, -.3], [-1, .5], [1, .5]]) {
      const p = iso(x, y); ellipse(ctx, p[0], p[1] - 2, 7, 10, '#423c2c'); ellipse(ctx, p[0], p[1] - 2, 4, 7, '#978258');
    }
    box(ctx, -1.1, -.5, 2.2, 1, 17, '#967d4e', '#685b3d', '#b39e6b');
    roof(ctx, -1.3, -.65, 2.6, 1.3, 18, 20, owner, true);
    line(ctx, iso(-1.3, 0, 11), iso(-1.9, 0, 11), '#857657', 9);
    ctx.restore(); return;
  }
  if (mounted) { drawHorse(ctx, -2, -1, 1, kind === 'knight' ? '#9f9a7e' : '#8f7150', phase); if (base === 'camel') ellipse(ctx,-5,-24,9,8,'#b39a6c'); }
  const yy = mounted ? -20 : Math.sin(phase * 2) * (moving ? 1 : .2);
  ctx.translate(0, yy);
  if (!mounted) {
    line(ctx, [-3, -9], [-3 + Math.sin(phase) * 3, 0], '#50483a', 3);
    line(ctx, [3, -9], [3 - Math.sin(phase) * 3, 0], '#50483a', 3);
    line(ctx, [-3 + Math.sin(phase) * 3, 0], [-1 + Math.sin(phase) * 3, 0], '#33372b', 2);
  }
  const working = (unit.order.type === 'gather' || unit.order.type === 'build') && unit.work > 0;
  const swing = working ? Math.sin(time * 9) * 5 : unit.order.type === 'attack' && unit.cooldown > .6 ? -8 : Math.sin(phase) * 2;
  polygon(ctx, [[-4, -23], [3, -23], [6, -10], [-5, -10]], kind === 'villager' ? '#d7c5a0' : kind === 'knight' ? '#b6bcab' : colors.mid, '#3b4438', .8);
  polygon(ctx, [[-4, -20], [-1, -20], [-1, -10], [-5, -10]], colors.mid);
  line(ctx, [-4, -11], [5, -11], '#6b5136', 2);
  line(ctx, [-4, -21], [-7, -13 + swing], '#b5a17d', 3);
  line(ctx, [4, -21], [8, -14 - swing], '#c5b18a', 3);
  ellipse(ctx, 0, -27, 4.1, 5, '#d9be8d');
  if (kind === 'villager') {
    ellipse(ctx, -1, -30, 4, 2.7, '#6b5034');
    if (working) {
      line(ctx, [7, -12 - swing], [13, -24 - swing], '#75573a', 2);
      polygon(ctx, [[10, -27 - swing], [16, -25 - swing], [15, -21 - swing], [11, -23 - swing]], unit.order.type === 'build' ? '#767e70' : '#a8afa0', '#404f43');
    }
    if (unit.carrying > 0) {
      if (unit.carryKind === 'wood') { line(ctx, [-9, -18], [-6, -6], '#8c6942', 5); line(ctx, [-7, -20], [-4, -8], '#b48c54', 3); }
      else ellipse(ctx, -8, -12, 5, 6, unit.carryKind === 'gold' ? '#b69b58' : unit.carryKind === 'stone' ? '#a0a68c' : '#a98650');
    }
  } else if (kind === 'archer' || kind === 'handCannoneer') {
    polygon(ctx, [[-5, -27], [-4, -32], [1, -35], [5, -30], [4, -27]], colors.dark, '#354e40');
    if (kind === 'handCannoneer') line(ctx,[4,-17],[23,-28],'#4a554b',4);
    else if (unit.kind === 'crossbowman' || unit.kind === 'arbalester') { line(ctx,[2,-17],[19,-28],'#715938',3); line(ctx,[8,-31],[20,-17],'#b0b39b',2); }
    else { ctx.beginPath(); ctx.ellipse(10,-20,6,base === 'longbowman' ? 18 : 13,-.25,-1.5,1.6); ctx.strokeStyle='#aa8b57'; ctx.lineWidth=2; ctx.stroke(); line(ctx,[11,-33],[9,-7],'#d7ccab',.7); line(ctx,[5,-19],[19,-19],'#6a5435',1); }
  } else {
    polygon(ctx, [[-5, -27], [-4, -33], [2, -35], [5, -30], [4, -26]], '#9eaa9c', '#46564c', 1);
    line(ctx, [0, -33], [1, -26], '#d2d1b9', 1);
    if (base === 'varangianGuard') {
      line(ctx,[7,-9-swing],[12,-39-swing],'#795936',2.5);
      polygon(ctx,[[10,-38-swing],[19,-42-swing],[21,-33-swing],[10,-31-swing]],'#b9bdb4','#485049',1);
      polygon(ctx,[[-7,-25],[-2,-22],[-3,-10],[-9,-13]],colors.dark,'#c6b77d',1);
    } else if (kind === 'spearman' || kind === 'knight' || kind === 'skirmisher') {
      line(ctx, [8, -1], [10, -45 - swing / 3], '#92744a', 1.8);
      polygon(ctx, [[8, -43 - swing / 3], [10, -51 - swing / 3], [12, -43 - swing / 3]], '#d0d4be', '#586b5c', .7);
    } else { line(ctx, [8, -13], [15, -30], '#bfc8b2', 3); if (kind === 'throwingAxeman') polygon(ctx,[[12,-32],[21,-30],[20,-23],[13,-24]],'#bdc3ad','#46554a'); }
    if (unit.kind === 'commander') { line(ctx,[-4,-36],[3,-36],'#e9c660',3); line(ctx,[0,-41],[0,-34],'#ecd47d',2); }
    if (definition.upgrade) line(ctx,[-4,-33],[3,-33],'#e2ce88',2);
    polygon(ctx, [[-10, -21], [-3, -23], [-1, -14], [-5, -9], [-10, -13]], colors.mid, '#c4b477', 1);
    line(ctx, [-6, -20], [-5, -13], '#d3c58f', 1.2);
  }
  ctx.restore();
}

export function drawResource(ctx: Ctx, node: Pick<ResourceNode, 'kind' | 'variant' | 'amount' | 'id' | 'hp' | 'owner' | 'sheepMotion'>, time = 0) {
  const v = node.variant;
  if (node.kind === 'shoreFish' || node.kind === 'deepFish') {
    if (node.amount > 0) {
      ellipse(ctx,0,-1,25,10,'#b0ddd525');
      for (let i=0;i<4;i++) { const x=-14+(i%2)*18, y=-5+Math.floor(i/2)*7; ellipse(ctx,x,y,7,2,'#b9d5c7'); polygon(ctx,[[x+5,y],[x+10,y-3],[x+10,y+3]],'#98c0b7'); }
    }
  } else if (node.kind === 'tree') {
    if (node.amount <= 0) { ellipse(ctx, 0, -1, 5, 3, '#8c7851'); ctx.fillStyle = '#7d6541'; ctx.fillRect(-3, -5, 6, 4); return; }
    const h = 42 + v * 4, sway = Math.sin(time * .9 + v) * .55;
    ellipse(ctx, 9, 2, 18 + v, 7, '#25352d26');
    polygon(ctx, [[-3, 0], [4, 0], [2, -h * .85], [-1, -h * .85]], '#665438');
    if (v % 3 !== 0) {
      const palettes = [['#365a43', '#4c7050', '#66835b'], ['#3e6249', '#56774f', '#75915e'], ['#486548', '#638054', '#819564']];
      const colors = palettes[v % 3];
      for (let layer = 0; layer < 4; layer++) {
        const y = -15 - layer * h * .17, r = 22 - layer * 4 + v * .5;
        polygon(ctx, [[-r + sway, y + 4], [-r * .55, y - 8], [sway, y - h * .35], [r * .45 + sway, y - 10], [r + sway, y + 3], [5, y + 9], [-6, y + 7]], colors[0], '#2f4b3430');
        polygon(ctx, [[-r + sway, y + 4], [-r * .55, y - 8], [sway, y - h * .35], [3, y + 4], [-7, y + 6]], colors[1]);
        polygon(ctx, [[-r * .55, y - 8], [sway, y - h * .35], [-2, y - 8], [-r * .2, y]], colors[2]);
      }
    } else {
      const c = v === 0 ? ['#536a42', '#758451', '#92a060'] : ['#485f3b', '#68814e', '#8e9c63'];
      for (const [x, y, r] of [[0, -h + 10, 22], [-14, -h + 22, 18], [13, -h + 24, 20], [-3, -h + 30, 23]]) {
        ellipse(ctx, x, y, r, r * .75, c[0]); ellipse(ctx, x - 4, y - 5, r * .78, r * .55, c[1]); ellipse(ctx, x - 8, y - 8, r * .44, r * .32, c[2]);
      }
    }
  } else if (node.kind === 'berries') {
    if (node.amount <= 0) return;
    ellipse(ctx, 0, 0, 17, 6, '#37432b27');
    for (const [x, y, r] of [[-9, -6, 9], [3, -9, 12], [11, -4, 8]]) {
      ellipse(ctx, x, y, r, r * .75, '#4b6139'); ellipse(ctx, x - 2, y - 3, r * .75, r * .5, '#778445');
      for (let k = 0; k < 5; k++) ellipse(ctx, x + Math.sin(k * 4 + v) * r * .6, y + Math.cos(k * 4 + v) * r * .35, 1.9, 1.6, '#a75b4d');
    }
  } else if (node.kind === 'sheep' || node.kind === 'boar' || node.kind === 'deer') {
    if (node.amount <= 0) return;
    const sheep = node.kind === 'sheep', boar = node.kind === 'boar', coat = sheep ? '#e4ddbf' : boar ? '#69533b' : '#b89664';
    ellipse(ctx,0,1,15,5,'#25352d30');
    if (isAnimalCarcass(node)) {
      ellipse(ctx,0,-2,boar?17:14,boar?6:5,coat); ellipse(ctx,13,-3,5,3,sheep?'#857e63':coat);
      for (const x of [-8,6]) line(ctx,[x,-2],[x-4,3],boar?'#413b2d':'#7e7155',2);
      if (sheep && node.owner) line(ctx,[8,-6],[10,0],node.owner===1?blue.flag:red.flag,3);
      return;
    }
    const direction = sheepDirection(node), stride = direction !== undefined && node.sheepMotion?.moving ? [0,3,0,-3][sheepStep(node,time)%4] : 0;
    ctx.save(); if (direction !== undefined && direction >= 3 && direction <= 5) ctx.scale(-1,1);
    for (const [i,x] of [-9,-5,6,10].entries()) line(ctx,[x,-10],[x+1+stride*(i%2?1:-1),0],boar?'#413b2d':'#7e7155',2);
    ellipse(ctx,0,-12,boar ? 16 : 12,boar ? 9 : 7,coat); ellipse(ctx,12,-15,5,5,sheep?'#857e63':coat);
    if (sheep) for (let i=0;i<5;i++) ellipse(ctx,-8+i*4,-16,5,4,'#ede5cb');
    if (sheep && node.owner) line(ctx,[8,-17],[10,-11],node.owner===1?blue.flag:red.flag,3);
    if (boar) line(ctx,[15,-11],[19,-17],'#dacb9a',2);
    if (!sheep && !boar) { line(ctx,[13,-18],[11,-31],'#816e4e',2); line(ctx,[11,-27],[7,-31],'#816e4e',1.5); }
    ctx.restore();
  } else if (node.kind === 'relic') {
    if (node.amount <= 0) return;
    box(ctx,-.2,-.2,.4,.4,8,'#c7b787','#968764','#dfce93');
    line(ctx,[0,-8],[0,-31],'#e6cb73',5); line(ctx,[-8,-24],[8,-24],'#e6cb73',4);
    ellipse(ctx,0,-26,2,2,'#f9edaf');
  } else {
    if (node.amount <= 0) return;
    ellipse(ctx, 0, 1, 20, 8, '#39443830');
    const c = node.kind === 'gold' ? ['#8c865d', '#b4ab78', '#d0bc72'] : ['#828e7d', '#a6b09b', '#c2c5aa'];
    for (const [x, y, s] of [[-10, 0, 12], [6, 1, 15], [-2, -6, 13]]) {
      polygon(ctx, [[x - s, y], [x - s * .6, y - s], [x + 3, y - s * 1.4], [x + s, y - s * .5], [x + s, y + 3], [x, y + 6]], c[0], '#58634c', .6);
      polygon(ctx, [[x - s, y], [x - s * .6, y - s], [x + 3, y - s * 1.4], [x + 2, y - 3]], c[1]);
      if (node.kind === 'gold') {
        polygon(ctx, [[x - 7, y - 3], [x - 5, y - 8], [x, y - 9], [x + 2, y - 4]], '#d4bc69');
        polygon(ctx, [[x + 5, y - 5], [x + 9, y - 7], [x + 11, y - 2], [x + 7, y]], '#c6a64f');
      } else line(ctx, [x - 6, y - 9], [x + 1, y - 12], c[2], 1.5);
    }
  }
}

export function createPortrait(kind: UnitKind | BuildingKind, owner = 1, level = 0, civilization:Civilization='britons', age=3): string {
  const exact=deAssets.portrait(kind,owner,level,civilization,age);if(exact)return exact;
  const canvas = document.createElement('canvas'); canvas.width = 160; canvas.height = 144;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(80, 62, 5, 80, 62, 95); gradient.addColorStop(0, '#445a4d'); gradient.addColorStop(1, '#1d2a24');
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, 160, 144);
  ctx.strokeStyle = '#b8a16a30'; ctx.beginPath(); ctx.arc(80, 70, 53, 0, Math.PI * 2); ctx.stroke();
  ctx.translate(80, 118);
  if (kind in BUILDINGS) {
    const factor = kind === 'townCenter' || kind === 'castle' ? .72 : 1;
    ctx.scale(factor, factor); drawBuilding(ctx, { kind: kind as BuildingKind, owner: owner as 1 | 2, progress: 1, id: 0 },0,level);
  } else drawUnit(ctx, { kind: kind as UnitKind, owner: owner as 1 | 2, facing: 1, id: 0, order: { type: 'idle' }, carrying: 0, carryKind: 'food', work: 0, cooldown: 0 }, 0, false, true);
  return canvas.toDataURL();
}
