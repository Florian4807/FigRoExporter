import { $, all, icon, esc, ownerLabel, send, state, top } from './panel-state';
import { changeTab } from './inspector';

const titles = {
  unknown: 'Check Creator Dashboard',
  processing: 'Roblox is processing the image',
  pending: 'Waiting for Roblox',
  rejected: 'Replace the rejected image',
  write: 'Upload permission needed',
  read: 'Read permission needed',
  login: 'Reconnect to Roblox',
  owner: 'Check the image owner',
  rate: 'Roblox needs more time',
};

function imageRow(item) {
  const src = state.thumbs.get(item.id);
  const count = item.count > 1 ? ' · Used on ' + item.count + ' layers' : '';
  const owner = state.account ? '<small>' + esc(ownerLabel()) + '</small>' : '';
  return (
    '<div class="image-problem"><div class="thumb">' +
    (src ? '<img alt="" src="' + src + '">' : icon('image', 20)) +
    '</div><div class="grow"><b class="ellipsis" title="' +
    esc(item.name) +
    '">' +
    esc(item.name) +
    '</b>' +
    owner +
    '</div><span class="issue-state' +
    (item.state === 'Pending' ? ' waiting' : '') +
    '">' +
    esc(item.state + count) +
    '</span></div>'
  );
}

export function recoveryDialogs({ show, close, button, chooseExport, proceed, connect }) {
  function review(item) {
    close();
    changeTab('images');
    if (item && state.layers.some((layer) => layer.id === item.id)) {
      send('inspect', { id: item.id });
      const row = all('#images [data-inspect]').find((el) => el.dataset.inspect === item.id);
      row?.focus();
      row?.scrollIntoView({ block: 'nearest' });
    }
  }
  function resolve(item, action, data = {}) {
    state.busy = true;
    top();
    show(
      'working',
      action === 'release' ? 'Updating image history' : 'Checking this image',
      '<p>Confirming that the artwork and owner still match. No images will be uploaded.</p><progress></progress>',
    );
    send('resolve-image', { ticket: item.ticket, action, ...data });
  }
  function confirmRelease(msg) {
    show(
      'confirm-image',
      'Reset this upload?',
      imageRow(msg.image) +
        '<p>Reset only if Creator Dashboard shows no image for this upload. An earlier request could still finish and create a duplicate.</p>' +
        '<label class="check"><input id="checked-owner" type="checkbox">I verified that this owner has no new image.</label>' +
        button('release-image', 'Reset this upload', 'soft danger') +
        button('back-to-image', 'Go back', 'link'),
    );
    const reset = $('#release-image');
    reset.disabled = true;
    $('#checked-owner').onchange = (e) => (reset.disabled = !e.target.checked);
    reset.onclick = () => {
      if ($('#checked-owner').checked) resolve(msg.image, 'release', { confirmed: true });
    };
    $('#back-to-image').onclick = () => failed(msg);
  }

  function failed(msg) {
    if (msg.fallback) {
      const file = msg.fallback === 'file';
      show(
        'failed',
        file ? 'Use a layout file' : 'Choose a smaller screen',
        '<p role="alert">' +
          esc(msg.message) +
          '</p>' +
          (file ? button('save-layout', 'Save layout instead') : '') +
          button('back-to-screen', 'Back to screen', file ? 'soft' : 'primary'),
      );
      if (file) $('#save-layout').onclick = () => proceed('file');
      $('#back-to-screen').onclick = close;
      return;
    }
    const item = msg.image;
    const reason = item?.reason;
    const account = ['write', 'read', 'login', 'owner'].includes(reason);
    const replace = reason === 'rejected';
    const action = item?.mode;
    let primary = '';
    if (account) {
      primary =
        (reason === 'read'
          ? '<small>Your upload is saved. Return with read access for the same owner to verify it.</small>'
          : '') +
        button(
          'fix-access',
          state.account?.signedIn
            ? 'Check upload owner'
            : state.account
              ? 'Change account or key'
              : 'Reconnect Roblox',
        );
    } else if (replace) primary = button('review-images', 'Select layer in Figma');
    else if (action === 'check') primary = button('recheck', 'Check status');
    else if (action === 'resolve') {
      primary =
        '<form id="match-form" class="stack">' +
        '<label>Existing image ID<input id="match-image" required pattern="[1-9][0-9]{0,19}" inputmode="numeric" autocomplete="off" placeholder="Image ID from Creator Dashboard"></label>' +
        '<small>Choose the matching artwork. FigRo checks ownership and approval before saving it for this owner.</small>' +
        button('match-asset', 'Verify and use this image') +
        '</form>' +
        button('no-asset', 'I checked and found no image', 'link');
    }
    const extra =
      state.counts.images && !replace && !action && !account
        ? button('review-images', 'Review images', 'link')
        : '';
    show(
      'failed',
      titles[reason] || 'Export stopped',
      (item ? imageRow(item) : '') +
        '<p id="problem-detail" role="alert">' +
        esc(msg.message) +
        '</p>' +
        primary +
        (primary ? '<div class="recovery-actions">' : '') +
        button('retry', 'Review options', primary ? 'soft' : 'primary') +
        button('offline', 'Download ZIP', 'soft') +
        (primary ? '</div>' : '') +
        extra,
    );
    $('#retry').onclick = () => (state.root ? chooseExport() : close());
    $('#offline').onclick = () => proceed('zip');
    if ($('#fix-access')) $('#fix-access').onclick = () => connect(true, !state.account?.signedIn);
    if ($('#review-images')) $('#review-images').onclick = () => review(item);
    if ($('#recheck')) $('#recheck').onclick = () => resolve(item, 'check');
    if ($('#no-asset')) $('#no-asset').onclick = () => confirmRelease(msg);
    if ($('#match-form'))
      $('#match-form').onsubmit = (e) => {
        e.preventDefault();
        resolve(item, 'match', { confirmed: true, assetId: $('#match-image').value });
      };
  }

  function resolved(msg) {
    const reset = msg.action === 'release';
    show(
      'resolved',
      reset ? 'Ready to try again' : 'Image approved',
      '<div class="transfer-name">' +
        icon('check', 18) +
        '<b>' +
        esc(msg.name) +
        '</b></div>' +
        '<p>' +
        (reset
          ? 'Only this upload was reset. All other image history is intact.'
          : 'Roblox confirmed the owner and approved this image. FigRo saved the match for your next export.') +
        '</p>' +
        button('resume-export', 'Review export') +
        button('done', 'Done', 'soft'),
    );
    $('#resume-export').onclick = () => {
      if (state.root?.id === msg.rootId) chooseExport();
      else close();
    };
    $('#done').onclick = close;
  }
  return { failed, resolved };
}
