declare const __FIGRO__: {
  origin: string;
  version: string;
  local: boolean;
  maxLayoutBytes: number;
  maxNodes: number;
};
export const config = __FIGRO__;
export const emit = (type: string, detail: Record<string, unknown> = {}) =>
  figma.ui.postMessage({ type, ...detail });
export const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
export async function deadline<T>(promise: Promise<T>, ms: number, message: string) {
  let timer: number | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export class ServiceError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

type Reply = { [key: string]: any };
export async function request(
  route: string,
  data: unknown,
  headers: Record<string, string> = {},
): Promise<Reply> {
  const png = data instanceof Uint8Array;
  try {
    const response = await deadline(
      fetch(config.origin + '/v2/' + route, {
        method: 'POST',
        headers: {
          'Content-Type': png ? 'image/png' : 'application/json',
          'X-FigRo-Protocol': '2',
          ...headers,
        },
        body: png ? (data as Uint8Array) : JSON.stringify(data),
      }),
      png ? 55000 : 30000,
      'Request timed out.',
    );
    let reply: Reply = {};
    try {
      reply = await response.json();
    } catch {
      /* non-JSON gateway error */
    }
    if (!response.ok) {
      const message =
        typeof reply?.error === 'string' && reply.error.length < 200
          ? reply.error
          : 'Could not complete this step. Check FigRo Connect and try again.';
      throw new ServiceError(response.status, message);
    }
    if (!reply || typeof reply !== 'object') throw new Error();
    return reply;
  } catch (err) {
    if (err instanceof ServiceError) throw err;
    throw new Error(
      config.local
        ? 'Start FigRo Connect on this computer and try again. Download a package to work offline.'
        : 'Could not reach FigRo Connect. Check your connection or download a package.',
    );
  }
}

let sender = '',
  pairedUntil = 0;
export function linkStatus() {
  if (pairedUntil <= Date.now()) sender = '';
  emit('link', { pairedUntil: sender ? pairedUntil : 0 });
}
export async function pair(code: string) {
  if (sender && pairedUntil > Date.now()) throw new Error('Disconnect your current Studio session first.');
  const reply = await request('link/connect', { code });
  if (!reply.sender || !reply.expiresIn) throw new Error('Could not pair. Try another code.');
  sender = reply.sender;
  pairedUntil = Date.now() + reply.expiresIn * 1000;
  linkStatus();
}
export async function leave() {
  const key = sender;
  sender = '';
  linkStatus();
  if (key) await request('link/leave', { sender: key });
}
export function requirePair() {
  if (!sender || pairedUntil <= Date.now()) {
    linkStatus();
    throw new Error('Open FigRo in Studio and pair using a fresh code.');
  }
}
export async function sendLayout(layout: unknown) {
  requirePair();
  try {
    const result = await request('link/send', { sender, layout });
    if (!result.sent) throw new Error('Could not send this layout. Try downloading a file.');
  } catch (err) {
    if (err instanceof ServiceError && err.status === 410) {
      sender = '';
      linkStatus();
    }
    throw err;
  }
}
