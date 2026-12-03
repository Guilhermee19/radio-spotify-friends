import { test } from 'node:test';
import assert from 'node:assert/strict';
import './setup.js';

const { SpotifyError, isMissingScope, getProfileWithToken } = await import('../src/spotify.js');

test('reconhece a falta de permissão (quem entrou antes de "salvar nas curtidas")', () => {
  assert.ok(isMissingScope(new SpotifyError(403, 'FORBIDDEN', 'Insufficient client scope')));
});

test('outros 403 e erros não pedem reconexão', () => {
  assert.ok(!isMissingScope(new SpotifyError(403, 'PREMIUM_REQUIRED', 'Player command failed: Premium required')));
  assert.ok(!isMissingScope(new SpotifyError(401, 'UNAUTHORIZED', 'Invalid access token scope')));
  assert.ok(!isMissingScope(new Error('Insufficient client scope')));
});

const reply = (status, body) => ({ status, ok: status < 400, text: async () => body });

test('perfil: tenta de novo quando o Spotify devolve uma página de verificação', async () => {
  const answers = [reply(403, 'Turnstile challenge'), reply(200, '{"id":"gui"}')];
  const profile = await getProfileWithToken('t', { fetchImpl: async () => answers.shift(), delays: [0, 0] });
  assert.equal(profile.id, 'gui');
});

test('perfil: desiste depois das novas tentativas e explica o motivo', async () => {
  const fetchImpl = async () => reply(403, 'Turnstile challenge');
  await assert.rejects(getProfileWithToken('t', { fetchImpl, delays: [0, 0] }), (e) => e.reason === 'SPOTIFY_BLOCKED');
});

test('perfil: erro em JSON do Spotify não é repetido', async () => {
  let calls = 0;
  const fetchImpl = async () => (calls++, reply(401, '{"error":{"status":401,"message":"Invalid access token"}}'));
  await assert.rejects(getProfileWithToken('t', { fetchImpl, delays: [0, 0] }), (e) => e.status === 401);
  assert.equal(calls, 1);
});
