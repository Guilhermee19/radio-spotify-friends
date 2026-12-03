const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '';
const KEY = 'rf_session';

/** Lê `#session=` / `#error=` que o backend devolve no fim do login e limpa a URL. */
export function consumeAuthHash(): string | null {
  const params = new URLSearchParams(location.hash.slice(1));
  const session = params.get('session');
  const error = params.get('error');
  if (session) localStorage.setItem(KEY, session);
  if (session || error) history.replaceState(null, '', location.pathname + location.search);
  return error;
}

export const session = {
  get: () => localStorage.getItem(KEY),
  clear: () => localStorage.removeItem(KEY),
};

export function loginUrl(provider: 'google' | 'spotify' = 'google', returnTo = location.pathname) {
  const path = provider === 'google' ? '/auth/google/login' : '/auth/login';
  return `${API_URL}${path}?returnTo=${encodeURIComponent(returnTo)}`;
}

export const apiUrl = API_URL;

export class ApiError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`${API_URL}/api${path}`, {
    method: init.method || 'GET',
    headers: {
      Authorization: `Bearer ${session.get()}`,
      ...(init.body !== undefined && { 'Content-Type': 'application/json' }),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    session.clear();
    location.reload();
  }
  if (!res.ok) throw new ApiError(res.status, data.error || 'erro');
  return data as T;
}
