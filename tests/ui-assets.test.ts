import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { BUILDINGS, TECHS, UNITS } from '../src/game/data';

const source = JSON.parse(readFileSync('assets/de-ui-source.json', 'utf8'));
const lock = JSON.parse(readFileSync('assets/de-ui.lock.json', 'utf8'));
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

test('UI curation distinguishes artwork picture indices from game entity IDs', () => {
  assert.equal(source.commit, lock.commit);
  assert.match(lock.commit, /^[a-f0-9]{40}$/);
  // These entity IDs are 83, 109 and 22; using them as filenames selects unrelated art.
  assert.equal(source.icons['unit:villager'], 'img/Unit/15.png');
  assert.equal(source.icons['building:townCenter'], 'img/Building/28.png');
  assert.equal(source.icons['tech:loom'], 'img/Tech/6.png');
  assert.deepEqual(Object.keys(UNITS).filter(k => !source.icons[`unit:${k}`]), ['horse', 'king', 'commander', 'xolotlWarrior']);
  for (const kind of Object.keys(BUILDINGS)) assert.ok(source.icons[`building:${kind}`], kind);
  for (const kind of Object.keys(TECHS)) assert.ok(source.icons[`tech:${kind}`], kind);
  assert.match(source.mapping['tech:beardedAxe'].note, /generic|legacy/i);
  assert.equal(new Set(lock.files.map((f: any) => f.path)).size, lock.files.length);
  for (const path of Object.values(source.icons)) assert.ok(lock.files.some((f: any) => f.path === path), String(path));
});

test('installed UI pack matches its locked provenance and image bytes', { skip: !existsSync('public/de-ui/pack.json') }, () => {
  const bytes = readFileSync('public/de-ui/pack.json'), pack = JSON.parse(bytes.toString());
  assert.equal(hash(bytes), lock.packSha256);
  assert.deepEqual(pack.icons, source.icons);
  for (const file of lock.files) {
    const bytes = readFileSync(`public/de-ui/${file.path}`);
    assert.equal(bytes.length, file.bytes, file.path);
    assert.equal(hash(bytes), file.sha256, file.path);
    if (file.path.endsWith('.png')) assert.equal(bytes.toString('hex', 0, 8), '89504e470d0a1a0a');
  }
});
