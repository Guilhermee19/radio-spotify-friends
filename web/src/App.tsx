import { useCallback, useEffect, useState } from 'react';
import { Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import { api, consumeAuthHash, session } from './lib/api';
import { RadioProvider, useRadio } from './lib/radio';
import { Backdrop } from './components/bits';
import { Sidebar } from './components/Sidebar';
import { PlayerBar } from './components/PlayerBar';
import { CreateRadio } from './components/CreateRadio';
import { LibraryImport } from './components/LibraryImport';
import { Login } from './pages/Login';
import { Privacy } from './pages/Privacy';
import { Home } from './pages/Home';
import { RadioPage } from './pages/Radio';
import type { Library, RoomSummary, User } from './lib/types';

const authError = consumeAuthHash();

export function App() {
  if (window.location.pathname === '/privacidade') return <Privacy />;
  if (!session.get()) {
    return (
      <>
        <Backdrop image={null} />
        <Login error={authError} />
      </>
    );
  }
  return (
    <RadioProvider>
      <Shell />
    </RadioProvider>
  );
}

function Shell() {
  const [me, setMe] = useState<User | null>(null);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [creating, setCreating] = useState(false);
  const [library, setLibrary] = useState<Library | null>(null);
  const [importing, setImporting] = useState(false);
  const { state, leave, setAccount } = useRadio();
  const navigate = useNavigate();
  const location = useLocation();

  const loadRooms = useCallback(() => api<RoomSummary[]>('/rooms').then(setRooms).catch(() => {}), []);

  useEffect(() => {
    api<User>('/me').then((u) => {
      setMe(u);
      setAccount(u.account);
      if (u.account === 'google') api<Library>('/me/library').then(setLibrary).catch(() => {});
    });
    loadRooms();
    const t = setInterval(loadRooms, 20_000);
    return () => clearInterval(t);
  }, [loadRooms, setAccount]);

  const openImport = useCallback(() => setImporting(true), []);

  const logout = () => {
    leave();
    session.clear();
    window.location.href = '/';
  };

  if (!me) {
    return (
      <div className="boot">
        <Backdrop image={null} />
        <Loader2 className="spin" size={28} />
      </div>
    );
  }

  return (
    <div className={`shell ${state ? 'shell--playing' : ''}`}>
      <Backdrop image={state?.current?.image} />
      <Sidebar me={me} rooms={rooms} onCreate={() => setCreating(true)} onLogout={logout} />

      <main className="main">
        <AnimatePresence mode="wait">
          <motion.div
            key={location.pathname}
            className="route"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          >
            <Routes location={location}>
              <Route path="/" element={<Home me={me} rooms={rooms} library={library} onImport={openImport} onCreate={() => setCreating(true)} />} />
              <Route path="/r/:code" element={<RadioPage me={me} library={library} onImport={openImport} onJoined={loadRooms} />} />
              <Route path="*" element={<Home me={me} rooms={rooms} library={library} onImport={openImport} onCreate={() => setCreating(true)} />} />
            </Routes>
          </motion.div>
        </AnimatePresence>
      </main>

      <PlayerBar />

      <CreateRadio
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(room) => {
          setCreating(false);
          setRooms((r) => [...r, room]);
          navigate(`/r/${room.code}`);
        }}
      />

      <LibraryImport
        open={importing}
        onClose={() => setImporting(false)}
        onImported={(lib) => {
          setLibrary(lib);
          loadRooms();
        }}
      />
    </div>
  );
}
