export const classes = [
  'Frame',
  'TextLabel',
  'TextButton',
  'TextBox',
  'ImageLabel',
  'ImageButton',
  'ScrollingFrame',
  'CanvasGroup',
  'ViewportFrame',
  'Ignored',
] as const;
export type GuiClass = (typeof classes)[number];
export type Display = 'Auto' | GuiClass;
const fits = ['scale', 'wrap', 'single', 'ellipsis'] as const;
export type TextFit = (typeof fits)[number];
export type Layer = {
  id: string;
  name: string;
  output: string;
  kind: string;
  chosen: Display;
  automatic: GuiClass;
  role: GuiClass;
  heading: boolean;
  textFit?: TextFit;
  image: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
  warning: string;
  asset: string;
  tags: string[];
  children: Layer[];
};

export function validRoot(node?: SceneNode): node is SceneNode {
  return (
    !!node &&
    !node.removed &&
    ['FRAME', 'COMPONENT', 'INSTANCE', 'GROUP', 'SECTION', 'RECTANGLE'].includes(node.type)
  );
}

const TYPE = 'figroTypeV2',
  NAME = 'figroStudioName',
  ASSET = 'figroAssetId',
  HEADING = 'figroLargeHeading',
  TEXT_FIT = 'figroTextFit';
const read = (node: SceneNode, key: string) => node.getPluginData?.(key) || '';
// Manually linked references are separate from numeric upload receipts.
function imageReference(value: string) {
  const match = /^(?:rbxassetid:\/\/)?([1-9]\d{0,19})(?:[?&]version=([1-9]\d{0,19}))?$/.exec(value.trim());
  return match ? match[1] + (match[2] ? '&version=' + match[2] : '') : '';
}
const legacyTokens =
  /_(imagebutton|textbutton|button|btn|image|img|white|textbox|input|scroll|scrollingframe|ignore|vpf|canvas|grid|uilist|list|lock)$/i;
export function applyMetadata(node: SceneNode, field: string, value: string) {
  if (field === 'class') {
    if (value !== 'Auto' && !classes.includes(value as GuiClass)) throw new Error('Unknown Studio class.');
    node.setPluginData(TYPE, value === 'Auto' ? '' : value);
  } else if (field === 'name') {
    if (value.length > 100 || /[\x00-\x1f]/.test(value))
      throw new Error('Choose a shorter Studio name without line breaks.');
    node.setPluginData(NAME, value.trim());
  } else if (field === 'asset') {
    const id = imageReference(value);
    if (value.trim() && !id) throw new Error('Enter a Roblox image ID such as 1234 or 1234&version=3.');
    node.setPluginData(ASSET, id);
  } else if (field === 'textFit') {
    if (!describeLayer(node).textFit || !fits.includes(value as TextFit))
      throw new Error('Choose a text fit mode for a text control.');
    node.setPluginData(TEXT_FIT, value === 'scale' ? '' : value);
  } else if (field === 'heading') {
    const info = describeLayer(node);
    if (node.type !== 'TEXT' || info.role !== 'TextLabel' || info.textFit !== 'scale')
      throw new Error('Use a text label for large headings.');
    node.setPluginData(HEADING, value === '1' ? '1' : '');
  } else if (field === 'reset') {
    for (const key of [TYPE, NAME, ASSET, HEADING, TEXT_FIT]) node.setPluginData(key, '');
  } else throw new Error('Unknown layer preference.');
}

// Recompute the exact affected set on the document side. A stale list must
// not accidentally change an extra image or a different version of the asset.
export function relinkImages(root: SceneNode, from: string, to: string, expected: string[]) {
  if (typeof from !== 'string' || typeof to !== 'string' || !Array.isArray(expected))
    throw new Error('Review the linked layers again.');
  const next = imageReference(to);
  if (!next || next === from) throw new Error('Enter a different Roblox image ID or version.');
  const ids = new Set(expected);
  if (!from || imageReference(from) !== from || !ids.size || ids.size !== expected.length)
    throw new Error('Review the linked layers again.');
  const current = tree(root);
  const matches = Array.from(current.lookup.values()).filter(
    (node) => imageReference(read(node, ASSET)) === from && describeLayer(node).image,
  );
  if (matches.length !== ids.size || matches.some((node) => !ids.has(node.id)))
    throw new Error('The linked layers changed. Review them again.');
  const changed: { node: SceneNode; value: string }[] = [];
  try {
    for (const node of matches) {
      const value = read(node, ASSET);
      node.setPluginData(ASSET, next);
      changed.push({ node, value });
    }
  } catch {
    let restored = true;
    for (const { node, value } of changed) {
      try {
        node.setPluginData(ASSET, value);
      } catch {
        restored = false;
      }
    }
    throw new Error(
      restored
        ? 'Could not change these links. Check layer access.'
        : 'Some links changed. Use Figma Undo and review the images.',
    );
  }
  return changed.length;
}

