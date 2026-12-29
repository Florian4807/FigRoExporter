const test = require('node:test');
const assert = require('node:assert/strict');
const { harness, layer, imageNode } = require('./harness.cjs');
const reply = (content) => ({ ok: true, status: 200, json: async () => content });
const cache = 'figro.uploads.v2';
async function batch(n, { hook, timers, data } = {}) {
  let serial = 0;
  const h = harness({
    setTimeout: timers,
    fetch: async (url, opts) => {
      const route = url.split('/v2/')[1];
      const id = route === 'assets/upload' ? String(101 + serial++) : '';
      if (hook) {
        const result = await hook(route, id);
        if (result) return result;
      }
      if (route === 'link/connect') return reply({ sender: 'session', expiresIn: 1800 });
      if (route === 'link/send') return reply({ sent: true });
      if (route === 'health') return reply({ oauth: false, imageVerification: true, pngLimit: 100000 });
      if (route === 'assets/upload') return reply({ assetId: id });
      if (route === 'assets/status') return reply({ assetId: '998' });
      if (route === 'assets/inspect') return reply({ ...JSON.parse(opts.body), moderation: 'approved' });
      throw Error('Unplanned request');
    },
  });
  const root = layer(
    'root',
    'Screen',
    'FRAME',
    Array.from({ length: n }, (_, i) => imageNode('i-' + i, 'Icon ' + i, i)),
  );
  if (data) h.data.set(cache, data);
  await h.open(root);
  await h.message('use-key', { id: '11', kind: 'user', key: 'fixture' });
  await h.message('pair', { code: 'ABCDE' });
  const fields = { action: 'send', owner: 'user:11', rootId: 'root', approvedImages: n };
  return {
    ...h,
    root,
    prepare: async () => {
      const result = await h.message('review-upload', fields);
      assert.equal(result.type, 'upload-review');
      return (runId = 1) => h.message('export', { ...fields, runId, reviewId: result.reviewId });
    },
    stop: (runId = 1) => h.message('stop-export', { runId }),
    checkpoints: () => Object.values(h.data.get(cache) || {}).sort(),
    delivered: () => h.calls.filter((r) => r.route === 'link/send').length,
  };
}
function gate() {
  const start = Promise.withResolvers(),
    resume = Promise.withResolvers();
  return {
    started: start.promise,
    release: resume.resolve,
    enter: () => {
      start.resolve();
      return resume.promise;
    },
  };
}

test('stop during ZIP rendering does not start another layer or create a document link', async () => {
  const h = await batch(4);
  const wait = gate();
  let count = 0;
  for (const item of h.root.children)
    item.exportAsync = async () => {
      count++;
      await wait.enter();
      return Uint8Array.of(4);
    };
  const job = h.message('export', { action: 'zip', rootId: 'root', runId: 9 });
  await wait.started;
  await h.stop(9);
  wait.release();
  const done = await job;
  assert.equal(done.type, 'export-stopped');
  assert.equal(done.requests, 0);
  assert.equal(count, 1);
  assert.equal(h.uploads.length, 0);
  assert(!h.figma.root.getPluginData('figroDocumentId'));
  assert(!h.last('export-complete'));
});

test('stop while saving the first checkpoint clears it before the POST', async () => {
  const h = await batch(2);
  const start = await h.prepare();
  const wait = gate();
  const put = h.figma.clientStorage.setAsync;
  h.figma.clientStorage.setAsync = async (key, value) => {
    await put(key, value);
    await wait.enter();
  };
  const job = start();
  await wait.started;
  await h.stop();
  wait.release();
  assert.equal((await job).type, 'export-stopped');
  assert.deepEqual(h.checkpoints(), []);
  assert.equal(h.uploads.length, 0);
  assert.equal(h.delivered(), 0);
  assert.equal((await (await h.prepare())(2)).type, 'export-complete');
  assert.equal(h.uploads.length, 2);
});

