// Local, offline checks for the formats relevant to this project. Never include
// a match, line of source, decoded claim, or credential fingerprint in a report.
const literals = [
  /RBX-[a-zA-Z0-9_\-]{28,}/,
  /\b(?:gh[pousr]_|github_pat_)[a-zA-Z0-9_]{30,}/,
  /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/,
  /\b(?:ROBLOX_(?:API_KEY|CLIENT_SECRET)|UPSTASH_REDIS_REST_TOKEN|client_secret|refresh_token|access_token|x-api-key)\b["']?\s*[:=]\s*["']?[a-zA-Z0-9_+.\/-]{32,}/i,
  /\beyJ[a-zA-Z0-9_-]{10,}\.eyJ[a-zA-Z0-9_-]{12,}\.[a-zA-Z0-9_-]{16,}/,
];

export function containsCredential(text) {
  if (literals.some((rule) => rule.test(text))) return true;
  // Older Roblox keys can be wrapped in base64, with a prefix ahead of
  // the token. Only recognize the structure. Never send it to a provider.
  for (const [candidate] of text.matchAll(/[a-zA-Z0-9+/_-]{150,}={0,2}/g)) {
    if (candidate.length > 32768) continue;
    const envelope = Buffer.from(candidate, 'base64').toString('latin1');
    if (/eyJ[a-zA-Z0-9_-]{10,}\.eyJ[a-zA-Z0-9_-]{12,}\.[a-zA-Z0-9_-]{16,}/.test(envelope)) return true;
  }
  return false;
}

export function checkFile(path, data) {
  if (
    /(?:^|\/)(?:key\.md|\.env(?:\..+)?|\.dev\.vars(?:\..+)?|[^/]*\.(?:key|pem|pfx|p12))$/i.test(path) &&
    !/(?:^|\/)\.env\.example$/.test(path)
  )
    throw Error('Private configuration file');
  if (containsCredential(Buffer.from(data).toString('utf8'))) throw Error('Possible credential');
}
