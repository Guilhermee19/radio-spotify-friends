// "Salvar nas minhas curtidas": estado do coração por faixa, com cache entre telas.
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { api, ApiError, loginUrl } from './api';
import { useToast } from './toast';

const cache = new Map<string, boolean>(); // trackId -> está nas minhas curtidas
const pending = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;

function emit() {
  version++;
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

async function load(id: string) {
  if (cache.has(id) || pending.has(id)) return;
  pending.add(id);
  try {
    const status = await api<Record<string, boolean>>(`/me/liked?ids=${encodeURIComponent(id)}`);
    cache.set(id, Boolean(status[id]));
    emit();
  } catch {
    // Sem status (ex.: Spotify fora): o coração aparece vazio e ainda dá para clicar.
  } finally {
    pending.delete(id);
  }
}

export function useLiked(trackId: string | null | undefined) {
  const toast = useToast();
  useSyncExternalStore(subscribe, () => version);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (trackId) load(trackId);
  }, [trackId]);

  const liked = trackId ? cache.get(trackId) ?? false : false;

  const toggle = useCallback(async () => {
    if (!trackId || saving) return;
    const next = !liked;
    cache.set(trackId, next); // otimista: o coração reage na hora
    emit();
    setSaving(true);
    try {
      await api(`/me/liked/${trackId}`, { method: next ? 'PUT' : 'DELETE' });
      toast(next ? 'Salva nas suas curtidas do Spotify.' : 'Removida das suas curtidas.', 'success');
    } catch (e) {
      cache.set(trackId, !next);
      emit();
      if (e instanceof ApiError && e.code === 'reauth_required') {
        toast('Para salvar músicas, o Spotify precisa de uma permissão nova. É só reconectar uma vez.', 'info', {
          label: 'Reconectar',
          onClick: () => {
            window.location.href = loginUrl('spotify');
          },
        });
      } else {
        toast('Não consegui falar com o Spotify agora. Tente de novo.', 'error');
      }
    } finally {
      setSaving(false);
    }
  }, [liked, saving, toast, trackId]);

  return { liked, toggle, saving };
}
