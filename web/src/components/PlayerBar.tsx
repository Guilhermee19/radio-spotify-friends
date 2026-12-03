import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Headphones, PictureInPicture2, Laptop, MonitorSpeaker, Radio, Square, Volume1, Volume2, VolumeX } from 'lucide-react';
import { Cover, Equalizer } from './bits';
import { LikeButton } from './LikeButton';
import { fmt, useProgress, useRadio } from '../lib/radio';
import { api } from '../lib/api';
import { embed } from '../lib/embed';
import type { Device } from '../lib/types';

export function ListenButton({ big }: { big?: boolean }) {
  const { mode, status, listen, stop, preferred } = useRadio();
  const on = mode !== 'off';
  return (
    <motion.button
      className={`listen-btn ${big ? 'listen-btn--big' : ''} ${on ? 'is-on' : ''}`}
      whileHover={{ scale: 1.04 }}
      whileTap={{ scale: 0.94 }}
      onClick={() => (on ? stop() : listen(preferred))}
      aria-label={on ? 'Parar de ouvir' : 'Ouvir junto'}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={on ? 'on' : 'off'}
          className="listen-btn__inner"
          initial={{ opacity: 0, scale: 0.6, rotate: -30 }}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          exit={{ opacity: 0, scale: 0.6, rotate: 30 }}
          transition={{ type: 'spring', stiffness: 500, damping: 30 }}
        >
          {on ? <Square size={big ? 22 : 16} fill="currentColor" /> : <Headphones size={big ? 24 : 18} />}
          {big && <span>{on ? (status === 'connecting' ? 'Conectando…' : 'Parar') : 'Ouvir junto'}</span>}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}

export function Progress({ compact }: { compact?: boolean }) {
  const { pos, duration } = useProgress();
  const pct = duration ? (pos / duration) * 100 : 0;
  return (
    <div className={`progress ${compact ? 'progress--compact' : ''}`}>
      <span className="progress__time">{fmt(pos)}</span>
      <div className="progress__track">
        <div className="progress__fill" style={{ transform: `scaleX(${pct / 100})` }} />
        <div className="progress__glow" style={{ left: `${pct}%` }} />
      </div>
      <span className="progress__time">{fmt(duration)}</span>
    </div>
  );
}

function OutputPicker() {
  const { mode, preferred, listen } = useRadio();
  const [open, setOpen] = useState(false);
  const [devices, setDevices] = useState<Device[] | null>(null);

  useEffect(() => {
    if (!open) return;
    setDevices(null);
    api<Device[]>('/me/devices').then(setDevices).catch(() => setDevices([]));
  }, [open]);

  const pick = (prefer: 'browser' | 'connect', deviceId?: string) => {
    setOpen(false);
    listen(prefer, deviceId ?? null);
  };

  const current = mode === 'off' ? preferred : mode;

  return (
    <div className="output">
      <button className="icon-btn" onClick={() => setOpen((o) => !o)} aria-label="Onde tocar" aria-expanded={open}>
        {current === 'browser' ? <Laptop size={18} /> : <MonitorSpeaker size={18} />}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            className="popover glass"
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 500, damping: 34 }}
          >
            <p className="popover__title">Onde tocar</p>
            <button className={`popover__item ${current === 'browser' ? 'is-active' : ''}`} onClick={() => pick('browser')}>
              <Laptop size={18} />
              <span>
                <strong>Neste navegador</strong>
                <small>Toca direto aqui (Premium)</small>
              </span>
            </button>
            <button
              className={`popover__item ${current === 'connect' ? 'is-active' : ''}`}
              onClick={() => pick('connect')}
            >
              <MonitorSpeaker size={18} />
              <span>
                <strong>Meu app do Spotify</strong>
                <small>O aparelho ativo agora</small>
              </span>
            </button>
            {devices === null && <p className="muted small pad">Buscando aparelhos…</p>}
            {devices?.map((d) => (
              <button key={d.id} className="popover__item popover__item--sub" onClick={() => pick('connect', d.id)}>
                <Radio size={16} />
                <span>
                  <strong>{d.name}</strong>
                  <small>{d.type}{d.is_active ? ' · ativo' : ''}</small>
                </span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function VolumeControl() {
  const { volume, setVolume, mode } = useRadio();
  const Icon = volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  if (mode === 'connect') return null; // no modo app, o volume é o do próprio Spotify
  return (
    <label className="volume">
      <Icon size={18} />
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={volume}
        onChange={(e) => setVolume(Number(e.target.value))}
        style={{ ['--v' as string]: `${volume * 100}%` }}
        aria-label="Volume"
      />
    </label>
  );
}

/** Player embutido do Spotify, sempre visível para quem entrou com Google. Segue o relógio da rádio. */
type PipApi = { requestWindow(opts: { width: number; height: number }): Promise<Window> };
const pipApi = (window as Window & { documentPictureInPicture?: PipApi }).documentPictureInPicture;

/** Janelinha que fica por cima das outras. Como ela continua visível, o navegador não
 *  "economiza" o player e a troca de música funciona com a aba em segundo plano. */
async function openMiniPlayer(): Promise<Window> {
  const win = await pipApi!.requestWindow({ width: 380, height: 112 });
  win.document.title = 'Radio Friends';
  Object.assign(win.document.body.style, {
    margin: '0',
    padding: '16px',
    background: '#050507',
    display: 'grid',
    placeItems: 'center',
    minHeight: '100vh',
    boxSizing: 'border-box',
  });
  return win;
}

/** Player embutido do Spotify, sempre visível para quem entrou com Google. Segue o relógio da rádio. */
function EmbedHost() {
  const { state, serverNow } = useRadio();
  const el = useRef<HTMLDivElement>(null);
  const [mini, setMini] = useState<Window | null>(null);
  const cur = state?.current;

  useEffect(() => {
    embed.follow(cur ? { uri: cur.uri, startedAt: cur.startedAt, durationMs: cur.durationMs } : null);
  }, [cur]);

  // O player mora na barra ou no miniplayer. Trocar de lugar recria o player na outra janela.
  useEffect(() => {
    const parent = mini ? mini.document.body : el.current;
    if (!parent) return;
    const host = parent.ownerDocument.createElement('div'); // o Spotify troca este elemento pelo iframe
    host.style.width = '100%';
    parent.appendChild(host);
    embed.mount(host, serverNow);
    return () => {
      embed.unmount();
      host.remove();
    };
  }, [serverNow, mini]);

  // Fechou o miniplayer: o player volta para a barra. Saiu da rádio: fecha o miniplayer.
  useEffect(() => {
    if (!mini) return;
    const onClose = () => setMini(null);
    mini.addEventListener('pagehide', onClose);
    return () => mini.removeEventListener('pagehide', onClose);
  }, [mini]);
  useEffect(() => () => mini?.close(), [mini]);

  if (mini) {
    return (
      <button className="embed-mini-note" onClick={() => mini.close()} title="Trazer o player de volta para cá">
        <PictureInPicture2 size={16} /> No miniplayer · trazer de volta
      </button>
    );
  }
  return (
    <>
      <div ref={el} className="embed-host" />
      {pipApi && (
        <button
          className="icon-btn"
          onClick={() => openMiniPlayer().then(setMini).catch(() => {})}
          aria-label="Abrir miniplayer"
          title="Miniplayer: continua trocando de música com a aba em segundo plano"
        >
          <PictureInPicture2 size={18} />
        </button>
      )}
    </>
  );
}

export function PlayerBar() {
  const { state, code, mode, account } = useRadio();
  const cur = state?.current;
  const google = account === 'google';

  return (
    <AnimatePresence>
      {code && state && (
        <motion.footer
          className="player-bar glass"
          initial={{ y: 120, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 120, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 260, damping: 30 }}
        >
          <div className="player-bar__left">
          <Link to={`/r/${code}`} className="player-bar__track">
            <Cover src={cur?.image} alt={cur?.album || ''} className="cover--sm" />
            <span className="player-bar__meta">
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={cur?.id || 'none'}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.25 }}
                >
                  <strong>{cur?.name || 'Preparando a mistura…'}</strong>
                  <small>{cur?.artists || state.room.name}</small>
                </motion.span>
              </AnimatePresence>
            </span>
            {mode !== 'off' && <Equalizer />}
          </Link>
          {!google && <LikeButton trackId={cur?.id} size={18} />}
          </div>

          <div className="player-bar__center">
            <ListenButton />
            <Progress compact />
          </div>

          <div className="player-bar__right">
            <span className="live-pill">
              <i /> AO VIVO · {state.room.name}
            </span>
            {google ? (
              <EmbedHost />
            ) : (
              <>
                <OutputPicker />
                <VolumeControl />
              </>
            )}
          </div>
        </motion.footer>
      )}
    </AnimatePresence>
  );
}
