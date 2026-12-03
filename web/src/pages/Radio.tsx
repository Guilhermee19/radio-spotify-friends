import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AnimatePresence, LayoutGroup, Reorder, motion, useDragControls } from 'framer-motion';
import { Check, CircleMinus, GripVertical, Heart, Link2, Loader2, LogOut, MessageCircle, Music, Shuffle, Trash2, Users, X, type LucideIcon } from 'lucide-react';
import { FloatingReactions, ReactionBar, SkipButton } from '../components/Reactions';
import { Chat, UnreadBadge, useUnread } from '../components/Chat';
import { LikeButton } from '../components/LikeButton';
import { MixFilters } from '../components/MixFilters';
import { AddMusic } from '../components/AddMusic';

type Tab = 'queue' | 'people' | 'chat';
const TABS: { id: Tab; label: string; icon?: LucideIcon }[] = [
  { id: 'queue', label: 'A seguir' },
  { id: 'people', label: 'Galera', icon: Users },
  { id: 'chat', label: 'Chat', icon: MessageCircle },
];
import { Avatar, AvatarStack, Cover, Equalizer, Logo, likedByNames } from '../components/bits';
import { ListenButton, Progress } from '../components/PlayerBar';
import { useRadio } from '../lib/radio';
import { api, ApiError } from '../lib/api';
import { useToast } from '../lib/toast';
import type { Library, Member, RadioState, RoomSummary, Track, User } from '../lib/types';

type PageProps = { me: User; library: Library | null; onImport: () => void; onJoined: () => void };

export function RadioPage({ me, library, onImport, onJoined }: PageProps) {
  const { code = '' } = useParams();
  const { tune, state, code: active } = useRadio();
  const [room, setRoom] = useState<RoomSummary | null>(null);
  const [missing, setMissing] = useState(false);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    setRoom(null);
    setMissing(false);
    api<RoomSummary>(`/rooms/${code}`)
      .then((r) => {
        setRoom(r);
        if (r.isMember) tune(code);
      })
      .catch((e) => e instanceof ApiError && e.status === 404 && setMissing(true));
  }, [code, tune]);

  const needsImport = me.account === 'google' && library !== null && !library.count;

  const join = async () => {
    setJoining(true);
    try {
      await api(`/rooms/${code}/join`, { method: 'POST' });
      setRoom((r) => r && { ...r, isMember: true });
      tune(code);
      onJoined();
      // Conta Google sem curtidas importadas: sem isso as músicas dela não entram na mistura.
      if (needsImport) onImport();
    } finally {
      setJoining(false);
    }
  };

  if (missing) return <Center>Essa rádio não existe (ou o link está errado).</Center>;
  if (!room) return <Center><Loader2 className="spin" /></Center>;
  if (!room.isMember) return <Invite room={room} joining={joining} needsImport={needsImport} onJoin={join} />;
  if (!state || active !== code) return <Center><Loader2 className="spin" /></Center>;
  return <Station state={state} me={me} library={library} onImport={onImport} onDeleted={onJoined} />;
}

function Center({ children }: { children: React.ReactNode }) {
  return <div className="page center muted">{children}</div>;
}

type InviteProps = { room: RoomSummary; joining: boolean; needsImport: boolean; onJoin: () => void };

function Invite({ room, joining, needsImport, onJoin }: InviteProps) {
  return (
    <div className="page center">
      <motion.div
        className="invite glass"
        initial={{ opacity: 0, scale: 0.96, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 200, damping: 24 }}
      >
        <Cover src={room.current?.image} alt="" className="cover--md" />
        <p className="eyebrow">Você foi convidado para</p>
        <h1>{room.name}</h1>
        <AvatarStack users={room.members} max={6} size={32} />
        <p className="muted">
          {needsImport
            ? 'Ao entrar, você traz suas curtidas do Spotify (leva 1 minuto) e elas entram na mistura da rádio.'
            : 'Ao entrar, suas músicas curtidas no Spotify entram na mistura da rádio.'}
        </p>
        <motion.button className="btn btn--primary" onClick={onJoin} disabled={joining} whileTap={{ scale: 0.97 }}>
          {joining ? <Loader2 size={18} className="spin" /> : <Heart size={18} />}
          {joining ? 'Lendo suas curtidas…' : 'Entrar e misturar minhas curtidas'}
        </motion.button>
      </motion.div>
    </div>
  );
}

