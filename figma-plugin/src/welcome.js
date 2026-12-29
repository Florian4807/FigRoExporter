import { $, all, esc, icon } from './panel-state';
import { example } from '../../samples/designs.mjs';

// Draw the bundled fixtures directly. Browsing a sample or its revision
// does not touch the document, load fonts in Figma or call Connect.
function sampleDrawing(root) {
  const rgb = (color) => 'rgb(' + [color.r, color.g, color.b].map((n) => Math.round(n * 255)).join(',') + ')';
  let serial = 0,
    defs = '',
    count = 0;
  function paint(data) {
    if (!data) return 'none';
    if (data.color) return rgb(data.color);
    const [[a, b, offset]] = data.gradientTransform;
    const d = a * a + b * b;
    const id = 'sample-paint-' + ++serial;
    defs +=
      '<linearGradient id="' +
      id +
      '" x1="' +
      (-offset * a) / d +
      '" y1="' +
      (-offset * b) / d +
      '" x2="' +
      ((1 - offset) * a) / d +
      '" y2="' +
      ((1 - offset) * b) / d +
      '">' +
      data.gradientStops
        .map(
          (s) =>
            '<stop offset="' +
            s.position +
            '" stop-color="' +
            rgb(s.color) +
            '" stop-opacity="' +
            (s.color.a ?? 1) * (data.opacity ?? 1) +
            '"/>',
        )
        .join('') +
      '</linearGradient>';
    return 'url(#' + id + ')';
  }
  function draw(node) {
    count++;
    const {
      x,
      y,
      width: w,
      height: h,
      cornerRadius = 0,
      cornerRadii,
      fills,
      textColor,
      strokes,
      strokeWeight = 0,
    } = node;
    const fill = paint((fills || textColor)[0]);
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
    let shape;
    if (cornerRadii) {
      const [a, b, c, d] = cornerRadii;
      const path =
        'M' +
        a +
        ' 0H' +
        (w - b) +
        'Q' +
        w +
        ' 0 ' +
        w +
        ' ' +
        b +
        'V' +
        (h - c) +
        'Q' +
        w +
        ' ' +
        h +
        ' ' +
        (w - c) +
        ' ' +
        h +
        'H' +
        d +
        'Q0 ' +
        h +
        ' 0 ' +
        (h - d) +
        'V' +
        a +
        'Q0 0 ' +
        a +
        ' 0Z';
      shape = '<path d="' + path + '" />';
    } else {
      shape = '<rect width="' + w + '" height="' + h + '" rx="' + cornerRadius + '" />';
    }
    const stroke = strokeWeight
      ? ' stroke="' + paint(strokes?.[0]) + '" stroke-width="' + strokeWeight + '"'
      : '';
    return (
      '<g transform="translate(' +
      x +
      ' ' +
      y +
      ')"><g fill="' +
      fill +
      '"' +
      stroke +
      '>' +
      shape +
      '</g>' +
      node.children.map(draw).join('') +
      '</g>'
    );
  }
  const drawing = draw(root);
  return {
    count,
    svg:
      '<svg viewBox="0 0 ' +
      root.width +
      ' ' +
      root.height +
      '" width="100%" font-family="Inter, Segoe UI, Arial, sans-serif" xmlns="http://www.w3.org/2000/svg"><defs>' +
      defs +
      '</defs>' +
      drawing +
      '</svg>',
  };
}

const samples = {
  shop: { label: 'shop', original: 'Speed tonic costs 400', revision: 'Speed tonic now costs 325' },
  quests: { label: 'quests', original: 'Three editable progress bars' },
  level: {
    label: 'reward',
    original: 'Blue button with rounded corners',
    revision: 'Gold button with square corners',
  },
};
export function initSamples() {
  let revised = false;
  function render() {
    const key = $('input[name="sample-key"]:checked').value;
    const entry = samples[key];
    const root = example(key, revised).root;
    const { svg, count } = sampleDrawing(root);
    $('#illustration').innerHTML = svg;
    $('#sample-title').textContent = root.name;
    $('#sample-layers').textContent = count + ' layers';
    $('#sample-variant').textContent = revised ? entry.revision : entry.original;
    const change = $('#preview-revision');
    change.hidden = !entry.revision;
    change.innerHTML = icon('switch', 15) + (revised ? 'Show original' : 'Preview update');
    change.setAttribute('aria-pressed', String(revised));
    const add = $('#sample');
    add.dataset.sample = key;
    add.innerHTML = icon('add', 18) + (revised ? 'Add original ' : 'Add sample ') + entry.label;
  }
  all('input[name="sample-key"]').forEach(
    (radio) =>
      (radio.onchange = () => {
        revised = false;
        render();
      }),
  );
  $('#preview-revision').onclick = () => {
    revised = !revised;
    render();
  };
  render();
}
