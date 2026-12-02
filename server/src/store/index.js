import { config } from '../config.js';
import { parseKey, encrypt, decrypt } from '../crypto.js';

const useSupabase = Boolean(config.supabase.url && config.supabase.serviceKey);

const raw = useSupabase
  ? (await import('./supabase.js')).supabaseStore
  : (await import('./local.js')).localStore;

const key = parseKey(config.tokenEncryptionKey);
if (!key) {
  console.warn('[store] TOKEN_ENCRYPTION_KEY não definida: tokens do Spotify ficam em texto puro no banco. Defina em produção.');
}

const TOKEN_FIELDS = ['access_token', 'refresh_token'];

function mapTokens(user, fn) {
  if (!user) return user;
  const out = { ...user };
  for (const f of TOKEN_FIELDS) if (out[f] != null) out[f] = fn(out[f], key);
  return out;
}

// O resto do servidor só vê tokens em texto puro; o banco só vê tokens criptografados.
export const store = {
  ...raw,
  async getUser(id) {
    return mapTokens(await raw.getUser(id), decrypt);
  },
  async getUsers(ids) {
    return (await raw.getUsers(ids)).map((u) => mapTokens(u, decrypt));
  },
  async upsertUser(user) {
    return mapTokens(await raw.upsertUser(mapTokens(user, encrypt)), decrypt);
  },
};
