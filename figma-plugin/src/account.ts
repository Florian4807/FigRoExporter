import { config, deadline, emit, pause, request, ServiceError } from './connect';
import type { ExportRun } from './export-run';

const isId = (value: unknown): value is string => typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value);
type Kind = 'user' | 'group';
type Profile = { kind: Kind; id: string; name: string; key: string };
type Approval = { asset: string; until: number };
type Session = Profile & {
  token?: string;
  expiresAt?: number;
  userId?: string;
  userName?: string;
  verified: Map<string, Approval>;
};
const savedKey = 'figro.profiles.v2';
const legacyKeys = ['activeProfile', 'robloxApiKey', 'robloxUserId', 'robloxUsername', 'robloxProfiles'];
const identifier = (profile: Profile) => profile.kind + ':' + profile.id;
let profiles = new Map<string, Profile>();
let current: Session | undefined;
let login = 0;
let oauth: boolean | undefined;
let readable = true;

function validProfile(p: any): p is Profile {
  return (
    !!p &&
    (p.kind === 'user' || p.kind === 'group') &&
    isId(p.id) &&
    typeof p.name === 'string' &&
    typeof p.key === 'string' &&
    /^[!-~]{1,8192}$/.test(p.key)
  );
}
function destination(kind: Kind, id: string, name: string) {
  if (!isId(id) || !['user', 'group'].includes(kind))
    throw new Error('Enter a numeric Roblox user or group ID.');
  return { kind, id, name: name.trim().slice(0, 64) || (kind === 'group' ? 'Group ' : 'User ') + id };
}
export function status() {
  if (current?.expiresAt && current.expiresAt <= Date.now()) current = undefined;
  const brief = ({ kind, id, name }: Profile) => ({ kind, id, name });
  emit('connection', {
    ...config,
    oauth,
    readable,
    account: current
      ? { ...brief(current), signedIn: !!current.token, userId: current.userId, expiresAt: current.expiresAt }
      : null,
    profiles: Array.from(profiles.values(), brief),
  });
}
export async function loadProfiles() {
  try {
    const read = (k: string) =>
      deadline(figma.clientStorage.getAsync(k), 3500, 'Cannot read saved accounts.');
    const [saved, old, legacyKey, legacyId, legacyName] = await Promise.all([
      read(savedKey),
      read('robloxProfiles'),
      read('robloxApiKey'),
      read('robloxUserId'),
      read('robloxUsername'),
    ]);
    const list: Profile[] = [];
    // Credentials stay in the sandbox. Only owner labels reach the panel.
    for (const p of Object.values(old || {}) as any[]) {
      if (isId(p?.userId))
        list.push({ ...destination('user', p.userId, String(p.name || '')), key: p.apiKey });
    }
    if (isId(legacyId))
      list.push({ ...destination('user', legacyId, String(legacyName || '')), key: legacyKey });
    if (Array.isArray(saved)) list.push(...saved);
    for (const p of list) if (validProfile(p)) profiles.set(identifier(p), p);
  } catch {
    readable = false;
  }
  status();
}
// Limit support output to capabilities. Never forward a gateway's message, URL,
// request headers, owner data or raw response into the diagnostics panel.
export async function diagnose(attempt: number) {
  if (!Number.isSafeInteger(attempt) || attempt < 1) return;
  try {
    const service = await deadline(request('health', {}), 8000, 'No response');
    const version =
      typeof service.version === 'string' &&
      /^\d{1,4}\.\d{1,4}\.\d{1,4}(?:-(?:alpha|beta|rc)\.\d{1,4})?$/.test(service.version)
        ? service.version
        : '';
    const pngLimit =
      Number.isSafeInteger(service.pngLimit) &&
      service.pngLimit >= 1024 &&
      service.pngLimit <= 128 * 1024 * 1024
        ? service.pngLimit
        : 0;
    const signin = typeof service.oauth === 'boolean' ? service.oauth : undefined;
    const verify = service.imageVerification === true;
    emit('diagnostics', {
      attempt,
      version,
      pngLimit,
      signin,
      verify,
      result:
        !version || !pngLimit || !verify || signin === undefined
          ? 'incompatible'
          : version !== config.version
            ? 'mismatch'
            : 'ok',
    });
  } catch (error) {
    emit('diagnostics', { attempt, result: error instanceof ServiceError ? 'refused' : 'offline' });
  }
}

