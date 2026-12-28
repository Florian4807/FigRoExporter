import { config } from './config.mjs';

export function requireHosted(settings) {
  if (
    settings.local ||
    !/^[1-9]\d{5,30}$/.test(settings.figmaId) ||
    settings.origin.includes('.example') ||
    new URL(settings.origin).hostname === 'localhost'
  ) {
    throw Error(
      'Set FIGRO_SERVICE_ORIGIN to your public HTTPS service and FIGRO_FIGMA_ID to the assigned numeric Figma plugin ID.',
    );
  }
}
requireHosted(config);
