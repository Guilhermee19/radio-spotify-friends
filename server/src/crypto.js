// Criptografia dos tokens do Spotify em repouso (AES-256-GCM).
// Formato gravado: enc:v1:<iv>:<tag>:<ciphertext>, tudo em base64url.
// Valores sem o prefixo são tokens antigos em texto puro: são lidos normalmente
// e saem criptografados na próxima gravação, sem precisar de migração.
import crypto from 'node:crypto';

const PREFIX = 'enc:v1:';

export function parseKey(raw) {
  if (!raw) return null;
  const key = Buffer.from(raw, /^[0-9a-f]{64}$/i.test(raw) ? 'hex' : 'base64');
  if (key.length !== 32) {
    throw new Error('TOKEN_ENCRYPTION_KEY precisa ter 32 bytes (base64 ou hex). Gere com: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'base64\'))"');
  }
  return key;
}

export function isEncrypted(value) {
  return typeof value === 'string' && value.startsWith(PREFIX);
}

export function encrypt(plain, key) {
  if (!key || plain == null || isEncrypted(plain)) return plain;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return PREFIX + [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64url')).join(':');
}

export function decrypt(value, key) {
  if (!isEncrypted(value)) return value;
  if (!key) throw new Error('Há tokens criptografados no banco, mas TOKEN_ENCRYPTION_KEY não está no .env.');
  const [iv, tag, data] = value.slice(PREFIX.length).split(':').map((p) => Buffer.from(p, 'base64url'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}
