// Controles de fora da página:
// - Media Session: teclas de mídia do teclado e o painel de mídia do Windows/macOS/celular.
// - window.__radioFriends: ponte que o app de PC (Tauri) chama pelos atalhos globais e pela bandeja.
import { useEffect, useRef } from 'react';
import type { PlayMode, RadioState } from './types';

type Controls = {
  state: RadioState | null;
  mode: PlayMode;
  listen: () => void;
  stop: () => void;
  skip: () => void;
  now: () => number; // relógio do servidor
};

declare global {
  interface Window {
    __radioFriends?: { toggle: () => void; skip: () => void };
  }
}

export function useMediaControls({ state, mode, listen, stop, skip, now }: Controls) {
  // As ações leem sempre a versão mais nova, sem refazer os handlers a cada render.
  const latest = useRef({ state, mode, listen, stop, skip });
  latest.current = { state, mode, listen, stop, skip };

  useEffect(() => {
    const toggle = () => {
      const c = latest.current;
      if (!c.state) return; // fora de uma rádio não há o que tocar
      if (c.mode === 'off') c.listen();
      else c.stop();
    };
    const doSkip = () => {
      if (latest.current.state?.current) latest.current.skip();
    };
    window.__radioFriends = { toggle, skip: doSkip };

    const ms = 'mediaSession' in navigator ? navigator.mediaSession : null;
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => latest.current.mode === 'off' && toggle()],
      ['pause', () => latest.current.mode !== 'off' && toggle()],
      ['stop', () => latest.current.mode !== 'off' && toggle()],
      ['nexttrack', doSkip],
    ];
    for (const [action, handler] of handlers) {
      try {
        ms?.setActionHandler(action, handler);
      } catch {
        // navegador sem suporte a esta ação
      }
    }
    return () => {
      delete window.__radioFriends;
      for (const [action] of handlers) {
        try {
          ms?.setActionHandler(action, null);
        } catch {
          /* idem */
        }
      }
    };
  }, []);

  // Capa, nome e progresso da música no painel de mídia do sistema.
  const cur = state?.current;
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    if (!cur) {
      ms.metadata = null;
      return;
    }
    ms.metadata = new MediaMetadata({
      title: cur.name,
      artist: cur.artists,
      album: state ? `${cur.album} · ${state.room.name}` : cur.album,
      artwork: cur.image ? [{ src: cur.image, sizes: '640x640', type: 'image/jpeg' }] : [],
    });
    try {
      ms.setPositionState({
        duration: cur.durationMs / 1000,
        position: Math.min(cur.durationMs, Math.max(0, now() - cur.startedAt)) / 1000,
        playbackRate: 1,
      });
    } catch {
      // relógio local muito fora do servidor: sem barra de progresso, sem problema
    }
  }, [cur?.id, cur?.startedAt, state?.room.name]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = mode === 'off' ? 'paused' : 'playing';
  }, [mode]);
}
