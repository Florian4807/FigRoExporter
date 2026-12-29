import { hash as sha256 } from '@stablelib/sha256';
import { config, deadline, emit, requirePair, sendLayout } from './connect';
import { uploader } from './account';
import { sourceDocumentId } from './identity';
import { fileStem, tree } from './layers';
import { serialize, type Render, type Settings } from './serialize';
import { offerRevision } from './sample-revision';

const CACHE_KEY = 'figro.uploads.v2';
const CACHE_LIMIT = 2000;
const PNG_BUDGET = 128 * 1024 * 1024;
type Destination = 'copy' | 'file' | 'zip' | 'send';
type Batch = { bytes: Uint8Array; file: string; images: Render[] };
type Options = Settings & { action: Destination; owner?: string; approvedImages?: number; rootId: string };

export async function clearCache() {
  await Promise.all([CACHE_KEY, 'uploadCache'].map((k) => figma.clientStorage.deleteAsync(k)));
  emit('cache-cleared');
}

function imageStatus(image: Render, state: string, detail = '') {
  emit('asset', { id: image.base.id, state, detail, asset: image.base.assetId });
}

async function render({ node, white }: Render) {
  const largest = Math.max(node.width, node.height);
  let copy: SceneNode | undefined;
  try {
    // Preserve support for the older _white tag, always disposing of the scratch clone.
    if (white) {
      copy = node.clone();
      const all = [copy, ...('findAll' in copy ? copy.findAll() : [])];
      for (const item of all)
        if ('fills' in item && item.fills !== figma.mixed && item.fills.length) {
          item.fills = [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }];
        }
    }
    const bytes = await deadline(
      (copy || node).exportAsync({
        format: 'PNG',
        constraint: { type: 'SCALE', value: largest > 0 ? Math.min(2, 2048 / largest) : 1 },
        useAbsoluteBounds: true,
      }),
      20000,
      'Render timed out.',
    );
    if (!bytes?.length) throw new Error();
    return bytes;
  } finally {
    if (copy && !copy.removed) copy.remove();
  }
}

async function renderAll(renders: Render[], zip: boolean) {
  const batches = new Map<string, Batch>();
  let used = 0,
    count = 0;
  for (const image of renders) {
    imageStatus(image, 'Rendering');
    emit('progress', { text: 'Rendering images', current: ++count, total: renders.length });
    let bytes: Uint8Array;
    try {
      bytes = await render(image);
    } catch {
      imageStatus(image, 'Failed', 'Figma could not render this layer.');
      throw new Error(
        'Could not render “' + image.base.name + '”. Check its size and visibility, then try again.',
      );
    }
    const digest = Array.from(sha256(bytes), (b) => ('0' + b.toString(16)).slice(-2)).join('');
    const key = 'fr' + digest.slice(0, 24);
    let batch = batches.get(digest);
    if (!batch) {
      used += bytes.length;
      if (used > PNG_BUDGET) throw new Error('The PNGs exceed 128 MB. Export a smaller frame.');
      batch = { bytes, file: key + '__' + fileStem(image.base.name) + '.png', images: [] };
      batches.set(digest, batch);
    }
    batch.images.push(image);
    if (zip) {
      image.base.assetId = key;
      image.base.imageFileName = batch.file;
    }
    imageStatus(image, zip ? 'In package' : 'Ready', Math.ceil(bytes.length / 1024) + ' KB');
  }
  return batches;
}

