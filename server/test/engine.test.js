import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import './setup.js';

const { Radio } = await import('../src/radio/engine.js');

const track = (id) => ({ id, uri: `spotify:track:${id}`, name: id, durationMs: 10_000_000, likedBy: [] });

function fakeSocket(id) {
  return { id, sent: [], join() {}, leave() {}, emit(event, payload) { this.sent.push([event, payload]); } };
}

/** Rádio com fila conhecida e um io de mentira que registra o que foi transmitido. */
function makeRadio(listeners) {
  const broadcasts = [];
  const io = { to: () => ({ emit: (event, payload) => broadcasts.push([event, payload]) }) };
  const radio = new Radio({ id: 'r1', code: 'abc234', name: 'Teste', owner_id: 'dono' }, io);
  radio.queue = ['t1', 't2', 't3', 't4', 't5'].map(track);
  radio.advance(); // começa em t1
  const sockets = {};
  for (const [socketId, userId] of listeners) {
    sockets[socketId] = fakeSocket(socketId);
    radio.addListener(sockets[socketId], userId);
  }
  radios.push(radio);
  return { radio, sockets, broadcasts };
}

const radios = [];
afterEach(() => {
  for (const r of radios.splice(0)) {
    clearTimeout(r.timer);
    clearTimeout(r.chatPersistTimer);
  }
});

// ---------- votar para pular ----------

test('quórum é a maioria de quem está online', () => {
  const quorum = (n) => makeRadio(Array.from({ length: n }, (_, i) => [`s${i}`, `u${i}`])).radio.skipsNeeded();
  assert.deepEqual([1, 2, 3, 4, 5].map(quorum), [1, 2, 2, 3, 3]);
});

test('pula quando a maioria vota', () => {
  const { radio } = makeRadio([['a', 'dono'], ['b', 'ana'], ['c', 'bia'], ['d', 'caio']]);
  assert.equal(radio.voteSkip('ana').skipped, false);
  assert.equal(radio.voteSkip('bia').skipped, false);
  assert.equal(radio.voteSkip('caio').skipped, true);
  assert.equal(radio.current.id, 't2');
  assert.equal(radio.skipVotes.size, 0, 'votos zeram na faixa nova');
});

test('votar de novo retira o voto', () => {
  const { radio } = makeRadio([['a', 'dono'], ['b', 'ana'], ['c', 'bia']]);
  assert.equal(radio.voteSkip('ana').voted, true);
  assert.equal(radio.voteSkip('ana').voted, false);
  assert.equal(radio.skipVotes.size, 0);
});

test('a mesma pessoa em duas abas conta uma vez', () => {
  const { radio } = makeRadio([['a', 'dono'], ['b', 'ana'], ['b2', 'ana'], ['c', 'bia']]);
  assert.equal(radio.skipsNeeded(), 2);
});

test('quem sai deixa de contar e o quórum menor pode pular na hora', () => {
  const { radio, sockets } = makeRadio([['a', 'dono'], ['b', 'ana'], ['c', 'bia'], ['d', 'caio']]);
  radio.voteSkip('ana');
  radio.voteSkip('bia'); // 2 de 3 necessários
  radio.removeListener(sockets.d); // 3 online → precisa de 2
  assert.equal(radio.current.id, 't2');
});

test('o dono pula na hora', () => {
  const { radio } = makeRadio([['a', 'dono'], ['b', 'ana'], ['c', 'bia']]);
  assert.equal(radio.voteSkip('dono').skipped, true);
  assert.equal(radio.current.id, 't2');
});

// ---------- reações ----------

test('reação é transmitida para a rádio, com quem reagiu', () => {
  const { radio, sockets, broadcasts } = makeRadio([['a', 'ana']]);
  radio.react(sockets.a, '🔥');
  const sent = broadcasts.filter(([e]) => e === 'radio:reaction').map(([, p]) => p);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].emoji, '🔥');
  assert.equal(sent[0].userId, 'ana');
});

test('reação: só emojis da lista e com intervalo mínimo', () => {
  const { radio, sockets, broadcasts } = makeRadio([['a', 'ana']]);
  radio.react(sockets.a, '💩');
  radio.react(sockets.a, '🔥');
  radio.react(sockets.a, '❤️'); // rápido demais
  assert.equal(broadcasts.filter(([e]) => e === 'radio:reaction').length, 1);
});

// ---------- chat ----------

