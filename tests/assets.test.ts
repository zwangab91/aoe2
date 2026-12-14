import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { UNITS, BUILDINGS } from '../src/game/data';
const source=JSON.parse(readFileSync(new URL('../assets/de-source.json',import.meta.url),'utf8'));
const lock=JSON.parse(readFileSync(new URL('../assets/de-assets.lock.json',import.meta.url),'utf8'));
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex');

test('curated asset coverage is explicit and the receipt is pinned to one generation',()=>{
 assert.equal(source.commit,lock.commit);assert.match(lock.commit,/^[a-f0-9]{40}$/);assert.equal(source.generation,lock.generation);
 assert.deepEqual(Object.keys(UNITS).filter(k=>!(k in source.units)&&!(k in source.gaiaUnits)),['king','commander']);
 assert.deepEqual(Object.keys(BUILDINGS).filter(k=>!(k in source.buildings)),['farm']); // Farm uses the actual terrain texture.
 assert.ok(source.terrain.includes('g_fm1'));assert.equal(Object.keys(source.units).length,95);
 assert.equal(new Set(lock.files.map((f:any)=>f.path)).size,lock.files.length);
 for(const f of lock.files){assert.ok(f.bytes>0);assert.match(f.sha256,/^[a-f0-9]{64}$/);assert.ok(!f.path.includes('..')&&!f.path.startsWith('/'));}
});

test('animal carcass mappings retain older unit associations and the pinned static-art source',()=>{
 const ref=JSON.parse(readFileSync(new URL('./fixtures/de-animal-art-reference.json',import.meta.url),'utf8'));
 assert.equal(ref.dataSource.gameUpdate,147949);assert.equal(ref.artSource.commit,source.commit);assert.equal(ref.artSource.generation,source.generation);
 for(const [kind,record] of Object.entries(ref.animals) as [string,any][]){
  assert.equal(record.living.ID,source.resources[kind]);assert.equal(record.living.DeadUnitID,record.carcass.ID);assert.equal(source.deadResources[kind],record.carcass.ID);assert.equal(record.frames.length,16);
 }
 assert.match(ref.limitations.join(' '),/not the full death transition/);
});

test('sheep walking art retains its source pin, eight directions and three frames per direction',()=>{
 const ref=JSON.parse(readFileSync(new URL('./fixtures/de-sheep-animation-reference.json',import.meta.url),'utf8'));
 assert.equal(ref.source.commit,source.commit);assert.equal(ref.source.generation,source.generation);assert.equal(source.animalUnits.sheep,ref.unitId);assert.equal(source.animalCivilization,'britons');
 assert.equal(ref.idle.length,8);assert.equal(ref.walk.length,8);assert.ok(ref.walk.every((frames:number[])=>frames.length===3));assert.equal(new Set(ref.walk.flat()).size,24);
 assert.equal(lock.files.find((f:any)=>f.path==='source/britons.json').sha256,ref.source.sha256);assert.match(ref.limitations.join(' '),/not verified native animation timing/);
});

test('construction art records a separate immutable archive and anchored stages for nine supported buildings',()=>{
 const source=JSON.parse(readFileSync('assets/de-construction-source.json','utf8')),receipt=lock.supplements.construction;
 assert.equal(receipt.commit,source.commit);assert.deepEqual(receipt.archive,source.archive);assert.equal(source.gameUpdate,null);
 assert.equal(Object.keys(source.buildings).length,9);assert.equal(receipt.frames,24);assert.equal(source.tilePx,96);
 const images=new Set<string>();
 for(const [kind,entry] of Object.entries(source.buildings) as [keyof typeof BUILDINGS,any][]){
  assert.ok(BUILDINGS[kind]);assert.equal(entry.frames.length,3);
  const path=`construction/${entry.atlas.sha256}.webp`,file=lock.files.find((f:any)=>f.path===path);assert.equal(file?.bytes,entry.atlas.bytes);assert.equal(file?.sha256,entry.atlas.sha256);images.add(path);
  for(const [, ,width,height,ax,ay] of entry.frames){assert.ok(ax*64/96<=256);assert.ok((width-ax)*64/96<=256);assert.ok(ay*64/96<=384);assert.ok((height-ay)*64/96<=128);}
 }
 assert.equal(images.size,8);assert.equal(source.buildings.tower.atlas.sha256,source.buildings.bombardTower.atlas.sha256);
 assert.match(source.limitations.join(' '),/thresholds.*not been measured/);
});

test('construction import rejects changed archive bytes and unsafe image receipts before admission',async()=>{
 // @ts-expect-error The data-curation CLI is a standalone JavaScript module.
 const {constructionEntries}=await import('../scripts/curate-construction.mjs');
 const source=JSON.parse(readFileSync('assets/de-construction-source.json','utf8'));
 assert.throws(()=>constructionEntries(Buffer.from('not the pinned archive'),source),/integrity mismatch/);
 source.buildings.castle.atlas.sha256='../outside';assert.throws(()=>constructionEntries(Buffer.alloc(0),source),/source mapping/);
});

test('installed DE pack matches every locked byte and has no dangling frame references',{skip:!existsSync('public/de-assets/pack.json')},()=>{
 const root='public/de-assets',bytes=readFileSync(join(root,'pack.json')),p=JSON.parse(bytes.toString());assert.equal(hash(bytes),lock.packSha256);
 for(const f of lock.files){const b=readFileSync(join(root,f.path));assert.equal(b.length,f.bytes,f.path);assert.equal(hash(b),f.sha256,f.path);}
 const frames=(a:any)=>{if(Array.isArray(a))for(const v of a)frames(v);else if(a!==undefined&&a!==null)assert.ok(p.frames[a],`Missing frame ${a}`);};
 for(const c of Object.values(p.civilizations) as any[]){for(const ages of Object.values(c.buildings) as any[])for(const parts of Object.values(ages) as any[])for(const part of parts)frames(part[0]);for(const u of Object.values(c.units) as any[])for(const key of ['idle','walk','attack','sails'])frames(u[key]);}
 for(const id of [...Object.values(source.resources),...Object.values(source.deadResources),...Object.values(source.gaiaUnits),...source.extraResources] as number[]){assert.ok(p.gaia[id]?.length,`Missing Gaia ${id}`);frames(p.gaia[id]);}
 const animalRef=JSON.parse(readFileSync(new URL('./fixtures/de-sheep-animation-reference.json',import.meta.url),'utf8'));
 assert.deepEqual(p.animals.sheep,{idle:animalRef.idle,walk:animalRef.walk});
 for(const a of Object.values(p.animals) as any[]){frames(a.idle);frames(a.walk);}
 for(const frame of Object.values(p.frames) as number[][]){assert.ok(p.pages[frame[0]]);assert.ok(frame[1]>=0&&frame[2]>=0&&frame[3]>0&&frame[4]>0);}
 for(const file of Object.values(p.pages).flat().filter(Boolean) as string[])assert.ok(lock.files.some((f:any)=>f.path===file),file);
 const construction=JSON.parse(readFileSync('assets/de-construction-source.json','utf8'));
 assert.equal(p.construction.tilePx,construction.tilePx);
 for(const [kind,entry] of Object.entries(construction.buildings) as [string,any][]){assert.deepEqual(p.construction.buildings[kind].frames,entry.frames);assert.equal(p.construction.buildings[kind].image,`construction/${entry.atlas.sha256}.webp`);}
});
