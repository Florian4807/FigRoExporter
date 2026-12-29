const test = require('node:test');
const assert = require('node:assert/strict');
const { harness, layer } = require('./harness.cjs');

async function startLevel() {
  const h = harness();
  await h.open();
  await h.message('sample', { key: 'level' });
  const screen = h.page.children[0];
  const button = screen.children.find((n) => n.name === 'Continue');
  const label = screen.children.find((n) => n.name === 'Headline');
  const layout = () => h.message('export', { action: 'copy', rootId: screen.id });
  const revise = () => h.message('revise-sample', { rootId: screen.id, confirmed: true });
  return { h, screen, button, label, layout, revise };
}

test('Level up exports editable strokes, independent corners, rich headings and gradients with a reversible revision', async () => {
  const { h, layout, revise } = await startLevel();
  const history = [];
  h.figma.commitUndo = () => history.push('boundary');
  const first = await layout();
  const a = JSON.parse(first.json).root;
  assert.equal(first.revisionRoot, a.id);
  assert.equal(first.revisionSample, 'level');
  assert.equal(a.name, 'Level up');
  const find = (root, name) => root.children.find((n) => n.name === name);
  const buy = find(a, 'Continue');
  assert.equal(buy.robloxClass, 'TextButton');
  assert.deepEqual(buy.cornerRadii, [30, 10, 30, 10]);
  assert.equal(buy.strokeAlign, 'INSIDE');
  assert.equal(buy.strokeWeight, 3);
  assert.equal(buy.strokes[0].type, 'GRADIENT_LINEAR');
  assert.equal(find(a, 'Light trail').fills[0].opacity, 0.84);
  assert.equal(find(a, 'Headline').richText, 'Level up!');
  assert.equal(find(find(a, 'Level badge'), 'Rank').richText, '24');
  assert.equal(find(a, 'Unlock').richText, undefined);
  await revise();
  assert.equal(h.last('sample-revised').key, 'level');
  assert.equal(history.length, 2);
  const second = await layout();
  const b = JSON.parse(second.json).root;
  assert.equal(b.id, a.id);
  const next = find(b, 'Continue');
  assert.equal(next.id, buy.id);
  assert.equal(next.cornerRadii, undefined);
  assert.equal(next.strokes, undefined);
  assert.equal(next.fills[0].type, 'SOLID');
  assert.equal(find(b, 'Headline').textColor[0].type, 'SOLID');
  assert.equal(second.revisionRoot, undefined);
  assert.equal(h.calls.length, 0);
});

test('local artwork edits, stroke styles and corner changes invalidate the guided restyle', async () => {
  for (const edit of [
    (b) => (b.topRightRadius = 11),
    (b) => (b.strokeAlign = 'OUTSIDE'),
    (b) => (b.strokeStyleId = 'custom'),
    (b) => (b.strokes = []),
    (b) => (b.strokeWeight = 5),
  ]) {
    const { h, button, label, layout, revise } = await startLevel();
    await layout();
    edit(button);
    await revise();
    assert.match(h.last('error').message, /sample changed/);
    assert.equal(label.fills[0].type, 'GRADIENT_LINEAR');
    assert.equal(button.fills[0].type, 'GRADIENT_LINEAR');
  }
  const { h, button, label, layout, revise } = await startLevel();
  await layout();
  Object.defineProperty(button, 'bottomLeftRadius', {
    get: () => 10,
    set: () => {
      throw Error('Unavailable');
    },
  });
  await revise();
  assert.match(h.last('error').message, /original values were restored/);
  assert.deepEqual(
    [button.topLeftRadius, button.topRightRadius, button.bottomRightRadius, button.bottomLeftRadius],
    [30, 10, 30, 10],
  );
  assert.equal(button.strokes[0].type, 'GRADIENT_LINEAR');
  assert.equal(button.fills[0].type, 'GRADIENT_LINEAR');
  assert.equal(label.fills[0].type, 'GRADIENT_LINEAR');
});

