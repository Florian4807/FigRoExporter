// Offline setup for the Windows download. No administrator rights, network,
// registration or background service. Only one named Studio file is managed.
import { createHash, randomUUID } from 'node:crypto';
import { isAbsolute, join } from 'node:path';
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createInterface } from 'node:readline/promises';

const fileName = 'FigRoImporter.lua';
const noFile = 'none';
const sha = (data) => createHash('sha256').update(data).digest('hex');
const version = (data) =>
  data
    .subarray(0, 180)
    .toString()
    .match(/^-- FigRo ([0-9][0-9a-z.-]{0,40}) \|/)?.[1] || 'unversioned copy';
const info = (path) => lstatSync(path, { throwIfNoEntry: false });
const backupName = /^(\d{13})-(none|[a-f0-9]{64})-([a-f0-9]{64})\.bak$/;
class SetupError extends Error {}
function requireState(condition, message) {
  if (!condition) throw new SetupError(message);
}
function folder(path, create = false) {
  const stat = info(path);
  if (stat) {
    requireState(
      stat.isDirectory() && !stat.isSymbolicLink(),
      'A setup folder is linked or blocked. Use manual setup instead.',
    );
  } else if (create) mkdirSync(path);
  return !!stat || create;
}
function copyAt(path) {
  const stat = info(path);
  if (!stat) return { hash: noFile, label: 'not installed' };
  requireState(
    stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1 && stat.size <= 32 * 1024 * 1024,
    'A setup file is linked, too large or blocked. Check the Plugins folder manually.',
  );
  const bytes = readFileSync(path);
  return { hash: sha(bytes), label: version(bytes), bytes };
}
function locations(local, create = false) {
  requireState(local && isAbsolute(local), 'Cannot locate your Windows profile. Use manual setup.');
  const roblox = join(local, 'Roblox');
  requireState(folder(roblox), 'Run Roblox Studio once, then try again.');
  const plugins = join(roblox, 'Plugins');
  if (folder(plugins, create)) {
    const duplicate = readdirSync(plugins).some(
      (name) =>
        name.toLowerCase() !== fileName.toLowerCase() &&
        /^figro(?:importer)?(?:[ _.-].*)?\.(?:lua|luau|rbxm|rbxmx)$/i.test(name),
    );
    requireState(
      !duplicate,
      'Another FigRo plugin is in your Plugins folder. Move that copy outside the folder first.',
    );
  }
  const app = join(local, 'FigRo');
  const backups = join(app, 'Studio backups');
  const history =
    folder(app, create) && folder(backups, create)
      ? readdirSync(backups)
          .filter((name) => backupName.test(name))
          .sort()
          .reverse()
      : [];
  return { target: join(plugins, fileName), backups, history };
}
function previousCopy(paths, hash) {
  // A rollback is offered only for the exact bytes we replaced the backup with.
  const name = paths.history.find((name) => name.match(backupName)[2] === hash);
  if (!name) return null;
  const file = join(paths.backups, name);
  const copy = copyAt(file);
  if (copy.hash !== name.match(backupName)[3]) return { damaged: true };
  return { ...copy, file };
}

export function inspectSetup(local, source, expectedHash) {
  const incoming = copyAt(source);
  requireState(
    incoming.bytes && incoming.hash === expectedHash,
    'The importer is missing or has changed. Extract a fresh Windows ZIP.',
  );
  const paths = locations(local);
  const current = copyAt(paths.target);
  const previous = previousCopy(paths, current.hash);
  return { incoming, current, previous, paths };
}