test('stop waits for a creation receipt and resumes it after reopening without another write', async () => {
  const wait = gate();
  const h = await batch(1, { hook: (route) => (route === 'assets/upload' ? wait.enter() : undefined) });
  const job = (await h.prepare())();
  await wait.started;
  await h.stop();
  assert(!h.last('export-stopped'));
  wait.release(reply({ assetId: '401' }));
  const done = await job;
  assert.equal(done.type, 'export-stopped');
  assert.equal(done.requests, 1);
  assert.deepEqual(h.checkpoints(), ['verify:401']);
  assert.equal(h.delivered(), 0);
  assert(!h.calls.some((c) => c.route === 'assets/inspect'));
  const other = await batch(1, { data: h.data.get(cache) });
  assert.equal((await (await other.prepare())(2)).type, 'export-complete');
  assert.equal(other.uploads.length, 0);
  assert.equal(other.delivered(), 1);
  assert.deepEqual(other.checkpoints(), ['rbxassetid://401']);
});

test('stopping parallel uploads saves each receipt and leaves unstarted work for later', async () => {
  const waiting = [gate(), gate(), gate()];
  const h = await batch(7, {
    hook: (route, id) => (route === 'assets/upload' ? waiting[+id - 102]?.enter() : undefined),
  });
  const job = (await h.prepare())();
  await Promise.all(waiting.map((g) => g.started));
  await h.stop();
  for (const g of waiting.reverse()) g.release();
  const result = await job;
  assert.equal(result.type, 'export-stopped');
  assert.equal(result.requests, 4);
  assert.equal(h.delivered(), 0);
  assert.deepEqual(h.checkpoints(), ['rbxassetid://101', 'verify:102', 'verify:103', 'verify:104']);
  assert.equal((await (await h.prepare())(2)).type, 'export-complete');
  assert.equal(h.uploads.length, 7);
  assert.equal(h.delivered(), 1);
  assert.equal(new Set(h.checkpoints()).size, 7);
});
test('a stop interrupts a polling delay immediately and retains the operation', async () => {
  const entered = Promise.withResolvers();
  const h = await batch(1, {
    hook: (route) => (route === 'assets/upload' ? reply({ operation: 'operations/start' }) : undefined),
    timers: (fn, ms) => {
      if (ms === 1000) entered.resolve();
      return setTimeout(fn, ms === 1000 ? 30000 : ms);
    },
  });
  const job = (await h.prepare())();
  await entered.promise;
  await h.stop();
  assert.equal((await job).type, 'export-stopped');
  assert.deepEqual(h.checkpoints(), ['operations/start']);
  assert(!h.calls.some((c) => c.route === 'assets/status'));
  assert.equal(h.delivered(), 0);
});
test('a late stop cannot interrupt a different export or mislabel an already sent layout', async () => {
  const first = gate(),
    sending = gate();
  const h = await batch(1, {
    hook: (route) =>
      route === 'assets/upload' ? first.enter() : route === 'link/send' ? sending.enter() : undefined,
  });
  const job = (await h.prepare())(3);
  await first.started;
  await h.stop(2);
  await h.stop('3');
  first.release();
  await sending.started;
  await h.stop(3);
  sending.release();
  assert.equal((await job).type, 'export-complete');
  assert.equal(h.delivered(), 1);
  assert(!h.last('export-stopped'));
});
test('a missing source or page change stops the batch before delivery', async () => {
  for (const change of ['page', 'removed']) {
    const wait = gate();
    const h = await batch(2, { hook: (route) => (route === 'assets/upload' ? wait.enter() : undefined) });
    const job = (await h.prepare())();
    await wait.started;
    if (change === 'page') h.figma.currentPage = layer('new', 'Other');
    else h.root.remove();
    wait.release();
    await job;
    assert.equal(h.last('export-stopped').reason, 'source');
    assert.equal(h.uploads.length, 1);
    assert.equal(h.delivered(), 0);
  }
});
test('a stalled creation body times out as uncertain and a stop cannot erase that warning', async () => {
  const wait = gate();
  const h = await batch(1, {
    hook: (route) => (route === 'assets/upload' ? { ok: true, status: 200, json: wait.enter } : undefined),
    timers: (fn, ms) => setTimeout(fn, ms === 55000 ? 40 : ms),
  });
  const job = (await h.prepare())();
  await wait.started;
  await h.stop();
  const result = await job;
  assert.equal(result.type, 'export-error');
  assert.equal(result.image.reason, 'unknown');
  assert.deepEqual(h.checkpoints(), ['sending']);
  assert.equal(h.delivered(), 0);
  assert.equal((await (await h.prepare())(2)).image.reason, 'unknown');
  assert.equal(h.uploads.length, 1);
});
