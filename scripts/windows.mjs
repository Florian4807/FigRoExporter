import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { windowsConnect } from './launchers.mjs';
import { guide } from './guide.mjs';
import { config } from './config.mjs';
import { archive, read, requirePlugin, sha256, title } from './archive.mjs';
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
const runtimeBytes = files['Connect/runtime/node.exe'].byteLength;
files['Connect/Start FigRo.cmd'] = windowsConnect({ runtimeBytes });
delete files['Connect/Start FigRo.command'];
files['Studio/Setup.mjs'] =
  (await read('scripts/studio-setup.mjs')) +
  "\nawait runSetup('" +
  sha256(files['Studio/FigRoImporter.lua']) +
  "');\n";
files['Set up FigRo for Studio.cmd'] = [
  '@echo off',
  'setlocal EnableExtensions DisableDelayedExpansion',
  'pushd "%~dp0" || exit /b 1',
  'set "NODE_OPTIONS="',
  'set "NODE_PATH="',
  'if not exist "Studio\\Setup.mjs" goto :missing',
  'if not exist "Connect\\runtime\\node.exe" goto :missing',
  'for %%R in ("Connect\\runtime\\node.exe") do if not "%%~zR"=="' + runtimeBytes + '" goto :missing',
  '"Connect\\runtime\\node.exe" "Studio\\Setup.mjs"',
  'set "status=%errorlevel%"',
  'echo(',
  'pause',
  'popd',
  'exit /b %status%',
  ':missing',
  'echo Extract the whole Windows ZIP first. See START HERE.html for manual setup.',
  'pause',
  'popd',
  'exit /b 1',
  '',
].join('\r\n');
files['START HERE.html'] = await guide({ windows: true });
await archive(title + '-Windows', files);
