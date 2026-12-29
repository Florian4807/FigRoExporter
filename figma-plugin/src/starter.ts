import { example } from '../../samples/designs.mjs';
import { applyMetadata } from './layers';
import type { NodeSchema } from './serialize';
import { prepareRevision, type SampleLayer } from './sample-revision';

function draw(data: NodeSchema, parent: PageNode | FrameNode, layers: Map<string, SampleLayer>) {
  const node =
    data.type === 'TEXT'
      ? figma.createText()
      : data.type === 'ELLIPSE'
        ? figma.createEllipse()
        : figma.createFrame();
  parent.appendChild(node);
  try {
    if (node.type === 'TEXT') {
      node.fontName = data.fontName!;
      node.characters = data.characters || '';
      node.fontSize = data.fontSize!;
      node.textAutoResize = 'NONE';
      node.textAlignHorizontal = data.textAlignHorizontal as TextNode['textAlignHorizontal'];
      node.textAlignVertical = 'CENTER';
      node.fills = data.textColor || [];
      if (data.richText !== undefined) applyMetadata(node, 'heading', '1');
    } else {
      node.fills = data.fills || [];
      if (node.type === 'FRAME') {
        node.clipsContent = false;
        if (data.cornerRadii) {
          [node.topLeftRadius, node.topRightRadius, node.bottomRightRadius, node.bottomLeftRadius] =
            data.cornerRadii;
        } else node.cornerRadius = data.cornerRadius || 0;
        if (data.robloxClass === 'TextButton') applyMetadata(node, 'class', 'TextButton');
        for (const child of data.children) draw(child, node, layers);
      }
    }
    if (data.strokes) {
      node.strokes = data.strokes;
      node.strokeWeight = data.strokeWeight || 1;
      if (data.strokeAlign) node.strokeAlign = data.strokeAlign;
    }
    node.resize(data.width, data.height);
    node.x = data.x;
    node.y = data.y;
    node.name = data.name;
    layers.set(data.id, node);
    return node;
  } catch (err) {
    node.remove();
    throw err;
  }
}
export async function createSample(key: string) {
  const page = figma.currentPage;
  const root = example(key).root as unknown as NodeSchema;
  await Promise.all(['Bold', 'Medium'].map((style) => figma.loadFontAsync({ family: 'Inter', style })));
  if (page !== figma.currentPage) throw new Error('The page changed. Try again on this page.');
  const layers = new Map<string, SampleLayer>();
  const node = draw(root, page, layers);
  const center = figma.viewport.center;
  node.y = Math.round(center.y - node.height / 2);
  let x = Math.round(center.x - node.width / 2);
  const bounds = page.children
    .filter((n) => n.id !== node.id)
    .map((n) => n.absoluteBoundingBox)
    .filter((b) => b && b.y < node.y + node.height && b.y + b.height > node.y)
    .sort((a, b) => a!.x - b!.x);
  for (const box of bounds) {
    if (box && box.x < x + node.width + 64 && box.x + box.width + 64 > x)
      x = Math.ceil(box.x + box.width + 64);
  }
  node.x = x;
  prepareRevision(key, root, layers);
  page.selection = [node];
  figma.viewport.scrollAndZoomIntoView([node]);
  return node;
}