function legacy(name: string) {
  const tags: string[] = [];
  let clean = name,
    m;
  while ((m = clean.match(legacyTokens))) {
    tags.unshift(m[1].toLowerCase());
    clean = clean.slice(0, -m[0].length);
  }
  return { tags, clean: clean.trim() || name };
}

function guess(node: SceneNode, tags: string[]): GuiClass {
  if (tags.includes('ignore')) return 'Ignored';
  if (tags.includes('canvas')) return 'CanvasGroup';
  if (tags.includes('vpf')) return 'ViewportFrame';
  if (tags.includes('scroll') || tags.includes('scrollingframe')) return 'ScrollingFrame';
  if (tags.includes('input') || tags.includes('textbox')) return 'TextBox';
  if (tags.includes('imagebutton')) return 'ImageButton';
  const button = tags.includes('button') || tags.includes('btn') || tags.includes('textbutton');
  if (tags.some((t) => ['white', 'image', 'img'].includes(t))) return button ? 'ImageButton' : 'ImageLabel';
  if (node.type === 'TEXT') return button ? 'TextButton' : 'TextLabel';
  if (
    node.type === 'FRAME' &&
    node.clipsContent &&
    node.overflowDirection &&
    node.overflowDirection !== 'NONE'
  ) {
    return 'ScrollingFrame';
  }
  const vector = ['VECTOR', 'LINE', 'STAR', 'POLYGON', 'BOOLEAN_OPERATION'].includes(node.type);
  const paints = paintList(node, 'fills').concat(paintList(node, 'strokes'));
  const complex = paints.some((f) => f.type !== 'SOLID' && f.type !== 'GRADIENT_LINEAR');
  const effects = 'effects' in node && node.effects?.some((e) => e.visible !== false);
  const hasChildren = 'children' in node && node.children.length;
  const flatten = 'exportSettings' in node && node.exportSettings?.length;
  if (vector || (!hasChildren && (flatten || complex || effects)))
    return button ? 'ImageButton' : 'ImageLabel';
  return button ? 'TextButton' : 'Frame';
}

export function paintList(node: SceneNode, key: 'fills' | 'strokes'): Paint[] {
  const data = (node as Partial<GeometryMixin>)[key];
  return Array.isArray(data) ? data.filter((p) => p.visible !== false) : [];
}
export function position(node: SceneNode) {
  return {
    x: node.absoluteTransform?.[0][2] ?? node.x ?? 0,
    y: node.absoluteTransform?.[1][2] ?? node.y ?? 0,
  };
}

function paintWarning(node: SceneNode): string {
  const fills = paintList(node, 'fills');
  const strokes = paintList(node, 'strokes');
  const paints = fills.concat(strokes);
  if ('isMask' in node && node.isMask)
    return 'Studio cannot reproduce this mask. Flatten the masked group as an ImageLabel to keep its shape.';
  if (
    paints.some((p) => !['SOLID', 'GRADIENT_LINEAR'].includes(p.type)) ||
    ('effects' in node && node.effects?.some((e) => e.visible !== false))
  )
    return 'Some effects or fills are omitted. Choose ImageLabel for a flattened copy.';
  if (fills.length > 1 || strokes.length > 1)
    return 'Studio uses one fill and one stroke. Choose ImageLabel to keep all visible paints.';
  if (strokes.length && 'strokeWeight' in node && node.strokeWeight === figma.mixed)
    return 'Different border widths are omitted. Use one stroke weight or flatten this layer.';
  for (const paint of paints) {
    if (paint.type !== 'GRADIENT_LINEAR') continue;
    const stops = paint.gradientStops;
    const endpoints = Number(stops[0]?.position > 0) + Number(stops[stops.length - 1]?.position < 1);
    if (stops.length + endpoints > 20)
      return 'Studio simplifies this gradient to 20 stops or fewer, including both ends. Check it in Preview.';
  }
  return '';
}

