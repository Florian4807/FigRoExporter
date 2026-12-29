import { utf8Length } from './limits';
import { describeLayer, flowWarning, paintList, position, type GuiClass, type TextFit } from './layers';

export interface NodeSchema {
  id: string;
  name: string;
  type: string;
  robloxClass: GuiClass;
  x: number;
  y: number;
  width: number;
  height: number;
  children: NodeSchema[];
  sourceOrder?: number;
  opacity?: number;
  visible?: boolean;
  rotation?: number;
  cornerRadius?: number;
  // Clockwise from the top left, in design pixels.
  cornerRadii?: [number, number, number, number];
  fills?: readonly Paint[];
  strokes?: readonly Paint[];
  strokeWeight?: number;
  strokeAlign?: 'INSIDE' | 'CENTER' | 'OUTSIDE';
  characters?: string;
  fontSize?: number;
  fontName?: FontName;
  textAlignHorizontal?: string;
  textAlignVertical?: string;
  textColor?: readonly Paint[];
  textCase?: string;
  richText?: string;
  textScaled?: boolean;
  textFit?: TextFit;
  lineHeight?: number;
  isImage: boolean;
  assetId?: string;
  imageFileName?: string;
  clipsContent?: boolean;
  overflowDirection?: string;
  contentWidth?: number;
  contentHeight?: number;
  autoLayout?: {
    direction: string;
    spacing: number;
    crossSpacing?: number;
    columns?: number;
    paddingTop: number;
    paddingBottom: number;
    paddingLeft: number;
    paddingRight: number;
    primaryAxisAlign: string;
    counterAxisAlign: string;
    wrap: string;
  };
  primaryAxisSizingMode?: string;
  tags?: string[];
  applyAspectRatio?: boolean;
}
export type Render = { node: SceneNode; base: NodeSchema; white: boolean };
export type Settings = { positionMode: 'scale' | 'offset'; applyAspectRatio: boolean };