type StationProps = { state: RadioState; me: User; library: Library | null; onImport: () => void; onDeleted: () => void };

function Station({ state, me, library, onImport, onDeleted }: StationProps) {
  const toast = useToast();
  const [confirming, setConfirming] = useState<'delete' | 'leave' | null>(null);
  const { deleteRadio, leaveRadio } = useRadio();
  const isOwner = state.room.ownerId === me.id;
  const others = state.members.filter((m) => m.id !== me.id);
  const name = state.room.name;
  const closeConfirm = useCallback(() => setConfirming(null), []);

  // Quem sai por último apaga a rádio; o dono que sai passa a rádio para quem entrou primeiro.
  const leaveText = !others.length
    ? 'Você é a última pessoa aqui: ao sair, a rádio é apagada e o chat vai junto.'
    : `Suas músicas saem da mistura e, para voltar, você precisa de um novo convite.${
        isOwner ? ` A rádio passa para ${others[0].name.split(' ')[0]}.` : ''
      }`;
  const [tab, setTab] = useState<Tab>('queue');
  const unread = useUnread(tab === 'chat', me.id, state.room.code);
  const [copied, setCopied] = useState(false);
  const cur = state.current;
  const likers = cur ? likedByNames(cur.likedBy, state.members) : [];

  const copyInvite = async () => {
    await navigator.clipboard.writeText(`${location.origin}/r/${state.room.code}`);
    setCopied(true);
    toast('Link copiado. Manda pra galera!', 'success');
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="page station">
      <header className="station__head">
        <div>
          <p className="eyebrow live-text">
            <i className="live-dot" /> Rádio ao vivo
          </p>
          <h1>{state.room.name}</h1>
          <p className="muted small">
            {state.stats.tracks}
            {state.stats.tracks !== state.stats.total && ` de ${state.stats.total}`} músicas na mistura · {state.stats.common} em comum · {state.members.length}{' '}
            {state.members.length === 1 ? 'pessoa' : 'pessoas'}
          </p>
        </div>
        <div className="station__actions">
          <motion.button className="btn btn--ghost" onClick={copyInvite} whileTap={{ scale: 0.96 }}>
            {copied ? <Check size={16} /> : <Link2 size={16} />}
            Convidar
          </motion.button>
          <button className="icon-btn icon-btn--danger" onClick={() => setConfirming('leave')} aria-label="Sair da rádio" title="Sair da rádio">
            <LogOut size={18} />
          </button>
          {isOwner && (
            <button className="icon-btn icon-btn--danger" onClick={() => setConfirming('delete')} aria-label="Apagar rádio" title="Apagar rádio">
              <Trash2 size={18} />
            </button>
          )}
        </div>
      </header>

      {me.account === 'google' && library && !library.count && (
        <button className="library-card library-card--alert glass" onClick={onImport}>
          <span className="action-card__icon action-card__icon--alt">
            <Music size={22} />
          </span>
          <span>
            <strong>Suas músicas ainda não estão na mistura</strong>
            <small>Traga suas curtidas do Spotify para a rádio tocar as suas também. Leva 1 minuto.</small>
          </span>
          <span className="library-card__cta">Importar</span>
        </button>
      )}

      <MixFilters state={state} me={me} />

      <div className="station__body">
        <section className="now">
          <div className="now__art">
            <div className="now__art-inner">
              <Cover src={cur?.image} alt={cur?.album || ''} className="cover--xl" />
              {cur?.image && <div className="now__glow" style={{ backgroundImage: `url(${cur.image})` }} />}
              <FloatingReactions members={state.members} />
            </div>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={cur?.id || 'empty'}
              className="now__meta"
              initial={{ opacity: 0, y: 12, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -8, filter: 'blur(6px)' }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            >
              {cur ? (
                <>
                  <div className="now__title">
                    <h2>{cur.name}</h2>
                    {me.account === 'spotify' && <LikeButton trackId={cur.id} size={24} />}
                    {canRemove(cur, me.id, state.room.ownerId) && <RemoveTrack track={cur} size={20} />}
                  </div>
                  <p className="muted">{cur.artists}</p>
                  {likers.length > 0 && (
                    <p className="liked-by">
                      <AvatarStack users={likers} size={20} />
                      {cur.addedBy ? 'Adicionada por ' : likers.length > 1 ? 'Curtida em comum por ' : 'Curtida de '}
                      {likers.map((l) => l.name.split(' ')[0]).join(', ')}
                    </p>
                  )}
                </>
              ) : (
                <>
                  <h2>{state.loading ? 'Misturando as curtidas…' : 'Rádio em silêncio'}</h2>
                  <p className="muted">
                    {state.loading ? 'Lendo as músicas de todo mundo.' : 'Ninguém aqui tem músicas curtidas ainda.'}
                  </p>
                </>
              )}
            </motion.div>
          </AnimatePresence>

          <Progress />

          <div className="now__controls">
            <ListenButton big />
            {cur && <SkipButton state={state} me={me} />}
          </div>
          {cur && <ReactionBar emojis={state.reactions} />}
          {me.account === 'spotify' && !me.premium && (
            <p className="hint">Sua conta não é Premium: dá para acompanhar a rádio, mas o Spotify só deixa tocar sincronizado no Premium.</p>
          )}
        </section>

        <section className="side glass">
          <LayoutGroup>
            <div className="tabs" role="tablist">
              {TABS.map((t) => (
                <button key={t.id} role="tab" aria-selected={tab === t.id} className="tab" onClick={() => setTab(t.id)}>
                  {tab === t.id && <motion.span layoutId="tab-pill" className="tab__pill" transition={{ type: 'spring', stiffness: 500, damping: 36 }} />}
                  <span className="tab__label">
                    {t.icon && <t.icon size={14} />} {t.label}
                    {t.id === 'chat' && <UnreadBadge count={unread} />}
                  </span>
                </button>
              ))}
            </div>
          </LayoutGroup>

          <div className={`side__scroll ${tab === 'chat' ? 'side__scroll--chat' : ''}`}>
            {tab === 'queue' && <QueueTab state={state} me={me} />}
            {tab === 'people' && <People members={state.members} ownerId={state.room.ownerId} />}
            {tab === 'chat' && <Chat me={me} members={state.members} />}
          </div>
        </section>
      </div>
      <ConfirmDialog
        open={confirming === 'delete'}
        title={`Apagar "${name}"?`}
        text="A rádio sai do ar para todo mundo, o link de convite para de funcionar e o chat é apagado. Não dá para desfazer."
        confirmLabel="Apagar rádio"
        icon={Trash2}
        onClose={closeConfirm}
        onConfirm={async () => {
          await deleteRadio(state.room.code);
          onDeleted();
          toast(`A rádio "${name}" foi apagada.`, 'success');
        }}
      />
      <ConfirmDialog
        open={confirming === 'leave'}
        title={`Sair de "${name}"?`}
        text={leaveText}
        confirmLabel={others.length ? 'Sair da rádio' : 'Sair e apagar'}
        icon={LogOut}
        onClose={closeConfirm}
        onConfirm={async () => {
          const { deleted } = await leaveRadio(state.room.code);
          onDeleted();
          toast(deleted ? `Você saiu e a rádio "${name}" foi apagada.` : `Você saiu da rádio "${name}".`, 'success');
        }}
      />
    </div>
  );
}

/** Quem pode tirar uma música da rádio: quem curtiu, quem adicionou ou o dono (igual ao servidor). */
function canRemove(t: Pick<Track, 'likedBy' | 'addedBy'>, meId: string, ownerId: string) {
  return meId === ownerId || t.addedBy === meId || t.likedBy.includes(meId);
}

function RemoveTrack({ track, size = 16 }: { track: Track; size?: number }) {
  const { removeTrack } = useRadio();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="icon-btn icon-btn--remove"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const r = await removeTrack(track.id);
        setBusy(false);
        if (r.ok) toast(`"${track.name}" saiu da rádio.`, 'success');
        else toast(r.error === 'not_allowed' ? 'Só quem curtiu ou adicionou essa música pode tirar.' : 'Não deu para tirar agora. Tente de novo.', 'error');
      }}
      aria-label={`Tirar ${track.name} da rádio`}
      title="Tirar da rádio"
    >
      {busy ? <Loader2 size={size - 2} className="spin" /> : <CircleMinus size={size} />}
    </button>
  );
}

