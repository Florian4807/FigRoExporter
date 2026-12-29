// Check the runtime before it parses the service bundle. Keep this snippet
// compatible with older Node releases so people see a next step on failure.
export function supportedNode(version) {
  const [major, minor] = version.split('.').map(Number);
  return major > 22 || (major === 22 && minor >= 14);
}
const probe =
  'process.exit((' + supportedNode.toString().replace(/\s+/g, ' ') + ')(process.versions.node) ? 0 : 1)';
const portableHelp = 'Connect needs Node.js 22.14 or newer. Install it from nodejs.org';
const missing = 'Cannot find FigRo Connect.cjs. Extract the entire ZIP and try again.';

export function windowsConnect({ runtimeBytes } = {}) {
  const bundled = runtimeBytes !== undefined;
  if (bundled && !(Number.isSafeInteger(runtimeBytes) && runtimeBytes > 0))
    throw Error('Invalid bundled runtime size.');
  const runtime = bundled
    ? [
        'set "FIGRO_NODE=.\\runtime\\node.exe"',
        'if not exist "%FIGRO_NODE%" goto :runtime',
        'for %%R in ("%FIGRO_NODE%") do if not "%%~zR"=="' + runtimeBytes + '" goto :runtime',
      ]
    : [
        'set "FIGRO_NODE="',
        'for %%N in (node.exe) do set "FIGRO_NODE=%%~$PATH:N"',
        'if not defined FIGRO_NODE goto :runtime',
      ];
  return [
    '@echo off',
    'setlocal EnableExtensions DisableDelayedExpansion',
    'pushd "%~dp0" || goto :folder',
    'set "NODE_OPTIONS="',
    'set "NODE_PATH="',
    'if not exist "FigRo Connect.cjs" goto :missing',
    ...runtime,
    '"%FIGRO_NODE%" -e "' + probe + '" >nul 2>&1',
    'if errorlevel 1 goto :runtime',
    '"%FIGRO_NODE%" "FigRo Connect.cjs" --interactive',
    'set "status=%errorlevel%"',
    'popd',
    'if not "%status%"=="0" pause',
    'exit /b %status%',
    ':runtime',
    'echo ' +
      (bundled
        ? 'The included runtime is missing or incompatible. Extract a fresh Windows x64 ZIP.'
        : portableHelp + ' or use the Windows x64 bundle.'),
    'goto :failed',
    ':missing',
    'echo ' + missing,
    ':failed',
    'popd',
    'pause',
    'exit /b 1',
    ':folder',
    'echo Cannot open the Connect folder. Extract the entire ZIP to a local folder.',
    'pause',
    'exit /b 1',
    '',
  ].join('\r\n');
}

export function macConnect() {
  return [
    '#!/bin/sh',
    'cd "$(dirname "$0")" || exit 1',
    'unset NODE_OPTIONS NODE_PATH',
    'export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"',
    '[ -f "FigRo Connect.cjs" ] || { echo "' + missing + '"; exit 1; }',
    'node -e "' + probe + '" >/dev/null 2>&1 || { echo "' + portableHelp + '."; exit 1; }',
    'exec node "FigRo Connect.cjs" --interactive',
    '',
  ].join('\n');
}
