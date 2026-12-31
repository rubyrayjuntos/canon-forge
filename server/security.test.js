import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assertSafeBind,
  assertSafeReferenceUrl,
  isPrivateIp,
  timingSafePasswordEqual,
} from './security.js';

describe('bind safety', () => {
  it('allows loopback without a password', () => {
    assert.doesNotThrow(() => assertSafeBind({ host: '127.0.0.1', password: '' }));
  });

  it('refuses a non-loopback bind without a password', () => {
    assert.throws(
      () => assertSafeBind({ host: '0.0.0.0', password: '' }),
      /CANON_FORGE_PASSWORD/
    );
  });
});

describe('password compare', () => {
  it('accepts the same password and rejects a different one', () => {
    assert.equal(timingSafePasswordEqual('secret-value', 'secret-value'), true);
    assert.equal(timingSafePasswordEqual('secret-value', 'other-value'), false);
  });
});

describe('SSRF guard', () => {
  it('rejects a non-allowlisted host', async () => {
    await assert.rejects(
      () => assertSafeReferenceUrl('https://evil.example/secret.png'),
      (error) => error.code === 'REFERENCE_URL_HOST'
    );
  });

  it('rejects a private IP even when the host is allowlisted', async () => {
    await assert.rejects(
      () =>
        assertSafeReferenceUrl('https://cdn.venice.ai/secret.png', {
          lookup: async () => [{ address: '127.0.0.1', family: 4 }],
        }),
      (error) => error.code === 'REFERENCE_URL_PRIVATE'
    );
  });

  it('rejects loopback, RFC1918, and link-local addresses', () => {
    assert.equal(isPrivateIp('127.0.0.1'), true);
    assert.equal(isPrivateIp('10.0.0.8'), true);
    assert.equal(isPrivateIp('192.168.1.20'), true);
    assert.equal(isPrivateIp('169.254.10.2'), true);
    assert.equal(isPrivateIp('8.8.8.8'), false);
  });

  it('accepts an allowlisted https host that resolves publicly', async () => {
    const parsed = await assertSafeReferenceUrl('https://cdn.venice.ai/ok.png', {
      lookup: async () => [{ address: '1.1.1.1', family: 4 }],
    });
    assert.equal(parsed.hostname, 'cdn.venice.ai');
  });
});
