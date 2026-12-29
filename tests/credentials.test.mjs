import test from 'node:test';
import assert from 'node:assert/strict';
import { checkFile } from '../scripts/credentials.mjs';

test('rejects credentials in plain text and encoded wrappers without logging the match', () => {
  const encode = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');
  const fake = [encode({ type: 'test' }), encode({ example: 'a'.repeat(45) }), 'b'.repeat(72)].join('.');
  for (const value of [
    'RBX-' + 'a'.repeat(38),
    'ghp_' + 'x'.repeat(40),
    'ROBLOX_API_KEY=' + 'c'.repeat(60),
    fake,
    Buffer.from('xx/' + fake).toString('base64'),
    Buffer.from('xx/' + fake).toString('base64url'),
  ]) {
    assert.throws(() => checkFile('ui.js', Buffer.from('const literal = "' + value + '"')), {
      message: 'Possible credential',
    });
  }
  for (const file of ['key.md', 'config/.env.development', 'backend/.dev.vars', 'local.pfx']) {
    assert.throws(() => checkFile(file, ''), /Private configuration/);
  }
  checkFile('backend/.env.example', 'ROBLOX_CLIENT_SECRET=\n');
  checkFile('manifest.json', 'x'.repeat(1000));
});
