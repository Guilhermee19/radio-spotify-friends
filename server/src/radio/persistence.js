// Guarda o estado de cada rádio (faixa atual, fila e histórico) para ela voltar
// do ponto certo depois de um restart, como se tivesse continuado tocando.
import { store } from '../store/index.js';

const HISTORY_KEPT = 100;

/**
 * Avança o estado salvo pelo tempo em que o servidor ficou fora, consumindo a fila
 * salva faixa a faixa. Devolve { current, queue, history }; current = null se a
 * fila salva acabou antes de chegar em `now`.
 */
export function fastForward(saved, now = Date.now()) {
  const queue = [...(saved?.queue || [])];
  const history = [...(saved?.history || [])];
  let current = saved?.current || null;
  if (!current) return { current: null, queue, history };

  let endsAt = current.startedAt + current.durationMs;
  while (endsAt <= now) {
    history.push(current.id);
    const next = queue.shift();
    if (!next) {
      current = null;
      break;
    }
    current = { ...next, startedAt: endsAt };
    endsAt += next.durationMs;
  }
  return { current, queue, history: history.slice(-HISTORY_KEPT) };
}

let warnedMissingTable = false;

function warn(action, e) {
  const missingTable = /radio_state|42P01|PGRST205/.test(`${e.code} ${e.message}`);
  if (missingTable) {
    if (!warnedMissingTable) {
      warnedMissingTable = true;
      console.warn('[radio] tabela radio_state não existe no Supabase: rode o SQL da seção "Banco de dados" do README. Até lá, as rádios recomeçam do zero a cada restart.');
    }
    return;
  }
  console.warn(`[radio] não consegui ${action} o estado:`, e.message);
}

export async function loadRadioState(roomId) {
  try {
    return await store.getRadioState(roomId);
  } catch (e) {
    warn('ler', e);
    return null;
  }
}

export async function saveRadioState(roomId, { current, queue, history, chat = [], filter = null }) {
  try {
    await store.saveRadioState(roomId, { current, queue, history: history.slice(-HISTORY_KEPT), chat, filter });
  } catch (e) {
    warn('salvar', e);
  }
}
