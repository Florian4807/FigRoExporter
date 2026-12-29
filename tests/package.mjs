import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { request } from 'node:http';
import { pathToFileURL } from 'node:url';
import { once } from 'node:events';
import { spawn, spawnSync } from 'node:child_process';
import { requirePlugin, sha256, title } from '../scripts/archive.mjs';
import { config } from '../scripts/config.mjs';
import { openReview } from './handoff.mjs';
import { freshInstall } from './fresh.mjs';
const { unzipSync } = requirePlugin('fflate');
const { chromium } = requirePlugin('playwright-core');
const name = title + (process.argv.includes('--windows') ? '-Windows' : '');
const root = resolve('dist', name);
const archive = await readFile(root + '.zip');
assert.equal((await readFile(root + '.zip.sha256', 'utf8')).split(' ')[0], sha256(archive));
const entries = unzipSync(archive);
const windows = process.argv.includes('--windows');
assert.equal(!!entries['Set up FigRo for Studio.cmd'], windows);
assert.equal(!!entries['Studio/Setup.mjs'], windows);
for (const file of [
  'Item shop review.html',
  'Level up.rbxl',
  'Level up.figro.json',
  'Level up v2.figro.json',
  'figma-level.png',
  'level.jpg',
  'gold.jpg',
]) {
  assert.ok(entries['Examples/' + file]?.length > 1000, file);
}
const levelVersions = ['Level up', 'Level up v2'].map((name) =>
  JSON.parse(Buffer.from(entries['Examples/' + name + '.figro.json']).toString('utf8')),
);
assert.equal(levelVersions[0].documentId, levelVersions[1].documentId);
assert.equal(levelVersions[0].root.id, levelVersions[1].root.id);
const [blue, gold] = levelVersions.map((v) => v.root.children.find((child) => child.name === 'Continue'));
assert.equal(blue.id, gold.id);
assert.deepEqual(blue.cornerRadii, [30, 10, 30, 10]);
assert.equal(blue.cornerRadius, undefined);
assert.equal(gold.cornerRadii, undefined);
assert.equal(blue.fills[0].type, 'GRADIENT_LINEAR');
assert.equal(gold.fills[0].type, 'SOLID');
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
if (windows && process.platform === 'win32') {
  const profile = await mkdtemp(resolve(tmpdir(), 'FigRo setup test '));
  try {
    const plugins = resolve(profile, 'Roblox', 'Plugins');
    const dest = resolve(plugins, 'FigRoImporter.lua');
    const old = Buffer.from('-- FigRo 2.0.0 | earlier version\r\n');
    const run = (input) => {
      const proc = spawnSync(process.env.ComSpec, ['/d', '/c', 'Set up FigRo for Studio.cmd'], {
        cwd: root,
        windowsHide: true,
        input: input + '\r\n',
        // A first run from a freshly extracted runtime can spend several
        // seconds in local file checks before the setup process starts.
        timeout: 30000,
        encoding: 'utf8',
        env: { SystemRoot: process.env.SystemRoot, LOCALAPPDATA: profile },
      });
      if (proc.error) throw proc.error;
      assert.equal(proc.status, 0, proc.stdout + proc.stderr);
      return proc.stdout;
    };
    await mkdir(resolve(profile, 'Roblox'), { recursive: true });
    assert.match(run('I'), /Installed .*verified/);
    assert.equal(sha256(await readFile(dest)), sha256(entries['Studio/FigRoImporter.lua']));
    assert.match(run('REMOVE'), /Removed FigRo/);
    assert.deepEqual(await readdir(plugins), []);
    await writeFile(dest, old);
    assert.match(run(''), /No changes made/);
    assert.deepEqual(await readFile(dest), old);
    assert.match(run('I'), /Installed .*verified/);
    assert.equal(sha256(await readFile(dest)), sha256(entries['Studio/FigRoImporter.lua']));
    const restored = run('r');
    assert.match(restored, /Restored 2.0.0/);
    assert.doesNotMatch(restored, /then Preview/);
    assert.deepEqual(await readFile(dest), old);
    assert.match(run('R'), /Restored .*verified/);
    assert.match(run('REMOVE'), /Removed FigRo/);
    assert.deepEqual(await readdir(plugins), []);
    assert.match(run('R'), /Restored .*verified/);
    assert.equal(sha256(await readFile(dest)), sha256(entries['Studio/FigRoImporter.lua']));
    console.log(
      'Packaged Windows launcher passed fresh install, cancel, update, rollback, removal and recovery.',
    );
  } finally {
    await rm(profile, { recursive: true, force: true });
  }
}
// Exercise the launch file in the download. A Windows package checked on
// another OS can only run the service with that machine's own Node runtime.
const winHost = process.platform === 'win32';
const command = winHost ? process.env.ComSpec : windows ? process.execPath : '/bin/sh';
const args = winHost
  ? ['/d', '/c', 'Start FigRo.cmd']
  : windows
    ? ['FigRo Connect.cjs', '--interactive']
    : ['Start FigRo.command'];