test('chat: normaliza espaços, corta em 300 e guarda a faixa atual', () => {
  const { radio, sockets } = makeRadio([['a', 'ana'], ['b', 'bia']]);
  assert.deepEqual(radio.sendChat(sockets.a, '  bora   que essa\n é boa  '), { ok: true });
  assert.equal(radio.chat.at(-1).text, 'bora que essa é boa');
  assert.equal(radio.chat.at(-1).trackId, 't1');
  radio.sendChat(sockets.b, 'x'.repeat(500));
  assert.equal(radio.chat.at(-1).text.length, 300);
});

test('chat: recusa vazio, rápido demais e quem não está na rádio', () => {
  const { radio, sockets } = makeRadio([['a', 'ana']]);
  assert.deepEqual(radio.sendChat(sockets.a, '   '), { error: 'empty' });
  radio.sendChat(sockets.a, 'oi');
  assert.deepEqual(radio.sendChat(sockets.a, 'oi de novo'), { error: 'too_fast' });
  assert.deepEqual(radio.sendChat(fakeSocket('fora'), 'oi'), { error: 'not_listening' });
});

test('chat: guarda só as últimas 50 e quem entra recebe o histórico', () => {
  const { radio } = makeRadio([]);
  for (let i = 0; i < 60; i++) {
    const s = fakeSocket(`s${i}`);
    radio.addListener(s, 'ana');
    radio.sendChat(s, `m${i}`);
  }
  assert.equal(radio.chat.length, 50);
  assert.equal(radio.chat.at(-1).text, 'm59');

  const newcomer = fakeSocket('novo');
  radio.addListener(newcomer, 'bia');
  const history = newcomer.sent.find(([e]) => e === 'radio:chat:history');
  assert.equal(history[1].length, 50);
});

// ---------- filtros da mistura ----------

function radioWithLibrary() {
  const { radio, broadcasts } = makeRadio([['a', 'dono'], ['b', 'ana']]);
  radio.liked = new Map([
    ['dono', [{ ...track('o80'), year: 1984 }, { ...track('o00'), year: 2004 }]],
    ['ana', [{ ...track('a80'), year: 1989 }, { ...track('o00'), year: 2004 }]],
  ]);
  return { radio, broadcasts };
}

test('só o dono troca o filtro', () => {
  const { radio } = radioWithLibrary();
  assert.deepEqual(radio.setFilter('ana', { decade: 1980 }), { error: 'not_owner' });
  assert.deepEqual(radio.filter, { common: false, decade: null });
});

test('trocar o filtro refaz a fila e mantém a música atual', () => {
  const { radio, broadcasts } = radioWithLibrary();
  const playing = radio.current.id;
  assert.deepEqual(radio.setFilter('dono', { decade: 1980 }), { ok: true });
  assert.equal(radio.current.id, playing);
  assert.ok(radio.queue.length > 0);
  assert.ok(radio.queue.every((t) => ['o80', 'a80'].includes(t.id)));
  const last = broadcasts.at(-1);
  assert.equal(last[0], 'radio:state');
  assert.deepEqual(last[1].filter, { common: false, decade: 1980 });
});

test('recusa filtro que deixaria a rádio sem música', () => {
  const { radio } = radioWithLibrary();
  assert.deepEqual(radio.setFilter('dono', { decade: 1960 }), { error: 'empty' });
  assert.deepEqual(radio.filter, { common: false, decade: null });
});

test('player embutido: o ouvinte conta como ouvindo e o servidor não tenta tocar no Spotify dele', async () => {
  const { radio, sockets } = makeRadio([['s1', 'google:ana']]);
  radio.setMode(sockets.s1, { mode: 'embed' });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(radio.listeners.get('s1').mode, 'embed');
  assert.ok(!sockets.s1.sent.some(([event]) => event === 'player:error' || event === 'player:synced'));
});

test('rádio apagada: avisa quem está ouvindo, para o relógio e não toca mais nada', () => {
  const { radio, broadcasts } = makeRadio([['s1', 'ana']]);
  const playing = radio.current.id;
  radio.shutdown();
  assert.ok(broadcasts.some(([event, payload]) => event === 'radio:deleted' && payload.code === 'abc234'));
  assert.equal(radio.listeners.size, 0);
  const before = broadcasts.length;
  radio.advance();
  assert.equal(radio.current.id, playing);
  assert.equal(broadcasts.length, before);
});
