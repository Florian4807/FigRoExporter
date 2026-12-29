// Test-only Roblox substitute. Production Connect and the release bundles
// never import this file. No network request can reach a real Roblox service.
import { createServer } from 'node:http';
import { once } from 'node:events';
import { config } from '../scripts/config.mjs';
import { createService } from '../backend/src/service.mjs';

// Intentionally outside Roblox's ID range. Exercise decimal string handling
// without ever sharing a real owner's image history.
export const fixtureId = '99999999999999999999';
const fakeId = (n) => '99000000000000000' + String(n).padStart(3, '0');
export function fixture() {
  const assets = new Map();
  const counters = { deniedWrites: 0, created: 0, inspections: 0, deniedReads: 0 };
  const app = createService({
    config: { ...config, local: true },
    env: {},
    request: async (url, { headers, body }) => {
      const key = headers['x-api-key'];
      const denied = () => Response.json({ message: 'fixture upstream detail' }, { status: 403 });
      if (!['fixture-read', 'fixture-write', 'fixture-both'].includes(key)) return denied();
      if (body) {
        const creator = JSON.parse(body.get('request')).creationContext.creator;
        if (key === 'fixture-read' || (creator.userId || creator.groupId) !== fixtureId) {
          counters.deniedWrites++;
          return denied();
        }
        const assetId = fakeId(++counters.created);
        assets.set(assetId, { creator, checks: 0 });
        return Response.json({ done: true, response: { assetId } });
      }
      const assetId = url.split('/').at(-1);
      const asset = assets.get(assetId);
      if (key === 'fixture-write' || !asset) {
        counters.deniedReads++;
        return denied();
      }
      counters.inspections++;
      // The first image stays rejected once reviewed. Only replaced artwork
      // can enter the approved path. No prohibited artwork is needed.
      const moderationState = assetId !== fakeId(1) ? 'Approved' : asset.checks++ ? 'Rejected' : 'Reviewing';
      return Response.json({
        assetType: 'Image',
        assetId,
        creationContext: { creator: asset.creator },
        moderationResult: { moderationState },
      });
    },
  });
  return { app, counters };
}

export async function startFixture() {
  const { app, counters } = fixture();
  const server = createServer(app).listen(0, '127.0.0.1');
  const close = () => {
    server.close();
    server.closeAllConnections();
    app.close();
  };
  try {
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    return {
      counters,
      close,
      fetch: (url, init) => {
        const target = new URL(url);
        if (target.origin !== config.origin || !target.pathname.startsWith('/v2/'))
          throw Error('Unexpected sandbox request');
        return fetch(origin + target.pathname, { ...init, redirect: 'error' });
      },
    };
  } catch (err) {
    close();
    throw err;
  }
}
