import { motion } from 'framer-motion';
import { Heart, Infinity as InfinityIcon, Users } from 'lucide-react';
import { Logo } from '../components/bits';
import { loginUrl } from '../lib/api';

const features = [
  { icon: Heart, title: 'Suas curtidas, misturadas', text: 'Cada amigo entra com as músicas que curtiu. A rádio reveza entre todos.' },
  { icon: Users, title: 'Todo mundo no mesmo segundo', text: 'Quem entra cai na mesma faixa, no mesmo ponto. Como uma Jam.' },
  { icon: InfinityIcon, title: 'Sempre no ar', text: 'A rádio não depende de ninguém online. Ela continua tocando sozinha.' },
];

const rise = {
  hidden: { opacity: 0, y: 24, filter: 'blur(8px)' },
  show: (i: number) => ({
    opacity: 1,
    y: 0,
    filter: 'blur(0px)',
    transition: { delay: 0.1 + i * 0.08, duration: 0.8, ease: [0.22, 1, 0.36, 1] },
  }),
};

export function Login({ error }: { error?: string | null }) {
  return (
    <main className="login">
      <motion.div className="login__card" initial="hidden" animate="show">
        <motion.div custom={0} variants={rise} className="login__logo">
          <Logo size={72} />
        </motion.div>
        <motion.h1 custom={1} variants={rise}>
          A rádio da sua <span className="grad">galera</span>.
        </motion.h1>
        <motion.p custom={2} variants={rise} className="login__lead">
          Junte as músicas curtidas dos seus amigos numa rádio 24h que toca sincronizada para todo mundo.
        </motion.p>

        <motion.a custom={3} variants={rise} href={loginUrl()} className="btn btn--spotify" whileTap={{ scale: 0.97 }}>
          <SpotifyGlyph />
          Entrar com Spotify
        </motion.a>
        {error && (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="login__error">
            Não deu para entrar ({error}). Tente de novo.
          </motion.p>
        )}

        <div className="login__features">
          {features.map((f, i) => (
            <motion.div key={f.title} custom={4 + i} variants={rise} className="feature glass">
              <f.icon size={20} />
              <strong>{f.title}</strong>
              <p>{f.text}</p>
            </motion.div>
          ))}
        </div>
      </motion.div>
    </main>
  );
}

function SpotifyGlyph() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden fill="currentColor">
      <path d="M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24Zm5.5 17.3a.75.75 0 0 1-1 .25c-2.85-1.74-6.43-2.13-10.66-1.17a.75.75 0 1 1-.33-1.46c4.62-1.06 8.6-.6 11.74 1.33.36.22.47.69.25 1.05Zm1.47-3.26a.94.94 0 0 1-1.29.31c-3.26-2-8.23-2.59-12.08-1.42a.94.94 0 1 1-.55-1.8c4.4-1.33 9.88-.68 13.6 1.62.45.27.59.85.32 1.29Zm.13-3.4C15.2 8.32 8.77 8.1 5.06 9.23a1.13 1.13 0 1 1-.66-2.16c4.26-1.29 11.34-1.04 15.82 1.62a1.13 1.13 0 0 1-1.12 1.95Z" />
    </svg>
  );
}
