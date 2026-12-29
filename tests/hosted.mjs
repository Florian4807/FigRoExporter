// Check the packaged function locally. All Redis traffic is captured in memory.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { config } from '../scripts/config.mjs';
import { title, requirePlugin } from '../scripts/archive.mjs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

assert(!config.local, 'Run only after a hosted release build in an isolated checkout.');
const dir = 'dist/' + title + '-service';
const { unzipSync } = requirePlugin('fflate');
const code = await readFile(dir + '/api/index.mjs', 'utf8');
assert(code.includes(config.origin));
const client = unzipSync(await readFile('dist/' + title + '-hosted.zip'));
const deployment = unzipSync(await readFile(dir + '.zip'));
const manifest = JSON.parse(Buffer.from(client['Figma/manifest.json']).toString());
assert(!Object.keys(client).some((path) => path.startsWith('Connect/')));
const guide = Buffer.from(client['START HERE.html']).toString();
assert(guide.includes('hosted service') && guide.includes(config.origin));
assert(
  !/Start FigRo\.cmd|Start FigRo\.command|Set up FigRo for Studio|localhost:|<!-- (transfer|studio-setup) -->|\{\{/.test(
    guide,
  ),
);
assert(manifest.networkAccess.allowedDomains.includes(config.origin));
assert(!manifest.networkAccess.devAllowedDomains);
assert(!Object.keys(deployment).some((path) => path.includes('.env')));
assert.equal(manifest.id, config.figmaId);
for (const name of ['Studio/FigRoImporter.lua', 'Figma/code.js']) {
  const data = Buffer.from(client[name]).toString();
  assert(
    data.includes(config.origin) && !data.includes('http://127.0.0.1') && !data.includes('http://localhost:'),
  );
}
const handler = (await import(pathToFileURL(resolve(dir, 'api/index.mjs')))).default;
const db = new Map();
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
delete process.env.ROBLOX_CLIENT_SECRET;
process.env.ROBLOX_CLIENT_ID = '7290610391231237934964';
const request = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  assert.equal(url.origin, 'https://store.test');
  assert.equal(options.headers.Authorization, 'Bearer private-test-value');
  const [cmd, key, value, ...rest] = JSON.parse(options.body);
  let result;
  if (cmd === 'INCR') {
    result = (db.get(key) || 0) + 1;
    db.set(key, result);
  } else if (cmd === 'EXPIRE') result = 1;
  else if (cmd === 'SET') {
    result = rest.includes('NX') && db.has(key) ? null : 'OK';
    if (result) db.set(key, value);
  } else if (cmd === 'GET' || cmd === 'GETDEL') {
    result = db.get(key) ?? null;
    if (cmd === 'GETDEL') db.delete(key);
  } else if (cmd === 'DEL') result = Number(db.delete(key));
  else throw Error('Unknown store command');
  return Response.json({ result });
};
const server = createServer(async (req, res) => {
  if (req.headers['x-parse-body']) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    req.body = JSON.parse(Buffer.concat(chunks).toString());
  }
  await handler(req, res);
}).listen(0, '127.0.0.1');
await once(server, 'listening');
const host = 'http://127.0.0.1:' + server.address().port;
const post = async (route, data = {}, status = 200, direct = false) => {
  const url = direct ? host + '/v2/' + route : host + '/api/index?__figro=v2/' + route;
  const res = await request(url, {
    method: 'POST',
    body: JSON.stringify(data),
    headers: {
      'X-FigRo-Protocol': '2',
      'Content-Type': 'application/json',
      ...(!direct ? { 'X-Parse-Body': 'yes' } : {}),
    },
  });
  assert.equal(res.status, status, route);
  return res.json();
};
try {
  assert.deepEqual(await post('health', {}, 503), { error: 'Hosted storage is not configured.' });
  process.env.UPSTASH_REDIS_REST_URL = 'https://store.test';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'private-test-value';
  assert.equal((await post('health')).oauth, true);
  const auth = await post('auth/start');
  const query = new URL(auth.url).searchParams;
  assert.equal(query.get('redirect_uri'), config.origin + '/oauth/callback');
  const callback = await request(
    host + '/api/index?__figro=oauth/callback&state=' + query.get('state') + '&error=access_denied',
  );
  assert.equal(callback.status, 400);
  await post('auth/poll', { ticket: auth.ticket }, 403);
  const { receiver, code } = await post('link/start');
  const { sender } = await post('link/connect', { code }, 200, true);
  const layout = JSON.parse(Buffer.from(client['Examples/Daily quests.figro.json']).toString());
  const { receipt } = await post('link/send', { sender, layout, track: true });
  assert.equal((await post('link/status', { sender, receipt })).state, 'waiting');
  assert.deepEqual((await post('link/receive', { receiver })).layout, layout);
  await post('link/report', { receiver, receipt, state: 'dismissed' });
  await post('link/report', { receiver, receipt, state: 'review' });
  assert.equal((await post('link/status', { sender, receipt })).state, 'dismissed');
  await post('link/close', { receiver });
  console.log(
    'Hosted artifacts passed configuration, raw and parsed body handling, OAuth denial, rewriting and shared-store delivery.',
  );
} finally {
  server.close();
  server.closeAllConnections();
  globalThis.fetch = request;
}
