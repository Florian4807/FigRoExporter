import { previewProfiles, projectScreen, touchTarget } from './devices.mjs';
import { reportStyles } from './handoff-style.mjs';

// A standalone review contains one re-encoded PNG, numeric placement estimates
// and fixed labels. Read only the explicit fields below, never stringify a layer.
const maxRows = 80;
const mark =
  '<svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true"><path fill="#B9A2FF" d="M5 3h23l-5 7H5z"/><path fill="#8D77FE" d="M5 12h16l-5 7H5z"/><path fill="#6DEECD" d="M5 21h8l-8 9z"/></svg>';
const text = (value) =>
  Array.from(String(value ?? '').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' '))
    .slice(0, 120)
    .join('')
    .trim()
    .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function number(n) {
  if (!Number.isFinite(n) || Math.abs(n) > 1e10) throw Error('Check the screen dimensions.');
  return +n.toFixed(5);
}
const count = (n, noun) => number(n) + ' ' + noun + (n === 1 ? '' : 's');
function dim(n) {
  const size = Number(number(n).toFixed(1));
  return n < touchTarget && size === touchTarget ? '&lt;' + touchTarget : size;
}
const pixels = (w, h) => dim(w) + ' × ' + dim(h);
function box({ x, y, width, height }, profile) {
  return (
    'left:' +
    number((100 * x) / profile.width) +
    '%;top:' +
    number((100 * y) / profile.height) +
    '%;width:' +
    number((100 * width) / profile.width) +
    '%;height:' +
    number((100 * height) / profile.height) +
    '%'
  );
}
function caption(control, root, names) {
  const { layer, index } = control;
  const kind =
    layer.role === 'TextBox' ? 'Text input' : layer.role === 'ImageButton' ? 'Image button' : 'Button';
  if (!names || !layer.output) return kind + ' ' + (index + 1);
  const parent = layer.parent !== root ? text(layer.parent?.output) : '';
  const label = text(layer.output);
  return (parent ? parent + ' / ' : '') + (label || kind + ' ' + (index + 1));
}

function controlGuide({ x, y, size, name }, profile, index) {
  const shape = index === 0 ? '<circle cx="50" cy="50" r="22"/>' : '<path d="M50 21 77 54H60V77H40V54H23Z"/>';
  return `<span class="zone" style="${box({ x, y, width: size, height: size }, profile)}"><svg viewBox="0 0 100 100"><title>${name}</title>${shape}</svg></span>`;
}

