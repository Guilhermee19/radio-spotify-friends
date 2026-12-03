import { config } from './config.js';
import { store } from './store/index.js';

const ACCOUNTS = 'https://accounts.spotify.com';
const API = 'https://api.spotify.com/v1';

export class SpotifyError extends Error {
  constructor(status, reason, message) {
    super(message || reason);
    this.status = status;
    this.reason = reason;
  }
}

function basicAuth() {
  const { clientId, clientSecret } = config.spotify;
  return 'Basic ' + Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
}

async function tokenRequest(params) {
  const res = await fetch(`${ACCOUNTS}/api/token`, {
    method: 'POST',
    headers: { Authorization: basicAuth(), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    // O código do login só vale uma vez: aqui não dá para tentar de novo.
    console.warn(`[spotify] /api/token respondeu sem JSON (status ${res.status}):`, text.slice(0, 200));
    throw new SpotifyError(res.status, 'SPOTIFY_BLOCKED', 'O Spotify recusou a troca do código de login');
  }
  if (!res.ok) throw new SpotifyError(res.status, data.error, data.error_description);
  return data;
}

export function authorizeUrl(state) {
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: config.spotify.clientId,
    scope: config.spotify.scopes.join(' '),
    redirect_uri: config.spotify.redirectUri,
    state,
  });
  return `${ACCOUNTS}/authorize?${q}`;
}

export function exchangeCode(code) {
  return tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: config.spotify.redirectUri });
}

// Devolve um access token válido, renovando com o refresh token quando faltar menos de 1 min.
const refreshing = new Map();
export async function getAccessToken(userId) {
  const user = await store.getUser(userId);
  if (!user) throw new SpotifyError(401, 'NO_USER');
  if (user.token_expires_at > Date.now() + 60_000) return user.access_token;

  if (!refreshing.has(userId)) {
    const p = tokenRequest({ grant_type: 'refresh_token', refresh_token: user.refresh_token })
      .then((t) =>
        store.upsertUser({
          id: userId,
          access_token: t.access_token,
          refresh_token: t.refresh_token || user.refresh_token,
          token_expires_at: Date.now() + t.expires_in * 1000,
        }),
      )
      .finally(() => refreshing.delete(userId));
    refreshing.set(userId, p);
  }
  return (await refreshing.get(userId)).access_token;
}

async function api(userId, path, { method = 'GET', body, query } = {}) {
  const token = await getAccessToken(userId);
  const url = `${API}${path}${query ? `?${new URLSearchParams(query)}` : ''}`;
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  if (res.status === 204) return null;
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    throw new SpotifyError(res.status, data?.error?.reason || `HTTP_${res.status}`, data?.error?.message);
  }
  return data;
}

/**
 * Perfil de quem acabou de logar. Às vezes o Spotify devolve uma página de verificação
 * (texto, não JSON) para chamadas vindas de servidor: espera um pouco e tenta de novo.
 */
export async function getProfileWithToken(accessToken, { fetchImpl = fetch, delays = [800, 2000] } = {}) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetchImpl(`${API}/me`, { headers: { Authorization: `Bearer ${accessToken}` } });
    const text = await res.text();
    try {
      const data = JSON.parse(text);
      if (res.ok) return data;
      throw new SpotifyError(res.status, data?.error?.reason || `HTTP_${res.status}`, data?.error?.message);
    } catch (e) {
      if (e instanceof SpotifyError) throw e;
      console.warn(`[spotify] /me respondeu sem JSON (status ${res.status}, tentativa ${attempt + 1}):`, text.slice(0, 200));
      if (attempt >= delays.length) throw new SpotifyError(res.status, 'SPOTIFY_BLOCKED', 'O Spotify recusou a consulta do perfil');
      await new Promise((r) => setTimeout(r, delays[attempt]));
    }
  }
}

function toTrack(t) {
  return {
    id: t.id,
    uri: t.uri,
    name: t.name,
    artists: t.artists.map((a) => a.name).join(', '),
    album: t.album?.name,
    image: t.album?.images?.[0]?.url || null,
    durationMs: t.duration_ms,
    year: Number.parseInt(t.album?.release_date, 10) || null, // '1987-05-01' ou '1987'
  };
}

// Token do próprio app (sem usuário), para ler dados públicos das faixas.
let appTokenCache = null; // { token, expiresAt }
async function appToken() {
  if (appTokenCache && appTokenCache.expiresAt > Date.now() + 60_000) return appTokenCache.token;
  const t = await tokenRequest({ grant_type: 'client_credentials' });
  appTokenCache = { token: t.access_token, expiresAt: Date.now() + t.expires_in * 1000 };
  return appTokenCache.token;
}

