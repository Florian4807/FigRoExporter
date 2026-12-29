import { reviewDialog } from './save-review';
import { diagnosticDialog } from './diagnostics';
import { makePackage } from './package.mjs';
import { recoveryDialogs } from './recovery';
import { uploadDialogs } from './upload-review';
import {
  $,
  all,
  esc,
  icon,
  state,
  send,
  error,
  paired,
  ownerLabel,
  note,
  toast,
  top,
  exportCounts,
} from './panel-state';
import { changeTab } from './inspector';
import { chooseDevice, setCustomSize } from './canvas';
import { customProfile, projectScreen, touchTarget } from './devices.mjs';

const dialog = $('#dialog');
const button = (id, text, style = 'primary') =>
  '<button class="' + style + ' wide" id="' + id + '">' + esc(text) + '</button>';
const prepareReview = reviewDialog({ show, close, button, download });
const diagnostics = diagnosticDialog({ show, settings, button, clipboard });
const recovery = recoveryDialogs({ show, close, button, chooseExport, proceed, connect });
const choice = (id, glyph, title, text, active = false) =>
  '<button id="' +
  id +
  '" class="choice' +
  (active ? ' recommend' : '') +
  '">' +
  icon(glyph, 19) +
  '<span class="grow"><b>' +
  esc(title) +
  '</b><small>' +
  esc(text) +
  '</small></span>' +
  icon('right', 14) +
  '</button>';
const service = () => esc(state.config.origin);
const localTip = () =>
  state.config.local
    ? '<div class="hint">Keep <b>FigRo Connect</b> running on this computer while you use this feature.</div>'
    : '';
const privacy = () =>
  '<details><summary>Privacy &amp; storage</summary>' +
  '<p>Preview, class settings, file preparation and ZIP packaging run in Figma. FigRo writes an ID on your document and any Studio overrides on the layers. Your original names stay intact.</p>' +
  '<p>FigRo Connect at <b>' +
  service() +
  '</b> handles optional pairing and sign-in. When you send a layout, its layer names, text, geometry, styles, IDs and image references are held until collected or for up to five minutes. Studio can send back a review status for up to five minutes. Pairing lasts up to 30 minutes.</p>' +
  '<p>For uploads, Connect receives image names, PNGs, the owner ID and your API key or sign-in token, and forwards the upload to Roblox. Sign-in uses a browser redirect and short-lived authorization data. The application does not log credentials.</p>' +
  '<p>Access tokens stay in the session. A key is stored in Figma client storage only if you choose Remember. Upload history stores owner IDs, image fingerprints, unfinished operations and asset IDs. Forget keys and clear image history separately in Settings. Roblox retains uploaded assets.</p></details>';

const stages = {
  waiting: [
    'Waiting for Studio',
    'Open FigRo in Edit mode. If the last result is still open, choose Import another screen. Finish any review or clear the paste field to receive this layout.',
    1,
  ],
  collected: [
    'Studio requested the layout',
    'Check the paired FigRo window. If you see Review waiting transfer, choose it to continue.',
    1,
  ],
  review: [
    'In review',
    'Check the incoming design in Studio. Choose Create or Apply there to make changes, or Back to leave the place as it is.',
    2,
  ],
  applied: ['Applied in Studio', 'Studio confirmed the import. Save your place to keep the changes.', 3],
  partial: [
    'Selected changes applied',
    'Studio applied the selection. Some changes were left for a later review.',
    3,
  ],
  unchanged: ['No changes needed', 'Studio finished the review without changing the place.', 3],
  skipped: [
    'Changes skipped',
    'Studio kept the current values. You can send the design again later.',
    3,
    true,
  ],
  dismissed: [
    'Review closed',
    'The review ended without applying this layout. Send it again when you are ready.',
    2,
    true,
  ],
  rejected: [
    'Studio could not open the layout',
    'Check the message in the Studio importer, then correct the screen and export again.',
    2,
    true,
  ],
  expired: [
    'Status expired',
    'Check Studio before sending again. Uncollected layouts expire after five minutes.',
    0,
    true,
  ],
  ended: ['Pairing ended', 'Check the place in Studio. Pair again to send another layout.', 0, true],
  unavailable: [
    'Checking the connection',
    'Check your connection to FigRo Connect and look in Studio before sending again.',
    0,
    true,
  ],
};
let watching, timer;
function stopTracking() {
  clearTimeout(timer);
  watching = undefined;
}
function deliveryStatus({ id, status }) {
  if (watching?.id !== id || !dialog.open || !$('#delivery')) return;
  clearTimeout(timer);
  if (!Object.prototype.hasOwnProperty.call(stages, status)) status = 'unavailable';
  const pending = ['waiting', 'collected', 'review', 'unavailable'].includes(status);
  const live = pending && Date.now() < watching.until;
  if (pending && !live) status = 'expired';
  const [title, body, step, attention] = stages[status];
  if (watching.status !== status) {
    watching.status = status;
    $('#dialog-title').textContent = title;
    $('#delivery').textContent = body;
    $('#delivery').dataset.status = status;
    const steps = $('#delivery-steps');
    steps.hidden = !step;
    steps.classList.toggle('attention', !!attention);
    [...steps.children].forEach((el, i) => {
      el.classList.toggle('completed', i + 1 < step);
      el.classList.toggle('current', i + 1 === step);
    });
    $('#delivery-note').textContent = live
      ? 'Only status returns to Figma. Close to stop checking. Uncollected layouts expire in five minutes.'
      : 'Status from this transfer only. Later edits and Undo are separate.';
    const next = $('#try-revision');
    if (next) next.hidden = !['applied', 'partial', 'unchanged'].includes(status);
    if (!live) note(title);
  }
  if (live) {
    timer = setTimeout(
      () => {
        if (watching?.id !== id) return;
        if (Date.now() >= watching.until) deliveryStatus({ id, status: 'expired' });
        else send('check-delivery', { id });
      },
      Math.max(0, Math.min(watching.until - Date.now(), status === 'unavailable' ? 5000 : 1750)),
    );
  } else stopTracking();
}

