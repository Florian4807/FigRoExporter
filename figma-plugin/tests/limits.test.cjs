const test = require('node:test');
const assert = require('node:assert/strict');
const { harness, layer, imageNode } = require('./harness.cjs');

test('count UTF-8 bytes before uploading and keep a file path for larger transfers', async () => {
  const h = harness();
  const heading = layer('t', 'Note', 'TEXT');
  heading.characters = '設計'.repeat(350000);
  const badge = imageNode('a', 'Artwork', 1);
  let renders = 0;
  badge.exportAsync = async () => {
    renders++;
    return Uint8Array.of(4);
  };
  const root = layer('r', 'Lobby', 'FRAME', [heading, badge]);
  await h.open(root);
  await h.message('use-key', { kind: 'user', id: '1', key: 'example' });
  await h.message('pair', { code: 'ABCD2-34567' });
  const fields = { action: 'send', rootId: 'r', owner: 'user:1', approvedImages: 1 };
  const direct = await h.confirmedExport(fields);
  assert.equal(direct.type, 'export-error');
  assert.equal(direct.fallback, 'file');
  assert.equal(renders, 0);
  assert.equal(h.uploads.length, 0);
  assert(!h.calls.some((c) => c.route === 'link/send'));
  assert(!h.figma.root.getPluginData('figroDocumentId'));
  const saved = await h.confirmedExport({ ...fields, action: 'file' });
  assert.equal(saved.type, 'export-complete');
  assert(Buffer.byteLength(saved.json) > 2000000);
  assert.equal(h.uploads.length, 1);
});

test('a layout above the Studio file limit cannot produce an unusable ZIP or upload', async () => {
  const h = harness();
  const text = layer('t', 'Credits', 'TEXT');
  text.characters = '📐'.repeat(4194304);
  await h.open(layer('r', 'Credits', 'FRAME', [text, imageNode('a', 'Badge', 1)]));
  const result = await h.message('export', { action: 'zip', rootId: 'r' });
  assert.equal(result.fallback, 'split');
  assert(!h.last('export-complete'));
  assert(!h.last('asset'));
  assert.equal(h.calls.length, 0);
});

test('multi-byte names use the same byte limit as the importer and can be repaired with a local override', async () => {
  const h = harness();
  const button = layer('b', '💎'.repeat(256));
  await h.open(layer('r', 'Rewards', 'FRAME', [button]));
  const send = () => h.message('export', { action: 'copy', rootId: 'r' });
  assert.equal((await send()).type, 'export-complete');
  button.name += 'x';
  assert.match((await send()).message, /shorter Studio name/);
  await h.message('metadata', { id: button.id, field: 'name', value: 'Gem' });
  assert.equal(JSON.parse((await send()).json).root.children[0].name, 'Gem');
  assert.equal(button.name.length, 513);
});
