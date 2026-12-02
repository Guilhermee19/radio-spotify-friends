import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

type Tone = 'info' | 'error' | 'success';
type Action = { label: string; onClick: () => void };
type Toast = { id: number; text: string; tone: Tone; action?: Action };
type Push = (text: string, tone?: Tone, action?: Action) => void;

const Ctx = createContext<Push>(() => {});

const DURATION_MS = 5000;
const DURATION_WITH_ACTION_MS = 9000; // tempo para ler e clicar

let seq = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const push = useCallback<Push>(
    (text, tone = 'info', action) => {
      const id = ++seq;
      setToasts((t) => [...t.filter((x) => x.text !== text), { id, text, tone, action }]);
      setTimeout(() => dismiss(id), action ? DURATION_WITH_ACTION_MS : DURATION_MS);
    },
    [dismiss],
  );

  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              className={`toast toast--${t.tone}`}
              initial={{ opacity: 0, y: -16, scale: 0.96, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -10, scale: 0.98, filter: 'blur(6px)' }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            >
              <span>{t.text}</span>
              {t.action && (
                <button
                  className="toast__action"
                  onClick={() => {
                    dismiss(t.id);
                    t.action!.onClick();
                  }}
                >
                  {t.action.label}
                </button>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
