import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { supportedNode, windowsConnect, macConnect } from '../scripts/launchers.mjs';

test('the desktop runtime check includes the minimum Node release and later majors', () => {
  for (const version of ['16.17.0', '20.19.0', '22.9.0', '22.13.99']) assert(!supportedNode(version));
  for (const version of ['22.14.0', '22.23.1', '23.0.0', '24.0.1']) assert(supportedNode(version));
});

test('the launcher handles an incomplete ZIP, spaces and a missing or incompatible runtime', async (t) => {
  const windows = process.platform === 'win32';
  const dir = await mkdtemp(join(tmpdir(), 'FigRo & Tests (v1)! '));
  t.after(async () => rm(dir, { recursive: true, force: true }));
  const entry = windows ? 'Start FigRo.cmd' : 'Start FigRo.command';
  const target = join(dir, entry);
  await writeFile(target, windows ? windowsConnect() : macConnect());
  const run = (extra = {}) => {
    const proc = spawnSync(
      windows ? process.env.ComSpec : '/bin/sh',
      windows ? ['/d', '/c', entry] : [entry],
      {
        cwd: dir,
        windowsHide: true,
        input: '\r\n',
        encoding: 'utf8',
        timeout: 20000,
        env: {
          ...(windows ? { SystemRoot: process.env.SystemRoot } : {}),
          PATH: dirname(process.execPath) + (windows ? '' : ':/bin:/usr/bin'),
          NODE_OPTIONS: '--figro-invalid-inherited-option',
          ...extra,
        },
      },
    );
    assert.ifError(proc.error);
    return { code: proc.status, text: proc.stdout + proc.stderr };
  };
  const missing = run();
  assert.equal(missing.code, 1);
  assert.match(missing.text, /Extract the entire ZIP/);
  const stub = join(dir, 'FigRo Connect.cjs');
  await writeFile(stub, "console.log('Started ' + process.argv[2]);");
  const start = run();
  assert.equal(start.code, 0, start.text);
  assert.match(start.text, /Started --interactive/);
  await writeFile(stub, 'process.exitCode=7');
  assert.equal(run().code, 7);
  if (windows) {
    const noNode = run({ PATH: process.env.SystemRoot });
    assert.equal(noNode.code, 1);
    assert.match(noNode.text, /Node.js 22.14/);
    await writeFile(target, windowsConnect({ runtimeBytes: 100 }));
    const bundled = run();
    assert.equal(bundled.code, 1);
    assert.match(bundled.text, /included runtime/);
    await mkdir(join(dir, 'runtime'));
    await writeFile(join(dir, 'runtime', 'node.exe'), '');
    const broken = run();
    assert.equal(broken.code, 1);
    assert.match(broken.text, /included runtime/);
  }
});
