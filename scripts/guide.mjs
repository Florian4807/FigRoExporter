import { read } from './archive.mjs';
import { config } from './config.mjs';

const windowsSetup =
  '<ol><li>Run Roblox Studio once, then close it.</li>' +
  '<li>Open <b>Set up FigRo for Studio.cmd</b> in the extracted folder. Check the version and destination.</li>' +
  '<li>Press <b>I</b>, then Enter. If the installed version already matches, press Enter to exit.</li>' +
  '<li>Restart Studio. Open a blank place and choose <b>Plugins → FigRo</b>.</li></ol>' +
  '<details id="restore"><summary>Restore or remove an installation</summary>' +
  '<p>Close Studio and open setup again. Choose <b>R</b> to restore a matching backup. Type <b>REMOVE</b> to move this version to backups.</p>' +
  '<p>For manual recovery, copy the desired .bak file from <code>%LOCALAPPDATA%\\FigRo\\Studio backups</code> to the Plugins folder as <code>FigRoImporter.lua</code>. Keep one active copy.</p></details>';

export async function guide({ windows = false } = {}) {
  if (windows && !config.local) throw Error('The Windows installer requires a local package.');
  const service = !config.local
    ? 'Both plugins use the hosted service at <b>' + config.origin + '</b>.'
    : (windows
        ? 'Open <b>Connect/Start FigRo.cmd</b>. The Windows bundle includes the runtime.'
        : 'Install Node.js 22.14 or newer. Open <b>Connect/Start FigRo.cmd</b> on Windows or <b>Connect/Start FigRo.command</b> on macOS.') +
      ' Keep the window open on the same computer during pairing and uploads. After the transfer, type Q and press Enter to stop Connect.';
  const template = await read('docs/start.html');
  const setup = '<details id="manual-setup" open>';
  for (const marker of ['<!-- transfer -->', '<!-- studio-setup -->', setup]) {
    if (template.split(marker).length !== 2) throw Error('Check setup guide template for ' + marker);
  }
  return template
    .replaceAll('{{version}}', config.version)
    .replaceAll('{{origin}}', config.origin)
    .replace('<!-- transfer -->', service)
    .replace('<!-- studio-setup -->', windows ? windowsSetup : '')
    .replace(setup, windows ? '<details id="manual-setup">' : setup);
}
