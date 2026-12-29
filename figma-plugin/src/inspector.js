import { $, all, esc, icon, role, send, state, selection, top } from './panel-state';
import { chooseDevice, clearArt, position, refreshDevices } from './canvas';
import { touchTarget } from './devices.mjs';

function renderTree() {
  const previous = document.activeElement?.closest('#tree [data-layer]')?.dataset.layer;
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
          ? '<button class="fold" tabindex="-1" aria-expanded="' +
            isOpen +
            '" aria-label="' +
            (isOpen ? 'Collapse' : 'Expand') +
            ' ' +
            esc(item.name) +
            '">' +
            icon(isOpen ? 'down' : 'right', 12) +
            '</button>'
          : '<span class="fold"></span>') +
        '<button class="grow inspect" tabindex="-1" aria-pressed="' +
        (state.focused === item.id) +
        '"' +
        (parent ? ' aria-expanded="' + isOpen + '"' : '') +
        ' title="' +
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
  const current =
    (previous && all('#tree .inspect').find((node) => node.parentElement.dataset.layer === previous)) ||
    $('#tree .selected .inspect') ||
    $('#tree .inspect');
  if (current) {
    current.tabIndex = 0;
    if (previous) current.focus({ preventScroll: true });
  }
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
    all('.layer').forEach((el) => {
      const selected = el.dataset.layer === item.id;
      el.classList.toggle('selected', selected);
      el.querySelector('.inspect').setAttribute('aria-pressed', String(selected));
    });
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
        (n === 'Auto' ? 'Auto · ' + item.automatic : n) +
        '</option>',
    )
    .join('');
  const linked = item.asset ? state.layers.filter((other) => other.asset === item.asset) : [];
  const advanced = item.image
    ? '<label>Existing image ID<input id="asset" maxlength="96" autocomplete="off" spellcheck="false" value="' +
      esc(item.asset) +
      '" placeholder="Upload on export"></label><p>Skip uploading with an ID or pinned version such as 1234&amp;version=3.</p>' +
      (linked.length > 1
        ? '<details class="relink"><summary>Shared by ' +
          linked.length +
          ' layers</summary>' +
          '<p>Editing above changes this layer only. To replace all matching links on this screen, check the list below.</p>' +
          '<ul>' +
          linked
            .map(
              (n) =>
                '<li class="wrap">' + esc(n.parent ? n.parent.output + ' / ' + n.output : n.output) + '</li>',
            )
            .join('') +
          '</ul>' +
          '<label>New ID for all<input id="new-shared" maxlength="96" autocomplete="off" spellcheck="false"></label>' +
          '<button id="replace-shared" class="soft wide" disabled>Replace ' +
          linked.length +
          ' links</button></details>'
        : '')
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
    '<div class="pane stack"><div class="row"><b>Studio properties</b><div class="spacer"></div><button class="link" id="reset" title="Clear Studio preferences for this layer">Reset</button></div>' +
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
    (item.textFit
      ? '<label>Text fit<select id="textFit">' +
        [
          ['scale', 'Scale to fit'],
          ['wrap', 'Wrap lines'],
          ['single', 'Single line'],
          ['ellipsis', 'End with …'],
        ]
          .map(
            ([mode, label]) =>
              '<option value="' +
              mode +
              '" ' +
              (item.textFit === mode ? 'selected' : '') +
              '>' +
              label +
              '</option>',
          )
          .join('') +
        '</select></label><p>' +
        (item.textFit === 'scale'
          ? 'Studio can shrink text to fit.'
          : 'Keeps the design font size in pixels.') +
        ' Check text in Studio before applying.</p>'
      : '') +
    (item.textFit === 'scale' && item.role === 'TextLabel'
      ? '<label class="check"><input id="heading" type="checkbox" ' +
        (item.heading ? 'checked' : '') +
        '>Fit large headings</label>' +
        (item.heading
          ? '<p>RichText is on. Escape markup in text set by scripts.</p>'
          : '<p>Use RichText to scale a heading beyond 100 px.</p>')
      : '') +
    (item.warning ? '<div class="hint warning">' + esc(item.warning) + '</div>' : '') +
    '<p>Your Figma layer keeps its name.</p></div>' +
    '<div class="pane stack"><b>Screen sizing</b><div class="segments"><button id="scale" title="Relative positions and sizes">Scale</button><button id="offset" title="Pixel positions and sizes">Pixels</button></div>' +
    '<label class="check"><input id="aspect" type="checkbox" ' +
    (state.applyAspectRatio ? 'checked' : '') +
    '>Lock layer proportions</label></div>';
  const change = (field, value) => send('metadata', { id: item.id, field, value });
  if ($('#replace-shared')) {
    const field = $('#new-shared'),
      button = $('#replace-shared');
    field.oninput = () => (button.disabled = !field.value.trim() || field.value.trim() === item.asset);
    button.onclick = () => {
      button.disabled = true;
      send('relink', {
        rootId: state.root.id,
        rev: state.rev,
        confirmed: true,
        from: item.asset,
        to: field.value,
        ids: linked.map((n) => n.id),
      });
    };
  }
  for (const id of ['name', 'class', 'asset', 'textFit']) {
    const field = $('#' + id);
    if (field) {
      field.onchange = () => change(id, field.value);
      field.onkeydown = (e) => {
        if (e.key === 'Enter') field.blur();
      };
    }
  }
  $('#reset').onclick = () => change('reset', '');
  const heading = $('#heading');
  if (heading) heading.onchange = () => change('heading', heading.checked ? '1' : '');
  const update = () => {
    for (const mode of ['scale', 'offset']) {
      $('#' + mode).classList.toggle('on', mode === state.positionMode);
      $('#' + mode).setAttribute('aria-pressed', String(mode === state.positionMode));
      $('#' + mode).onclick = () => {
        state.positionMode = mode;
        update();
        refreshDevices();
        position();
        if (state.tab === 'review') review();
      };
    }
  };
  update();
  $('#aspect').onchange = (e) => (state.applyAspectRatio = e.target.checked);
  position();
}

