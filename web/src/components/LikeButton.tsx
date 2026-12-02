import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Heart } from 'lucide-react';
import { useLiked } from '../lib/liked';

const PARTICLES = 8;

export function LikeButton({ trackId, size = 22 }: { trackId: string | null | undefined; size?: number }) {
  const { liked, toggle, saving } = useLiked(trackId);
  const [burst, setBurst] = useState(0);

  if (!trackId) return null;

  const onClick = () => {
    if (!liked) setBurst((b) => b + 1);
    toggle();
  };

  return (
    <motion.button
      className={`like-btn ${liked ? 'is-liked' : ''}`}
      style={{ width: size + 16, height: size + 16 }}
      onClick={onClick}
      disabled={saving}
      whileTap={{ scale: 0.8 }}
      aria-pressed={liked}
      aria-label={liked ? 'Remover das minhas curtidas' : 'Salvar nas minhas curtidas'}
      title={liked ? 'Remover das minhas curtidas' : 'Salvar nas minhas curtidas'}
    >
      <motion.span
        key={liked ? 'on' : 'off'}
        className="like-btn__icon"
        initial={liked ? { scale: 0.3 } : false}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 520, damping: 14 }}
      >
        <Heart size={size} fill={liked ? 'currentColor' : 'none'} strokeWidth={2} />
      </motion.span>

      <AnimatePresence>
        {burst > 0 && (
          <motion.span key={burst} className="like-btn__burst" aria-hidden>
            {Array.from({ length: PARTICLES }, (_, i) => {
              const angle = (i / PARTICLES) * Math.PI * 2;
              const distance = size * 1.1;
              return (
                <motion.i
                  key={i}
                  initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
                  animate={{ x: Math.cos(angle) * distance, y: Math.sin(angle) * distance, scale: 0, opacity: 0 }}
                  transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                />
              );
            })}
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
}