async function uploadAll(batches: Map<string, Batch>, account: ReturnType<typeof uploader>, screen: string) {
  let cache: Record<string, string> = {},
    readable = true;
  try {
    const saved = await deadline(figma.clientStorage.getAsync(CACHE_KEY), 3000, 'Storage unavailable.');
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) cache = { ...saved };
  } catch {
    readable = false;
    emit('notice', { message: 'Image history is unavailable. Existing uploads may be repeated.' });
  }
  let completed = 0,
    uploaded = 0,
    failures = 0,
    firstError = '';
  const entries = Array.from(batches);
  for (let i = 0; i < entries.length; i += 3) {
    await Promise.all(
      entries.slice(i, i + 3).map(async ([digest, batch]) => {
        const key = account.owner + ':' + digest;
        const cached = /^rbxassetid:\/\/[1-9]\d{0,19}$/.test(cache[key]);
        try {
          if (!cached) {
            batch.images.forEach((img) => imageStatus(img, 'Uploading'));
            const label = fileStem(screen) + ' - ' + fileStem(batch.images[0].base.name);
            cache[key] = await account.upload(label, batch.bytes);
            uploaded++;
          }
          for (const [j, img] of batch.images.entries()) {
            img.base.assetId = cache[key];
            imageStatus(img, cached || j > 0 ? 'Reused' : 'Uploaded');
          }
        } catch (e) {
          const error = e instanceof Error ? e.message : 'Image upload failed.';
          if (!firstError) firstError = error;
          failures += batch.images.length;
          batch.images.forEach((img) => imageStatus(img, 'Failed', error));
        } finally {
          emit('progress', { text: 'Preparing Roblox images', current: ++completed, total: batches.size });
        }
      }),
    );
    // A rejected key or owner cannot be fixed by more attempts.
    if (failures) break;
  }
  if (readable && uploaded) {
    const recent: Record<string, string> = {};
    for (const key of Object.keys(cache).slice(-CACHE_LIMIT)) recent[key] = cache[key];
    try {
      await deadline(figma.clientStorage.setAsync(CACHE_KEY, recent), 3000, 'Storage unavailable.');
    } catch {
      emit('notice', { message: 'Could not save image history. Future exports may upload images again.' });
    }
  }
  if (failures) throw new Error(firstError + ' Review Images and try again.');
  return uploaded;
}

export async function exportScreen(source: SceneNode, options: Options) {
  const { action, rootId, owner, approvedImages } = options;
  if (!['copy', 'file', 'zip', 'send'].includes(action)) throw new Error('Choose an export method.');
  if (source.id !== rootId || source.removed)
    throw new Error('The selected screen changed. Review it again.');
  if (action === 'send') requirePair();
  const { counts } = tree(source, config.maxNodes);
  const settings: Settings = {
    positionMode: options.positionMode === 'offset' ? 'offset' : 'scale',
    applyAspectRatio: !!options.applyAspectRatio,
  };
  const { root, renders } = serialize(source, settings);
  const zip = action === 'zip';
  const account = renders.length && !zip ? uploader() : undefined;
  if (account && (owner !== account.owner || approvedImages !== renders.length)) {
    throw new Error('The owner or image count changed. Confirm this export again.');
  }
  const documentId = sourceDocumentId();
  const batches = await renderAll(renders, zip);
  const images: Record<string, Uint8Array> = {};
  if (zip) for (const batch of batches.values()) images[batch.file] = batch.bytes;
  const uploaded = account ? await uploadAll(batches, account, root.name) : 0;
  const layout = {
    figmaVersion: '2.0',
    documentId,
    rootWidth: root.width,
    rootHeight: root.height,
    ...settings,
    imageOrder: Object.keys(images),
    root,
  };
  let tracking;
  if (action === 'send') {
    emit('progress', { text: 'Sending to Studio', current: 1, total: 1 });
    tracking = await sendLayout(layout);
  }
  const revisionSample = action !== 'zip' ? offerRevision(source) : undefined;
  emit('export-complete', {
    action,
    tracking,
    json: action === 'send' ? undefined : JSON.stringify(layout),
    images: zip ? images : undefined,
    rootName: root.name,
    revisionRoot: revisionSample ? source.id : undefined,
    revisionSample,
    fileName: fileStem(root.name) + '.figro',
    successCount: renders.length,
    totalCount: counts.images,
    skippedCount: zip ? 0 : renders.length - uploaded,
    uploaded,
  });
}