let healthAttempt = 0;
export async function checkService() {
  const attempt = ++healthAttempt;
  const service = await request('health', {}).catch((error) => {
    if (attempt === healthAttempt) throw error;
  });
  if (!service || attempt !== healthAttempt) return;
  if (typeof service.oauth !== 'boolean') throw new Error('Check your FigRo Connect version.');
  oauth = service.oauth;
  status();
  emit('health', { oauth });
}
function activateProfile(profile: Profile) {
  const verified =
    current && current.key === profile.key && identifier(current) === identifier(profile)
      ? current.verified
      : new Map<string, Approval>();
  current = { ...profile, verified };
  status();
}
export async function useKey(kind: Kind, id: string, name: string, key: string, remember: boolean) {
  const profile = { ...destination(kind, id, name), key: key.trim() };
  if (!validProfile(profile)) throw new Error('Paste a valid Open Cloud API key without spaces.');
  login++;
  if (remember) {
    if (!readable) throw new Error('Saved accounts unavailable. Uncheck Remember to use a session key.');
    const next = new Map(profiles);
    next.set(identifier(profile), profile);
    try {
      await figma.clientStorage.setAsync(savedKey, Array.from(next.values()));
    } catch {
      throw new Error('Could not save the key. Use it for this session only.');
    }
    profiles = next;
  }
  activateProfile(profile);
}
export function useProfile(key: string) {
  const profile = profiles.get(key);
  if (!profile) throw new Error('This saved account is no longer available.');
  login++;
  activateProfile(profile);
}
export function cancelLogin() {
  login++;
  emit('login-cancelled');
}
export async function signIn() {
  const attempt = ++login;
  try {
    await authorize(attempt);
  } catch (error) {
    // A late failure from a cancelled login must not close the next browser prompt.
    if (attempt === login) throw error;
  }
}
async function authorize(attempt: number) {
  const { ticket, url } = await request('auth/start', {});
  if (attempt !== login) return;
  if (!ticket || typeof url !== 'string' || !url.startsWith('https://apis.roblox.com/oauth/v1/authorize?')) {
    throw new Error('Could not start Roblox sign-in. Check FigRo Connect.');
  }
  figma.openExternal(url);
  const end = Date.now() + 180000;
  while (Date.now() < end) {
    await pause(2000);
    if (attempt !== login) return;
    const result = await request('auth/poll', { ticket });
    if (attempt !== login) return;
    if (result.pending) continue;
    if (!isId(result.userId) || !result.accessToken || !(result.expiresAt > Date.now())) {
      throw new Error('Sign-in expired. Try connecting again.');
    }
    const personal = destination('user', result.userId, result.name || '');
    current = {
      ...personal,
      userId: result.userId,
      userName: personal.name,
      verified: new Map(),
      key: '',
      token: result.accessToken,
      expiresAt: result.expiresAt,
    };
    status();
    emit('signed-in');
    return;
  }
  throw new Error('Sign-in timed out. Close the old browser tab and choose Sign in with Roblox again.');
}
export function changeOwner(kind: Kind, id: string) {
  if (!current?.token) throw new Error('Sign in with Roblox or choose a new key and owner.');
  if (kind === 'user') id = current.userId!;
  current = { ...current, ...destination(kind, id, kind === 'user' ? current.userName || '' : '') };
  status();
}
export function clearVerifiedImages() {
  current?.verified.clear();
}
export async function disconnect(forget: boolean) {
  login++;
  current = undefined;
  if (forget) {
    profiles.clear();
    try {
      await Promise.all([savedKey, ...legacyKeys].map((k) => figma.clientStorage.deleteAsync(k)));
      readable = true;
    } catch {
      status();
      throw new Error('Could not erase every saved key. Reopen FigRo and retry.');
    }
  }
  status();
}

