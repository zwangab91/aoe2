import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { curateConstruction } from './curate-construction.mjs';

// Only static JSON/WebP is admitted. No source code or executables are downloaded.
const root = fileURLToPath(new URL('../', import.meta.url));
const source = JSON.parse(await readFile(path.join(root, 'assets/de-source.json'), 'utf8'));
const constructionSource = JSON.parse(await readFile(path.join(root, 'assets/de-construction-source.json'), 'utf8'));
const target = path.join(root, 'public/de-assets');
const base = `${source.repository.replace('https://github.com/', 'https://raw.githubusercontent.com/')}/${source.commit}`;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const roster = [];
const expectedFile = path.join(root, 'assets/de-assets.lock.json');
const expected = await readFile(expectedFile, 'utf8').then(JSON.parse).catch(e => { if (e.code === 'ENOENT') return null; throw e; });
const locked = new Map(expected?.files.map(f => [f.path, f]) ?? []);
let downloaded = 0, reused = 0;

async function get(file, local = file) {
  if (!/^[a-zA-Z0-9_./-]+\.(json|webp|md)$/.test(file) || file.includes('..')) throw Error(`Unsafe asset path: ${file}`);
  const dest = path.join(target, local);
  let bytes = await readFile(dest).catch(e => { if (e.code === 'ENOENT') return null; throw e; });
  const lock = locked.get(local);
  if (bytes && (!lock || sha(bytes) === lock.sha256)) reused++;
  else {
    const response = await fetch(`${base}/${source.path}/${file}`, { signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw Error(`${file}: HTTP ${response.status}`);
    bytes = Buffer.from(await response.arrayBuffer());
    if (lock && sha(bytes) !== lock.sha256) throw Error(`Integrity mismatch: ${local}`);
    if (file.endsWith('.webp') && (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP')) throw Error(`Invalid WebP: ${file}`);
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(`${dest}.tmp`, bytes); await rename(`${dest}.tmp`, dest); downloaded++;
  }
  roster.push({ path: local, bytes: bytes.length, sha256: sha(bytes) });
  return file.endsWith('.json') ? JSON.parse(bytes) : bytes;
}

await mkdir(target, { recursive: true });
const manifest = await get('manifest.json', 'source/manifest.json');
const terrain = await get('terrain.json', 'source/terrain.json');
if (manifest.version !== 3 || manifest.generation !== source.generation) throw Error('Unexpected atlas generation. Review the source before changing the pin.');
const frames = new Set(), pages = new Set();
const add = x => { if (Array.isArray(x)) x.forEach(add); else if (Number.isInteger(x)) frames.add(x); };
const animation = set => { add(set.idle); add(set.walk); add(set.attack); add(set.sails); };
const civilizations = {}, animals = {};
for (const [name, id] of Object.entries(source.civilizations)) {
  const civ = await get(`civs/${id}.json`, `source/${name}.json`);
  if (civ.generation !== manifest.generation) throw Error(`Mismatched civilization atlas: ${name}`);
  const buildings = {}, units = {};
  for (const type of [...Object.values(source.buildings), ...source.extraBuildings]) {
    if (!civ.buildings[type]) throw Error(`Missing building ${name}:${type}`);
    buildings[type] = civ.buildings[type];
    for (const parts of Object.values(buildings[type])) for (const part of parts) add(part[0]);
  }
  for (const type of [...Object.values(source.units), ...source.extraUnits]) {
    if (!civ.units[type]) throw Error(`Missing unit ${name}:${type}`);
    units[type] = civ.units[type]; animation(units[type]);
  }
  civilizations[name] = { buildings, units };
  if (name === source.animalCivilization) for (const [kind, id] of Object.entries(source.animalUnits ?? {})) {
    const set = civ.units[id];
    if (set?.idle?.length !== 8 || set.walk?.length !== 8 || set.walk.some(frames => !frames.length)) throw Error(`Missing animal animation ${kind}:${id}`);
    animals[kind] = { idle: set.idle, walk: set.walk }; add(set.idle); add(set.walk);
  }
}
if (Object.keys(animals).length !== Object.keys(source.animalUnits ?? {}).length) throw Error('Animal animation source civilization is missing.');
const gaia = {}, fish = {}, textures = {};
for (const id of [...Object.values(source.resources), ...Object.values(source.deadResources ?? {}), ...Object.values(source.gaiaUnits ?? {}), ...source.extraResources]) {
  if (!manifest.gaia[id]?.length) throw Error(`Missing Gaia resource ${id}`);
  gaia[id] = manifest.gaia[id]; add(gaia[id]);
}
for (const id of source.fish) { fish[id] = manifest.fish[id]; add(fish[id].frames); }
for (const sex of Object.values(manifest.villagers)) for (const job of Object.values(sex)) { add(job.task); add(job.walk); add(job.carry); add(job.attack); }
for (const id of frames) {
  if (!manifest.frames[id]) throw Error(`Unknown frame ${id}`);
  pages.add(manifest.frames[id][0]);
}
for (const key of source.terrain) textures[key] = terrain.textures[key];
const files = [...new Set([...pages].flatMap(id => manifest.pages[id]).filter(Boolean).concat(Object.values(textures).map(t => t[0])))];
console.log(`Curating ${frames.size} frames across ${pages.size} atlas pages; ${files.length} image files.`);
let next = 0;
await Promise.all(Array.from({ length: 6 }, async () => { while (next < files.length) { const i = next++; await get(files[i]); if ((i + 1) % 40 === 0) console.log(`${i + 1}/${files.length} images checked`); } }));
const construction = await curateConstruction(constructionSource, target, locked);
roster.push(...construction.files);
const pack = { version: 1, generation: source.generation, tilePx: manifest.tilePx,
  frames: Object.fromEntries([...frames].sort((a,b)=>a-b).map(id=>[id,manifest.frames[id]])),
  pages: Object.fromEntries([...pages].sort((a,b)=>a-b).map(id=>[id,manifest.pages[id]])),
  civilizations, gaia, animals, fish, villagers: manifest.villagers, terrain: { tilePx: terrain.tilePx, textures }, construction: construction.pack };
await writeFile(path.join(target, 'pack.json'), JSON.stringify(pack));
await writeFile(path.join(target, 'CREDITS.txt'), `Age of Empires II: Definitive Edition artwork © Microsoft Corporation.\nSource: ${source.repository}/tree/${source.commit}\n${source.rights}\n${source.fidelity}\nConstruction: ${constructionSource.repository}/tree/${constructionSource.commit}\n${constructionSource.rights}\nThis project is not endorsed by Microsoft.\n`);
const receipt = { version: 1, repository: source.repository, commit: source.commit, generation: source.generation,
  rights: source.rights, fidelity: source.fidelity, frames: frames.size, pages: pages.size,
  packSha256: sha(JSON.stringify(pack)), supplements: { construction: construction.receipt }, files: roster.sort((a,b)=>a.path.localeCompare(b.path)) };
if (expected && !process.argv.includes('--update-lock') && expected.packSha256 !== receipt.packSha256) throw Error('Generated pack changed. Review the importer and update the lock deliberately.');
await writeFile(expectedFile, JSON.stringify(receipt, null, 2) + '\n');
console.log(`${downloaded} downloaded, ${reused} verified from cache. ${Math.round(roster.reduce((s,f)=>s+f.bytes,0)/1024/1024)} MiB. Pack: ${target}`);
console.log(`Construction: ${construction.receipt.buildings} building types, ${construction.receipt.frames} unique stages, ${construction.files.length} images.`);
