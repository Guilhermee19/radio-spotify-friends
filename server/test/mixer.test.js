import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Mixer, normalizeFilter } from '../src/radio/mixer.js';

const tracks = (prefix, n) => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}` }));

/** Simula a rádio escolhendo `picks` faixas, evitando as últimas `window`. */
function play(lists, picks = 300, window = 50) {
  const mixer = new Mixer(new Map(lists));
  const history = [];
  let repeats = 0;
  const byUser = {};
  for (let i = 0; i < picks; i++) {
    const recent = new Set(history.slice(-window));
    const t = mixer.next(recent);
    if (recent.has(t.id)) repeats++;
    history.push(t.id);
    const key = t.likedBy.length > 1 ? 'comum' : t.likedBy[0];
    byUser[key] = (byUser[key] || 0) + 1;
  }
  return { repeats, byUser };
}

test('reveza entre as pessoas, independente de quantas curtidas cada uma tem', () => {
  const { byUser } = play([
    ['gui', tracks('g', 500)],
    ['ana', tracks('a', 60)],
  ], 200);
  assert.equal(byUser.gui, 100);
  assert.equal(byUser.ana, 100);
});

test('quem não tem curtidas não trava a roda', () => {
  const { byUser, repeats } = play([
    ['gui', tracks('g', 100)],
    ['caio', []],
  ], 50);
  assert.equal(byUser.gui, 50);
  assert.equal(repeats, 0);
});

test('não repete quando as em comum já tocaram há pouco (regressão)', () => {
  const common = tracks('C', 3);
  const { repeats, byUser } = play([
    ['gui', [...tracks('g', 140), ...common]],
    ['ana', [...tracks('a', 95), ...common]],
    ['bia', tracks('b', 63)],
    ['caio', tracks('c', 118)],
  ]);
  assert.equal(repeats, 0);
  assert.ok(byUser.comum > 0, 'as em comum continuam aparecendo');
});

test('quem tem poucas curtidas passa a vez em vez de repetir', () => {
  const { repeats, byUser } = play([
    ['gui', tracks('g', 140)],
    ['bia', tracks('b', 4)],
  ]);
  assert.equal(repeats, 0);
  assert.ok(byUser.bia > 0);
});

test('em comum: marca quem curtiu e conta no total', () => {
  const mixer = new Mixer(new Map([
    ['gui', [{ id: 'x' }, { id: 'g1' }]],
    ['ana', [{ id: 'x' }]],
  ]));
  assert.equal(mixer.size, 2);
  assert.equal(mixer.commonCount, 1);
});

test('rádio minúscula repete (não há como evitar)', () => {
  const { repeats } = play([['x', tracks('x', 3)]], 10);
  assert.ok(repeats > 0);
});

test('sem nenhuma curtida devolve null', () => {
  assert.equal(new Mixer(new Map([['x', []]])).next(new Set()), null);
  assert.equal(new Mixer(new Map()).next(new Set()), null);
});

// ---------- filtros da mistura ----------

const withYear = (id, year) => ({ id, year });
const library = () =>
  new Map([
    ['gui', [withYear('a', 1985), withYear('b', 1999), withYear('c', 2015), withYear('x', 1987)]],
    ['ana', [withYear('d', 1982), withYear('e', 2021), withYear('x', 1987)]],
  ]);

test('normaliza o filtro e descarta décadas inválidas', () => {
  assert.deepEqual(normalizeFilter({ common: 1, decade: '1980' }), { common: true, decade: 1980 });
  assert.deepEqual(normalizeFilter({ decade: 1985 }), { common: false, decade: null });
  assert.deepEqual(normalizeFilter(null), { common: false, decade: null });
});

test('filtro de década só toca músicas daquela década', () => {
  const mixer = new Mixer(library(), { decade: 1980 });
  assert.equal(mixer.size, 3);
  assert.equal(mixer.totalSize, 6);
  for (let i = 0; i < 30; i++) assert.ok(['a', 'd', 'x'].includes(mixer.next(new Set()).id));
});

test('"só em comum" toca só o que 2+ amigos curtiram', () => {
  const mixer = new Mixer(library(), { common: true });
  assert.equal(mixer.size, 1);
  for (let i = 0; i < 10; i++) assert.equal(mixer.next(new Set()).id, 'x');
});

test('conta as décadas de tudo, mesmo com filtro ligado', () => {
  const mixer = new Mixer(library(), { decade: 2020 });
  assert.deepEqual(mixer.decades, { 1980: 3, 1990: 1, 2010: 1, 2020: 1 });
});

test('filtro sem nenhuma música deixa a mistura vazia', () => {
  const mixer = new Mixer(library(), { decade: 1960 });
  assert.equal(mixer.size, 0);
  assert.equal(mixer.next(new Set()), null);
});
