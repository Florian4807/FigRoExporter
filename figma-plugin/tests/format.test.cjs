const { harness, layer, imageNode, tick } = require('./harness.cjs');
const test = require('node:test');
const assert = require('node:assert/strict');

test('exports visual values without hidden paint data and escapes styled text', async () => {
  const h = harness(),
    text = layer('x', 'Label', 'TEXT');
  const paint = {
    type: 'SOLID',
    color: { r: 1, g: 0.5, b: 0 },
    boundVariables: { color: { type: 'VARIABLE_ALIAS', id: 'private-binding' } },
  };
  text.fills = [paint];
  text.characters = '<Promo> & more';
  text.getStyledTextSegments = () => [
    { characters: '<Promo>', fills: [paint], fontWeight: 700, textDecoration: 'UNDERLINE', fontSize: 18 },
    { characters: ' & more', fills: [], fontWeight: 400, textDecoration: 'NONE', fontSize: 18 },
  ];
  text.relativeTransform = [
    [0, -1, 100],
    [1, 0, 60],
  ];
  text.rotation = -90;
  text.width = 30;
  text.height = 10;
  await h.open(layer('shop', 'Shop', 'FRAME', [text]));
  const result = await h.message('export', { action: 'file', rootId: 'shop' });
  assert(!/private-binding|boundVariables|textSegments|scaleW|parentHeight/.test(result.json));
  const item = JSON.parse(result.json).root.children[0];
  assert.equal(item.x, 80);
  assert.equal(item.y, 70);
  assert.equal(item.rotation, -90);
  assert.match(item.richText, /<u><b>.*&lt;Promo&gt;.*<\/b><\/u> &amp; more/);
});
test('layout exports preserve parent insets, grid gaps and visible scroll bounds in a partial update', async () => {
  const h = harness();
  const slot = (id, x, y) => Object.assign(layer(id, id), { width: 170, height: 50, x, y });
  const a = slot('a', 20, 10),
    b = slot('b', 210, 10),
    c = slot('c', 20, 70);
  const hidden = Object.assign(slot('hidden', 875, 987), { visible: false });
  const row = Object.assign(layer('grid', 'Grid', 'FRAME', [a, b, c, hidden]), {
    layoutMode: 'GRID',
    width: 400,
    height: 100,
    gridColumnCount: 2,
    gridRowGap: 10,
    gridColumnGap: 20,
    paddingLeft: 20,
    paddingRight: 20,
    paddingTop: 10,
    paddingBottom: 10,
    clipsContent: true,
    overflowDirection: 'VERTICAL',
  });
  await h.open(layer('shop', 'Store', 'FRAME', [row]));
  const load = async (selection) =>
    JSON.parse((await h.message('export', { action: 'file', rootId: 'shop', selection })).json).root
      .children[0];
  const grid = await load();
  assert.equal(grid.contentHeight, 130);
  assert.equal(grid.contentWidth, 400);
  assert.equal(grid.autoLayout.spacing, 20);
  assert.equal(grid.autoLayout.crossSpacing, 10);
  assert.equal(grid.autoLayout.columns, 2);
  const patch = await load(['b']);
  assert.deepEqual(patch.autoLayout, grid.autoLayout);
  assert.equal(patch.children.length, 1);
  assert.equal(patch.children[0].sourceOrder, 2);
  c.x = 100;
  assert.equal((await load()).autoLayout, undefined);
  row.layoutMode = 'HORIZONTAL';
  row.layoutWrap = 'WRAP';
  row.counterAxisSpacing = 28;
  assert.equal((await load()).autoLayout.crossSpacing, 28);
  c.width = 100;
  assert.equal((await load()).autoLayout, undefined);
  c.width = 170;
  a.layoutPositioning = 'ABSOLUTE';
  await h.message('refresh');
  assert.match(h.last('screen').hierarchy.children[0].warning, /floating/);
  assert.equal((await load()).autoLayout, undefined);
});
test('queue blocks overlapping exports while a render is in flight', async () => {
  const h = harness();
  const v = imageNode('i', 'Icon', 1);
  let finish;
  v.exportAsync = () => new Promise((resolve) => (finish = resolve));
  await h.open(layer('a', 'Shop', 'FRAME', [v]));
  const options = { action: 'zip', rootId: 'a' };
  const first = h.message('export', options);
  const collision = await h.message('export', options);
  assert.equal(collision.type, 'export-error');
  assert.match(collision.message, /Wait for/);
  finish(Uint8Array.of(1));
  assert.equal((await first).type, 'export-complete');
});
test('manual PNG package uses safe filenames even when source names are reserved', async () => {
  const h = harness();
  await h.open(layer('a', 'CON', 'FRAME', [imageNode('i', '../../x:<>ico*|n', 1)]));
  const output = await h.message('export', { action: 'zip', rootId: 'a' });
  assert.equal(output.fileName, 'Screen.figro');
  assert(!/[\\/:<>*|]/.test(Object.keys(output.images)[0]));
});
test('deleted root, ignored root and page switch cannot export a stale screen', async () => {
  const h = harness(),
    screen = layer('a', 'Shell');
  await h.open(screen);
  await h.message('metadata', { id: 'a', field: 'class', value: 'Ignored' });
  const options = { action: 'copy', rootId: 'a' };
  assert.equal((await h.message('export', options)).type, 'export-error');
  screen.removed = true;
  assert.equal((await h.message('export', options)).type, 'export-error');
  h.figma.currentPage = { selection: [layer('b', 'Other')], on() {}, off() {} };
  h.events.currentpagechange();
  await tick();
  assert.equal(h.last('screen').hierarchy.id, 'b');
  assert.equal((await h.message('export', options)).type, 'export-error');
  assert.equal(h.calls.length, 0);
});
