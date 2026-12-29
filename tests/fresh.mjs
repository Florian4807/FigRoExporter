// Exercise just the three Figma files a buyer extracts. Chromium runs the real
// UI. Figma drawing/storage and Roblox responses are isolated test doubles.
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { requirePlugin } from '../scripts/archive.mjs';
import { config } from '../scripts/config.mjs';
import fake from '../figma-plugin/tests/harness.cjs';
import { fixtureId, startFixture } from './owner-fixture.mjs';

const { unzipSync, strFromU8 } = requirePlugin('fflate');

async function extract(directory, files) {
  const names = ['Figma/code.js', 'Figma/manifest.json', 'Figma/ui.html'];
  assert.deepEqual(
    Object.keys(files)
      .filter((n) => n.startsWith('Figma/'))
      .sort(),
    names,
  );
  await mkdir(join(directory, 'Figma'));
  for (const name of names) await writeFile(join(directory, name), files[name], { flag: 'wx' });
  const plugin = join(directory, 'Figma');
  const manifest = JSON.parse(await readFile(join(plugin, 'manifest.json'), 'utf8'));
  assert.equal(manifest.api, '1.0.0');
  assert.equal(manifest.name, config.name);
  assert.equal(manifest.id, config.figmaId);
  assert.equal(manifest.main, 'code.js');
  assert.equal(manifest.ui, 'ui.html');
  assert.equal(manifest.documentAccess, 'dynamic-page');
  assert.deepEqual(manifest.editorType, ['figma']);
  assert.deepEqual(manifest.networkAccess.devAllowedDomains, [config.origin]);
  assert.deepEqual(manifest.networkAccess.allowedDomains, ['https://apis.roblox.com']);
  return {
    bundle: await readFile(join(plugin, manifest.main), 'utf8'),
    panel: pathToFileURL(join(plugin, manifest.ui)).href,
  };
}