function show(screen, title, html) {
  stopTracking();
  state.screen = screen;
  dialog.dataset.screen = screen;
  $('#review-footer')?.remove();
  $('#toast').hidden = true;
  $('#dialog-title').textContent = title;
  $('#feedback').hidden = true;
  $('#modal').innerHTML = '<div class="stack">' + html + '</div>';
  $('#modal').scrollTop = 0;
  $('#close').disabled = state.busy;
  if (!dialog.open) dialog.showModal();
  $('#dialog-title').focus({ preventScroll: true });
}
function close() {
  if (state.screen === 'reviewing') return $('#cancel-review')?.click();
  if (state.busy) return;
  if (state.screen === 'upload') send('discard-review');
  stopTracking();
  if (state.screen === 'signing') send('cancel-login');
  if (['review-file', 'review-saved'].includes(state.screen)) $('#modal').replaceChildren();
  state.screen = null;
  state.scope = null;
  $('#review-footer')?.remove();
  state.intent = '';
  dialog.close();
}
function customSizeDialog() {
  if (!state.root || state.busy || dialog.open) return;
  const initial = state.customSize || { width: 390, height: 844, touch: true };
  show(
    'custom-size',
    'Check a custom size',
    '<p>Enter the usable area after device insets, in logical pixels. This preview leaves your design unchanged.</p>' +
      '<form id="size-form" class="stack">' +
      '<div class="row size-fields">' +
      '<label>Width (px)<input id="custom-width" inputmode="numeric" autocomplete="off" required></label>' +
      '<button id="swap-size" type="button" class="square" aria-label="Swap width and height" title="Swap width and height">' +
      icon('switch') +
      '</button>' +
      '<label>Height (px)<input id="custom-height" inputmode="numeric" autocomplete="off" required></label>' +
      '</div>' +
      '<label class="check"><input type="checkbox" id="custom-touch">Check ' +
      touchTarget +
      ' px touch targets</label>' +
      '<div id="size-result" class="hint" role="status"></div>' +
      '<small>Your custom size stays in Review for this session and appears in saved reviews. Only the built-in presets estimate jump and thumbstick overlap.</small>' +
      '<div class="row">' +
      (state.customSize
        ? '<button class="soft wide" type="button" id="remove-size">Remove size</button>'
        : '<button class="soft wide" type="button" id="cancel-size">Cancel</button>') +
      button('preview-size', 'Preview size') +
      '</div></form>',
  );
  const width = $('#custom-width'),
    height = $('#custom-height'),
    touch = $('#custom-touch'),
    result = $('#size-result');
  width.value = initial.width;
  height.value = initial.height;
  touch.checked = initial.touch;
  function estimate() {
    const value = (field) => (/^\d+$/.test(field.value.trim()) ? Number(field.value) : NaN);
    let profile;
    try {
      profile = customProfile({ width: value(width), height: value(height), touch: touch.checked });
    } catch (e) {
      result.textContent = e.message;
      result.classList.add('warning');
      $('#preview-size').disabled = true;
      return;
    }
    if (!state.root) {
      result.textContent = 'Select a screen in Figma to preview this size.';
      result.classList.add('warning');
      $('#preview-size').disabled = true;
      return;
    }
    const { factor, flagged, controls, clipped, issues } = projectScreen(
      state.root,
      profile,
      state.positionMode,
    );
    result.classList.toggle('warning', !!issues);
    result.textContent =
      Math.round(factor * 100) +
      '% scale · ' +
      (controls.length
        ? flagged.length + ' of ' + controls.length + ' controls flagged'
        : 'No controls detected') +
      (clipped ? ' · Screen clipped' : '');
    $('#preview-size').disabled = false;
    return profile;
  }
  function finish(profile) {
    close();
    setCustomSize(profile);
    changeTab('preview');
    $('#device').focus();
  }
  $('#size-form').oninput = estimate;
  $('#swap-size').onclick = () => {
    [width.value, height.value] = [height.value, width.value];
    estimate();
  };
  if (state.customSize) $('#remove-size').onclick = () => finish(null);
  else $('#cancel-size').onclick = close;
  $('#size-form').onsubmit = (e) => {
    e.preventDefault();
    const profile = estimate();
    if (profile) finish(profile);
  };
  estimate();
  width.select();
}

