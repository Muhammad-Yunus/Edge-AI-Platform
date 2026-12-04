import crypto from 'crypto';

// Ephemeral in-memory fallback keys if not set via environment variables.
// Never hardcoded literals; generated securely at process startup when unset.
const FALLBACK_SESSION_KEY = crypto.randomBytes(32);
const FALLBACK_SECRETS_KEY = crypto.randomBytes(32);

function getSessionSecret(): Buffer {
  const envKey = process.env.SESSION_SECRET;
  if (envKey && envKey.length >= 16) {
    return crypto.createHash('sha256').update(envKey).digest();
  }
  return FALLBACK_SESSION_KEY;
}

function getSecretsEncryptionKey(): Buffer {
  const envKey = process.env.SECRETS_ENCRYPTION_KEY;
  if (envKey && envKey.length >= 16) {
    return crypto.createHash('sha256').update(envKey).digest();
  }
  return FALLBACK_SECRETS_KEY;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export interface UserTokenPayload {
  userId: number;
  email: string;
  role: string;
  exp: number;
}

export function signUserToken(payload: Omit<UserTokenPayload, 'exp'>, ttlMs = 1000 * 60 * 60 * 24): string {
  const fullPayload: UserTokenPayload = {
    ...payload,
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyUserToken(token: string): UserTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as UserTokenPayload;
    if (!decoded.exp || decoded.exp < Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function generateDeviceApiToken(): { token: string; hash: string; prefix: string } {
  const raw = crypto.randomBytes(24).toString('hex');
  const token = `edg_dev_${raw}`;
  const hash = hashDeviceToken(token);
  const prefix = `${token.slice(0, 14)}...`;
  return { token, hash, prefix };
}

export function hashDeviceToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function encryptSecretValue(plaintext: string): string {
  const key = getSecretsEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecretValue(ciphertext: string): string {
  if (!ciphertext.startsWith('enc:v1:')) return ciphertext;
  const parts = ciphertext.split(':');
  if (parts.length !== 5) return '';
  const [, , ivHex, tagHex, dataHex] = parts;
  try {
    const key = getSecretsEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '[decrypt-error]';
  }
}