/** Aba "A seguir": busca/link para adicionar e a fila (some enquanto mostra os resultados da busca). */
function QueueTab({ state, me }: { state: RadioState; me: User }) {
  const [searching, setSearching] = useState(false);
  return (
    <>
      <AddMusic onSearching={setSearching} />
      {!searching && <Queue queue={state.queue} members={state.members} meId={me.id} ownerId={state.room.ownerId} />}
    </>
  );
}

/** Fila: arrastar pela capa (ou pelo ícone) muda a ordem para todo mundo; "Embaralhar" deixa aleatória. */
function Queue({ queue, members, meId, ownerId }: { queue: Track[]; members: Member[]; meId: string; ownerId: string }) {
  const { moveTrack, shuffleQueue } = useRadio();
  const toast = useToast();
  // Numa rádio pequena a mesma faixa se repete na fila: cada linha ganha uma chave única ("id#2").
  const keys = useMemo(() => {
    const seen = new Map<string, number>();
    return queue.map((t) => {
      const n = (seen.get(t.id) || 0) + 1;
      seen.set(t.id, n);
      return `${t.id}#${n}`;
    });
  }, [queue]);
  const joined = keys.join(',');
  // Ordem local enquanto arrasta; volta a seguir o servidor quando a fila muda.
  const [order, setOrder] = useState(keys);
  const dragging = useRef(false);
  useEffect(() => {
    if (!dragging.current) setOrder(joined ? joined.split(',') : []);
  }, [joined]);

  if (!queue.length) return <p className="muted small pad">A fila aparece aqui assim que a mistura ficar pronta.</p>;
  const byKey = new Map(keys.map((k, i) => [k, queue[i]]));

  const drop = async (key: string) => {
    dragging.current = false;
    const from = keys.indexOf(key);
    const to = order.indexOf(key);
    if (from < 0 || to < 0 || from === to) return;
    const r = await moveTrack(from, to, key.split('#')[0]);
    if (!r.ok) {
      setOrder(keys);
      toast(r.error === 'stale' ? 'A fila mudou enquanto você arrastava. Tente de novo.' : 'Não deu para mudar a ordem agora. Tente de novo.', 'error');
    }
  };

  const shuffle = async () => {
    const r = await shuffleQueue();
    toast(r.ok ? 'Fila embaralhada.' : 'Não deu para embaralhar agora. Tente de novo.', r.ok ? 'success' : 'error');
  };

  return (
    <>
      <div className="queue__tools">
        <span className="muted small">Arraste para mudar a ordem</span>
        <button className="chip" onClick={shuffle}>
          <Shuffle size={14} /> Embaralhar
        </button>
      </div>
      <Reorder.Group as="ul" axis="y" values={order} onReorder={setOrder} className="queue">
        <AnimatePresence initial={false}>
          {order.map((key, i) => {
            const t = byKey.get(key);
            return t ? (
              <QueueRow
                key={key}
                value={key}
                track={t}
                index={i}
                members={members}
                canRemove={canRemove(t, meId, ownerId)}
                onDragStart={() => (dragging.current = true)}
                onDrop={() => drop(key)}
              />
            ) : null;
          })}
        </AnimatePresence>
      </Reorder.Group>
    </>
  );
}

