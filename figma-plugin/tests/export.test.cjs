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
    const result = await h.confirmedExport({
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
test('cached approval cannot cross a credential change or disconnect for the same owner', async () => {
  const h = await create();
  const image = [['Gem', 1]];
  const first = await h.send(image);
  assert.equal(first.type, 'export-complete');
  const exportAgain = () =>
    h.confirmedExport({ action: 'copy', rootId: h.root.id, owner: 'user:11', approvedImages: 1 });
  h.service.fail = true;
  assert.equal((await exportAgain()).type, 'export-complete');
  await h.message('use-key', { kind: 'user', id: '11', key: 'second-key' });
  assert.equal((await exportAgain()).type, 'export-error');
  assert.equal(h.calls.at(-1).route, 'assets/inspect');
  assert.equal(h.calls.at(-1).headers['X-Api-Key'], 'second-key');
  h.service.fail = false;
  assert.equal((await exportAgain()).type, 'export-complete');
  await h.message('logout');
  await h.message('use-key', { kind: 'user', id: '11', key: 'second-key' });
  h.service.moderation = 'rejected';
  assert.match((await exportAgain()).message, /Roblox rejected/);
  assert.equal(h.uploads.length, 1);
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
  assert.equal((await message('clear-cache')).type, 'error');
  assert(data.has('figro.uploads.v2'));
  await message('clear-cache', { confirmed: true });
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
test('unreadable upload history prevents duplicate creation and still permits ZIP export', async () => {
  const { send, figma, data, uploads } = await create();
  figma.clientStorage.getAsync = async () => {
    throw Error('unavailable');
  };
  const msg = await send([['A', 1]]);
  assert.equal(msg.type, 'export-error');
  assert.match(msg.message, /storage/);
  assert.equal(uploads.length, 0);
  assert.equal((await send([['A', 1]], '', true)).type, 'export-complete');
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
  const { message, root, uploads, confirmedExport } = await create();
  root.children = ['Search_textbox', 'Model_vpf', 'Card_canvas', 'Close_button_image'].map((name, i) => {
    const n = layer('3:' + i, name, 'RECTANGLE');
    n.effects = [{ visible: true }];
    return n;
  });
  await message('use-key', { kind: 'user', id: '11', key: 'fixture' });
  const result = JSON.parse(
    (await confirmedExport({ action: 'copy', rootId: root.id, owner: 'user:11', approvedImages: 1 })).json,
  );
  assert.deepEqual(
    result.root.children.map((n) => n.isImage),
    [false, false, false, true],
  );
  assert.deepEqual(result.root.children[3].tags, ['button', 'image']);
  assert.equal(result.root.children[3].name, 'Close');
  assert.equal(uploads.length, 1);
});

function scripted(steps) {
  return create({
    setTimeout: (fn, ms) => setTimeout(fn, ms < 10000 ? 0 : ms),
    fetch: async (url, opts) => {
      if (url.endsWith('/health'))
        return { ok: true, json: async () => ({ imageVerification: true, pngLimit: 1000 }) };
      const step = steps.shift();
      if (step === 'offline') throw Error('lost response');
      const status = typeof step === 'number' ? step : 200;
      return {
        ok: status === 200,
        status,
        json: async () => (typeof step === 'number' ? { error: 'Request refused' } : step),
      };
    },
  });
}
test('resume a pending operation after re-opening, verify moderation and never repeat the POST', async () => {
  const assetId = '8001',
    image = [['Flag', 1]];
  const first = await scripted([{ operation: 'operations/run-1' }, 503, 429, 'offline', 500]);
  assert.equal((await first.send(image)).type, 'export-error');
  assert.equal(first.uploads.length, 1);
  const second = await scripted([
    { assetId },
    { assetId, moderation: 'pending' },
    { assetId, moderation: 'approved' },
  ]);
  for (const [key, value] of first.data) second.data.set(key, value);
  const pending = await second.send(image);
  assert.equal(pending.type, 'export-error');
  assert.equal(second.last('asset').state, 'Pending');
  assert.equal(second.uploads.length, 0);
  const ok = await second.send(image);
  assert.equal(ok.schema.root.children[0].assetId, 'rbxassetid://8001');
  assert.deepEqual(
    second.calls.map((v) => v.route),
    ['assets/status', 'assets/inspect', 'assets/inspect'],
  );
  assert.equal(JSON.parse(second.calls[0].body).operation, 'operations/run-1');
  assert.deepEqual(JSON.parse(second.calls[1].body), { owner: 'user:11', assetId });
  await second.send(image);
  assert.equal(second.calls.length, 3);
  assert(!JSON.stringify([...second.data]).includes('fixture-key'));
});
test('ambiguous creation cannot be repeated silently after network or upstream failure', async () => {
  for (const failure of ['offline', 502, {}]) {
    const h = await scripted([failure]);
    for (let i = 0; i < 2; i++) assert.match((await h.send([['Flag', 2]])).message, /outcome unknown/);
    assert.equal(h.uploads.length, 1);
    assert.equal(h.last('asset').state, 'Check Roblox');
  }
});
test('blocked moderation, unconfirmed results, access loss and mismatched IDs do not export', async () => {
  const assetId = '451';
  const h = await scripted([
    { assetId },
    { assetId, moderation: 'rejected' },
    { assetId, moderation: 'unknown' },
    403,
    { assetId: '924', moderation: 'approved' },
    { assetId: '999' },
    { assetId: '999', moderation: 'approved' },
  ]);
  for (const state of ['Rejected', 'Pending', 'Failed', 'Failed']) {
    const result = await h.send([['Flag', 3]]);
    assert.equal(result.type, 'export-error');
    assert.equal(h.last('asset').state, state);
  }
  assert.equal(h.uploads.length, 1);
  assert.equal((await h.send([['Flag', 4]])).type, 'export-complete');
  assert.equal(h.uploads.length, 2);
});
test('failed checkpoint write prevents a creation request', async () => {
  const h = await create();
  h.figma.clientStorage.setAsync = async () => {
    throw Error('full');
  };
  assert.equal((await h.send([['Flag', 2]])).type, 'export-error');
  assert.equal(h.uploads.length, 0);
});

test('legacy history is rechecked once per session without recreating its image', async () => {
  const first = await create();
  await first.send([['Gem', 9]]);
  const record = first.data.get('figro.uploads.v2');
  assert.deepEqual(Object.values(record), ['rbxassetid://101']);
  const h = await scripted([
    { assetId: '101', moderation: 'pending' },
    { assetId: '101', moderation: 'approved' },
  ]);
  h.data.set('figro.uploads.v2', record);
  assert.equal((await h.send([['Gem', 9]])).type, 'export-error');
  assert.equal((await h.send([['Gem', 9]])).type, 'export-complete');
  assert.equal((await h.send([['Gem', 9]])).type, 'export-complete');
  assert.equal(h.uploads.length, 0);
  assert.equal(h.calls.length, 2);
});
test('offline, old or undersized Connect cannot initiate an upload or record a false pending request', async () => {
  for (const service of [null, {}, { imageVerification: true, pngLimit: 0 }]) {
    const h = await create({
      fetch: async () => {
        if (!service) throw Error('offline');
        return { ok: true, json: async () => service };
      },
    });
    assert.equal((await h.send([['Gem', 5]])).type, 'export-error');
    assert.equal(h.uploads.length, 0);
    assert.equal(h.data.size, 0);
  }
});
