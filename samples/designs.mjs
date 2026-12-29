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
function fitArt(node) {
  const scaled = { ...node, children: node.children.map(fitArt) };
  for (const key of ['x', 'y', 'width', 'height', 'fontSize', 'cornerRadius']) {
    if (node[key]) scaled[key] = Math.round(node[key] * 0.8 * 10) / 10;
  }
  return scaled;
}
function card(x, name, rarity, cost, background, accent, art) {
  // Room on both sides for the larger touch controls on compact tablets.
  return rect(name, x, 117, 152, 310, '302955', 20, [
    rect('Illustration', 8, 8, 136, 148, background, 14, [
      spot('Halo', 10, 16, 116, background[0]),
      spark(11, 18, 12, 'FFFFFF'),
      spot('Light', 122, 83, 5, 'FFFFFF'),
      spot('Light', 11, 113, 5, 'FFFFFF'),
      spark(111, 31, 14, 'FFFFFF'),
      ...art.map(fitArt).map((node) => ({ ...node, x: node.x - 12, y: node.y + 12 })),
    ]),
    label('Category', rarity, 6, 170, 140, 18, 14, accent),
    label('Item name', name, 4, 190, 144, 28, 20),
    rect(
      'Buy',
      31,
      232,
      90,
      60,
      accent,
      20,
      [label('Price', cost, 7, 15, 76, 30, 22, '211A3A')],
      'TextButton',
    ),
  ]);
}
function shop(revision) {
  return rect('Item shop', 0, 0, 760, 456, ['241F47', '17152E'], 28, [
    label('Title', 'Item shop', 142, 27, 302, 43, 35, 'FFFFFF', 'LEFT'),
    label(
      'Caption',
      revision ? 'A new drop just landed!' : 'Fresh picks for your next run',
      144,
      74,
      300,
      23,
      18,
      'BFB9E0',
      'LEFT',
      'Medium',
    ),
    rect('Balance', 462, 36, 156, 48, '3E3765', 24, [
      spot('Token', 12, 8, 32, ['FFF3A1', 'FFAC18']),
      label('Star', '★', 16, 10, 24, 26, 18, 'C07407'),
      label('Amount', '2,450', 55, 10, 85, 28, 22, 'FFEA9C', 'LEFT'),
    ]),
    card(142, 'Gold pack', 'CURRENCY', '250', ['87552F', '553651'], 'FFDA66', coins()),
    card(
      304,
      'Speed tonic',
      'POWER-UP',
      revision ? '325' : '400',
      ['287B87', '2D4A70'],
      revision ? '9DD2FF' : '6CEEDB',
      bottle('72FCE0', '18AECD'),
    ),
    card(466, 'Mystery box', 'LIMITED', '750', ['954EAD', '543778'], 'F2A7FA', pack()),
    spark(63, 172, 24, '605883'),
    spark(94, 149, 12, '8C7BB2'),
    spot('Stardust', 55, 216, 6, '8471AD'),
    spark(675, 210, 26, '63527D'),
    spark(650, 247, 12, '9477B9'),
    spot('Stardust', 709, 197, 6, '947FB7'),
  ]);
}
function quests() {
  const rows = [
    ['Collect 10 stars', 10, 10, 'FFDD70'],
    ['Finish 5 races', 3, 5, '72E2D2'],
    ['Find 4 hidden keys', 1, 4, 'CCACFF'],
  ];
  return rect('Daily quests', 0, 0, 760, 456, ['192F45', '131C33'], 28, [
    label('Title', 'Daily quests', 114, 26, 296, 46, 36, 'FFFFFF', 'LEFT'),
    label('Reset', 'Resets in  08h 24m', 428, 38, 210, 26, 17, 'AED3E1', 'RIGHT', 'Medium'),
    ...rows.map(([title, n, total, color], i) =>
      rect('Quest ' + (i + 1), 110, 95 + i * 112, 540, 100, '253A56', 18, [
        spot('Badge', 64, 21, 58, color),
        label('Number', '0' + (i + 1), 69, 32, 48, 36, 22, '1D2440'),
        label('Task', title, 138, 16, 214, 31, 20, 'FFFFFF', 'LEFT'),
        rect('Track', 140, 60, 130, 12, '18283E', 6, [
          rect('Progress', 0, 0, (130 * n) / total, 12, color, 6),
        ]),
        label('Count', n + ' / ' + total, 280, 54, 72, 23, 16, color, 'LEFT'),
        rect(
          'Reward',
          358,
          20,
          130,
          60,
          n === total ? color : '304967',
          14,
          [
            label(
              'Action',
              n === total ? 'Claim' : 'In progress',
              10,
              17,
              110,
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
// An all-native style example. Figma draws the same layers as the offline
// files. The alternate version changes paints and corners, never identity.
function levelUp(revision) {
  const horizontal = (flip) =>
    flip
      ? [
          [-1, 0, 1],
          [0, -1, 1],
        ]
      : [
          [1, 0, 0],
          [0, 1, 0],
        ];
  const diagonal = [
    [0.74, 0.46, -0.1],
    [-0.46, 0.74, 0.36],
  ];
  function tint(colors, transform, opacity = 1) {
    return [{ ...paints(colors)[0], gradientTransform: transform, opacity }];
  }
  function wing(x, y, w, flip) {
    const fills = tint(['738CFF', '93FDFF'], horizontal(flip), 0.84);
    fills[0].gradientStops[0].color.a = 0;
    return { ...rect('Light trail', x, y, w, 7, null, 3.5), fills };
  }
  const medal = rect('Level badge', 304, 34, 152, 152, null, 0, [
    { ...spot('Metal rim', 0, 0, 152, null), fills: tint(['96FFFA', '688FFF', '7137CB'], diagonal) },
    spot('Midnight inset', 7, 7, 138, ['342868', '170F36']),
    {
      ...spot('Fine line', 14, 14, 124, null),
      strokes: paints('8562CD'),
      strokeWeight: 1.5,
      strokeAlign: 'INSIDE',
    },
    label('Level', 'LEVEL', 32, 35, 88, 19, 16, 'A5FCFF'),
    { ...label('Rank', '24', 19, 51, 114, 68, 60), richText: '24' },
  ]);
  const title = label('Headline', 'Level up!', 140, 198, 480, 60, 50, 'FFFFFF');
  title.richText = title.characters;
  title.textColor = revision ? paints('FAE8AE') : tint(['89F5FF', 'C8AEFF', 'FF9AD8'], horizontal(false));
  const button = rect(
    'Continue',
    246,
    322,
    268,
    84,
    null,
    0,
    [label('Action', 'Continue', 26, 24, 216, 36, 28, '17153C')],
    'TextButton',
  );
  if (!revision) {
    delete button.cornerRadius;
    button.cornerRadii = [30, 10, 30, 10];
    button.fills = tint(['95FDF0', '73D7FF', 'ADA2FF'], diagonal);
    button.strokes = tint(['E7FFFC', 'B9C6FF'], horizontal(false));
    button.strokeWeight = 3;
    button.strokeAlign = 'INSIDE';
  } else {
    button.fills = paints('FFDA7D');
  }
  const root = rect('Level up', 0, 0, 760, 456, null, 32, [
    wing(116, 87, 201, false),
    wing(154, 107, 160, false),
    wing(202, 127, 122, false),
    wing(443, 87, 201, true),
    wing(446, 107, 160, true),
    wing(436, 127, 122, true),
    spark(200, 45, 24, '9FFAF8'),
    spark(531, 47, 16, 'FBB2FF'),
    spark(227, 164, 13, 'C6B2FF'),
    spark(508, 150, 28, '8EDDFF'),
    spot('Star', 168, 141, 5, '88DAFF'),
    spot('Star', 575, 162, 5, 'DAB1FF'),
    spot('Star', 270, 54, 6, 'FDAAFF'),
    spot('Star', 478, 68, 5, '90EFFF'),
    medal,
    title,
    label('Unlock', 'New trail unlocked', 160, 265, 440, 31, 24, 'C7BCED', 'CENTER', 'Medium'),
    button,
  ]);
  root.fills = tint(['101E42', '291854', '17152F'], diagonal);
  return root;
}
export function example(key = 'shop', revision = false) {
  const root = key === 'quests' ? quests() : key === 'level' ? levelUp(revision) : shop(revision);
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
