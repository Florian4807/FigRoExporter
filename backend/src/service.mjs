import { createHash, randomBytes, randomInt } from 'node:crypto';
import { memoryStore, redisStore } from './store.mjs';

const ROBLOX = 'https://apis.roblox.com';
const token = () => randomBytes(32).toString('base64url');
const digest = (s) => createHash('sha256').update(s).digest('base64url');
const slot = (kind, key) => 'figro:v2:' + kind + ':' + digest(key);
const isCapability = (s) => typeof s === 'string' && /^[A-Za-z0-9_-]{43}$/.test(s);
const isId = (s) => typeof s === 'string' && /^[1-9]\d{0,19}$/.test(s);
const lifetime = 1800;
const maxPng = 20 * 1024 * 1024;
const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

class UserError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function check(ok, status, message) {
  if (!ok) throw new UserError(status, message);
}
function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}
function loginPage(res, state) {
  // Only the plugin knows whether token exchange and the profile lookup succeeded.
  const [title, message] = {
    received: [
      'Return to Figma',
      'Roblox sent a response. Check FigRo in Figma to confirm that you are signed in. You can close this tab.',
    ],
    expired: [
      'Sign-in link expired or already used',
      'Check FigRo in Figma. If you are still signed out, choose Sign in with Roblox to open a new link.',
    ],
    denied: ['Sign-in cancelled', 'Return to FigRo in Figma. To try again, choose Sign in with Roblox.'],
    failed: [
      'Could not complete sign-in',
      'Check that FigRo Connect is running, then start a new sign-in from Figma.',
    ],
  }[state];
  res.writeHead(state === 'received' ? 200 : 400, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
  });
  // Never reflect query values, account names or OAuth errors in the callback page.
  res.end(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FigRo | ' +
      title +
      '</title><style>body{background:#151820;color:#f1f4ff;font:17px/1.5 system-ui;margin:16vh auto;max-width:30rem;padding:2rem}b{color:#adabff}p{color:#bdc5da}</style><b>FigRo</b><h1>' +
      title +
      '</h1><p>' +
      message +
      '</p>',
  );
}

async function readBody(req, limit, png) {
  const required = png ? 'image/png' : 'application/json';
  check(req.headers['content-type']?.split(';')[0].trim() === required, 415, 'Unexpected content type.');
  const chunks = [];
  let size = 0;
  const tooLarge = 'This file is too large. Export a smaller frame or use a file.';
  check(!(Number(req.headers['content-length']) > limit), 413, tooLarge);
  if (req.readableEnded && req.body !== undefined) {
    const body = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body));
    check(body.length <= limit, 413, tooLarge);
    chunks.push(body);
  } else {
    for await (const chunk of req) {
      size += chunk.length;
      check(size <= limit, 413, tooLarge);
      chunks.push(chunk);
    }
  }
  const bytes = Buffer.concat(chunks);
  if (png) return bytes;
  try {
    const value = JSON.parse(bytes.toString('utf8'));
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {}
  throw new UserError(400, 'Expected a JSON object.');
}

