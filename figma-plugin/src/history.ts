import { deadline } from './connect';

const CACHE_KEY = 'figro.uploads.v2';
const CACHE_LIMIT = 2000;

export function deleteHistory() {
  return Promise.all([CACHE_KEY, 'uploadCache'].map((k) => figma.clientStorage.deleteAsync(k)));
}

export async function imageHistory() {
  const storageError =
    'Cannot save upload progress. Check Figma storage or download a package without uploading.';
  let cache: Record<string, string> = {};
  try {
    const saved = await deadline(figma.clientStorage.getAsync(CACHE_KEY), 3000, storageError);
    if (saved != null) {
      if (typeof saved !== 'object' || Array.isArray(saved)) throw new Error();
      if (
        !Object.values(saved).every(
          (value) =>
            typeof value === 'string' &&
            /^(sending|(?:verify:|rbxassetid:\/\/)[1-9]\d{0,19}|operations\/[a-zA-Z0-9_-]{1,150})$/.test(
              value,
            ),
        )
      ) {
        throw new Error();
      }
      cache = { ...saved };
    }
  } catch {
    throw new Error(storageError);
  }
  // Serialize parallel checkpoints to avoid an older write overtaking a
  // completed one. Never evict an operation whose outcome is unknown.
  let writing = Promise.resolve();
  function save(key: string, value: string) {
    if (value) cache[key] = value;
    else delete cache[key];
    writing = writing.then(async () => {
      const recent = { ...cache };
      const keys = Object.keys(recent);
      let excess = keys.length - CACHE_LIMIT;
      for (const k of keys) {
        if (excess <= 0) break;
        if (typeof recent[k] === 'string' && recent[k].startsWith('rbxassetid://')) {
          delete recent[k];
          excess--;
        }
      }
      try {
        await deadline(
          Object.keys(recent).length
            ? figma.clientStorage.setAsync(CACHE_KEY, recent)
            : figma.clientStorage.deleteAsync(CACHE_KEY),
          5000,
          storageError,
        );
      } catch {
        throw new Error(storageError);
      }
    });
    return writing;
  }
  return { cache, save };
}
