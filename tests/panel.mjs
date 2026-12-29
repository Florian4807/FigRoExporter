// Real compiled HTML + compiled Figma sandbox. Host drawing and selection APIs are simulated.
import { createRequire } from 'node:module';
import { mkdir, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { saveReview } from './handoff.mjs';
import { checkText, diagnostics, keyboard, theme, welcome } from './appearance.mjs';

const require = createRequire(new URL('../figma-plugin/package.json', import.meta.url));
const { chromium } = require('playwright-core');
const { unzipSync, strFromU8 } = require('fflate');
const { harness, imageNode, layer } = require('./tests/harness.cjs');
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
      chain = chain
        .then(() =>
          page.evaluate(
            ([msg, png]) => {
              if (msg.bytes)
                msg.bytes =
                  msg.type === 'thumbnail'
                    ? Uint8Array.from(Object.values(msg.bytes))
                    : Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
              if (msg.images)
                for (const [k, v] of Object.entries(msg.images))
                  msg.images[k] = Uint8Array.from(Object.values(v));
              window.forward(msg);
            },
            [msg, drawing],
          ),
        )
        .catch((e) => errors.push(e.message));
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
    await page.mouse.move(5, 5);
    await page.screenshot({ path: 'test-results/' + name + '.png', animations: 'disabled' });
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
        document
          .querySelector('#illustration')
          .innerHTML.replace('width="100%"', 'width="1440" height="864"'),
      );
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 1440;
    canvas.height = 864;
    canvas.getContext('2d').drawImage(image, 0, 0);
    return canvas.toDataURL().split(',')[1];
  });
  await screenshot('figma-start');
  assert.equal(h.ui.options.themeColors, true);
  await welcome(page, screenshot);
  assert.equal(h.page.children.length, 0);
  assert.equal(h.calls.length, 0);
  await click('#sample');
  await visible('#art:not([hidden])');
  await page.locator('#toast').waitFor({ state: 'hidden', timeout: 6000 });
  await screenshot('figma-workspace');
  await checkText(page, 'body');
  await theme(page, true);
  await screenshot('figma-workspace-light');
  await keyboard(page, h);
  await saveReview(page, h, browser, screenshot);
  await checkText(page, 'body');
  await theme(page, false);
  assert.equal(await page.locator('#image-count').textContent(), '0');
  await click('#offset');
  const deviceCount = Number(await page.locator('#issue-count').textContent());
  assert(deviceCount > 0 && deviceCount <= 4);
  await click('#tab-review');
  assert.match(
    await page.locator('#review .hint.warning').textContent(),
    new RegExp(deviceCount + ' device warning'),
  );
  await click('[data-device="desktop"]');
  assert.equal(Number(await page.locator('#issue-count').textContent()), deviceCount);
  assert.match(await page.locator('#device-result').textContent(), /3 controls checked/);
  await click('#scale');
  await page.selectOption('#device', 'tablet');
  await visible('#device-result');
  assert.match(await page.locator('#device-result').textContent(), /3 controls checked/);
  assert.equal(await page.locator('.touch-zone').count(), 2);
  assert.equal(await page.locator('#scale').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#offset').getAttribute('aria-pressed'), 'false');
  await screenshot('figma-tablet');
  await click('#device-result');
  assert.equal(await page.locator('.control-report').count(), 3);
  await screenshot('figma-review');
  await click('[data-device="phone"]');
  await click('#offset');
  assert.match(await page.locator('#device-result').textContent(), /warning/);
  await screenshot('figma-phone-pixels');
  await click('#device-result');
  await visible('.device-review p.warn');
  await click('#scale');
  await page.getByRole('button', { name: /Speed tonic \/ Buy/ }).click();
  await page.waitForFunction(() => document.querySelector('#name')?.value === 'Buy');
  const auto = page.locator('#class option[value="Auto"]');
  assert.equal(await page.inputValue('#class'), 'TextButton');
  assert.equal(await auto.textContent(), 'Auto · Frame');
  await page.selectOption('#class', 'TextBox');
  await page.waitForSelector('#class option[selected][value="TextBox"]', { state: 'attached' });
  assert.equal(await auto.textContent(), 'Auto · Frame');
  await click('#reset');
  await page.waitForFunction(() => document.querySelector('#class')?.value === 'Auto');
  assert.equal(await auto.textContent(), 'Auto · Frame');
  assert.equal(await page.inputValue('#name'), 'Buy');
  assert.equal(await page.locator('#export').textContent(), 'Export Item shop');
  await page.selectOption('#class', 'TextButton');
  await page.waitForSelector('#class option[selected][value="TextButton"]', { state: 'attached' });
  assert.equal(await page.locator('#issue-count').textContent(), '0');
  const outline = await page.locator('#outline').boundingBox();
  assert(outline.width > 0 && outline.height > 0);
  await page.mouse.click(outline.x + outline.width / 2, outline.y + outline.height / 2);
  await page.waitForFunction(() => document.querySelector('#name')?.value === 'Price');
  await page.selectOption('#device', 'canvas');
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
  await page.selectOption('#device', 'wide');
  await screenshot('figma-minimum-phone');
  const rail = await page.locator('#right').boundingBox();
  const lock = await page.locator('#aspect').boundingBox();
  assert(lock.y + lock.height <= rail.y + rail.height, 'Inspector fits at minimum size');
  const canvas = await page.locator('#preview').boundingBox();
  const zoom = await page.locator('#zoom').boundingBox();
  assert(zoom.x >= canvas.x && zoom.x + zoom.width <= canvas.x + canvas.width);
  await page.selectOption('#device', 'canvas');
  await page.setViewportSize({ width: 1040, height: 684 });
  await click('#export');
  await screenshot('figma-export');
  await click('#only-selection');
  assert.equal(await page.getAttribute('#only-selection', 'aria-pressed'), 'true');
  await screenshot('figma-selection');
  await click('#copy');
  await visible('#done');
  const patch = JSON.parse(await page.locator('textarea').inputValue());
  assert.equal(patch.figmaVersion, '2.1-selection');
  assert.equal(patch.selection.length, 1);
  assert.equal(patch.root.children.length, 1);
  assert(!JSON.stringify(patch).includes('"name":"Caption"'));
  await click('#done');
  await click('#export');
  assert.equal(await page.getAttribute('#whole-screen', 'aria-pressed'), 'true');
  await click('#copy');
  await visible('#done');
  const layout = JSON.parse(await page.locator('textarea').inputValue());
  assert.equal(layout.root.name, 'Item shop');
  assert(JSON.stringify(layout).includes('"name":"Confirm"'));
  await click('#done');
  const root = h.page.children[0];
  const icon = imageNode('500:1', 'Shop icon', 7);
  const png = Buffer.from(
    await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 80;
      canvas.height = 40;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ff9972';
      ctx.fillRect(0, 0, 80, 40);
      return canvas.toDataURL().split(',')[1];
    }),
    'base64',
  );
  icon.exportAsync = async () => new Uint8Array(png);
  root.appendChild(icon);
  await h.message('refresh');
  await chain;
  await click('#tab-images');
  await visible('.thumb img');
  await click('.item');
  await visible('#asset');
  const secondIcon = imageNode('500:2', 'Another icon', 8);
  root.appendChild(secondIcon);
  for (const id of [icon.id, secondIcon.id]) {
    await h.message('refresh');
    await h.message('metadata', { id, field: 'asset', value: '345&version=2' });
  }
  await chain;
  await visible('details.relink summary');
  await page.selectOption('#asset-filter', 'shared');
  assert.equal(await page.locator('#images .item:visible').count(), 2);
  await page.fill('#asset-query', 'another');
  assert.equal(await page.locator('#images .item:visible').count(), 1);
  await page.fill('#asset-query', '');
  await click('details.relink summary');
  await page.fill('#new-shared', '345&version=3');
  await visible('#images [data-thumb="500:2"] svg');
  await visible('#images .thumb img');
  assert.equal(await page.locator('#images .thumb img').count(), 1);
  await page.locator('#replace-shared').scrollIntoViewIfNeeded();
  await screenshot('figma-linked');
  await click('#replace-shared');
  await page.waitForFunction(() => document.querySelector('#asset')?.value === '345&version=3');
  assert.equal(icon.getPluginData('figroAssetId'), '345&version=3');
  assert.equal(secondIcon.getPluginData('figroAssetId'), '345&version=3');
  await page.selectOption('#asset-filter', 'all');
  secondIcon.remove();
  await h.message('metadata', { id: icon.id, field: 'asset', value: '' });
  await chain;
  await click('.item');
  await visible('#asset');
  await screenshot('figma-images');
  await click('#export');
  const nextDownload = page.waitForEvent('download');
  await click('#zip');
  const zip = await nextDownload;
  assert.equal(zip.suggestedFilename(), 'Item shop.figro.zip');
  const raw = await readFile(await zip.path());
  const archive = unzipSync(raw);
  const packaged = JSON.parse(strFromU8(archive['Item shop.figro.json']));
  const file = 'images/' + packaged.imageOrder[0];
  assert.deepEqual(Buffer.from(archive[file]), png);
  assert.equal(Object.keys(archive).length, 2);
  const preview = raw.indexOf(file) + Buffer.byteLength(file);
  assert.equal(raw.readUInt16LE(preview), 0x5246);
  assert.equal(raw.readUInt16LE(preview + 2), 6401);
  assert.equal(raw[preview + 4], 1);
  const pixel = (x, y) =>
    Array.from(raw.subarray(preview + 5 + 4 * (y * 40 + x), preview + 9 + 4 * (y * 40 + x)));
  assert.deepEqual(pixel(20, 20), [255, 153, 114, 255]);
  assert.deepEqual(pixel(20, 2), [0, 0, 0, 0]);
  assert.match(await page.locator('#modal').textContent(), /Open the ZIP/);
  const downloadAgain = page.waitForEvent('download');
  await click('#again');
  assert.deepEqual(await readFile(await (await downloadAgain).path()), raw);
  await click('#done');
  assert.equal(h.calls.length, 0);
  await click('#export');
  await click('#file');
  await visible('#key');
  await screenshot('figma-account');
  await checkText(page, '#dialog');
  await theme(page, true);
  await checkText(page, '#dialog');
  await theme(page, false);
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
  assert.equal(await page.locator('#dialog-title').textContent(), 'Review 1 new upload');
  assert.match(await page.locator('.plan-summary').textContent(), /1 new image/);
  assert.equal(await page.locator('#upload-list [data-stage]').textContent(), 'New');
  await screenshot('figma-upload-review');
  await checkText(page, '#dialog');
  await theme(page, true);
  await screenshot('figma-upload-light');
  await checkText(page, '#dialog');
  await theme(page, false);
  assert.equal(h.uploads.length, 0);
  h.service.moderation = 'pending';
  const writing = Promise.withResolvers(),
    receipt = Promise.withResolvers();
  h.service.holdUpload = () => {
    writing.resolve();
    return receipt.promise;
  };
  await click('#upload');
  await writing.promise;
  await chain;
  await visible('#stop-export');
  await page.waitForFunction(
    () => document.querySelector('#progress-text')?.innerText === 'Uploading Shop icon…',
  );
  assert.equal(await page.locator('#progress-text').innerText(), 'Uploading Shop icon…');
  assert.equal(await page.locator('#progress').getAttribute('value'), null);
  assert.doesNotMatch(await page.locator('#images').innerText(), /fr[a-f0-9]{24}/);
  await screenshot('figma-upload-active');
  await click('#stop-export');
  assert(await page.locator('#stop-export').isDisabled());
  assert(await page.locator('#close').isDisabled());
  await screenshot('figma-stopping');
  receipt.resolve();
  delete h.service.holdUpload;
  await visible('#done');
  assert.equal(await page.locator('#dialog-title').innerText(), 'Export stopped');
  assert.match(await page.locator('#modal').textContent(), /saved progress for 1 upload request/);
  assert.equal(h.uploads.length, 1);
  assert.equal(h.calls.at(-1).route, 'assets/upload');
  await screenshot('figma-stopped');
  await click('#retry');
  await click('#file');
  await visible('#upload');
  assert.equal(await page.locator('#upload-list [data-stage]').textContent(), 'Verify');
  await click('#upload');
  await visible('#retry');
  assert.equal(await page.locator('#dialog-title').innerText(), 'Waiting for Roblox');
  assert.match(await page.locator('#modal').textContent(), /Moderation pending for image 101/);
  assert(await page.locator('#images').getByText('Pending', { exact: true }).isVisible());
  assert.equal(await page.locator('#modal .issue-state').innerText(), 'Pending');
  assert.equal(h.uploads.length, 1);
  await screenshot('figma-moderation');
  h.service.moderation = 'approved';
  const beforeStatus = h.calls.length;
  await click('#recheck');
  await visible('#resume-export');
  assert.deepEqual(
    h.calls.slice(beforeStatus).map((c) => c.route),
    ['assets/inspect'],
  );
  assert.equal(await page.locator('#dialog-title').textContent(), 'Image approved');
  await screenshot('figma-approved');
  await click('#resume-export');
  await click('#file');
  await visible('#upload');
  assert.equal(await page.locator('#dialog-title').textContent(), 'Reuse approved images');
  assert.match(await page.locator('.plan-summary').textContent(), /No new uploads/);
  await screenshot('figma-reuse');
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
  h.service.track = true;
  await click('#export');
  await click('#send');
  await click('#upload');
  await visible('#done');
  assert.equal(h.calls.at(-1).route, 'link/send');
  assert.equal(await page.locator('#dialog-title').innerText(), 'Waiting for Studio');
  assert(!JSON.stringify(h.messages).includes('r'.repeat(43)));
  await page.locator('#delivery[data-status="review"]').waitFor();
  await page.screenshot({ path: 'test-results/figma-receipt.png' });
  h.service.status = 'applied';
  await page.locator('#delivery[data-status="applied"]').waitFor();
  assert.equal(await page.locator('#dialog-title').innerText(), 'Applied in Studio');
  await page.screenshot({ path: 'test-results/figma-applied.png' });
  assert.equal(h.uploads.length, 1);
  await click('#done');
  h.service.status = 'dismissed';
  await click('#export');
  await click('#send');
  await click('#upload');
  await visible('#done');
  await page.evaluate(() => window.forward({ type: 'delivery', id: 1, status: 'applied' }));
  assert.equal(await page.locator('#dialog-title').innerText(), 'Waiting for Studio');
  await click('#done');
  const polls = h.calls.filter((x) => x.route === 'link/status').length;
  await page.waitForTimeout(1950);
  assert.equal(h.calls.filter((x) => x.route === 'link/status').length, polls);
  h.service.track = false;
  await click('#export');
  await click('#send');
  await click('#upload');
  await visible('#done');
  assert.equal(await page.locator('#dialog-title').innerText(), 'Queued for Studio');
  assert.equal(await page.locator('#delivery').count(), 0);
  await click('#done');

  // A lost response offers a safe match and a separately confirmed, scoped reset.
  await page.setViewportSize({ width: 680, height: 480 });
  h.service.loseResponse = true;
  for (const retry of [false, true]) {
    if (!retry) {
      icon.exportAsync = async () => new Uint8Array([...png, 1]);
      await h.message('refresh');
      await chain;
    }
    await click('#export');
    await click('#file');
    await click('#upload');
    await visible('#match-image');
    assert.equal(h.uploads.length, 2);
    assert.equal(await page.locator('#dialog-title').textContent(), 'Check Creator Dashboard');
    await click('#no-asset');
    assert(await page.locator('#release-image').isDisabled());
    await click('#checked-owner');
    assert(await page.locator('#release-image').isEnabled());
    await screenshot('figma-uncertain-reset');
    if (!retry) {
      await click('#back-to-image');
      await screenshot('figma-uncertain');
      await click('#close');
      continue;
    }
    await click('#release-image');
    await visible('#resume-export');
    assert.equal(h.uploads.length, 2);
    assert.deepEqual(Object.values(h.data.get('figro.uploads.v2')), ['rbxassetid://101']);
    await click('#done');
  }
  await click('#export');
  await click('#file');
  await click('#upload');
  await visible('#match-image');
  assert.equal(h.uploads.length, 3);
  await page.fill('#match-image', '0');
  await click('#match-asset');
  assert(await page.locator('#match-image:invalid').isVisible());
  await page.fill('#match-image', '502');
  await page.locator('#match-image').press('Enter');
  await visible('#resume-export');
  assert.equal(h.uploads.length, 3);
  assert.equal(h.calls.at(-1).route, 'assets/inspect');
  assert.deepEqual(Object.values(h.data.get('figro.uploads.v2')), ['rbxassetid://101', 'rbxassetid://502']);
  h.service.loseResponse = false;
  await click('#done');

  // Novel, duplicate and reusable images must all be visible before confirming.
  const callsBeforeReview = h.calls.length;
  const extraImages = [];
  for (let n = 2; n <= 7; n++) {
    const art = imageNode('88:' + n, n === 2 ? 'Very long · '.repeat(50) : 'Badge ' + n, n);
    art.exportAsync = async () => Uint8Array.from([...png, n === 7 ? 2 : n]);
    root.appendChild(art);
    extraImages.push(art);
  }
  await h.message('refresh');
  await chain;
  await click('#export');
  await click('#file');
  await visible('#upload-list');
  assert.equal(await page.locator('#dialog-title').innerText(), 'Review 5 new uploads');
  assert.match(await page.locator('.plan-summary').innerText(), /5 new images .*1 ready/);
  assert.match(await page.locator('#modal').innerText(), /7 layers share 6 unique images/);
  assert(await page.locator('#modal').evaluate((el) => el.scrollWidth <= el.clientWidth));
  const controlsInView = () =>
    page.evaluate(() =>
      ['#upload', '#offline'].every((selector) => {
        const button = document.querySelector(selector);
        const rect = button.getBoundingClientRect();
        return (
          rect.top >= 0 &&
          rect.bottom < innerHeight &&
          document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2) === button
        );
      }),
    );
  assert(await controlsInView());
  await screenshot('figma-review-short');
  await click('#page-next');
  await click('#page-next');
  assert.equal(await page.locator('#page-count').innerText(), '5–6 of 6');
  assert(await page.locator('#page-next').isDisabled());
  await click('#page-prev');
  await click('#page-prev');
  assert.equal(await page.locator('#page-count').innerText(), '1–2 of 6');
  assert(await page.locator('#page-prev').isDisabled());
  await click('#close');
  await page.setViewportSize({ width: 1040, height: 684 });
  await click('#export');
  await click('#file');
  await visible('#upload-list');
  assert(await controlsInView());
  await screenshot('figma-review-batch');
  extraImages[2].exportAsync = async () => Uint8Array.from([...png, 44]);
  await click('#upload');
  await visible('#retry');
  assert.match(await page.locator('#modal').innerText(), /changed.*Review the images/);
  assert.equal(h.calls.length, callsBeforeReview);
  await click('#close');
  extraImages.forEach((entry) => entry.remove());
  const oversized = layer('89:1', 'Player notes', 'TEXT');
  oversized.characters = '楽'.repeat(700000);
  root.appendChild(oversized);
  await h.message('refresh');
  await chain;
  await click('#export');
  await click('#send');
  await visible('#save-layout');
  assert.equal(h.calls.length, callsBeforeReview);
  await click('#save-layout');
  await visible('#upload');
  assert.equal(await page.locator('#upload').innerText(), 'Download layout');
  await click('#close');
  oversized.remove();
  await h.message('refresh');
  await chain;
  await page.setViewportSize({ width: 1040, height: 684 });
  await diagnostics(page, h, screenshot);
  await click('#manage');
  await click('#logout');
  await page.locator('#dialog').waitFor({ state: 'hidden' });
  await click('#account');
  await visible('#login');
  await click('#close');
  delete h.service.check;
  await click('#account');
  await visible('#key');
  assert(await page.locator('#login').isHidden());
  await click('#close');
  await click('#help');
  await visible('#shop');
  assert(
    await page.locator('#modal').evaluate((el) => el.scrollWidth <= el.clientWidth),
    'Help dialog overflowed',
  );
  await click('#shop');
  await page.waitForFunction(() => document.querySelector('#image-count').textContent === '0');
  await click('#export');
  await click('#copy');
  await visible('#try-revision');
  const original = JSON.parse(await page.locator('textarea').inputValue());
  await click('#try-revision');
  await screenshot('figma-second-import');
  await click('#cancel-revision');
  await click('#export');
  await click('#copy');
  assert.deepEqual(JSON.parse(await page.locator('textarea').inputValue()), original);
  await click('#try-revision');
  await click('#revise-sample');
  await page.locator('#dialog').waitFor({ state: 'hidden' });
  assert.match(await page.locator('#toast').textContent(), /325/);
  await click('#export');
  await click('#copy');
  await visible('#done');
  const edited = JSON.parse(await page.locator('textarea').inputValue());
  assert.equal(edited.root.id, original.root.id);
  assert.equal(edited.documentId, original.documentId);
  assert(JSON.stringify(edited).includes('"characters":"325"'));
  assert.equal(await page.locator('#try-revision').count(), 0);
  await click('#done');
  await page.setViewportSize({ width: 680, height: 480 });
  await click('#help');
  await visible('#level');
  assert(await page.locator('#modal').evaluate((el) => el.scrollWidth <= el.clientWidth));
  await click('#level');
  await page.waitForFunction(() => document.querySelector('#export')?.textContent.includes('Level up'));
  await click('#find');
  await page.fill('#search', 'headline');
  await page.locator('.inspect').first().click();
  await visible('#heading');
  assert(await page.locator('#heading').isChecked());
  await page.selectOption('#textFit', 'ellipsis');
  await page.waitForSelector('#heading', { state: 'detached' });
  await page.waitForSelector('#textFit option[value=ellipsis][selected]', { state: 'attached' });
  await page.locator('#textFit').scrollIntoViewIfNeeded();
  await screenshot('figma-type');
  await page.selectOption('#textFit', 'scale');
  await page.waitForSelector('#heading[checked]');
  await click('#heading');
  await page.waitForSelector('#heading:not([checked])');
  await click('#heading');
  await page.waitForSelector('#heading[checked]');
  await click('#export');
  await click('#copy');
  await visible('#try-revision');
  const level = JSON.parse(await page.locator('textarea').inputValue());
  const ctl = (root) => root.children.find((n) => n.name === 'Continue');
  assert.deepEqual(ctl(level.root).cornerRadii, [30, 10, 30, 10]);
  assert.equal(level.root.children.find((n) => n.name === 'Headline').richText, 'Level up!');
  await click('#try-revision');
  assert.match(await page.locator('#modal').innerText(), /button gold/);
  await click('#revise-sample');
  await page.locator('#dialog').waitFor({ state: 'hidden' });
  await click('#export');
  await click('#copy');
  await visible('#done');
  const changed = JSON.parse(await page.locator('textarea').inputValue());
  assert.equal(changed.root.id, level.root.id);
  assert.equal(ctl(changed.root).id, ctl(level.root).id);
  assert.equal(ctl(changed.root).cornerRadii, undefined);
  assert.equal(ctl(changed.root).strokes, undefined);
  assert.equal(await page.locator('#try-revision').count(), 0);
  await click('#done');
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  console.log(
    'Panel passed at 1040, 800 and 680 px. Copy, ZIP, group confirmation, layout file and pairing succeeded.',
  );
} finally {
  await browser.close();
}
