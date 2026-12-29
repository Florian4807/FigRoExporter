import { $, esc, icon, send, state } from './panel-state';
import { example } from '../../samples/designs.mjs';
import { deviceIssueCount, profiles, projectScreen } from './devices.mjs';

export function sampleDrawing(key = 'shop') {
  const root = example(key).root;
  const rgb = (color) => 'rgb(' + [color.r, color.g, color.b].map((n) => Math.round(n * 255)).join(',') + ')';
  let serial = 0,
    defs = '';
  function draw(node) {
    const { x, y, width: w, height: h, cornerRadius: r, fills, textColor } = node;
    const paint = (fills || textColor)[0];
    let fill = paint?.color ? rgb(paint.color) : 'none';
    if (paint?.gradientStops) {
      const id = 'g' + ++serial;
      defs +=
        '<linearGradient id="' +
        id +
        '" x1="0" y1="0" x2="0" y2="1">' +
        paint.gradientStops
          .map((s) => '<stop offset="' + s.position + '" stop-color="' + rgb(s.color) + '"/>')
          .join('') +
        '</linearGradient>';
      fill = 'url(#' + id + ')';
    }
    if (node.type === 'TEXT') {
      const left = node.textAlignHorizontal === 'LEFT',
        right = node.textAlignHorizontal === 'RIGHT';
      return (
        '<text x="' +
        (x + (left ? 0 : right ? w : w / 2)) +
        '" y="' +
        (y + h / 2 + node.fontSize * 0.35) +
        '" font-size="' +
        node.fontSize +
        '" text-anchor="' +
        (left ? 'start' : right ? 'end' : 'middle') +
        '" font-weight="' +
        (node.fontName.style === 'Bold' ? 700 : 500) +
        '" fill="' +
        fill +
        '">' +
        esc(node.characters) +
        '</text>'
      );
    }
    return (
      '<g transform="translate(' +
      x +
      ' ' +
      y +
      ')"><rect width="' +
      w +
      '" height="' +
      h +
      '" rx="' +
      r +
      '" fill="' +
      fill +
      '"/>' +
      node.children.map(draw).join('') +
      '</g>'
    );
  }
  const drawing = draw(root);
  return (
    '<svg viewBox="0 0 ' +
    root.width +
    ' ' +
    root.height +
    '" width="100%" font-family="Inter, Segoe UI, Arial, sans-serif" xmlns="http://www.w3.org/2000/svg"><defs>' +
    defs +
    '</defs>' +
    drawing +
    '</svg>'
  );
}

let zoom = 1,
  dx = 0,
  dy = 0,
  scale = 1,
  url,
  drag;
const view = $('#view'),
  art = $('#art');

function guides({ profile, flagged }) {
  const shapes = profile.zones.map(({ x, y, size }, i) => {
    const mark = i === 0 ? '<circle cx="50" cy="50" r="24" />' : '<path d="M50 21 77 54H60V77H40V54H23Z" />';
    return (
      '<g transform="translate(' +
      x +
      ' ' +
      y +
      ') scale(' +
      size / 100 +
      ')"><circle class="touch-zone" cx="50" cy="50" r="49" />' +
      mark +
      '</g>'
    );
  });
  for (const { x, y, width, height } of flagged)
    shapes.push(
      '<rect class="risk" x="' + x + '" y="' + y + '" width="' + width + '" height="' + height + '" />',
    );
  return (
    '<svg viewBox="0 0 ' +
    profile.width +
    ' ' +
    profile.height +
    '" preserveAspectRatio="none">' +
    shapes.join('') +
    '</svg>'
  );
}

export function refreshDevices() {
  state.projections = {};
  if (!state.root) return;
  for (const [id, profile] of Object.entries(profiles))
    state.projections[id] = projectScreen(state.root, profile, state.positionMode);
  state.deviceIssues = deviceIssueCount(state.projections);
  showDevice();
}

function showDevice() {
  const current = state.projections[state.device];
  const result = $('#device-result');
  const count = state.counts.issues + state.deviceIssues;
  $('#issue-count').textContent = count;
  $('#issue-count').classList.toggle('warn', !!count);
  $('#device').value = state.device;
  $('#guides').innerHTML = current ? guides(current) : '';
  $('#viewport').classList.toggle('simulated', !!current);
  result.hidden = !current;
  if (!current) return;
  const { issues, controls, profile } = current;
  const info = issues
    ? issues + (issues === 1 ? ' warning' : ' warnings')
    : controls.length
      ? controls.length + (controls.length === 1 ? ' control checked' : ' controls checked')
      : 'No controls detected';
  result.innerHTML = icon(issues ? 'alert' : 'info', 14) + 'Estimate · ' + info + icon('right', 13);
  result.classList.toggle('warn', !!issues);
  result.title = 'Review estimated ' + profile.label.toLowerCase() + ' layout in logical pixels';
}

export function chooseDevice(id) {
  if (id !== 'canvas' && !Object.hasOwn(profiles, id)) return;
  state.device = id;
  showDevice();
  fit();
}

