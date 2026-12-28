import defaults from '../figro.config.json' with { type: 'json' };

export function resolveConfig(env = process.env) {
  const local = 'http://localhost:' + defaults.localPort;
  let origin;
  try {
    origin = new URL(env.FIGRO_SERVICE_ORIGIN || local);
  } catch {
    throw new Error('Invalid FIGRO_SERVICE_ORIGIN. Use a bare HTTPS origin.');
  }
  if (origin.href !== origin.origin + '/' || (origin.origin !== local && origin.protocol !== 'https:')) {
    throw new Error('Use a bare HTTPS origin for FIGRO_SERVICE_ORIGIN or leave it unset for local use.');
  }
  const figmaId = env.FIGRO_FIGMA_ID || defaults.figmaId;
  if (!/^[a-zA-Z0-9-]+$/.test(figmaId)) throw new Error('Invalid Figma ID.');
  return { ...defaults, figmaId, origin: origin.origin, local: origin.origin === local };
}
export const config = resolveConfig();
