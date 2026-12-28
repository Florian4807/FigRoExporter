import test from 'node:test';
import assert from 'node:assert/strict';
import { deviceIssueCount, profiles, projectScreen, touchTarget } from '../figma-plugin/src/devices.mjs';
import { harness } from '../figma-plugin/tests/harness.cjs';

test('the Figma samples clear the measured controls across landscape previews', async () => {
  const host = harness();
  await host.open();
  for (const key of ['shop', 'quests']) {
    await host.message('sample', { key });
    const { hierarchy } = host.last('screen');
    const untouched = JSON.stringify(hierarchy);
    for (const profile of Object.values(profiles)) {
      const preview = projectScreen(hierarchy, profile, 'scale');
      assert.equal(preview.controls.length, 3);
      assert.equal(preview.issues, 0, key + ' on ' + profile.label);
      for (const button of preview.controls) {
        assert(Math.min(button.width, button.height) >= touchTarget);
      }
    }
    const tablet = projectScreen(hierarchy, profiles.tablet, 'scale');
    const first = tablet.controls.sort((a, b) => a.x - b.x)[0];
    assert.equal(first.height.toFixed(1), '75.7');
    assert.equal(first.x.toFixed(1), key === 'shop' ? '218.3' : '590.5');
    const fixed = projectScreen(hierarchy, profiles.phone, 'offset');
    assert(fixed.clipped && fixed.factor === 1 && fixed.screen.x === -47);
    assert.equal(JSON.stringify(hierarchy), untouched);
  }
});

test('the 2.0 shop flags both outer buttons on the small phone and tablet', () => {
  const children = [46, 284, 522].map((x) => ({
    x,
    y: 361,
    width: 192,
    height: 50,
    role: 'TextButton',
    children: [],
  }));
  const root = { width: 760, height: 456, children };
  for (const profile of [profiles.phone, profiles.tablet]) {
    const view = projectScreen(root, profile, 'scale');
    assert(view.controls[0].warnings.includes('Overlaps the thumbstick'));
    assert(view.controls[2].warnings.includes('Overlaps the jump button'));
    assert.equal(view.controls[1].warnings.length, profile === profiles.phone ? 1 : 0);
  }
  assert.equal(projectScreen(root, profiles.desktop, 'scale').issues, 0);
  const previews = Object.values(profiles).map((profile) => projectScreen(root, profile, 'scale'));
  assert.equal(deviceIssueCount(previews), 3);
  assert.equal(deviceIssueCount(previews.map((view) => ({ ...view, clipped: true }))), 4);
  assert.equal(deviceIssueCount([]), 0);
});

test('device warnings handle hidden and flattened branches, clipping and exact edges', () => {
  const base = { x: 300, y: 250, width: 44, height: 44, role: 'ImageButton', children: [] };
  const hidden = { ...base, visible: false, children: [base] };
  const root = {
    width: 666,
    height: 374,
    children: [
      hidden,
      { role: 'Ignored', children: [base] },
      { ...base, image: true, children: [base] },
      { ...base, role: 'TextBox', x: 527, y: 290 },
      { ...base, x: -1, height: 43 },
    ],
  };
  const estimate = projectScreen(root, profiles.phone, 'scale');
  assert.equal(estimate.controls.length, 3);
  assert.equal(estimate.issues, 1);
  assert.deepEqual(estimate.flagged[0].warnings, [
    'Outside the viewport',
    'Below 44 px',
    'Overlaps the thumbstick',
  ]);
});