function validateLayout(layout, config) {
  check(
    layout &&
      (layout.figmaVersion === '2.0' || layout.figmaVersion === '2.1-selection') &&
      typeof layout.documentId === 'string' &&
      /^[\w-]{1,160}$/.test(layout.documentId),
    400,
    'Export the frame with FigRo 2.',
  );
  const ids = new Set();
  const partial = layout.figmaVersion === '2.1-selection';
  const selected = new Set();
  if (partial) {
    check(
      Array.isArray(layout.selection) &&
        layout.selection.length > 0 &&
        layout.selection.length <= config.maxNodes,
      400,
      'Select layers to update.',
    );
    for (const id of layout.selection) {
      check(typeof id === 'string' && id.length && !selected.has(id), 400, 'Invalid selection.');
      selected.add(id);
    }
  } else check(layout.selection === undefined, 400, 'Unrecognized selection format.');
  function visit(node, depth, inside = false) {
    check(depth <= 100 && ids.size < config.maxNodes, 413, 'Split this layout into smaller screens.');
    check(
      node &&
        typeof node.id === 'string' &&
        node.id &&
        !ids.has(node.id) &&
        typeof node.name === 'string' &&
        Number.isFinite(node.width) &&
        Number.isFinite(node.height) &&
        Array.isArray(node.children),
      400,
      'Invalid or duplicate layer.',
    );
    if (selected.has(node.id)) {
      check(depth > 0 && !inside, 400, 'Select non-overlapping layers within the screen.');
      selected.delete(node.id);
      inside = true;
    }
    if (partial && !inside)
      check(node.children.length > 0 && !node.isImage, 400, 'Unexpected layer outside selection.');
    if (node.isImage)
      check(
        typeof node.assetId === 'string' &&
          /^rbxassetid:\/\/[1-9]\d{0,19}(?:&version=[1-9]\d{0,19})?$/.test(node.assetId),
        400,
        'Upload or replace the missing images first.',
      );
    ids.add(node.id);
    let previous = 0;
    for (const child of node.children) {
      if (partial && !inside) {
        check(
          Number.isInteger(child?.sourceOrder) &&
            child.sourceOrder > previous &&
            child.sourceOrder <= config.maxNodes,
          400,
          'Missing selection order.',
        );
        previous = child.sourceOrder;
      } else check(child?.sourceOrder === undefined, 400, 'Unexpected selection order.');
      visit(child, depth + 1, inside);
    }
  }
  visit(layout.root, 0);
  check(!selected.size, 400, 'Selected layer missing.');
  const raw = JSON.stringify(layout);
  check(
    !/"(?:apiKey|access_token|refresh_token|password|authorization|client_secret|scriptSource)"\s*:/i.test(
      raw,
    ),
    400,
    'This transfer includes a disallowed field.',
  );
  check(Buffer.byteLength(raw) <= config.maxLayoutBytes, 413, 'Large layout. Download a file instead.');
  return raw;
}

// A receipt belongs to one paired session and one layout. Status never
// includes Studio data. A terminal decision wins over a delayed review.
const decisions = new Set(['applied', 'partial', 'unchanged', 'skipped', 'dismissed', 'rejected']);
const receiptKey = (room, receipt) => slot('delivery', room.id + '/' + receipt);
async function delivery(route, body, room, store, now) {
  check(isCapability(body.receipt), 400, 'Invalid transfer receipt.');
  const key = receiptKey(room, body.receipt);
  const record = await store.get(key);
  check(record && record.until > now(), 404, 'Transfer status expired.');
  const final = key + ':result';
  if (route === 'status') return { state: (await store.get(final)) || record.state };
  const ttl = Math.max(1, Math.ceil((record.until - now()) / 1000));
  if (body.state === 'review') {
    await store.set(key, { state: 'review', until: record.until }, ttl);
  } else {
    check(decisions.has(body.state), 400, 'Invalid review outcome.');
    await store.set(final, body.state, ttl, true);
  }
  return { received: true };
}

// Studio owns the receiver token. A short code can be claimed by one sender
// only. A sender cannot read, list, apply or overwrite queued transfers.
async function link(route, body, store, config, now) {
  if (route === 'start') {
    const receiver = token();
    const id = token();
    const code = Array.from({ length: 10 }, () => alphabet[randomInt(alphabet.length)]).join('');
    const codeKey = slot('pair', code);
    const expires = now() + lifetime * 1000;
    const room = { id, expires, codeKey };
    await store.set(slot('receiver', receiver), room, lifetime);
    await store.set(slot('room', id), { paired: false }, lifetime);
    check(await store.set(codeKey, room, 300, true), 409, 'Request another pairing code.');
    return { receiver, code, expiresIn: 300 };
  }
  if (route === 'connect') {
    const code = String(body.code || '')
      .replace(/[-\s]/g, '')
      .toUpperCase();
    check(/^[A-Z2-9]{10}$/.test(code), 400, 'Enter the 10 characters shown in Studio.');
    const room = await store.take(slot('pair', code));
    check(
      room && (await store.get(slot('room', room.id))),
      410,
      'Code expired or already used. Generate a new code in Studio.',
    );
    const sender = token();
    const ttl = Math.max(1, Math.floor((room.expires - now()) / 1000));
    await store.set(slot('sender', sender), room, ttl);
    await store.set(slot('room', room.id), { paired: true }, ttl);
    return { sender, expiresIn: ttl };
  }
  check(
    ['send', 'receive', 'close', 'leave', 'status', 'report'].includes(route),
    404,
    'Unknown transfer route.',
  );
  const sending = route === 'send' || route === 'leave' || route === 'status';
  const role = sending ? 'sender' : 'receiver';
  check(isCapability(body[role]), 401, 'Pair with Studio first.');
  const key = slot(role, body[role]);
  const room = await store.get(key);
  const session = room && (await store.get(slot('room', room.id)));
  check(session && room.expires > now(), 410, 'Session ended. Pair again in Studio.');
  if (route === 'status' || route === 'report') return delivery(route, body, room, store, now);
  const pending = slot('pending', room.id);
  if (route === 'close' || route === 'leave') {
    await Promise.all([key, pending, room.codeKey, slot('room', room.id)].map((k) => store.remove(k)));
    return { closed: true };
  }
  if (sending) {
    const raw = validateLayout(body.layout, config);
    const ttl = Math.min(300, Math.ceil((room.expires - now()) / 1000));
    const receipt = body.track === true ? token() : undefined;
    const until = Math.min(room.expires, now() + ttl * 1000);
    if (receipt) await store.set(receiptKey(room, receipt), { state: 'waiting', until }, ttl);
    const queued = await store.set(pending, receipt ? { raw, receipt, until } : raw, ttl, true);
    if (!queued && receipt) await store.remove(receiptKey(room, receipt));
    check(queued, 409, 'A screen is waiting. Return to the FigRo home panel in Studio to receive it.');
    return { sent: true, expiresIn: ttl, receipt };
  }
  const item = session.paired && (await store.take(pending));
  if (item && item.receipt) {
    const { raw, receipt, until } = item;
    try {
      await store.set(
        receiptKey(room, receipt),
        { state: 'collected', until },
        Math.max(1, Math.ceil((until - now()) / 1000)),
      );
    } catch {
      // An optional receipt must never prevent delivery of a claimed layout.
    }
    return { paired: true, layout: JSON.parse(raw), receipt };
  }
  return { paired: session.paired, layout: item ? JSON.parse(item) : null };
}

