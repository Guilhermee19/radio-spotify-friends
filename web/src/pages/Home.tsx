import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Music, Plus, Sparkles } from 'lucide-react';
import { AvatarStack, Cover, Equalizer } from '../components/bits';
import type { Library, RoomSummary, User } from '../lib/types';

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'Boa madrugada';
  if (h < 12) return 'Bom dia';
  if (h < 18) return 'Boa tarde';
  return 'Boa noite';
}

/** Aceita o código puro ou o link de convite inteiro. */
function parseCode(input: string) {
  const m = input.trim().match(/(?:\/r\/)?([a-z0-9]{6})\/?$/i);
  return m ? m[1].toLowerCase() : null;
}

type Props = { me: User; rooms: RoomSummary[]; library: Library | null; onImport: () => void; onCreate: () => void };

export function Home({ me, rooms, library, onImport, onCreate }: Props) {
  const navigate = useNavigate();
  const [invite, setInvite] = useState('');
  const code = parseCode(invite);

  return (
    <div className="page">
      <motion.header className="home-hero" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
        <p className="eyebrow">{greeting()}, {me.name.split(' ')[0]}</p>
        <h1>
          O que a galera vai <span className="grad">ouvir hoje</span>?
        </h1>
      </motion.header>

      <div className="home-actions">
        <motion.button className="action-card glass" onClick={onCreate} whileHover={{ y: -3 }} whileTap={{ scale: 0.98 }}>
          <span className="action-card__icon">
            <Plus size={22} />
          </span>
          <span>
            <strong>Criar uma rádio</strong>
            <small>Suas curtidas entram na mistura na hora</small>
          </span>
        </motion.button>

        <form
          className="action-card glass"
          onSubmit={(e) => {
            e.preventDefault();
            if (code) navigate(`/r/${code}`);
          }}
        >
          <span className="action-card__icon action-card__icon--alt">
            <Sparkles size={22} />
          </span>
          <input
            className="input"
            placeholder="Cole o link ou código do convite"
            value={invite}
            onChange={(e) => setInvite(e.target.value)}
          />
          <motion.button className="icon-btn icon-btn--solid" disabled={!code} whileTap={{ scale: 0.9 }} aria-label="Entrar">
            <ArrowRight size={18} />
          </motion.button>
        </form>
      </div>

      {me.account === 'google' && (
        <motion.button className="library-card glass" onClick={onImport} whileHover={{ y: -2 }} whileTap={{ scale: 0.99 }}>
          <span className="action-card__icon action-card__icon--alt">
            <Music size={22} />
          </span>
          <span>
            <strong>
              {library?.count ? `${library.count} músicas suas na mistura` : 'Traga suas curtidas do Spotify'}
            </strong>
            <small>
              {library?.count
                ? 'Curtiu mais coisa? Importe de novo para atualizar.'
                : 'Sem elas, você ouve a rádio mas não entra na mistura. Leva 1 minuto.'}
            </small>
          </span>
          <span className="library-card__cta">{library?.count ? 'Atualizar' : 'Importar'}</span>
        </motion.button>
      )}

      <h2 className="section-title">Suas rádios</h2>
      {rooms.length ? (
        <div className="grid">
          {rooms.map((r, i) => (
            <motion.button
              key={r.code}
              className="radio-card"
              onClick={() => navigate(`/r/${r.code}`)}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              whileHover={{ y: -4 }}
            >
              <Cover src={r.current?.image} alt="" />
              <span className="radio-card__live">
                <Equalizer size={10} /> {r.online > 0 ? `${r.online} ouvindo` : 'no ar'}
              </span>
              <strong>{r.name}</strong>
              <small className="truncate">{r.current ? `${r.current.name} · ${r.current.artists}` : 'Montando a mistura…'}</small>
              <AvatarStack users={r.members} size={22} />
            </motion.button>
          ))}
        </div>
      ) : (
        <p className="empty glass">Você ainda não está em nenhuma rádio. Crie uma e mande o link para os amigos.</p>
      )}
    </div>
  );
}
