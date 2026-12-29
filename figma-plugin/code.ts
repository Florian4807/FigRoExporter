import { config, deadline, emit, leave, linkStatus, pair, checkDelivery } from './src/connect';
import * as accounts from './src/account';
import { applyMetadata, classes, tree, validRoot, relinkImages } from './src/layers';
import { sourceDocumentId } from './src/identity';
import { LayoutLimit } from './src/limits';
import {
  clearCache,
  discardReview,
  exportScreen,
  stopExport,
  forgetRecovery,
  ImageFailure,
  resolveImage,
} from './src/export';
import { createSample } from './src/starter';
import { reviseSample } from './src/sample-revision';

figma.showUI(__html__, { width: 1040, height: 684, title: 'FigRo', themeColors: true });
let page = figma.currentPage;
let pinned: SceneNode | undefined;
let inspected = '';
let nodes = new Map<string, SceneNode>();
let revision = 0,
  ready = false,
  busy = false,
  needsRefresh = false;
let refreshTimer: number | undefined;
let accountsReady: Promise<void> | undefined;

function selected() {
  return page.selection.length === 1 ? page.selection[0] : undefined;
}
function selectionChanged() {
  if (!ready || page !== figma.currentPage) return;
  const node = selected();
  if (!pinned && validRoot(node) && !busy) {
    pin(node);
    return;
  }
  if (node && nodes.has(node.id)) inspected = node.id;
  emit('selection', {
    inspected,
    selectedIds: page.selection.every((node) => nodes.has(node.id) && node !== pinned)
      ? page.selection.map((node) => node.id)
      : [],
    candidate: validRoot(node) && node.id !== pinned?.id ? { id: node.id, name: node.name } : null,
  });
}
function pin(node?: SceneNode) {
  discardReview();
  pinned = node;
  inspected = node?.id || '';
  refresh();
}
async function renderPreview(node: SceneNode, rev: number, small = false) {
  const size = Math.max(node.width, node.height, 1);
  const type = small ? 'thumbnail' : 'preview';
  try {
    const bytes = await deadline(
      node.exportAsync({
        format: 'PNG',
        constraint: { type: 'SCALE', value: Math.min(2, (small ? 84 : 1440) / size) },
        useAbsoluteBounds: true,
      }),
      12000,
      'Preview unavailable.',
    );
    if (rev === revision) emit(type, { id: node.id, rev, bytes });
  } catch {
    if (rev === revision) emit(type, { id: node.id, rev });
  }
}
function refresh() {
  if (!ready) return;
  if (busy) {
    needsRefresh = true;
    return;
  }
  if (refreshTimer !== undefined) clearTimeout(refreshTimer);
  needsRefresh = false;
  const rev = ++revision;
  nodes.clear();
  if (!pinned || pinned.removed || page !== figma.currentPage) {
    pinned = undefined;
    inspected = '';
    emit('screen', { rev, hierarchy: null });
    selectionChanged();
    return;
  }
  try {
    const { hierarchy, lookup, counts } = tree(pinned, config.maxNodes);
    nodes = lookup;
    if (!nodes.has(inspected)) inspected = pinned.id;
    emit('screen', { rev, hierarchy, counts, inspected });
    selectionChanged();
    void renderPreview(pinned, rev);
  } catch (error) {
    emit('screen', { rev, hierarchy: null });
    emit('error', { message: error instanceof Error ? error.message : 'Could not read this screen.' });
    selectionChanged();
  }
}
function scheduleRefresh() {
  if (refreshTimer !== undefined) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refresh, 280);
}
function changePage() {
  page.off('nodechange', scheduleRefresh);
  page = figma.currentPage;
  page.on('nodechange', scheduleRefresh);
  pin();
}
figma.on('selectionchange', selectionChanged);
figma.on('currentpagechange', changePage);
page.on('nodechange', scheduleRefresh);