function credentials(headers) {
  const key = headers['x-api-key'],
    bearer = headers.authorization;
  if (!key && /^Bearer [^\s]+$/.test(bearer || '')) return { Authorization: bearer };
  if (!bearer && typeof key === 'string' && /^[!-~]{1,8192}$/.test(key)) return { 'x-api-key': key };
  throw new UserError(401, 'Connect a Roblox account to upload images.');
}

async function assets(route, body, headers, request) {
  const auth = credentials(headers);
  let response;
  if (route === 'inspect') {
    check(
      isId(body.assetId) && typeof body.owner === 'string' && /^(user|group):[1-9]\d{0,19}$/.test(body.owner),
      400,
      'Invalid image or creator.',
    );
    response = await request(ROBLOX + '/assets/v1/assets/' + body.assetId, {
      redirect: 'error',
      headers: auth,
      signal: AbortSignal.timeout(15000),
    });
  } else if (route === 'upload') {
    const [kind, id, extra] = (headers['x-figro-owner'] || '').split(':');
    check(
      ['user', 'group'].includes(kind) && isId(id) && extra === undefined,
      400,
      'Choose a valid Roblox user or group ID.',
    );
    check(
      body.length > 8 && body.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')),
      400,
      'Expected a PNG file.',
    );
    let name;
    try {
      name = decodeURIComponent(headers['x-figro-name'] || '');
    } catch {}
    check(name && name.length < 500 && !/[\x00-\x1F]/.test(name), 400, 'Invalid image name.');
    const payload = {
      assetType: 'Image',
      displayName: Array.from(name).slice(0, 50).join(''),
      description: 'Uploaded with FigRo',
      creationContext: { creator: { [kind + 'Id']: id } },
    };
    const form = new FormData();
    form.set('request', JSON.stringify(payload));
    form.set('fileContent', new Blob([body], { type: 'image/png' }), 'image.png');
    response = await request(ROBLOX + '/assets/v1/assets', {
      method: 'POST',
      redirect: 'error',
      headers: auth,
      body: form,
      signal: AbortSignal.timeout(45000),
    });
  } else {
    check(
      route === 'status' &&
        typeof body.operation === 'string' &&
        /^operations\/[a-zA-Z0-9_-]{1,150}$/.test(body.operation),
      400,
      'Invalid operation.',
    );
    response = await request(ROBLOX + '/assets/v1/' + body.operation, {
      redirect: 'error',
      headers: auth,
      signal: AbortSignal.timeout(15000),
    });
  }
  if (response.status === 401) throw new UserError(401, 'Roblox sign-in expired. Reconnect and try again.');
  if (route === 'inspect' && response.status === 403)
    throw new UserError(403, 'Roblox denied image verification. Check asset read access for this owner.');
  if (route === 'inspect' && response.status === 404)
    throw new UserError(404, 'Image not available yet. Check Creator Dashboard and retry verification.');
  if (route === 'status' && response.status === 403)
    throw new UserError(403, 'Roblox denied the status check. Check asset read access for this owner.');
  if (response.status === 403)
    throw new UserError(403, 'Roblox denied upload access. Check the owner and asset permissions.');
  if (response.status === 429) throw new UserError(429, 'Roblox rate limit reached. Wait and retry.');
  check(
    response.ok,
    response.status >= 500 || (route === 'upload' && ![400, 413, 422].includes(response.status)) ? 502 : 400,
    'Roblox could not process this image. Check the file and destination.',
  );
  const data = await response.json();
  if (route === 'inspect') {
    const [kind, expected] = body.owner.split(':');
    const creator = data.creationContext?.creator;
    const owner = creator?.[kind + 'Id'];
    const exact = (value, wanted) =>
      (typeof value === 'string' || Number.isSafeInteger(value)) && String(value) === wanted;
    check(
      exact(data.assetId, body.assetId) && data.assetType === 'Image',
      502,
      'Roblox did not return the requested image.',
    );
    check(
      exact(owner, expected) && !creator[kind === 'user' ? 'groupId' : 'userId'],
      409,
      'Image owner does not match. Check the creator in Roblox.',
    );
    const state = String(data.moderationResult?.moderationState || '').toLowerCase();
    const moderation = ['approved', 'rejected', 'pending', 'reviewing'].includes(state)
      ? state === 'reviewing'
        ? 'pending'
        : state
      : 'unknown';
    return { assetId: body.assetId, moderation };
  }
  check(!data.error, 400, 'Roblox rejected the image.');
  const returned =
    data.response?.assetId ?? data.assetId ?? data.response?.path?.match(/^assets\/(\d+)$/)?.[1];
  const id = String(returned || '');
  if (isId(id) && (typeof returned !== 'number' || Number.isSafeInteger(returned))) return { assetId: id };
  check(!data.done, 502, 'Roblox did not return an asset ID.');
  const operation = data.path || body.operation;
  check(/^operations\/[a-zA-Z0-9_-]{1,150}$/.test(operation || ''), 502, 'Missing upload operation.');
  return { operation };
}

