const test = require('node:test');
const assert = require('node:assert/strict');
const { harness, layer } = require('./harness.cjs');

test('only the latest transfer can update Figma and a failed check cannot resend the layout', async () => {
  let next;
  const response = (data, status = 200) => ({ ok: status === 200, status, json: async () => data });
  const ticket = 'q'.repeat(43);
  const sender = 's'.repeat(43);
  const h = harness({
    fetch: async (url) => {
      if (url.endsWith('/link/connect')) return response({ sender, expiresIn: 1800 });
      if (url.endsWith('/link/send')) return response({ receipt: ticket, sent: true, expiresIn: 300 });
      if (url.endsWith('/link/status')) return next();
      throw Error('unexpected request');
    },
  });
  const root = layer('1:4', 'Shop');
  await h.open(root);
  await h.message('pair', { code: 'ABCD234567' });
  const send = async () => (await h.message('export', { action: 'send', rootId: root.id })).tracking.id;
  const first = await send();
  let resume;
  next = () => new Promise((r) => (resume = r));
  const old = h.message('check-delivery', { id: first });
  const id = await send();
  resume(response({ state: 'applied' }));
  await old;
  assert(!h.last('delivery'));
  assert.notEqual(first, id);
  for (const [reply, status] of [
    [
      () => {
        throw Error('offline');
      },
      'unavailable',
    ],
    [() => response({ state: 'arbitrary server data' }), 'unavailable'],
    [() => response({ state: 'review' }), 'review'],
    [() => response({}, 404), 'expired'],
  ]) {
    next = reply;
    await h.message('check-delivery', { id });
    assert.equal(h.last('delivery').status, status);
    assert(h.last('link').pairedUntil > 0);
  }
  const current = await send();
  next = () => response({}, 410);
  await h.message('check-delivery', { id: current });
  assert.equal(h.last('delivery').status, 'ended');
  assert.equal(h.last('link').pairedUntil, 0);
  assert.equal(h.calls.filter((x) => x.route === 'link/send').length, 3);
  for (const value of [ticket, sender, 'arbitrary server data'])
    assert(!JSON.stringify(h.messages).includes(value));
});
