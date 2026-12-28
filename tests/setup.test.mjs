import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
  symlinkSync,
} from 'node:fs';
import { inspectSetup, applySetup } from '../scripts/studio-setup.mjs';

const digest = (data) => createHash('sha256').update(data).digest('hex');
function fixture(t) {
  const base = mkdtempSync(join(tmpdir(), 'FigRo setup & spaces-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const local = join(base, 'Local');
  const target = join(local, 'Roblox', 'Plugins', 'FigRoImporter.lua');
  const source = join(base, 'FigRoImporter.lua');
  const incoming = Buffer.from('-- FigRo 2.1.0-rc.6 | Generated\npackage');
  const hash = digest(incoming);
  writeFileSync(source, incoming);
  const inspect = () => inspectSetup(local, source, hash);
  const apply = (choice, review = inspect()) => applySetup(local, source, hash, review, choice);
  return {
    local,
    target,
    source,
    incoming,
    apply,
    inspect,
    makeStudio: () => mkdirSync(dirname(target), { recursive: true }),
  };
}

test('setup leaves an empty profile and other plugins alone until confirmed', (t) => {
  const f = fixture(t);
  assert.throws(f.inspect, /Run Roblox Studio/);
  assert(!existsSync(f.local));
  mkdirSync(join(f.local, 'Roblox'), { recursive: true });
  assert.equal(f.inspect().current.label, 'not installed');
  assert.throws(() => f.apply(''), /No installation/);
  assert(!existsSync(dirname(f.target)));
  assert(!existsSync(join(f.local, 'FigRo')));
  f.apply('i');
  assert.deepEqual(readFileSync(f.target), f.incoming);
  const other = join(dirname(f.target), 'Other.lua');
  writeFileSync(other, 'untouched');
  assert.throws(() => f.apply('i'), /No installation/);
  assert.deepEqual(readdirSync(f.inspect().paths.backups), []);
  f.apply('remove');
  assert(!existsSync(f.target));
  assert.equal(f.inspect().previous.label, '2.1.0-rc.6');
  f.apply('r');
  assert.deepEqual(readFileSync(f.target), f.incoming);
  assert.equal(readFileSync(other, 'utf8'), 'untouched');
});
test('install and rollback preserve an unversioned importer exactly and keep only one active file', (t) => {
  const f = fixture(t);
  f.makeStudio();
  const custom = Buffer.from([0xef, 0xbb, 0xbf, 108, 117, 97, 0x0d, 0x0a]);
  writeFileSync(f.target, custom);
  const original = f.inspect();
  assert.equal(original.current.label, 'unversioned copy');
  assert(!original.previous);
  assert.throws(() => f.apply('remove'), /matching package/);
  f.apply('i', original);
  assert.deepEqual(readFileSync(f.target), f.incoming);
  const updated = f.inspect();
  assert.deepEqual(readFileSync(updated.previous.file), custom);
  f.apply('r', updated);
  assert.deepEqual(readFileSync(f.target), custom);
  assert.deepEqual(f.inspect().previous.bytes, f.incoming);
  f.apply('r');
  assert.deepEqual(readFileSync(f.target), f.incoming);
  assert.deepEqual(readdirSync(dirname(f.target)), ['FigRoImporter.lua']);
  assert.equal(readdirSync(updated.paths.backups).length, 3);
});
test('changed source, target and backup are checked again after choosing', (t) => {
  const f = fixture(t);
  f.makeStudio();
  const review = f.inspect();
  writeFileSync(f.source, 'changed');
  assert.throws(() => f.apply('i', review), /Extract a fresh/);
  writeFileSync(f.source, f.incoming);
  writeFileSync(f.target, 'local changes');
  assert.throws(() => f.apply('i', review), /changed during setup/);
  assert.equal(readFileSync(f.target, 'utf8'), 'local changes');
  f.apply('i');
  const updated = f.inspect();
  writeFileSync(updated.previous.file, 'damaged');
  assert(f.inspect().previous.damaged);
  assert.throws(() => f.apply('r', updated), /changed during setup/);
  assert.deepEqual(readFileSync(f.target), f.incoming);
  writeFileSync(f.target, 'manual revision');
  assert(!f.inspect().previous);
  assert.throws(() => f.apply('remove', updated), /changed during setup/);
  assert.equal(readFileSync(f.target, 'utf8'), 'manual revision');
});
test('setup detects alternate FigRo copies and refuses redirected Plugins and backup directories', (t) => {
  for (const name of [
    'FigRo.rbxm',
    'FigRoImporter.luau',
    'FigRoImporter - Copy.lua',
    'FigRoImporter (1).lua',
    'FigRoImporter.old.rbxmx',
  ]) {
    const f = fixture(t);
    f.makeStudio();
    writeFileSync(join(dirname(f.target), name), 'duplicate');
    assert.throws(f.inspect, /Another FigRo/);
    assert(!existsSync(f.target));
  }
  for (const dir of ['Roblox', 'Roblox/Plugins', 'FigRo', 'FigRo/Studio backups']) {
    const f = fixture(t);
    const link = join(f.local, dir);
    const external = join(dirname(f.local), 'outside');
    mkdirSync(external);
    if (!dir.startsWith('Roblox')) f.makeStudio();
    mkdirSync(dirname(link), { recursive: true });
    symlinkSync(external, link, 'junction');
    assert.throws(f.inspect, /linked or blocked/);
    assert.deepEqual(readdirSync(external), []);
  }
});
