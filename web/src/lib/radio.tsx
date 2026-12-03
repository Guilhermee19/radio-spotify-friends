import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from './api';
import { getSocket } from './socket';
import { loadSpotifySdk, type SpotifyPlayer } from './spotify-sdk';
import { embed } from './embed';
import { useToast } from './toast';
import { useMediaControls } from './media';
import type { Account, ChatMessage, MixFilter, PlayMode, RadioState, Reaction } from './types';

const CHAT_KEPT = 100;

const CHAT_ERRORS: Record<string, string> = {
  too_fast: 'Calma! Espere um instante antes de mandar outra mensagem.',
  not_listening: 'Você saiu da rádio. Entre de novo para conversar.',
};

const FILTER_ERRORS: Record<string, string> = {
  empty: 'Nenhuma música da galera passa nesse filtro.',
  not_owner: 'Só quem criou a rádio muda a mistura.',
};

const REACTION_TTL_MS = 2600;
const MAX_REACTIONS_ON_SCREEN = 24;

type Status = 'idle' | 'connecting' | 'live';

type RadioCtx = {
  code: string | null;
  state: RadioState | null;
  joinError: string | null;
  tune: (code: string) => void;
  leave: () => void;
  serverNow: () => number;
  mode: PlayMode;
  status: Status;
  preferred: Exclude<PlayMode, 'off'>;
  listen: (prefer?: Exclude<PlayMode, 'off'>, deviceId?: string | null) => Promise<void>;
  stop: () => void;
  volume: number;
  setVolume: (v: number) => void;
  skip: () => void;
  react: (emoji: string) => void;
  reactions: Reaction[];
  chat: ChatMessage[];
  sendChat: (text: string) => Promise<boolean>;
  setFilter: (filter: MixFilter) => void;
  deleteRadio: (code: string) => Promise<void>;
  leaveRadio: (code: string) => Promise<{ deleted: boolean }>;
  addTrack: (payload: { trackId?: string; text?: string }) => Promise<{ ok?: boolean; error?: string }>;
  removeTrack: (trackId: string) => Promise<{ ok?: boolean; error?: string }>;
  moveTrack: (from: number, to: number, trackId: string) => Promise<{ ok?: boolean; error?: string }>;
  shuffleQueue: () => Promise<{ ok?: boolean; error?: string }>;
  account: Account;
  setAccount: (a: Account) => void;
};

const Ctx = createContext<RadioCtx | null>(null);

const ERRORS: Record<string, string> = {
  NO_ACTIVE_DEVICE: 'Abra o Spotify em algum aparelho (PC ou celular) e tente de novo.',
  PREMIUM_REQUIRED: 'Tocar sincronizado exige Spotify Premium. Você ainda pode acompanhar a rádio por aqui.',
  UNKNOWN: 'Não consegui tocar no Spotify agora. Tente sincronizar de novo.',
};

const PREVIEW_HINT = 'Tocando só a prévia de 30 s. Entre no Spotify neste navegador para ouvir as músicas inteiras.';