figma.ui.onmessage = async (msg) => {
  if (!msg || typeof msg.type !== 'string') return;
  try {
    if (msg.type === 'ready') {
      ready = true;
      emit('init', { ...config, classes });
      accountsReady ||= accounts.loadProfiles();
      linkStatus();
      if (pinned) refresh();
      else pin(validRoot(selected()) ? selected() : undefined);
      await accountsReady;
      accounts.status();
      return;
    }
    if (msg.type === 'resize') {
      figma.ui.resize(
        Math.round(Math.max(680, Math.min(1800, msg.width))),
        Math.round(Math.max(480, Math.min(1200, msg.height))),
      );
      return;
    }
    if (msg.type === 'thumbnail') {
      const node = nodes.get(msg.id);
      if (node && !node.removed && msg.rev === revision) await renderPreview(node, revision, true);
      return;
    }
    if (msg.type === 'inspect') {
      const node = nodes.get(msg.id);
      if (!node || node.removed) return;
      inspected = node.id;
      page.selection = [node];
      selectionChanged();
      return;
    }
    if (msg.type === 'check-delivery') return await checkDelivery(msg.id);
    if (msg.type === 'discard-review') return discardReview();
    if (msg.type === 'stop-export') return stopExport(msg.runId);
    if (busy) throw new Error('Wait for the current operation to finish.');
    if (
      ['export', 'review-upload', 'sample', 'revise-sample', 'resolve-image', 'clear-cache'].includes(
        msg.type,
      )
    ) {
      busy = true;
      try {
        if (msg.type === 'clear-cache') {
          if (msg.confirmed !== true) throw new Error('Confirm that all image history should be cleared.');
          await clearCache();
        } else if (msg.type === 'resolve-image') {
          if (!pinned || pinned.removed) throw new Error('Review the current screen and try again.');
          await resolveImage(pinned, msg);
        } else if (msg.type === 'sample') {
          pinned = await createSample(msg.key);
          inspected = pinned.id;
          needsRefresh = true;
          emit('sample-ready');
        } else if (msg.type === 'revise-sample') {
          if (msg.confirmed !== true || !pinned || pinned.removed || pinned.id !== msg.rootId)
            throw new Error('Confirm the update on the original sample.');
          needsRefresh = true;
          const key = await reviseSample(pinned);
          emit('sample-revised', { key });
        } else {
          if (!pinned || pinned.removed) throw new Error('Select a screen to export.');
          await exportScreen(pinned, msg, msg.type === 'review-upload');
        }
      } finally {
        busy = false;
        if (needsRefresh || pinned?.removed) refresh();
      }
      return;
    }
    if (msg.type === 'pin') {
      const node = selected();
      if (!validRoot(node) || node.id !== msg.id)
        throw new Error('Select one frame, group, component or section in Figma.');
      return pin(node);
    }
    if (msg.type === 'relink') {
      if (
        !pinned ||
        pinned.removed ||
        msg.rootId !== pinned.id ||
        msg.rev !== revision ||
        msg.confirmed !== true
      )
        throw new Error('Screen changed. Review the links again.');
      try {
        const changed = relinkImages(pinned, msg.from, msg.to, msg.ids);
        discardReview();
        emit('notice', { message: changed + ' image links updated' });
      } finally {
        refresh();
      }
      return;
    }
    if (msg.type === 'metadata') {
      const node = nodes.get(msg.id);
      if (!node || node.removed) throw new Error('Select a layer in this screen.');
      applyMetadata(node, msg.field, String(msg.value || ''));
      inspected = node.id;
      refresh();
      return;
    }
    if (msg.type === 'refresh') return refresh();
    if (msg.type === 'new-document-id') {
      if (msg.confirmed !== true) throw new Error('Confirm that this file should start a separate link.');
      discardReview();
      sourceDocumentId(true);
      emit('notice', { message: 'This file will create new screens on its next import.' });
      return;
    }
    if (msg.type === 'pair' || msg.type === 'leave') discardReview();
    if (msg.type === 'pair') return await pair(msg.code);
    if (msg.type === 'leave') return await leave();
    if (msg.type === 'status') {
      linkStatus();
      accounts.status();
      return;
    }
    await accountsReady;
    if (msg.type === 'diagnostics') {
      linkStatus();
      accounts.status();
      return await accounts.diagnose(msg.attempt);
    }
    if (msg.type === 'health') return await accounts.checkService();
    if (['login', 'use-key', 'use-profile', 'change-owner', 'logout', 'forget'].includes(msg.type)) {
      discardReview();
      forgetRecovery();
    }
    if (msg.type === 'login') return await accounts.signIn();
    if (msg.type === 'cancel-login') return accounts.cancelLogin();
    if (msg.type === 'use-key') {
      await accounts.useKey(msg.kind, msg.id, msg.name || '', msg.key, msg.remember === true);
    } else if (msg.type === 'use-profile') accounts.useProfile(msg.profile);
    else if (msg.type === 'change-owner') accounts.changeOwner(msg.kind, msg.id);
    else if (msg.type === 'logout' || msg.type === 'forget') await accounts.disconnect(msg.type === 'forget');
    else return;
    emit('account-updated', { action: msg.type });
  } catch (error) {
    emit(['export', 'resolve-image', 'review-upload'].includes(msg.type) ? 'export-error' : 'error', {
      ...(error instanceof ImageFailure && { image: error.image }),
      ...(error instanceof LayoutLimit && { fallback: error.fallback }),
      action: msg.type,
      message: error instanceof Error ? error.message : 'This step failed. Try again.',
    });
  }
};
