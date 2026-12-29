import assert from 'node:assert/strict';

export async function theme(page, light) {
  await page.evaluate((light) => {
    document.documentElement.classList.toggle('figma-light', light);
    document.documentElement.classList.toggle('figma-dark', !light);
  }, light);
}

// Check rendered interface text against the nearest opaque background.
// Sample art, disabled controls, and non-text icons are reviewed separately.
export async function checkText(page, selector) {
  const issues = await page.evaluate(async (selector) => {
    await Promise.all(
      document
        .getAnimations()
        .filter((a) => a instanceof CSSTransition)
        .map((a) => a.finished.catch(() => {})),
    );
    const value = (color) => {
      const rgb = color
        .match(/[\d.]+/g)
        .slice(0, 3)
        .map((n) => +n / 255)
        .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4));
      return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
    };
    const problems = new Set();
    const controls = document.querySelectorAll(selector + ' *');
    for (const el of controls) {
      if (el.closest('svg, :disabled, [hidden]') || !el.getClientRects().length) continue;
      const placeholder = el.matches('input[placeholder]:placeholder-shown');
      if (
        !placeholder &&
        !el.matches('input[type=text],select') &&
        !Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && n.data.trim())
      )
        continue;
      const style = getComputedStyle(el);
      if (style.visibility !== 'visible') continue;
      const color = placeholder ? getComputedStyle(el, '::placeholder').color : style.color;
      let bg;
      for (let n = el; n; n = n.parentElement) {
        const c = getComputedStyle(n).backgroundColor;
        if (c.startsWith('rgb(')) {
          bg = c;
          break;
        }
      }
      if (!bg || !color.startsWith('rgb(')) continue;
      const a = value(color),
        b = value(bg);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      const size = parseFloat(style.fontSize);
      const large = size >= 24 || (+style.fontWeight >= 700 && size >= 18.66);
      if (ratio < (large ? 3 : 4.5)) {
        const key = el.id ? '#' + el.id : el.tagName + '.' + el.className;
        problems.add(key + ' ' + color + ' on ' + bg + ' = ' + ratio.toFixed(2));
      }
    }
    return [...problems];
  }, selector);
  assert.deepEqual(issues, [], 'Text contrast ' + selector + ' ' + issues.join(', '));
}

export async function keyboard(page, h) {
  const active = () => page.evaluate(() => document.activeElement.id);
  const index = () =>
    page.evaluate(() =>
      Array.from(document.querySelectorAll('#tree .inspect')).indexOf(document.activeElement),
    );
  const press = (key) => page.keyboard.press(key);
  const count = () => page.locator('#tree .inspect').count();
  await page.locator('#tab-preview').press('ArrowRight');
  assert.equal(await active(), 'tab-images');
  assert(await page.locator('#images').isVisible());
  await press('End');
  assert.equal(await active(), 'tab-review');
  assert(await page.locator('#review').isVisible());
  await checkText(page, '#review');
  await press('ArrowRight');
  assert.equal(await active(), 'tab-preview');
  await press('ArrowLeft');
  assert.equal(await active(), 'tab-review');
  await press('Home');
  assert.equal(await active(), 'tab-preview');
  assert.equal(await page.locator('.view-tabs [tabindex="0"]').count(), 1);
  await press('Control+f');
  assert.equal(await active(), 'search');
  assert.equal(await page.locator('#find').getAttribute('aria-expanded'), 'true');
  await page.fill('#search', 'buy');
  assert((await count()) > 1);
  await press('ArrowDown');
  assert.equal(await index(), 0);
  await press('ArrowDown');
  assert.equal(await index(), 1);
  await press('End');
  assert.equal(await index(), (await count()) - 1);
  await press('Home');
  await press('Escape');
  assert.equal(await active(), 'find');
  assert.equal(await page.locator('#find').getAttribute('aria-expanded'), 'false');
  assert.equal(await page.inputValue('#search'), '');
  assert.equal(await page.locator('#tree button[tabindex="0"]').count(), 1);
  await press('Tab');
  await press('Home');
  assert.equal(await index(), 0);
  const initial = await count();
  await press('ArrowLeft');
  assert.equal(await index(), 0);
  assert.equal(await count(), 1);
  await press('ArrowRight');
  assert.equal(await count(), initial);
  await press('ArrowRight');
  assert.equal(await index(), 1);
  await press('ArrowUp');
  assert.equal(await index(), 0);
  await press('Enter');
  await page.waitForFunction(
    () => document.querySelector('#tree .selected .inspect') === document.activeElement,
  );
  await page.locator('#resize').press('ArrowLeft');
  assert.deepEqual(h.ui.size, [1024, 684]);
  await press('Shift+ArrowDown');
  assert.deepEqual(h.ui.size, [1040, 764]);
}

