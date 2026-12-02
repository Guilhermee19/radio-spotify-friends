import { NavLink, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Home, LogOut, Plus } from 'lucide-react';
import { Avatar, Equalizer, Logo } from './bits';
import { useRadio } from '../lib/radio';
import type { RoomSummary, User } from '../lib/types';

type Props = { me: User; rooms: RoomSummary[]; onCreate: () => void; onLogout: () => void };

export function Sidebar({ me, rooms, onCreate, onLogout }: Props) {
  const { code, mode } = useRadio();
  const navigate = useNavigate();

  return (
    <aside className="sidebar glass">
      <button className="brand" onClick={() => navigate('/')}>
        <Logo />
        <span>Radio Friends</span>
      </button>

      <nav className="sidebar__nav">
        <NavLink to="/" end className="nav-item">
          <Home size={20} />
          Início
        </NavLink>
      </nav>

      <div className="sidebar__section">
        <div className="sidebar__title">
          <span>Suas rádios</span>
          <motion.button whileTap={{ scale: 0.9 }} className="icon-btn" onClick={onCreate} aria-label="Criar rádio">
            <Plus size={18} />
          </motion.button>
        </div>

        <ul className="room-list">
          {rooms.map((r, i) => (
            <motion.li
              key={r.code}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.04 }}
            >
              <NavLink to={`/r/${r.code}`} className="room-item">
                <span className="room-item__art">
                  {r.current?.image ? <img src={r.current.image} alt="" /> : <Logo size={20} />}
                </span>
                <span className="room-item__text">
                  <strong>{r.name}</strong>
                  <small>{r.members.length} {r.members.length === 1 ? 'pessoa' : 'pessoas'}</small>
                </span>
                {code === r.code && mode !== 'off' && <Equalizer />}
              </NavLink>
            </motion.li>
          ))}
          {!rooms.length && <li className="muted small pad">Nenhuma rádio ainda. Crie a primeira.</li>}
        </ul>
      </div>

      <div className="me-chip">
        <Avatar user={me} size={30} />
        <span className="me-chip__name">{me.name}</span>
        <button className="icon-btn" onClick={onLogout} aria-label="Sair">
          <LogOut size={16} />
        </button>
      </div>
    </aside>
  );
}
