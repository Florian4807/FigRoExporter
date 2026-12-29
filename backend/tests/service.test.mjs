import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { config } from '../../scripts/config.mjs';
import { createService } from '../src/service.mjs';
import { memoryStore, redisStore } from '../src/store.mjs';

const sample = {
  figmaVersion: '2.0',
  documentId: 'test-document',
  root: { id: '1:1', name: 'Shop', width: 320, height: 400, children: [] },
};
const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

async function helper(t, options = {}) {
  let time = Date.now();
  const now = () => time;
  const app = createService({
    now,
    request: async () => {
      throw Error('Unmocked network request');
    },
    config: { ...config, local: true },
    env: {},
    ...options,
  });
  const server = createServer(app).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
    app.close();
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  async function call(route, body = {}, expected = 200, headers = {}) {
    const raw = Buffer.isBuffer(body);
    const res = await fetch(origin + '/v2/' + route, {
      method: 'POST',
      headers: {
        'X-FigRo-Protocol': '2',
        'Content-Type': raw ? 'image/png' : 'application/json',
        ...headers,
      },
      body: raw ? body : JSON.stringify(body),
    });
    const result = await res.json();
    assert.equal(res.status, expected, route + ' returned ' + res.status + ' ' + (result.error || ''));
    assert.equal(res.headers.get('cache-control'), 'no-store');
    return result;
  }
  return {
    call,
    origin,
    advance: (ms) => {
      time += ms;
    },
  };
}

test('pair once, send, protect unread screen, receive exactly once and disconnect', async (t) => {
  const { call } = await helper(t);
  const { code, receiver } = await call('link/start');
  assert.match(code, /^[A-Z2-9]{10}$/);
  assert.equal((await call('link/receive', { receiver })).paired, false);
  const { sender } = await call('link/connect', { code: code.toLowerCase() });
  assert.notEqual(sender, receiver);
  await call('link/connect', { code }, 410);
  await call('link/receive', { receiver: sender }, 410);
  await call('link/send', { sender: receiver, layout: sample }, 410);
  await call('link/send', { sender, layout: sample });
  await call('link/send', { sender, layout: sample }, 409);
  const taken = await Promise.all([call('link/receive', { receiver }), call('link/receive', { receiver })]);
  assert.deepEqual(
    taken.filter((m) => m.layout).map((m) => m.layout),
    [sample],
  );
  await call('link/close', { receiver });
  await call('link/send', { sender, layout: sample }, 410);
});

test('delivery receipts are private to one pair, do not consume layouts and expire without extending a session', async (t) => {
  const { call, advance } = await helper(t);
  const { receiver, code } = await call('link/start');
  const { sender } = await call('link/connect', { code });
  const other = await call('link/start');
  const peer = await call('link/connect', { code: other.code });
  const { receipt, expiresIn } = await call('link/send', { sender, layout: sample, track: true });
  const read = () => call('link/status', { sender, receipt });
  const report = (state, expected = 200) => call('link/report', { receiver, receipt, state }, expected);
  assert.equal(expiresIn, 300);
  assert.deepEqual(await read(), { state: 'waiting' });
  await call('link/send', { sender, layout: sample, track: true }, 409);
  await call('link/status', { sender: peer.sender, receipt }, 404);
  await call('link/report', { receiver: other.receiver, receipt, state: 'applied' }, 404);
  await call('link/status', { sender: receiver, receipt }, 410);
  await call('link/report', { receiver: sender, receipt, state: 'applied' }, 410);
  await call('link/status', { sender, receipt: 'bad' }, 400);
  const first = await call('link/receive', { receiver });
  assert.equal(first.receipt, receipt);
  assert.deepEqual(first.layout, sample);
  assert.deepEqual(await read(), { state: 'collected' });
  await report('review');
  assert.deepEqual(await read(), { state: 'review' });
  await report('place name or arbitrary text', 400);
  const second = await call('link/send', { sender, track: true, layout: sample });
  assert.notEqual(second.receipt, receipt);
  await report('applied');
  await report('review');
  await report('dismissed');
  assert.deepEqual(await read(), { state: 'applied' });
  assert.deepEqual(await call('link/status', { sender, receipt: second.receipt }), { state: 'waiting' });
  advance(301000);
  await call('link/status', { sender, receipt }, 404);
  await report('review', 404);
  assert.deepEqual(await call('link/receive', { receiver }), { paired: true, layout: null });
  await call('link/leave', { sender });
  await call('link/status', { sender, receipt: second.receipt }, 410);
});

