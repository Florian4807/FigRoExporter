const test = require('node:test');
const assert = require('node:assert/strict');
const { harness, imageNode, layer } = require('./harness.cjs');

const CACHE = 'figro.uploads.v2';
const owner = { kind: 'group', id: '41', key: 'demo-access' };
const inspected = (moderation, assetId = '731') => ({ assetId, moderation });

async function scenario(...steps) {
  const badge = imageNode('b', 'Quest badge', 5);
  const root = layer('root', 'Quests', 'FRAME', [badge]);
  const h = harness({
    fetch: async (url) => {
      if (url.endsWith('/health')) return Response.json({ imageVerification: true, pngLimit: 100000 });
      const step = steps.shift();
      if (step === 'timeout') throw Error('Network interruption');
      if (!step) return Response.json({ error: 'Unexpected call' }, { status: 400 });
      if (typeof step === 'number') return Response.json({ error: 'Permission required' }, { status: step });
      return Response.json(step);
    },
  });
  await h.open(root);
  await h.message('use-key', owner);
  const send = () =>
    h.message('export', {
      action: 'copy',
      rootId: root.id,
      owner: 'group:41',
      approvedImages: root.children.length,
    });
  const recover = (ticket, action, extra) => h.message('resolve-image', { ticket, action, ...extra });
  return { ...h, root, badge, send, recover, record: () => h.data.get(CACHE) };
}

test('rechecking moderation never posts, downloads or sends a layout, even when more art is waiting', async () => {
  const h = await scenario(
    { assetId: '731' },
    inspected('pending'),
    inspected('pending'),
    inspected('approved'),
    { assetId: '732' },
    inspected('approved', '732'),
  );
  h.root.appendChild(imageNode('c', 'Second reward', 8));
  const pending = await h.send();
  assert.equal(pending.image.mode, 'check');
  assert.equal(pending.image.id, 'b');
  assert.equal(h.uploads.length, 1);
  const again = await h.recover(pending.image.ticket, 'check');
  assert.equal(again.image.reason, 'pending');
  assert.notEqual(pending.image.ticket, again.image.ticket);
  const ready = await h.recover(again.image.ticket, 'check');
  assert.equal(ready.type, 'image-resolved');
  assert.deepEqual(
    h.calls.map((c) => c.route),
    ['health', 'assets/upload', 'assets/inspect', 'assets/inspect', 'assets/inspect'],
  );
  assert(!h.last('export-complete'));
  assert.equal((await h.send()).type, 'export-complete');
  assert.equal(h.uploads.length, 2);
});

test('denied verification and rejected art prevent new artwork from uploading on retry', async () => {
  const h = await scenario({ assetId: '731' }, 403, inspected('rejected'));
  const first = await h.send();
  assert.equal(first.image.reason, 'read');
  h.root.children.unshift(imageNode('c', 'New artwork', 8));
  const next = await h.send();
  assert.equal(next.image.reason, 'rejected');
  assert.equal(next.image.id, 'b');
  assert.equal(next.image.ticket, undefined);
  assert.equal(h.uploads.length, 1);
  assert.deepEqual(Object.values(h.record()), ['verify:731']);
});

test('a denied owner submits only one image, with a specific action and no sticky write marker', async () => {
  const h = await scenario(403);
  for (let i = 10; i < 18; i++) h.root.appendChild(imageNode('a' + i, 'Coin', i));
  const error = await h.send();
  assert.equal(error.image.reason, 'write');
  assert(!error.image.ticket);
  assert.equal(h.uploads.length, 1);
  assert.equal(h.record(), undefined);
});

test('a lost response can be matched to a verified image, without bypassing failed checks', async () => {
  const h = await scenario('timeout', 409, inspected('rejected'), inspected('approved'));
  const options = { assetId: '731', confirmed: true };
  let response = await h.send();
  for (const _ of [1, 2]) {
    assert.equal(response.image.mode, 'resolve');
    response = await h.recover(response.image.ticket, 'match', options);
    assert.equal(response.type, 'export-error');
    assert.deepEqual(Object.values(h.record()), ['sending']);
  }
  const matched = await h.recover(response.image.ticket, 'match', options);
  assert.equal(matched.type, 'image-resolved');
  assert.equal(h.last('asset').state, 'Approved');
  assert.deepEqual(Object.values(h.record()), ['rbxassetid://731']);
  assert.equal(JSON.parse((await h.send()).json).root.children[0].assetId, 'rbxassetid://731');
  assert.equal(h.uploads.length, 1);
  assert.doesNotMatch(JSON.stringify(h.messages), /demo-access|[a-f0-9]{64}/);
});

