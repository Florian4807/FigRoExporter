import { createServer } from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import assert from 'node:assert/strict';
import { createService } from '../backend/src/service.mjs';
import { config } from '../scripts/config.mjs';
import fake from '../figma-plugin/tests/harness.cjs';

// Only the upstream asset service is simulated. Connect still receives the
// exporter's bytes, validates them and constructs the Roblox multipart request.
const attempts = [];
function icon(id, marker) {
  const node = fake.imageNode(id, 'Icon');
  node.marker = marker;
  node.exportAsync = async () => Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, node.marker);
  return node;
}
const app = createService({
  env: {},
  config: { ...config, local: true },
  request: async (url, { body }) => {
    if (!body) {
      const assetId = url.split('/').at(-1);
      assert(attempts.includes(Number(assetId)));
      return Response.json({
        assetId,
        assetType: 'Image',
        creationContext: { creator: Number(assetId) > 200 ? { groupId: '11' } : { userId: '11' } },
        moderationResult: { moderationState: 'Approved' },
      });
    }
    assert.equal(url, 'https://apis.roblox.com/assets/v1/assets');
    const { creator } = JSON.parse(body.get('request')).creationContext;
    const marker = new Uint8Array(await body.get('fileContent').arrayBuffer()).at(-1);
    const owner = creator.userId === '11' ? 100 : creator.groupId === '11' ? 200 : 0;
    assert(owner);
    const id = owner + marker;
    // The reversed inventory starts with 204. Let the first owner check pass
    // and rate-limit the second image, so the retry must reuse 204.
    const fail = id === 203 && !attempts.includes(id);
    attempts.push(id);
    return fail ? new Response(null, { status: 429 }) : Response.json({ assetId: String(id) });
  },
});
const server = createServer(app).listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
const h = fake.harness({ fetch: (url, options) => fetch(origin + new URL(url).pathname, options) });
await h.open();
await h.message('sample', { key: 'shop' });
const shop = h.page.children[0];
const find = (n, name) => n.children.find((c) => c.name === name);
const buy = find(find(shop, 'Speed tonic'), 'Buy');
const art = icon('5:1', 1);
const cards = Array.from({ length: 30 }, (_, i) =>
  fake.layer('6:' + i, 'Card' + i, 'FRAME', [icon('7:' + i, 3 + (i % 2))]),
);
const inventory = fake.layer('6:100', 'Inventory', 'FRAME', cards);
const send = (root, approvedImages, owner = 'user:11') =>
  h.confirmedExport({ action: 'send', rootId: root.id, approvedImages, owner });
const child = spawn(process.env.LUNE_BIN || 'lune', ['run', 'roblox-plugin/tests/receive.luau'], {
  env: { ...process.env, FIGRO_TEST_ORIGIN: origin },
  stdio: ['ignore', 'pipe', 'inherit'],
  windowsHide: true,
  timeout: 20000,
});
try {
  const exit = once(child, 'exit');
  let applied = false;
  for await (const line of createInterface({ input: child.stdout })) {
    let result;
    if (line.startsWith('PAIR ')) {
      await h.message('pair', { code: line.slice(5) });
      assert(h.last('link').pairedUntil > Date.now());
      result = await send(shop, 0);
    } else if (line === 'REVISION') {
      const tracking = h.last('export-complete').tracking;
      assert.deepEqual(Object.keys(tracking).sort(), ['id', 'until']);
      for (let n = 0; n < 15; n++) {
        await h.message('check-delivery', { id: tracking.id });
        if (h.last('delivery')?.status === 'applied') break;
        await new Promise((resolve) => setTimeout(resolve, 65));
      }
      assert.equal(h.last('delivery').status, 'applied');
      assert(
        !JSON.stringify(h.messages).includes(
          JSON.parse(h.calls.find((c) => c.route === 'link/status').body).receipt,
        ),
      );
      assert.equal(h.uploads.length, 0);
      await h.message('use-key', { kind: 'user', id: '11', key: 'fake-key' });
      buy.appendChild(art);
      buy.name = 'Purchase';
      find(buy, 'Price').characters = '325';
      find(shop, 'Caption').characters = 'Changed in Figma';
      await h.message('inspect', { id: buy.id });
      result = await send(shop, 1);
    } else if (line === 'ARTWORK') {
      art.marker = 2;
      art.x = 40;
      find(buy, 'Price').characters = '300';
      // A sibling that cannot render must not block a selected update.
      shop.appendChild(fake.imageNode('does-not-render', 'Unrelated', null));
      result = await h.confirmedExport({
        action: 'send',
        rootId: shop.id,
        approvedImages: 1,
        owner: 'user:11',
        selection: [buy.id],
      });
      assert.equal(result.selectionCount, 1, result.message);
      assert.equal(result.totalCount, 1);
    } else if (line === 'INVENTORY') {
      h.page.appendChild(inventory);
      h.select(inventory);
      await h.message('pin', { id: inventory.id });
      result = await send(inventory, 30);
      assert.equal(result.uploaded, 2);
    } else if (line === 'REORDER') {
      cards[0].remove();
      inventory.children.reverse();
      result = await send(inventory, 29);
      assert.equal(result.uploaded, 0);
    } else if (line === 'OWNER') {
      await h.message('use-key', { kind: 'group', id: '11', key: 'fake-key' });
      const failed = await send(inventory, 29, 'group:11');
      assert.equal(failed.type, 'export-error');
      assert.equal(failed.image.reason, 'rate');
      assert.deepEqual(attempts.slice(-2), [204, 203]);
      assert(h.messages.some((m) => m.type === 'asset' && m.state === 'Failed'));
      assert.equal(h.calls.filter((c) => c.route === 'link/send').length, 5);
      result = await send(inventory, 29, 'group:11');
      assert.equal(result.uploaded, 1);
    } else if (line === 'APPLIED') {
      applied = true;
      continue;
    } else {
      if (line) console.log(line);
      continue;
    }
    assert.equal(result.type, 'export-complete', result.message);
  }
  assert.equal((await exit)[0], 0);
  assert(applied);
  assert.deepEqual(attempts.sort(), [101, 102, 103, 104, 203, 203, 204]);
  console.log(
    'Transfers passed with local edits, changed art, inventory reorder and owner switch after retry.',
  );
} finally {
  if (child.exitCode === null) child.kill();
  server.close();
  server.closeAllConnections();
  app.close();
}
