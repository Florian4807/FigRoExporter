import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { reviewPage } from '../figma-plugin/src/handoff.mjs';
import { sampleReview } from '../scripts/sample-review.mjs';
import { checkText } from './appearance.mjs';

export async function openReview(browser, path, capture = false) {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 1360, height: 904 },
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(4000);
    const requests = [];
    await page.route(/^https?:/, (route) => {
      requests.push(route.request().url());
      return route.abort();
    });
    await page.goto(pathToFileURL(resolve(path)).href);
    assert.equal(await page.locator('script, iframe, a, form, object, embed, link').count(), 0);
    assert.equal(await page.locator('img').count(), 1);
    assert(await page.locator('img').evaluate((img) => img.naturalWidth > 0));
    assert.equal(await page.locator('h1').innerText(), 'Item shop');
    const shot = async (key) => {
      if (!capture) return;
      await page.mouse.move(1, 1);
      await page.screenshot({ path: 'test-results/review-' + key + '.png', fullPage: true });
    };
    async function check(key) {
      assert.equal(await page.locator('.assessment .variant:visible').count(), 1);
      assert(await page.locator('.assessment .for-' + key).isVisible(), key);
      assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth), 'Wide content at ' + key);
      assert.equal(await page.locator('.assessment .for-' + key + ' li').count(), 3);
      const box = await page.locator('.viewport').boundingBox();
      assert(box.width >= 200 && box.height >= 98, 'Small preview ' + JSON.stringify(box));
    }
    await check('canvas');
    await shot('canvas');
    await checkText(page, 'body');
    await page.locator('#view-canvas').press('ArrowRight');
    await check('phone');
    await shot('phone');
    assert.equal(await page.locator('.zone:visible').count(), 2);
    assert.equal(await page.locator('.target:visible').count(), 0);
    await page.locator('label[for="show-targets"]').click();
    assert.equal(await page.locator('.target:visible').count(), 3);
    assert.match(await page.locator('.for-phone li b').first().innerText(), /Gold pack/);
    await shot('targets');
    for (const key of ['tablet', 'wide', 'desktop']) {
      await page.locator('label[for="view-' + key + '"]').click();
      await check(key);
      assert.equal(await page.locator('.zone:visible').count(), key === 'desktop' ? 0 : 2);
    }
    await page.locator('label[for="view-wide"]').click();
    await page.emulateMedia({ media: 'print' });
    assert(await page.locator('.toolbar').isHidden());
    await check('wide');
    await shot('print');
    if (capture) {
      for (const format of ['Letter', 'A4']) {
        const pdf = await page.pdf({ format, printBackground: true });
        const pages = pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length;
        assert.equal(pages, 1, 'Sample print on ' + format);
        await writeFile('test-results/review-' + format + '.pdf', pdf);
      }
    }
    await page.emulateMedia({ media: 'screen' });
    for (const [width, height] of [
      [1024, 768],
      [820, 920],
      [390, 844],
      [320, 576],
    ]) {
      await page.setViewportSize({ width, height });
      await check('wide');
      await shot('wide-' + width);
      assert(
        await page
          .locator('.target:visible')
          .first()
          .evaluate((el) => {
            const label = el.firstElementChild.getBoundingClientRect(),
              control = el.getBoundingClientRect();
            return label.right <= control.left && label.left >= 0;
          }),
        'Label covers a price at ' + width,
      );
      await page.locator('label[for="view-canvas"]').click();
      await check('canvas');
      await page.locator('label[for="view-wide"]').click();
    }
    assert.deepEqual(requests, []);
  } finally {
    await context.close();
  }
}

