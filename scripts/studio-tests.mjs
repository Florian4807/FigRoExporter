import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const require = createRequire(new URL('../figma-plugin/package.json', import.meta.url));
const { unzipSync } = require('fflate');
const version = '0.11.2';
const hashes = {
  'linux-aarch64': '54cddb21812ef229769036b63ddd69ab1fecdc66f72ee1559f5c7874bf2ec33a',
  'linux-x86_64': '319d7ffaca3a0c18ce3bea918f05a9c4d92baec66b9dde4b497d528bdead6b7e',
  'macos-aarch64': '36f4fddf552d1f18d33dfde431085a57a849f4f76b400dcaeca4d81a95557593',
  'macos-x86_64': '6cc504d9910ec77f0c5b06bfe3d0a3bbf0d68220115eb8a84418ec0d0f71988a',
  'windows-aarch64': 'bf152ed4070405864abc5a92f36655ef6a2d4d92e36f32151869ec55fdb4553e',
  'windows-x86_64': '6d57c0becb358e5865abc60a5b8c442f4a48e3882439c6e7c39f24216b623790',
};
async function executable() {
  const binary = process.env.LUNE_BIN || 'lune';
  const current = spawnSync(binary, ['--version'], { encoding: 'utf8', windowsHide: true });
  if (current.stdout?.trim() === 'lune ' + version) return binary;
  const platform = { win32: 'windows', darwin: 'macos', linux: 'linux' }[process.platform];
  const target = platform + '-' + { arm64: 'aarch64', x64: 'x86_64' }[process.arch];
  if (!hashes[target]) throw Error('Install Lune ' + version + ' to run the Studio tests.');
  const name = 'lune-' + version + '-' + target + '.zip';
  const file = resolve('.tools', name);
  const execName = process.platform === 'win32' ? 'lune.exe' : 'lune';
  await mkdir('.tools', { recursive: true });
  let bytes;
  try {
    bytes = await readFile(file);
  } catch {
    console.log('Downloading pinned Lune ' + version + ' for local Studio tests.');
    const response = await fetch(
      'https://github.com/lune-org/lune/releases/download/v' + version + '/' + name,
      { signal: AbortSignal.timeout(90000) },
    );
    if (!response.ok) throw Error('Unable to download Lune. Install Lune ' + version + ' on PATH.');
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (createHash('sha256').update(bytes).digest('hex') !== hashes[target])
    throw Error('Lune archive checksum mismatch.');
  await writeFile(file, bytes);
  const program = resolve('.tools', execName);
  await writeFile(program, unzipSync(bytes)[execName], { mode: 0o755 });
  return program;
}
const lune = await executable();
function invoke(program, args) {
  const result = spawnSync(program, args, {
    env: { ...process.env, LUNE_BIN: lune },
    windowsHide: true,
    stdio: 'inherit',
    timeout: 90000,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
for (const script of [
  'reimport',
  'layouts',
  'styles',
  'diagnostics',
  'editing',
  'conversion',
  'world',
  'history',
  'dock',
])
  invoke(lune, ['run', 'roblox-plugin/tests/' + script + '.luau']);
invoke(process.execPath, ['tests/transfer.mjs']);
invoke(process.execPath, ['tests/artwork.mjs']);
invoke(lune, ['run', 'scripts/examples.luau']);
