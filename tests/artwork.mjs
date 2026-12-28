// Export a screen with repeated names and shared image bytes through the
// compiled Figma sandbox. Exercise Studio's shipped ZIP reader on these files.
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { makePackage } from '../figma-plugin/src/package.mjs';
import fake from '../figma-plugin/tests/harness.cjs';

const require = createRequire(new URL('../figma-plugin/package.json', import.meta.url));
const { zipSync, unzipSync } = require('fflate');
const dir = resolve('test-results', 'artwork');
await mkdir(dir, { recursive: true });
const store = (name, bytes) => writeFile(resolve(dir, name), bytes);

// A valid single pixel PNG per artwork key, with no external files.
function pixel(red) {
  const word = (n) => {
    const bytes = Buffer.alloc(4);
    bytes.writeUInt32BE(n);
    return bytes;
  };
  function chunk(kind, data) {
    const payload = Buffer.concat([Buffer.from(kind), data]);
    return Buffer.concat([word(data.length), payload, word(crc32(payload))]);
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([word(1), word(1), Buffer.from([8, 6, 0, 0, 0])])),
    chunk('IDAT', deflateSync(Buffer.from([0, red, 90, 100, 255]))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const h = fake.harness();
const screens = [1, 2, 3, 4, 5, 1].map((n, i) => {
  const badge = fake.imageNode('2:' + i, 'Badge');
  badge.color = n;
  badge.exportAsync = async () => pixel(badge.color);
  return fake.layer('1:' + i, 'Quest ' + (i + 1), 'FRAME', [badge]);
});
const root = fake.layer('1:20', 'Quêtes', 'FRAME', screens);
h.page.appendChild(root);
await h.open(root);
async function packaged(name) {
  await h.message('export', { action: 'zip', rootId: root.id });
  const result = h.last('export-complete');
  assert(result && result.action === 'zip');
  const layout = JSON.parse(result.json);
  assert.equal(layout.imageOrder.length, 5);
  assert.equal(layout.root.children[0].children[0].assetId, layout.root.children[5].children[0].assetId);
  // No canvas is available in this process. Original PNGs must still export.
  const zip = await makePackage(result.fileName, result.json, result.images);
  await store(name, zip);
  const files = unzipSync(zip);
  for (const [file, source] of Object.entries(result.images))
    assert.deepEqual(Buffer.from(files['images/' + file]), Buffer.from(source));
  return { zip, files, layout };
}
const first = await packaged('first.zip');
const layoutName = 'Quêtes.figro.json';
const imageName = 'images/' + first.layout.imageOrder[0];
const files = first.files;
assert.equal(Object.keys(files).length, 6);
assert(files[layoutName]);
const make = (entries, level = 0) => zipSync(entries, { level });
const pixels = new Uint8Array(1 + 40 * 40 * 4);
pixels[0] = 1;
pixels.set([1, 90, 100, 255], 1);
await store(
  'preview.zip',
  make({ ...files, [imageName]: [files[imageName], { extra: { [0x5246]: pixels } }] }),
);
await store('layout-only.zip', make({ 'Empty.figro.json': Buffer.from('{"root":{}}') }));
const damaged = Buffer.from(first.zip);
const at = damaged.indexOf(Buffer.from(files[layoutName]));
assert(at > 0);
damaged[at + 6] ^= 1;
const cut = first.zip.subarray(0, first.zip.length - 3);
const noImage = { ...files };
delete noImage[imageName];
const extra = Buffer.from(first.zip);
extra.writeUInt32LE(0xffffffff, 18);
const wrongOffset = Buffer.from(first.zip);
wrongOffset.writeUInt32LE(0xffffffff, wrongOffset.length - 6);
const archiveCases = {
  'bad-layout': damaged,
  'bad-png': make({ ...files, [imageName]: pixel(37) }),
  truncated: cut,
  directory: wrongOffset,
  oversized: extra,
  compressed: make(files, 6),
  multiple: make({ ...files, 'Other.figro.json': files[layoutName] }),
  path: make({ '../Quêtes.figro.json': files[layoutName] }),
  missing: make(noImage),
  unrelated: make({ ...files, 'extra.lua': Buffer.from('unrelated') }),
};
for (const [name, bytes] of Object.entries(archiveCases)) await store(name + '.zip', bytes);
screens[1].children[0].color = 17;
const revised = await packaged('revised.zip');
assert.equal(first.layout.imageOrder.filter((v, i) => revised.layout.imageOrder[i] !== v).length, 1);
assert.equal(h.calls.length, 0);
const result = spawnSync(process.env.LUNE_BIN || 'lune', ['run', 'roblox-plugin/tests/artwork.luau'], {
  windowsHide: true,
  stdio: 'inherit',
  timeout: 25000,
});
if (result.error) throw result.error;
assert.equal(result.status, 0, 'Artwork import regression');