export function reviewPage({
  root,
  counts,
  positionMode,
  applyAspectRatio,
  image,
  names = false,
  customSize,
}) {
  if (
    typeof image !== 'string' ||
    image.length > 16 * 1024 * 1024 ||
    !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/u.test(image)
  )
    throw Error('Refresh the screen preview and try again.');
  if (
    number(root.width) <= 0 ||
    number(root.height) <= 0 ||
    root.role === 'Ignored' ||
    root.visible === false
  )
    throw Error('Choose a visible screen for review.');
  const title = (names && text(root.output)) || 'Screen review';
  const canvas = { label: 'Canvas', width: root.width, height: root.height, zones: [] };
  const views = Object.entries({ canvas, ...previewProfiles(customSize) }).map(([key, profile]) => {
    const item = projectScreen(root, profile, positionMode);
    const controls = item.controls
      .slice()
      .sort((a, b) => a.layer.y - b.layer.y || a.layer.x - b.layer.x)
      .map((control, index) => ({ ...control, index }))
      .sort((a, b) => b.warnings.length - a.warnings.length || a.index - b.index);
    return { ...item, key, controls, rows: controls.slice(0, maxRows) };
  });
  const input = views
    .map(
      ({ key, profile }, i) =>
        `<input type="radio" id="view-${key}" name="device" class="choice" aria-label="${profile.label}"${i === 0 ? ' checked' : ''}>`,
    )
    .join('');
  const switches = views
    .map(
      ({ key, profile, issues }) =>
        `<label for="view-${key}">${profile.label}${issues ? '<span class="dot" aria-hidden="true"></span>' : ''}</label>`,
    )
    .join('');
  const css = views
    .map(({ key, profile, screen }) => {
      const radio = '#view-' + key;
      return `
${radio}:focus-visible ~ .toolbar label[for="view-${key}"] {outline: 3px solid var(--accent); outline-offset: 2px}
${radio}:checked ~ .toolbar label[for="view-${key}"] {background:var(--ink);color:var(--bg)}
${radio}:checked ~ .layout .for-${key} {display:block}
${radio}:checked ~ .layout .viewport {--ratio:${number(profile.width / profile.height)}}
${radio}:checked ~ .layout .artwork {${box(screen, profile)}}`;
    })
    .join('\n');
  const overlays = views
    .map(({ key, profile, rows }) => {
      const zones = profile.zones.map((zone, i) => controlGuide(zone, profile, i)).join('');
      const targets = rows
        .map(
          (item) =>
            `<span class="target${item.warnings.length ? ' flagged' : ''}${item.x < profile.width * 0.1 ? ' inset' : ''}" style="${box(item, profile)}"><span>${item.index + 1}</span></span>`,
        )
        .join('');
      return `<div aria-hidden="true" class="overlay variant for-${key}">${zones}${targets}</div>`;
    })
    .join('');
  const assessments = views
    .map(({ key, profile, issues, clipped, controls, rows, minimum }) => {
      const summary = !controls.length
        ? 'No visible controls'
        : key === 'canvas'
          ? count(controls.length, 'control') + ' in the design'
          : !issues
            ? key === 'custom'
              ? 'No warnings'
              : 'No size or overlap warnings'
            : count(issues, 'warning');
      let note = clipped
        ? '<p class="warn">The frame extends outside this viewport. Try Scale in FigRo.</p>'
        : '';
      if (key === 'custom')
        note +=
          '<p>' +
          (profile.touch ? 'Touch targets checked.' : 'Touch checks off.') +
          ' No thumbstick or jump guides.</p>';
      if (minimum)
        note +=
          '<p>For a ' +
          touchTarget +
          ' px target, make both sides at least <b>' +
          number(minimum) +
          ' px</b> in Figma.</p>';
      const tab = rows
        .map(
          (c) =>
            `<li><span class="index${c.warnings.length ? ' marked' : ''}">${c.index + 1}</span>
      <div><b dir="auto">${caption(c, root, names)}</b>
      <span>${pixels(c.width, c.height)} px</span>
      ${c.warnings.length ? '<strong class="warn">' + c.warnings.map(text).join(' · ') + '</strong>' : ''}</div></li>`,
        )
        .join('');
      return `<section class="variant for-${key}">
      <h2>${profile.label}${key === 'canvas' ? '' : ' estimate'}</h2>
      <p class="size">${pixels(profile.width, profile.height)} px</p>
      <p class="status${issues ? ' warn' : ''}">${summary}</p>${note}
      ${rows.length ? '<ol>' + tab + '</ol>' : ''}
      ${rows.length < controls.length ? '<p>Showing ' + rows.length + ' of ' + controls.length + ' controls, warnings first. Open FigRo for the full list.</p>' : ''}
    </section>`;
    })
    .join('');
  const checks = views
    .slice(1)
    .map(
      ({ profile, issues }) =>
        `<tr><th scope="row">${profile.label}</th><td>${pixels(profile.width, profile.height)}</td><td class="${issues ? 'warn' : ''}">${issues || 'None'}</td></tr>`,
    )
    .join('');
  const mode = positionMode === 'offset' ? 'Pixels' : 'Scale';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">
<title>${title} · FigRo</title><style>${reportStyles}\n${css}</style></head>
<body><header><div class="bound"><div class="brand">${mark}FigRo</div><span>Figma to Roblox Studio</span></div></header>
<main class="bound">
  <div class="intro"><h1 dir="auto">${title}</h1>
    <p>${pixels(root.width, root.height)} px <span>·</span> ${mode}${applyAspectRatio ? ' with locked proportions' : ''}</p></div>
  <fieldset><legend>Preview size</legend>
    ${input}
    <input type="checkbox" class="choice" id="show-targets" aria-label="Mark controls">
    <div class="toolbar"><div class="switches${customSize ? ' extended' : ''}">${switches}</div>
      <label class="toggle" for="show-targets"><span aria-hidden="true"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 8 3 3 7-7"/></svg></span> Mark controls</label></div>
    <div class="layout">
      <div class="drawing">
        <div class="stage"><div class="viewport">
          <img class="artwork" src="${image}" alt="Artwork from the selected Figma frame">
          ${overlays}
        </div></div>
        <div class="facts"><span>Figma artwork</span><span>${count(counts.editable, 'editable layer')} · ${count(counts.images, 'image')} · ${number(counts.skipped)} skipped</span></div>
      </div>
      <div class="assessment">${assessments}</div>
    </div>
  </fieldset>
  <div class="notes">
    <section><h2>Check in Studio</h2>
      <p>These estimates use the Figma artwork. Imported fonts, effects, rotation, scrolling and automatic layouts can change the result. Skipped layers can still appear in the artwork.</p>
      <p>On touch screens, look for targets smaller than ${touchTarget} px and overlap with the default thumbstick or jump button. Verify the controls in Play mode.</p></section>
    <table><caption>Device estimates</caption><thead><tr><th>Device</th><th>Viewport (px)</th><th>Warnings</th></tr></thead><tbody>${checks}</tbody></table>
  </div>
</main>
<footer class="bound"><span>FigRo screen review</span><span>${names ? 'Studio names included' : 'Layer names omitted'}</span></footer></body></html>`;
}
