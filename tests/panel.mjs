// Real compiled HTML + compiled Figma sandbox. Host drawing and selection APIs are simulated.
import { createRequire } from 'node:module';
import { mkdir, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(new URL('../figma-plugin/package.json', import.meta.url));
const { chromium } = require('playwright-core');
const { unzipSync, strFromU8 } = require('fflate');
const { harness, imageNode } = require('./tests/harness.cjs');
await mkdir('test-results', { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || undefined,
});

// Figma desktop sends sandbox replies from the editor above an intermediate
// bridge. Exercise browser-provided source/origin values, without contacting Figma.
async function desktopBridge(origin, trusted) {
  const host = await browser.newPage();
  host.setDefaultTimeout(5000);
  await host.route('**/*', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<iframe></iframe><iframe></iframe>' }),
  );
  await host.goto(origin);
  const [bridge, sibling] = host.mainFrame().childFrames();
  await bridge.evaluate(
    (html) => {
      const frame = document.createElement('iframe');
      frame.sandbox = 'allow-scripts';
      frame.srcdoc = html;
      document.body.appendChild(frame);
    },
    await readFile('figma-plugin/ui.html', 'utf8'),
  );
  const [panel] = bridge.childFrames();
  await panel.locator('#pair svg').waitFor({ state: 'attached' });
  // Record the arrival of each event after the plugin's listener has run.
  await panel.evaluate(() => {
    window.addEventListener('message', (event) => {
      window.lastVersion = event.data?.pluginMessage?.version;
    });
  });
  async function check(sender, version, expected) {
    await sender.evaluate((version) => {
      window.top.frames[0].frames[0].postMessage(
        { pluginMessage: { type: 'init', version, classes: [] } },
        '*',
      );
    }, version);
    await panel.waitForFunction((v) => window.lastVersion === v, version);
    assert.equal(await panel.locator('#version').textContent(), expected);
  }
  await check(bridge, '7.0.1', '7.0');
  await check(sibling, '7.1.1', '7.0');
  await check(host, '7.2.1', trusted ? '7.2' : '7.0');
  await host.close();
}

try {
  await desktopBridge('https://www.figma.com/', true);
  await desktopBridge('https://www.figma.com.invalid/', false);
  const page = await browser.newPage({ viewport: { width: 1040, height: 684 }, acceptDownloads: true });
  page.setDefaultTimeout(5000);
  const errors = [],
    external = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/^https?:/, (route) => {
    external.push(route.request().url());
    return route.abort();
  });
  let drawing,
    chain = Promise.resolve();
  const h = harness({
    receive: (msg) => {
      chain = chain.then(() =>
        page.evaluate(
          ([msg, png]) => {
            if (msg.bytes) msg.bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
            if (msg.images)
              for (const [k, v] of Object.entries(msg.images))
                msg.images[k] = Uint8Array.from(Object.values(v));
            window.forward(msg);
          },
          [msg, drawing],
        ),
      );
    },
  });
  await page.exposeFunction('mockHost', async (data) => {
    await h.ui.onmessage(data);
    await chain;
  });
  await page.addInitScript(() => {
    const original = window.postMessage.bind(window);
    window.forward = (msg) => original({ pluginMessage: msg }, '*');
    window.postMessage = (data) => window.mockHost(data.pluginMessage);
  });
  await page.goto(pathToFileURL(resolve('figma-plugin/ui.html')).href);
  const screenshot = async (name) => {
    await page.screenshot({ path: 'test-results/' + name + '.png' });
    assert.equal(
      await page.evaluate(() => document.body.scrollWidth > innerWidth),
      false,
      'Horizontal overflow on ' + name,
    );
  };
  const click = (selector) => page.locator(selector).click();
  const visible = (selector) => page.locator(selector).waitFor({ state: 'visible' });
  await visible('#illustration svg');
  drawing = await page.evaluate(async () => {
    const image = new Image();
    image.src =
      'data:image/svg+xml;charset=utf-8,' +
      encodeURIComponent(
        document.querySelector('#illustration').innerHTML.replace('width="100%"', 'width="760" height="456"'),
      );
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 760;
    canvas.height = 456;
    canvas.getContext('2d').drawImage(image, 0, 0);
    return canvas.toDataURL().split(',')[1];
  });
  await screenshot('figma-start');
  await click('#sample');
  await visible('#art:not([hidden])');
  await page.locator('#toast').waitFor({ state: 'hidden', timeout: 6000 });
  await screenshot('figma-workspace');
  assert.equal(await page.locator('#image-count').textContent(), '0');
  await click('#find');
  await page.fill('#search', 'buy');
  await page.locator('.inspect').first().click();
  await page.waitForFunction(() => document.querySelector('#name')?.value === 'Buy');
  await page.fill('#name', 'Confirm');
  await page.press('#name', 'Enter');
  await page.waitForFunction(() => document.querySelector('#name')?.value === 'Confirm');
  await click('#find');
  await page.setViewportSize({ width: 800, height: 600 });
  await screenshot('figma-compact');
  assert((await page.locator('#view').boundingBox()).height > 400);
  await page.setViewportSize({ width: 680, height: 480 });
  await screenshot('figma-minimum');
  await page.setViewportSize({ width: 1040, height: 684 });
  await click('#export');
  await screenshot('figma-export');
  await click('#copy');
  await visible('#done');
  const layout = JSON.parse(await page.locator('textarea').inputValue());
  assert.equal(layout.root.name, 'Item shop');
  assert(JSON.stringify(layout).includes('"name":"Confirm"'));
  await click('#done');
  const root = h.page.children[0];
  root.appendChild(imageNode('500:1', 'Shop icon', 7));
  await h.message('refresh');
  await chain;
  await click('#tab-images');
  await visible('.thumb img');
  await click('.item');
  await visible('#asset');
  await screenshot('figma-images');
  await click('#export');
  const nextDownload = page.waitForEvent('download');
  await click('#zip');
  const zip = await nextDownload;
  assert.equal(zip.suggestedFilename(), 'Item shop.figro.zip');
  const archive = unzipSync(await readFile(await zip.path()));
  const packaged = JSON.parse(strFromU8(archive['Item shop.figro.json']));
  assert(archive['images/' + packaged.imageOrder[0]].length);
  await click('#done');
  assert.equal(h.calls.length, 0);
  await click('#export');
  await click('#file');
  await visible('#key');
  await screenshot('figma-account');
  const offlineFallback = page.waitForEvent('download');
  await click('#offline');
  assert.equal((await offlineFallback).suggestedFilename(), 'Item shop.figro.zip');
  assert.equal(h.uploads.length, 0);
  await click('#done');
  await click('#export');
  await click('#file');
  await visible('#key');
  await page.selectOption('#kind', 'group');
  await page.fill('#owner-id', '987');
  await page.fill('#key', 'dummy');
  await click('#use-key');
  await visible('#upload');
  assert.match(await page.locator('#modal').textContent(), /Group 987/);
  assert.equal(h.uploads.length, 0);
  const fileDownload = page.waitForEvent('download');
  await click('#upload');
  const layoutFile = await fileDownload;
  assert.equal(layoutFile.suggestedFilename(), 'Item shop.figro.json');
  await click('#done');
  assert.equal(h.uploads.length, 1);
  assert.equal(h.uploads[0].headers['X-FigRo-Owner'], 'group:987');
  await click('#pair');
  await page.fill('#code', 'ABCD2-34567');
  await click('#link');
  await visible('#pair.connected');
  await click('#export');
  await click('#send');
  await click('#upload');
  await visible('#done');
  assert.equal(h.calls.at(-1).route, 'link/send');
  assert.equal(h.uploads.length, 1);
  await click('#done');
  await click('#settings');
  await click('#manage');
  await click('#logout');
  await page.locator('#dialog').waitFor({ state: 'hidden' });
  await click('#help');
  await visible('#shop');
  assert(
    await page.locator('#modal').evaluate((el) => el.scrollWidth <= el.clientWidth),
    'Help dialog overflowed',
  );
  await click('#close');
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  console.log(
    'Panel passed at 1040, 800 and 680 px. Copy, ZIP, group confirmation, layout file and pairing succeeded.',
  );
} finally {
  await browser.close();
}