test('explicit release only forgets one ambiguous result and never retries by itself', async () => {
  const h = await scenario('timeout', { assetId: '731' }, inspected('approved'));
  const prior = { ['group:41:' + '1'.repeat(64)]: 'verify:18', ['user:41:' + '2'.repeat(64)]: 'sending' };
  h.data.set(CACHE, { ...prior });
  const { image } = await h.send();
  assert.equal(image.mode, 'resolve');
  const release = () => h.recover(image.ticket, 'release', { confirmed: true });
  assert.equal((await release()).type, 'image-resolved');
  assert.deepEqual(Object.entries(h.record()), Object.entries(prior));
  assert.equal((await release()).type, 'export-error');
  assert.equal(h.uploads.length, 1);
  assert.equal((await h.send()).type, 'export-complete');
  assert.equal(h.uploads.length, 2);
});

test('resolution requires the matching owner, layer, content, document, checkpoint and confirmation', async () => {
  for (const change of [
    'owner',
    'layer',
    'bytes',
    'history',
    'document',
    'missing consent',
    'wrong ticket',
    'wrong action',
    'wrong ID',
    'replaced key',
    'removed',
    'login',
  ]) {
    const h = await scenario('timeout');
    const { image } = await h.send();
    const original = h.record();
    const key = Object.keys(original)[0];
    if (change === 'owner') await h.message('use-key', { ...owner, id: '19' });
    if (change === 'layer') h.root.children[0] = imageNode('replacement', 'Quest badge', 5);
    if (change === 'bytes') h.badge.exportAsync = async () => Uint8Array.of(88);
    if (change === 'history') h.data.set(CACHE, { [key]: 'verify:940' });
    if (change === 'document') await h.message('new-document-id', { confirmed: true });
    if (change === 'replaced key') await h.message('use-key', { ...owner, key: 'other-key' });
    if (change === 'removed') h.badge.remove();
    if (change === 'login') await h.message('logout');
    const result = await h.recover(
      change === 'wrong ticket' ? -1 : image.ticket,
      change === 'wrong action' ? 'check' : change === 'wrong ID' ? 'match' : 'release',
      { confirmed: change !== 'missing consent', assetId: '0' },
    );
    assert.equal(result.type, 'export-error', change);
    assert.equal(h.record()[key], change === 'history' ? 'verify:940' : 'sending', change);
    assert.equal(h.calls.length, 2);
  }
});

test('a session cannot reuse an outdated approval after the five minute check window', async () => {
  let time = 100000;
  const h = harness({ now: () => time });
  const badge = imageNode('b', 'Badge', 1);
  await h.open(layer('root', 'Rewards', 'FRAME', [badge]));
  await h.message('use-key', owner);
  const send = () =>
    h.message('export', {
      action: 'copy',
      rootId: 'root',
      owner: 'group:41',
      approvedImages: 1,
    });
  assert.equal((await send()).type, 'export-complete');
  h.service.moderation = 'rejected';
  time += 299999;
  assert.equal((await send()).type, 'export-complete');
  time++;
  assert.equal((await send()).image.reason, 'rejected');
  assert.deepEqual(Object.values(h.data.get(CACHE)), ['verify:101']);
  assert.equal(h.uploads.length, 1);
});

test('damaged storage cannot be mistaken for a fresh upload', async () => {
  for (const bad of ['', false, 0, {}, 'unknown', 'verify:-1', 'rbxassetid://0', 'operations/../other']) {
    const h = await scenario();
    h.data.set(CACHE, { previous: bad });
    assert.match((await h.send()).message, /storage/);
    assert.equal(h.calls.length, 0);
    assert.equal((await h.message('export', { action: 'zip', rootId: 'root' })).type, 'export-complete');
  }
});

test('a moderation marker can never be reset or matched as an uncertain upload', async () => {
  for (const action of ['release', 'match']) {
    const h = await scenario({ assetId: '731' }, inspected('pending'));
    const { image } = await h.send();
    const result = await h.recover(image.ticket, action, { confirmed: true, assetId: '901' });
    assert.equal(result.type, 'export-error');
    assert.deepEqual(Object.values(h.record()), ['verify:731']);
    assert.equal(h.calls.length, 3);
  }
});