export async function saveReview(page, h, browser, screenshot) {
  const click = (selector) => page.locator(selector).click();
  const save = async (selector) => {
    const event = page.waitForEvent('download');
    await click(selector);
    const download = await event;
    assert.equal(download.suggestedFilename(), 'FigRo screen review.html');
    return readFile(await download.path(), 'utf8');
  };
  const original = h.calls.length;
  await click('#tab-review');
  await screenshot('figma-review-top');
  await click('#save-review');
  assert.equal(await page.locator('#review-names').isChecked(), false);
  await screenshot('figma-save-review');
  await checkText(page, '#dialog');
  await click('#cancel-review-file');
  await click('#save-review');
  const anonymous = await save('#save-review-file');
  const markup = anonymous.replace(/data:image\/png;base64,[\w+/=]+/, '');
  assert.doesNotMatch(markup, /Item shop|Speed tonic|Buy/);
  assert(anonymous.includes('Button 1'));
  assert((await save('#again')) === anonymous);
  await click('#done');
  await click('#save-review');
  await click('#review-names');
  await h.message('refresh');
  await page.waitForFunction(() => {
    const heading = document.querySelector('#dialog-title');
    return heading && heading.textContent.includes('screen review');
  });
  await click('#save-review-file');
  await page.locator('#refresh-review').waitFor();
  await click('#cancel-review-file');
  await page.waitForFunction(
    (rev) => document.querySelector('#picture')?.dataset.rev === String(rev),
    h.last('screen').rev,
  );
  await click('#save-review');
  assert.equal(await page.locator('#review-names').isChecked(), false);
  await click('#review-names');
  const named = await save('#save-review-file');
  assert(named.includes('Speed tonic / Buy'));
  assert(named.includes("default-src 'none'"));
  assert.equal((named.match(/data:image\/png;base64,/g) || []).length, 1);
  await click('#done');
  const strip = (html) => html.replace(/data:image\/png;base64,[\w+/=]+/, '');
  assert.equal(strip(named), strip(await sampleReview()), 'Packaged sample matches the plugin review');
  const path = 'test-results/screen-review.html';
  await writeFile(path, named);
  await openReview(browser, path, true);
  const current = h.last('screen');
  const unsafeSize = reviewPage({
    root: current.hierarchy,
    counts: current.counts,
    positionMode: 'offset',
    image: named.match(/data:image\/png;base64,[\w+/=]+/)[0],
  });
  const clippedPath = 'test-results/review-fixed.html';
  await writeFile(clippedPath, unsafeSize);
  const test = await browser.newPage({ viewport: { width: 1040, height: 800 } });
  try {
    await test.goto(pathToFileURL(resolve(clippedPath)).href);
    await test.locator('label[for="view-wide"]').click();
    const targets = test.locator('.for-wide .target.flagged');
    const marked = await targets.count();
    assert(marked > 0);
    for (const visible of [false, true]) {
      if (visible) await test.locator('label[for="show-targets"]').click();
      for (const media of ['screen', 'print']) {
        await test.emulateMedia({ media });
        assert.equal(await test.locator('.target.flagged:visible').count(), visible ? marked : 0);
        assert(await test.locator('.for-wide strong.warn').first().isVisible());
        await test.screenshot({
          path: 'test-results/review-warning-' + media + '-' + visible + '.png',
          fullPage: true,
        });
      }
      await test.emulateMedia({ media: 'screen' });
    }
  } finally {
    await test.close();
  }
  await click('#custom-size');
  assert.equal(await page.inputValue('#custom-width'), '390');
  assert.match(await page.locator('#size-result').textContent(), /3 of 3 controls flagged/);
  await screenshot('figma-custom-size');
  await checkText(page, '#dialog');
  await click('#swap-size');
  assert.equal(await page.inputValue('#custom-width'), '844');
  assert.match(await page.locator('#size-result').textContent(), /0 of 3 controls flagged/);
  await click('#swap-size');
  await page.fill('#custom-height', '844.5');
  assert(await page.locator('#preview-size').isDisabled());
  await page.fill('#custom-height', '844');
  await click('#custom-touch');
  assert.match(await page.locator('#size-result').textContent(), /0 of 3 controls flagged/);
  await click('#custom-touch');
  await page.locator('#custom-width').press('Enter');
  assert.equal(await page.inputValue('#device'), 'custom');
  assert.equal(await page.locator('.touch-zone').count(), 0);
  assert.equal(await page.locator('.risk').count(), 3);
  assert.equal(await page.locator('#issue-count').textContent(), '3');
  await screenshot('figma-custom-portrait');
  await page.selectOption('#device', 'size');
  await page.fill('#custom-width', '780');
  await page.keyboard.press('Escape');
  assert.equal(await page.inputValue('#device'), 'custom');
  await click('#device-result');
  assert.match(await page.locator('#review').textContent(), /at least 86 px/);
  await screenshot('figma-custom-review');
  await click('#save-review');
  assert.match(await page.locator('#modal').textContent(), /390 × 844 custom/);
  const custom = await save('#save-review-file');
  await click('#done');
  const customPage = await browser.newPage({
    viewport: { width: 320, height: 700 },
    javaScriptEnabled: false,
  });
  try {
    await customPage.setContent(custom);
    await customPage.locator('label[for="view-custom"]').click();
    assert(await customPage.locator('.assessment .for-custom').isVisible());
    assert.equal(await customPage.locator('.for-custom .target.flagged').count(), 3);
    assert.equal(await customPage.locator('.for-custom .zone').count(), 0);
    const box = await customPage.locator('.viewport').boundingBox();
    assert(Math.abs(box.width / box.height - 390 / 844) < 0.001);
    assert(await customPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await customPage.screenshot({ path: 'test-results/review-custom.png', fullPage: true });
  } finally {
    await customPage.close();
  }
  await click('#custom-size');
  await click('#remove-size');
  assert.equal(await page.inputValue('#device'), 'canvas');
  assert.equal(await page.locator('#issue-count').textContent(), '0');
  await page.selectOption('#device', 'size');
  await click('#cancel-size');
  assert.equal(await page.inputValue('#device'), 'canvas');
  assert.equal(h.calls.length, original);
  await click('#tab-preview');
}
