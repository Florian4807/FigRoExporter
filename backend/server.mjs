import { createServer } from 'node:http';
import { config } from '../scripts/config.mjs';
import { createService } from './src/service.mjs';

const listeners = [];
const port = config.local ? config.localPort : Number(process.env.PORT || 3000);
function listen(app, host) {
  return new Promise((resolve, reject) => {
    const server = createServer(app);
    server.requestTimeout = 60000;
    server.once('error', reject);
    server.listen({ port, host, ipv6Only: host === '::1' }, () => {
      server.removeListener('error', reject);
      listeners.push(server);
      resolve();
    });
  });
}
async function start() {
  const app = createService({ config });
  if (config.local) {
    // Local Studio and Figma may resolve localhost to different loopback families.
    // Never bind a wildcard address in the desktop build.
    await listen(app, '127.0.0.1');
    try {
      await listen(app, '::1');
    } catch (err) {
      if (!['EADDRNOTAVAIL', 'EAFNOSUPPORT'].includes(err.code)) throw err;
    }
  } else await listen(app, '0.0.0.0');
  console.log('FigRo Connect ' + config.version + ' is ready on ' + config.origin);
  console.log(
    'Open FigRo in Studio and choose Pair with Figma. Enter the code in Figma. Keep this window open.',
  );
  console.log('Press Ctrl+C to stop.');
}
start().catch((err) => {
  for (const server of listeners) server.close();
  console.error(
    err.code === 'EADDRINUSE'
      ? 'The FigRo port is in use. If Connect is already running, use that window.'
      : 'Could not start FigRo Connect. Check the service configuration.',
  );
  process.exitCode = 1;
});