export function applySetup(local, source, expectedHash, review, choice) {
  const { current, incoming, previous } = inspectSetup(local, source, expectedHash);
  const restore = choice === 'r';
  const remove = choice === 'remove';
  const changed = 'The installed file or backup changed during setup. Reopen setup and review it again.';
  requireState(current.hash === review.current.hash, changed);
  if (restore) requireState(previous?.bytes && previous.hash === review.previous?.hash, changed);
  else if (remove)
    requireState(current.hash === incoming.hash, 'Remove is only available for the matching package.');
  else requireState(choice === 'i' && current.hash !== incoming.hash, 'No installation selected.');
  const next = remove ? { hash: noFile } : restore ? previous : incoming;
  const { target, backups, history } = locations(local, true);
  const stamp = Math.max(Date.now(), Number(history[0]?.slice(0, 13) || 0) + 1);
  const backup = join(backups, stamp + '-' + next.hash + '-' + current.hash + '.bak');
  requireState(!info(backup), 'A backup already exists. Try setup again.');
  if (remove) {
    // Moving the installed file out of Plugins doubles as its recovery copy.
    requireState(copyAt(target).hash === current.hash, changed);
    renameSync(target, backup);
    requireState(copyAt(backup).hash === current.hash, 'Check the moved file in Studio backups.');
    return;
  }
  // Keep partial writes outside Plugins. A failed replacement leaves the
  // existing importer in place and never causes two copies to load in Studio.
  const stage = join(backups, 'pending-' + randomUUID() + '.part');
  writeFileSync(stage, next.bytes, { flag: 'wx', flush: true });
  try {
    requireState(copyAt(stage).hash === next.hash, 'Could not verify the staged importer.');
    if (current.bytes) {
      writeFileSync(backup, current.bytes, { flag: 'wx', flush: true });
      requireState(copyAt(backup).hash === current.hash, 'Could not verify the backup.');
    }
    requireState(copyAt(target).hash === current.hash, changed);
    renameSync(stage, target);
  } finally {
    if (info(stage)) unlinkSync(stage);
  }
  requireState(
    copyAt(target).hash === next.hash,
    'Verify the Plugins folder and your recovery copy before restarting Studio.',
  );
}

// The release script appends a call with this build's expected importer hash.
export async function runSetup(expectedHash) {
  const local = process.env.LOCALAPPDATA;
  const source = join(import.meta.dirname, fileName);
  const log = (msg = '') => console.log(msg);
  try {
    requireState(process.platform === 'win32', 'Use the manual setup instructions on this system.');
    const review = inspectSetup(local, source, expectedHash);
    const { current, incoming, previous, paths } = review;
    const same = current.hash === incoming.hash;
    log('FigRo for Roblox Studio  |  Windows setup');
    log();
    log('  Package      ' + incoming.label);
    log('  Installed    ' + current.label + (same ? ' (matches this package)' : ''));
    log('  Destination  ' + paths.target);
    log('  Backups      ' + paths.backups);
    log();
    log('Only FigRoImporter.lua will change in Studio. Close Studio or restart it afterward.');
    if (current.bytes) log('Setup saves a verified copy outside Plugins before replacing your file.');
    log();
    if (!same)
      log('  I       Install ' + incoming.label + (current.bytes ? ' and back up the installed copy' : ''));
    if (previous?.bytes) log('  R       Restore ' + previous.label + ' from the last matching backup');
    if (previous?.damaged) log('  The last matching backup failed verification. Restore is unavailable.');
    if (same) log('  REMOVE  Move this importer to backups');
    log('  Enter   Exit without changes');
    log();
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    let choice;
    try {
      choice = (await rl.question('Type a choice and press Enter > ')).trim().toLowerCase();
    } finally {
      rl.close();
    }
    if (!(
      (choice === 'i' && !same) ||
      (choice === 'r' && previous?.bytes) ||
      (choice === 'remove' && same)
    )) {
      log('No changes made.');
      return;
    }
    applySetup(local, source, expectedHash, review, choice);
    log();
    if (choice === 'remove')
      log('Removed FigRo. Run setup again and choose R to restore it. Restart Studio.');
    else {
      log(
        (choice === 'r' ? 'Restored ' + previous.label : 'Installed ' + incoming.label) +
          ' and verified the file.',
      );
      if (choice === 'i' || previous.hash === incoming.hash) {
        log('Open a place in Studio, then choose Plugins > FigRo. Restart Studio if it was open.');
        log('To try a screen, click Item shop in FigRo, then Preview.');
        log('For Figma desktop, import Figma\\manifest.json from this package.');
      } else log('Restart Studio. Use the matching Figma plugin for the version you restored.');
      if (current.bytes) log('To switch back, run this setup again and choose R.');
    }
  } catch (error) {
    const message =
      error instanceof SetupError
        ? error.message
        : 'Setup could not finish. Check folder permissions, close Studio and try again.';
    console.error(message);
    console.error('See START HERE.html for manual installation and recovery.');
    process.exitCode = 1;
  }
}