type RowProps = { value: string; track: Track; index: number; members: Member[]; canRemove: boolean; onDragStart: () => void; onDrop: () => void };

function QueueRow({ value, track: t, index, members, canRemove: removable, onDragStart, onDrop }: RowProps) {
  const controls = useDragControls();
  const likers = likedByNames(t.likedBy, members);
  // Só a capa e o ícone puxam o arraste: o resto da linha continua clicável e rolável no celular.
  const grab = (e: React.PointerEvent) => {
    e.preventDefault();
    controls.start(e);
  };
  return (
    <Reorder.Item
      value={value}
      dragListener={false}
      dragControls={controls}
      onDragStart={onDragStart}
      onDragEnd={onDrop}
      initial={{ opacity: 0, x: 16 }}
      animate={{ opacity: 1, x: 0, transition: { delay: Math.min(index, 8) * 0.025 } }}
      exit={{ opacity: 0, x: -16, height: 0, marginBottom: 0 }}
      whileDrag={{ scale: 1.03, backgroundColor: 'rgba(38,38,46,.96)', boxShadow: '0 12px 32px -8px rgba(0,0,0,.7)', zIndex: 5 }}
      transition={{ type: 'spring', stiffness: 380, damping: 34 }}
      className="queue__item"
    >
      <span className="queue__grip" onPointerDown={grab} aria-hidden>
        <GripVertical size={14} />
      </span>
      <span className="queue__handle" onPointerDown={grab} title="Arraste para mudar a ordem">
        {t.image ? <img src={t.image} alt="" loading="lazy" draggable={false} /> : <span className="queue__ph"><Logo size={16} /></span>}
      </span>
      <span className="queue__text">
        <strong className="truncate">{t.name}</strong>
        <small className="truncate">{t.artists}</small>
      </span>
      {t.addedBy ? <span className="badge badge--muted">adicionada</span> : likers.length > 1 && <span className="badge">em comum</span>}
      <AvatarStack users={likers} max={2} size={20} />
      {removable && <RemoveTrack track={t} />}
    </Reorder.Item>
  );
}

