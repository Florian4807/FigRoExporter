import { readFile } from 'node:fs/promises';
import { example } from '../samples/designs.mjs';
import { reviewPage } from '../figma-plugin/src/handoff.mjs';

// shop-artwork.png is a 1440 px capture of the bundled shop fixture in the
// compiled panel test. Use the same report renderer for packaging and saving.
export async function sampleReview() {
  const png = await readFile(new URL('../samples/shop-artwork.png', import.meta.url));
  const image = 'data:image/png;base64,' + png.toString('base64');
  const data = example('shop');
  const counts = { editable: 0, images: 0, skipped: 0 };
  function layer(node, parent) {
    const { width, height, name: output, robloxClass: role } = node;
    const x = (parent?.x || 0) + node.x;
    const y = (parent?.y || 0) + node.y;
    const item = { width, height, x, y, output, role, parent };
    counts.editable++;
    item.children = node.children.map((child) => layer(child, item));
    return item;
  }
  return reviewPage({ root: layer(data.root), counts, positionMode: data.positionMode, image, names: true });
}
