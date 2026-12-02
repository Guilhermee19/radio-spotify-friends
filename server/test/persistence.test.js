import { test } from 'node:test';
import assert from 'node:assert/strict';
import './setup.js';

const { fastForward } = await import('../src/radio/persistence.js');

const track = (id, seconds) => ({ id, name: id, durationMs: seconds * 1000 });
const NOW = 1_000_000;
const saved = {
  current: { ...track('A', 100), startedAt: NOW - 30_000 },
  queue: [track('B', 60), track('C', 60)],
  history: ['x'],
};

test('servidor voltou antes da faixa acabar: continua nela', () => {
  const r = fastForward(saved, NOW);
  assert.equal(r.current.id, 'A');
  assert.equal(NOW - r.current.startedAt, 30_000);
  assert.deepEqual(r.queue.map((t) => t.id), ['B', 'C']);
});

test('servidor ficou fora: avança pela fila até a faixa certa, no segundo certo', () => {
  const later = NOW + 100_000; // A acabou em NOW+70s; B começou ali
  const r = fastForward(saved, later);
  assert.equal(r.current.id, 'B');
  assert.equal(later - r.current.startedAt, 30_000);
  assert.deepEqual(r.history, ['x', 'A']);
  assert.deepEqual(r.queue.map((t) => t.id), ['C']);
});

test('fila salva acabou enquanto estava fora: sem faixa atual', () => {
  const r = fastForward(saved, NOW + 500_000);
  assert.equal(r.current, null);
  assert.deepEqual(r.history, ['x', 'A', 'B', 'C']);
});

test('sem estado salvo', () => {
  assert.equal(fastForward(null, NOW).current, null);
});

test('não altera o objeto salvo', () => {
  const copy = structuredClone(saved);
  fastForward(saved, NOW + 100_000);
  assert.deepEqual(saved, copy);
});