/**
 * Metadados públicos de uma faixa (nome, capa, duração), sem precisar de usuário.
 * Usado para as curtidas importadas por arquivo. Devolve null se a faixa não existe.
 */
export async function getTrackById(id, { tries = 3 } = {}) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}/tracks/${id}`, { headers: { Authorization: `Bearer ${await appToken()}` } });
    if (res.status === 429 && attempt < tries) {
      const wait = Math.min(Number(res.headers.get('retry-after')) || 2, 30);
      await new Promise((r) => setTimeout(r, wait * 1000));
      continue;
    }
    if (res.status === 400 || res.status === 404) return null;
    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new SpotifyError(res.status, 'SPOTIFY_BLOCKED', 'O Spotify recusou a consulta da faixa');
    }
    if (!res.ok) throw new SpotifyError(res.status, data?.error?.reason || `HTTP_${res.status}`, data?.error?.message);
    return data.is_local ? null : toTrack(data);
  }
}

/**
 * Curtidas lidas com um token avulso (conta Google que conectou o Spotify). O token não é
 * guardado: a leitura acontece uma vez, na hora da conexão.
 */
export async function getLikedTracksWithToken(accessToken, max = config.maxLikedPerUser) {
  const tracks = [];
  for (let offset = 0; offset < max; offset += 50) {
    const res = await fetch(`${API}/me/tracks?${new URLSearchParams({ limit: 50, offset })}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const text = await res.text();
    let page;
    try {
      page = JSON.parse(text);
    } catch {
      throw new SpotifyError(res.status, 'SPOTIFY_BLOCKED', 'O Spotify recusou a leitura das curtidas');
    }
    if (!res.ok) throw new SpotifyError(res.status, page?.error?.reason || `HTTP_${res.status}`, page?.error?.message);
    for (const item of page.items) {
      if (item.track?.uri && !item.track.is_local) tracks.push(toTrack(item.track));
    }
    if (!page.next) break;
  }
  return tracks;
}

/** Busca de faixas pelo nome, com o token do app. O modo de desenvolvimento aceita no máximo 10 por busca. */
export async function searchTracks(query, { limit = 10 } = {}) {
  const q = new URLSearchParams({ q: query, type: 'track', limit: Math.min(limit, 10), market: config.searchMarket });
  const res = await fetch(`${API}/search?${q}`, { headers: { Authorization: `Bearer ${await appToken()}` } });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new SpotifyError(res.status, 'SPOTIFY_BLOCKED', 'O Spotify recusou a busca');
  }
  if (!res.ok) throw new SpotifyError(res.status, data?.error?.reason || `HTTP_${res.status}`, data?.error?.message);
  return data.tracks.items.filter((t) => t?.uri && !t.is_local).map(toTrack);
}

export async function getLikedTracks(userId, max = config.maxLikedPerUser) {
  const tracks = [];
  for (let offset = 0; offset < max; offset += 50) {
    const page = await api(userId, '/me/tracks', { query: { limit: 50, offset } });
    for (const item of page.items) {
      if (item.track?.uri && !item.track.is_local) tracks.push(toTrack(item.track));
    }
    if (!page.next) break;
  }
  return tracks;
}

export function play(userId, { uri, positionMs, deviceId }) {
  return api(userId, '/me/player/play', {
    method: 'PUT',
    query: deviceId ? { device_id: deviceId } : undefined,
    body: { uris: [uri], position_ms: Math.max(0, Math.round(positionMs)) },
  });
}

export function pause(userId, deviceId) {
  return api(userId, '/me/player/pause', { method: 'PUT', query: deviceId ? { device_id: deviceId } : undefined });
}

export function getDevices(userId) {
  return api(userId, '/me/player/devices').then((d) => d.devices);
}

/** Quais destes ids estão nas curtidas do usuário. Devolve { id: boolean }. */
export async function likedStatus(userId, ids) {
  const flags = await api(userId, '/me/tracks/contains', { query: { ids: ids.join(',') } });
  return Object.fromEntries(ids.map((id, i) => [id, Boolean(flags[i])]));
}

export function setLiked(userId, id, liked) {
  return api(userId, '/me/tracks', { method: liked ? 'PUT' : 'DELETE', query: { ids: id } });
}

/** Login antigo, feito antes de o app pedir esta permissão: precisa reconectar. */
export function isMissingScope(e) {
  return e instanceof SpotifyError && e.status === 403 && /scope/i.test(e.message || '');
}