test('reporting is optional and a failure to record collection never drops a transfer', async (t) => {
  const store = memoryStore();
  const set = store.set;
  store.set = (...args) => {
    if (args[1]?.state === 'collected') throw Error('simulated receipt service outage');
    return set(...args);
  };
  const { call } = await helper(t, { store });
  const { receiver, code } = await call('link/start');
  const { sender } = await call('link/connect', { code });
  const { receipt } = await call('link/send', { sender, layout: sample, track: true });
  assert.deepEqual((await call('link/receive', { receiver })).layout, sample);
  await call('link/report', { receiver, receipt, state: 'dismissed' });
  assert.deepEqual(await call('link/status', { sender, receipt }), { state: 'dismissed' });
  await call('link/close', { receiver });
  await call('link/status', { sender, receipt }, 410);
});

test('pairing, queued layouts and sessions expire independently', async (t) => {
  const { call, advance } = await helper(t);
  const first = await call('link/start');
  advance(301000);
  await call('link/connect', { code: first.code }, 410);
  const { receiver, code } = await call('link/start');
  const { sender } = await call('link/connect', { code });
  await call('link/send', { sender, layout: sample });
  advance(301000);
  assert.deepEqual(await call('link/receive', { receiver }), { paired: true, layout: null });
  advance(1500000);
  await call('link/receive', { receiver }, 410);
  await call('link/send', { sender, layout: sample }, 410);
});

test('direct transfers keep version pins and refuse malformed or ambiguous image references', async (t) => {
  const { call } = await helper(t);
  const { code, receiver } = await call('link/start');
  const { sender } = await call('link/connect', { code });
  const post = (assetId, status) =>
    call(
      'link/send',
      {
        sender,
        layout: { ...sample, root: { ...sample.root, isImage: true, assetId } },
      },
      status,
    );
  for (const invalid of [
    '123',
    'rbxassetid://123?version=1',
    'rbxassetid://123&version=0',
    'rbxassetid://123&version=2&version=4',
    'rbxassetid://123&version=0009',
    'rbxassetid://123456789012345678901',
    ['rbxassetid://123'],
  ])
    await post(invalid, 400);
  const ref = 'rbxassetid://99000000000000000001&version=31';
  await post(ref, 200);
  assert.equal((await call('link/receive', { receiver })).layout.root.assetId, ref);
});

test('selection transfers require complete paths, unique roots and explicit versioning', async (t) => {
  const { call } = await helper(t);
  const { code, receiver } = await call('link/start');
  const { sender } = await call('link/connect', { code });
  const root = { ...sample.root, children: [{ ...sample.root, id: 'child', children: [], sourceOrder: 2 }] };
  const good = { ...sample, root, selection: ['child'], figmaVersion: '2.1-selection' };
  for (const layout of [
    { ...good, figmaVersion: '2.0' },
    { ...good, selection: [] },
    { ...good, selection: ['child', 'child'] },
    { ...good, selection: ['child', 'missing'] },
    { ...good, selection: [root.id] },
    { ...good, root: { ...root, children: [{ ...root.children[0], sourceOrder: 0 }] } },
  ]) {
    await call('link/send', { sender, layout }, 400);
  }
  await call('link/send', { sender, layout: good });
  assert.deepEqual((await call('link/receive', { receiver })).layout, good);
});
test('bad payloads and foreign browser origins are rejected before delivery', async (t) => {
  const { call, origin } = await helper(t);
  const { code } = await call('link/start');
  const { sender } = await call('link/connect', { code });
  for (const layout of [
    null,
    { ...sample, apiKey: 'secret' },
    { ...sample, root: { ...sample.root, isImage: true } },
    { ...sample, root: { ...sample.root, children: [sample.root] } },
  ])
    await call('link/send', { sender, layout }, 400);
  await call(
    'link/send',
    { sender, layout: { ...sample, tooLarge: 'x'.repeat(config.maxLayoutBytes + 1024) } },
    413,
  );
  await call('health', {}, 403, { origin: 'https://elsewhere.example' });
  await call('health', {}, 200, { origin: 'null' });
  assert.equal((await fetch(origin + '/v2/health')).status, 400);
  assert.equal((await call('health')).oauth, false);
  await call('auth/start', {}, 503);
});

