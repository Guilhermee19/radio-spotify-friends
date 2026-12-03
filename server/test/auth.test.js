import { test } from 'node:test';
import assert from 'node:assert/strict';
import './setup.js';

const { createSpotifyLink, isGoogleId, publicUser } = await import('../src/auth.js');

test('código de conexão do Spotify é único e aleatório', () => {
  const a = createSpotifyLink('google:1');
  const b = createSpotifyLink('google:1');
  assert.match(a, /^[0-9a-f]{32}$/);
  assert.notEqual(a, b);
});

test('separa contas Google das contas Spotify', () => {
  assert.ok(isGoogleId('google:123'));
  assert.ok(!isGoogleId('spotifyuser'));
  assert.equal(publicUser({ id: 'google:1', display_name: 'Ana', avatar_url: null }).account, 'google');
  assert.equal(publicUser({ id: 'abc', display_name: 'Bia', avatar_url: null, product: 'premium' }).account, 'spotify');
});