function pairDialog() {
  if (paired()) {
    show(
      'paired',
      'Studio is paired',
      '<p>Send a layout to the paired Studio window, then review and apply it there. This session ends in about ' +
        Math.max(1, Math.ceil((state.pairedUntil - Date.now()) / 60000)) +
        ' minutes.</p>' +
        button('leave', 'Disconnect Studio', 'soft') +
        privacy(),
    );
    $('#leave').onclick = () => send('leave');
    return;
  }
  show(
    'pair',
    'Pair with Studio',
    localTip() +
      '<ol><li>In Roblox Studio, open <b>Plugins → FigRo</b>.</li><li>Choose <b>Pair with Figma</b> and allow HTTP access when prompted.</li>' +
      '<li>Enter the 10 characters shown there.</li></ol>' +
      '<form id="pair-form" class="stack"><input id="code" aria-label="Studio code" required maxlength="16" placeholder="XXXXX-XXXXX" autocomplete="off" spellcheck="false">' +
      button('link', 'Pair Studio') +
      '</form><small>Code valid for five minutes. Only your paired Studio receives the layout sent via ' +
      service() +
      '.</small>' +
      privacy(),
  );
  $('#code').focus();
  $('#pair-form').onsubmit = (e) => {
    e.preventDefault();
    const code = $('#code').value.toUpperCase().replace(/[-\s]/g, '');
    if (!/^[A-Z2-9]{10}$/.test(code)) return error('Enter the 10 letters and numbers shown in Studio.');
    $('#link').disabled = true;
    $('#feedback').hidden = true;
    send('pair', { code });
  };
}
const kindSelect = (id) =>
  '<label>Upload to<div class="selector"><span class="leading">' +
  icon('user', 15) +
  '</span><select id="' +
  id +
  '"><option value="user">Personal account</option><option value="group">Group</option></select>' +
  icon('down', 14) +
  '</div></label>';
