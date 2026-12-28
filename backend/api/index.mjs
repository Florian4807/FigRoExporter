// Build this endpoint with npm run release:hosted. It runs behind the HTTPS
// origin baked into both plugins. No environment secrets enter the build.
import { config } from '../../scripts/config.mjs';
import { createService } from '../src/service.mjs';

let service;
export default async function handler(req, res) {
  if (config.local) {
    res.writeHead(503);
    return res.end('Hosted configuration required');
  }
  if (!service) {
    try {
      service = createService({ config });
    } catch {
      res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: 'Hosted storage is not configured.' }));
      return;
    }
  }
  // Some hosts expose the rewritten URL to a function, others the incoming URL.
  const url = new URL(req.url, config.origin);
  const route = url.searchParams.get('__figro');
  if (url.pathname === '/api/index' && route && /^(oauth\/callback|v2\/[a-z]+(?:\/[a-z]+)?)$/.test(route)) {
    url.searchParams.delete('__figro');
    req.url = '/' + route + url.search;
  }
  return service(req, res);
}
