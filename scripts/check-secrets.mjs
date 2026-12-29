import { execFileSync } from 'node:child_process';
import { checkFile } from './credentials.mjs';

// Read the Git index rather than the worktree. A subsequent edit can hide
// a secret that is still staged. CI checks the same snapshot after checkout.
function git(args, input) {
  return execFileSync('git', args, { input, maxBuffer: 96 * 1024 * 1024, windowsHide: true });
}

const entries = git(['ls-files', '--stage', '-z'])
  .toString()
  .split('\0')
  .filter(Boolean)
  .map((entry) => {
    const tab = entry.indexOf('\t');
    const [mode, id, stage] = entry.slice(0, tab).split(' ');
    if (stage !== '0' || mode === '160000')
      throw Error('Review unmerged files or submodules before release.');
    return { id, path: entry.slice(tab + 1) };
  });
if (!entries.length) throw Error('Empty Git index.');
const data = git(['cat-file', '--batch'], entries.map((e) => e.id + '\n').join(''));
let cursor = 0;
for (const { id, path } of entries) {
  const eol = data.indexOf(10, cursor);
  const [hash, type, size] = data.toString('ascii', cursor, eol).split(' ');
  if (hash !== id || type !== 'blob' || !/^\d+$/.test(size)) throw Error('Unable to verify staged file.');
  const start = eol + 1;
  cursor = start + Number(size) + 1;
  if (data[cursor - 1] !== 10) throw Error('Incomplete staged file.');
  try {
    checkFile(path, data.subarray(start, cursor - 1));
  } catch (error) {
    const safe = path.replace(/[^a-zA-Z0-9 _./-]/g, '?').replace(/[\w+-]{28,}/g, '[redacted]');
    console.error(error.message + ' in ' + safe + '. Inspect locally before committing.');
    process.exitCode = 1;
  }
}
if (!process.exitCode) console.log('Checked ' + entries.length + ' indexed files for credential patterns.');
