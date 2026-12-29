import { $, esc, icon, owner, ownerLabel, send, state, top, exportCounts } from './panel-state';

const stateLabel = { new: 'New', reuse: 'Reuse', check: 'Verify', resolve: 'Check Roblox' };
const plural = (n, text) => n + ' ' + text + (n === 1 ? '' : 's');
function size(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1048576) return Math.ceil(bytes / 1024) + ' KB';
  return (bytes / 1048576).toFixed(1) + ' MB';
}
function renderImages(rows) {
  const element = $('#upload-list');
  const pageSize = window.innerHeight < 570 ? 2 : 4;
  const rank = { resolve: 0, check: 1, new: 2, reuse: 3 };
  const sorted = rows.slice().sort((a, b) => {
    return rank[a.state] - rank[b.state];
  });
  let offset = 0;
  const refresh = () => {
    const group = sorted.slice(offset, offset + pageSize);
    element.innerHTML = group
      .map((row) => {
        const url = state.thumbs.get(row.id);
        return (
          '<li><div class="thumb" data-thumb="' +
          esc(row.id) +
          '">' +
          (url ? '<img alt="" src="' + url + '">' : icon('image', 18)) +
          '</div>' +
          '<div class="grow"><b title="' +
          esc(row.name) +
          '" class="ellipsis">' +
          esc(row.name) +
          '</b><small>' +
          size(row.size) +
          (row.uses > 1 ? ' · ' + row.uses + ' layers' : '') +
          '</small></div>' +
          '<span data-stage="' +
          row.state +
          '">' +
          stateLabel[row.state] +
          '</span></li>'
        );
      })
      .join('');
    for (const row of group) {
      if (!state.thumbs.has(row.id)) {
        state.thumbs.set(row.id, null);
        send('thumbnail', { id: row.id, rev: state.rev });
      }
    }
    if (sorted.length <= pageSize) return;
    $('#page-prev').disabled = !offset;
    $('#page-next').disabled = offset + pageSize >= sorted.length;
    $('#page-count').textContent = offset + 1 + '–' + (offset + group.length) + ' of ' + rows.length;
  };
  $('#image-pages').hidden = sorted.length <= pageSize;
  $('#page-prev').onclick = () => {
    offset -= pageSize;
    refresh();
    if (!offset) $('#page-next').focus();
  };
  $('#page-next').onclick = () => {
    offset += pageSize;
    refresh();
    if ($('#page-next').disabled) $('#page-prev').focus();
  };
  refresh();
}

export function uploadDialogs({ show, button, privacy, chooseExport, run, proceed, connect }) {
  function begin(action) {
    state.busy = true;
    top();
    show(
      'reviewing',
      'Checking artwork',
      '<p id="progress-text" role="status">Comparing images with this owner’s history…</p>' +
        '<progress id="progress"></progress><small>This check runs in Figma. Nothing has been uploaded.</small>' +
        button('cancel-review', 'Cancel', 'soft'),
    );
    $('#cancel-review').onclick = () => {
      state.screen = 'cancelling';
      $('#cancel-review').disabled = true;
      $('#cancel-review').textContent = 'Cancelling…';
      send('discard-review');
    };
    send('review-upload', {
      action,
      owner: owner(),
      rootId: state.root.id,
      approvedImages: exportCounts().upload,
      selection: state.scope?.ids,
      positionMode: state.positionMode,
      applyAspectRatio: state.applyAspectRatio,
    });
  }

  function complete(msg) {
    state.busy = false;
    top();
    if (
      state.screen !== 'reviewing' ||
      msg.type === 'review-cancelled' ||
      !state.account ||
      msg.owner !== owner() ||
      msg.rootId !== state.root?.id
    ) {
      send('discard-review');
      return chooseExport();
    }
    const { action, rows, linked, approvedImages, reviewId, rootId } = msg;
    const fresh = rows.filter((row) => row.state === 'new');
    const checks = rows.filter((row) => row.state === 'check').length;
    const reuse = rows.filter((row) => row.state === 'reuse').length;
    const unknown = rows.length - fresh.length - checks - reuse;
    const amount = size(fresh.reduce((n, row) => n + row.size, 0));
    const verb = { send: 'send to Studio', copy: 'copy layout', file: 'save layout' }[action];
    const title = unknown
      ? 'Check unfinished uploads'
      : fresh.length
        ? 'Review ' + plural(fresh.length, 'new upload')
        : checks
          ? 'Verify saved images'
          : 'Reuse approved images';
    const summary = [
      fresh.length ? plural(fresh.length, 'new image') + ' (' + amount + ')' : 'No new uploads',
      checks && checks + ' to verify',
      reuse && reuse + ' ready',
      linked && linked + ' linked by ID',
    ]
      .filter(Boolean)
      .join(' · ');
    const cta = unknown
      ? 'Resolve upload'
      : fresh.length
        ? 'Upload ' + plural(fresh.length, 'image') + ' and ' + verb
        : checks
          ? 'Verify and ' + verb
          : { send: 'Send to Studio', copy: 'Copy for Studio', file: 'Download layout' }[action];
    const account = state.account;
    const accountName = account.name === ownerLabel() ? '' : esc(account.name) + ' · ';
    const credential = account.signedIn ? 'sign-in token' : 'API key';
    const detail = unknown
      ? 'A previous request lost its response. Resolve it before uploading new artwork.'
      : fresh.length
        ? 'New PNGs, image names, owner ID and your ' +
          credential +
          ' pass through <b>' +
          esc(state.config.origin) +
          '</b> to Roblox. FigRo checks ownership and moderation before delivery.'
        : checks
          ? 'FigRo rechecks pending uploads and saved IDs through <b>' +
            esc(state.config.origin) +
            '</b> using your ' +
            credential +
            '. No new images will be uploaded.'
          : 'This owner’s images are already approved. FigRo will use the saved IDs without uploading again.';
    show(
      'upload',
      title,
      '<div class="upload-owner">' +
        icon(account.kind, 18) +
        '<div class="grow"><small>Roblox owner</small><b class="wrap">' +
        accountName +
        esc(ownerLabel()) +
        '</b></div><button id="edit-owner" class="link">Change owner</button></div>' +
        '<div class="plan-summary"><b class="ellipsis" title="' +
        esc(msg.name) +
        '">' +
        esc(msg.name) +
        '</b><p>' +
        summary +
        '</p></div>' +
        '<div><ul id="upload-list" aria-label="Unique images"></ul><div id="image-pages">' +
        '<button id="page-prev">Previous</button><small id="page-count" role="status"></small><button id="page-next">Next</button></div></div>' +
        (approvedImages > rows.length
          ? '<p class="upload-note">' +
            plural(approvedImages, 'layer') +
            ' share ' +
            plural(rows.length, 'unique image') +
            '.</p>'
          : '') +
        '<p class="upload-note">' +
        detail +
        '</p>' +
        privacy(),
    );
    $('#modal').insertAdjacentHTML(
      'afterend',
      '<div id="review-footer">' +
        button('upload', cta) +
        button('offline', 'Download ZIP instead', 'link') +
        '</div>',
    );
    renderImages(rows);
    $('#upload').onclick = () => run(action, { owner: msg.owner, rootId, approvedImages, reviewId });
    $('#edit-owner').onclick = () => {
      send('discard-review');
      connect(true, !account.signedIn);
    };
    $('#offline').onclick = () => proceed('zip');
  }
  return { begin, complete };
}