let observer;
export async function thumb(id, bytes) {
  if (!bytes?.length) return;
  const rev = state.rev;
  const url = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
  } catch {
    URL.revokeObjectURL(url);
    return;
  }
  if (rev !== state.rev || state.thumbs.get(id)) {
    URL.revokeObjectURL(url);
    return;
  }
  state.thumbs.set(id, url);
  for (const element of all('[data-thumb]')) {
    if (element.dataset.thumb === id && url) element.innerHTML = '<img alt="" src="' + url + '">';
  }
}
function assets() {
  const list = state.layers.filter((n) => n.image);
  const counts = new Map();
  const linked = new Map();
  const referenced = new Set();
  for (const item of list) {
    const id = item.asset || state.assets.get(item.id)?.asset;
    if (id) referenced.add(id.replace(/^rbxassetid:\/\//, ''));
  }
  for (const item of list) if (item.asset) linked.set(item.asset, (linked.get(item.asset) || 0) + 1);
  for (const item of list) counts.set(item.output, (counts.get(item.output) || 0) + 1);
  $('#images').innerHTML = list.length
    ? '<div class="stack"><div><h3>Images</h3><p>Select a layer to change its Roblox ID or review shared links.</p></div>' +
      '<div class="asset-tools"><input type="search" aria-label="Find images" id="asset-query" placeholder="Find a layer or ID">' +
      '<select aria-label="Image status" id="asset-filter"><option value="all">All images</option><option value="linked">Linked</option><option value="unlinked">Unlinked</option><option value="shared">Shared links</option><option value="attention">Check status</option></select></div>' +
      '<small id="asset-result" role="status"></small><div>' +
      list
        .map((item) => {
          const info = state.assets.get(item.id);
          const name =
            counts.get(item.output) > 1 && item.parent
              ? item.parent.output + ' / ' + item.output
              : item.output;
          const shared = linked.get(item.asset) || 0;
          const status = item.asset
            ? shared > 1
              ? 'Shared × ' + shared
              : 'Linked'
            : info?.state || 'Needs upload';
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
            esc(name) +
            '</b><p class="wrap">' +
            esc(detail) +
            '</p></div><small class="' +
            (['Failed', 'Rejected', 'Check Roblox'].includes(status)
              ? 'bad'
              : item.asset || info?.asset
                ? 'good'
                : '') +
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
  if (!list.length) return;
  const query = $('#asset-query'),
    filter = $('#asset-filter');
  query.value = state.imageQuery || '';
  filter.value = state.imageFilter || 'all';
  const rows = all('#images [data-inspect]');
  function filterImages() {
    state.imageQuery = query.value;
    state.imageFilter = filter.value;
    const term = query.value.trim().toLowerCase();
    let visible = 0;
    rows.forEach((row, index) => {
      const item = list[index];
      const info = state.assets.get(item.id);
      const status = filter.value;
      const ready = !!(item.asset || info?.asset);
      const found =
        status === 'all' ||
        (status === 'linked' && ready) ||
        (status === 'unlinked' && !ready) ||
        (status === 'shared' && linked.get(item.asset) > 1) ||
        (status === 'attention' &&
          ['Failed', 'Rejected', 'Pending', 'Check Roblox', 'Processing', 'Unverified'].includes(
            info?.state,
          ));
      row.hidden = !(found && (!term || (item.name + ' ' + row.textContent).toLowerCase().includes(term)));
      if (!row.hidden) visible++;
    });
    $('#asset-result').textContent = visible
      ? visible +
        ' of ' +
        list.length +
        (list.length === 1 ? ' layer' : ' layers') +
        ' · ' +
        referenced.size +
        (referenced.size === 1 ? ' linked ID' : ' linked IDs')
      : 'No matches. Try another name or status.';
  }
  query.oninput = filter.onchange = filterImages;
  filterImages();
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
function deviceReview() {
  const current = state.projections[state.device];
  const allDevices = Object.entries(state.projections)
    .map(([id, row]) => {
      const { label, width, height } = row.profile;
      return (
        '<button class="device-row" data-device="' +
        id +
        '" aria-current="' +
        (id === state.device) +
        '" aria-label="Preview ' +
        label +
        (row.issues ? ', ' + row.issues + ' to check' : '') +
        '">' +
        icon('device') +
        '<b>' +
        label +
        '</b><small>' +
        width +
        ' × ' +
        height +
        '</small><span class="spacer"></span>' +
        (row.issues ? '<span class="warn">' + icon('alert', 14) + ' ' + row.issues + '</span>' : '') +
        icon('right', 14) +
        '</button>'
      );
    })
    .join('');
  let detail = '';
  if (current) {
    const { controls, clipped, profile, minimum } = current;
    detail =
      '<h3 id="device-detail">' +
      profile.label +
      ' estimate</h3>' +
      (state.device === 'custom'
        ? '<p>' +
          (profile.touch ? 'Touch targets checked. ' : 'Touch checks off. ') +
          'Custom sizes omit the thumbstick and jump guides.</p>'
        : '') +
      (clipped
        ? '<p class="warn">The fixed-size screen extends outside this viewport. Try Scale under Screen sizing.</p>'
        : '') +
      (minimum
        ? '<p>For a ' +
          touchTarget +
          ' px touch target here, make both sides at least <b>' +
          minimum +
          ' px</b> in Figma.</p>'
        : '') +
      (!controls.length ? '<p>No visible buttons or text inputs on this screen.</p>' : '') +
      [...controls]
        .sort((a, b) => b.warnings.length - a.warnings.length)
        .map(({ layer, width, height, warnings }) => {
          const name =
            layer.parent && layer.parent !== state.root ? layer.parent.name + ' / ' + layer.name : layer.name;
          const dimension = (n) =>
            n < touchTarget && +n.toFixed(1) === touchTarget
              ? '&lt;' + touchTarget
              : parseFloat(n.toFixed(1));
          const dimensions = dimension(width) + ' × ' + dimension(height) + ' px';
          return (
            '<button class="control-report" data-control="' +
            esc(layer.id) +
            '">' +
            role(layer.role) +
            '<span class="grow"><b class="wrap">' +
            esc(name) +
            '</b><small>' +
            dimensions +
            '</small>' +
            (warnings.length ? '<small class="warn">' + esc(warnings.join(' · ')) + '</small>' : '') +
            '</span>' +
            icon('inspect') +
            '</button>'
          );
        })
        .join('');
  }
  return (
    '<section class="device-review"><div class="review-head"><h3>Check screen sizes</h3>' +
    '<button class="soft" id="custom-size">' +
    icon(state.customSize ? 'settings' : 'add', 14) +
    (state.customSize ? 'Edit size' : 'Custom') +
    '</button></div>' +
    '<p>Phone and tablet presets flag controls under ' +
    touchTarget +
    ' px and overlaps with the default thumbstick or jump button.</p>' +
    allDevices +
    detail +
    '<p>Verify in Studio. Scrolling, auto layout, rotation and custom controls can change the result.</p></section>'
  );
}

function review() {
  const issues = state.layers.filter((n) => n.warning);
  const notes = [];
  if (issues.length) notes.push(issues.length + (issues.length === 1 ? ' layer note' : ' layer notes'));
  if (state.deviceIssues)
    notes.push(state.deviceIssues + (state.deviceIssues === 1 ? ' device warning' : ' device warnings'));
  $('#review').innerHTML =
    '<div class="stack"><div><div class="review-head"><h3>Before you export</h3>' +
    (state.root.role === 'Ignored' || state.root.visible === false
      ? ''
      : '<button class="soft" id="save-review" title="Save artwork and device estimates in one offline file">' +
        icon('file', 15) +
        'Save review</button>') +
    '</div><p>Check any differences between your design and Studio.</p></div>' +
    '<div class="hint ' +
    (notes.length ? 'warning' : 'good') +
    '">' +
    (notes.join(' · ') || 'No warnings') +
    ' · ' +
    state.counts.upload +
    (state.counts.upload === 1 ? ' image to prepare' : ' images to prepare') +
    '</div><div>' +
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
    '</div>' +
    deviceReview() +
    '<p>Fonts and gradients may look different in Studio.</p><details><summary>Recent activity</summary><pre>' +
    esc(state.log.join('\n') || 'No exports this session') +
    '</pre></details></div>';
}
export function changeTab(tab) {
  state.tab = tab;
  for (const t of ['preview', 'images', 'review']) {
    $('#' + t).hidden = t !== tab;
    $('#tab-' + t).setAttribute('aria-selected', String(t === tab));
    $('#tab-' + t).tabIndex = t === tab ? 0 : -1;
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
  state.projections = {};
  state.assets.clear();
  for (const url of state.thumbs.values()) if (url) URL.revokeObjectURL(url);
  state.thumbs.clear();
  if (!state.root || previous?.id !== state.root.id) {
    state.imageQuery = '';
    state.imageFilter = 'all';
    state.collapsed.clear();
    state.search = $('#search').value = '';
    $('#searchbox').hidden = true;
    $('#find').setAttribute('aria-expanded', 'false');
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
  if (previous?.id !== state.root.id && state.layers.length > 35) {
    for (const child of state.root.children) if (child.children.length) state.collapsed.add(child.id);
    let parent = state.layers.find((layer) => layer.id === state.focused)?.parent;
    while (parent) {
      state.collapsed.delete(parent.id);
      parent = parent.parent;
    }
  }
  $('#pinned').innerHTML =
    icon('pin', 14) + '<span class="ellipsis">Pinned · ' + esc(state.root.name) + '</span>';
  $('#layer-count').textContent = state.layers.length;
  $('#image-count').textContent = state.counts.images;
  refreshDevices();
  renderTree();
  showInspection();
  changeTab(state.tab);
}
function moveInLayers(event) {
  const button = event.target.closest('.inspect');
  if (!button || event.altKey || event.metaKey || event.ctrlKey) return;
  if (event.key === 'Escape' && !$('#searchbox').hidden) {
    event.preventDefault();
    $('#find').click();
    return;
  }
  const row = button.parentElement;
  const fold = row.querySelector('button.fold');
  const rows = all('#tree .inspect');
  const index = rows.indexOf(button);
  let target;
  switch (event.key) {
    case 'Home':
      target = rows[0];
      break;
    case 'End':
      target = rows.at(-1);
      break;
    case 'ArrowDown':
      target = rows[index + 1];
      break;
    case 'ArrowUp':
      target = rows[index - 1];
      break;
    case 'ArrowLeft': {
      if (fold && !state.collapsed.has(row.dataset.layer)) fold.click();
      else if (!state.search) {
        const parent = state.layers.find((n) => n.id === row.dataset.layer)?.parent;
        if (parent) target = rows.find((n) => n.parentElement.dataset.layer === parent.id);
      }
      break;
    }
    case 'ArrowRight':
      if (fold && state.collapsed.has(row.dataset.layer)) fold.click();
      else if (fold) target = rows[index + 1];
      break;
    default:
      return;
  }
  event.preventDefault();
  target?.focus();
}

export function initInspector() {
  $('#tree').addEventListener('focusin', (event) => {
    if (!event.target.matches('.inspect')) return;
    const old = $('#tree .inspect[tabindex="0"]');
    if (old) old.tabIndex = -1;
    event.target.tabIndex = 0;
  });
  $('#tree').onkeydown = moveInLayers;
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
    $('#find').setAttribute('aria-expanded', String(!$('#searchbox').hidden));
    if ($('#searchbox').hidden) {
      state.search = $('#search').value = '';
      renderTree();
      $('#find').focus();
    } else $('#search').focus();
  };
  $('#search').oninput = (e) => {
    state.search = e.target.value;
    renderTree();
  };
  $('#search').onkeydown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      $('#find').click();
    } else if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      $('#tree .inspect')?.focus();
    }
  };
  document.addEventListener('keydown', (event) => {
    if (
      event.defaultPrevented ||
      !state.root ||
      $('#dialog').open ||
      !(event.metaKey || event.ctrlKey) ||
      event.altKey ||
      event.shiftKey ||
      event.key.toLowerCase() !== 'f' ||
      (event.target !== $('#search') && event.target.closest('input,textarea,select,[contenteditable]'))
    )
      return;
    event.preventDefault();
    if ($('#searchbox').hidden) $('#find').click();
    $('#search').focus();
    $('#search').select();
  });
  const tabs = all('[data-tab]');
  tabs.forEach((el, index) => {
    el.onclick = () => changeTab(el.dataset.tab);
    el.onkeydown = (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      let target;
      if (event.key === 'ArrowRight') target = tabs[(index + 1) % tabs.length];
      if (event.key === 'ArrowLeft') target = tabs[(index + tabs.length - 1) % tabs.length];
      if (event.key === 'Home') target = tabs[0];
      if (event.key === 'End') target = tabs.at(-1);
      if (!target) return;
      event.preventDefault();
      target.click();
      target.focus();
    };
  });
  $('#refresh').onclick = () => send('refresh');
  for (const id of ['#images', '#review']) {
    $(id).onclick = (e) => {
      const device = e.target.closest('[data-device]');
      const control = e.target.closest('[data-control]');
      if (device || control) {
        changeTab('preview');
        if (device) chooseDevice(device.dataset.device);
        if (control) send('inspect', { id: control.dataset.control });
        return;
      }
      const row = e.target.closest('[data-inspect]');
      if (row) send('inspect', { id: row.dataset.inspect });
    };
    $(id).onkeydown = (e) => {
      if (e.target.closest('[data-inspect]') && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        e.target.click();
      }
    };
  }
}
