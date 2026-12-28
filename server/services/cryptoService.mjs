import crypto from 'node:crypto';

let cachedKeyInfo = null;

export function getEncryptionKeyInfo() {
  if (cachedKeyInfo) return cachedKeyInfo;
  const raw = (process.env.TOKEN_ENCRYPTION_KEY || '').trim();
  if (raw) {
    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      cachedKeyInfo = { key: Buffer.from(raw, 'hex'), configured: true };
      return cachedKeyInfo;
    }
    cachedKeyInfo = { key: crypto.createHash('sha256').update(raw).digest(), configured: true };
    return cachedKeyInfo;
  }

  // Fallback derived from server secrets only for local development when TOKEN_ENCRYPTION_KEY is unset
  const fallbackSeed = `${process.env.ADMIN_PASSCODE_HASH || 'epino-dev'}:${process.env.DATABASE_URL || 'local'}`;
  cachedKeyInfo = {
    key: crypto.createHash('sha256').update(fallbackSeed).digest(),
    configured: false,
  };
  return cachedKeyInfo;
}

export function encryptSecret(plaintext) {
  if (!plaintext) return null;
  const { key } = getEncryptionKeyInfo();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecret(payload) {
  if (!payload) return null;
  const parts = String(payload).split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted secret format.');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const { key } = getEncryptionKeyInfo();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function signOAuthState(payload = {}) {
  const { key } = getEncryptionKeyInfo();
  const body = Buffer.from(
    JSON.stringify({
      ...payload,
      nonce: crypto.randomBytes(16).toString('hex'),
      iat: Date.now(),
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', key).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyOAuthState(state, maxAgeMs = 15 * 60 * 1000) {
  if (!state || typeof state !== 'string' || !state.includes('.')) {
    return { valid: false, error: 'Missing or malformed OAuth state parameter.' };
  }
  const [body, sig] = state.split('.');
  const { key } = getEncryptionKeyInfo();
  const expectedSig = crypto.createHmac('sha256', key).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, error: 'Invalid OAuth state signature.' };
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed.iat || Date.now() - parsed.iat > maxAgeMs) {
      return { valid: false, error: 'OAuth authorization session expired. Please retry.' };
    }
    return { valid: true, payload: parsed };
  } catch {
    return { valid: false, error: 'Corrupted OAuth state payload.' };
  }
}
