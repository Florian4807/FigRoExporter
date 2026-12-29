import { $, esc, icon, paired, send, state } from './panel-state';

export function diagnosticDialog({ show, settings, button, clipboard }) {
  let attempt = 0;
  function check() {
    show(
      'diagnosing',
      'Checking Connect',
      '<p>Requesting the service version and image settings. No account details or artwork are sent.</p>' +
        '<progress aria-label="Checking Connect"></progress>' +
        button('back-settings', 'Back to settings', 'soft'),
    );
    $('#back-settings').onclick = settings;
    send('diagnostics', { attempt: ++attempt });
  }
  function display(msg) {
    if (msg.attempt !== attempt || state.screen !== 'diagnosing') return;
    const local = state.config.local;
    const known = msg.result === 'ok' || msg.result === 'mismatch' || msg.result === 'incompatible';
    const statuses = {
      ok: ['Connect is reachable', 'The service and plugin versions match.'],
      mismatch: [
        'Versions differ',
        local
          ? 'Run Connect and both plugins from the same download.'
          : 'Check with your service administrator before uploading.',
      ],
      incompatible: [
        'Check your Connect version',
        'The service did not confirm all required image features.',
      ],
      refused: ['Connect declined the check', 'Wait a moment and try again.'],
      offline: [
        'No reply from Connect',
        local
          ? 'Start FigRo Connect on this computer, leave it running and check again.'
          : 'Check your connection and try again.',
      ],
    };
    const [title, info] = statuses[msg.result] || statuses.offline;
    const success = msg.result === 'ok';
    const rows = [
      ['Figma plugin', state.config.version],
      ['Edition', local ? 'Local' : 'Hosted'],
      [
        'Connect',
        known ? msg.version || 'Unknown version' : msg.result === 'refused' ? 'Check declined' : 'No reply',
      ],
      ['Roblox sign-in', typeof msg.signin === 'boolean' ? (msg.signin ? 'Enabled' : 'Off') : 'Unknown'],
      ['Image verification', msg.verify ? 'Available' : 'Unconfirmed'],
      ['PNG limit', msg.pngLimit ? Number((msg.pngLimit / 1048576).toFixed(3)) + ' MiB' : 'Unknown'],
      ['Pairing code session', paired() ? 'Active' : 'None'],
      [
        'Upload account',
        state.account ? (state.account.signedIn ? 'Signed in' : 'API key selected') : 'None',
      ],
      ['Saved account storage', state.readable ? 'Readable' : 'Unavailable'],
    ];
    show(
      'diagnostics',
      'Connection check',
      '<div class="row hint ' +
        (success ? 'good' : 'warning') +
        '">' +
        icon(success ? 'check' : 'alert', 18) +
        '<div><b>' +
        title +
        '</b><br>' +
        info +
        '</div></div>' +
        '<dl id="service-details">' +
        rows.map(([label, value]) => '<dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd>').join('') +
        '</dl>' +
        '<small>' +
        (success
          ? 'This check does not contact Roblox or Studio. Upload permissions are checked on export.'
          : 'Copy layouts and download ZIPs while offline. This check does not contact Roblox or Studio.') +
        '</small>' +
        '<div class="row">' +
        button('check-again', 'Check again', 'soft') +
        button('copy-status', 'Copy for support', 'soft') +
        '</div>' +
        '<div id="copy-result" hidden><small role="status"></small><textarea aria-label="Support details" readonly></textarea></div>' +
        '<button id="back-settings" class="link">Back to settings</button>',
    );
    $('#back-settings').onclick = settings;
    $('#check-again').onclick = check;
    $('#copy-status').onclick = () => {
      const feedback = $('#copy-result');
      const area = feedback.querySelector('textarea');
      area.value = ['FigRo connection check', title, ...rows.map((row) => row.join(' · '))].join('\n');
      feedback.hidden = area.hidden = false;
      const copied = clipboard(area);
      feedback.querySelector('small').textContent = copied
        ? 'Copied the status above. No IDs, keys or artwork included.'
        : 'Press Ctrl+C or ⌘C to copy the selected details.';
      if (copied) {
        area.hidden = true;
        $('#copy-status').focus();
      }
      feedback.scrollIntoView({ block: 'nearest' });
    };
  }
  return { check, display };
}
