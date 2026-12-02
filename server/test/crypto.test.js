import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { parseKey, encrypt, decrypt, isEncrypted } from '../src/crypto.js';

const key = parseKey(crypto.randomBytes(32).toString('base64'));

test('criptografa e abre de volta', () => {
  const enc = encrypt('BQD-token-123', key);
  assert.ok(isEncrypted(enc));
  assert.ok(!enc.includes('BQD-token-123'));
  assert.equal(decrypt(enc, key), 'BQD-token-123');
});

test('o mesmo token gera cifras diferentes (IV aleatório)', () => {
  assert.notEqual(encrypt('abc', key), encrypt('abc', key));
});

test('não criptografa duas vezes', () => {
  const enc = encrypt('abc', key);
  assert.equal(encrypt(enc, key), enc);
});

test('token adulterado é rejeitado', () => {
  const parts = encrypt('abc', key).split(':');
  parts[4] = parts[4].startsWith('A') ? `B${parts[4].slice(1)}` : `A${parts[4].slice(1)}`;
  assert.throws(() => decrypt(parts.join(':'), key));
});

test('outra chave não abre', () => {
  const other = parseKey(crypto.randomBytes(32).toString('hex'));
  assert.throws(() => decrypt(encrypt('abc', key), other));
});

test('token antigo em texto puro passa direto', () => {
  assert.equal(decrypt('PLAIN-TOKEN', key), 'PLAIN-TOKEN');
});

test('sem chave: não criptografa, e avisa se achar token criptografado', () => {
  assert.equal(encrypt('abc', null), 'abc');
  assert.throws(() => decrypt(encrypt('abc', key), null), /TOKEN_ENCRYPTION_KEY/);
});

test('chave com tamanho errado é recusada', () => {
  assert.throws(() => parseKey('curta'), /32 bytes/);
  assert.equal(parseKey(''), null);
});
