import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const KEYFILE_NAME = '.canon-forge-key';
const STORE_NAME = 'provider-keys.enc.json';

const ENV_KEYS = {
  xai: 'XAI_API_KEY',
  gemini: 'GEMINI_API_KEY',
  venice: 'VENICE_API_KEY',
  meta: 'META_API_KEY',
};

function dataDir() {
  return path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data'));
}

function keyfilePath() {
  return path.join(dataDir(), KEYFILE_NAME);
}

function storePath() {
  return path.join(dataDir(), STORE_NAME);
}

function ensureDataDir() {
  const dir = dataDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(dir, 0o700);
  } catch {
    // Best-effort on filesystems that ignore chmod.
  }
  return dir;
}

function deriveKeyFromSecret(secret) {
  return crypto.createHash('sha256').update(String(secret), 'utf8').digest();
}

function readOrCreateKeyfile() {
  ensureDataDir();
  const file = keyfilePath();
  if (fs.existsSync(file)) {
    const raw = fs.readFileSync(file);
    if (raw.length >= 32) return raw.subarray(0, 32);
  }
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(file, generated, { mode: 0o600 });
  try {
    fs.chmodSync(file, 0o600);
  } catch {
    // Best-effort.
  }
  return generated;
}

export function getEncryptionKey() {
  const secret = process.env.CANON_FORGE_SECRET;
  if (secret && String(secret).trim()) {
    return deriveKeyFromSecret(secret);
  }
  return readOrCreateKeyfile();
}

export function getSessionSecret() {
  return getEncryptionKey();
}

function encryptJson(value, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(value), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: 1,
    alg: 'aes-256-gcm',
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  };
}

