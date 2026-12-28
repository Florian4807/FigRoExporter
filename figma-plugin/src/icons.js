const paths = {
  device: 'M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm15 5v4',
  frame: 'M5 3v18M19 3v18M3 6h18M3 18h18',
  layers: 'm12 3 10 5-10 5L2 8 12 3Zm-9 9 9 5 9-5M3 16l9 5 9-5',
  down: 'm6 9 6 6 6-6',
  right: 'm9 6 6 6-6 6',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  close: 'm6 6 12 12M18 6 6 18',
  add: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  check: 'm4 12 5 5L20 6',
  alert: 'm12 3 10 18H2L12 3Zm0 6v5m0 3v.2',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 1 0 0 20Zm0-11v5M12 7v.2',
  help: 'M12 22a10 10 0 1 0 0-20 10 10 0 1 0 0 20Zm-3-13a3 3 0 1 1 5 2.2c-1 .9-2 1-2 2.8m0 3v.1',
  image:
    'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm-2 12 5-5 5 5 3-3 5 5M15 8h1v1h-1z',
  list: 'M9 6h12M9 12h12M9 18h12M3 6l1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2',
  preview: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  hide: 'm3 3 18 18M4 9l-2 3s4 7 10 7l3-.4M9 5.5l3-.5c6 0 10 7 10 7l-3 4',
  inspect: 'm4 3 16 7-7 2-2 7L4 3Zm9 10 7 7',
  text: 'M4 7V4h16v3M12 4v16m-4 0h8',
  button: 'M17 12h2a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h3m3-3 8 7h-4l-2 4-2-11Z',
  search: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0Zm-2 4.5 6 6',
  fit: 'M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5',
  settings: 'M3 7h5m4 0h9M3 17h9m4 0h5M12 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm4 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  link: 'm10 13 4-4m-4-2 3-3a5 5 0 0 1 7 7l-3 3m-3 3-3 3a5 5 0 0 1-7-7l3-3',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2c0-3 3-5 8-5s8 2 8 5v2',
  group: 'M12 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM1 20c0-7 14-7 14 0m1-16c5 1 5 7 0 8m1 3c4 0 5 2 5 5',
  studio: 'm6 2 16 4-2 8-8-2-1 3 8 2-1 5-16-4 2-8 8 2 1-3-8-2 1-5Z',
  pin: 'm9 3 12 12-3 1-2 4-5-5-6 6m6-6-5-5 4-2z',
  copy: 'M9 9h11v12H9zM5 15H3V3h11v2',
  send: 'M21 3 2 10l8 4 4 8 7-19ZM10 14 21 3',
  file: 'M14 3H5v18h14V8l-5-5Zm0 0v5h5m-7 3v7m-3-3 3 3 3-3',
  zip: 'M12 3 3 7v10l9 4 9-4V7l-9-4ZM3 7l9 4 9-4m-9 4v10M7 5l9 4v4',
  reset: 'M3 10a9 9 0 1 1 1 7M3 4v6h6',
  switch: 'M3 8h17l-4-4m5 12H4l4 4',
  flag: 'M6 22V4c4-5 8 5 14 0v11c-6 5-10-5-14 0',
  shield: 'm12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Zm-4 9 3 3 5-5',
  sparkle: 'm11 4 2 6 6 2-6 2-2 6-2-6-6-2 6-2 2-6Zm8-2v6m-3-3h6',
  resize: 'M7 21 21 7M14 21l7-7',
};
export const icon = (key, size = 16) =>
  '<svg width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  (paths[key] || paths.frame) +
  '"/></svg>';
export function roleIcon(role) {
  return /Image/.test(role)
    ? 'image'
    : /Button/.test(role)
      ? 'button'
      : /Text/.test(role)
        ? 'text'
        : role === 'Ignored'
          ? 'hide'
          : role === 'Frame'
            ? 'frame'
            : 'layers';
}
