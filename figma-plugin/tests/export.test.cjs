const test = require('node:test');
const assert = require('node:assert/strict');
const { harness, layer, imageNode } = require('./harness.cjs');

async function create(options) {
  const h = harness(options);
  const root = layer('1:1', 'Shop');
  await h.open(root);
  async function send(images, userId = '11', zip = false, kind = 'user') {
    root.children = images.map(([name, n], i) => imageNode('2:' + i, name + '_image', n));
    if (userId) await h.message('use-key', { kind, id: userId, key: 'fixture-key' });
    else await h.message('logout');
    h.messages.length = 0;
    const result = await h.message('export', {
      action: zip ? 'zip' : 'copy',
      rootId: root.id,
      owner: kind + ':' + userId,
      approvedImages: images.length,
    });
    assert(!h.messages.some((m) => m.type === 'layout-ready'));
    return { ...result, schema: result.json && JSON.parse(result.json) };
  }
  return { ...h, send, root };
}
test('changed bytes, owner switch, renamed file, stable document and old cache', async () => {
  const { send, uploads, data } = await create();
  data.set('uploadCache', { '000__Gem_image.png': 'rbxassetid://80' });
  const a = await send([['Gem', 1]]),
    b = await send([['Gem', 2]]),
    c = await send([['Gem', 2]], '22'),
    d = await send([['Other', 1]]);
  for (const msg of [a, b, c, d]) assert.equal(msg.type, 'export-complete', msg.message);
  assert(a.schema.documentId && a.schema.documentId === d.schema.documentId);
  assert.deepEqual(
    [a, b, c, d].map((m) => m.schema.root.children[0].assetId),
    [101, 102, 103, 101].map((n) => 'rbxassetid://' + n),
  );
  assert.equal(uploads.length, 3);
  assert.equal(uploads[2].headers['X-FigRo-Owner'], 'user:22');
  const group = await send([['Gem', 2]], '22', false, 'group');
  assert.equal(group.schema.root.children[0].assetId, 'rbxassetid://104');
  assert.equal(uploads[3].headers['X-FigRo-Owner'], 'group:22');
  assert.equal(decodeURIComponent(uploads[3].headers['X-FigRo-Name']), 'Shop - Gem');
  assert.notEqual((await (await create()).send([])).schema.documentId, a.schema.documentId);
});
test('coalesces duplicates within and across batches, clears both cache versions', async () => {
  const { send, uploads, message, data } = await create();
  const list = [
    ['A', 1],
    ['B', 1],
    ['C', 2],
    ['D', 3],
    ['E', 1],
    ['F', 4],
  ];
  const result = await send(list);
  assert.equal(result.skippedCount, 2);
  assert.equal(uploads.length, 4);
  assert.deepEqual(
    result.schema.root.children.map((c) => c.assetId),
    [101, 101, 102, 103, 101, 104].map((n) => 'rbxassetid://' + n),
  );
  data.set('uploadCache', {});
  await message('clear-cache');
  assert.equal(data.size, 0);
  await send(list);
  assert.equal(uploads.length, 8);
});
test('failed renders and uploads never publish incomplete JSON or poison retries', async () => {
  const { send, service, uploads, last } = await create();
  assert.equal((await send([['A', null]])).type, 'export-error');
  await send([['A', 1]]);
  service.fail = true;
  const failed = await send([
    ['A', 1],
    ['B', 2],
  ]);
  assert.equal(failed.type, 'export-error');
  assert.equal(failed.json, undefined);
  assert.equal(last('asset').state, 'Failed');
  service.fail = false;
  assert.equal(
    (
      await send([
        ['A', 1],
        ['B', 2],
      ])
    ).skippedCount,
    1,
  );
  assert.equal(uploads.length, 3);
  assert.equal((await send([['A', 1]], '')).type, 'export-error');
});
test('manual ZIP is offline and uses stable decal prefixes and clean names', async () => {
  const { send, calls } = await create();
  const a = await send([['A', 1]], '', true),
    b = await send([['A', 2]], '', true);
  const key = a.schema.root.children[0].assetId;
  assert.match(key, /^fr[a-f0-9]{24}$/);
  assert.equal(a.schema.imageOrder[0], key + '__A.png');
  assert.notEqual(key, b.schema.root.children[0].assetId);
  assert.equal(calls.length, 0);
});
test('storage failure returns valid fresh assets without replacing the unread cache', async () => {
  const { send, figma, data } = await create();
  figma.clientStorage.getAsync = async () => {
    throw Error('unavailable');
  };
  const msg = await send([['A', 1]]);
  assert.equal(msg.successCount, 1);
  assert.equal(data.size, 0);
});
test('new links require confirmation and forgetting removes old and new secrets', async () => {
  const h = harness();
  h.data.set('robloxProfiles', { one: { userId: '11', name: 'Name', apiKey: 'secret123' } });
  h.data.set('robloxApiKey', 'secret123');
  h.data.set('robloxUserId', '11');
  await h.open(layer('1', 'Menu'));
  const options = { action: 'copy', rootId: '1' };
  const first = JSON.parse((await h.message('export', options)).json).documentId;
  await h.message('new-document-id');
  assert.equal(JSON.parse((await h.message('export', options)).json).documentId, first);
  await h.message('new-document-id', { confirmed: true });
  assert.notEqual(JSON.parse((await h.message('export', options)).json).documentId, first);
  for (let i = 0; i < 2; i++)
    await h.message('use-key', { kind: 'user', id: '11', key: 'secret234', remember: true });
  assert.equal(h.last('connection').profiles.length, 1);
  assert(!JSON.stringify(h.messages).includes('secret'));
  await h.message('logout');
  assert.equal(h.last('connection').account, null);
  await h.message('use-profile', { profile: 'user:11' });
  assert.equal(h.last('connection').account.id, '11');
  await h.message('forget');
  assert.equal(h.data.size, 0);
  assert.equal(h.last('connection').profiles.length, 0);
});
test('native tags survive and explicit image buttons flatten exactly once', async () => {
  const { message, root, uploads } = await create();
  root.children = ['Search_textbox', 'Model_vpf', 'Card_canvas', 'Close_button_image'].map((name, i) => {
    const n = layer('3:' + i, name, 'RECTANGLE');
    n.effects = [{ visible: true }];
    return n;
  });
  await message('use-key', { kind: 'user', id: '11', key: 'fixture' });
  const result = JSON.parse(
    (await message('export', { action: 'copy', rootId: root.id, owner: 'user:11', approvedImages: 1 })).json,
  );
  assert.deepEqual(
    result.root.children.map((n) => n.isImage),
    [false, false, false, true],
  );
  assert.deepEqual(result.root.children[3].tags, ['button', 'image']);
  assert.equal(result.root.children[3].name, 'Close');
  assert.equal(uploads.length, 1);
});