export function RadioProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const socket = getSocket();
  const [code, setCode] = useState<string | null>(null);
  const [state, setState] = useState<RadioState | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [mode, setMode] = useState<PlayMode>('off');
  const [status, setStatus] = useState<Status>('idle');
  const [volume, setVolumeState] = useState(() => Number(localStorage.getItem('rf_volume') ?? 0.8));
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [account, setAccount] = useState<Account>('spotify');
  const [savedPreferred, setPreferred] = useState<Exclude<PlayMode, 'off'>>(
    () => (localStorage.getItem('rf_mode') as 'browser' | 'connect') || 'browser',
  );
  // Conta Google não usa a Web API do Spotify: só o player embutido.
  const preferred = account === 'google' ? 'embed' : savedPreferred;

  const offset = useRef(0);
  const player = useRef<SpotifyPlayer | null>(null);
  // Aparelho do player do navegador, reaproveitado entre parar e ouvir de novo:
  // recriar o player logo depois de desligar deixa o Spotify sem achar o aparelho novo (404).
  const browserDevice = useRef<string | null>(null);
  const modeRef = useRef<{ mode: PlayMode; deviceId: string | null }>({ mode: 'off', deviceId: null });
  const codeRef = useRef<string | null>(null);

  const emitMode = useCallback(
    (m: PlayMode, deviceId: string | null = null) => {
      modeRef.current = { mode: m, deviceId };
      setMode(m);
      setStatus(m === 'off' ? 'idle' : 'connecting');
      socket.emit('player:mode', { mode: m, deviceId });
    },
    [socket],
  );

  // ---------- estado da rádio ----------
  useEffect(() => {
    const onState = (s: RadioState) => {
      offset.current = s.serverTime - Date.now();
      if (s.room.code === codeRef.current) setState(s);
    };
    const onSynced = () => setStatus('live');
    const onError = (e: { reason: string; status?: number; message?: string }) => {
      console.warn('[player] o Spotify recusou o play:', JSON.stringify(e));
      setStatus('idle');
      toast(ERRORS[e.reason] || ERRORS.UNKNOWN, 'error');
    };
    const rejoin = () => {
      if (!codeRef.current) return;
      socket.emit('radio:join', { code: codeRef.current }, () => {
        const { mode: m, deviceId } = modeRef.current;
        if (m !== 'off') socket.emit('player:mode', { mode: m, deviceId });
      });
    };
    const onReaction = (r: Reaction) => {
      setReactions((list) => [...list.slice(-(MAX_REACTIONS_ON_SCREEN - 1)), r]);
      setTimeout(() => setReactions((list) => list.filter((x) => x.id !== r.id)), REACTION_TTL_MS);
    };
    const onChatHistory = (list: ChatMessage[]) => setChat(list);
    const onChat = (m: ChatMessage) =>
      setChat((list) => (list.some((x) => x.id === m.id) ? list : [...list.slice(-(CHAT_KEPT - 1)), m]));
    socket.on('radio:state', onState);
    socket.on('radio:reaction', onReaction);
    socket.on('radio:chat:history', onChatHistory);
    socket.on('radio:chat', onChat);
    socket.on('player:synced', onSynced);
    socket.on('player:error', onError);
    socket.on('connect', rejoin);
    return () => {
      socket.off('radio:state', onState);
      socket.off('radio:reaction', onReaction);
      socket.off('radio:chat:history', onChatHistory);
      socket.off('radio:chat', onChat);
      socket.off('player:synced', onSynced);
      socket.off('player:error', onError);
      socket.off('connect', rejoin);
    };
  }, [socket, toast]);

  const tune = useCallback(
    (next: string) => {
      if (codeRef.current === next) return;
      codeRef.current = next;
      setCode(next);
      setState(null);
      setReactions([]);
      setChat([]);
      setJoinError(null);
      socket.emit('radio:join', { code: next }, (r: { error?: string }) => {
        if (r?.error) setJoinError(r.error);
        else if (modeRef.current.mode !== 'off') {
          socket.emit('player:mode', modeRef.current);
        }
      });
    },
    [socket],
  );

  // ---------- player embutido (conta Google) ----------
  useEffect(() => {
    let warned = false;
    embed.onStatus = ({ playing, preview }) => {
      if (modeRef.current.mode !== 'embed') return;
      setStatus(playing ? 'live' : 'connecting');
      if (preview && !warned) {
        warned = true;
        toast(PREVIEW_HINT, 'info', { label: 'Entrar', onClick: () => window.open('https://accounts.spotify.com/login', '_blank') });
      }
    };
    return () => {
      embed.onStatus = () => {};
    };
  }, [toast]);

  // ---------- playback ----------
  const disconnectBrowser = () => {
    player.current?.disconnect();
    player.current = null;
    browserDevice.current = null;
  };

  const startBrowser = useCallback(async (): Promise<boolean> => {
    setStatus('connecting');
    if (player.current && browserDevice.current) {
      await player.current.activateElement().catch(() => {});
      emitMode('browser', browserDevice.current);
      return true;
    }
    try {
      await loadSpotifySdk();
    } catch {
      return false;
    }
    disconnectBrowser();
    const p = new window.Spotify!.Player({
      name: 'Radio Friends',
      volume,
      getOAuthToken: (cb: (t: string) => void) => {
        api<{ accessToken: string }>('/me/token').then((r) => cb(r.accessToken));
      },
    });
    player.current = p;

    const ready = new Promise<string | null>((resolve) => {
      const timer = setTimeout(() => resolve(null), 10_000);
      p.addListener('ready', ({ device_id }) => {
        clearTimeout(timer);
        resolve(device_id);
      });
      // O aparelho caiu (rede, aba suspensa): na próxima vez cria um player novo.
      p.addListener('not_ready', () => {
        if (player.current === p) browserDevice.current = null;
      });
      p.addListener('initialization_error', () => resolve(null));
      p.addListener('account_error', () => {
        toast(ERRORS.PREMIUM_REQUIRED, 'error');
        resolve(null);
      });
      p.addListener('authentication_error', () => resolve(null));
    });

    await p.activateElement().catch(() => {});
    await p.connect();
    const deviceId = await ready;
    if (!deviceId) {
      disconnectBrowser();
      return false;
    }
    browserDevice.current = deviceId;
    emitMode('browser', deviceId);
    return true;
  }, [emitMode, toast, volume]);

  const listen = useCallback<RadioCtx['listen']>(
    async (prefer = preferred, deviceId = null) => {
      if (prefer === 'embed') {
        embed.start(); // ainda dentro do clique: o navegador exige um gesto para o primeiro play
        disconnectBrowser();
        emitMode('embed');
        return;
      }
      setPreferred(prefer);
      localStorage.setItem('rf_mode', prefer);
      if (prefer === 'browser') {
        if (await startBrowser()) return;
        toast('Este app não toca Spotify direto. Vou tocar no seu app do Spotify.', 'info');
        setPreferred('connect');
      }
      disconnectBrowser();
      emitMode('connect', deviceId);
    },
    [emitMode, preferred, startBrowser, toast],
  );

  // Parar só pausa o player do navegador; ele continua conectado para voltar na hora.
  const stop = useCallback(() => {
    embed.stop();
    player.current?.pause().catch(() => {});
    emitMode('off');
  }, [emitMode]);

  const navigate = useNavigate();

  const leave = useCallback(() => {
    disconnectBrowser();
    stop();
    socket.emit('radio:leave');
    codeRef.current = null;
    setCode(null);
    setState(null);
  }, [socket, stop]);

  const goHomeAndLeave = useCallback(() => {
    navigate('/');
    leave();
  }, [navigate, leave]);

  // Quem apaga (ou sai por último) já está saindo: o aviso "rádio apagada" é só para os outros.
  const exitingRef = useRef<string | null>(null);

  const exitRadio = useCallback(
    async <T,>(target: string, request: () => Promise<T>) => {
      exitingRef.current = target;
      let result: T;
      try {
        result = await request();
      } catch (e) {
        exitingRef.current = null;
        throw e;
      }
      if (codeRef.current === target) goHomeAndLeave();
      return result;
    },
    [goHomeAndLeave],
  );

  const deleteRadio = useCallback(
    async (target: string) => {
      await exitRadio(target, () => api(`/rooms/${target}`, { method: 'DELETE' }));
    },
    [exitRadio],
  );

  const leaveRadio = useCallback(
    (target: string) => exitRadio(target, () => api<{ deleted: boolean }>(`/rooms/${target}/leave`, { method: 'POST' })),
    [exitRadio],
  );

  // O dono apagou a rádio em que a pessoa está: volta para o início e sai dela.
  useEffect(() => {
    const onDeleted = ({ code: deleted }: { code: string }) => {
      if (deleted !== codeRef.current || deleted === exitingRef.current) return;
      goHomeAndLeave();
      toast('Esta rádio foi apagada por quem criou.', 'info');
    };
    socket.on('radio:deleted', onDeleted);
    return () => {
      socket.off('radio:deleted', onDeleted);
    };
  }, [socket, goHomeAndLeave, toast]);

  const setVolume = useCallback((v: number) => {
    setVolumeState(v);
    localStorage.setItem('rf_volume', String(v));
    player.current?.setVolume(v);
  }, []);

  const skip = useCallback(() => socket.emit('radio:skip'), [socket]);
  const react = useCallback((emoji: string) => socket.emit('radio:react', { emoji }), [socket]);
  const sendChat = useCallback(
    (text: string) =>
      new Promise<boolean>((resolve) => {
        socket.timeout(5000).emit('radio:chat', { text }, (err: Error | null, r?: { ok?: boolean; error?: string }) => {
          if (err || !r?.ok) {
            const reason = err ? 'timeout' : r?.error;
            if (reason !== 'empty') toast(CHAT_ERRORS[reason || ''] || 'Não consegui enviar. Tente de novo.', 'error');
            return resolve(false);
          }
          resolve(true);
        });
      }),
    [socket, toast],
  );
  const setFilter = useCallback(
    (filter: MixFilter) => {
      socket.timeout(5000).emit('radio:filter', filter, (err: Error | null, r?: { ok?: boolean; error?: string }) => {
        if (err || !r?.ok) toast(FILTER_ERRORS[r?.error || ''] || 'Não consegui trocar a mistura. Tente de novo.', 'error');
      });
    },
    [socket, toast],
  );
  // Adicionar/remover músicas da rádio: devolve { ok } ou { error } (timeout vira 'timeout').
  const ask = useCallback(
    (event: string, payload: unknown, ms: number) =>
      new Promise<{ ok?: boolean; error?: string }>((resolve) => {
        socket.timeout(ms).emit(event, payload, (err: Error | null, r?: { ok?: boolean; error?: string }) =>
          resolve(err ? { error: 'timeout' } : r || { error: 'failed' }),
        );
      }),
    [socket],
  );
  const addTrack = useCallback<RadioCtx['addTrack']>((payload) => ask('radio:add', payload, 15_000), [ask]);
  const removeTrack = useCallback<RadioCtx['removeTrack']>((trackId) => ask('radio:remove', { trackId }, 5000), [ask]);
  const moveTrack = useCallback<RadioCtx['moveTrack']>((from, to, trackId) => ask('radio:move', { from, to, trackId }, 5000), [ask]);
  const shuffleQueue = useCallback<RadioCtx['shuffleQueue']>(
    () =>
      new Promise((resolve) =>
        socket.timeout(5000).emit('radio:shuffle', (err: Error | null, r?: { ok?: boolean; error?: string }) =>
          resolve(err ? { error: 'timeout' } : r || { error: 'failed' }),
        ),
      ),
    [socket],
  );

  const serverNow = useCallback(() => Date.now() + offset.current, []);
  useMediaControls({ state, mode, listen: () => listen(), stop, skip, now: serverNow });

  useEffect(() => () => disconnectBrowser(), []);

  return (
    <Ctx.Provider
      value={{ code, state, joinError, tune, leave, serverNow, mode, status, preferred, listen, stop, volume, setVolume, skip, react, reactions, chat, sendChat, setFilter, deleteRadio, leaveRadio, addTrack, removeTrack, moveTrack, shuffleQueue, account, setAccount }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useRadio() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useRadio fora do RadioProvider');
  return ctx;
}

/** Posição atual da faixa em ms, atualizada a cada frame (só re-renderiza quem usa). */
export function useProgress() {
  const { state, serverNow } = useRadio();
  const [pos, setPos] = useState(0);
  useEffect(() => {
    const cur = state?.current;
    if (!cur) return setPos(0);
    let raf = 0;
    let last = -1;
    const tick = () => {
      const p = Math.min(cur.durationMs, Math.max(0, serverNow() - cur.startedAt));
      if (Math.abs(p - last) > 120) {
        last = p;
        setPos(p);
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [state?.current, serverNow]);
  return { pos, duration: state?.current?.durationMs || 0 };
}

export function fmt(ms: number) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