// The browser gets a random state value. Only the originating plugin knows
// the separate poll ticket. Exchange the code on pickup, never log or cache
// an access token, and consume state and approval exactly once.
function redirectUri(config) {
  return config.origin + '/oauth/callback';
}
async function beginAuth(store, env, config) {
  const state = token(),
    ticket = token(),
    verifier = token();
  const ready = slot('approval', ticket);
  await store.set(slot('login', state), { ready, verifier }, 180);
  const query = new URLSearchParams({
    client_id: env.ROBLOX_CLIENT_ID,
    redirect_uri: redirectUri(config),
    response_type: 'code',
    scope: 'openid profile asset:read asset:write',
    state,
    code_challenge_method: 'S256',
    code_challenge: digest(verifier),
  });
  return { ticket, url: ROBLOX + '/oauth/v1/authorize?' + query };
}

async function callback(res, query, store) {
  const state = query.get('state');
  const session = isCapability(state) && (await store.take(slot('login', state)));
  if (!session) return loginPage(res, 'expired');
  const code = query.get('code');
  const denied = Boolean(query.get('error') || !code || code.length > 4096);
  const value = denied ? { denied } : { code, verifier: session.verifier };
  check(await store.set(session.ready, value, 90), 503, 'Could not save login approval.');
  return loginPage(res, denied ? 'denied' : 'received');
}

