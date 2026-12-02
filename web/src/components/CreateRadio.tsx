import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, X } from 'lucide-react';
import { api } from '../lib/api';
import type { RoomSummary } from '../lib/types';

type Props = { open: boolean; onClose: () => void; onCreated: (room: RoomSummary) => void };

export function CreateRadio({ open, onClose, onCreated }: Props) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    const t = setTimeout(() => input.current?.focus(), 80);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      onCreated(await api<RoomSummary>('/rooms', { method: 'POST', body: { name } }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="modal-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.form
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-title"
            className="modal glass"
            onClick={(e) => e.stopPropagation()}
            onSubmit={submit}
            initial={{ opacity: 0, scale: 0.92, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
          >
            <button type="button" className="icon-btn modal__close" onClick={onClose} aria-label="Fechar">
              <X size={18} />
            </button>
            <h2 id="create-title">Nova rádio</h2>
            <p className="muted small">Dê um nome. Depois é só mandar o link de convite para os amigos.</p>
            <input
              ref={input}
              className="input input--lg"
              placeholder="Ex.: Rádio do rolê"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <motion.button className="btn btn--primary" disabled={busy} whileTap={{ scale: 0.97 }}>
              {busy && <Loader2 size={18} className="spin" />}
              Criar rádio
            </motion.button>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
