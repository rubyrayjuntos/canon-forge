import crypto from 'crypto';
import dns from 'dns/promises';
import net from 'net';

export const SESSION_COOKIE = 'canon_forge_session';
export const CSRF_HEADER = 'x-canon-forge';
export const CSRF_HEADER_VALUE = '1';

const DEFAULT_ALLOWLIST = [
  'x.ai',
  'venice.ai',
  'googleapis.com',
  'googleusercontent.com',
  'gstatic.com',
  'meta.ai',
];

export function isLoopbackHost(host) {
  const value = String(host || '').trim().toLowerCase();
  return value === '127.0.0.1' || value === 'localhost' || value === '::1' || value === '[::1]';
}

export function resolveBindHost() {
  const host = process.env.HOST && String(process.env.HOST).trim();
  return host || '127.0.0.1';
}

export function assertSafeBind({ host = resolveBindHost(), password = process.env.CANON_FORGE_PASSWORD } = {}) {
  if (!isLoopbackHost(host) && !String(password || '').trim()) {
    const error = new Error(
      `Refusing to start: server is binding to ${host}, which is not a loopback address, and CANON_FORGE_PASSWORD is not set. Set CANON_FORGE_PASSWORD, or bind to 127.0.0.1.`
    );
    error.code = 'UNSAFE_BIND';
    throw error;
  }
}

export function passwordRequired() {
  return Boolean(String(process.env.CANON_FORGE_PASSWORD || '').trim());
}

export function timingSafePasswordEqual(input, expected) {
  const left = crypto.createHash('sha256').update(String(input ?? ''), 'utf8').digest();
  const right = crypto.createHash('sha256').update(String(expected ?? ''), 'utf8').digest();
  return crypto.timingSafeEqual(left, right);
}

export function parseCookies(header) {
  const out = {};
  if (!header || typeof header !== 'string') return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(value);
    } catch {
      out[key] = value;
    }
  }
  return out;
}

function sign(secret, payload) {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

export function createSessionToken(secret, ttlMs = 7 * 24 * 60 * 60 * 1000) {
  const payload = Buffer.from(
    JSON.stringify({ v: 1, exp: Date.now() + ttlMs, n: crypto.randomBytes(8).toString('hex') }),
    'utf8'
  ).toString('base64url');
  return `${payload}.${sign(secret, payload)}`;
}

export function verifySessionToken(token, secret) {
  if (!token || typeof token !== 'string' || !secret) return false;
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return false;
  const payload = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  const expected = sign(secret, payload);
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return Boolean(data && data.exp && Date.now() < Number(data.exp));
  } catch {
    return false;
  }
}