test('large headings escape literal markup, respect case and never force rich input fields', async () => {
  const h = harness(),
    title = layer('t', 'Title', 'TEXT');
  title.characters = 'Next <b> & "more"';
  title.textCase = 'UPPER';
  await h.open(layer('r', 'Menu', 'FRAME', [title]));
  const read = async () =>
    JSON.parse((await h.message('export', { action: 'file', rootId: 'r' })).json).root.children[0];
  const set = (field, value) => h.message('metadata', { id: title.id, field, value });
  assert.equal((await read()).richText, undefined);
  await set('heading', '1');
  assert.equal(h.last('screen').hierarchy.children[0].heading, true);
  assert.equal((await read()).richText, 'NEXT &lt;B&gt; &amp; &quot;MORE&quot;');
  await set('class', 'TextBox');
  assert.equal((await read()).richText, undefined);
  await set('heading', '1');
  assert.match(h.last('error').message, /text label/);
  await set('reset', '');
  assert.equal((await read()).richText, undefined);
  assert.equal((await read()).characters, title.characters);
  assert.equal(title.name, 'Title');
});

test('text fit and line spacing are exported by role, switch cleanly and reset without modifying source text', async () => {
  const h = harness();
  const label = layer('t', 'Text', 'TEXT');
  const root = layer('m', 'Menu', 'FRAME', [label]);
  label.fontSize = 20;
  label.lineHeight = { unit: 'PIXELS', value: 26 };
  await h.open(root);
  const send = (value) => h.message('metadata', { id: 't', field: 'textFit', value });
  const read = async () =>
    JSON.parse((await h.message('export', { action: 'file', rootId: 'm' })).json).root.children[0];
  assert.equal((await read()).lineHeight, 1.3);
  assert.equal((await read()).textScaled, true);
  for (const textFit of ['wrap', 'single', 'ellipsis']) {
    await send(textFit);
    const child = await read();
    assert.equal(child.textFit, textFit);
    assert.equal(child.textScaled, false);
  }
  await send('invalid');
  assert.match(h.last('error').message, /text fit/);
  assert.equal((await read()).textFit, 'ellipsis');
  label.lineHeight = { unit: 'PERCENT', value: 140 };
  assert.equal((await read()).lineHeight, 1.4);
  label.lineHeight = { unit: 'AUTO' };
  await h.message('metadata', { id: 't', field: 'reset' });
  const child = await read();
  assert.equal(child.textScaled, true);
  assert.equal(child.lineHeight, undefined);
  assert.equal(child.textFit, undefined);
  assert.equal(label.characters, 'Text');
});

test('paint review counts endpoints and catches masks, unsupported stroke paints, and mixed border widths', async () => {
  const h = harness();
  const stops = Array.from({ length: 20 }, (_, i) => ({
    position: (i + 1) / 21,
    color: { r: i / 20, g: 0, b: 1, a: 1 },
  }));
  const linear = { type: 'GRADIENT_LINEAR', gradientStops: stops };
  const nodes = [
    { fills: [linear] },
    { strokes: [{ type: 'GRADIENT_RADIAL' }] },
    { isMask: true },
    { strokes: [linear], strokeWeight: h.figma.mixed },
    { fills: [linear, linear] },
    { fills: [{ ...linear, gradientStops: stops.slice(0, 18) }] },
  ].map((extra, i) => Object.assign(layer(String(i), 'Case ' + i), extra));
  // Leaf nodes with radial paints already flatten. Containers retain their
  // editable children and need a warning about the unsupported stroke.
  nodes[1].appendChild(layer('content', 'Content'));
  await h.open(layer('r', 'Menu', 'FRAME', nodes));
  const screen = h.last('screen');
  assert.equal(screen.counts.issues, 5);
  const warnings = screen.hierarchy.children
    .slice()
    .reverse()
    .map((n) => n.warning);
  assert.match(warnings[0], /20 stops/);
  assert.match(warnings[1], /omitted/);
  assert.match(warnings[2], /mask/);
  assert.match(warnings[3], /border widths/);
  assert.match(warnings[4], /one fill/);
  assert.equal(warnings[5], '');
});