const options = {
  cwd: resolve(root, 'Connect'),
  windowsHide: true,
  env: {
    ...(winHost ? { SystemRoot: process.env.SystemRoot } : {}),
    PATH: dirname(process.execPath) + (winHost ? '' : ':/usr/bin:/bin'),
    ...(!winHost && windows ? {} : { NODE_OPTIONS: '--figro-invalid-inherited-option' }),
  },
};
const child = spawn(command, args, options);
let output = '';
child.stdout.on('data', (bytes) => {
  output += bytes.toString();
});
child.stderr.on('data', (bytes) => {
  output += bytes.toString();
});
const exit = once(child, 'close');
const stop = setTimeout(() => child.kill(), 45000);
async function printed(phrase) {
  while (!output.includes(phrase)) {
    if (child.exitCode !== null || child.signalCode !== null)
      throw Error(output || 'Launcher stopped unexpectedly.');
    await Promise.race([
      once(child.stdout, 'data'),
      exit.then(() => {
        if (!output.includes(phrase)) throw Error(output || 'Could not start Connect.');
      }),
    ]);
  }
}
let slow;
try {
  await printed('type Q and press Enter');
  assert.match(output, /Roblox sign-in is not configured/);
  const duplicate = spawnSync(command, args, {
    ...options,
    input: 'Q\r\n',
    timeout: 20000,
    encoding: 'utf8',
  });
  assert.ifError(duplicate.error);
  assert.equal(duplicate.status, 1, duplicate.stdout);
  assert.match(duplicate.stdout + duplicate.stderr, /port is in use.*Check Connect/);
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
  assert.equal(health.imageVerification, true);
  const { code, receiver } = await send('link/start', { client: 'studio' });
  const { sender } = await send('link/connect', { code });
  const layout = JSON.parse(Buffer.from(entries['Examples/Item shop.figro.json']).toString('utf8'));
  const { receipt } = await send('link/send', { sender, layout, track: true });
  assert.equal((await send('link/status', { sender, receipt })).state, 'waiting');
  const received = await send('link/receive', { receiver });
  assert.deepEqual(received.layout, layout);
  assert.equal(received.receipt, receipt);
  await send('link/report', { receiver, receipt, state: 'review' });
  assert.equal((await send('link/status', { sender, receipt })).state, 'review');
  await send('link/report', { receiver, receipt, state: 'partial' });
  assert.equal((await send('link/status', { sender, receipt })).state, 'partial');
  await send('link/close', { receiver });

  // Hold a real request open. Quitting must close the listeners and let the
  // existing response finish. A second invocation must not displace this one.
  slow = request(config.origin + '/v2/health', {
    method: 'POST',
    agent: false,
    headers: {
      'X-FigRo-Protocol': '2',
      'Content-Type': 'application/json',
      Expect: '100-continue',
      'Content-Length': 2,
      Connection: 'close',
    },
  });
  const sent = once(slow, 'continue');
  slow.flushHeaders();
  await sent;
  const response = once(slow, 'response');
  child.stdin.end('Q\r\n');
  await printed('Waiting for open requests');
  slow.end('{}');
  const [reply] = await response;
  let data = '';
  for await (const bytes of reply) data += bytes;
  assert.equal(reply.statusCode, 200);
  assert.equal(JSON.parse(data).version, config.version);
  const [exitCode] = await exit;
  assert.equal(exitCode, 0, output);
  assert.match(output, /Connect stopped/);
  console.log(
    name + ' launcher passed duplicate start, pairing, layout delivery, disconnect and graceful stop.',
  );
} finally {
  slow?.destroy();
  if (!child.stdin.destroyed && !child.stdin.writableEnded) child.stdin.end('Q\r\n');
  await exit;
  clearTimeout(stop);
}

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || undefined,
});
try {
  await freshInstall(browser, entries, name);
  await openReview(browser, resolve(root, 'Examples/Item shop review.html'));
  const page = await browser.newPage({ viewport: { width: 1250, height: 900 } });
  const network = [];
  await page.route(/^https?:/, (route) => {
    network.push(route.request().url());
    return route.abort();
  });
  await page.goto(pathToFileURL(resolve(root, 'START HERE.html')).href);
  assert.equal(await page.locator('#manual-setup').evaluate((el) => el.open), !windows);
  assert.equal((await page.locator('#install').innerText()).includes('Set up FigRo for Studio.cmd'), windows);
  assert(!/<!-- (transfer|studio-setup) -->|\{\{/.test(await page.content()));
  assert.equal(await page.locator('script').count(), 0);
  const connections = await page.locator('#transfer').innerText();
  assert.match(connections, /Connect\/Start FigRo\.cmd/);
  assert.equal(connections.includes('Start FigRo.command'), !windows);
  assert.equal(connections.includes('Install Node.js'), !windows);
  assert.equal(await page.locator('#restore').count(), windows ? 1 : 0);
  assert.equal(await page.locator('.actions a + a').getAttribute('href'), 'Examples/Item shop review.html');
  assert.match(await page.locator('#try').innerText(), /Add sample shop[\s\S]*Try sample shop/);
  assert.match(await page.locator('#try').innerText(), /Preview update[\s\S]*Add original shop/);
  assert.equal(await page.locator('#welcome').isChecked(), true);
  assert.equal(await page.locator('#try .welcome img').isVisible(), true);
  assert.equal(await page.locator('.checkpoint input:checked').count(), 0);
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
  assert.match(await page.locator('#styles').innerText(), /six changes[\s\S]*Level up v2\.figro\.json/);
  assert.match(await page.locator('#conflicts').innerText(), /Keep Studio[\s\S]*Use Figma/);
  assert.match(await page.locator('#artwork').innerText(), /Choose layout or ZIP[\s\S]*Review layout/);
  assert.match(await page.locator('#preview').innerText(), /Quest badges.figro.zip[\s\S]*Load Roblox images/);
  for (const width of [1250, 780, 375, 320]) {
    await page.setViewportSize({ width, height: 840 });
    for (const id of ['figma-ready', 'studio-ready', 'shop-ready', 'update-ready']) {
      const input = page.locator('#' + id);
      await input.press('Space');
      assert(await input.isChecked());
      await page.locator('.checkpoint').filter({ has: input }).locator('span').click();
      assert(!(await input.isChecked()));
    }
    for (const id of ['updated', 'selected', 'original']) {
      await page.locator('label[for="' + id + '"]').click();
      assert.equal(await page.locator('.demo figure:visible').count(), 1);
      assert(await page.locator('.demo figure.' + id + ' img').isVisible());
      assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    }
    await page.locator('#original').press('ArrowRight');
    assert(await page.locator('#updated').isChecked());
    if (width === 1250 || width === 375)
      await page.locator('.hero').screenshot({ path: 'test-results/guide-demo-' + width + '.png' });
    for (const id of ['welcome', 'figma', 'studio']) {
      await page.locator('label[for="' + id + '"]').click();
      assert(await page.locator('#' + id).isChecked());
      assert(await page.locator('figure.' + id + ' img').isVisible());
      assert.equal(await page.locator('#try .compare figure:visible').count(), 1);
      assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth), 'Overflow at ' + width);
    }
    for (const id of ['design', 'imported', 'gold']) {
      await page.locator('label[for="' + id + '"]').click();
      assert(await page.locator('#styles .' + id + ' img').isVisible());
      assert.equal(await page.locator('#styles figure:visible').count(), 1);
      assert(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
        'Reward overflow at ' + width,
      );
    }
    await page.locator('#gold').press('ArrowLeft');
    assert(await page.locator('#imported').isChecked());
    if (width === 1250 || width === 375)
      await page.locator('#styles').screenshot({ path: 'test-results/guide-styles-' + width + '.png' });
    for (const id of [
      'replace-figma',
      ...(windows ? ['restore'] : []),
      'saved-review',
      'image-check',
      'stop-upload',
      'upload-recovery',
    ]) {
      const toggle = page.locator('#' + id + ' summary');
      await toggle.click();
      assert(
        await page
          .locator('#' + id + ' p')
          .first()
          .isVisible(),
      );
      assert(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
        id + ' overflow at ' + width,
      );
      await toggle.click();
    }
    await page.locator('#recovery summary').click();
    assert.match(await page.locator('#recovery').innerText(), /Select in Explorer[\s\S]*TextButton/);
    for (const id of ['blocked', 'corrected', 'blocked']) {
      await page.locator('label[for="' + id + '"]').click();
      assert(await page.locator('#recovery .' + id + ' img').isVisible());
      assert.equal(await page.locator('#recovery figure:visible').count(), 1);
      assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    }
    if (width === 1250 || width === 375)
      await page.locator('#recovery').screenshot({ path: 'test-results/guide-recovery-' + width + '.png' });
    await page.locator('#recovery summary').click();
    if (width === 1250 || width === 375) {
      await page.locator('#try').screenshot({ path: 'test-results/guide-preview-' + width + '.png' });
      if (windows)
        await page.locator('#install').screenshot({ path: 'test-results/guide-install-' + width + '.png' });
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
