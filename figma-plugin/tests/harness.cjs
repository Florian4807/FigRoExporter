const vm = require('node:vm');
const fs = require('node:fs');
const tick = () => new Promise((resolve) => setImmediate(resolve));
function layer(id, name, type = 'FRAME', children = []) {
  const meta = {};
  const node = {
    id,
    name,
    type,
    width: 500,
    height: 300,
    x: 0,
    y: 0,
    visible: true,
    locked: false,
    layoutMode: 'NONE',
    getPluginData: (k) => meta[k] || '',
    setPluginData: (k, v) => (meta[k] = v),
    fills: [],
    strokes: [],
    effects: [],
    exportSettings: [],
    resize(w, h) {
      this.width = w;
      this.height = h;
    },
    remove() {
      this.removed = true;
      if (this.parent) this.parent.children = this.parent.children.filter((n) => n !== this);
    },
    exportAsync: async () => Uint8Array.of(1, 2, 3),
  };
  if (type === 'TEXT')
    Object.assign(node, { characters: name, fontName: { family: 'Inter', style: 'Bold' }, fontSize: 18 });
  if (type === 'FRAME' || type === 'GROUP' || type === 'SECTION') {
    node.children = [];
    node.appendChild = function (child) {
      if (child.parent) child.parent.children = child.parent.children.filter((n) => n !== child);
      child.parent = this;
      this.children.push(child);
    };
    for (const child of children) node.appendChild(child);
  }
  Object.defineProperty(node, 'absoluteTransform', {
    get() {
      const p = this.parent?.absoluteTransform;
      return [
        [1, 0, this.x + (p?.[0][2] || 0)],
        [0, 1, this.y + (p?.[1][2] || 0)],
      ];
    },
  });
  return node;
}
function imageNode(id, name, n) {
  const node = layer(id, name, 'VECTOR');
  node.resize(20, 20);
  node.exportAsync = async () => {
    if (n === null) throw Error('render failed');
    return Uint8Array.of(n);
  };
  return node;
}
function harness(options = {}) {
  const bundle = options.bundle ?? fs.readFileSync(require.resolve('../code.js'), 'utf8');
  const data = new Map(),
    messages = [],
    uploads = [],
    calls = [],
    doc = {},
    events = {},
    urls = [];
  const page = layer('0:1', 'Page');
  Object.assign(page, {
    selection: [],
    on: (type, cb) => (events[type] = cb),
    off: (type) => delete events[type],
  });
  const ui = {
    postMessage: (msg) => {
      messages.push(msg);
      options.receive?.(msg);
    },
    resize(width, height) {
      ui.size = [width, height];
    },
  };
  let counter = 100;
  const figma = {
    currentPage: page,
    showUI(_, options) {
      ui.options = options;
    },
    on: (type, cb) => (events[type] = cb),
    ui,
    notify() {},
    root: { getPluginData: (k) => doc[k], setPluginData: (k, v) => (doc[k] = v) },
    viewport: { center: { x: 500, y: 400 }, scrollAndZoomIntoView() {} },
    createFrame: () => layer('4:' + counter++, 'Frame'),
    createEllipse: () => layer('4:' + counter++, 'Ellipse', 'ELLIPSE'),
    createText: () => layer('4:' + counter++, 'Text', 'TEXT'),
    loadFontAsync: async () => {},
    commitUndo() {},
    clientStorage: {
      getAsync: async (k) => data.get(k),
      setAsync: async (k, v) => data.set(k, v),
      deleteAsync: async (k) => data.delete(k),
    },
    openExternal: (url) => urls.push(url),
    mixed: Symbol('mixed'),
  };
  const service = { fail: false };
  const fetch = async (url, opts) => {
    const route = url.split('/v2/')[1];
    calls.push({ route, ...opts });
    if (route === 'assets/upload') uploads.push(opts);
    if (options.fetch) return options.fetch(url, opts);
    if (route === 'health' && service.check) return service.check();
    if (route === 'assets/upload' && service.holdUpload) await service.holdUpload();
    if (route === 'assets/upload' && service.loseResponse) throw Error('Simulated connection lost');
    const answer =
      route === 'assets/inspect'
        ? { assetId: JSON.parse(opts.body).assetId, moderation: service.moderation || 'approved' }
        : route === 'assets/upload'
          ? { assetId: String(100 + uploads.length) }
          : route === 'health'
            ? { oauth: false, imageVerification: true, pngLimit: 20971520 }
            : route === 'link/connect'
              ? { sender: 'one-time', expiresIn: 1800 }
              : route === 'link/send'
                ? { sent: true, ...(service.track && { receipt: 'r'.repeat(43), expiresIn: 300 }) }
                : route === 'link/status'
                  ? { state: service.status || 'review' }
                  : {};
    if (service.fail && route !== 'health')
      return { ok: false, status: 403, json: async () => ({ error: 'Upload denied.' }) };
    return { ok: true, json: async () => answer };
  };
  vm.runInNewContext(bundle, {
    figma,
    __html__: '',
    ...(options.now && {
      Date: class extends Date {
        static now() {
          return options.now();
        }
      },
    }),
    fetch,
    Uint8Array,
    setTimeout: options.setTimeout || setTimeout,
    clearTimeout,
    console: { log() {}, warn() {}, error() {} },
  });
  const message = async (type, fields = {}) => {
    await ui.onmessage({ type, ...fields });
    await tick();
    return messages.at(-1);
  };
  // Simulate the two explicit panel decisions. message('export', ...) stays
  // available to exercise invalid, missing and stale confirmations.
  const confirmedExport = async (fields) => {
    if (!fields.approvedImages || fields.action === 'zip') return message('export', fields);
    const review = await message('review-upload', fields);
    if (review.type !== 'upload-review') return review;
    return message('export', { ...fields, reviewId: review.reviewId });
  };
  const last = (type) => messages.filter((m) => m.type === type).at(-1);
  const select = (...items) => {
    page.selection = items;
    events.selectionchange();
  };
  const open = async (root) => {
    page.selection = root ? [root] : [];
    await message('ready');
  };
  return {
    data,
    messages,
    uploads,
    calls,
    events,
    urls,
    service,
    ui,
    figma,
    page,
    message,
    confirmedExport,
    last,
    select,
    open,
  };
}
module.exports = { harness, layer, imageNode, tick };
