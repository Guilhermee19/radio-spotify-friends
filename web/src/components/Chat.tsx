import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUp, MessageCircle } from 'lucide-react';
import { Avatar } from './bits';
import { useRadio } from '../lib/radio';
import type { ChatMessage, Member, User } from '../lib/types';

const GROUP_WINDOW_MS = 3 * 60_000;
const MAX_CHARS = 300;
const NEAR_BOTTOM_PX = 80;

const time = (at: number) => new Date(at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** Mensagens seguidas da mesma pessoa em poucos minutos viram um grupo (estilo iMessage). */
function startsGroup(list: ChatMessage[], i: number) {
  const prev = list[i - 1];
  return !prev || prev.userId !== list[i].userId || list[i].at - prev.at > GROUP_WINDOW_MS;
}

export function Chat({ me, members }: { me: User; members: Member[] }) {
  const { chat, sendChat } = useRadio();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const input = useRef<HTMLInputElement>(null);

  const onScroll = () => {
    const el = scroller.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
  };

  // Desce junto com a conversa, a menos que a pessoa tenha rolado para ler o histórico.
  useLayoutEffect(() => {
    const el = scroller.current;
    const last = chat[chat.length - 1];
    if (el && (stick.current || last?.userId === me.id)) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [chat, me.id]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
    input.current?.focus({ preventScroll: true });
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    const ok = await sendChat(text);
    setSending(false);
    if (ok) setText('');
    input.current?.focus();
  };

  const nameOf = (id: string) => members.find((m) => m.id === id);

  return (
    <div className="chat">
      <div className="chat__list" ref={scroller} onScroll={onScroll} role="log" aria-live="polite" aria-label="Mensagens da rádio">
        {!chat.length && (
          <div className="chat__empty">
            <MessageCircle size={28} />
            <p>Ninguém falou nada ainda.</p>
            <small>Comente a música que está tocando.</small>
          </div>
        )}
        <AnimatePresence initial={false}>
          {chat.map((m, i) => {
            const mine = m.userId === me.id;
            const first = startsGroup(chat, i);
            const author = nameOf(m.userId);
            return (
              <motion.div
                key={m.id}
                layout="position"
                className={`msg ${mine ? 'msg--mine' : ''} ${first ? 'msg--first' : ''}`}
                initial={{ opacity: 0, y: 10, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ type: 'spring', stiffness: 500, damping: 34 }}
              >
                {!mine && (
                  <span className="msg__avatar">{first && author && <Avatar user={author} size={26} />}</span>
                )}
                <div className="msg__body">
                  {first && (
                    <span className="msg__meta">
                      {!mine && <strong>{author?.name.split(' ')[0] || 'Alguém'}</strong>}
                      <time dateTime={new Date(m.at).toISOString()}>{time(m.at)}</time>
                    </span>
                  )}
                  <p className="msg__bubble" title={time(m.at)}>
                    {m.text}
                  </p>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      <form className="chat__composer" onSubmit={submit}>
        <input
          ref={input}
          className="input"
          placeholder="Mensagem para a galera"
          value={text}
          maxLength={MAX_CHARS}
          onChange={(e) => setText(e.target.value)}
          aria-label="Mensagem"
        />
        <motion.button
          className="chat__send"
          disabled={!text.trim() || sending}
          whileTap={{ scale: 0.88 }}
          aria-label="Enviar"
        >
          <ArrowUp size={18} strokeWidth={2.5} />
        </motion.button>
      </form>
    </div>
  );
}

/** Quantas mensagens de outras pessoas chegaram desde a última vez que o chat ficou aberto. */
/** Mensagens novas desde a última vez que a pessoa abriu o chat desta rádio (lembra entre visitas). */
export function useUnread(open: boolean, meId: string, code: string) {
  const { chat } = useRadio();
  const key = `rf_chat_seen_${code}`;
  const [seenAt, setSeenAt] = useState(() => Number(localStorage.getItem(key)) || Date.now());
  const latest = chat[chat.length - 1]?.at || 0;

  useEffect(() => {
    if (!open) return;
    const now = Math.max(latest, Date.now());
    setSeenAt(now);
    localStorage.setItem(key, String(now));
  }, [open, latest, key]);

  return open ? 0 : chat.filter((m) => m.at > seenAt && m.userId !== meId).length;
}

export function UnreadBadge({ count }: { count: number }) {
  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.span
          className="unread"
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          exit={{ scale: 0 }}
          transition={{ type: 'spring', stiffness: 600, damping: 24 }}
        >
          {count > 99 ? '99+' : count}
        </motion.span>
      )}
    </AnimatePresence>
  );
}
