import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Link2, Loader2, Plus, Search, X } from 'lucide-react';
import { api } from '../lib/api';
import { useRadio } from '../lib/radio';
import { useToast } from '../lib/toast';
import type { SearchTrack } from '../lib/types';

const LINK = /(spotify:track:|open\.spotify\.com\/(intl-[a-z-]+\/)?track\/)[A-Za-z0-9]{22}/;

const ERRORS: Record<string, string> = {
  invalid_link: 'Esse link não é de uma música do Spotify.',
  not_found: 'Não achei essa música no Spotify.',
  already_queued: 'Essa música já está na fila.',
  not_listening: 'Entre na rádio de novo para adicionar músicas.',
  timeout: 'O Spotify demorou para responder. Tente de novo.',
};

/** Busca pelo nome ou link colado: a música entra na mistura da rádio e toca a seguir. */
export function AddMusic({ onSearching }: { onSearching: (active: boolean) => void }) {
  const { addTrack } = useRadio();
  const toast = useToast();
  const [text, setText] = useState('');
  const [results, setResults] = useState<SearchTrack[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const query = text.trim();
  const isLink = LINK.test(query);
  const active = query.length >= 2 && !isLink;

  useEffect(() => onSearching(active), [active, onSearching]);

  // Busca enquanto digita (espera a pessoa parar um pouco).
  useEffect(() => {
    if (!active) {
      setResults(null);
      return;
    }
    setSearching(true);
    let cancelled = false;
    const t = setTimeout(() => {
      api<SearchTrack[]>(`/search?q=${encodeURIComponent(query)}`)
        .then((r) => !cancelled && setResults(r))
        .catch(() => !cancelled && setResults([]))
        .finally(() => !cancelled && setSearching(false));
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query, active]);

  const add = async (payload: { trackId?: string; text?: string }, key: string) => {
    setAdding(key);
    const r = await addTrack(payload);
    setAdding(null);
    if (r.ok) {
      const name = (r as { track?: { name: string } }).track?.name;
      toast(name ? `"${name}" vai tocar a seguir.` : 'Música adicionada. Vai tocar a seguir.', 'success');
      setText('');
    } else {
      toast(ERRORS[r.error || ''] || 'Não deu para adicionar agora. Tente de novo.', 'error');
    }
  };

  return (
    <div className="add-music">
      <form
        className="add-music__field"
        onSubmit={(e) => {
          e.preventDefault();
          if (isLink) add({ text: query }, 'link');
        }}
      >
        {isLink ? <Link2 size={16} /> : <Search size={16} />}
        <input
          ref={input}
          className="add-music__input"
          placeholder="Buscar música ou colar link do Spotify"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Buscar música ou colar link do Spotify"
        />
        {isLink ? (
          <button className="add-music__link" disabled={adding === 'link'}>
            {adding === 'link' ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
            Adicionar
          </button>
        ) : (
          text && (
            <button type="button" className="icon-btn" onClick={() => { setText(''); input.current?.focus(); }} aria-label="Limpar busca">
              <X size={14} />
            </button>
          )
        )}
      </form>

      <AnimatePresence initial={false}>
        {active && (
          <motion.ul
            className="search-results"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
          >
            {searching && !results && <li className="muted small pad">Buscando…</li>}
            {results?.length === 0 && <li className="muted small pad">Nada encontrado para "{query}".</li>}
            {results?.map((t) => (
              <li key={t.id} className="queue__item">
                {t.image ? <img src={t.image} alt="" loading="lazy" /> : <span className="queue__ph" />}
                <span className="queue__text">
                  <strong className="truncate">{t.name}</strong>
                  <small className="truncate">{t.artists}</small>
                </span>
                <button
                  className="icon-btn icon-btn--add"
                  onClick={() => add({ trackId: t.id }, t.id)}
                  disabled={adding !== null}
                  aria-label={`Adicionar ${t.name} na rádio`}
                  title="Adicionar na rádio"
                >
                  {adding === t.id ? <Loader2 size={16} className="spin" /> : <Plus size={18} />}
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
