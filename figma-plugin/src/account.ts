import { config, deadline, emit, pause, request, ServiceError } from './connect';

const isId = (value: unknown): value is string => typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value);
type Kind = 'user' | 'group';
type Profile = { kind: Kind; id: string; name: string; key: string };
type Session = Profile & {
  token?: string;
  expiresAt?: number;
  userId?: string;
  userName?: string;
  verified: Map<string, string>;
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
export async function checkService() {
  const service = await request('health', {});
  if (typeof service.oauth !== 'boolean') throw new Error('Check your FigRo Connect version.');
  oauth = service.oauth;
  status();
  emit('health', { oauth });
}
function activateProfile(profile: Profile) {
  const verified =
    current && current.key === profile.key && identifier(current) === identifier(profile)
      ? current.verified
      : new Map<string, string>();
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

export function uploader() {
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
      try {
        return await request(route, data, headers);
      } catch (err) {
        const code = err instanceof ServiceError ? err.status : 0;
        if (attempt >= 3 || (code && code !== 429 && code < 500)) throw err;
        await pause((code === 429 ? 2000 : 500) * 2 ** attempt + Math.floor(Math.random() * 250));
      }
    }
  }
  async function preflight(largest: number) {
    const service = await request('health', {});
    if (service.imageVerification !== true)
      throw new Error('Start the matching version of FigRo Connect before uploading images.');
    if (largest > service.pngLimit)
      throw new Error(
        'An image exceeds the Connect size limit. Reduce its dimensions or download a package.',
      );
  }
  async function upload(
    name: string,
    bytes: Uint8Array,
    saved: string | undefined,
    save: (value: string) => Promise<void>,
    report: (state: string, detail?: string) => void,
  ) {
    const uncertain =
      'Upload outcome unknown. Check Creator Dashboard before retrying. Link the existing image ID, or clear image history in Settings only if no image was created.';
    try {
      let checkpoint = saved;
      if (!checkpoint) {
        await save('sending');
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
            throw err;
          }
          throw new Error(uncertain);
        }
        checkpoint = isId(reply.assetId) ? 'verify:' + reply.assetId : reply.operation;
        if (!checkpoint || !/^(verify:[1-9]\d{0,19}|operations\/[a-zA-Z0-9_-]{1,150})$/.test(checkpoint))
          throw new Error(uncertain);
        await save(checkpoint);
      }
      if (checkpoint.startsWith('operations/')) {
        report('Processing', 'Checking the original upload');
        for (let i = 0; i < 24; i++) {
          await pause(i < 3 ? 1000 : 2500);
          const reply = await read('assets/status', { operation: checkpoint });
          if (isId(reply.assetId)) {
            checkpoint = 'verify:' + reply.assetId;
            await save(checkpoint);
            break;
          }
        }
        if (checkpoint.startsWith('operations/'))
          throw new Error('Roblox is processing the original upload. Export again to resume checking it.');
      }
      const id = checkpoint.match(/^(?:verify:|rbxassetid:\/\/)([1-9]\d{0,19})$/)?.[1];
      if (!id) throw new Error(uncertain);
      report('Verifying', 'Checking owner and moderation for image ' + id);
      const info = await read('assets/inspect', { owner, assetId: id });
      if (info.assetId !== id)
        throw new Error('Image verification failed. Check your FigRo Connect version.');
      if (info.moderation === 'rejected')
        throw new Error('Roblox rejected image ' + id + '. Replace the artwork before exporting again.');
      if (info.moderation !== 'approved') {
        throw new Error(
          (info.moderation === 'pending' ? 'Moderation pending' : 'Moderation unconfirmed') +
            ' for image ' +
            id +
            '. Export again to recheck the same image.',
        );
      }
      await save('rbxassetid://' + id);
      return 'rbxassetid://' + id;
    } catch (err) {
      if (err instanceof ServiceError && err.status === 401 && current === account) {
        current = undefined;
        status();
      }
      throw err;
    }
  }
  return { owner, upload, preflight, verified: account.verified };
}
