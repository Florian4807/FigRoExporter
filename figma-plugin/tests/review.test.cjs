const test = require('node:test');
const assert = require('node:assert/strict');
const { harness, layer, imageNode } = require('./harness.cjs');

const owner = { kind: 'user', id: '11', key: 'fixture-session' };
const fields = { rootId: 'r', action: 'file', approvedImages: 3, owner: 'user:11' };

async function prepare(options) {
  const h = harness(options);
  const [first, second, third] = [1, 2, 1].map((n, i) => imageNode('b' + i, 'Badge ' + i, n));
  const root = layer('r', 'Design', 'FRAME', [first, second, third]);
  await h.open(root);
  await h.message('use-key', owner);
  const review = () => h.message('review-upload', fields);
  const submit = (result, override) =>
    h.message('export', { ...fields, reviewId: result.reviewId, ...override });
  return { ...h, root, first, second, third, review, submit };
}

test('local review distinguishes unique, duplicate, linked and previously approved images', async () => {
  const h = await prepare();
  const extra = imageNode('linked', 'Saved icon', 3);
  h.root.appendChild(extra);
  await h.message('refresh');
  await h.message('metadata', { id: extra.id, field: 'asset', value: '888' });
  const result = await h.review();
  assert.equal(result.type, 'upload-review');
  assert.equal(result.linked, 1);
  assert.equal(result.rows.length, 2);
  assert.deepEqual(Array.from(result.rows, (item) => item.uses).sort(), [1, 2]);
  assert(result.rows.every((item) => item.state === 'new' && item.size === 1));
  assert.doesNotMatch(JSON.stringify(result), /fixture-session|[a-f0-9]{64}|bytes|operations\//);
  assert.equal(h.calls.length, 0);
  assert.equal(h.data.size, 0);
  assert(!h.figma.root.getPluginData('figroDocumentId'));
  assert.equal((await h.submit(result)).type, 'export-complete');
  assert.equal(h.uploads.length, 2);
  const reused = await h.review();
  assert(reused.rows.every((item) => item.state === 'reuse'));
  const requests = h.calls.length;
  assert.equal((await h.submit(reused)).uploaded, 0);
  assert.equal(h.calls.length, requests);
  await h.message('use-key', { ...owner, key: 'different' });
  const next = await h.review();
  assert(next.rows.every((item) => item.state === 'check'));
  h.first.exportAsync = async () => Uint8Array.of(6, 3);
  const edited = await h.review();
  assert.equal(edited.rows.length, 3);
  assert.equal(edited.rows.find((item) => item.state === 'new').size, 2);
  assert.equal(h.calls.length, requests);
  assert.equal((await h.submit(edited)).uploaded, 1);
  assert.equal(h.uploads.length, 3);
});

test('no implicit approval by image count, stale approval or replay', async () => {
  const h = await prepare();
  assert.equal((await h.message('export', fields)).type, 'export-error');
  const first = await h.review();
  await h.review();
  assert.equal((await h.submit(first)).type, 'export-error');
  const active = await h.review();
  assert.equal((await h.submit(active)).type, 'export-complete');
  assert.equal((await h.submit(active)).type, 'export-error');
  assert.equal(h.uploads.length, 2);
});

test('approval binds the pixels, layout, layers, owner, destination, history and settings', async () => {
  for (const change of [
    'pixels',
    'rename',
    'shape',
    'identity',
    'destination',
    'settings',
    'owner',
    'key',
    'document',
    'expiry',
    'cancel',
    'history',
  ]) {
    let time = Date.now();
    const h = await prepare({ now: () => time });
    const prompt = await h.review();
    const override = {};
    if (change === 'pixels') h.second.exportAsync = async () => Uint8Array.of(9);
    if (change === 'rename') h.first.name = 'Edited';
    if (change === 'shape') h.root.width++;
    if (change === 'identity') h.root.children[1] = imageNode('c', h.second.name, 2);
    if (change === 'destination') override.action = 'copy';
    if (change === 'settings') override.positionMode = 'offset';
    if (change === 'owner') await h.message('use-key', { ...owner, kind: 'group' });
    if (change === 'key') await h.message('use-key', { ...owner, key: 'other' });
    if (change === 'document') await h.message('new-document-id', { confirmed: true });
    if (change === 'expiry') time += 300001;
    if (change === 'cancel') await h.message('discard-review');
    if (change === 'history') {
      const hash = require('node:crypto').createHash('sha256').update(Uint8Array.of(1)).digest('hex');
      h.data.set('figro.uploads.v2', { ['user:11:' + hash]: 'sending' });
    }
    const result = await h.submit(prompt, override);
    assert.equal(result.type, 'export-error', change);
    assert.equal(h.calls.length, 0, change);
    assert(!h.last('export-complete'), change);
  }
});

test('cancelling a review stops rendering before the next image and leaves storage untouched', async () => {
  const h = await prepare();
  const held = Promise.withResolvers();
  const started = Promise.withResolvers();
  let calls = 0;
  for (const item of h.root.children)
    item.exportAsync = async () => {
      calls++;
      started.resolve();
      return held.promise;
    };
  const check = h.review();
  await started.promise;
  await h.message('discard-review');
  held.resolve(Uint8Array.of(22));
  assert.equal((await check).type, 'review-cancelled');
  assert.equal(calls, 1);
  assert.equal(h.calls.length, 0);
  assert.equal(h.data.size, 0);
  assert(!h.last('upload-review'));
  assert.equal((await h.message('export', { action: 'zip', rootId: h.root.id })).type, 'export-complete');
});
