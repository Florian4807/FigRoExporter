import { readFile } from 'node:fs/promises';
import { sampleReview } from './sample-review.mjs';
import { config } from './config.mjs';
import { archive, read, requirePlugin, runtimeFolder, title } from './archive.mjs';
if (!config.local) await import('./check-hosted.mjs');
const { build } = requirePlugin('esbuild');
async function service(entry, format) {
  const out = await build({
    entryPoints: [entry],
    write: false,
    bundle: true,
    target: 'node22',
    platform: 'node',
    format,
    plugins: [
      {
        name: 'public-deployment',
        setup(builder) {
          builder.onLoad({ filter: /scripts[\\/]config\.mjs$/ }, () => ({
            contents: 'export const config = ' + JSON.stringify(config) + ';',
            loader: 'js',
          }));
        },
      },
    ],
  });
  return out.outputFiles[0].text;
}

const userFiles = {};
for (const file of ['manifest.json', 'code.js', 'ui.html'])
  userFiles['Figma/' + file] = await read('figma-plugin/' + file);
userFiles['Studio/FigRoImporter.lua'] = await read('roblox-plugin/FigRoImporter.lua');
const manifest = JSON.parse(userFiles['Figma/manifest.json']);
if (
  manifest.id !== config.figmaId ||
  !userFiles['Studio/FigRoImporter.lua'].includes('local CONNECT = "' + config.origin + '"') ||
  !userFiles['Figma/code.js'].includes(config.origin)
)
  throw Error('The plugins were built with different settings. Rebuild before packaging.');
for (const name of ['Item shop', 'Item shop v2', 'Daily quests', 'Level up', 'Level up v2']) {
  const path = name + '.figro.json';
  userFiles['Examples/' + path] = await read('samples/layouts/' + path);
}
for (const name of ['Item shop', 'Daily quests', 'Level up'])
  userFiles['Examples/' + name + '.rbxl'] = await readFile('dist/generated/' + name + '.rbxl');
userFiles['Examples/Item shop review.html'] = await sampleReview();
userFiles['Examples/Quest badges.figro.zip'] = await readFile('samples/layouts/Quest badges.figro.zip');
for (const name of ['shop', 'quests', 'shop-touch', 'updated', 'selected', 'level', 'gold'])
  userFiles['Examples/' + name + '.jpg'] = await readFile('docs/images/studio-' + name + '.jpg');
for (const name of [
  'figma-panel',
  'figma-level',
  'studio-review',
  'studio-conflict',
  'studio-images',
  'studio-preview',
  'studio-class',
  'studio-kept',
])
  userFiles['Examples/' + name + '.png'] = await readFile('docs/images/' + name + '.png');
userFiles['START HERE.html'] = (await read('docs/start.html'))
  .replaceAll('{{version}}', config.version)
  .replaceAll('{{origin}}', config.origin)
  .replace(
    '<!-- transfer -->',
    config.local
      ? 'Start <b>Connect / Start FigRo.cmd</b> on Windows or <b>Start FigRo.command</b> on macOS. Keep the window open during pairing and uploads. The lightweight package needs Node.js 22.14 or newer. The Windows bundle includes it.'
      : 'Both plugins are configured for the hosted service at <b>' + config.origin + '</b>.',
  );
userFiles['Privacy.txt'] = await read('PRIVACY.md');
userFiles['Updates.txt'] = await read('REIMPORT.md');
let licenses = '';
const included = new Set();
for (const name of [
  'fflate',
  '@stablelib/sha256',
  '@stablelib/binary',
  '@stablelib/hash',
  '@stablelib/int',
  '@stablelib/wipe',
]) {
  const base = 'figma-plugin/node_modules/' + name + '/';
  const pkg = JSON.parse(await read(base + 'package.json'));
  const license = await read(base + 'LICENSE');
  licenses += name + ' ' + pkg.version + '\n';
  if (!included.has(license)) {
    licenses += license + '\n';
    included.add(license);
  } else licenses += 'Same license as above.\n\n';
}
userFiles['Third-party notices.txt'] = licenses;
const server = await service('backend/server.mjs', 'cjs');
if (config.local) {
  userFiles['Connect/FigRo Connect.cjs'] = server;
  userFiles['Connect/Start FigRo.cmd'] = [
    '@echo off',
    'setlocal',
    'cd /d "%~dp0"',
    'where node >nul 2>&1',
    'if errorlevel 1 (',
    '  echo Install Node.js 22.14 or newer from nodejs.org, or use the Windows bundle.',
    '  pause',
    '  exit /b 1',
    ')',
    'node "FigRo Connect.cjs"',
    'if errorlevel 1 pause',
    '',
  ].join('\r\n');
  userFiles['Connect/Start FigRo.command'] = [
    '#!/bin/sh',
    'cd "$(dirname "$0")" || exit 1',
    'export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"',
    'command -v node >/dev/null || { echo "Install Node.js 22.14 or newer from nodejs.org."; exit 1; }',
    'exec node "FigRo Connect.cjs"',
    '',
  ].join('\n');
} else {
  const functions = {
    'api/index.mjs': await service('backend/api/index.mjs', 'esm'),
    'vercel.json': await read('backend/vercel.json'),
    'index.html': await read('backend/index.html'),
    'package.json': await read('backend/package.json'),
  };
  await archive(title + '-service', functions);
}
await archive(runtimeFolder, userFiles);
