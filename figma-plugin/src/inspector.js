import { $, all, esc, icon, role, send, state, selection, top } from './panel-state';
import { clearArt, position } from './canvas';

function renderTree() {
  let html = '';
  const filter = state.search.toLowerCase();
  function draw(item, depth) {
    const isOpen = !state.collapsed.has(item.id);
    const found = (item.name + ' ' + item.output + ' ' + item.role).toLowerCase().includes(filter);
    const parent = !filter && item.children.length > 0;
    if (found)
      html +=
        '<div data-layer="' +
        esc(item.id) +
        '" class="layer' +
        (state.focused === item.id ? ' selected' : '') +
        (item.visible && item.role !== 'Ignored' ? '' : ' faded') +
        '" style="--depth:' +
        (filter ? 0 : Math.min(depth, 5)) +
        '">' +
        (parent
          ? '<button class="fold" aria-expanded="' +
            isOpen +
            '" aria-label="' +
            (isOpen ? 'Collapse' : 'Expand') +
            ' ' +
            esc(item.name) +
            '">' +
            icon(isOpen ? 'down' : 'right', 12) +
            '</button>'
          : '<span class="fold"></span>') +
        '<button class="grow inspect" title="' +
        esc(item.name + '  →  ' + item.role) +
        '">' +
        role(item.role) +
        '<span class="ellipsis">' +
        esc(item.name) +
        '</span></button>' +
        (item.warning
          ? '<span class="warn" title="' + esc(item.warning) + '">' + icon('alert', 13) + '</span>'
          : item.chosen !== 'Auto'
            ? '<span title="Studio override" class="badge"></span>'
            : '') +
        '</div>';
    if (filter || isOpen) for (const child of item.children) draw(child, depth + 1);
  }
  draw(state.root, 0);
  $('#tree').innerHTML = html || '<div class="hint">No layers match this search.</div>';
}
export function showInspection(scroll = false) {
  if (!state.root) return;
  const item = state.layers.find((n) => n.id === state.focused) || state.root;
  if (scroll) {
    let current = item;
    while (current.parent) {
      state.collapsed.delete(current.parent.id);
      current = current.parent;
    }
    renderTree();
    $('#tree .selected')?.scrollIntoView({ block: 'nearest' });
  } else {
    all('.layer').forEach((el) => el.classList.toggle('selected', el.dataset.layer === item.id));
  }
  const kind = item.kind[0] + item.kind.slice(1).replaceAll('_', ' ').toLowerCase();
  const options = ['Auto', ...state.classes]
    .map(
      (n) =>
        '<option value="' +
        n +
        '" ' +
        (n === item.chosen ? 'selected' : '') +
        '>' +
        (n === 'Auto' ? 'Auto · ' + item.role : n) +
        '</option>',
    )
    .join('');
  const advanced = item.image
    ? '<label>Existing image ID<input id="asset" inputmode="numeric" value="' +
      esc(item.asset) +
      '" placeholder="Upload on export"></label><p>Use an existing Roblox image to skip uploading this layer.</p>'
    : '';
  $('#details').innerHTML =
    '<div class="pane stack"><div class="row">' +
    role(item.role, 18) +
    '<div class="grow"><h3 class="ellipsis" title="' +
    esc(item.name) +
    '">' +
    esc(item.name) +
    '</h3><small>' +
    esc(kind) +
    ' · ' +
    Math.round(item.width) +
    ' × ' +
    Math.round(item.height) +
    '</small></div></div></div>' +
    '<div class="pane stack"><div class="row"><b>Studio properties</b><div class="spacer"></div><button class="link" id="reset" title="Clear class, name and image preferences">Reset</button></div>' +
    '<label>Class<div class="selector"><span class="leading">' +
    icon('studio', 15) +
    '</span><select id="class">' +
    options +
    '</select>' +
    icon('down', 14) +
    '</div></label>' +
    '<label>Studio name<input id="name" value="' +
    esc(item.output) +
    '" maxlength="100" autocomplete="off" placeholder="Use layer name"></label>' +
    advanced +
    (item.warning ? '<div class="hint warning">' + esc(item.warning) + '</div>' : '') +
    '<p>These settings leave your Figma layer name intact.</p></div>' +
    '<div class="pane stack"><b>Screen sizing</b><div class="segments"><button id="scale" title="Relative positions and sizes">Scale</button><button id="offset" title="Pixel positions and sizes">Pixels</button></div>' +
    '<label class="check"><input id="aspect" type="checkbox" ' +
    (state.applyAspectRatio ? 'checked' : '') +
    '>Lock layer proportions</label></div>';
  const change = (field, value) => send('metadata', { id: item.id, field, value });
  for (const id of ['name', 'class', 'asset']) {
    const field = $('#' + id);
    if (field) {
      field.onchange = () => change(id, field.value);
      field.onkeydown = (e) => {
        if (e.key === 'Enter') field.blur();
      };
    }
  }
  $('#reset').onclick = () => change('reset', '');
  const update = () => {
    for (const mode of ['scale', 'offset']) {
      $('#' + mode).classList.toggle('on', mode === state.positionMode);
      $('#' + mode).setAttribute('aria-pressed', String(mode === state.positionMode));
      $('#' + mode).onclick = () => {
        state.positionMode = mode;
        update();
      };
    }
  };
  update();
  $('#aspect').onchange = (e) => (state.applyAspectRatio = e.target.checked);
  position();
}

