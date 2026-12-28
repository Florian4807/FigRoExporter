import { $, esc, send, state } from './panel-state';
import { example } from '../../samples/designs.mjs';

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
export function position() {
  const { root } = state;
  if (!root) return;
  const w = view.clientWidth,
    h = view.clientHeight;
  const fit = Math.min((w - 48) / Math.max(1, root.width), (h - 116) / Math.max(1, root.height), 2);
  scale = fit * zoom;
  const width = root.width * scale,
    height = root.height * scale;
  const limitX = (width + w) * 0.5 - 48,
    limitY = (height + h) * 0.5 - 60;
  dx = Math.max(-limitX, Math.min(limitX, dx));
  dy = Math.max(-limitY, Math.min(limitY, dy));
  Object.assign(art.style, {
    left: (w - width) / 2 + dx + 'px',
    top: (h - height) / 2 - 9 + dy + 'px',
    width: width + 'px',
    height: height + 'px',
  });
  $('#dimensions').innerHTML =
    '<span class="ellipsis">' +
    esc(root.name) +
    '</span><span>' +
    Math.round(root.width) +
    ' × ' +
    Math.round(root.height) +
    '</span>';
  $('#percent').textContent = Math.round(scale * 100) + '%';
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
export function clearArt() {
  if (url) URL.revokeObjectURL(url);
  url = '';
  $('#picture').removeAttribute('src');
  $('#preview-status').hidden = false;
  $('#preview-status').textContent = 'Preparing preview…';
  art.hidden = true;
  fit();
}
export function preview(bytes) {
  if (url) URL.revokeObjectURL(url);
  if (!bytes?.length) {
    art.hidden = true;
    $('#preview-status').textContent = 'Preview unavailable. Check the selected frame and refresh.';
    $('#preview-status').hidden = false;
    return;
  }
  url = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
  $('#picture').onload = () => {
    art.hidden = false;
    $('#preview-status').hidden = true;
    position();
  };
  $('#picture').onerror = () => {
    art.hidden = true;
    $('#preview-status').hidden = false;
    $('#preview-status').textContent = 'Preview unavailable';
  };
  $('#picture').src = url;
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
      const bounds = art.getBoundingClientRect();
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
