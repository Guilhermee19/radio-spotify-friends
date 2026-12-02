import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config, assertSpotifyConfigured } from './config.js';
import { store } from './store/index.js';
import { authorizeUrl, exchangeCode, getProfileWithToken } from './spotify.js';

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

export function publicUser(u) {
  return u && { id: u.id, name: u.display_name, avatar: u.avatar_url, premium: u.product === 'premium' };
}

export function mountAuth(app) {
  app.get('/auth/login', (req, res) => {
    assertSpotifyConfigured();
    const state = crypto.randomBytes(16).toString('hex');
    const returnTo = typeof req.query.returnTo === 'string' && req.query.returnTo.startsWith('/') ? req.query.returnTo : '/';
    pendingStates.set(state, { createdAt: Date.now(), returnTo });
    res.redirect(authorizeUrl(state));
  });

  app.get('/auth/callback', async (req, res) => {
    const { code, state, error } = req.query;
    const pending = pendingStates.get(state);
    pendingStates.delete(state);
    const fail = (reason) => res.redirect(`${config.appUrl}/#error=${encodeURIComponent(reason)}`);

    if (error) return fail(error);
    if (!pending || Date.now() - pending.createdAt > 10 * 60_000) return fail('state_invalido');

    try {
      const tokens = await exchangeCode(code);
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
      const session = signSession(profile.id);
      res.redirect(`${config.appUrl}${pending.returnTo}#session=${session}`);
    } catch (e) {
      console.error('[auth] callback falhou:', e);
      fail(e.reason || 'falha_no_login');
    }
  });

  // Limpa states abandonados
  setInterval(() => {
    for (const [s, p] of pendingStates) if (Date.now() - p.createdAt > 10 * 60_000) pendingStates.delete(s);
  }, 60_000).unref();
}
