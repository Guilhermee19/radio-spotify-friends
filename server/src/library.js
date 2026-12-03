// Curtidas importadas por arquivo, para quem entra com Google: o Spotify não deixa ler a
// biblioteca de quem não está cadastrado no app, então a pessoa exporta e envia.
// Aceita qualquer texto com links/URIs de faixas: CSV do Exportify, YourLibrary.json da
// exportação de dados do Spotify ou uma lista de links colada.
import { config } from './config.js';
import { getTrackById } from './spotify.js';

const TRACK = /(?:spotify:track:|open\.spotify\.com\/(?:intl-[a-z-]+\/)?track\/)([A-Za-z0-9]{22})/g;

export function extractTrackIds(text, max = config.maxLikedPerUser) {
  const ids = [];
  const seen = new Set();
  for (const m of String(text || '').matchAll(TRACK)) {
    if (seen.has(m[1])) continue;
    seen.add(m[1]);
    ids.push(m[1]);
    if (ids.length >= max) break;
  }
  return ids;
}

const known = new Map(); // id -> faixa (dados públicos não mudam: vale para todo mundo)

/** Busca os dados de cada faixa no Spotify, com poucas chamadas em paralelo. Mantém a ordem. */
export async function resolveTracks(ids, { fetchTrack = getTrackById, concurrency = 4 } = {}) {
  const out = new Array(ids.length).fill(null);
  let next = 0;
  let failure = null;
  async function worker() {
    while (next < ids.length && !failure) {
      const i = next++;
      const id = ids[i];
      if (!known.has(id)) {
        try {
          const t = await fetchTrack(id);
          if (t?.durationMs) known.set(id, t);
        } catch (e) {
          failure = e; // ex.: Spotify recusando o app: não adianta insistir nas outras
        }
      }
      out[i] = known.get(id) || null;
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, ids.length) }, worker));
  const tracks = out.filter(Boolean);
  if (failure && !tracks.length) throw failure;
  return tracks;
}