export function sessionCookieHeader(token, { secure = false, maxAgeSec = 7 * 24 * 60 * 60 } = {}) {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    `Max-Age=${maxAgeSec}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function clearSessionCookieHeader({ secure = false } = {}) {
  const parts = [
    `${SESSION_COOKIE}=`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    'Max-Age=0',
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function requestIsSecure(req) {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return proto === 'https';
}

export function readSession(req, secret) {
  const cookies = parseCookies(req.headers.cookie);
  return verifySessionToken(cookies[SESSION_COOKIE], secret);
}

const PUBLIC_API_PATHS = new Set(['/api/health', '/api/login', '/api/logout', '/api/auth/status']);

export function isPublicApiPath(pathname) {
  return PUBLIC_API_PATHS.has(pathname);
}

export function csrfAllowed(req) {
  const header = String(req.headers[CSRF_HEADER] || '').trim();
  if (header === CSRF_HEADER_VALUE) return true;

  const origin = String(req.headers.origin || '').trim();
  if (!origin) return false;
  try {
    const originUrl = new URL(origin);
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (!host) return false;
    return originUrl.host.toLowerCase() === host;
  } catch {
    return false;
  }
}

export function createCsrfMiddleware() {
  return (req, res, next) => {
    if (!req.path.startsWith('/api/')) return next();
    const method = String(req.method || 'GET').toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return next();
    if (!csrfAllowed(req)) {
      return res.status(403).json({ error: 'CSRF_REJECTED' });
    }
    return next();
  };
}

export function createAuthMiddleware(getSecret) {
  return (req, res, next) => {
    if (!req.path.startsWith('/api/')) return next();
    if (!passwordRequired()) return next();
    if (isPublicApiPath(req.path)) return next();
    if (readSession(req, getSecret())) return next();
    return res.status(401).json({ error: 'LOGIN_REQUIRED' });
  };
}

function envInt(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export function createRateLimiter({ windowMs, max, keyPrefix }) {
  const hits = new Map();
  return (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    const windowStart = now - windowMs;
    const bucketKey = `${keyPrefix}:${ip}`;
    const recent = (hits.get(bucketKey) || []).filter((ts) => ts > windowStart);
    if (recent.length >= max) {
      hits.set(bucketKey, recent);
      return res.status(429).json({ error: 'RATE_LIMITED' });
    }
    recent.push(now);
    hits.set(bucketKey, recent);
    return next();
  };
}

export function generateRateLimiter() {
  return createRateLimiter({
    windowMs: envInt('RATE_LIMIT_WINDOW_MS', 60_000),
    max: envInt('RATE_LIMIT_GENERATE_MAX', 30),
    keyPrefix: 'generate',
  });
}

export function videoRateLimiter() {
  return createRateLimiter({
    windowMs: envInt('RATE_LIMIT_WINDOW_MS', 60_000),
    max: envInt('RATE_LIMIT_VIDEO_MAX', 6),
    keyPrefix: 'video',
  });
}

export function museVideoRateLimiter() {
  return createRateLimiter({
    windowMs: envInt('RATE_LIMIT_WINDOW_MS', 60_000),
    max: envInt('RATE_LIMIT_MUSE_VIDEO_MAX', 6),
    keyPrefix: 'muse-video',
  });
}

export function canonPackRateLimiter() {
  return createRateLimiter({
    windowMs: envInt('RATE_LIMIT_WINDOW_MS', 60_000),
    max: envInt('RATE_LIMIT_CANON_PACK_MAX', 20),
    keyPrefix: 'canon-pack',
  });
}

export function textRateLimiter() {
  return createRateLimiter({
    windowMs: envInt('RATE_LIMIT_WINDOW_MS', 60_000),
    max: envInt('RATE_LIMIT_TEXT_MAX', 40),
    keyPrefix: 'text',
  });
}

export function maxPromptLength() {
  return envInt('MAX_PROMPT_LENGTH', 20_000);
}

export function referenceMaxBytes() {
  return envInt('REFERENCE_MAX_BYTES', 10 * 1024 * 1024);
}

export function referenceFetchTimeoutMs() {
  return envInt('REFERENCE_FETCH_TIMEOUT_MS', 10_000);
}

export function referenceAllowlist() {
  const extra = String(process.env.REFERENCE_URL_ALLOWLIST || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set([...DEFAULT_ALLOWLIST, ...extra])];
}

export function hostAllowed(hostname, allowlist = referenceAllowlist()) {
  const host = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
  if (!host) return false;
  return allowlist.some((entry) => host === entry || host.endsWith(`.${entry}`));
}

function ipv4ToInt(ip) {
  return ip.split('.').reduce((acc, octet) => (acc << 8) + Number(octet), 0) >>> 0;
}

function inCidr4(ip, base, bits) {
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(base) & mask);
}

export function isPrivateIp(address) {
  if (!address) return true;
  const ip = String(address).trim().toLowerCase();

  if (ip.startsWith('::ffff:')) {
    return isPrivateIp(ip.slice(7));
  }

  if (net.isIP(ip) === 4) {
    return (
      inCidr4(ip, '0.0.0.0', 8) ||
      inCidr4(ip, '10.0.0.0', 8) ||
      inCidr4(ip, '127.0.0.0', 8) ||
      inCidr4(ip, '169.254.0.0', 16) ||
      inCidr4(ip, '172.16.0.0', 12) ||
      inCidr4(ip, '192.168.0.0', 16) ||
      inCidr4(ip, '224.0.0.0', 4) ||
      ip === '255.255.255.255'
    );
  }

  if (net.isIP(ip) === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true;
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) return true;
    return false;
  }

  return true;
}

export async function assertSafeReferenceUrl(urlString, { lookup = defaultLookup, allowlist = referenceAllowlist() } = {}) {
  let parsed;
  try {
    parsed = new URL(urlString);
  } catch {
    const error = new Error('REFERENCE_URL_INVALID');
    error.code = 'REFERENCE_URL_INVALID';
    throw error;
  }

  if (parsed.protocol !== 'https:') {
    const error = new Error('REFERENCE_URL_PROTOCOL');
    error.code = 'REFERENCE_URL_PROTOCOL';
    throw error;
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, '');
  if (!hostAllowed(hostname, allowlist) && net.isIP(hostname) === 0) {
    const error = new Error('REFERENCE_URL_HOST');
    error.code = 'REFERENCE_URL_HOST';
    throw error;
  }

  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname) || !hostAllowed(hostname, allowlist)) {
      const error = new Error(isPrivateIp(hostname) ? 'REFERENCE_URL_PRIVATE' : 'REFERENCE_URL_HOST');
      error.code = error.message;
      throw error;
    }
    return parsed;
  }

  const records = await lookup(hostname);
  const addresses = Array.isArray(records) ? records : [records];
  if (addresses.length === 0) {
    const error = new Error('REFERENCE_URL_DNS');
    error.code = 'REFERENCE_URL_DNS';
    throw error;
  }
  for (const record of addresses) {
    const address = typeof record === 'string' ? record : record.address;
    if (isPrivateIp(address)) {
      const error = new Error('REFERENCE_URL_PRIVATE');
      error.code = 'REFERENCE_URL_PRIVATE';
      throw error;
    }
  }
  return parsed;
}

async function defaultLookup(hostname) {
  return dns.lookup(hostname, { all: true, verbatim: true });
}

async function readCappedBody(response, maxBytes) {
  const lengthHeader = response.headers.get('content-length');
  if (lengthHeader && Number(lengthHeader) > maxBytes) {
    const error = new Error('REFERENCE_TOO_LARGE');
    error.code = 'REFERENCE_TOO_LARGE';
    throw error;
  }
  const reader = response.body?.getReader?.();
  if (!reader) {
    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.length > maxBytes) {
      const error = new Error('REFERENCE_TOO_LARGE');
      error.code = 'REFERENCE_TOO_LARGE';
      throw error;
    }
    return buf;
  }
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try {
        await reader.cancel();
      } catch {
        // Ignore cancel errors.
      }
      const error = new Error('REFERENCE_TOO_LARGE');
      error.code = 'REFERENCE_TOO_LARGE';
      throw error;
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, total);
}

export async function fetchSafeReference(urlString, options = {}) {
  const timeoutMs = options.timeoutMs ?? referenceFetchTimeoutMs();
  const maxBytes = options.maxBytes ?? referenceMaxBytes();
  let current = urlString;

  for (let hop = 0; hop < 4; hop += 1) {
    await assertSafeReferenceUrl(current, options);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(current, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) return '';
        current = new URL(location, current).toString();
        continue;
      }
      if (!response.ok) return '';
      const buf = await readCappedBody(response, maxBytes);
      return buf.toString('base64');
    } catch (error) {
      if (error?.name === 'AbortError') return '';
      if (error?.code && String(error.code).startsWith('REFERENCE_')) return '';
      return '';
    } finally {
      clearTimeout(timer);
    }
  }
  return '';
}

export async function referenceToBase64(referenceImage, options = {}) {
  if (!referenceImage || typeof referenceImage !== 'string') return '';
  const dataMatch = referenceImage.match(/^data:[^;]+;base64,(.+)$/);
  if (dataMatch) return dataMatch[1];
  if (referenceImage.startsWith('https://')) {
    return fetchSafeReference(referenceImage, options);
  }
  if (referenceImage.startsWith('http://')) {
    return '';
  }
  return referenceImage;
}
