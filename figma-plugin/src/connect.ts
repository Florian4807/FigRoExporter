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
    const operation = async () => {
      const response = await fetch(config.origin + '/v2/' + route, {
        method: 'POST',
        headers: {
          'Content-Type': png ? 'image/png' : 'application/json',
          'X-FigRo-Protocol': '2',
          ...headers,
        },
        body: png ? (data as Uint8Array) : JSON.stringify(data),
      });
      let reply: Reply | undefined;
      try {
        reply = await response.json();
      } catch {
        /* A gateway can return an empty or non-JSON error page. */
      }
      return { response, reply };
    };
    // Waiting for the body is part of the request timeout as well.
    const { response, reply } = await deadline(operation(), png ? 55000 : 30000, 'Request timed out.');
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
let sequence = 0;
let tracking: { id: number; receipt: string; until: number } | undefined;
const deliveryStates = new Set([
  'waiting',
  'collected',
  'review',
  'applied',
  'partial',
  'unchanged',
  'skipped',
  'dismissed',
  'rejected',
]);
export function linkStatus() {
  if (pairedUntil <= Date.now()) sender = '';
  if (!sender) tracking = undefined;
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
  const key = sender;
  const started = Date.now();
  try {
    const result = await request('link/send', { sender, layout, track: true });
    if (!result.sent) throw new Error('Could not send this layout. Try downloading a file.');
    tracking = undefined;
    if (
      key === sender &&
      typeof result.receipt === 'string' &&
      /^[a-zA-Z0-9_-]{43}$/.test(result.receipt) &&
      Number.isFinite(result.expiresIn)
    ) {
      const id = ++sequence;
      const until = Math.min(pairedUntil, started + 1000 * Math.min(300, result.expiresIn));
      tracking = { id, until, receipt: result.receipt };
      return { id, until };
    }
  } catch (err) {
    if (key === sender && err instanceof ServiceError && err.status === 410) {
      sender = '';
      linkStatus();
    }
    throw err;
  }
}

// Only a local sequence number crosses the iframe boundary. The actual
// receipt and the paired sender stay inside this sandbox.
export async function checkDelivery(id: number) {
  const current = tracking;
  if (!current || !sender) return emit('delivery', { id, status: 'ended' });
  if (current.id !== id) return;
  if (Date.now() >= current.until) {
    emit('delivery', { id, status: 'expired' });
    tracking = undefined;
    return;
  }
  try {
    const reply = await request('link/status', { sender, receipt: current.receipt });
    if (tracking === current)
      emit('delivery', { id, status: deliveryStates.has(reply.state) ? reply.state : 'unavailable' });
  } catch (err) {
    if (tracking !== current) return;
    const ended = err instanceof ServiceError && err.status === 410;
    const expired = err instanceof ServiceError && err.status === 404;
    emit('delivery', { id, status: ended ? 'ended' : expired ? 'expired' : 'unavailable' });
    if (ended) {
      sender = '';
      linkStatus();
    }
  }
}
