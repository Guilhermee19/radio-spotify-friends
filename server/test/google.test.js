import { test } from 'node:test';
import assert from 'node:assert/strict';
import './setup.js';

process.env.GOOGLE_CLIENT_ID = 'app-de-teste';
const { readIdToken } = await import('../src/google.js');

const token = (claims) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;
const valid = { aud: 'app-de-teste', iss: 'https://accounts.google.com', sub: '123', name: 'Ana', picture: 'p.png', exp: 2e9 };

test('lê nome e foto de um id_token válido', () => {
  assert.deepEqual(readIdToken(token(valid)), { sub: '123', name: 'Ana', picture: 'p.png' });
});

test('recusa id_token de outro app, de outro emissor ou vencido', () => {
  assert.throws(() => readIdToken(token({ ...valid, aud: 'outro-app' })), /outro app/);
  assert.throws(() => readIdToken(token({ ...valid, iss: 'https://evil.example' })), /outro emissor/);
  assert.throws(() => readIdToken(token({ ...valid, exp: 1 })), /vencido/);
  assert.throws(() => readIdToken(''), /ausente/);
});