function bindLogin() {
  if ($('#login'))
    $('#login').onclick = () => {
      show(
        'signing',
        'Finish in your browser',
        '<p>You have 3 minutes to approve access on Roblox. Return here to check the result. If the browser did not open, cancel and try again.</p><progress></progress>' +
          button('cancel', 'Cancel', 'soft'),
      );
      $('#cancel').onclick = () => {
        send('cancel-login');
        connect(false);
      };
      send('login');
    };
}
function connect(check = true, replace = false) {
  const account = replace ? null : state.account;
  if (account) {
    show(
      'account',
      'Upload account',
      '<div class="row hint good">' +
        icon(account.kind, 20) +
        '<div><b>' +
        esc(account.name) +
        '</b><br>' +
        esc(ownerLabel()) +
        ' · ' +
        (account.signedIn ? 'Roblox sign-in' : 'Open Cloud key') +
        '</div></div>' +
        (account.signedIn
          ? kindSelect('destination') +
            '<label id="group-label">Group ID<input id="group-id" inputmode="numeric" value="' +
            (account.kind === 'group' ? esc(account.id) : '') +
            '"></label>' +
            '<p>Choose a group you authorized during sign-in. Roblox verifies access during upload.</p>' +
            button('change-owner', 'Use this owner')
          : '') +
        button('logout', 'Disconnect account', 'soft') +
        '<small>Disconnect ends this session. To erase remembered keys, open Settings.</small>' +
        privacy(),
    );
    if (account.signedIn) {
      const select = $('#destination');
      select.value = account.kind;
      select.onchange = () => ($('#group-label').hidden = select.value !== 'group');
      select.onchange();
      $('#change-owner').onclick = () =>
        send('change-owner', { kind: select.value, id: $('#group-id').value.trim() });
    }
    $('#logout').onclick = () => send('logout');
    return;
  }
  const profiles = state.profiles
    .map((p, i) => choice('profile-' + i, p.kind, p.name, (p.kind === 'group' ? 'Group ' : 'User ') + p.id))
    .join('');
  const advanced =
    '<details id="advanced" ' +
    (state.oauth === false ? 'open' : '') +
    '><summary>Use an Open Cloud API key</summary><form class="stack" id="key-form">' +
    '<div class="row">' +
    kindSelect('kind') +
    '<label id="id-label"><span>User ID</span><input id="owner-id" inputmode="numeric" required pattern="[1-9][0-9]{0,19}" placeholder="Numeric ID"></label></div>' +
    '<label>API key<input type="password" id="key" autocomplete="off" required placeholder="Assets read and write permissions"></label>' +
    '<small>Uploads pass your key, PNGs, names and owner ID through <b>' +
    service() +
    '</b> to Roblox. Only use a service you trust. Access is checked on upload.</small>' +
    '<label class="check"><input id="remember" type="checkbox" ' +
    (!state.readable ? 'disabled' : '') +
    '>Remember key in Figma client storage</label>' +
    '<label id="name-label" hidden>Account label<input id="profile-name" maxlength="64" placeholder="Optional"></label>' +
    button('use-key', 'Use key') +
    '</form></details>';
  show(
    'connect',
    replace && state.account ? 'Change account or key' : 'Connect Roblox',
    (replace && state.account
      ? '<p>Use a key with asset read and write access. Your current selection stays active until you choose another.</p>'
      : '<p>Only needed for new image uploads. Screens without images and ZIP downloads work signed out.</p>') +
      (state.intent ? button('offline', 'Download a ZIP without signing in', 'soft') : '') +
      localTip() +
      '<div id="oauth">' +
      (state.oauth === false
        ? '<div class="hint">Roblox sign-in is off on this service. Use a key below or download a ZIP.</div>'
        : button('login', 'Sign in with Roblox')) +
      '</div>' +
      (profiles ? '<small>Saved accounts</small>' + profiles : '') +
      advanced +
      privacy(),
  );
  if ($('#offline')) $('#offline').onclick = () => proceed('zip');
  bindLogin();
  state.profiles.forEach(
    (p, i) => ($('#profile-' + i).onclick = () => send('use-profile', { profile: p.kind + ':' + p.id })),
  );
  $('#kind').onchange = (e) =>
    ($('#id-label span').textContent = e.target.value === 'group' ? 'Group ID' : 'User ID');
  if (replace && state.account) {
    $('#kind').value = state.account.kind;
    $('#id-label span').textContent = state.account.kind === 'group' ? 'Group ID' : 'User ID';
    $('#owner-id').value = state.account.id;
    $('#advanced').open = true;
  }
  $('#remember').onchange = (e) => ($('#name-label').hidden = !e.target.checked);
  $('#key-form').onsubmit = (e) => {
    e.preventDefault();
    send('use-key', {
      kind: $('#kind').value,
      id: $('#owner-id').value.trim(),
      name: $('#profile-name').value,
      key: $('#key').value,
      remember: $('#remember').checked,
    });
    $('#key').value = '';
  };
  if (check) send('health');
}
function confirmAction(title, description, type, label) {
  show(
    'confirm',
    title,
    '<p>' + esc(description) + '</p>' + button('confirm', label) + button('cancel', 'Cancel', 'soft'),
  );
  $('#cancel').onclick = settings;
  $('#confirm').onclick = () => {
    send(type, { confirmed: true });
    close();
  };
}
function settings() {
  show(
    'settings',
    'Settings',
    '<div><b>FigRo ' +
      esc(state.config.version) +
      '</b><p>' +
      (state.config.local ? 'Local' : 'Hosted') +
      ' · ' +
      service() +
      '</p></div>' +
      choice('manage', 'user', 'Upload account', ownerLabel()) +
      choice('pairing', 'link', 'Studio connection', paired() ? 'Paired' : 'Enter a pairing code') +
      choice('diagnose', 'list', 'Check Connect', 'Test the service and view support details') +
      privacy() +
      '<details><summary>Storage &amp; document links</summary><div class="stack">' +
      button('clear', 'Clear image history', 'soft') +
      button('forget', 'Forget all saved keys', 'soft danger') +
      button('fork', 'Start new document links', 'soft') +
      '</div></details>' +
      '<details><summary>Recent activity</summary><pre>' +
      esc(state.log.join('\n') || 'No exports this session') +
      '</pre></details>',
  );
  $('#manage').onclick = () => connect();
  $('#pairing').onclick = pairDialog;
  $('#diagnose').onclick = diagnostics.check;
  $('#clear').onclick = () =>
    confirmAction(
      'Clear image history?',
      'This removes saved IDs and unfinished upload checks for every owner. Check Creator Dashboard first. Future exports may create duplicates. Roblox keeps existing assets.',
      'clear-cache',
      'Clear history',
    );
  $('#forget').onclick = () =>
    confirmAction(
      'Forget all keys?',
      'This disconnects Roblox and removes saved keys, including older profiles. Revoke keys separately in Creator Dashboard.',
      'forget',
      'Forget all keys',
    );
  $('#fork').onclick = () =>
    confirmAction(
      'Start new document links?',
      'Use this on a duplicated Figma file. Every screen in this file will create a new Studio link. Existing screens stay in Studio.',
      'new-document-id',
      'Start new links',
    );
}
function help() {
  show(
    'help',
    'Your first import',
    '<ol><li>Select one frame in Figma, or create an editable sample below.</li><li>Check <b>Layers</b> and <b>Images</b>. The pinned screen stays selected for export as you inspect children.</li>' +
      '<li>Choose <b>Export</b>, then <b>Copy for Studio</b>. For large screens, download the layout file.</li><li>In Studio, open <b>Plugins → FigRo</b>, paste the layout or choose the file, then review and apply.</li>' +
      '<li>Change a label or choose <b>Try second import</b> after exporting Item shop or Level up. Export the same frame again and pick which changes to apply in Studio.</li></ol>' +
      '<div class="row">' +
      button('shop', 'Try sample shop', 'soft') +
      button('quests', 'Daily quests', 'soft') +
      button('level', 'Level up', 'soft') +
      '</div>' +
      privacy(),
  );
  for (const key of ['shop', 'quests', 'level'])
    $('#' + key).onclick = () => {
      close();
      startSample(key);
    };
}
export function startSample(key) {
  state.busy = true;
  top();
  toast('Creating editable layers…');
  send('sample', { key });
}

