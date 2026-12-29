import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve, dirname, sep } from 'node:path';
import { config } from './config.mjs';
import { checkFile } from './credentials.mjs';

export const requirePlugin = createRequire(new URL('../figma-plugin/package.json', import.meta.url));
const { zipSync, unzipSync } = requirePlugin('fflate');
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const title = 'FigRo-' + config.version;
export const runtimeFolder = title + (config.local ? '' : '-hosted');
export const read = async (name) => (await readFile(name, 'utf8')).replace(/\r\n/g, '\n');
export const bytes = (val) => (typeof val === 'string' ? Buffer.from(val, 'utf8') : val);
const prohibited =
  /(?:^|\/)(?:\.env[^/]*|\.git|node_modules|reference-project[^/]*|\.vercel|key\.md|.*\.(?:map|pem|key|log))($|\/)/i;
const badText =
  /[A-Za-z]:[\\/]Users[\\/]|\/Users\/|\/home\/\w+\/|\.workers\.dev|figroexporter-tawny|BEGIN (?:RSA |EC )?PRIVATE KEY|ghp_[A-Za-z0-9]{32}/i;

export async function archive(name, files) {
  if (!/^FigRo-[0-9a-z.-]+$/i.test(name)) throw Error('Invalid release filename.');
  const root = resolve('dist', name);
  const bundle = {},
    manifest = [];
  for (const [path, content] of Object.entries(files).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (
      path.includes('\\') ||
      path.includes('..') ||
      prohibited.test(path) ||
      !resolve(root, path).startsWith(root + sep)
    )
      throw Error('Unsafe release path ' + path);
    const data = bytes(content);
    if (!path.endsWith('.exe')) checkFile(path, data);
    if (path.endsWith('.zip')) {
      for (const [inner, contents] of Object.entries(unzipSync(data))) checkFile(inner, contents);
    }
    if (!/\.(png|jpg|exe|rbxl|rbxm)$/.test(path)) {
      const text = Buffer.from(data).toString('utf8');
      if (badText.test(text)) throw Error('Personal or legacy data in ' + path);
      for (const variable of ['ROBLOX_CLIENT_SECRET', 'UPSTASH_REDIS_REST_TOKEN', 'ROBLOX_API_KEY']) {
        const secret = process.env[variable];
        if (secret && secret.length >= 8 && text.includes(secret))
          throw Error('A runtime secret reached ' + path);
      }
    }
    const file = resolve(root, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, data);
    const unix = path.endsWith('.command');
    bundle[path] = [
      data,
      {
        mtime: new Date(2025, 0, 1),
        os: 3,
        attrs: (unix ? 0o100755 : 0o100644) << 16,
        level: path.endsWith('.jpg') ? 0 : 6,
      },
    ];
    manifest.push(sha256(data) + '  ' + path);
  }
  bundle['SHA256SUMS.txt'] = [Buffer.from(manifest.join('\n') + '\n'), { mtime: new Date(2025, 0, 1) }];
  await writeFile(resolve(root, 'SHA256SUMS.txt'), bundle['SHA256SUMS.txt'][0]);
  const zip = zipSync(bundle);
  const verified = unzipSync(zip);
  for (const [path, [expected]] of Object.entries(bundle)) {
    if (!verified[path] || sha256(expected) !== sha256(verified[path]))
      throw Error('Corrupt archive entry ' + path);
  }
  const target = 'dist/' + name + '.zip';
  await writeFile(target, zip);
  await writeFile(target + '.sha256', sha256(zip) + '  ' + name + '.zip\n');
  console.log(
    target + ' · ' + Object.keys(bundle).length + ' verified files · ' + Math.ceil(zip.length / 1024) + ' KB',
  );
}
