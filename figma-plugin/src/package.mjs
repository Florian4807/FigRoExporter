import { strToU8, zipSync } from 'fflate';

// FigRo ZIP extra field. Its little-endian ID spells FR, followed by
// a version byte and a 40 × 40 RGBA thumbnail. Unzipping still yields
// exactly the layout and the original PNGs, with the same file hashes.
const PREVIEW_FIELD = 0x5246;
const SIDE = 40;
const MAX_PREVIEWS = 128;

async function preview(bytes) {
  if (bytes.length < 24 || bytes[0] !== 137 || bytes[1] !== 80) return;
  const image = new Image();
  const src = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
  let timer;
  try {
    image.src = src;
    const loaded = await Promise.race([
      image.decode().then(() => true),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(false), 1500);
      }),
    ]);
    if (!loaded || !image.naturalWidth || !image.naturalHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIDE;
    const ctx = canvas.getContext('2d');
    const scale = SIDE / Math.max(image.naturalWidth, image.naturalHeight);
    const w = Math.max(1, Math.round(image.naturalWidth * scale));
    const h = Math.max(1, Math.round(image.naturalHeight * scale));
    ctx.drawImage(image, Math.floor((SIDE - w) / 2), Math.floor((SIDE - h) / 2), w, h);
    const payload = new Uint8Array(1 + SIDE * SIDE * 4);
    payload[0] = 1;
    payload.set(ctx.getImageData(0, 0, SIDE, SIDE).data, 1);
    return payload;
  } finally {
    clearTimeout(timer);
    URL.revokeObjectURL(src);
  }
}

export async function makePackage(fileName, json, images) {
  const contents = { [fileName + '.json']: strToU8(json) };
  const entries = Object.entries(images);
  const until = Date.now() + 4000;
  for (let i = 0; i < entries.length; i++) {
    const [name, source] = entries[i];
    const bytes = source instanceof Uint8Array ? source : new Uint8Array(source);
    // Preview support is optional. A slow or unavailable canvas must
    // never prevent a designer from retrieving the original artwork.
    const thumb =
      i < MAX_PREVIEWS && Date.now() < until ? await preview(bytes).catch(() => undefined) : undefined;
    contents['images/' + name] = thumb ? [bytes, { extra: { [PREVIEW_FIELD]: thumb } }] : bytes;
  }
  return zipSync(contents, { level: 0 });
}
