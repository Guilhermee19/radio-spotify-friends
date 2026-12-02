import { AnimatePresence, motion } from 'framer-motion';
import { SkipForward } from 'lucide-react';
import { useRadio } from '../lib/radio';
import type { Member, RadioState, User } from '../lib/types';

/** Posição horizontal estável por reação (não pula a cada render). */
function lane(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return { left: 12 + (Math.abs(h) % 76), drift: ((Math.abs(h >> 3) % 60) - 30) };
}

export function FloatingReactions({ members }: { members: Member[] }) {
  const { reactions } = useRadio();
  return (
    <div className="floaters" aria-hidden>
      <AnimatePresence>
        {reactions.map((r) => {
          const { left, drift } = lane(r.id);
          const who = members.find((m) => m.id === r.userId);
          return (
            <motion.span
              key={r.id}
              className="floater"
              style={{ left: `${left}%` }}
              initial={{ opacity: 0, y: 0, x: 0, scale: 0.4 }}
              animate={{ opacity: [0, 1, 1, 0], y: -280, x: drift, scale: [0.4, 1.25, 1, 0.9] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 2.4, ease: [0.22, 1, 0.36, 1], times: [0, 0.15, 0.7, 1] }}
            >
              <span className="floater__emoji">{r.emoji}</span>
              {who && <span className="floater__name">{who.name.split(' ')[0]}</span>}
            </motion.span>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

export function ReactionBar({ emojis }: { emojis: string[] }) {
  const { react } = useRadio();
  return (
    <div className="reaction-bar glass" role="group" aria-label="Reagir à música">
      {emojis.map((e) => (
        <motion.button
          key={e}
          className="reaction-bar__btn"
          onClick={() => react(e)}
          whileHover={{ scale: 1.2, y: -2 }}
          whileTap={{ scale: 0.8 }}
          transition={{ type: 'spring', stiffness: 600, damping: 20 }}
          aria-label={`Reagir com ${e}`}
        >
          {e}
        </motion.button>
      ))}
    </div>
  );
}

export function SkipButton({ state, me }: { state: RadioState; me: User }) {
  const { skip } = useRadio();
  const isOwner = state.room.ownerId === me.id;
  const voted = state.skip.votes.includes(me.id);
  const { votes, needed } = state.skip;

  if (isOwner) {
    return (
      <motion.button className="icon-btn icon-btn--lg" onClick={skip} whileTap={{ scale: 0.9 }} aria-label="Pular música" title="Pular agora (você é o dono)">
        <SkipForward size={20} />
      </motion.button>
    );
  }

  return (
    <motion.button
      className={`vote-btn ${voted ? 'is-voted' : ''}`}
      onClick={skip}
      whileTap={{ scale: 0.94 }}
      aria-pressed={voted}
      title={voted ? 'Tirar meu voto' : 'Votar para pular'}
    >
      <SkipForward size={16} />
      <span>{voted ? 'Votou' : 'Pular'}</span>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={`${votes.length}/${needed}`}
          className="vote-btn__count"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
        >
          {votes.length}/{needed}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}