let observer;
export function thumb(id, bytes) {
  const url = bytes?.length ? URL.createObjectURL(new Blob([bytes], { type: 'image/png' })) : '';
  state.thumbs.set(id, url);
  const element = all('[data-thumb]').find((n) => n.dataset.thumb === id);
  if (element && url) element.innerHTML = '<img alt="" src="' + url + '">';
}
function assets() {
  const list = state.layers.filter((n) => n.image);
  $('#images').innerHTML = list.length
    ? '<div class="stack"><div><h3>Images</h3><p>Select a layer to set an existing Roblox ID or change its class.</p></div><div>' +
      list
        .map((item) => {
          const info = state.assets.get(item.id);
          const status = item.asset ? 'Linked' : info?.state || 'Needs upload';
          const detail =
            item.asset ||
            info?.asset?.replace('rbxassetid://', '') ||
            info?.detail ||
            Math.round(item.width) + ' × ' + Math.round(item.height);
          const src = state.thumbs.get(item.id);
          return (
            '<div tabindex="0" role="button" class="row item" data-inspect="' +
            esc(item.id) +
            '"><div class="thumb" data-thumb="' +
            esc(item.id) +
            '">' +
            (src ? '<img alt="" src="' + src + '">' : icon('image')) +
            '</div><div class="grow"><b class="wrap">' +
            esc(item.output) +
            '</b><p>' +
            esc(detail) +
            '</p></div><small class="' +
            (status === 'Failed' ? 'bad' : item.asset || info?.asset ? 'good' : '') +
            '">' +
            esc(status) +
            '</small>' +
            icon('right', 13) +
            '</div>'
          );
        })
        .join('') +
      '</div></div>'
    : '<div class="blank">' +
      icon('check', 28) +
      '<h3>All layers are editable</h3><p>This screen needs no image uploads. Choose an image class to flatten a layer.</p></div>';
  observer?.disconnect();
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const id = entry.target.dataset.thumb;
        if (entry.isIntersecting && !state.thumbs.has(id)) {
          observer.unobserve(entry.target);
          state.thumbs.set(id, null);
          send('thumbnail', { id, rev: state.rev });
        }
      }
    },
    { root: $('#images') },
  );
  all('[data-thumb]').forEach((el) => observer.observe(el));
}
function review() {
  const issues = state.layers.filter((n) => n.warning);
  $('#review').innerHTML =
    '<div class="stack"><div><h3>Before you export</h3><p>Check any differences between your design and Studio.</p></div>' +
    '<div class="hint ' +
    (issues.length ? '' : 'good') +
    '">' +
    (issues.length ? issues.length + ' layer notes' : 'No layer warnings') +
    ' · ' +
    state.counts.upload +
    ' images to prepare</div><div>' +
    issues
      .map(
        (n) =>
          '<div role="button" tabindex="0" class="item row" data-inspect="' +
          esc(n.id) +
          '">' +
          role(n.role) +
          '<div class="grow"><b>' +
          esc(n.name) +
          '</b><p>' +
          esc(n.warning) +
          '</p></div>' +
          icon('right') +
          '</div>',
      )
      .join('') +
    '</div><p>Fonts and gradients may look different in Studio. Check the result on your target devices.</p><details><summary>Recent activity</summary><pre>' +
    esc(state.log.join('\n') || 'No exports this session') +
    '</pre></details></div>';
}
export function changeTab(tab) {
  state.tab = tab;
  for (const t of ['preview', 'images', 'review']) {
    $('#' + t).hidden = t !== tab;
    $('#tab-' + t).setAttribute('aria-selected', String(t === tab));
  }
  if (tab === 'preview') position();
  if (tab === 'images') assets();
  if (tab === 'review') review();
}

