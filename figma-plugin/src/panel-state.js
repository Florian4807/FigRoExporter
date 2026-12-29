import { icon, roleIcon } from './icons';
export { icon, roleIcon };
export const $ = (selector) => document.querySelector(selector);
export const all = (selector) => Array.from(document.querySelectorAll(selector));
export const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export const send = (type, data = {}) => parent.postMessage({ pluginMessage: { type, ...data } }, '*');
export const role = (name, size = 15) =>
  '<span class="role ' + roleIcon(name) + '">' + icon(roleIcon(name), size) + '</span>';
export const state = {
  root: null,
  focused: '',
  selectedIds: [],
  scope: null,
  layers: [],
  counts: {},
  rev: 0,
  collapsed: new Set(),
  tab: 'preview',
  search: '',
  assets: new Map(),
  thumbs: new Map(),
  config: {},
  classes: [],
  account: null,
  profiles: [],
  pairedUntil: 0,
  log: [],
  positionMode: 'scale',
  device: 'canvas',
  customSize: null,
  projections: {},
  deviceIssues: 0,
  applyAspectRatio: false,
  screen: null,
  busy: false,
  intent: '',
};
export const paired = () => state.pairedUntil > Date.now();
export const exportCounts = () => state.scope?.counts || state.counts;
export const owner = () => (state.account ? state.account.kind + ':' + state.account.id : '');
export const ownerLabel = () =>
  state.account
    ? (state.account.kind === 'user' ? 'User ' : 'Group ') + state.account.id
    : 'No owner selected';
export const note = (message) => {
  state.log.unshift(new Date().toLocaleTimeString() + '  ' + message);
  state.log = state.log.slice(0, 10);
};
let timeout;
export function toast(message) {
  clearTimeout(timeout);
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  timeout = setTimeout(() => ($('#toast').hidden = true), 4200);
}
export function error(message) {
  if ($('#dialog').open) {
    $('#feedback').textContent = message;
    $('#feedback').hidden = false;
    $('#feedback').scrollIntoView({ block: 'nearest' });
  } else toast(message);
}
export function top() {
  $('#pair').classList.toggle('connected', paired());
  $('#pair').innerHTML = icon(paired() ? 'check' : 'link', 15) + (paired() ? 'Studio paired' : 'Pair Studio');
  $('#account').innerHTML =
    icon(state.account?.kind === 'group' ? 'group' : 'user', 16) +
    '<span class="ellipsis">' +
    esc(state.account?.name || 'Connect Roblox') +
    '</span>';
  $('#account').title = ownerLabel();
  const c = state.counts;
  $('#summary').innerHTML = state.root
    ? '<span>' +
      icon('layers') +
      '<b>' +
      c.editable +
      '</b> editable</span><span>' +
      icon('image') +
      '<b>' +
      c.images +
      '</b> ' +
      (c.images === 1 ? 'image' : 'images') +
      '</span><span>' +
      icon('hide') +
      '<b>' +
      c.skipped +
      '</b> skipped</span>'
    : '<span>' + icon('frame') + 'Select a frame to begin</span>';
  $('#export').innerHTML =
    '<span class="ellipsis">Export ' + esc(state.root?.output || 'screen') + '</span>' + icon('arrow', 17);
  $('#first-import').hidden = !!state.root;
  $('#export').hidden = !state.root;
  $('#export').disabled = !state.root || state.root.role === 'Ignored' || state.busy;
  $('#export').title = state.root?.role === 'Ignored' ? 'Change the root class to include this screen' : '';
  all('[data-sample], [name="sample-key"], #preview-revision, #first-import').forEach(
    (b) => (b.disabled = state.busy),
  );
}
export function selection(candidate) {
  $('#switcher').hidden = !candidate;
  if (candidate) {
    $('#switcher').innerHTML =
      '<button id="pin">' +
      icon('switch', 14) +
      '<span class="ellipsis">Use ' +
      esc(candidate.name) +
      ' as screen</span></button>';
    $('#pin').title = 'Change export screen to ' + candidate.name;
    $('#pin').onclick = () => send('pin', { id: candidate.id });
  }
}
export function configureSize() {
  const handle = $('#resize');
  let start;
  handle.onkeydown = (event) => {
    const step = event.shiftKey ? 80 : 16;
    const dx = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    const dy = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (!dx && !dy) return;
    event.preventDefault();
    send('resize', { width: innerWidth + dx * step, height: innerHeight + dy * step });
  };
  handle.onpointerdown = (e) => {
    handle.setPointerCapture(e.pointerId);
    start = { x: e.screenX, y: e.screenY, width: innerWidth, height: innerHeight };
  };
  handle.onpointermove = (e) => {
    if (start)
      send('resize', {
        width: start.width + e.screenX - start.x,
        height: start.height + e.screenY - start.y,
      });
  };
  handle.onlostpointercapture = () => (start = null);
}