function People({ members, ownerId }: { members: Member[]; ownerId: string }) {
  const sorted = [...members].sort((a, b) => Number(b.online) - Number(a.online));
  return (
    <ul className="people">
      {sorted.map((m) => (
        <motion.li key={m.id} layout className="people__item">
          <span className="people__avatar">
            <Avatar user={m} size={38} ring={m.online} />
            {m.online && <i className="presence" />}
          </span>
          <span className="people__text">
            <strong>
              {m.name} {m.id === ownerId && <span className="badge badge--muted">dono</span>}
            </strong>
            <small>
              {m.likedCount} curtidas{m.online ? (m.mode && m.mode !== 'off' ? ' · ouvindo agora' : ' · na rádio') : ''}
            </small>
          </span>
          {m.online && m.mode && m.mode !== 'off' && <Equalizer />}
        </motion.li>
      ))}
    </ul>
  );
}

type ConfirmProps = {
  open: boolean;
  title: string;
  text: string;
  confirmLabel: string;
  icon: LucideIcon;
  onConfirm: () => Promise<void>;
  onClose: () => void;
};

/** Confirmação de uma ação sem volta (apagar ou sair da rádio). */
function ConfirmDialog({ open, title, text, confirmLabel, icon: Icon, onConfirm, onClose }: ConfirmProps) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBusy(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
    } catch {
      toast('Não deu agora. Tente de novo.', 'error');
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="modal-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => !busy && onClose()}>
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            aria-describedby="confirm-text"
            className="modal glass"
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.92, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
          >
            <button type="button" className="icon-btn modal__close" onClick={onClose} disabled={busy} aria-label="Fechar">
              <X size={18} />
            </button>
            <h2 id="confirm-title">{title}</h2>
            <p id="confirm-text" className="muted small">
              {text}
            </p>
            <div className="modal__actions">
              <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>
                Cancelar
              </button>
              <button type="button" className="btn btn--danger" onClick={confirm} disabled={busy}>
                {busy ? <Loader2 size={18} className="spin" /> : <Icon size={18} />}
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