test('login has separate single-use state and pickup ticket, no identity or token logs', async (t) => {
  const seen = [],
    logs = [];
  for (const method of ['log', 'warn', 'error', 'info'])
    t.mock.method(console, method, (...args) => logs.push(args));
  const { origin, call } = await helper(t, {
    env: { ROBLOX_CLIENT_ID: '123', ROBLOX_CLIENT_SECRET: 'dummy-secret' },
    request: async (url, init) => {
      seen.push(url);
      if (url.endsWith('/token')) {
        assert.equal(init.body.get('client_secret'), 'dummy-secret');
        assert.equal(init.body.get('code'), 'one-time');
        assert.equal(init.body.get('code_verifier').length, 43);
        return Response.json({
          access_token: 'dummy-access',
          refresh_token: 'dummy-refresh',
          expires_in: 900,
        });
      }
      assert.equal(init.headers.Authorization, 'Bearer dummy-access');
      return Response.json({ sub: '100', name: 'Tester' });
    },
  });
  const { ticket, url } = await call('auth/start');
  const params = new URL(url).searchParams;
  assert.equal(params.get('code_challenge_method'), 'S256');
  assert(!url.includes(ticket));
  const state = params.get('state');
  const path = origin + '/oauth/callback?state=' + state + '&code=one-time';
  assert((await call('auth/poll', { ticket })).pending);
  const response = await fetch(path);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Return to Figma/);
  assert.doesNotMatch(html, /Roblox connected|dummy|Tester|one-time/);
  assert.equal(seen.length, 0);
  assert.equal((await fetch(path)).status, 400);
  assert((await call('auth/poll', { ticket: state })).pending);
  const identity = await call('auth/poll', { ticket });
  assert.equal(identity.accessToken, 'dummy-access');
  assert.equal(identity.userId, '100');
  assert(!JSON.stringify(identity).includes('dummy-refresh'));
  assert((await call('auth/poll', { ticket })).pending);
  assert.equal(seen.length, 2);
  assert.deepEqual(logs, []);
});

test('expired sign-in links and uncollected approvals cannot be used', async (t) => {
  let exchanges = 0;
  const { call, origin, advance } = await helper(t, {
    env: { ROBLOX_CLIENT_ID: '123' },
    request: async () => {
      exchanges++;
      throw Error('Unexpected exchange');
    },
  });
  const callback = ({ url }) =>
    fetch(origin + '/oauth/callback?state=' + new URL(url).searchParams.get('state') + '&code=private-code');
  const stale = await call('auth/start');
  advance(180000);
  const expired = await callback(stale);
  assert.equal(expired.status, 400);
  const html = await expired.text();
  assert.match(html, /expired or already used/);
  assert.doesNotMatch(html, /private-code|cancelled/);
  assert((await call('auth/poll', { ticket: stale.ticket })).pending);
  const abandoned = await call('auth/start');
  assert.equal((await callback(abandoned)).status, 200);
  advance(90000);
  assert((await call('auth/poll', { ticket: abandoned.ticket })).pending);
  assert.equal(exchanges, 0);
});

