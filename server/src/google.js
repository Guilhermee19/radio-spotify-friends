// Login com Google (OpenID Connect). Pede só "openid profile": nome e foto, sem e-mail.
import { config } from './config.js';

const AUTHORIZE = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

export function googleAuthorizeUrl(state) {
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: config.google.clientId,
    redirect_uri: config.google.redirectUri,
    scope: 'openid profile',
    state,
    prompt: 'select_account',
  });
  return `${AUTHORIZE}?${q}`;
}

/**
 * Lê o id_token. Ele vem direto do Google por HTTPS na troca do código (não passou pelo
 * navegador), então basta conferir para quem ele foi emitido, quem emitiu e a validade.
 */
export function readIdToken(idToken, now = Date.now()) {
  const part = String(idToken || '').split('.')[1];
  if (!part) throw new Error('id_token ausente');
  const claims = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  if (claims.aud !== config.google.clientId) throw new Error('id_token de outro app');
  if (!ISSUERS.includes(claims.iss)) throw new Error('id_token de outro emissor');
  if (!claims.sub || claims.exp * 1000 < now) throw new Error('id_token inválido ou vencido');
  return { sub: claims.sub, name: claims.name || claims.given_name || 'Sem nome', picture: claims.picture || null };
}

export async function googleProfileFromCode(code) {
  const res = await fetch(TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: config.google.clientId,
      client_secret: config.google.clientSecret,
      redirect_uri: config.google.redirectUri,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error_description || 'troca do código falhou'), { reason: data.error || 'google_falhou' });
  return readIdToken(data.id_token);
}
