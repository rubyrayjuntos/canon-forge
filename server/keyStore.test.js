import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  getKeyStatuses,
  removeProviderKey,
  resolveAwsCredentials,
  resolveProviderKey,
  setAwsCredentials,
  setProviderKey,
  storedKeysPath,
} from './keyStore.js';

const ORIGINAL_ENV = { ...process.env };

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'canon-forge-keys-'));
}

describe('key storage', () => {
  let dir;

  beforeEach(() => {
    dir = tempDir();
    process.env.DATA_DIR = dir;
    process.env.CANON_FORGE_SECRET = 'test-secret-for-keystore';
    delete process.env.XAI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.VENICE_API_KEY;
    delete process.env.META_API_KEY;
    delete process.env.MODEL_API_KEY;
    delete process.env.AWS_ACCESS_KEY_ID;
    delete process.env.AWS_SECRET_ACCESS_KEY;
    delete process.env.AWS_SESSION_TOKEN;
  });

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in ORIGINAL_ENV)) delete process.env[key];
    }
    Object.assign(process.env, ORIGINAL_ENV);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('round-trips an encrypted key and never stores plaintext', () => {
    const fullKey = 'xai-secret-key-ABCD';
    setProviderKey('xai', fullKey);
    assert.equal(resolveProviderKey('xai'), fullKey);

    const onDisk = fs.readFileSync(storedKeysPath(), 'utf8');
    assert.equal(onDisk.includes(fullKey), false);
    assert.match(onDisk, /aes-256-gcm/);

    const status = getKeyStatuses().xai;
    assert.equal(status.status, 'app');
    assert.equal(status.last4, 'ABCD');
    assert.equal(JSON.stringify(status).includes(fullKey), false);
  });

  it('prefers the app-stored key over the env fallback', () => {
    process.env.XAI_API_KEY = 'env-xai-key-1111';
    assert.equal(resolveProviderKey('xai'), 'env-xai-key-1111');
    assert.equal(getKeyStatuses().xai.status, 'env');

    setProviderKey('xai', 'app-xai-key-2222');
    assert.equal(resolveProviderKey('xai'), 'app-xai-key-2222');
    assert.equal(getKeyStatuses().xai.status, 'app');

    removeProviderKey('xai');
    assert.equal(resolveProviderKey('xai'), 'env-xai-key-1111');
    assert.equal(getKeyStatuses().xai.status, 'env');
  });

  it('stores AWS credentials without exposing secrets in status', () => {
    setAwsCredentials({
      accessKeyId: 'AKIAEXAMPLEKEY99',
      secretAccessKey: 'aws-secret-value-zzzz',
      sessionToken: 'session-token-value',
      region: 'us-west-2',
    });
    const resolved = resolveAwsCredentials();
    assert.equal(resolved.accessKeyId, 'AKIAEXAMPLEKEY99');
    assert.equal(resolved.secretAccessKey, 'aws-secret-value-zzzz');
    assert.equal(resolved.source, 'app');

    const status = getKeyStatuses().aws;
    const serialized = JSON.stringify(status);
    assert.equal(status.status, 'app');
    assert.equal(status.last4, 'EY99');
    assert.equal(serialized.includes('aws-secret-value-zzzz'), false);
    assert.equal(serialized.includes('session-token-value'), false);
    assert.equal(serialized.includes('AKIAEXAMPLEKEY99'), false);
  });

  it('stores a Meta/Muse key and falls back to META_API_KEY', () => {
    process.env.META_API_KEY = 'env-meta-key-3333';
    assert.equal(resolveProviderKey('meta'), 'env-meta-key-3333');
    assert.equal(getKeyStatuses().meta.status, 'env');

    setProviderKey('meta', 'app-meta-key-4444');
    assert.equal(resolveProviderKey('meta'), 'app-meta-key-4444');
    assert.equal(getKeyStatuses().meta.status, 'app');
    assert.equal(getKeyStatuses().meta.last4, '4444');
    assert.equal(JSON.stringify(getKeyStatuses().meta).includes('app-meta-key-4444'), false);

    removeProviderKey('meta');
    assert.equal(resolveProviderKey('meta'), 'env-meta-key-3333');
  });
});
