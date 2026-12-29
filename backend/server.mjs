import { createServer } from 'node:http';
import { config } from '../scripts/config.mjs';
import { createInterface } from 'node:readline';
import { createService, oauthConfigured } from './src/service.mjs';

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
// Only the local double-click launchers accept console commands. Close both
// loopback listeners before waiting for outstanding requests to finish.
function interactiveConsole() {
  const input = createInterface({ input: process.stdin, terminal: false, historySize: 0 });
  let stopping = false;
  function stop() {
    if (stopping) return;
    stopping = true;
    input.close();
    console.log('Stopping Connect. Waiting for open requests to finish.');
    let pending = listeners.length;
    for (const server of listeners)
      server.close(() => {
        if (--pending === 0) console.log('Connect stopped. Pair again the next time you start it.');
      });
  }
  process.once('SIGINT', stop);
  input.on('line', (line) => {
    if (line.trim().toLowerCase() === 'q') stop();
  });
  input.on('error', () => {
    input.close();
    console.log('Console input unavailable. Press Ctrl+C to stop.');
  });
  console.log(
    oauthConfigured(process.env)
      ? 'Roblox sign-in is configured. Confirm the owner in Figma before uploading.'
      : 'Roblox sign-in is not configured. Pairing still works. Use an authorized key or a ZIP for images.',
  );
  console.log('When your transfer is complete, type Q and press Enter to stop Connect.');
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
  if (config.local && process.argv.includes('--interactive')) interactiveConsole();
  else console.log('Press Ctrl+C to stop.');
}
start().catch((err) => {
  for (const server of listeners) server.close();
  console.error(
    err.code === 'EADDRINUSE'
      ? 'The FigRo port is in use. Open Settings > Check Connect in Figma. Use the matching version or stop the earlier copy and try again.'
      : 'Could not start FigRo Connect. Check the service configuration.',
  );
  process.exitCode = 1;
});