test('cancelled authorization and failed writes cannot report success', async (t) => {
  const store = memoryStore();
  const { call, origin } = await helper(t, { store, env: { ROBLOX_CLIENT_ID: '123' } });
  const start = await call('auth/start');
  const state = new URL(start.url).searchParams.get('state');
  const denied = await fetch(origin + '/oauth/callback?state=' + state + '&error=secretValue');
  assert.equal(denied.status, 400);
  const cancellation = await denied.text();
  assert.match(cancellation, /Sign-in cancelled/);
  assert.doesNotMatch(cancellation, /secretValue/);
  await call('auth/poll', { ticket: start.ticket }, 403);
  const next = await call('auth/start');
  const originalSet = store.set;
  store.set = (key, ...args) => {
    if (key.includes(':approval:')) throw Error('test-storage-error');
    return originalSet(key, ...args);
  };
  const res = await fetch(
    origin + '/oauth/callback?code=abc&state=' + new URL(next.url).searchParams.get('state'),
  );
  assert.equal(res.status, 400);
  const failure = await res.text();
  assert.match(failure, /Could not complete sign-in/);
  assert.doesNotMatch(failure, /Return to Figma|test-storage-error/);
});

test('upload sends the exact selected creator and only the intended Roblox credential', async (t) => {
  const owners = [];
  const { call } = await helper(t, {
    request: async (url, init) => {
      if (url.endsWith('/assets')) {
        const payload = JSON.parse(init.body.get('request'));
        assert.equal(payload.assetType, 'Image');
        assert.equal(payload.displayName, 'Shop - Gem');
        owners.push(payload.creationContext.creator);
        assert.deepEqual(
          init.headers,
          owners.length === 1 ? { 'x-api-key': 'test-key' } : { Authorization: 'Bearer fake' },
        );
        return Response.json({ path: 'operations/operation-1' });
      }
      assert.equal(url, 'https://apis.roblox.com/assets/v1/operations/operation-1');
      return Response.json({ done: true, response: { assetId: '123' } });
    },
  });
  for (const [owner, credentials] of [
    ['user:22', { 'x-api-key': 'test-key' }],
    ['group:22', { Authorization: 'Bearer fake' }],
  ]) {
    const { operation } = await call('assets/upload', png, 200, {
      'x-figro-owner': owner,
      'x-figro-name': 'Shop%20-%20Gem',
      ...credentials,
    });
    assert.equal((await call('assets/status', { operation }, 200, credentials)).assetId, '123');
  }
  assert.deepEqual(owners, [{ userId: '22' }, { groupId: '22' }]);
  await call('assets/upload', png, 400, { 'x-api-key': 'dummy', 'x-figro-owner': 'group:0' });
  await call('assets/status', { operation: 'invalid' }, 400, { 'x-api-key': 'dummy' });
});

test('upstream timeouts and ambiguous failures cannot be reported as a safe creation retry', async (t) => {
  let status = 408;
  const { call } = await helper(t, {
    request: async () => new Response('private upstream error', { status }),
  });
  for (status of [408, 409, 425, 500, 504]) {
    const result = await call('assets/upload', png, 502, {
      'x-figro-owner': 'user:22',
      'x-figro-name': 'Test',
      'x-api-key': 'test-key',
    });
    assert.doesNotMatch(result.error, /private upstream error/);
  }
});

test('API failures are actionable without echoing an upstream payload', async (t) => {
  let status = 401;
  const { call } = await helper(t, { request: async () => new Response('secret-value', { status }) });
  for (status of [401, 403, 429, 500]) {
    const result = await call(
      'assets/status',
      { operation: 'operations/op' },
      status === 500 ? 502 : status,
      { 'x-api-key': 'secret-value' },
    );
    assert(!result.error.includes('secret-value'));
  }
});