export function renderScreen(msg) {
  const previous = state.root;
  state.rev = msg.rev;
  state.counts = msg.counts || {};
  state.root = msg.hierarchy;
  state.focused = msg.inspected || '';
  $('main').hidden = !state.root;
  $('#welcome').hidden = !!state.root;
  state.layers = [];
  state.assets.clear();
  for (const url of state.thumbs.values()) if (url) URL.revokeObjectURL(url);
  state.thumbs.clear();
  if (!state.root || previous?.id !== state.root.id) {
    state.collapsed.clear();
    state.search = $('#search').value = '';
    $('#searchbox').hidden = true;
    state.tab = 'preview';
    selection(null);
    clearArt();
  }
  top();
  if (!state.root) return;
  function visit(node, parent) {
    node.parent = parent;
    state.layers.push(node);
    node.children.forEach((child) => visit(child, node));
  }
  visit(state.root, null);
  $('#pinned').innerHTML =
    icon('pin', 14) + '<span class="ellipsis">Pinned · ' + esc(state.root.name) + '</span>';
  $('#layer-count').textContent = state.layers.length;
  $('#image-count').textContent = state.counts.images;
  $('#issue-count').textContent = state.counts.issues;
  $('#issue-count').classList.toggle('warn', !!state.counts.issues);
  renderTree();
  showInspection();
  changeTab(state.tab);
}
export function initInspector() {
  $('#tree').onclick = (e) => {
    const row = e.target.closest('[data-layer]');
    if (!row) return;
    const id = row.dataset.layer;
    if (e.target.closest('.fold')?.tagName === 'BUTTON') {
      if (state.collapsed.has(id)) state.collapsed.delete(id);
      else state.collapsed.add(id);
      renderTree();
    } else send('inspect', { id });
  };
  $('#find').onclick = () => {
    $('#searchbox').hidden = !$('#searchbox').hidden;
    if ($('#searchbox').hidden) {
      state.search = $('#search').value = '';
      renderTree();
    } else $('#search').focus();
  };
  $('#search').oninput = (e) => {
    state.search = e.target.value;
    renderTree();
  };
  $('#search').onkeydown = (e) => {
    if (e.key === 'Escape') $('#find').click();
  };
  all('[data-tab]').forEach((el) => (el.onclick = () => changeTab(el.dataset.tab)));
  $('#refresh').onclick = () => send('refresh');
  for (const id of ['#images', '#review']) {
    $(id).onclick = (e) => {
      const row = e.target.closest('[data-inspect]');
      if (row) send('inspect', { id: row.dataset.inspect });
    };
    $(id).onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') e.target.click();
    };
  }
}
