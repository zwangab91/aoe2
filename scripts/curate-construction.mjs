import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, rename, lstat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
function validateSource(source) {
  const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
  if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(source.repository) || !/^[a-f0-9]{40}$/.test(source.commit) || !/^[\w/-]+\.aoe2pack$/.test(source.archive.path) || source.archive.path.includes('..')) throw Error('Invalid construction source path');
  if (!hash(source.archive.sha256) || !hash(source.archive.headerSha256) || !Number.isInteger(source.archive.bytes) || source.archive.bytes < 16 || source.tilePx !== 96 || source.archive.format !== 2) throw Error('Invalid construction source receipt');
  for (const entry of Object.values(source.buildings)) if (!hash(entry.atlas.sha256) || entry.frames.length !== 3 || entry.frames.some(f => f.length !== 6 || !f.every(Number.isInteger) || f[0] < 0 || f[1] < 0 || f[2] <= 0 || f[3] <= 0)) throw Error('Invalid construction source mapping');
}
async function rejectSymlink(file) {
  const stat = await lstat(file).catch(e => { if (e.code === 'ENOENT') return null; throw e; });
  if (stat?.isSymbolicLink()) throw Error(`Construction destination is a symbolic link: ${file}`);
}

/** Read only the pinned JSON header and selected WebP slices; never execute archive content. */
export function constructionEntries(bytes, source) {
  validateSource(source);
  const archive = source.archive;
  if (bytes.length !== archive.bytes || sha(bytes) !== archive.sha256) throw Error('Construction archive integrity mismatch');
  if (bytes.toString('ascii', 0, 8) !== 'AOE2PACK' || bytes.readUInt32LE(8) !== archive.format) throw Error('Unsupported construction archive');
  const size = bytes.readUInt32LE(12), start = 16 + size;
  if (size < 2 || size > 1_000_000 || start > bytes.length) throw Error('Invalid construction header');
  const header = bytes.subarray(16, start);
  if (sha(header) !== archive.headerSha256) throw Error('Construction header integrity mismatch');
  const metadata = JSON.parse(header.toString('utf8'));
  if (metadata.version !== 2 || metadata.kind !== 'buildings' || metadata.tileSize !== source.tilePx) throw Error('Unexpected construction metadata');
  const images = new Map(), buildings = {};
  for (const [kind, expected] of Object.entries(source.buildings)) {
    const entry = metadata.foundations?.[expected.sourceKey], a = expected.atlas;
    if (!entry || JSON.stringify(entry.atlas) !== JSON.stringify([a.offset, a.bytes]) || JSON.stringify(entry.frames) !== JSON.stringify(expected.frames)) throw Error(`Construction mapping changed: ${kind}`);
    if (!Number.isInteger(a.offset) || !Number.isInteger(a.bytes) || a.offset < 0 || a.bytes < 12 || start + a.offset + a.bytes > bytes.length) throw Error(`Invalid construction slice: ${kind}`);
    if (!entry.frames.length || entry.frames.some(f => !Array.isArray(f) || f.length !== 6 || !f.every(Number.isInteger) || f[0] < 0 || f[1] < 0 || f[2] <= 0 || f[3] <= 0)) throw Error(`Invalid construction frames: ${kind}`);
    const image = bytes.subarray(start + a.offset, start + a.offset + a.bytes);
    if (sha(image) !== a.sha256 || image.toString('ascii', 0, 4) !== 'RIFF' || image.toString('ascii', 8, 12) !== 'WEBP') throw Error(`Construction image integrity mismatch: ${kind}`);
    const name = `construction/${a.sha256}.webp`;
    images.set(name, image);
    buildings[kind] = { image: name, frames: entry.frames };
  }
  return { pack: { tilePx: source.tilePx, buildings }, images };
}

export async function curateConstruction(source, target, locked) {
  validateSource(source);
  await rejectSymlink(target);
  await rejectSymlink(path.join(target, 'construction'));
  const files = [], images = new Map(), buildings = {};
  // A cached complete subset needs no archive download. Every image still has
  // to match both the source receipt and the previously accepted project lock.
  let complete = true;
  for (const [kind, entry] of Object.entries(source.buildings)) {
    const name = `construction/${entry.atlas.sha256}.webp`;
    await rejectSymlink(path.join(target, name));
    buildings[kind] = { image: name, frames: entry.frames };
    if (images.has(name)) continue;
    const bytes = await readFile(path.join(target, name)).catch(e => { if (e.code === 'ENOENT') return null; throw e; });
    if (!bytes || bytes.length !== entry.atlas.bytes || sha(bytes) !== entry.atlas.sha256) complete = false;
    else images.set(name, bytes);
  }
  if (!complete) {
    const cache = path.join(tmpdir(), `aoe2-construction-${source.archive.sha256}.aoe2pack`);
    let bytes = await readFile(cache).catch(e => { if (e.code === 'ENOENT') return null; throw e; });
    if (!bytes || bytes.length !== source.archive.bytes || sha(bytes) !== source.archive.sha256) {
      const base = source.repository.replace('https://github.com/', 'https://raw.githubusercontent.com/');
      const response = await fetch(`${base}/${source.commit}/${source.archive.path}`, { signal: AbortSignal.timeout(60000) });
      if (!response.ok) throw Error(`Construction archive: HTTP ${response.status}`);
      bytes = Buffer.from(await response.arrayBuffer());
      constructionEntries(bytes, source);
      await rejectSymlink(`${cache}.tmp`);
      await writeFile(`${cache}.tmp`, bytes); await rename(`${cache}.tmp`, cache);
    }
    const extracted = constructionEntries(bytes, source);
    for (const [name, image] of extracted.images) images.set(name, image);
  }
  await mkdir(path.join(target, 'construction'), { recursive: true });
  for (const [name, bytes] of images) {
    const digest = sha(bytes), previous = locked.get(name);
    if (previous && (previous.sha256 !== digest || previous.bytes !== bytes.length)) throw Error(`Construction lock mismatch: ${name}`);
    const dest = path.join(target, name);
    await rejectSymlink(`${dest}.tmp`);
    await writeFile(`${dest}.tmp`, bytes); await rename(`${dest}.tmp`, dest);
    files.push({ path: name, bytes: bytes.length, sha256: digest });
  }
  return { pack: { tilePx: source.tilePx, buildings }, files, receipt: {
    repository: source.repository, commit: source.commit, archive: source.archive,
    rights: source.rights, buildings: Object.keys(buildings).length,
    frames: [...new Map(Object.values(buildings).map(b => [b.image, b.frames])).values()].reduce((n, frames) => n + frames.length, 0),
  } };
}
