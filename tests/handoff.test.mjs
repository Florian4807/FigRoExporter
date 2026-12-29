import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewPage } from '../figma-plugin/src/handoff.mjs';
import { sampleReview } from '../scripts/sample-review.mjs';

const input = {
  image: 'data:image/png;base64,iVBORw0KGgoAAAA=',
  counts: { editable: 3, images: 0, skipped: 1 },
  positionMode: 'scale',
};
function layer(name, changes = {}) {
  return {
    name: 'raw-private',
    output: name,
    visible: true,
    role: 'Frame',
    children: [],
    x: 0,
    y: 0,
    width: 666,
    height: 374,
    ...changes,
  };
}
function screen() {
  const root = layer('private-heading');
  root.children = [
    layer('private-target', {
      parent: root,
      role: 'ImageButton',
      image: true,
      x: 26,
      y: 294,
      width: 38,
      height: 41,
      id: 'internal-id',
      asset: 'private-asset',
      children: [layer('flattened-child', { role: 'TextBox' })],
    }),
    layer('skipped-child', { role: 'Ignored', children: [layer('skipped-control', { role: 'TextButton' })] }),
    layer('hidden-child', { visible: false, children: [layer('hidden-control', { role: 'TextButton' })] }),
  ];
  return root;
}

test('Default screen review uses numbered controls and omits identifiers and inactive names', () => {
  const report = reviewPage({ ...input, root: screen() });
  assert.match(report, /Image button 1/);
  assert.match(report, /Below 44 px/);
  assert.match(report, /Overlaps the thumbstick/);
  assert.doesNotMatch(
    report,
    /internal-id|private-|raw-private|hidden-|skipped-|flattened-|Text input|rbxassetid:/,
  );
  assert.equal((report.match(/<img /g) || []).length, 1);
  assert.doesNotMatch(report, /<(?:script|form|a|object|link|iframe|embed|base)\b|https?:\/\//i);
});

test('custom offline viewport only uses approved fields and omits unmeasured zones', () => {
  const customSize = {
    width: 390,
    height: 844,
    touch: true,
    label: '<script>test</script>',
    zones: [{ name: 'secret' }],
  };
  const report = reviewPage({ ...input, root: screen(), customSize });
  assert.match(report, /Custom estimate/);
  assert.match(report, /390 × 844 px/);
  assert.match(report, /Touch targets checked/);
  assert.doesNotMatch(report, /secret|<script|internal-id|private-/);
  assert.throws(
    () => reviewPage({ ...input, root: screen(), customSize: { ...customSize, height: '9px' } }),
    /whole number/,
  );
});

test('Optional control names are plain text and include only visible, unflattened controls', () => {
  const root = screen();
  root.output = 'Example </title><b>Hello</b> & "界"';
  root.children[0].output = '<style>div{color:red}</style>\u202e';
  const report = reviewPage({ ...input, root, names: true });
  assert.match(report, /Example &lt;\/title&gt;&lt;b&gt;Hello&lt;\/b&gt; &amp; &quot;界&quot;/);
  assert.match(report, /&lt;style&gt;div/);
  assert.doesNotMatch(report, /internal-id|raw-private|private-asset|hidden-|skipped-|flattened-|\u202e/);
  assert.equal((report.match(/<style>/g) || []).length, 1);
});

test('Report rejects invalid images, invalid dimensions and excluded roots', () => {
  for (const image of [
    'data:image/svg+xml,draw',
    'data:image/png;base64,iVBORw0KGgoAAAA=" extra="',
    'https://example.invalid/image',
  ])
    assert.throws(() => reviewPage({ ...input, root: screen(), image }), /preview/);
  for (const changes of [
    { width: NaN },
    { width: '8em' },
    { height: 0 },
    { role: 'Ignored' },
    { visible: false },
  ])
    assert.throws(() => reviewPage({ ...input, root: layer('Root', changes) }));
});

test('Report counts all controls, caps the long list, and brings problems to the front', () => {
  const root = layer('Inventory', { width: 1200, height: 800 });
  root.children = Array.from({ length: 1000 }, (_, i) =>
    layer('Item ' + i, { role: 'TextButton', x: 300, y: i === 999 ? 1000 : 280, width: 200, height: 200 }),
  );
  const report = reviewPage({ ...input, root, names: true, positionMode: 'offset' });
  assert.match(report, /Showing 80 of 1000/);
  assert.match(report, /frame extends outside/);
  assert.match(report, /Outside the viewport/);
  assert(report.indexOf('Item 999') < report.indexOf('Item 0<'));
  assert(report.length < 250000);
});

test('Sample report uses measured logical dimensions, one image, and the print stylesheet', async () => {
  const sample = await sampleReview();
  assert.match(sample, /73.8 × 49.2 px/);
  assert.match(sample, /66.7 × 44.5 px/);
  assert.match(sample, /113.6 × 75.7 px/);
  assert.match(sample, /@media print/);
  assert.equal((sample.match(/data:image\/png;base64,/g) || []).length, 1);
});
