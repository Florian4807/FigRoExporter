import { ExportRun, ExportStopped } from './export-run';
import { hash as sha256 } from '@stablelib/sha256';
import { config, deadline, emit, requirePair, sendLayout } from './connect';
import { clearVerifiedImages, UploadProblem, uploader } from './account';
import { deleteHistory, imageHistory } from './history';
import { sourceDocumentId } from './identity';
import { checkSize } from './limits';
import { fileStem, tree } from './layers';
import { serialize, selectedLayout, type Render, type Settings } from './serialize';
import { offerRevision } from './sample-revision';

const PNG_BUDGET = 128 * 1024 * 1024;
type Destination = 'copy' | 'file' | 'zip' | 'send';
type Batch = { bytes: Uint8Array; file: string; images: Render[] };
type Options = Settings & {
  action: Destination;
  owner?: string;
  approvedImages?: number;
  selection?: string[];
  rootId: string;
  reviewId?: number;
  runId?: number;
};

export async function clearCache() {
  clearVerifiedImages();
  forgetRecovery();
  discardReview();
  await deleteHistory();
  emit('cache-cleared');
}

function imageStatus(image: Render, state: string, detail = '') {
  const asset = image.base.assetId;
  emit('asset', {
    id: image.base.id,
    state,
    detail,
    asset: asset?.startsWith('rbxassetid://') ? asset : undefined,
  });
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

const fingerprint = (bytes: Uint8Array) =>
  Array.from(sha256(bytes), (b) => ('0' + b.toString(16)).slice(-2)).join('');

async function renderAll(renders: Render[], zip: boolean, reviewing: boolean, run: ExportRun) {
  const batches = new Map<string, Batch>();
  let used = 0,
    count = 0;
  for (const image of renders) {
    if (reviewing && reviewCancelled) break;
    run.check();
    imageStatus(image, 'Rendering');
    emit('progress', {
      text: reviewing ? 'Checking artwork' : 'Rendering images',
      current: ++count,
      total: renders.length,
    });
    let bytes: Uint8Array;
    try {
      bytes = await render(image);
    } catch {
      imageStatus(image, 'Failed', 'Figma could not render this layer.');
      throw new Error(
        'Could not render “' + image.base.name + '”. Check its size and visibility, then try again.',
      );
    }
    run.check();
    const digest = fingerprint(bytes);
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

type Account = ReturnType<typeof uploader>;
type Problem = {
  reason: string;
  state: string;
  name: string;
  id: string;
  count: number;
  ticket?: number;
  mode?: 'check' | 'resolve';
};
export class ImageFailure extends Error {
  constructor(
    message: string,
    readonly image: Problem,
  ) {
    super(message);
  }
}

type Recovery = {
  ticket: number;
  documentId: string;
  rootId: string;
  imageId: string;
  key: string;
  checkpoint: string;
  mode: 'check' | 'resolve';
};
let sequence = 0;
let recovery: Recovery | undefined;

export function forgetRecovery() {
  recovery = undefined;
}

function failure(error: unknown, image: Render, count: number) {
  const reason = error instanceof UploadProblem ? error.reason : 'other';
  const state =
    reason === 'pending' || reason === 'processing'
      ? 'Pending'
      : reason === 'rejected'
        ? 'Rejected'
        : reason === 'unknown'
          ? 'Check Roblox'
          : 'Failed';
  return new ImageFailure(error instanceof Error ? error.message : 'Image upload failed.', {
    reason,
    state,
    name: image.base.name,
    id: image.base.id,
    count,
  });
}

function offerRecovery(issue: ImageFailure, rootId: string, key: string, checkpoint?: string) {
  const mode =
    checkpoint === 'sending' && issue.image.reason === 'unknown'
      ? 'resolve'
      : checkpoint &&
          /^(verify:|rbxassetid:\/\/|operations\/)/.test(checkpoint) &&
          !['read', 'owner', 'login', 'rejected'].includes(issue.image.reason)
        ? 'check'
        : undefined;
  if (mode && checkpoint) {
    const ticket = ++sequence;
    recovery = {
      ticket,
      documentId: sourceDocumentId(),
      rootId,
      imageId: issue.image.id,
      key,
      checkpoint,
      mode,
    };
    // Keep the content fingerprint, operation name and credentials in the sandbox.
    Object.assign(issue.image, { ticket, mode });
  }
  return issue;
}

type Plan = Awaited<ReturnType<typeof planImages>>;
let reviewCancelled = false;
let nextReviewId = 0;
let review: { id: number; signature: string; until: number } | undefined;

export function discardReview() {
  review = undefined;
  reviewCancelled = true;
}

// Previewing may read local history. It never calls Connect, writes document
// data or retains rendered PNGs. Only the sandbox holds the exact comparison.
async function planImages(batches: Map<string, Batch>, account: Account, layout: string) {
  const { cache, save } = await imageHistory();
  const entries = Array.from(batches, ([digest, batch]) => {
    const key = account.owner + ':' + digest;
    const saved = cache[key];
    const known = account.verified.get(key);
    const state = !saved
      ? 'new'
      : saved === 'sending'
        ? 'resolve'
        : known?.asset === saved && known.until > Date.now()
          ? 'reuse'
          : 'check';
    return { key, batch, saved, state };
  });
  const signature = JSON.stringify([
    layout,
    entries.map(({ key, batch, saved, state }) => [
      key,
      saved,
      state,
      batch.images.map((img) => img.base.id),
    ]),
  ]);
  return { entries, cache, save, signature };
}

async function uploadAll(plan: Plan, account: Account, screen: string, rootId: string, run: ExportRun) {
  const { entries, cache, save } = plan;
  const reports: { issue: ImageFailure; key: string }[] = [];
  let completed = 0,
    uploaded = 0;
  const existing = entries.filter((entry) => entry.saved);
  const fresh = entries.filter((entry) => !entry.saved);
  async function processImage({ key, batch, saved }: (typeof entries)[number]) {
    const known = account.verified.get(key);
    const cached = !!saved && known?.asset === saved && known.until > Date.now();
    if (!cached) account.verified.delete(key);
    const report = (state: string, detail = '') => {
      batch.images.forEach((img) => imageStatus(img, state, detail));
      if (['Uploading', 'Processing', 'Verifying'].includes(state))
        emit('progress', {
          text: state + ' ' + batch.images[0].base.name,
          current: completed,
          total: entries.length,
          inFlight: true,
        });
    };
    const checkpoint = (value: string) => save(key, value);
    try {
      const label = fileStem(screen) + ' - ' + fileStem(batch.images[0].base.name);
      const asset = cached
        ? saved
        : saved
          ? await account.verify(saved, checkpoint, report)
          : await account.create(label, batch.bytes, checkpoint, report);
      if (!cached) account.remember(key, asset);
      if (!saved) uploaded++;
      for (const [j, img] of batch.images.entries()) {
        img.base.assetId = asset;
        imageStatus(img, cached || j > 0 ? 'Reused' : 'Approved');
      }
    } catch (error) {
      if (error instanceof ExportStopped) {
        report(cache[key] ? 'Saved' : 'Stopped', cache[key] ? 'Check on next export' : 'Not uploaded');
        return;
      }
      const issue = failure(error, batch.images[0], batch.images.length);
      reports.push({ issue, key });
      report(issue.image.state, issue.message);
    } finally {
      emit('progress', { text: 'Preparing Roblox images', current: ++completed, total: entries.length });
    }
  }
  async function prepare(list: typeof entries, initialCheck: boolean) {
    for (let i = 0; i < list.length;) {
      run.check();
      // Validate access with one real creation before running more in parallel.
      const step = initialCheck && i === 0 ? 1 : 3;
      await Promise.all(list.slice(i, i + step).map(processImage));
      if (reports.length) {
        const { issue, key } = reports.find(({ issue }) => issue.image.reason === 'unknown') || reports[0];
        throw offerRecovery(issue, rootId, key, cache[key]);
      }
      run.check();
      i += step;
    }
  }
  // Resume outstanding work first. If an earlier upload needs attention,
  // newly added artwork must wait until the existing issues are resolved.
  const unresolved = existing.find((entry) => entry.saved === 'sending');
  if (unresolved) await prepare([unresolved], false);
  await prepare(existing, false);
  if (fresh.length) {
    await account.preflight(Math.max(...fresh.map(({ batch }) => batch.bytes.length)));
    await prepare(fresh, true);
  }
  return uploaded;
}

type RecoveryAction = {
  ticket: number;
  action: 'check' | 'match' | 'release';
  assetId?: string;
  confirmed?: boolean;
};

export async function resolveImage(source: SceneNode, options: RecoveryAction) {
  const active = recovery;
  forgetRecovery();
  const stale = new Error('The artwork, owner or upload changed. Review the screen and export again.');
  if (
    !active ||
    active.ticket !== options.ticket ||
    active.rootId !== source.id ||
    source.removed ||
    sourceDocumentId() !== active.documentId
  )
    throw stale;
  const account = uploader();
  if (!active.key.startsWith(account.owner + ':')) throw stale;
  const { action, assetId } = options;
  if (
    active.mode === 'check'
      ? action !== 'check'
      : (action !== 'match' && action !== 'release') || options.confirmed !== true
  )
    throw stale;
  if (action === 'match' && (typeof assetId !== 'string' || !/^[1-9]\d{0,19}$/.test(assetId))) {
    throw new Error('Use the numeric image ID from Creator Dashboard.');
  }
  tree(source, config.maxNodes);
  const { renders } = serialize(source, { positionMode: 'scale', applyAspectRatio: false });
  const image = renders.find((item) => item.base.id === active.imageId);
  if (!image || account.owner + ':' + fingerprint(await render(image)) !== active.key) throw stale;
  const { cache, save } = await imageHistory();
  const { key, checkpoint } = active;
  if (cache[key] !== checkpoint) throw stale;
  if (action === 'release') {
    await save(key, '');
    account.verified.delete(key);
    imageStatus(image, 'Ready', 'Ready for a new upload');
  } else {
    // Only a fully verified, explicitly matched ID may replace an ambiguous
    // request. A denied lookup must leave the original checkpoint untouched.
    const manual = action === 'match';
    try {
      const asset = await account.verify(
        manual ? 'verify:' + assetId : checkpoint,
        (value) => save(key, value),
        (state, detail) => imageStatus(image, state, detail),
        true,
      );
      account.remember(key, asset);
      image.base.assetId = asset;
      imageStatus(image, 'Approved');
    } catch (err) {
      const issue = failure(err, image, 1);
      if (manual) {
        issue.image.reason = 'unknown';
        issue.image.state = 'Check Roblox';
      }
      imageStatus(image, issue.image.state, issue.message);
      throw offerRecovery(issue, source.id, key, cache[key]);
    }
  }
  emit('image-resolved', { action, name: image.base.name, rootId: source.id });
}

let activeRun: ExportRun | undefined;
export function stopExport(id: number) {
  activeRun?.stop(id);
}
export async function exportScreen(source: SceneNode, options: Options, reviewing = false) {
  const run = new ExportRun(reviewing ? undefined : options.runId, source);
  activeRun = run;
  try {
    return await prepareExport(source, options, reviewing, run);
  } catch (error) {
    if (!(error instanceof ExportStopped)) throw error;
    if (reviewing) return emit('review-cancelled');
    emit('export-stopped', { reason: error.reason, requests: run.requests });
  } finally {
    if (activeRun === run) activeRun = undefined;
  }
}
async function prepareExport(source: SceneNode, options: Options, reviewing: boolean, run: ExportRun) {
  forgetRecovery();
  const pending = review;
  review = undefined;
  reviewCancelled = false;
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
  const {
    root,
    renders,
    selection,
    images: scopedImages,
  } = selectedLayout(source, settings, options.selection);
  const imageCount = scopedImages ?? counts.images;
  const zip = action === 'zip';
  const account = renders.length && !zip ? uploader(run) : undefined;
  if (account && (owner !== account.owner || approvedImages !== renders.length)) {
    throw new Error('The owner or image count changed. Confirm this export again.');
  }
  const stale = new Error('The screen, owner or upload history changed. Review the images again.');
  if (reviewing && !account) throw stale;
  if (
    !reviewing &&
    (account || options.reviewId !== undefined) &&
    (!account || !pending || pending.id !== options.reviewId || pending.until <= Date.now())
  )
    throw stale;
  const savedDocumentId = figma.root.getPluginData('figroDocumentId');
  const layout = {
    figmaVersion: selection ? '2.1-selection' : '2.0',
    selection,
    documentId: savedDocumentId && /^[\w-]{1,160}$/.test(savedDocumentId) ? savedDocumentId : 'd'.repeat(160),
    rootWidth: root.width,
    rootHeight: root.height,
    ...settings,
    imageOrder: [] as string[],
    root,
  };
  const draft = JSON.stringify(layout);
  checkSize(draft, action === 'send', renders.length);
  const batches = await renderAll(renders, zip, reviewing, run);
  run.check();
  if (reviewing && reviewCancelled) return emit('review-cancelled');
  let plan: Plan | undefined;
  if (account) {
    // Re-render at approval. A new PNG under the same layer ID, a different
    // document link or a changed destination must invalidate the old consent.
    plan = await planImages(batches, account, action + '\n' + draft);
    run.check();
    if (reviewing) {
      if (reviewCancelled) return emit('review-cancelled');
      review = { id: ++nextReviewId, signature: plan.signature, until: Date.now() + 300000 };
      const rows = plan.entries.map(({ batch, state }) => ({
        id: batch.images[0].base.id,
        name: batch.images[0].base.name,
        size: batch.bytes.length,
        uses: batch.images.length,
        state,
      }));
      return emit('upload-review', {
        reviewId: review.id,
        action,
        owner,
        rootId,
        approvedImages,
        rows,
        name: root.name,
        linked: imageCount - renders.length,
      });
    }
    if (
      !pending ||
      reviewCancelled ||
      plan.signature !== pending.signature ||
      pending.until <= Date.now() ||
      source.removed
    )
      throw stale;
  }
  const images: Record<string, Uint8Array> = {};
  if (zip) {
    for (const batch of batches.values()) images[batch.file] = batch.bytes;
    layout.imageOrder = Object.keys(images);
    checkSize(JSON.stringify(layout), false);
  }
  run.check();
  if (figma.root.getPluginData('figroDocumentId') !== savedDocumentId) throw stale;
  layout.documentId = sourceDocumentId();
  const uploaded = account && plan ? await uploadAll(plan, account, root.name, root.id, run) : 0;
  run.beginDelivery();
  let tracking;
  if (action === 'send') {
    emit('progress', { text: 'Sending to Studio', current: 1, total: 1, delivering: true });
    tracking = await sendLayout(layout);
  }
  const revisionSample = !selection && action !== 'zip' ? offerRevision(source) : undefined;
  emit('export-complete', {
    action,
    tracking,
    json: action === 'send' ? undefined : JSON.stringify(layout),
    images: zip ? images : undefined,
    rootName: root.name,
    revisionRoot: revisionSample ? source.id : undefined,
    revisionSample,
    selectionCount: selection?.length,
    fileName: fileStem(root.name) + (selection ? ' - selection' : '') + '.figro',
    successCount: renders.length,
    totalCount: imageCount,
    skippedCount: zip ? 0 : renders.length - uploaded,
    uploaded,
  });
}