// Figma paints can contain variable references, source hashes and other metadata.
// Send only the actual visual values the importer understands.
function paints(node: SceneNode, key: 'fills' | 'strokes'): Paint[] | undefined {
  const p = paintList(node, key).find((p) => p.type === 'SOLID' || p.type === 'GRADIENT_LINEAR');
  if (!p) return;
  const opacity = p.opacity === 1 ? undefined : p.opacity;
  if (p.type === 'SOLID') {
    const { r, g, b } = p.color;
    return [{ type: 'SOLID', color: { r, g, b }, opacity }];
  }
  if (p.type === 'GRADIENT_LINEAR') {
    return [
      {
        type: 'GRADIENT_LINEAR',
        gradientTransform: p.gradientTransform,
        opacity,
        gradientStops: p.gradientStops.map(({ position, color: { r, g, b, a } }) => ({
          position,
          color: { r, g, b, a },
        })),
      },
    ];
  }
}
function richCharacters(characters: string, textCase?: string) {
  let text = characters;
  if (textCase === 'UPPER') text = text.toUpperCase();
  if (textCase === 'LOWER') text = text.toLowerCase();
  if (textCase === 'TITLE')
    text = text.replace(/\w\S*/g, (s) => s[0].toUpperCase() + s.slice(1).toLowerCase());
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
function richText(node: TextNode) {
  const parts = node.getStyledTextSegments([
    'fills',
    'fontSize',
    'fontWeight',
    'fontName',
    'textDecoration',
    'textCase',
  ]);
  if (parts.length < 2 && (!parts.length || parts[0].textDecoration === 'NONE')) return;
  return parts
    .map((part) => {
      let text = richCharacters(part.characters, part.textCase);
      const attrs = [];
      const paint = part.fills.find((p) => p.visible !== false && p.type === 'SOLID');
      if (paint?.type === 'SOLID') {
        const { r, g, b } = paint.color;
        attrs.push('color="rgb(' + [r, g, b].map((c) => Math.round(c * 255)).join(',') + ')"');
      }
      if (part.fontSize !== node.fontSize) attrs.push('size="' + Math.round(part.fontSize) + '"');
      if (attrs.length) text = '<font ' + attrs.join(' ') + '>' + text + '</font>';
      if (part.fontWeight >= 700) text = '<b>' + text + '</b>';
      if (part.fontName?.style?.toLowerCase().includes('italic')) text = '<i>' + text + '</i>';
      if (part.textDecoration === 'UNDERLINE') text = '<u>' + text + '</u>';
      if (part.textDecoration === 'STRIKETHROUGH') text = '<s>' + text + '</s>';
      return text;
    })
    .join('');
}

// Studio rotates around the center. Express that center in parent-local coordinates.
function location(node: SceneNode, parent?: SceneNode) {
  if (!parent) return { x: 0, y: 0 };
  const transform = node.relativeTransform;
  if (transform) {
    const [[a, b, x], [c, d, y]] = transform;
    return {
      x: x + ((a - 1) * node.width + b * node.height) / 2,
      y: y + (c * node.width + (d - 1) * node.height) / 2,
    };
  }
  const origin = position(parent),
    point = position(node);
  return { x: point.x - origin.x, y: point.y - origin.y };
}

// Take the native-layer snapshot synchronously, before yielding for any PNG render.
// Scale values are calculated from dimensions in Studio, once per import.
export function serialize(source: SceneNode, settings: Settings) {
  const renders: Render[] = [];
  function visit(node: SceneNode, parent?: SceneNode): NodeSchema | null {
    const info = describeLayer(node);
    if (info.role === 'Ignored') return null;
    if (utf8Length(info.output) > 1024)
      throw new Error(
        'Set a shorter Studio name for “' +
          info.output.slice(0, 48) +
          '…”. FigRo accepts names up to 1,024 bytes.',
      );
    if (!node.id || utf8Length(node.id) > 512 || /[\/\x00-\x1f\x7f]/.test(node.id))
      throw new Error('This layer ID cannot be imported. Select a smaller frame or a shallower instance.');
    const base: NodeSchema = {
      id: node.id,
      name: info.output,
      type: node.type,
      robloxClass: info.role,
      ...location(node, parent),
      width: node.width,
      height: node.height,
      children: [],
      isImage: info.image,
    };
    if (info.tags.length) base.tags = info.tags;
    if (node.visible === false) base.visible = false;
    if (parent && settings.applyAspectRatio) base.applyAspectRatio = true;
    if (parent && 'rotation' in node && node.rotation) base.rotation = node.rotation;
    if (info.image) {
      if (info.asset) base.assetId = 'rbxassetid://' + info.asset;
      else renders.push({ node, base, white: info.tags.includes('white') && info.chosen === 'Auto' });
      return base;
    }
    if ('opacity' in node && node.opacity !== 1) base.opacity = node.opacity;
    if ('topLeftRadius' in node) {
      const { topLeftRadius: tl, topRightRadius: tr, bottomRightRadius: br, bottomLeftRadius: bl } = node;
      if (tl !== tr || tr !== br || br !== bl) base.cornerRadii = [tl, tr, br, bl];
    }
    if (
      !base.cornerRadii &&
      'cornerRadius' in node &&
      typeof node.cornerRadius === 'number' &&
      node.cornerRadius > 0
    )
      base.cornerRadius = node.cornerRadius;
    if ('strokeWeight' in node && typeof node.strokeWeight === 'number' && node.strokeWeight > 0) {
      base.strokes = paints(node, 'strokes');
      if (base.strokes) {
        base.strokeWeight = node.strokeWeight;
        if (node.type !== 'TEXT' && 'strokeAlign' in node) base.strokeAlign = node.strokeAlign;
      }
    }
    if (node.type === 'TEXT') {
      base.characters = node.characters;
      if (node.fontSize !== figma.mixed) base.fontSize = node.fontSize;
      if (node.fontName !== figma.mixed) base.fontName = node.fontName;
      base.textAlignHorizontal = node.textAlignHorizontal;
      base.textAlignVertical = node.textAlignVertical;
      base.textScaled = !info.textFit || info.textFit === 'scale';
      if (info.textFit && info.textFit !== 'scale') base.textFit = info.textFit;
      const line = node.lineHeight;
      if (line && line !== figma.mixed && line.unit !== 'AUTO') {
        const unit = line.unit === 'PERCENT' ? 100 : base.fontSize;
        if (unit && line.value > 0) base.lineHeight = Math.min(3, Math.max(0.1, line.value / unit));
      }
      if (node.textCase !== figma.mixed && node.textCase !== 'ORIGINAL') base.textCase = node.textCase;
      base.textColor = paints(node, 'fills');
      try {
        base.richText = richText(node);
      } catch {
        /* Unavailable fonts can leave only plain text. */
      }
      if (info.heading && base.richText === undefined)
        base.richText = richCharacters(node.characters, base.textCase);
    } else base.fills = paints(node, 'fills');
    if (info.role === 'ScrollingFrame' || ('clipsContent' in node && node.clipsContent))
      base.clipsContent = true;
    if ('overflowDirection' in node && node.overflowDirection !== 'NONE')
      base.overflowDirection = node.overflowDirection;
    if (
      'layoutMode' in node &&
      (node.layoutMode === 'VERTICAL' || node.layoutMode === 'HORIZONTAL' || node.layoutMode === 'GRID') &&
      !flowWarning(node)
    ) {
      const grid = node.layoutMode === 'GRID';
      base.autoLayout = {
        direction: grid ? 'HORIZONTAL' : node.layoutMode,
        spacing: grid ? node.gridColumnGap : node.itemSpacing,
        ...(grid
          ? { columns: node.gridColumnCount, crossSpacing: node.gridRowGap }
          : node.layoutWrap === 'WRAP' && node.counterAxisSpacing != null
            ? { crossSpacing: node.counterAxisSpacing }
            : {}),
        paddingTop: node.paddingTop,
        paddingBottom: node.paddingBottom,
        paddingLeft: node.paddingLeft,
        paddingRight: node.paddingRight,
        primaryAxisAlign: grid ? 'MIN' : node.primaryAxisAlignItems,
        counterAxisAlign: grid ? 'MIN' : node.counterAxisAlignItems,
        wrap: grid ? 'WRAP' : node.layoutWrap,
      };
      if (!grid) base.primaryAxisSizingMode = node.primaryAxisSizingMode;
    }
    if ('children' in node)
      for (const item of node.children) {
        const child = visit(item, node);
        if (!child) continue;
        base.children.push(child);
        if (info.role === 'ScrollingFrame' && child.visible !== false) {
          base.contentWidth = Math.max(
            base.contentWidth || 0,
            child.x + child.width + (base.autoLayout?.paddingRight || 0),
          );
          base.contentHeight = Math.max(
            base.contentHeight || 0,
            child.y + child.height + (base.autoLayout?.paddingBottom || 0),
          );
        }
      }
    return base;
  }
  const root = visit(source);
  if (!root) throw new Error('This screen is ignored. Choose a Studio class to include it.');
  return { root, renders };
}

// Keep a path to the original screen without shipping unrelated text or art.
// The original sibling index matters for ZIndex and auto layout in Studio.
export function selectedLayout(source: SceneNode, settings: Settings, selection?: string[]) {
  const { root, renders } = serialize(source, settings);
  if (selection === undefined) return { root, renders, selection, images: undefined };
  const invalid = new Error(
    'Choose separate layers inside the pinned screen. Check for ignored or flattened parents.',
  );
  if (
    !Array.isArray(selection) ||
    !selection.length ||
    selection.length > 5000 ||
    selection.some((id) => typeof id !== 'string' || id === root.id)
  )
    throw invalid;
  const ids = new Set(selection);
  if (ids.size !== selection.length) throw invalid;
  const found: string[] = [];
  const art = new Set<string>();
  function keep(node: NodeSchema, inside: boolean): boolean {
    const selected = ids.has(node.id);
    if (selected) {
      if (inside) throw invalid;
      found.push(node.id);
    }
    if (selected || inside) {
      if (node.isImage) art.add(node.id);
      node.children.forEach((child) => keep(child, true));
      return true;
    }
    node.children = node.children.filter((child, index) => {
      if (!keep(child, false)) return false;
      child.sourceOrder = index + 1;
      return true;
    });
    if (!node.children.length) return false;
    // A route-only ancestor is drawn transparently in the isolated preview.
    delete node.characters;
    delete node.richText;
    delete node.textColor;
    delete node.fills;
    delete node.strokes;
    // Padding and canvas dimensions determine the selected child's scale.
    // Studio uses these as geometry only. It never restyles the route.
    delete node.tags;
    node.type = 'GROUP';
    return true;
  }
  if (!keep(root, false) || found.length !== ids.size) throw invalid;
  return {
    root,
    renders: renders.filter((item) => art.has(item.base.id)),
    selection: found,
    images: art.size,
  };
}
