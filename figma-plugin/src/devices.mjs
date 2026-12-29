// Logical landscape viewports measured after Studio's device insets. These
// guides model the resting controls. See docs/device-checks.md for calibration.
function touchProfile(label, width, height, tablet = false) {
  const stick = tablet ? 148 : 74;
  const jump = tablet ? 120 : 70;
  return {
    label,
    width,
    height,
    zones: [
      { name: 'thumbstick', x: tablet ? 58 : 29, y: height - (tablet ? 186 : 93), size: stick },
      { name: 'jump button', x: width - (tablet ? 170 : 95), y: height - (tablet ? 210 : 90), size: jump },
    ],
  };
}

export const profiles = {
  phone: touchProfile('Phone', 666, 374),
  wide: touchProfile('Wide phone', 677, 338),
  tablet: touchProfile('Tablet', 959, 599, true),
  desktop: { label: 'Desktop', width: 1920, height: 1080, zones: [] },
};

export const touchTarget = 44;
const inputs = new Set(['TextButton', 'ImageButton', 'TextBox']);

// A user-defined viewport has no measured Roblox controls. Only carry
// validated dimensions and the touch choice into the offline review.
export function customProfile({ width, height, touch }) {
  if (![width, height].every((n) => Number.isInteger(n) && n >= 64 && n <= 8192))
    throw Error('Enter a whole number from 64 to 8192 for each side.');
  return { label: 'Custom', width, height, touch: touch === true, zones: [] };
}

export function previewProfiles(custom) {
  return custom ? { ...profiles, custom: customProfile(custom) } : profiles;
}

// The tab stays consistent while switching viewports. A control with several
// warnings on several devices still needs just one visit in the inspector.
export function deviceIssueCount(projections) {
  const affected = new Set();
  let clipped = false;
  for (const preview of Object.values(projections)) {
    if (preview.clipped) clipped = true;
    for (const { layer } of preview.flagged) affected.add(layer.id ?? layer);
  }
  return affected.size + Number(clipped);
}

// The inspector already reports absolute positions relative to the pinned
// root. Apply the same centered aspect fit as the importer's root frame.
export function projectScreen(root, profile, mode) {
  const { width, height, zones } = profile;
  const factor =
    mode === 'offset' ? 1 : Math.min(width / Math.max(1, root.width), height / Math.max(1, root.height));
  const screen = {
    width: root.width * factor,
    height: root.height * factor,
    x: (width - root.width * factor) / 2,
    y: (height - root.height * factor) / 2,
  };
  const controls = [];
  function visit(layer) {
    if (layer.role === 'Ignored' || layer.visible === false) return;
    if (inputs.has(layer.role)) {
      const x = screen.x + factor * layer.x,
        y = screen.y + factor * layer.y;
      const w = factor * layer.width,
        h = factor * layer.height;
      const warnings = [];
      if (x < -0.01 || y < -0.01 || x + w > width + 0.01 || y + h > height + 0.01)
        warnings.push('Outside the viewport');
      if ((zones.length || profile.touch) && Math.min(w, h) < touchTarget)
        warnings.push('Below ' + touchTarget + ' px');
      for (const zone of zones) {
        if (x + w > zone.x && x < zone.x + zone.size && y + h > zone.y && y < zone.y + zone.size)
          warnings.push('Overlaps the ' + zone.name);
      }
      controls.push({ layer, x, y, width: w, height: h, warnings });
    }
    if (!layer.image) layer.children.forEach(visit);
  }
  visit(root);
  const flagged = controls.filter((control) => control.warnings.length);
  const clipped = screen.x < -0.01 || screen.y < -0.01;
  const short = flagged.some((control) => Math.min(control.width, control.height) < touchTarget);
  const minimum = (zones.length || profile.touch) && short ? Math.ceil(touchTarget / factor) : 0;
  return {
    profile,
    factor,
    screen,
    clipped,
    controls,
    flagged,
    minimum,
    issues: flagged.length + Number(clipped),
  };
}
