import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { requirePlugin, sha256, title } from '../scripts/archive.mjs';
import { config } from '../scripts/config.mjs';
const { unzipSync } = requirePlugin('fflate');
const { chromium } = requirePlugin('playwright-core');
const name = title + (process.argv.includes('--windows') ? '-Windows' : '');
const root = resolve('dist', name);
const archive = await readFile(root + '.zip');
assert.equal((await readFile(root + '.zip.sha256', 'utf8')).split(' ')[0], sha256(archive));
const entries = unzipSync(archive);
const sample = unzipSync(entries['Examples/Quest badges.figro.zip']);
const badges = JSON.parse(Buffer.from(sample['Quest badges.figro.json']).toString('utf8'));
assert.equal(badges.documentId, 'figro-sample-badges-v2');
assert.equal(badges.root.name, 'Quest badges');
assert.equal(badges.imageOrder.length, 3);
assert.equal(Object.keys(sample).length, 4);
for (const [i, file] of badges.imageOrder.entries()) {
  const png = sample['images/' + file];
  assert.equal(file, 'fr' + sha256(png).slice(0, 24) + '__Badge.png');
  assert.equal(badges.root.children[i + 2].children[0].imageFileName, file);
}
for (const line of Buffer.from(entries['SHA256SUMS.txt']).toString().trim().split('\n')) {
  const [sum, path] = line.split('  ');
  assert.equal(sum, sha256(entries[path]), path);
  assert.equal(sum, sha256(await readFile(resolve(root, path))), path);
}
const runtime =
  entries['Connect/runtime/node.exe'] && process.platform === 'win32'
    ? resolve(root, 'Connect/runtime/node.exe')
    : process.execPath;
const child = spawn(runtime, ['FigRo Connect.cjs'], {
  cwd: resolve(root, 'Connect'),
  windowsHide: true,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {},
});
const exit = once(child, 'exit');
const stop = setTimeout(() => child.kill(), 15000);
try {
  await Promise.race([
    once(child.stdout, 'data'),
    exit.then(() => {
      throw Error('Cannot start packaged service. Close other local Connect instances first.');
    }),
  ]);
  const send = async (route, payload = {}) => {
    const r = await fetch(config.origin + '/v2/' + route, {
      method: 'POST',
      headers: { 'X-FigRo-Protocol': '2', 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    assert(r.ok, route + ' ' + r.status);
    return r.json();
  };
  assert.equal(new URL(config.origin).hostname, 'localhost');
  const health = await send('health');
  assert.equal(health.version, config.version);
  assert.equal(health.oauth, false);
  const { code, receiver } = await send('link/start', { client: 'studio' });
  const { sender } = await send('link/connect', { code });
  const layout = JSON.parse(Buffer.from(entries['Examples/Item shop.figro.json']).toString('utf8'));
  await send('link/send', { sender, layout });
  const received = await send('link/receive', { receiver });
  assert.deepEqual(received.layout, layout);
  await send('link/close', { receiver });
  console.log(name + ' server passed pairing, layout delivery and disconnect.');
} finally {
  clearTimeout(stop);
  child.kill();
  await exit;
}

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || undefined,
});
try {
  const page = await browser.newPage({ viewport: { width: 1250, height: 900 } });
  const network = [];
  await page.route(/^https?:/, (route) => {
    network.push(route.request().url());
    return route.abort();
  });
  await page.goto(pathToFileURL(resolve(root, 'START HERE.html')).href);
  assert(!/<!-- transfer -->|\{\{/.test(await page.content()));
  const references = await page.evaluate(() =>
    [...document.querySelectorAll('img[src],a[href]')].map(
      (n) => n.getAttribute('src') || n.getAttribute('href'),
    ),
  );
  for (const ref of references) {
    if (ref.startsWith('#')) assert.equal(await page.locator(ref).count(), 1);
    else assert(entries[ref], ref);
  }
  await page.evaluate(() =>
    Promise.all(
      [...document.images].map((i) => {
        i.loading = 'eager';
        return i.decode();
      }),
    ),
  );
  await page.screenshot({ path: 'test-results/guide.png' });
  assert.match(await page.locator('#update').innerText(), /Change sample in Figma/);
  assert.match(await page.locator('#conflicts').innerText(), /Keep Studio[\s\S]*Use Figma/);
  assert.match(await page.locator('#artwork').innerText(), /Choose layout or ZIP[\s\S]*Review layout/);
  assert.match(await page.locator('#preview').innerText(), /Quest badges.figro.zip[\s\S]*Load Roblox images/);
  for (const width of [1250, 780, 375, 320]) {
    await page.setViewportSize({ width, height: 840 });
    for (const id of ['figma', 'studio']) {
      await page.locator('label[for="' + id + '"]').click();
      assert(await page.locator('#' + id).isChecked());
      assert(await page.locator('figure.' + id + ' img').isVisible());
      assert.equal(await page.locator('.compare figure:visible').count(), 1);
      assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth), 'Overflow at ' + width);
    }
    if (width === 1250 || width === 375) {
      await page.locator('#try').screenshot({ path: 'test-results/guide-preview-' + width + '.png' });
      await page.locator('#update').screenshot({ path: 'test-results/guide-review-' + width + '.png' });
      await page.locator('#artwork').screenshot({ path: 'test-results/guide-artwork-' + width + '.png' });
      await page
        .locator('#preview')
        .screenshot({ path: 'test-results/guide-studio-preview-' + width + '.png' });
    }
  }
  assert.deepEqual(network, []);
  console.log('Offline setup guide passed on desktop and mobile.');
} finally {
  await browser.close();
}