test('shared store uses atomic take and conditional writes', async () => {
  const sent = [];
  const store = redisStore(
    { UPSTASH_REDIS_REST_URL: 'https://example.invalid', UPSTASH_REDIS_REST_TOKEN: 'secret' },
    async (_, req) => {
      const args = JSON.parse(req.body);
      sent.push(args);
      return Response.json({ result: args[0] === 'GETDEL' ? '{"ok":true}' : 'OK' });
    },
  );
  assert(await store.set('k', { ok: true }, 30, true));
  assert.deepEqual(await store.take('k'), { ok: true });
  assert.deepEqual(sent, [
    ['SET', 'k', '{"ok":true}', 'EX', 30, 'NX'],
    ['GETDEL', 'k'],
  ]);
});

test('image verification requires the exact owner, asset type, ID and a recognized decision', async (t) => {
  let state = 'Approved',
    type = 'Image',
    id = '812',
    creator = { groupId: '17' },
    calls = 0;
  const { call } = await helper(t, {
    request: async (url, opts) => {
      calls++;
      assert.equal(url, 'https://apis.roblox.com/assets/v1/assets/812');
      assert.equal(opts.redirect, 'error');
      assert.deepEqual(opts.headers, { Authorization: 'Bearer fixture' });
      return Response.json({
        assetId: id,
        assetType: type,
        creationContext: { creator },
        moderationResult: { moderationState: state, reason: 'private' },
        displayName: 'private',
      });
    },
  });
  const inspect = (owner = 'group:17', expected = 200, assetId = '812') =>
    call('assets/inspect', { assetId, owner }, expected, { authorization: 'Bearer fixture' });
  await inspect('group:0', 400);
  await inspect('user:17', 400, '812?invalid');
  await inspect(['group:17'], 400);
  assert.equal(calls, 0);
  for (const [raw, expected] of [
    ['Approved', 'approved'],
    ['Pending', 'pending'],
    ['Reviewing', 'pending'],
    ['Rejected', 'rejected'],
    [undefined, 'unknown'],
    ['other', 'unknown'],
  ]) {
    state = raw;
    assert.deepEqual(await inspect(), { assetId: '812', moderation: expected });
  }
  await inspect('user:17', 409);
  await inspect('group:18', 409);
  creator = { userId: '17' };
  state = 'Approved';
  assert.equal((await inspect('user:17')).moderation, 'approved');
  type = 'Decal';
  await inspect('user:17', 502);
  type = 'Image';
  id = '813';
  await inspect('user:17', 502);
});
test('private PKCE login requests image permissions and works without a configured client secret', async (t) => {
  let exchange;
  const { call, origin } = await helper(t, {
    env: { ROBLOX_CLIENT_ID: '12345' },
    request: async (url, init) => {
      if (url.endsWith('/token')) {
        exchange = init.body;
        return Response.json({ access_token: 'sample-access', expires_in: 900 });
      }
      assert(url.endsWith('/userinfo'));
      assert.equal(init.headers.Authorization, 'Bearer sample-access');
      return Response.json({ sub: '123', preferred_username: 'Tester' });
    },
  });
  const { url, ticket } = await call('auth/start');
  const params = new URL(url).searchParams;
  assert.deepEqual(params.get('scope').split(' ').sort(), ['asset:read', 'asset:write', 'openid', 'profile']);
  assert.equal(params.get('code_challenge_method'), 'S256');
  assert.equal(params.get('client_secret'), null);
  const callback = await fetch(origin + '/oauth/callback?state=' + params.get('state') + '&code=sample');
  assert.equal(callback.status, 200);
  const session = await call('auth/poll', { ticket });
  assert.equal(session.userId, '123');
  assert.equal(session.name, 'Tester');
  assert.equal(exchange.get('client_secret'), null);
  assert.equal(exchange.get('client_id'), '12345');
  assert.equal(exchange.get('redirect_uri'), params.get('redirect_uri'));
  assert.equal(exchange.get('code_verifier').length, 43);
});
