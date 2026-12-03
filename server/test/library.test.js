import { test } from 'node:test';
import assert from 'node:assert/strict';
import './setup.js';

const { extractTrackIds, resolveTracks } = await import('../src/library.js');

const A = '4cOdK2wGLETKBW3PvgPWqT';
const B = '11dFghVXANMlKmJXsNCbNl';
const C = '7qiZfU4dY1lWllzX7mPBI3';

test('acha as faixas no CSV do Exportify, no JSON da exportação do Spotify e em links colados', () => {
  const csv = `"Track URI","Track Name"\n"spotify:track:${A}","Never Gonna"\n"spotify:track:${B}","Cut"`;
  const json = JSON.stringify({ tracks: [{ track: 'x', uri: `spotify:track:${C}` }] });
  const links = `https://open.spotify.com/intl-pt/track/${A}?si=abc\nhttps://open.spotify.com/track/${B}`;
  assert.deepEqual(extractTrackIds(csv), [A, B]);
  assert.deepEqual(extractTrackIds(json), [C]);
  assert.deepEqual(extractTrackIds(links), [A, B]);
});

test('ignora repetidas, álbuns e playlists, e respeita o limite', () => {
  const text = `spotify:track:${A} spotify:track:${A} spotify:album:${B} open.spotify.com/playlist/${C} spotify:track:${B}`;
  assert.deepEqual(extractTrackIds(text), [A, B]);
  assert.deepEqual(extractTrackIds(text, 1), [A]);
  assert.deepEqual(extractTrackIds(''), []);
});

test('busca os dados mantendo a ordem e descarta faixas que não existem', async () => {
  const fetchTrack = async (id) => (id === 'sumiu' ? null : { id, durationMs: 1000 });
  const tracks = await resolveTracks(['x1', 'sumiu', 'x2', 'x3'], { fetchTrack, concurrency: 2 });
  assert.deepEqual(tracks.map((t) => t.id), ['x1', 'x2', 'x3']);
});

test('não busca de novo uma faixa que já conhece', async () => {
  let calls = 0;
  const fetchTrack = async (id) => (calls++, { id, durationMs: 1000 });
  await resolveTracks(['cache1'], { fetchTrack });
  await resolveTracks(['cache1'], { fetchTrack });
  assert.equal(calls, 1);
});

test('se o Spotify recusar tudo, avisa o erro em vez de importar uma lista vazia', async () => {
  const fetchTrack = async () => {
    throw Object.assign(new Error('bloqueado'), { reason: 'SPOTIFY_BLOCKED' });
  };
  await assert.rejects(resolveTracks(['falha1', 'falha2'], { fetchTrack }), (e) => e.reason === 'SPOTIFY_BLOCKED');
});
