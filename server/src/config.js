const env = process.env;

export const config = {
  port: Number(env.PORT || 4000),
  host: env.HOST || undefined, // ex.: 127.0.0.1 atrás de um proxy (nginx) numa VPS
  appUrl: (env.APP_URL || 'http://127.0.0.1:5173').replace(/\/$/, ''),
  sessionSecret: env.SESSION_SECRET || 'dev-secret-change-me',
  tokenEncryptionKey: env.TOKEN_ENCRYPTION_KEY || '',
  maxLikedPerUser: Number(env.MAX_LIKED_PER_USER || 500),
  searchMarket: env.SEARCH_MARKET || 'BR', // país usado na busca de músicas (disponibilidade)
  spotify: {
    clientId: env.SPOTIFY_CLIENT_ID || '',
    clientSecret: env.SPOTIFY_CLIENT_SECRET || '',
    redirectUri: env.SPOTIFY_REDIRECT_URI || 'http://127.0.0.1:4000/auth/callback',
    scopes: [
      'user-read-private',
      'user-read-email',
      'user-library-read',
      'streaming',
      'user-read-playback-state',
      'user-modify-playback-state',
      'user-library-modify', // "salvar nas minhas curtidas"
    ],
  },
  // Login com Google: só identifica a pessoa (nome e foto). O áudio continua sendo do Spotify.
  google: {
    clientId: env.GOOGLE_CLIENT_ID || '',
    clientSecret: env.GOOGLE_CLIENT_SECRET || '',
    redirectUri: env.GOOGLE_REDIRECT_URI || 'http://127.0.0.1:4000/auth/google/callback',
  },
  supabase: {
    url: env.SUPABASE_URL || '',
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY || '',
  },
};

export function assertSpotifyConfigured() {
  if (!config.spotify.clientId || !config.spotify.clientSecret) {
    throw new Error('SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET não configurados no server/.env');
  }
}

export function assertGoogleConfigured() {
  if (!config.google.clientId || !config.google.clientSecret) {
    throw new Error('GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET não configurados no server/.env');
  }
}