function selectionScope() {
  const ids = new Set(state.selectedIds);
  const selected = state.layers.filter((item) => ids.has(item.id));
  if (
    !selected.length ||
    selected.length !== ids.size ||
    selected.some((item) => item === state.root || item.role === 'Ignored')
  )
    return null;
  const counts = { editable: 0, images: 0, skipped: 0, upload: 0 };
  const roots = selected.filter((item) => {
    for (let parent = item.parent; parent; parent = parent.parent) if (ids.has(parent.id)) return false;
    return true;
  });
  function count(item) {
    if (item.role === 'Ignored') counts.skipped++;
    else if (item.image) {
      counts.images++;
      if (!item.asset) counts.upload++;
    } else counts.editable++;
    item.children.forEach(count);
  }
  roots.forEach(count);
  return {
    ids: roots.map((item) => item.id),
    counts,
    rootId: state.root.id,
    name: roots.length === 1 ? '“' + roots[0].output + '”' : roots.length + ' selected layers',
  };
}
function chooseExport() {
  if (!state.root) return close();
  state.intent = '';
  const available = state.scope || selectionScope();
  const scoped = !!state.scope;
  const counts = exportCounts();
  const count = counts.upload;
  show(
    'export',
    (scoped ? 'Update ' : 'Export ') + state.root.output,
    (available
      ? '<div class="segments export-scope" role="group" aria-label="Export scope">' +
        '<button id="whole-screen" aria-pressed="' +
        !scoped +
        '" class="' +
        (!scoped ? 'on' : '') +
        '">Whole screen</button>' +
        '<button id="only-selection" aria-pressed="' +
        scoped +
        '" class="' +
        (scoped ? 'on' : '') +
        '">Selection only</button></div>'
      : '') +
      (scoped
        ? '<div class="hint">Update <b>' +
          esc(state.scope.name) +
          '</b> on the linked Studio screen. Includes child layers. Everything else stays in place.</div>'
        : '') +
      '<p>' +
      counts.editable +
      ' editable layers · ' +
      counts.images +
      (counts.images === 1 ? ' image · ' : ' images · ') +
      counts.skipped +
      ' skipped</p>' +
      (count
        ? '<div class="hint">Check the owner for <b>' +
          count +
          (count === 1 ? '</b> image.' : '</b> images.') +
          ' FigRo reuses matching uploads. Choose ZIP to work offline.</div>'
        : '') +
      choice(
        'send',
        'send',
        scoped ? 'Send selection' : 'Send to Studio',
        paired() ? 'Paired · Review on arrival' : 'Pair once with your Studio window',
        paired(),
      ) +
      choice('copy', 'copy', 'Copy for Studio', 'Paste directly into the importer', !paired()) +
      choice('file', 'file', 'Download layout', 'Save a .figro.json file for Studio') +
      choice('zip', 'zip', 'Download package', 'Layout and PNGs · No uploads or sign-in'),
  );
  if (available) {
    const switchScope = (scope, id) => {
      state.scope = scope;
      chooseExport();
      $(id)?.focus();
    };
    $('#whole-screen').onclick = () => switchScope(null, '#whole-screen');
    $('#only-selection').onclick = () => switchScope(available, '#only-selection');
  }
  for (const action of ['copy', 'send', 'file', 'zip']) $('#' + action).onclick = () => proceed(action);
}
const uploads = uploadDialogs({ show, button, privacy, chooseExport, run, proceed, connect });
function proceed(action) {
  if (!state.root) {
    close();
    return;
  }
  state.intent = action;
  if (action === 'send' && !paired()) return pairDialog();
  if (state.scope && state.scope.rootId !== state.root.id) {
    close();
    return toast('Screen changed. Select the layers again.');
  }
  const count = exportCounts().upload;
  if (action !== 'zip' && count) {
    if (!state.account) return connect();
    return uploads.begin(action);
  }
  run(action, { rootId: state.root.id });
}
let nextRun = 0;
function run(action, approved) {
  const runId = ++nextRun;
  const stoppable = exportCounts().upload > 0;
  state.busy = true;
  state.assets.clear();
  top();
  show(
    'working',
    'Preparing ' + state.root.output,
    '<p id="progress-text" role="status">Reading layers…</p><progress id="progress" aria-labelledby="progress-text"></progress>' +
      (stoppable
        ? '<div id="export-controls" class="stack"><small id="stop-note">' +
          (action === 'zip'
            ? 'This package is prepared in Figma. No images will be uploaded.'
            : 'You can stop before delivery. Requests already sent to Roblox may finish.') +
          '</small>' +
          button('stop-export', 'Stop export', 'soft') +
          '</div>'
        : ''),
  );
  if (stoppable)
    $('#stop-export').onclick = () => {
      $('#stop-export').disabled = true;
      $('#stop-export').textContent = 'Stopping…';
      $('#stop-note').textContent =
        action === 'zip'
          ? 'Finishing the current render…'
          : 'Waiting for any requests in progress. Keep FigRo open so it can save their status.';
      send('stop-export', { runId });
    };
  send('export', {
    runId,
    action,
    ...approved,
    selection: state.scope?.ids,
    positionMode: state.positionMode,
    applyAspectRatio: state.applyAspectRatio,
  });
}
function download(name, data, mime) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([data], { type: mime }));
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
function clipboard(textarea) {
  textarea.focus();
  textarea.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  }
}
function confirmRevision(rootId, key) {
  const prompt =
    key === 'level'
      ? '<p>First, create Level up in Studio. Try renaming the <b>Continue</b> button there.</p>' +
        '<div class="hint">In Figma, this turns the heading and button gold, replaces their gradients with solid fills and removes the button border and rounded corners.</div>'
      : '<p>First, create the shop in Studio. Try renaming the <b>Buy</b> button under <b>Speed tonic</b> there to see FigRo keep your change.</p>' +
        '<div class="hint">On your Figma canvas, this changes the shop caption, lowers the Speed tonic price from <b>400 to 325</b> and turns its category and button blue.</div>';
  show(
    'revision',
    'Try a second import',
    prompt +
      '<p>Export the same frame again to review the changes in Studio. You can undo this edit in Figma.</p>' +
      button('revise-sample', 'Change sample in Figma') +
      button('cancel-revision', 'Cancel', 'soft'),
  );
  $('#cancel-revision').onclick = close;
  $('#revise-sample').onclick = () => {
    state.busy = true;
    top();
    show('working', 'Updating the sample', '<p>Checking the original layers…</p>');
    send('revise-sample', { rootId, confirmed: true });
  };
}
async function complete(msg) {
  const { action, json, rootName, fileName, images } = msg;
  let archive;
  if (action === 'zip') {
    state.busy = true;
    top();
    show('working', 'Preparing package', '<p>Saving the layout and local image previews…</p>');
    try {
      archive = await makePackage(fileName, json, images);
    } catch {
      state.busy = false;
      top();
      show(
        'failed',
        'Could not prepare the package',
        '<p>Try a smaller frame or fewer images.</p>' + button('retry', 'Try again'),
      );
      $('#retry').onclick = () => complete(msg);
      return;
    }
  }
  state.busy = false;
  top();
  if (state.tab === 'images') changeTab('images');
  const file = () => download(fileName + '.json', json, 'application/json');
  note(
    action === 'send' ? 'Layout queued for Studio' : action === 'zip' ? 'Package created' : 'Layout prepared',
  );

  try {
    if (action === 'zip') {
      const save = () => download(fileName + '.zip', archive, 'application/zip');
      save();
      show(
        'done',
        'Package ready',
        (archive.length > 64 * 1024 * 1024
          ? '<p>This ZIP is over 64 MiB. Extract it and open the .figro.json file in <b>Studio → Plugins → FigRo</b>. '
          : '<p>Open the ZIP in <b>Studio → Plugins → FigRo</b>. ') +
          (Object.keys(images).length
            ? 'Choose <b>Preview</b> to check the design. Paste existing Roblox image IDs or match selected decals. For new artwork, extract the PNGs and upload them to Roblox with the filename prefixes intact.'
            : 'Review the layout before you apply it.') +
          '</p>' +
          (msg.selectionCount
            ? ''
            : '<small>For older importers, extract the ZIP and open the .figro.json file.</small>') +
          button('again', 'Download again', 'soft') +
          button('done', 'Done'),
      );
      $('#again').onclick = save;
    } else if (action === 'send' && msg.tracking) {
      show(
        'done',
        'Waiting for Studio',
        '<div class="transfer-name">' +
          icon('send', 17) +
          '<b>' +
          esc(rootName) +
          '</b></div>' +
          '<div id="delivery-steps" aria-hidden="true"><span>Queued</span><span>Review</span><span>Result</span></div>' +
          '<p id="delivery" role="status"></p><small id="delivery-note"></small>' +
          button('done', 'Done'),
      );
    } else if (action === 'send') {
      show(
        'done',
        'Queued for Studio',
        '<p>Open the paired FigRo window in Studio. Review <b>' +
          esc(rootName) +
          '</b> and choose Create or Apply.</p>' +
          '<small>If the last import is still open, choose <b>Import another screen</b>. Uncollected layouts expire in five minutes. Sending never edits your place automatically.</small>' +
          button('done', 'Done'),
      );
    } else {
      const copying = action === 'copy';
      if (!copying) file();
      show(
        'done',
        copying ? 'Layout ready' : 'Layout file ready',
        '<p id="result">In Roblox Studio, open <b>Plugins → FigRo</b>. ' +
          (copying
            ? 'Paste the layout and review the import.'
            : 'Open the downloaded file and review the import.') +
          '</p>' +
          '<details id="raw" open><summary>Layout JSON</summary><textarea aria-label="Layout JSON" readonly spellcheck="false"></textarea></details>' +
          '<div class="row">' +
          button('copy-again', 'Copy layout', 'soft') +
          button('get-file', 'Download file', 'soft') +
          '</div>' +
          button('done', 'Done'),
      );
      const area = $('#raw textarea');
      area.value = json;
      const copy = () => {
        $('#raw').open = true;
        const ok = clipboard(area);
        $('#dialog-title').textContent = ok ? 'Copied for Studio' : 'Copy your layout';
        $('#raw').open = !ok;
        $('#result').textContent = ok
          ? 'In Studio, open Plugins → FigRo, paste the layout and review the import.'
          : 'Press Ctrl+C or ⌘C to copy the selected layout, or download the file.';
      };
      $('#copy-again').onclick = copy;
      $('#get-file').onclick = file;
      if (copying) copy();
      else $('#raw').open = false;
    }
    if (msg.selectionCount)
      $('#modal .stack').insertAdjacentHTML(
        'afterbegin',
        '<div class="hint">Selection only · Review this update on the linked screen in Studio.</div>',
      );
    if (msg.revisionRoot && msg.revisionRoot === state.root?.id) {
      $('#done').insertAdjacentHTML('beforebegin', button('try-revision', 'Try second import', 'soft'));
      $('#try-revision').onclick = () => confirmRevision(msg.revisionRoot, msg.revisionSample);
    }
    $('#done').onclick = close;
    if (action === 'send' && msg.tracking) {
      watching = msg.tracking;
      deliveryStatus({ id: watching.id, status: 'waiting' });
    }
  } catch {
    show(
      'failed',
      'Could not save the file',
      '<p>Check download permissions, or try a smaller frame.</p>' + button('retry', 'Try again'),
    );
    $('#retry').onclick = () => complete(msg);
  }
}
export function handle(msg) {
  switch (msg.type) {
    case 'delivery':
      return deliveryStatus(msg);
    case 'export-complete':
      return complete(msg);
    case 'export-stopped': {
      state.busy = false;
      top();
      for (const [id, item] of state.assets) {
        if (['Rendering', 'Ready', 'In package', 'Processing', 'Verifying'].includes(item.state))
          state.assets.delete(id);
      }
      if (state.tab === 'images') changeTab('images');
      note('Export stopped before delivery');
      show(
        'stopped',
        'Export stopped',
        (msg.reason === 'source' ? '<p>The page changed or the pinned screen was removed.</p>' : '') +
          '<p>No layout was delivered.</p>' +
          (msg.requests
            ? '<div class="hint">FigRo saved progress for ' +
              msg.requests +
              (msg.requests === 1 ? ' upload request.' : ' upload requests.') +
              ' Export the same artwork with this owner to check the results before creating anything else.</div>'
            : '<p>No new uploads were sent to Roblox.</p>') +
          button('done', 'Done') +
          (state.root ? button('retry', 'Review options', 'soft') : ''),
      );
      $('#done').onclick = close;
      if ($('#retry')) $('#retry').onclick = () => (state.root ? chooseExport() : close());
      return;
    }
    case 'progress':
      if (msg.delivering && $('#export-controls')) $('#export-controls').hidden = true;
      if ($('#progress')) {
        $('#progress-text').textContent =
          msg.text +
          (msg.inFlight && msg.total === 1
            ? '…'
            : ' · ' + msg.current + ' of ' + msg.total + (msg.inFlight ? ' ready' : ''));
        $('#progress').max = msg.total;
        if (msg.inFlight && !msg.current) $('#progress').removeAttribute('value');
        else $('#progress').value = msg.current;
      }
      break;
    case 'upload-review':
    case 'review-cancelled':
      return uploads.complete(msg);
    case 'image-resolved':
      state.busy = false;
      top();
      if (state.tab === 'images') changeTab('images');
      note(msg.action === 'release' ? 'One upload reset' : 'Image verified');
      return recovery.resolved(msg);
    case 'export-error':
      state.busy = false;
      top();
      if (state.tab === 'images') changeTab('images');
      note('Export stopped before completion');
      return recovery.failed(msg);
    case 'link':
      state.pairedUntil = msg.pairedUntil;
      top();
      if (state.screen === 'pair' && paired()) {
        if (state.intent === 'send') proceed('send');
        else {
          close();
          toast('Studio paired');
        }
      } else if (state.screen === 'paired' && !paired()) {
        close();
        toast('Studio disconnected');
      }
      break;
    case 'connection':
      Object.assign(state, {
        account: msg.account,
        profiles: msg.profiles,
        oauth: msg.oauth,
        readable: msg.readable,
      });
      top();
      break;
    case 'diagnostics':
      return diagnostics.display(msg);
    case 'health':
      if (state.screen === 'connect' && !msg.oauth) {
        $('#oauth').innerHTML =
          '<div class="hint">Browser sign-in is off on this service. Use a key below or download a ZIP.</div>';
        $('#advanced').open = true;
      } else if (state.screen === 'connect' && msg.oauth && !$('#login')) {
        $('#oauth').innerHTML = button('login', 'Sign in with Roblox');
        bindLogin();
      }
      break;
    case 'account-updated':
    case 'signed-in':
      if (state.intent && state.account) proceed(state.intent);
      else {
        close();
        toast(
          msg.action === 'forget'
            ? 'All saved keys removed'
            : state.account
              ? 'Upload owner set to ' + ownerLabel()
              : 'Account disconnected',
        );
      }
      break;
    case 'error':
      if (msg.action === 'health' && state.screen !== 'connect') break;
      if (msg.action === 'revise-sample') {
        state.busy = false;
        top();
        show(
          'failed',
          'Could not change the sample',
          '<p>' + esc(msg.message) + '</p>' + button('done', 'Close'),
        );
        $('#done').onclick = close;
        break;
      }
      if (msg.action === 'sample') {
        state.busy = false;
        top();
      }
      if (msg.action === 'login') {
        if (state.screen !== 'signing') break;
        connect(false);
      }
      if ($('#link')) $('#link').disabled = false;
      error(msg.message);
      break;
    case 'sample-ready':
      state.busy = false;
      top();
      toast('Sample added to your Figma page');
      break;
    case 'sample-revised':
      state.busy = false;
      top();
      close();
      changeTab('preview');
      toast(
        msg.key === 'level'
          ? 'Gold style applied. Export Level up again to review the changes in Studio.'
          : 'Price changed to 325. Export the shop again to review all four changes in Studio.',
      );
      break;
    case 'cache-cleared':
      toast('Image history cleared');
      break;
    case 'notice':
      note(msg.message);
      toast(msg.message);
      break;
  }
}
export function initDialogs() {
  $('#device').onchange = ({ target }) => {
    if (target.value !== 'size') return chooseDevice(target.value);
    target.value = state.device;
    customSizeDialog();
  };
  $('#review').addEventListener('click', (event) => {
    if (event.target.closest('#save-review')) prepareReview();
    if (event.target.closest('#custom-size')) customSizeDialog();
  });
  $('#close').onclick = close;
  dialog.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  $('#pair').onclick = pairDialog;
  $('#account').onclick = () => connect();
  $('#export').onclick = () => {
    state.scope = null;
    chooseExport();
  };
  $('#settings').onclick = settings;
  $('#first-import').onclick = $('#help').onclick = help;
  all('[data-sample]').forEach((el) => (el.onclick = () => startSample(el.dataset.sample)));
  setInterval(() => {
    if (
      (state.pairedUntil && !paired()) ||
      (state.account?.expiresAt && state.account.expiresAt < Date.now())
    )
      send('status');
  }, 10000);
}
