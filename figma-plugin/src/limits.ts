import { config } from './connect';

// Studio accepts larger layout files than Connect. Count UTF-8 without relying
// on a browser TextEncoder in the Figma sandbox.
export function utf8Length(text: string) {
  let size = 0;
  for (let i = 0; i < text.length; i++) {
    const n = text.charCodeAt(i);
    if (n < 128) size++;
    else if (n < 2048) size += 2;
    else if (n >= 0xd800 && n <= 0xdbff && (text.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      size += 4;
      i++;
    } else size += 3;
  }
  return size;
}

const maxFileBytes = 16 * 1024 * 1024;
const imageField = ',"assetId":"rbxassetid://'.length + 20 + 1;

export class LayoutLimit extends Error {
  constructor(
    readonly fallback: 'file' | 'split',
    detail: string,
  ) {
    super(detail);
  }
}

export function checkSize(json: string, sending: boolean, images = 0) {
  // Reserve the longest accepted decimal asset ID on every rendered layer.
  // No uploads should start for a layout that cannot reach its destination.
  const max = utf8Length(json) + images * imageField;
  if (max > maxFileBytes)
    throw new LayoutLimit(
      'split',
      'The layout may exceed Studio’s 16 MiB file limit. Select a smaller frame or split this screen into parts.',
    );
  if (sending && max > config.maxLayoutBytes)
    throw new LayoutLimit(
      'file',
      'This layout may exceed the direct transfer limit. Save a layout file and open it in Studio. No images have been uploaded for this attempt.',
    );
}