export async function diagnostics(page, h, screenshot) {
  const click = (selector) => page.locator(selector).click();
  const result = async (expected) => {
    await page.locator('#service-details').waitFor({ state: 'visible' });
    assert.match(await page.locator('#dialog').innerText(), expected);
  };
  const reply = (fields) => ({ ok: true, json: async () => fields });
  const good = { version: h.last('init').version, oauth: true, pngLimit: 20971520, imageVerification: true };
  const initial = h.calls.length;
  await click('#settings');
  assert.equal(h.calls.length, initial);
  h.service.check = () => reply(good);
  await click('#diagnose');
  await result(/Connect is reachable/);
  await checkText(page, '#dialog');
  await screenshot('figma-connection');
  await click('#copy-status');
  const report = await page.inputValue('#copy-result textarea');
  assert.match(report, /20 MiB/);
  assert.match(report, /API key selected/);
  assert.doesNotMatch(report, /987|dummy|https?:|one-time|Item shop|Shop icon|Confirm/);
  assert.deepEqual(
    h.calls.slice(initial).map((req) => [req.route, req.body]),
    [['health', '{}']],
  );
  assert.deepEqual(Object.keys(h.calls.at(-1).headers).sort(), ['Content-Type', 'X-FigRo-Protocol']);
  await theme(page, true);
  h.service.check = () => {
    throw Error('Private information');
  };
  await click('#check-again');
  await result(/No reply/);
  assert.doesNotMatch(await page.locator('#dialog').innerText(), /Private information/);
  await checkText(page, '#dialog');
  await screenshot('figma-offline');
  h.service.check = () => reply({ ...good, version: 'Private information', pngLimit: -1 });
  await click('#check-again');
  await result(/Check your Connect version/);
  assert.doesNotMatch(JSON.stringify(h.last('diagnostics')), /Private information/);
  h.service.check = () => reply({ ...good, version: '1.0.0' });
  await click('#check-again');
  await result(/Versions differ/);
  h.service.check = () => ({ ok: false, status: 403, json: async () => ({ error: 'Private information' }) });
  await click('#check-again');
  await result(/Connect declined/);
  assert.doesNotMatch(await page.locator('#dialog').innerText(), /Private information/);
  let resume;
  h.service.check = () => new Promise((done) => (resume = done));
  await click('#check-again');
  await page.locator('[data-screen="diagnosing"]').waitFor();
  await click('#back-settings');
  h.service.check = () => reply(good);
  await click('#diagnose');
  await result(/Connect is reachable/);
  resume(reply({ ...good, version: '0.0.1' }));
  await h.message('status');
  await result(/Connect is reachable/);
  await click('#back-settings');
  await theme(page, false);
}

export async function welcome(page, screenshot) {
  const initial = await page.locator('#illustration').innerHTML();
  const label = (key) => page.locator('label[for="sample-' + key + '"]');
  const title = () => page.locator('#sample-title').innerText();
  assert.equal(await title(), 'Item shop');
  assert.equal(await page.locator('#sample-layers').textContent(), '117 layers');
  await page.locator('#preview-revision').click();
  assert.match(await page.locator('#illustration').innerHTML(), />325</);
  assert.match(await page.locator('#sample').innerText(), /original shop/);
  await screenshot('figma-start-update');
  await page.locator('#preview-revision').press('Space');
  assert.equal(await page.locator('#illustration').innerHTML(), initial);
  await page.locator('#sample-shop').press('ArrowRight');
  assert.equal(await title(), 'Daily quests');
  assert(await page.locator('#preview-revision').isHidden());
  await screenshot('figma-start-quests');
  await label('level').click();
  assert.equal(await title(), 'Level up');
  assert.match(await page.locator('#illustration').innerHTML(), /Continue/);
  await screenshot('figma-start-level');
  await page.locator('#preview-revision').click();
  assert.match(await page.locator('#sample-variant').textContent(), /Gold/);
  await screenshot('figma-start-gold');
  await label('shop').click();

  for (const light of [true, false]) {
    await theme(page, light);
    for (const [width, height] of [
      [1040, 684],
      [800, 550],
      [680, 480],
      [1800, 1200],
      [1440, 480],
    ]) {
      await page.setViewportSize({ width, height });
      if (width === 680 || width === 1040 || height === 480)
        await screenshot('figma-intro-' + (light ? 'light-' : 'dark-') + width);
      assert(
        await page
          .locator('#welcome')
          .evaluate((el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth),
        'Welcome overflow at ' + width + ' × ' + height,
      );
      const add = page.locator('#sample');
      assert(await add.isEnabled());
      assert(await page.locator('#export').isHidden());
      assert.equal(await add.getAttribute('data-sample'), 'shop');
    }
    await checkText(page, 'body');
    await page.locator('#first-import').click();
    await checkText(page, '#dialog');
    await page.locator('#close').click();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'first-import');
  }
  await page.setViewportSize({ width: 1040, height: 684 });
}