export function position() {
  const { root } = state;
  if (!root || !view.clientWidth || !view.clientHeight) return;
  const projected = state.projections[state.device];
  const area = projected?.profile || root;
  const w = view.clientWidth,
    h = view.clientHeight;
  const fit = Math.min(
    (w - 48) / Math.max(1, area.width),
    (h - (projected ? 158 : 116)) / Math.max(1, area.height),
    2,
  );
  const display = Math.max(0.00001, fit * zoom);
  scale = display * (projected?.factor || 1);
  const width = area.width * display,
    height = area.height * display;
  const limitX = (width + w) * 0.5 - 48,
    limitY = (height + h) * 0.5 - 60;
  dx = Math.max(-limitX, Math.min(limitX, dx));
  dy = Math.max(-limitY, Math.min(limitY, dy));
  Object.assign(art.style, {
    left: (w - width) / 2 + dx + 'px',
    top: (h - height) / 2 + (projected ? 8 : -9) + dy + 'px',
    width: width + 'px',
    height: height + 'px',
  });
  Object.assign($('#screen-image').style, {
    left: (width - root.width * scale) / 2 + 'px',
    top: (height - root.height * scale) / 2 + 'px',
    width: root.width * scale + 'px',
    height: root.height * scale + 'px',
  });
  $('#dimensions').innerHTML =
    '<span class="ellipsis">' +
    esc(root.name) +
    '</span><span>' +
    Math.round(area.width) +
    ' × ' +
    Math.round(area.height) +
    '</span>';
  $('#percent').textContent = Math.round(display * 100) + '%';
  $('#in').disabled = zoom >= 6;
  $('#out').disabled = zoom <= 0.25;
  const layer = state.layers.find((n) => n.id === state.focused);
  $('#outline').hidden = !layer || layer === root;
  if (layer)
    Object.assign($('#outline').style, {
      left: layer.x * scale + 'px',
      top: layer.y * scale + 'px',
      width: layer.width * scale + 'px',
      height: layer.height * scale + 'px',
    });
}
export function fit() {
  zoom = 1;
  dx = dy = 0;
  position();
}
function discardImage() {
  if (url) URL.revokeObjectURL(url);
  url = '';
  $('#picture')?.remove();
  art.hidden = true;
  $('#preview-status').hidden = false;
}
export function clearArt() {
  discardImage();
  $('#preview-status').textContent = 'Preparing preview…';
  fit();
}
export function preview(bytes) {
  const failed = () => {
    discardImage();
    $('#preview-status').textContent = 'Preview unavailable. Check the selected frame and refresh.';
  };
  if (!bytes?.length) return failed();
  if (url) URL.revokeObjectURL(url);
  const source = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
  url = source;
  const picture = new Image();
  picture.id = 'picture';
  picture.alt = 'Figma selection';
  picture.draggable = false;
  picture.onload = () => {
    if (url !== source) return;
    $('#picture')?.remove();
    $('#screen-image').prepend(picture);
    art.hidden = false;
    $('#preview-status').hidden = true;
    position();
  };
  picture.onerror = () => {
    if (url === source) failed();
  };
  picture.src = source;
}
function change(factor) {
  const next = Math.min(6, Math.max(0.25, zoom * factor));
  dx *= next / zoom;
  dy *= next / zoom;
  zoom = next;
  position();
}
export function initCanvas() {
  $('#illustration').innerHTML = sampleDrawing();
  for (const [id, profile] of Object.entries(profiles)) $('#device').add(new Option(profile.label, id));
  $('#device').onchange = (event) => chooseDevice(event.target.value);
  $('#device-result').onclick = () => {
    $('#tab-review').click();
    $('#device-detail')?.scrollIntoView({ block: 'start' });
  };
  $('#fit').onclick = fit;
  $('#in').onclick = () => change(1.25);
  $('#out').onclick = () => change(0.8);
  view.onwheel = (e) => {
    e.preventDefault();
    change(e.deltaY < 0 ? 1.1 : 1 / 1.1);
  };
  view.onpointerdown = (e) => {
    view.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, dx, dy };
  };
  view.onpointermove = (e) => {
    if (!drag) return;
    dx = drag.dx + e.clientX - drag.x;
    dy = drag.dy + e.clientY - drag.y;
    position();
  };
  view.onpointerup = (e) => {
    if (drag && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4 && !art.hidden) {
      const box = art.getBoundingClientRect();
      if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) {
        drag = null;
        return;
      }
      const bounds = $('#screen-image').getBoundingClientRect();
      const x = (e.clientX - bounds.left) / scale,
        y = (e.clientY - bounds.top) / scale;
      function pick(node) {
        if (!node?.visible || x < node.x || y < node.y || x > node.x + node.width || y > node.y + node.height)
          return;
        for (const child of node.children) {
          const match = pick(child);
          if (match) return match;
        }
        return node;
      }
      const layer = pick(state.root);
      if (layer) send('inspect', { id: layer.id });
    }
    drag = null;
  };
  view.onlostpointercapture = () => (drag = null);
  new ResizeObserver(position).observe(view);
}