async function walkthrough(page, files, plugin, service, name) {
  const errors = [],
    network = [],
    downloaded = [];
  page.setDefaultTimeout(7500);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('download', (item) => downloaded.push(item.suggestedFilename()));
  await page.route(/^https?:/, (route) => {
    network.push(route.request().url());
    return route.abort();
  });
  let chain = Promise.resolve();
  const h = fake.harness({
    bundle: plugin.bundle,
    fetch: service.fetch,
    receive: (message) => {
      chain = chain.then(() =>
        page.evaluate((message) => {
          if (message.bytes) message.bytes = Uint8Array.from(Object.values(message.bytes));
          for (const [key, bytes] of Object.entries(message.images || {})) {
            message.images[key] = Uint8Array.from(Object.values(bytes));
          }
          window.forward(message);
        }, message),
      );
    },
  });
  assert.equal(h.data.size, 0);
  await page.exposeFunction('mockHost', async (data) => {
    await h.ui.onmessage(data);
    await chain;
  });
  await page.addInitScript(() => {
    const post = window.postMessage.bind(window);
    window.forward = (msg) => post({ pluginMessage: msg }, '*');
    window.postMessage = (event) => window.mockHost(event.pluginMessage);
  });
  const click = (selector) => page.locator(selector).click();
  const visible = (selector) => page.locator(selector).waitFor({ state: 'visible' });
  const download = async (selector) => {
    const pending = page.waitForEvent('download');
    await click(selector);
    return readFile(await (await pending).path());
  };
  await page.goto(plugin.panel);
  await visible('#sample');
  await page.waitForFunction(() => document.querySelector('#version').textContent.length > 0);
  await chain;
  assert.equal(h.last('init').version, config.version);
  assert.equal(h.last('connection').account, null);
  assert.equal(h.last('connection').profiles.length, 0);
  assert.equal(h.calls.length, 0);

  const sample = unzipSync(files['Examples/Quest badges.figro.zip']);
  const pngs = Object.entries(sample)
    .filter(([file]) => file.endsWith('.png'))
    .map(([, data]) => data);
  let pixels = pngs[0];
  const badge = fake.imageNode('28:9', 'Quest icon');
  badge.resize(96, 96);
  const root = fake.layer('28:8', 'Quest', 'FRAME', [badge]);
  root.resize(96, 96);
  badge.exportAsync = root.exportAsync = async () => pixels;
  h.select(root);
  await visible('#export:enabled');
  await click('#export');
  const archive = unzipSync(await download('#zip'));
  const offline = JSON.parse(strFromU8(archive['Quest.figro.json']));
  assert.deepEqual(archive['images/' + offline.imageOrder[0]], pixels);
  assert.equal(h.calls.length, 0);
  await click('#done');
  await click('#tab-images');
  await visible('.thumb img');

  const authorize = async (key, replace = false) => {
    if (replace) {
      await click('#fix-access');
      await visible('#key');
      assert.equal(await page.inputValue('#kind'), 'group');
      assert.equal(await page.inputValue('#owner-id'), fixtureId);
      assert.equal(await page.inputValue('#key'), '');
    } else {
      await click('#export');
      await click('#file');
    }
    await visible('#key');
    assert.equal(await page.isChecked('#remember'), false);
    await page.selectOption('#kind', 'group');
    await page.fill('#owner-id', fixtureId);
    await page.fill('#key', key);
    await click('#use-key');
    await visible('#upload');
    assert((await page.locator('#modal').innerText()).includes('Group ' + fixtureId));
    assert.equal(h.data.has('figro.profiles.v2'), false);
  };
  const blocked = async (name, reason, button = '#upload') => {
    await click(button);
    await page.locator('#problem-detail').filter({ hasText: reason }).waitFor();
    await visible('#offline');
    assert.match(await page.locator('#modal').innerText(), reason);
    assert.deepEqual(downloaded, ['Quest.figro.zip']);
    assert(!h.calls.some((c) => c.route === 'link/send'));
    assert.doesNotMatch(JSON.stringify(h.messages), /fixture-(?:read|write|both)|fixture upstream detail/);
    assert(await page.locator('#modal').evaluate((el) => el.scrollWidth <= el.clientWidth));
    await page.screenshot({ path: 'test-results/fresh-' + name + '.png', animations: 'disabled' });
  };
  const disconnect = async () => {
    await click('#close');
    await click('#settings');
    await click('#manage');
    await click('#logout');
    await page.locator('#dialog').waitFor({ state: 'hidden' });
    assert.equal(h.last('connection').account, null);
  };

  await authorize('fixture-read');
  assert.equal(service.counters.deniedWrites, 0);
  await blocked('write-denied', /denied upload access/i);
  assert.equal(service.counters.created, 0);
  await authorize('fixture-write', true);
  await blocked('read-denied', /denied image verification/i);
  assert.equal(service.counters.created, 1);
  await disconnect();
  await page.setViewportSize({ width: 680, height: 480 });
  await authorize('fixture-both');
  await blocked('pending', /Moderation pending/);
  await blocked('rejected', /Roblox rejected/, '#recheck');
  assert.equal(h.calls.at(-1).route, 'assets/inspect');
  assert.equal(await page.locator('#review-images').innerText(), 'Select layer in Figma');
  await click('#review-images');
  await visible('#asset');
  assert.equal(h.page.selection[0].id, badge.id);
  await click('#export');
  await click('#file');
  await blocked('rejected-again', /Roblox rejected/);
  assert.equal(service.counters.created, 1);
  const fallback = unzipSync(await download('#offline'));
  assert.deepEqual(fallback['images/' + offline.imageOrder[0]], pixels);
  assert.equal(service.counters.created, 1);
  await click('#done');
  pixels = pngs[1];
  await h.message('refresh');
  await chain;
  await click('#export');
  await click('#file');
  const layout = JSON.parse(await download('#upload'));
  await visible('#done');
  assert.equal(layout.documentId, offline.documentId);
  assert.equal(layout.root.children[0].assetId, 'rbxassetid://99000000000000000002');
  assert.deepEqual(downloaded, ['Quest.figro.zip', 'Quest.figro.zip', 'Quest.figro.json']);
  assert.deepEqual(service.counters, { deniedWrites: 1, created: 2, inspections: 4, deniedReads: 1 });
  assert.deepEqual(errors, []);
  assert.deepEqual(network, []);
  assert.deepEqual(h.urls, []);
  console.log(
    name +
      ' fresh extracted Figma files passed offline ZIP, denied access, pending, rejection and replacement using simulated hosts.',
  );
}

export async function freshInstall(browser, files, name) {
  const directory = await mkdtemp(join(tmpdir(), 'FigRo clean – 新規 '));
  try {
    const plugin = await extract(directory, files);
    const service = await startFixture();
    try {
      const page = await browser.newPage({ viewport: { width: 1040, height: 684 }, acceptDownloads: true });
      try {
        await walkthrough(page, files, plugin, service, name);
      } finally {
        await page.close();
      }
    } finally {
      service.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
