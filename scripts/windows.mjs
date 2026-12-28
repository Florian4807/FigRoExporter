import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { config } from './config.mjs';
import { archive, requirePlugin, sha256, title } from './archive.mjs';
const { unzipSync } = requirePlugin('fflate');
if (!config.local) throw Error('A hosted build has no desktop service.');
const version = '22.23.1';
const base = 'https://nodejs.org/dist/v' + version + '/';
const expected = 'f8d162c0641dcee512132f3bcf8a68169c7ecb852efd8e1a46c9fec5a0f469ed';
const licenseHash = 'c738ae413cf561f174e34f6961f8ca458aae2369a73640dda6234c629b98bcc4';
async function get(path, localFile, digest) {
  let bytes;
  if (process.platform === 'win32' && process.arch === 'x64' && process.versions.node === version) {
    try {
      bytes = await readFile(localFile);
      if (path === 'LICENSE') bytes = Buffer.from(bytes.toString().replace(/\r\n/g, '\n'));
    } catch {
      /* fetch the official file */
    }
  }
  if (!bytes || sha256(bytes) !== digest) {
    const response = await fetch(
      path === 'LICENSE'
        ? 'https://raw.githubusercontent.com/nodejs/node/v' + version + '/LICENSE'
        : base + path,
      { signal: AbortSignal.timeout(180000) },
    );
    if (!response.ok)
      throw Error('Could not fetch pinned runtime. Try Node ' + version + ' for Windows x64.');
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (sha256(bytes) !== digest) throw Error('Unexpected Node.js release checksum for ' + path);
  return bytes;
}
const files = unzipSync(await readFile('dist/' + title + '.zip'));
delete files['SHA256SUMS.txt'];
files['Connect/runtime/node.exe'] = await get('win-x64/node.exe', process.execPath, expected);
files['Connect/runtime/LICENSE.txt'] = await get(
  'LICENSE',
  join(dirname(process.execPath), 'LICENSE'),
  licenseHash,
);
files['Connect/Start FigRo.cmd'] = [
  '@echo off',
  'setlocal',
  'cd /d "%~dp0"',
  '".\\runtime\\node.exe" "FigRo Connect.cjs"',
  'if errorlevel 1 pause',
  '',
].join('\r\n');
delete files['Connect/Start FigRo.command'];
await archive(title + '-Windows', files);
