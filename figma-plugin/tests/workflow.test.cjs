const test = require('node:test');
const assert = require('node:assert/strict');
const { harness, layer, imageNode, tick } = require('./harness.cjs');

test('preselected frame renders immediately, child focus and class/name changes never redirect export', async () => {
  const h = harness(),
    buy = layer('b', 'Buy #2', 'TEXT'),
    shop = layer('a', 'Shop', 'FRAME', [buy]);
  await h.open(shop);
  assert.equal(h.last('screen').hierarchy.children[0].name, buy.name);
  assert.equal(h.last('preview').id, shop.id);
  await h.message('inspect', { id: 'b' });
  for (const [field, value] of [
    ['class', 'TextButton'],
    ['name', 'Order Button'],
  ])
    await h.message('metadata', { id: 'b', field, value });
  assert.equal(buy.name, 'Buy #2');
  assert.equal(h.page.selection[0], buy);
  const before = h.last('screen').hierarchy.children[0];
  assert.equal(before.automatic, 'TextLabel');
  assert.equal(before.role, 'TextButton');
  const exported = await h.message('export', { action: 'zip', rootId: 'a' });
  const result = JSON.parse(exported.json);
  assert.equal(result.root.name, 'Shop');
  assert.equal(result.root.children[0].name, 'Order Button');
  assert.equal(result.root.children[0].robloxClass, 'TextButton');
  await h.message('metadata', { id: 'b', field: 'reset' });
  assert.equal(buy.name, 'Buy #2');
  const reset = h.last('screen').hierarchy.children[0];
  assert.equal(reset.output, 'Buy #2');
  assert.equal(reset.role, before.automatic);
  assert.equal(reset.id, before.id);
  const second = layer('c', 'Other');
  h.select(second);
  assert.equal(h.last('selection').candidate.id, 'c');
  assert.equal(JSON.parse((await h.message('export', { action: 'copy', rootId: 'a' })).json).root.id, 'a');
  await h.message('pin', { id: 'c' });
  assert.equal(h.last('screen').hierarchy.id, 'c');
  assert.equal((await h.message('export', { action: 'copy', rootId: 'a' })).type, 'export-error');
  assert.equal(h.calls.length, 0);
});
test('image manager shows only flattened leaves and supports manual asset IDs', async () => {
  const h = harness(),
    card = layer('a', 'Card_image', 'FRAME', [imageNode('v', 'Vector', 1)]),
    shop = layer('s', 'Store', 'FRAME', [card]);
  await h.open(shop);
  const screen = h.last('screen');
  assert.equal(screen.counts.images, 1);
  assert.equal(screen.hierarchy.children[0].children.length, 0);
  await h.message('thumbnail', { id: 'a', rev: screen.rev });
  assert(h.last('thumbnail').bytes.length > 0);
  await h.message('metadata', { field: 'asset', id: 'a', value: 'rbxassetid://4812' });
  assert.equal(h.last('screen').counts.upload, 0);
  const msg = await h.message('export', { action: 'file', rootId: 's' });
  assert.equal(JSON.parse(msg.json).root.children[0].assetId, 'rbxassetid://4812');
  assert.equal(h.calls.length, 0);
});
test('versioned image pins keep all digits across metadata, ZIP and layout export without upload', async () => {
  const h = harness();
  await h.open(layer('s', 'Shop', 'FRAME', [imageNode('v', 'Icon', 1)]));
  const set = (value) => h.message('metadata', { field: 'asset', id: 'v', value });
  const pin = '99000000000000000002&version=23';
  await set(' rbxassetid://' + pin.replace('&', '?') + ' ');
  assert.equal(h.last('screen').hierarchy.children[0].asset, pin);
  assert.equal(h.last('screen').counts.upload, 0);
  for (const invalid of [
    'rbxassetid://',
    '34&version=2&version=3',
    '4&version=00',
    '123&Version=2',
    '0',
    '123&version=-1',
    '3.2',
    '1&version=123456789012345678901',
  ]) {
    await set(invalid);
    assert.equal(h.last('screen').hierarchy.children[0].asset, pin);
  }
  for (const action of ['file', 'zip', 'copy']) {
    const output = await h.message('export', { action, rootId: 's' });
    assert.equal(JSON.parse(output.json).root.children[0].assetId, 'rbxassetid://' + pin);
  }
  await set('999&version=24');
  assert.equal(h.last('screen').hierarchy.children[0].asset, '999&version=24');
  await set('');
  assert.equal(h.last('screen').counts.upload, 1);
  assert.equal(h.calls.length, 0);
});
test('multiple selected branches export only their own images and retain sibling order and screen identity', async () => {
  const h = harness();
  const a = imageNode('a', 'Button icon', 5);
  const b = layer('b', 'Status', 'TEXT');
  const card = layer('c', 'Card', 'FRAME', [layer('p', 'omitted'), a]);
  const root = layer('root', 'Store', 'FRAME', [imageNode('bad', 'should not render', null), card, b]);
  await h.open(root);
  h.select(b, a);
  assert.deepEqual([...h.last('selection').selectedIds], ['b', 'a']);
  const send = (selection) => h.message('export', { rootId: root.id, selection, action: 'zip' });
  const result = await send(['b', 'a']);
  assert.equal(Object.keys(result.images).length, 1);
  assert.equal(result.totalCount, 1);
  const patch = JSON.parse(result.json);
  assert.deepEqual(patch.selection, ['a', 'b']);
  assert.deepEqual(
    patch.root.children.map((n) => n.sourceOrder),
    [2, 3],
  );
  assert.equal(patch.root.children[0].children[0].sourceOrder, 2);
  assert(!/omitted|should not render/.test(result.json));
  assert.equal(patch.documentId, JSON.parse((await send(['b'])).json).documentId);
  for (const invalid of [[], null, 'a', ['a', 'a'], ['a', 'c'], ['missing'], ['root']]) {
    assert.equal((await send(invalid)).type, 'export-error');
  }
  assert.equal(h.calls.length, 0);
});
test('an upload approval for one selection cannot be reused on another', async () => {
  const h = harness();
  await h.open(layer('s', 'Shop', 'FRAME', [imageNode('a', 'A', 4), imageNode('b', 'B', 4)]));
  await h.message('use-key', { kind: 'user', id: '12', key: 'fixture' });
  const options = { action: 'file', rootId: 's', owner: 'user:12', selection: ['a'], approvedImages: 1 };
  const review = await h.message('review-upload', options);
  assert.equal(review.type, 'upload-review');
  const stale = await h.message('export', { ...options, selection: ['b'], reviewId: review.reviewId });
  assert.equal(stale.type, 'export-error');
  assert.equal(h.uploads.length, 0);
});
test('shared links require the exact version, frame, layer set and confirmation, and roll back a failed edit', async () => {
  const h = harness(),
    a = imageNode('a', 'A', 3),
    b = imageNode('b', 'B', 3),
    c = imageNode('c', 'C', 3);
  for (const n of [a, b, c]) n.setPluginData('figroAssetId', n === c ? '73&version=1' : '73&version=2');
  b.setPluginData('figroAssetId', 'rbxassetid://73?version=2');
  await h.open(layer('root', 'Store', 'FRAME', [a, b, c]));
  const send = (extra) =>
    h.message('relink', {
      from: '73&version=2',
      to: '78&version=1',
      rootId: 'root',
      ids: ['a', 'b'],
      confirmed: true,
      rev: h.last('screen').rev,
      ...extra,
    });
  const values = () => [a, b, c].map((n) => n.getPluginData('figroAssetId'));
  const before = values();
  const rejected = async (bad) => {
    const start = h.messages.length;
    await send(bad);
    assert(h.messages.slice(start).some((m) => m.type === 'error' && m.action === 'relink'));
    assert.deepEqual(values(), before);
  };
  for (const bad of [
    { ids: ['a'] },
    { ids: ['a', 'c'] },
    { ids: ['a', 'a'] },
    { ids: {} },
    { from: 73 },
    { to: null },
    { rev: -1 },
    { rootId: 'diff' },
    { confirmed: false },
    { to: 'https://invalid.test' },
  ])
    await rejected(bad);
  const set = a.setPluginData;
  let observedEarlierWrite;
  a.setPluginData = () => {
    observedEarlierWrite = b.getPluginData('figroAssetId');
    throw Error('no write');
  };
  await rejected({});
  assert.equal(observedEarlierWrite, '78&version=1');
  a.setPluginData = set;
  await send({});
  assert.deepEqual(values(), ['78&version=1', '78&version=1', '73&version=1']);
});
test('changed owner and image approval cannot trigger a hidden upload', async () => {
  const h = harness();
  await h.open(layer('s', 'Shop', 'FRAME', [imageNode('v', 'Icon', 1)]));
  await h.message('use-key', { kind: 'group', id: '12', key: 'fixture' });
  for (const [owner, approvedImages] of [
    ['user:12', 1],
    ['group:12', 0],
  ]) {
    assert.equal(
      (await h.message('export', { action: 'file', rootId: 's', owner, approvedImages })).type,
      'export-error',
    );
  }
  assert.equal(h.calls.length, 0);
});
test('both editable Figma samples export offline with unique stable IDs', async () => {
  const h = harness();
  await h.open();
  for (const key of ['shop', 'quests']) {
    await h.message('sample', { key });
    const { hierarchy, counts } = h.last('screen');
    assert.equal(counts.images, 0);
    assert(counts.editable > 25);
    const result = await h.message('export', { action: 'copy', rootId: hierarchy.id });
    const nodes = [];
    function visit(n) {
      nodes.push(n);
      n.children.forEach(visit);
    }
    visit(JSON.parse(result.json).root);
    assert.equal(new Set(nodes.map((n) => n.id)).size, nodes.length);
    assert(nodes.some((n) => n.robloxClass === 'TextButton'));
    assert.equal(h.calls.length, 0);
  }
});
async function sampleTrial() {
  const h = harness();
  await h.open();
  await h.message('sample', { key: 'shop' });
  const shop = h.page.children[0];
  const tonic = shop.children.find((n) => n.name === 'Speed tonic');
  const caption = shop.children.find((n) => n.name === 'Caption');
  const buy = tonic.children.find((n) => n.name === 'Buy');
  const price = buy.children[0];
  const first = () => h.message('export', { rootId: shop.id, action: 'copy' });
  const revise = async (fields) => {
    const start = h.messages.length;
    await h.message('revise-sample', { rootId: shop.id, confirmed: true, ...fields });
    return h.messages.slice(start).find((m) => m.type === 'sample-revised' || m.type === 'error');
  };
  return { h, shop, tonic, caption, buy, price, first, revise };
}
test('a confirmed shop revision updates four original layers in one undo step without sending anything', async () => {
  const { h, shop, first, revise } = await sampleTrial();
  let boundaries = 0;
  h.figma.commitUndo = () => boundaries++;
  assert.equal((await revise()).type, 'error');
  const start = await first();
  assert.equal(start.revisionRoot, shop.id);
  assert.equal((await revise({ confirmed: false })).type, 'error');
  assert.equal((await revise({ rootId: 'other' })).type, 'error');
  assert.equal(boundaries, 0);
  await revise();
  assert(h.last('sample-revised'));
  assert.equal(boundaries, 2);
  const second = await first();
  assert.equal(second.revisionRoot, undefined);
  const original = JSON.parse(start.json),
    updated = JSON.parse(second.json);
  assert.equal(original.documentId, updated.documentId);
  const edits = [];
  function compare(a, b) {
    const { children: before, ...left } = a;
    const { children: after, ...right } = b;
    assert.equal(a.id, b.id);
    assert.equal(before.length, after.length);
    for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
      if (JSON.stringify(left[key]) !== JSON.stringify(right[key])) edits.push(a.name + '.' + key);
    }
    before.forEach((node, i) => compare(node, after[i]));
  }
  compare(original.root, updated.root);
  assert.deepEqual(edits.sort(), [
    'Buy.fills',
    'Caption.characters',
    'Category.textColor',
    'Price.characters',
  ]);
  assert.equal((await revise()).type, 'error');
  assert.equal(h.calls.length, 0);
});
test('changing, removing, styling, locking or moving a target cancels the entire guided edit', async () => {
  for (const modify of [
    ({ price }) => {
      price.characters = 'Gift';
    },
    ({ price }) => price.remove(),
    ({ buy }) => {
      buy.fillStyleId = 'local';
    },
    ({ buy }) => {
      buy.fills = [];
    },
    ({ tonic }) => {
      tonic.locked = true;
    },
    ({ shop, price }) => shop.appendChild(price),
    ({ h, price }) => {
      h.figma.loadFontAsync = async () => {
        price.characters = 'After click';
      };
    },
    ({ h }) => {
      h.figma.loadFontAsync = async () => {
        h.figma.currentPage = layer('other', 'Other page');
      };
    },
  ]) {
    const t = await sampleTrial();
    assert.equal((await t.first()).revisionRoot, t.shop.id);
    modify(t);
    await t.revise();
    assert.match(t.h.last('error').message, /sample changed/);
    assert.equal(t.caption.characters, 'Fresh picks for your next run');
    assert.notEqual(t.price.characters, '325');
    assert.equal(t.h.last('sample-revised'), undefined);
  }
});
test('revision is never offered for an arbitrary shop, an old shop, quests or a package', async () => {
  const { h, shop, first, revise } = await sampleTrial();
  assert.equal((await h.message('export', { rootId: shop.id, action: 'zip' })).revisionRoot, undefined);
  assert.equal((await revise()).type, 'error');
  await first();
  await h.message('sample', { key: 'quests' });
  const quest = h.page.children[1];
  assert.equal((await h.message('export', { rootId: quest.id, action: 'file' })).revisionRoot, undefined);
  h.select(shop);
  await h.message('pin', { id: shop.id });
  assert.equal((await first()).revisionRoot, undefined);
  assert.equal((await revise()).type, 'error');
  const other = harness();
  await other.open(shop);
  assert.equal((await other.message('export', { rootId: shop.id, action: 'copy' })).revisionRoot, undefined);
  await other.message('revise-sample', { rootId: shop.id, confirmed: true });
  assert.equal(other.last('error').action, 'revise-sample');
});
test('a rejected sample setter restores any earlier changes', async () => {
  const { h, caption, buy, price, first, revise } = await sampleTrial();
  const initial = buy.fills;
  await first();
  Object.defineProperty(price, 'characters', {
    get: () => '400',
    set: () => {
      throw new Error('Read only');
    },
  });
  await revise();
  assert.match(h.last('error').message, /original values were restored/);
  assert.equal(caption.characters, 'Fresh picks for your next run');
  assert.deepEqual(buy.fills, initial);
});
test('pair, send, disconnect without credentials or access to the receiver', async () => {
  const h = harness();
  await h.open(layer('s', 'Menu'));
  const options = { action: 'send', rootId: 's' };
  assert.equal((await h.message('export', options)).type, 'export-error');
  await h.message('pair', { code: 'XXXXX-XXXXX' });
  const sent = await h.message('export', options);
  assert.equal(sent.action, 'send');
  assert.equal(sent.json, undefined);
  assert.equal(JSON.parse(h.calls.at(-1).body).layout.root.name, 'Menu');
  await h.message('leave');
  assert.equal((await h.message('export', options)).type, 'export-error');
  assert(!JSON.stringify(h.messages).includes('one-time'));
});
test('browser sign-in is session-only, switches owner and recovers from expired token', async () => {
  const h = harness({
    setTimeout: (fn, ms) => setTimeout(fn, ms === 2000 ? 0 : ms),
    fetch: async (url) => {
      const answer = url.endsWith('health')
        ? { imageVerification: true, pngLimit: 1000 }
        : url.endsWith('start')
          ? { url: 'https://apis.roblox.com/oauth/v1/authorize?test', ticket: 'fixture' }
          : url.endsWith('poll')
            ? { userId: '12', name: 'Test', accessToken: 'test-bearer', expiresAt: Date.now() + 60000 }
            : null;
      return answer
        ? { ok: true, json: async () => answer }
        : { ok: false, status: 401, json: async () => ({ error: 'Reconnect.' }) };
    },
  });
  await h.open(layer('s', 'Menu', 'FRAME', [imageNode('x', 'Icon', 1)]));
  await h.message('login');
  assert.equal(h.urls.length, 1);
  assert.equal(h.last('connection').account.name, 'Test');
  await h.message('change-owner', { kind: 'group', id: '100' });
  await h.confirmedExport({ action: 'file', rootId: 's', owner: 'group:100', approvedImages: 1 });
  assert.equal(h.uploads[0].headers.Authorization, 'Bearer test-bearer');
  assert.equal(h.last('connection').account, null);
  assert.equal(h.data.size, 0);
  assert(!JSON.stringify(h.messages).includes('test-bearer'));
});