// Studio layouts take over every child. Keep free positioning when that
// would displace a floating control or force uneven cells into a grid.
export function flowWarning(node: SceneNode) {
  if (!('layoutMode' in node) || !node.layoutMode || node.layoutMode === 'NONE') return '';
  const children = node.children.filter((child) => child.visible !== false);
  if (children.some((child) => 'layoutPositioning' in child && child.layoutPositioning === 'ABSOLUTE'))
    return 'This layout has floating children. FigRo keeps their positions without a Studio list.';
  const grid = node.layoutMode === 'GRID';
  if (!children.length || (!grid && node.layoutWrap !== 'WRAP')) return '';
  const first = children[0];
  if (
    children.some(
      (child) => Math.abs(child.width - first.width) > 0.5 || Math.abs(child.height - first.height) > 0.5,
    )
  )
    return 'The cells have different sizes. FigRo keeps their positions without a fixed Studio grid.';
  if (
    grid &&
    children.some((child, index) => {
      const row = Math.floor(index / node.gridColumnCount);
      const column = index % node.gridColumnCount;
      return (
        Math.abs(child.x - node.paddingLeft - column * (first.width + node.gridColumnGap)) > 0.5 ||
        Math.abs(child.y - node.paddingTop - row * (first.height + node.gridRowGap)) > 0.5
      );
    })
  )
    return 'This grid has custom placement. FigRo keeps each cell in place without a Studio grid.';
  return '';
}

export function describeLayer(node: SceneNode) {
  const stored = read(node, TYPE);
  const chosen: Display = classes.includes(stored as GuiClass) ? (stored as GuiClass) : 'Auto';
  const { tags, clean } = legacy(node.name);
  // The Auto option must predict what clearing an override will actually export.
  const automatic = guess(node, tags);
  const role = chosen === 'Auto' ? automatic : chosen;
  const preference = node.type === 'TEXT' ? read(node, TEXT_FIT) : '';
  const textFit =
    node.type === 'TEXT' && ['TextLabel', 'TextButton', 'TextBox'].includes(role)
      ? fits.find((mode) => mode === preference) || 'scale'
      : undefined;
  const heading = textFit === 'scale' && role === 'TextLabel' && read(node, HEADING) === '1';
  const image = role === 'ImageLabel' || role === 'ImageButton';
  const asset = image ? imageReference(read(node, ASSET)) : '';
  let warning = '';
  if (role === 'Ignored') warning = 'This layer and its children will be skipped.';
  else if (image && 'children' in node && node.children.length)
    warning = 'Flattened to one image, including all child layers.';
  else if (!image && node.type === 'TEXT' && !['TextButton', 'TextLabel', 'TextBox'].includes(role))
    warning = 'The chosen class does not display text.';
  else if (!image) {
    warning = flowWarning(node) || paintWarning(node);
    if (!warning && node.type === 'TEXT' && node.fontName === figma.mixed)
      warning = 'Mixed fonts use a fallback font in Studio.';
  }
  return {
    chosen,
    automatic,
    role,
    heading,
    textFit,
    image,
    asset,
    warning,
    output: read(node, NAME) || clean,
    tags,
  };
}

// Inspect and serialize through the same classifier. A child of an image or
// excluded layer is never counted as a separate exported object.
export function tree(root: SceneNode, max = 5000) {
  const lookup = new Map<string, SceneNode>();
  const origin = position(root);
  const counts = { editable: 0, images: 0, upload: 0, skipped: 0, issues: 0 };
  function visit(node: SceneNode, depth = 0): Layer {
    if (depth > 100 || lookup.size >= max)
      throw new Error('This design is very large. Pick a smaller frame.');
    lookup.set(node.id, node);
    const info = describeLayer(node);
    if (info.role === 'Ignored') counts.skipped++;
    else if (info.image) {
      counts.images++;
      if (!info.asset) counts.upload++;
    } else counts.editable++;
    if (info.warning) counts.issues++;
    const { x, y } = position(node);
    const children =
      !info.image && info.role !== 'Ignored' && 'children' in node
        ? [...node.children].reverse().map((child) => visit(child, depth + 1))
        : [];
    return {
      ...info,
      id: node.id,
      name: node.name,
      kind: node.type,
      width: node.width,
      height: node.height,
      visible: node.visible !== false,
      x: x - origin.x,
      y: y - origin.y,
      children,
    };
  }
  return { hierarchy: visit(root), lookup, counts };
}

export function fileStem(raw: string) {
  const name = Array.from(raw.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').trim())
    .slice(0, 70)
    .join('')
    .replace(/[. ]+$/, '');
  if (!name || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)) return 'Screen';
  return name;
}
