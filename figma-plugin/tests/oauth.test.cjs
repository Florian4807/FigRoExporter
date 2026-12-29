const test = require('node:test');
const assert = require('node:assert/strict');
const { harness, tick } = require('./harness.cjs');

const start = { ticket: 'fixture-ticket', url: 'https://apis.roblox.com/oauth/v1/authorize?test=1' };
const profile = { accessToken: 'fixture-token', userId: '123', name: 'Tester' };
const signedIn = () => Response.json({ ...profile, expiresAt: Date.now() + 60000 });
const fastPoll = (fn, ms) => setTimeout(fn, ms === 2000 ? 0 : ms);

test('cancelled login errors cannot interrupt a new sign-in', async () => {
  const first = Promise.withResolvers();
  const pending = Promise.withResolvers();
  const retry = Promise.withResolvers();
  let polls = 0;
  const h = harness({
    setTimeout: fastPoll,
    fetch: async (url) => {
      if (url.endsWith('/auth/start')) return Response.json(start);
      assert(url.endsWith('/auth/poll'));
      if (++polls === 1) {
        pending.resolve();
        return first.promise;
      }
      return retry.promise;
    },
  });
  await h.open();
  const old = h.message('login');
  await pending.promise;
  await h.message('cancel-login');
  const next = h.message('login');
  await tick();
  first.resolve(Response.json({ error: 'Cancelled' }, { status: 403 }));
  await old;
  assert(!h.last('error'));
  retry.resolve(signedIn());
  await next;
  assert.equal(h.urls.length, 2);
  assert.equal(h.last('connection').account.id, profile.userId);
  assert(h.last('signed-in'));
});

test('denial can be retried, owner switching preserves identity, and disconnect clears the session', async () => {
  let polls = 0;
  const h = harness({
    setTimeout: fastPoll,
    fetch: async (url) => {
      if (url.endsWith('/auth/start')) return Response.json(start);
      assert(url.endsWith('/auth/poll'));
      if (++polls === 1) return Response.json({ error: 'Cancelled' }, { status: 403 });
      if (polls === 2) return Response.json({ pending: true });
      return signedIn();
    },
  });
  await h.open();
  const account = () => h.last('connection').account;
  await h.message('login');
  assert.equal(h.last('error').message, 'Cancelled');
  assert.equal(account(), null);
  await h.message('login');
  assert.equal(account().kind, 'user');
  await h.message('change-owner', { kind: 'group', id: '77' });
  assert.equal(account().id, '77');
  assert.equal(account().kind, 'group');
  assert.equal(account().name, 'Group 77');
  await h.message('change-owner', { kind: 'user', id: '42' });
  assert.equal(account().id, profile.userId);
  assert.equal(account().name, profile.name);
  await h.message('logout');
  assert.equal(account(), null);
  await h.message('change-owner', { kind: 'group', id: '77' });
  assert.equal(h.last('error').action, 'change-owner');
  assert.doesNotMatch(JSON.stringify([h.messages, [...h.data]]), /fixture-token|fixture-ticket/);
});
