import { useCallback, useEffect, useState } from 'react';
import { Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import { api, consumeAuthHash, session } from './lib/api';
import { RadioProvider, useRadio } from './lib/radio';
import { useToast } from './lib/toast';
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

const authResult = consumeAuthHash();

// Erros que voltam do login quando a pessoa já está dentro (ex.: ao conectar o Spotify).
const LINK_ERRORS: Record<string, string> = {
  spotify_nao_liberado: 'O Spotify não liberou sua conta neste app (ele limita a 5 pessoas). Importe pelo arquivo: leva 1 minuto.',
  link_invalido: 'A conexão com o Spotify expirou. Tente de novo.',
  access_denied: 'Conexão com o Spotify cancelada.',
};

export function App() {
  if (window.location.pathname === '/privacidade') return <Privacy />;
  if (!session.get()) {
    return (
      <>
        <Backdrop image={null} />
        <Login error={authResult.error} />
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
  const toast = useToast();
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

  useEffect(() => {
    const { error, imported } = authResult;
    if (imported !== null) toast(`${imported} músicas do seu Spotify entraram na mistura.`, 'success');
    else if (error) toast(LINK_ERRORS[error] || `Não deu para conectar (${error}). Tente de novo.`, 'error');
    if (error === 'spotify_nao_liberado') setImporting(true);
  }, [toast]);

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
        {/* Só animação de entrada: com AnimatePresence mode="wait", cliques rápidos deixavam a
            página antiga presa no fim da saída e a nova nunca aparecia. */}
        <motion.div
          key={location.pathname}
          className="route"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        >
          <Routes location={location}>
            <Route path="/" element={<Home me={me} rooms={rooms} library={library} onImport={openImport} onCreate={() => setCreating(true)} />} />
            <Route path="/r/:code" element={<RadioPage me={me} library={library} onImport={openImport} onJoined={loadRooms} />} />
            <Route path="*" element={<Home me={me} rooms={rooms} library={library} onImport={openImport} onCreate={() => setCreating(true)} />} />
          </Routes>
        </motion.div>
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
