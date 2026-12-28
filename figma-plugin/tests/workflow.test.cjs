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
  const exported = await h.message('export', { action: 'zip', rootId: 'a' });
  const result = JSON.parse(exported.json);
  assert.equal(result.root.name, 'Shop');
  assert.equal(result.root.children[0].name, 'Order Button');
  assert.equal(result.root.children[0].robloxClass, 'TextButton');
  await h.message('metadata', { id: 'b', field: 'reset' });
  assert.equal(buy.name, 'Buy #2');
  assert.equal(h.last('screen').hierarchy.children[0].output, 'Buy #2');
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
      const answer = url.endsWith('start')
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
  await h.message('export', { action: 'file', rootId: 's', owner: 'group:100', approvedImages: 1 });
  assert.equal(h.uploads[0].headers.Authorization, 'Bearer test-bearer');
  assert.equal(h.last('connection').account, null);
  assert.equal(h.data.size, 0);
  assert(!JSON.stringify(h.messages).includes('test-bearer'));
});
