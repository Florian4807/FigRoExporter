// The Figma starter frames, Studio examples and offline fixtures share one drawing.
function rgb(hex) {
  const n = parseInt(hex, 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
}
function paints(hex) {
  if (!hex) return [];
  if (typeof hex === 'string') return [{ type: 'SOLID', color: rgb(hex) }];
  return [
    {
      type: 'GRADIENT_LINEAR',
      gradientTransform: [
        [0, 1, 0],
        [-1, 0, 1],
      ],
      gradientStops: hex.map((v, i) => ({ position: i / (hex.length - 1), color: { ...rgb(v), a: 1 } })),
    },
  ];
}
function rect(name, x, y, width, height, color, r = 0, children = [], role = 'Frame') {
  return {
    name,
    x,
    y,
    width,
    height,
    type: 'FRAME',
    robloxClass: role,
    cornerRadius: r,
    fills: paints(color),
    children,
  };
}
function label(name, text, x, y, w, h, size, ink = 'FFFFFF', align = 'CENTER', style = 'Bold') {
  return {
    name,
    characters: text,
    x,
    y,
    width: w,
    height: h,
    fontSize: size,
    fontName: { family: 'Inter', style },
    textAlignHorizontal: align,
    textAlignVertical: 'CENTER',
    textColor: paints(ink),
    textScaled: true,
    type: 'TEXT',
    robloxClass: 'TextLabel',
    children: [],
  };
}
function spot(name, x, y, d, hex) {
  return { ...rect(name, x, y, d, d, hex, d / 2), type: 'ELLIPSE' };
}
function spark(x, y, size, hex) {
  const m = size / 2;
  return rect('Sparkle', x, y, size, size, null, 0, [
    rect('Glimmer', m - 1.5, 0, 3, size, hex, 2),
    rect('Shine', 0, m - 1.5, size, 3, hex, 2),
  ]);
}
function bottle(color, shade) {
  return [
    rect('Cork', 79, 10, 36, 28, ['FFDB95', 'D88A44'], 6),
    rect('Glass', 71, 28, 52, 43, 'E6E2FF', 6),
    rect('Rim', 65, 25, 64, 13, 'FFFFFF', 6),
    spot('Flask', 46, 45, 102, ['FAF6FF', 'A9A0E9']),
    spot('Potion', 53, 52, 88, [color, shade]),
    rect('Reflection', 65, 68, 11, 30, 'FFFFFF', 6),
    spot('Bubble', 99, 80, 13, 'FFFFFF'),
    spot('Small bubble', 115, 69, 6, 'FFFFFF'),
    spark(122, 103, 32, 'FFFFFF'),
  ];
}
function coin(x, y) {
  return rect('Coin', x, y, 84, 49, null, 0, [
    rect('Edge', 0, 13, 84, 34, 'E88D24', 17),
    rect('Face', 0, 0, 84, 36, ['FFF2AC', 'FFBD32'], 18),
    rect('Inset', 10, 6, 64, 22, 'F4A023', 11),
    rect('Glint', 15, 10, 51, 13, 'FFDC55', 7),
  ]);
}
function coins() {
  return [
    coin(32, 86),
    coin(32, 65),
    coin(32, 44),
    coin(32, 23),
    spot('Token edge', 75, 54, 86, 'D67224'),
    spot('Token', 78, 51, 86, ['FFF9AC', 'FFB32C']),
    spot('Stamp', 86, 59, 70, 'E7952A'),
    spot('Center', 87, 63, 66, 'FFCC38'),
    label('Star', '★', 93, 65, 54, 54, 43, 'FFF9BE'),
    spark(130, 29, 25, 'FFFFFF'),
  ];
}
function pack() {
  return [
    rect('Ribbon left', 48, 21, 48, 55, 'FFDC76', 20),
    rect('Left loop', 58, 31, 26, 30, 'A952F2', 12),
    rect('Ribbon right', 98, 21, 48, 55, 'FFDC76', 20),
    rect('Right loop', 109, 31, 26, 30, 'A952F2', 12),
    rect('Box', 39, 63, 116, 76, ['F762C0', 'D038A1'], 12),
    rect('Box ribbon', 84, 65, 26, 74, 'FFD14F'),
    rect('Lid', 32, 52, 130, 32, ['FFA1DA', 'FF69AE'], 10),
    rect('Ribbon', 81, 52, 32, 32, 'FFEA90'),
    spot('Knot', 81, 32, 32, 'FFDC63'),
    spark(47, 93, 22, 'FFB7E6'),
  ];
}
function card(x, name, rarity, cost, background, accent, art) {
  return rect(name, x, 117, 220, 310, '302955', 20, [
    rect('Illustration', 10, 10, 200, 151, background, 14, [
      spot('Halo', 37, 12, 126, background[0]),
      spark(20, 24, 14, 'FFFFFF'),
      spot('Light', 172, 81, 6, 'FFFFFF'),
      spot('Light', 42, 115, 5, 'FFFFFF'),
      spark(162, 39, 16, 'FFFFFF'),
      ...art,
    ]),
    label('Category', rarity, 16, 176, 188, 14, 11, accent),
    label('Item name', name, 10, 196, 200, 28, 22),
    rect(
      'Buy',
      14,
      244,
      192,
      50,
      accent,
      13,
      [label('Price', cost, 26, 12, 140, 26, 20, '211A3A')],
      'TextButton',
    ),
  ]);
}
function shop(revision) {
  return rect('Item shop', 0, 0, 760, 456, ['241F47', '17152E'], 28, [
    label('Title', 'Item shop', 34, 27, 400, 43, 35, 'FFFFFF', 'LEFT'),
    label(
      'Caption',
      revision ? 'A new drop just landed!' : 'Fresh picks for your next run',
      36,
      74,
      480,
      21,
      16,
      'BFB9E0',
      'LEFT',
      'Medium',
    ),
    rect('Balance', 566, 36, 156, 48, '3E3765', 24, [
      spot('Token', 12, 8, 32, ['FFF3A1', 'FFAC18']),
      label('Star', '★', 16, 10, 24, 26, 18, 'C07407'),
      label('Amount', '2,450', 55, 10, 85, 28, 22, 'FFEA9C', 'LEFT'),
    ]),
    card(32, 'Gold pack', 'CURRENCY', '250', ['87552F', '553651'], 'FFDA66', coins()),
    card(
      270,
      'Speed tonic',
      'POWER-UP',
      revision ? '325' : '400',
      ['287B87', '2D4A70'],
      revision ? '9DD2FF' : '6CEEDB',
      bottle('72FCE0', '18AECD'),
    ),
    card(508, 'Mystery box', 'LIMITED', '750', ['954EAD', '543778'], 'F2A7FA', pack()),
  ]);
}
function quests() {
  const rows = [
    ['Collect 10 stars', 10, 10, 'FFDD70'],
    ['Finish 5 races', 3, 5, '72E2D2'],
    ['Find 4 hidden keys', 1, 4, 'CCACFF'],
  ];
  return rect('Daily quests', 0, 0, 760, 456, ['192F45', '131C33'], 28, [
    label('Title', 'Daily quests', 36, 26, 404, 46, 36, 'FFFFFF', 'LEFT'),
    label('Reset', 'Resets in  08h 24m', 446, 38, 276, 26, 17, 'AED3E1', 'RIGHT', 'Medium'),
    ...rows.map(([title, n, total, color], i) =>
      rect('Quest ' + (i + 1), 32, 95 + i * 112, 696, 100, '253A56', 18, [
        spot('Badge', 18, 17, 66, color),
        label('Number', '0' + (i + 1), 27, 32, 48, 36, 24, '1D2440'),
        label('Task', title, 108, 16, 364, 31, 22, 'FFFFFF', 'LEFT'),
        rect('Track', 110, 60, 302, 12, '18283E', 6, [
          rect('Progress', 0, 0, (302 * n) / total, 12, color, 6),
        ]),
        label('Count', n + ' / ' + total, 426, 54, 82, 23, 16, color, 'LEFT'),
        rect(
          'Reward',
          532,
          25,
          144,
          50,
          n === total ? color : '304967',
          14,
          [
            label(
              'Action',
              n === total ? 'Claim' : 'In progress',
              10,
              12,
              124,
              26,
              18,
              n === total ? '19283B' : 'BACDE8',
            ),
          ],
          'TextButton',
        ),
      ]),
    ),
  ]);
}
export function example(key = 'shop', revision = false) {
  const root = key === 'quests' ? quests() : shop(revision);
  function identify(node, id) {
    node.id = id;
    node.children.forEach((child, i) => identify(child, id + '.' + (i + 1)));
  }
  identify(root, key);
  return {
    figmaVersion: '2.0',
    documentId: 'figro-samples-v2',
    rootWidth: root.width,
    rootHeight: root.height,
    positionMode: 'scale',
    applyAspectRatio: false,
    imageOrder: [],
    root,
  };
}