async function finishAuth(body, store, env, config, request, now) {
  check(isCapability(body.ticket), 400, 'Start sign-in again.');
  const auth = await store.take(slot('approval', body.ticket));
  if (!auth) return { pending: true };
  check(!auth.denied, 403, 'Roblox sign-in was cancelled. You can try again.');
  const form = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: env.ROBLOX_CLIENT_ID,
    code: auth.code,
    redirect_uri: redirectUri(config),
    code_verifier: auth.verifier,
  });
  if (env.ROBLOX_CLIENT_SECRET) form.set('client_secret', env.ROBLOX_CLIENT_SECRET);
  const exchange = await request(ROBLOX + '/oauth/v1/token', {
    method: 'POST',
    body: form,
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  });
  check(exchange.ok, 401, 'Could not complete sign-in. Try connecting again.');
  const data = await exchange.json();
  check(typeof data.access_token === 'string' && data.access_token, 401, 'Could not authorize this account.');
  const user = await request(ROBLOX + '/oauth/v1/userinfo', {
    headers: { Authorization: 'Bearer ' + data.access_token },
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  });
  check(user.ok, 401, 'Roblox could not identify this account.');
  const identity = await user.json();
  check(isId(String(identity.sub)), 401, 'Reconnect and allow profile access.');
  return {
    accessToken: data.access_token,
    userId: String(identity.sub),
    name: String(identity.preferred_username || identity.name || identity.sub).slice(0, 64),
    expiresAt: now() + Math.max(0, Number(data.expires_in) || 900) * 1000,
  };
}

export function oauthConfigured(env) {
  return /^[1-9]\d{0,63}$/.test(env.ROBLOX_CLIENT_ID || '');
}

export function createService({
  config,
  env = process.env,
  now = Date.now,
  request = fetch,
  store = config.local ? memoryStore(now) : redisStore(env),
}) {
  const oauth = oauthConfigured(env);
  const pngLimit = config.local ? maxPng : 4 * 1024 * 1024;
  const handler = async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    let path;
    try {
      const url = new URL(req.url, config.origin);
      path = url.pathname;
      if (config.local) {
        const host = req.headers.host?.split(':')[0];
        check(host === '127.0.0.1' || host === 'localhost', 403, 'Local connections only.');
      }
      if (req.method === 'GET' && path === '/oauth/callback' && oauth) {
        await callback(res, url.searchParams, store);
        return;
      }
      if (req.method === 'GET' && path === '/') {
        return json(res, 200, { service: 'FigRo Connect', version: config.version });
      }
      const origin = req.headers.origin;
      check(
        !origin ||
          ['null', 'https://www.figma.com', 'https://figma.com', 'https://www.figma.com:443'].includes(
            origin,
          ),
        403,
        'Use FigRo in Figma or Studio.',
      );
      res.setHeader('Access-Control-Allow-Origin', origin || '*');
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'OPTIONS, POST');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, X-FigRo-Protocol, X-FigRo-Owner, X-FigRo-Name, Authorization, X-Api-Key',
      );
      if (config.local) res.setHeader('Access-Control-Allow-Private-Network', 'true');
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        return res.end();
      }
      check(
        req.method === 'POST' && req.headers['x-figro-protocol'] === '2',
        400,
        'Use the latest FigRo plugin.',
      );
      check(
        /^\/v2\/(health|auth\/(start|poll)|link\/(start|send|receive|connect|close|leave|status|report)|assets\/(upload|status|inspect))$/.test(
          path,
        ),
        404,
        'Unknown operation.',
      );
      const address =
        (env.VERCEL === '1' && req.headers['x-vercel-forwarded-for']) || req.socket?.remoteAddress || 'local';
      const max = path === '/v2/link/connect' ? 20 : path.endsWith('/start') ? 30 : 300;
      check(
        (await store.count(slot('limit', path + ':' + address), 60)) <= max,
        429,
        'Too many requests. Try again in a minute.',
      );
      const png = path === '/v2/assets/upload';
      const body = await readBody(
        req,
        png ? pngLimit : path === '/v2/link/send' ? config.maxLayoutBytes + 1024 : 16384,
        png,
      );
      if (path === '/v2/health')
        return json(res, 200, { version: config.version, oauth, pngLimit, imageVerification: true });
      const [, , category, route] = path.split('/');
      if (category === 'link') return json(res, 200, await link(route, body, store, config, now));
      if (category === 'assets') return json(res, 200, await assets(route, body, req.headers, request));
      check(
        oauth,
        503,
        'Roblox sign-in is not configured on this service. Use an Open Cloud key or download a package.',
      );
      if (route === 'start') return json(res, 200, await beginAuth(store, env, config));
      return json(res, 200, await finishAuth(body, store, env, config, request, now));
    } catch (error) {
      // Do not serialize exceptions, headers, upstream responses or session data.
      if (path === '/oauth/callback') return loginPage(res, 'failed');
      const known = error instanceof UserError;
      json(res, known ? error.status : 503, {
        error: known ? error.message : 'Service unavailable. Please retry.',
      });
    }
  };
  handler.close = () => store.close?.();
  return handler;
}
