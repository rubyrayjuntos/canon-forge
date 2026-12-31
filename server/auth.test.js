import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

const ORIGINAL_ENV = { ...process.env };
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'canon-forge-auth-'));

process.env.DATA_DIR = DATA_DIR;
process.env.CANON_FORGE_SECRET = 'test-secret-for-auth';
process.env.CANON_FORGE_PASSWORD = 'correct-horse';
process.env.NODE_ENV = 'test';
delete process.env.XAI_API_KEY;

const { createApp } = await import('./index.js');

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
  });
}

async function json(res) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

describe('auth gating and settings masking', () => {
  let server;
  let base;

  before(async () => {
    server = await listen(createApp());
    const address = server.address();
    base = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    for (const key of Object.keys(process.env)) {
      if (!(key in ORIGINAL_ENV)) delete process.env[key];
    }
    Object.assign(process.env, ORIGINAL_ENV);
    fs.rmSync(DATA_DIR, { recursive: true, force: true });
  });

  it('allows /api/health without a session and reports authRequired', async () => {
    const res = await fetch(`${base}/api/health`);
    assert.equal(res.status, 200);
    const body = await json(res);
    assert.equal(body.authRequired, true);
    assert.equal(body.authenticated, false);
  });

  it('rejects protected /api routes without a session', async () => {
    const res = await fetch(`${base}/api/models`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Canon-Forge': '1' },
      body: '{}',
    });
    assert.equal(res.status, 401);
    const body = await json(res);
    assert.equal(body.error, 'LOGIN_REQUIRED');
  });

  it('rejects state-changing requests that lack the CSRF header or matching Origin', async () => {
    const res = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'correct-horse' }),
    });
    assert.equal(res.status, 403);
  });

  it('sets a session cookie after login and then allows /api/models', async () => {
    const login = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Canon-Forge': '1' },
      body: JSON.stringify({ password: 'correct-horse' }),
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie') || '';
    assert.match(cookie, /canon_forge_session=/);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Strict/i);

    const models = await fetch(`${base}/api/models`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Canon-Forge': '1',
        Cookie: cookie.split(';')[0],
      },
      body: '{}',
    });
    assert.equal(models.status, 200);
  });

  it('never returns a full stored key from settings endpoints', async () => {
    const login = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Canon-Forge': '1' },
      body: JSON.stringify({ password: 'correct-horse' }),
    });
    const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
    const fullKey = 'venice-live-key-WXYZ';

    const saved = await fetch(`${base}/api/settings/keys/venice`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Canon-Forge': '1',
        Cookie: cookie,
      },
      body: JSON.stringify({ key: fullKey }),
    });
    assert.equal(saved.status, 200);
    const savedBody = await saved.text();
    assert.equal(savedBody.includes(fullKey), false);

    const listed = await fetch(`${base}/api/settings/keys`, {
      headers: { Cookie: cookie },
    });
    assert.equal(listed.status, 200);
    const listedText = await listed.text();
    assert.equal(listedText.includes(fullKey), false);
    const listedBody = JSON.parse(listedText);
    assert.equal(listedBody.providers.venice.status, 'app');
    assert.equal(listedBody.providers.venice.last4, 'WXYZ');

    const health = await fetch(`${base}/api/health`);
    const healthBody = await json(health);
    assert.equal(healthBody.providers.venice.configured, true);
  });
});