function decryptJson(payload, key) {
  const iv = Buffer.from(payload.iv, 'base64');
  const tag = Buffer.from(payload.tag, 'base64');
  const ciphertext = Buffer.from(payload.ciphertext, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(plaintext.toString('utf8'));
}

function emptyStore() {
  return { xai: '', gemini: '', venice: '', meta: '', aws: null };
}

function normalizeAws(value) {
  if (!value || typeof value !== 'object') return null;
  const accessKeyId = typeof value.accessKeyId === 'string' ? value.accessKeyId.trim() : '';
  const secretAccessKey = typeof value.secretAccessKey === 'string' ? value.secretAccessKey.trim() : '';
  if (!accessKeyId || !secretAccessKey) return null;
  const sessionToken = typeof value.sessionToken === 'string' ? value.sessionToken.trim() : '';
  const region = typeof value.region === 'string' && value.region.trim() ? value.region.trim() : '';
  return {
    accessKeyId,
    secretAccessKey,
    ...(sessionToken ? { sessionToken } : {}),
    ...(region ? { region } : {}),
  };
}

function readStore() {
  const file = storePath();
  if (!fs.existsSync(file)) return emptyStore();
  try {
    const payload = JSON.parse(fs.readFileSync(file, 'utf8'));
    const decoded = decryptJson(payload, getEncryptionKey());
    return {
      xai: typeof decoded.xai === 'string' ? decoded.xai : '',
      gemini: typeof decoded.gemini === 'string' ? decoded.gemini : '',
      venice: typeof decoded.venice === 'string' ? decoded.venice : '',
      meta: typeof decoded.meta === 'string' ? decoded.meta : '',
      aws: normalizeAws(decoded.aws),
    };
  } catch {
    return emptyStore();
  }
}

function writeStore(store) {
  ensureDataDir();
  const file = storePath();
  const payload = encryptJson(store, getEncryptionKey());
  fs.writeFileSync(file, JSON.stringify(payload), { mode: 0o600 });
  try {
    fs.chmodSync(file, 0o600);
  } catch {
    // Best-effort.
  }
}

function last4(value) {
  const text = String(value || '');
  if (!text) return null;
  return text.slice(-4);
}

function envValue(name) {
  const value = process.env[name];
  return value && String(value).trim() ? String(value).trim() : '';
}

export function resolveProviderKey(provider) {
  const stored = readStore();
  const appKey = stored[provider];
  if (typeof appKey === 'string' && appKey.trim()) return appKey.trim();
  const envName = ENV_KEYS[provider];
  if (envName) {
    const fromEnv = envValue(envName);
    if (fromEnv) return fromEnv;
  }
  if (provider === 'meta') return envValue('MODEL_API_KEY');
  return '';
}

export function resolveAwsCredentials() {
  const stored = readStore().aws;
  if (stored?.accessKeyId && stored?.secretAccessKey) {
    return {
      accessKeyId: stored.accessKeyId,
      secretAccessKey: stored.secretAccessKey,
      sessionToken: stored.sessionToken,
      region: stored.region || envValue('AWS_REGION') || 'us-east-1',
      source: 'app',
    };
  }

  const accessKeyId = envValue('AWS_ACCESS_KEY_ID');
  const secretAccessKey = envValue('AWS_SECRET_ACCESS_KEY');
  if (accessKeyId && secretAccessKey) {
    return {
      accessKeyId,
      secretAccessKey,
      sessionToken: envValue('AWS_SESSION_TOKEN') || undefined,
      region: envValue('AWS_REGION') || 'us-east-1',
      source: 'env',
    };
  }

  return null;
}

function providerStatus(provider) {
  const stored = readStore();
  if (provider === 'aws') {
    if (stored.aws?.accessKeyId && stored.aws?.secretAccessKey) {
      return {
        status: 'app',
        last4: last4(stored.aws.accessKeyId),
        region: stored.aws.region || envValue('AWS_REGION') || 'us-east-1',
        hasSessionToken: Boolean(stored.aws.sessionToken),
      };
    }
    const envId = envValue('AWS_ACCESS_KEY_ID');
    const envSecret = envValue('AWS_SECRET_ACCESS_KEY');
    if (envId && envSecret) {
      return {
        status: 'env',
        last4: last4(envId),
        region: envValue('AWS_REGION') || 'us-east-1',
        hasSessionToken: Boolean(envValue('AWS_SESSION_TOKEN')),
      };
    }
    return { status: 'unset', last4: null, region: envValue('AWS_REGION') || 'us-east-1', hasSessionToken: false };
  }

  const appKey = stored[provider];
  if (typeof appKey === 'string' && appKey.trim()) {
    return { status: 'app', last4: last4(appKey.trim()) };
  }
  const envName = ENV_KEYS[provider];
  const fromEnv = envName ? envValue(envName) : '';
  if (fromEnv) return { status: 'env', last4: last4(fromEnv) };
  if (provider === 'meta') {
    const modelKey = envValue('MODEL_API_KEY');
    if (modelKey) return { status: 'env', last4: last4(modelKey) };
  }
  return { status: 'unset', last4: null };
}

export function getKeyStatuses() {
  return {
    xai: providerStatus('xai'),
    gemini: providerStatus('gemini'),
    venice: providerStatus('venice'),
    meta: providerStatus('meta'),
    aws: providerStatus('aws'),
  };
}

export function setProviderKey(provider, value) {
  if (!['xai', 'gemini', 'venice', 'meta'].includes(provider)) {
    throw new Error('UNKNOWN_PROVIDER');
  }
  const key = String(value || '').trim();
  if (!key) throw new Error('INVALID_KEY');
  const store = readStore();
  store[provider] = key;
  writeStore(store);
  return providerStatus(provider);
}

export function setAwsCredentials(credentials) {
  const normalized = normalizeAws(credentials);
  if (!normalized) throw new Error('INVALID_KEY');
  const store = readStore();
  store.aws = normalized;
  writeStore(store);
  return providerStatus('aws');
}

export function removeProviderKey(provider) {
  if (!['xai', 'gemini', 'venice', 'meta', 'aws'].includes(provider)) {
    throw new Error('UNKNOWN_PROVIDER');
  }
  const store = readStore();
  if (provider === 'aws') store.aws = null;
  else store[provider] = '';
  writeStore(store);
  return providerStatus(provider);
}

export function storedKeysPath() {
  return storePath();
}

export function localKeyfilePath() {
  return keyfilePath();
}
