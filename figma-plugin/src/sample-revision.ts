import { example } from '../../samples/designs.mjs';
import { describeLayer } from './layers';
import type { NodeSchema } from './serialize';

export type SampleLayer = FrameNode | TextNode | EllipseNode;
type Change = {
  node: SampleLayer;
  before: string;
  apply: () => void;
  restore: () => void;
};

// Only hold references to the last sample drawn in this plugin session. Never
// find editable targets by a name in the user's file or by a UI-supplied ID.
let trial: { key: 'shop' | 'level'; root: SampleLayer; changes: Change[]; exported: boolean } | undefined;

function snapshot(node: SampleLayer) {
  if (node.removed || node.fills === figma.mixed || node.fillStyleId || node.strokeStyleId) return '';
  const path = [];
  let current: BaseNode | null = node;
  while (current && current.id !== figma.currentPage.id) {
    if (!('locked' in current) || current.locked || !current.visible) return '';
    const info = describeLayer(current);
    if (info.image || info.role === 'Ignored') return '';
    path.push([current.id, current.name, info.role]);
    current = current.parent;
  }
  if (!current || Object.keys(node.boundVariables || {}).length) return '';
  const state = {
    path,
    fills: node.fills,
    strokes: node.strokes,
    weight: node.strokeWeight,
    align: node.strokeAlign,
    corners:
      node.type === 'FRAME'
        ? [
            node.topLeftRadius,
            node.topRightRadius,
            node.bottomRightRadius,
            node.bottomLeftRadius,
            node.cornerSmoothing,
          ]
        : undefined,
  };
  if (node.type !== 'TEXT') return JSON.stringify(state);
  if (node.textStyleId || node.fontName === figma.mixed || node.fontSize === figma.mixed) return '';
  return JSON.stringify({ ...state, text: node.characters, font: node.fontName, size: node.fontSize });
}

export function prepareRevision(key: string, base: NodeSchema, layers: Map<string, SampleLayer>) {
  trial = undefined;
  if (key !== 'shop' && key !== 'level') return;
  const changes: Change[] = [];
  // Compare the same two designs used by the Studio and file tutorials.
  function visit(a: NodeSchema, b: NodeSchema) {
    const node = layers.get(a.id)!;
    if (node.type === 'TEXT' && a.characters !== b.characters) {
      const previous = node.characters;
      changes.push({
        node,
        before: snapshot(node),
        apply: () => {
          node.characters = b.characters!;
        },
        restore: () => {
          node.characters = previous;
        },
      });
    }
    const paints = b.textColor || b.fills || [];
    if (JSON.stringify(a.textColor || a.fills || []) !== JSON.stringify(paints)) {
      const previous = node.fills;
      changes.push({
        node,
        before: snapshot(node),
        apply: () => {
          node.fills = paints;
        },
        restore: () => {
          node.fills = previous;
        },
      });
    }
    if (node.type === 'FRAME' && a.strokes?.length && !b.strokes?.length) {
      const previous = node.strokes;
      changes.push({
        node,
        before: snapshot(node),
        apply: () => {
          node.strokes = [];
        },
        restore: () => {
          node.strokes = previous;
        },
      });
    }
    if (node.type === 'FRAME' && a.cornerRadii && !b.cornerRadii) {
      // Each assignment can fail independently on a locked or detached layer.
      for (const prop of [
        'topLeftRadius',
        'topRightRadius',
        'bottomRightRadius',
        'bottomLeftRadius',
      ] as const) {
        const previous = node[prop];
        changes.push({
          node,
          before: snapshot(node),
          apply: () => {
            node[prop] = b.cornerRadius || 0;
          },
          restore: () => {
            node[prop] = previous;
          },
        });
      }
    }
    a.children.forEach((child, i) => visit(child, b.children[i]));
  }
  visit(base, example(key, true).root as unknown as NodeSchema);
  trial = { key, root: layers.get(base.id)!, changes, exported: false };
}

function available(root: SceneNode) {
  return (
    trial &&
    trial.root.id === root.id &&
    trial.changes.length === (trial.key === 'shop' ? 4 : 7) &&
    trial.changes.every(({ node, before }) => before && snapshot(node) === before)
  );
}

export function offerRevision(root: SceneNode) {
  if (!trial || !available(root)) return;
  trial.exported = true;
  return trial.key;
}

export async function reviseSample(root: SceneNode) {
  const stale = 'The sample changed. Your edits are safe. Export your own changes or create a new sample.';
  if (!trial?.exported || !available(root)) throw new Error(stale);
  const { changes, key } = trial;
  await Promise.all(['Bold', 'Medium'].map((style) => figma.loadFontAsync({ family: 'Inter', style })));
  if (!available(root)) throw new Error(stale);
  figma.commitUndo();
  const done: Change[] = [];
  try {
    for (const change of changes) {
      change.apply();
      done.push(change);
    }
  } catch {
    let restored = true;
    for (const change of done.reverse()) {
      try {
        change.restore();
      } catch {
        restored = false;
      }
    }
    throw new Error(
      restored
        ? 'Figma could not edit the sample. Its original values were restored.'
        : 'Figma stopped during the edit. Check the sample and use Undo to revert any changes.',
    );
  }
  figma.commitUndo();
  trial = undefined;
  return key;
}
