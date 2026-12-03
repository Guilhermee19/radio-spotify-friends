import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, FileUp, Link2, Loader2, X } from 'lucide-react';
import { api, ApiError, connectSpotify } from '../lib/api';
import type { Library } from '../lib/types';

type Props = { open: boolean; onClose: () => void; onImported: (lib: Library) => void };

const ERRORS: Record<string, string> = {
  no_tracks: 'Não achei nenhuma música do Spotify nesse arquivo. Confira se é o CSV do Exportify ou o YourLibrary.json.',
  already_importing: 'Já estou importando suas músicas. Espere terminar.',
  SPOTIFY_BLOCKED: 'O Spotify não respondeu agora. Tente de novo em alguns minutos.',
};
const MAX_FILE_MB = 15;

/** Importa as curtidas do Spotify por arquivo (quem entra com Google não tem acesso à biblioteca pela API). */
export function LibraryImport({ open, onClose, onImported }: Props) {
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<number | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setText('');
    setFileName(null);
    setError(null);
    setResult(null);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > MAX_FILE_MB * 1024 * 1024) return setError(`O arquivo passa de ${MAX_FILE_MB} MB.`);
    setFileName(f.name);
    setText(await f.text());
    setError(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return setError('Escolha o arquivo ou cole os links das músicas.');
    setBusy(true);
    setError(null);
    try {
      await api('/me/library', { method: 'POST', body: { text } });
      // A busca dos dados das faixas roda no servidor: acompanha até terminar.
      for (;;) {
        await new Promise((r) => setTimeout(r, 1500));
        const lib = await api<Library>('/me/library');
        if (lib.importing) continue;
        if (lib.error) throw new ApiError(500, lib.error);
        setResult(lib.count);
        onImported(lib);
        break;
      }
    } catch (err) {
      const code = err instanceof ApiError ? err.code : '';
      setError(ERRORS[code] || 'Não deu para importar agora. Tente de novo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="modal-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => !busy && onClose()}>
          <motion.form
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-title"
            className="modal modal--wide glass"
            onClick={(e) => e.stopPropagation()}
            onSubmit={submit}
            initial={{ opacity: 0, scale: 0.92, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
          >
            <button type="button" className="icon-btn modal__close" onClick={onClose} disabled={busy} aria-label="Fechar">
              <X size={18} />
            </button>
            <h2 id="import-title">Suas curtidas do Spotify</h2>

            {result !== null ? (
              <>
                <p className="import-done">
                  <Check size={20} /> {result} músicas importadas. Elas já entraram na mistura das suas rádios.
                </p>
                <button type="button" className="btn btn--primary" onClick={onClose}>
                  Pronto
                </button>
              </>
            ) : (
              <>
                <button type="button" className="btn btn--spotify-soft" onClick={() => connectSpotify().catch(() => setError('Não deu para conectar agora. Tente de novo.'))} disabled={busy}>
                  <Link2 size={18} />
                  Conectar Spotify e trazer sozinho
                </button>
                <p className="muted small">
                  Funciona se a sua conta estiver liberada no app (o Spotify limita a 5 pessoas). Se não estiver, use o
                  arquivo:
                </p>

                <ol className="import-steps">
                  <li>
                    Abra o <a href="https://exportify.net" target="_blank" rel="noreferrer">Exportify</a>, entre com o
                    Spotify e clique em <b>Export</b> na linha <b>Liked Songs</b>. Ele baixa um arquivo .csv.
                  </li>
                  <li>Escolha esse arquivo aqui embaixo.</li>
                </ol>
                <p className="muted small">
                  Também serve o <b>YourLibrary.json</b> da exportação de dados do Spotify (Conta → Privacidade) ou links
                  de músicas colados, um por linha.
                </p>

                <input ref={file} type="file" accept=".csv,.json,.txt,text/csv,application/json,text/plain" hidden onChange={(e) => pick(e.target.files?.[0])} />
                <button type="button" className="btn btn--ghost" onClick={() => file.current?.click()} disabled={busy}>
                  <FileUp size={18} />
                  {fileName || 'Escolher arquivo'}
                </button>
                <textarea
                  className="input import-paste"
                  placeholder="…ou cole aqui os links das músicas (https://open.spotify.com/track/…)"
                  value={fileName ? '' : text}
                  disabled={busy || Boolean(fileName)}
                  onChange={(e) => setText(e.target.value)}
                  rows={3}
                />
                {error && <p className="import-error" role="alert">{error}</p>}
                <motion.button className="btn btn--primary" disabled={busy} whileTap={{ scale: 0.97 }}>
                  {busy && <Loader2 size={18} className="spin" />}
                  {busy ? 'Lendo suas músicas…' : 'Importar'}
                </motion.button>
              </>
            )}
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
