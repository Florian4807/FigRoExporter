import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { config, resolveConfig } from '../scripts/config.mjs';
const read = (path) => readFile(path, 'utf8');

test('a repeat build leaves files watched by Figma desktop untouched', async () => {
  const times = () =>
    Promise.all(
      ['manifest.json', 'code.js', 'ui.html'].map(async (name) => {
        const file = await stat('figma-plugin/' + name, { bigint: true });
        return [file.ino, file.mtimeNs];
      }),
    );
  const before = await times();
  const build = spawnSync(process.execPath, ['scripts/build.mjs', 'figma'], { windowsHide: true });
  assert.equal(build.status, 0, build.stderr?.toString());
  assert.deepEqual(await times(), before);
});

test('deployment is derived from one origin and explicit plugin ID', () => {
  assert.equal(resolveConfig({}).origin, 'http://localhost:' + config.localPort);
  const hosted = resolveConfig({
    FIGRO_SERVICE_ORIGIN: 'https://plugins.example.org/',
    FIGRO_FIGMA_ID: '112233445566',
  });
  assert.equal(hosted.local, false);
  assert.equal(hosted.figmaId, '112233445566');
  for (const url of [
    'http://unsafe.example',
    'https://x.test/dir',
    'https://user:secret@x.test',
    'https://x.test/?key=test',
    'file:///abc',
  ]) {
    assert.throws(() => resolveConfig({ FIGRO_SERVICE_ORIGIN: url }));
  }
  for (const env of [{}, { FIGRO_SERVICE_ORIGIN: 'https://figro.example.org' }]) {
    const r = spawnSync(process.execPath, ['scripts/check-hosted.mjs'], { env, windowsHide: true });
    assert.notEqual(r.status, 0);
  }
});
test('Figma and Studio use the same version, server and distribution settings', async () => {
  const manifest = JSON.parse(await read('figma-plugin/manifest.json'));
  assert.equal(manifest.name, 'FigRo');
  assert.equal(manifest.id, config.figmaId);
  assert.equal(manifest.documentAccess, 'dynamic-page');
  const permissions = manifest.networkAccess;
  assert((config.local ? permissions.devAllowedDomains : permissions.allowedDomains).includes(config.origin));
  assert(!permissions.allowedDomains.includes('*'));
  if (!config.local) assert.equal(permissions.devAllowedDomains, undefined);
  const source = await read('roblox-plugin/FigRoImporter.lua');
  assert(source.includes('local VERSION = "' + config.version + '"'));
  assert(source.includes('local CONNECT = "' + config.origin + '"'));
  assert(!source.includes('workspace.ChildAdded'));
  for (const file of ['package.json', 'backend/package.json', 'figma-plugin/package.json']) {
    assert.equal(JSON.parse(await read(file)).version, config.version);
  }
  const panel = await read('figma-plugin/ui.html');
  assert.doesNotMatch(panel, /<script[^>]+src=|cdnjs\.cloudflare|https:\/\/fonts\./i);
  for (const text of [source, panel, await read('figma-plugin/code.js'), JSON.stringify(manifest)]) {
    assert.doesNotMatch(text, /\.workers\.dev|figroexporter-tawny|[A-Za-z]:\\Users\\|console\.log\(/);
  }
});
test('examples retain identities for a second import', async () => {
  const ids = new Set();
  const load = async (name) => JSON.parse(await read('samples/layouts/' + name + '.figro.json'));
  const initial = await load('Item shop'),
    second = await load('Item shop v2');
  function visit(a, b) {
    assert.equal(a.id, b.id);
    assert.equal(a.robloxClass, b.robloxClass);
    assert(!ids.has(a.id));
    ids.add(a.id);
    assert.equal(a.children.length, b.children.length);
    a.children.forEach((child, i) => visit(child, b.children[i]));
  }
  visit(initial.root, second.root);
  assert(ids.size > 50);
  assert.equal(initial.documentId, second.documentId);
  assert.notEqual(initial.root.id, (await load('Daily quests')).root.id);
});