export function uploader(run?: ExportRun) {
  const wait = (ms: number) => (run ? run.pause(ms) : pause(ms));
  const account = current;
  if (!account || (account.expiresAt && account.expiresAt <= Date.now())) {
    status();
    throw new Error('Connect Roblox to upload images or download a package without signing in.');
  }
  const owner = identifier(account);
  const headers: Record<string, string> = account.token
    ? { Authorization: 'Bearer ' + account.token }
    : { 'X-Api-Key': account.key };
  // Creation is deliberately single-shot. Only the read-only endpoints can
  // retry after an ambiguous timeout or a transient service failure.
  async function read(route: string, data: Record<string, string>) {
    for (let attempt = 0; ; attempt++) {
      run?.check();
      try {
        return await request(route, data, headers);
      } catch (err) {
        const code = err instanceof ServiceError ? err.status : 0;
        if (!run || attempt >= 3 || (code && code !== 429 && code < 500)) throw err;
        await wait((code === 429 ? 2000 : 500) * 2 ** attempt + Math.floor(Math.random() * 250));
      }
    }
  }
  async function preflight(largest: number) {
    run?.check();
    const service = await request('health', {});
    if (service.imageVerification !== true || !Number.isSafeInteger(service.pngLimit))
      throw new Error('Start the matching version of FigRo Connect before uploading images.');
    if (largest > service.pngLimit)
      throw new Error(
        'An image exceeds the Connect size limit. Reduce its dimensions or download a package.',
      );
  }
  // Verification never creates assets. A manual status check can only reach
  // the read endpoints, even when a checkpoint or response is malformed.
  async function verify(saved: string, save: (value: string) => Promise<void>, report: Report, once = false) {
    let checkpoint = saved;
    try {
      if (/^operations\/[a-zA-Z0-9_-]{1,150}$/.test(checkpoint)) {
        report('Processing', 'Checking the original upload');
        const until = Date.now() + 60000;
        for (let i = 0; i < (once ? 1 : 24) && Date.now() < until; i++) {
          if (!once) await wait(i < 3 ? 1000 : 2500);
          const reply = await read('assets/status', { operation: checkpoint });
          if (isId(reply.assetId)) {
            checkpoint = 'verify:' + reply.assetId;
            await save(checkpoint);
            break;
          }
        }
        if (checkpoint.startsWith('operations/'))
          throw new UploadProblem(
            'processing',
            'Roblox is processing the original upload. Check again in a moment.',
          );
      }
      run?.check();
      const id = checkpoint.match(/^(?:verify:|rbxassetid:\/\/)([1-9]\d{0,19})$/)?.[1];
      if (!id) throw uncertain();
      report('Verifying', 'Checking owner and moderation for image ' + id);
      const info = await read('assets/inspect', { owner, assetId: id });
      if (info.assetId !== id)
        throw new Error('Image verification failed. Check your FigRo Connect version.');
      // Keep an image whose decision changed out of automatic cache eviction.
      if (info.moderation !== 'approved' && saved.startsWith('rbxassetid://')) {
        await save('verify:' + id);
      }
      if (info.moderation === 'rejected')
        throw new UploadProblem(
          'rejected',
          'Roblox rejected image ' + id + '. Replace the artwork before exporting again.',
        );
      if (info.moderation !== 'approved') {
        throw new UploadProblem(
          'pending',
          (info.moderation === 'pending' ? 'Moderation pending' : 'Moderation unconfirmed') +
            ' for image ' +
            id +
            '. You can check again without uploading.',
        );
      }
      const asset = 'rbxassetid://' + id;
      await save(asset);
      return asset;
    } catch (err) {
      throw permissionError(err, false);
    }
  }
  function permissionError(err: unknown, creating: boolean) {
    if (err instanceof ServiceError) {
      if (err.status === 401) {
        if (current === account) {
          current = undefined;
          status();
        }
        return new UploadProblem('login', err.message);
      }
      if (err.status === 403) return new UploadProblem(creating ? 'write' : 'read', err.message);
      if (err.status === 409 && !creating) return new UploadProblem('owner', err.message);
      if (err.status === 429) return new UploadProblem('rate', err.message);
    }
    return err;
  }
  async function create(
    name: string,
    bytes: Uint8Array,
    save: (value: string) => Promise<void>,
    report: Report,
  ) {
    run?.check();
    await save('sending');
    try {
      run?.check();
    } catch (error) {
      // The marker reached storage, but the request never left this plugin.
      await save('');
      throw error;
    }
    if (run) run.requests++;
    report('Uploading');
    let reply;
    try {
      reply = await request('assets/upload', bytes, {
        ...headers,
        'X-FigRo-Owner': owner,
        'X-FigRo-Name': encodeURIComponent(name),
      });
    } catch (err) {
      if (err instanceof ServiceError && [400, 401, 403, 413, 429].includes(err.status)) {
        await save('');
        throw permissionError(err, true);
      }
      throw uncertain();
    }
    const checkpoint = isId(reply.assetId) ? 'verify:' + reply.assetId : reply.operation;
    if (
      typeof checkpoint !== 'string' ||
      !/^(verify:[1-9]\d{0,19}|operations\/[a-zA-Z0-9_-]{1,150})$/.test(checkpoint)
    )
      throw uncertain();
    await save(checkpoint);
    run?.check();
    return verify(checkpoint, save, report);
  }
  const verified = account.verified;
  function remember(key: string, asset: string) {
    verified.set(key, { asset, until: Date.now() + 5 * 60_000 });
  }
  return { owner, create, verify, preflight, verified, remember };
}

type Report = (state: string, detail?: string) => void;
type Reason =
  'pending' | 'rejected' | 'processing' | 'unknown' | 'login' | 'write' | 'read' | 'owner' | 'rate';
export class UploadProblem extends Error {
  constructor(
    readonly reason: Reason,
    message: string,
  ) {
    super(message);
  }
}

function uncertain() {
  return new UploadProblem(
    'unknown',
    'Upload outcome unknown. Check Creator Dashboard for this image before trying again.',
  );
}
