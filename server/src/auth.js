import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config, assertSpotifyConfigured, assertGoogleConfigured } from './config.js';
import { store } from './store/index.js';
import { authorizeUrl, exchangeCode, getLikedTracksWithToken, getProfileWithToken } from './spotify.js';
import { googleAuthorizeUrl, googleProfileFromCode } from './google.js';

const pendingStates = new Map(); // state -> { createdAt, returnTo }

export function signSession(userId) {
  return jwt.sign({ sub: userId }, config.sessionSecret, { expiresIn: '30d' });
}

export function verifySession(token) {
  try {
    return jwt.verify(token, config.sessionSecret).sub;
  } catch {
    return null;
  }
}

export function requireAuth(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer /, '');
  const userId = token && verifySession(token);
  if (!userId) return res.status(401).json({ error: 'unauthorized' });
  req.userId = userId;
  next();
}

/** Quem entrou com Google: as curtidas vêm de arquivo e o áudio do player embutido do Spotify. */
export const isGoogleId = (id) => String(id).startsWith('google:');

export function publicUser(u) {
  return (
    u && {
      id: u.id,
      name: u.display_name,
      avatar: u.avatar_url,
      premium: u.product === 'premium',
      account: isGoogleId(u.id) ? 'google' : 'spotify',
    }
  );
}

function startLogin(req, res, authorize, extra = {}) {
  const state = crypto.randomBytes(16).toString('hex');
  const returnTo = typeof req.query.returnTo === 'string' && req.query.returnTo.startsWith('/') ? req.query.returnTo : '/';
  pendingStates.set(state, { createdAt: Date.now(), returnTo, ...extra });
  res.redirect(authorize(state));
}

// ---------- conta Google conectando o Spotify (para trazer as curtidas sozinho) ----------
// O navegador vai ao /auth/login num redirect, sem o header da sessão: um código de uso
// único, pedido pela API já autenticada, diz de quem é a conexão.
const linkCodes = new Map(); // código -> { userId, createdAt }
const LINK_TTL_MS = 5 * 60_000;

export function createSpotifyLink(userId) {
  const code = crypto.randomBytes(16).toString('hex');
  linkCodes.set(code, { userId, createdAt: Date.now() });
  return code;
}

function takeLink(code) {
  const entry = linkCodes.get(code);
  linkCodes.delete(code);
  return entry && Date.now() - entry.createdAt < LINK_TTL_MS ? entry.userId : null;
}

let onLibrarySaved = () => {};
/** Quem guarda as curtidas avisa por aqui (as rotas refazem a mistura das rádios da pessoa). */
export function setOnLibrarySaved(fn) {
  onLibrarySaved = fn;
}

/** Confere o state, roda o login do provedor (que devolve o id do usuário) e abre a sessão no front. */
async function finishLogin(req, res, login) {
  const { code, state, error } = req.query;
  const pending = pendingStates.get(state);
  pendingStates.delete(state);
  const fail = (reason) => res.redirect(`${config.appUrl}/#error=${encodeURIComponent(reason)}`);

  if (error) return fail(error);
  if (!pending || Date.now() - pending.createdAt > 10 * 60_000) return fail('state_invalido');
  try {
    const userId = await login(code, pending);
    const imported = pending.imported != null ? `&imported=${pending.imported}` : '';
    res.redirect(`${config.appUrl}${pending.returnTo}#session=${signSession(userId)}${imported}`);
  } catch (e) {
    console.error('[auth] callback falhou:', e);
    fail(e.reason || 'falha_no_login');
  }
}

export function mountAuth(app) {
  // ---------- Spotify (contas cadastradas no painel do app) ----------
  app.get('/auth/login', (req, res) => {
    assertSpotifyConfigured();
    if (!req.query.link) return startLogin(req, res, authorizeUrl);
    const linkUserId = takeLink(String(req.query.link));
    if (!linkUserId) return res.redirect(`${config.appUrl}/#error=link_invalido`);
    startLogin(req, res, authorizeUrl, { linkUserId });
  });

  app.get('/auth/callback', (req, res) =>
    finishLogin(req, res, async (code, pending) => {
      const tokens = await exchangeCode(code);
      if (pending.linkUserId) return linkSpotify(pending, tokens.access_token);
      const profile = await getProfileWithToken(tokens.access_token);
      await store.upsertUser({
        id: profile.id,
        display_name: profile.display_name || profile.id,
        avatar_url: profile.images?.[0]?.url || null,
        product: profile.product,
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        token_expires_at: Date.now() + tokens.expires_in * 1000,
      });
      return profile.id;
    }),
  );

  /** Conta Google + Spotify: lê as curtidas agora e guarda como importadas. Não guarda o token. */
  async function linkSpotify(pending, accessToken) {
    let tracks;
    try {
      tracks = await getLikedTracksWithToken(accessToken);
    } catch (e) {
      // Conta fora da lista do app (modo de desenvolvimento do Spotify) ou bloqueio do Spotify.
      throw Object.assign(e, { reason: e.status === 403 || e.reason === 'SPOTIFY_BLOCKED' ? 'spotify_nao_liberado' : e.reason });
    }
    await store.setUserTracks(pending.linkUserId, tracks);
    await onLibrarySaved(pending.linkUserId);
    pending.imported = tracks.length;
    return pending.linkUserId;
  }

  // ---------- Google (qualquer pessoa) ----------
  app.get('/auth/google/login', (req, res) => {
    assertGoogleConfigured();
    startLogin(req, res, googleAuthorizeUrl);
  });

  app.get('/auth/google/callback', (req, res) =>
    finishLogin(req, res, async (code) => {
      const g = await googleProfileFromCode(code);
      const id = `google:${g.sub}`;
      await store.upsertUser({ id, display_name: g.name, avatar_url: g.picture, product: null });
      return id;
    }),
  );

  // Limpa states abandonados
  setInterval(() => {
    for (const [s, p] of pendingStates) if (Date.now() - p.createdAt > 10 * 60_000) pendingStates.delete(s);
  }, 60_000).unref();
}
