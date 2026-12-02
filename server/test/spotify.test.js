import { test } from 'node:test';
import assert from 'node:assert/strict';
import './setup.js';

const { SpotifyError, isMissingScope } = await import('../src/spotify.js');

test('reconhece a falta de permissão (quem entrou antes de "salvar nas curtidas")', () => {
  assert.ok(isMissingScope(new SpotifyError(403, 'FORBIDDEN', 'Insufficient client scope')));
});

test('outros 403 e erros não pedem reconexão', () => {
  assert.ok(!isMissingScope(new SpotifyError(403, 'PREMIUM_REQUIRED', 'Player command failed: Premium required')));
  assert.ok(!isMissingScope(new SpotifyError(401, 'UNAUTHORIZED', 'Invalid access token scope')));
  assert.ok(!isMissingScope(new Error('Insufficient client scope')));
});
