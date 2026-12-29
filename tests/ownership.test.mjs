import test from 'node:test';
import assert from 'node:assert/strict';
import fake from '../figma-plugin/tests/harness.cjs';
import { config } from '../scripts/config.mjs';
import { startFixture, fixtureId } from './owner-fixture.mjs';

test('a paired importer gets nothing until the authorized owner supplies approved artwork', async (t) => {
  const service = await startFixture();
  const { counters } = service;
  t.after(service.close);
  const plugin = () => fake.harness({ fetch: service.fetch });
  const post = async (route, data) => {
    const res = await service.fetch(config.origin + '/v2/link/' + route, {
      method: 'POST',
      headers: { 'X-FigRo-Protocol': '2', 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    assert.equal(res.status, 200);
    return res.json();
  };
  let pixels = 1;
  const art = fake.imageNode('2:1', 'Badge');
  art.exportAsync = async () => Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, pixels);
  const root = fake.layer('2:0', 'Screen', 'FRAME', [art]);
  let h = plugin();
  const connect = async () => {
    const { receiver, code } = await post('start', {});
    await h.open(root);
    await h.message('pair', { code });
    return receiver;
  };
  let receiver = await connect();
  const choose = (key) => h.message('use-key', { kind: 'group', id: fixtureId, key });
  const send = () =>
    h.message('export', { rootId: root.id, action: 'send', owner: 'group:' + fixtureId, approvedImages: 1 });
  const blocked = async (message, state) => {
    const result = await send();
    assert.equal(result.type, 'export-error');
    assert.match(result.message, message);
    assert.equal(h.last('asset').state, state);
    assert.equal((await post('receive', { receiver })).layout, null);
    assert(!h.calls.some((v) => v.route === 'link/send'));
    assert.doesNotMatch(JSON.stringify(h.messages), /fixture-(?:read|write|both)|fixture upstream detail/);
  };
  await choose('fixture-read');
  await blocked(/denied upload access/i, 'Failed');
  assert.equal(counters.created, 0);
  await choose('fixture-write');
  await blocked(/denied image verification/i, 'Failed');
  assert.equal(counters.created, 1);
  await choose('fixture-both');
  await blocked(/Moderation pending/, 'Pending');
  await h.message('leave');
  const old = h;
  h = plugin();
  for (const [k, v] of old.data) h.data.set(k, v);
  receiver = await connect();
  await choose('fixture-both');
  await blocked(/Roblox rejected/, 'Rejected');
  await blocked(/Roblox rejected/, 'Rejected');
  assert.equal(h.uploads.length, 0);
  assert.equal((await h.message('export', { rootId: root.id, action: 'zip' })).type, 'export-complete');
  pixels++;
  assert.equal((await send()).type, 'export-complete');
  const delivered = await post('receive', { receiver });
  assert.equal(delivered.layout.root.children[0].assetId, 'rbxassetid://99000000000000000002');
  assert.equal((await post('receive', { receiver })).layout, null);
  assert.deepEqual(counters, { deniedWrites: 1, created: 2, inspections: 4, deniedReads: 1 });
});
