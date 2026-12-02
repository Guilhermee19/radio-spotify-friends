// Mistura as curtidas de todos os membros em uma fila justa:
// cada pessoa entra na vez dela (round-robin) e músicas curtidas por 2+ amigos aparecem com mais frequência.

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

class Deck {
  constructor(ids) {
    this.ids = ids;
    this.cards = shuffle(ids);
  }

  /** Próxima carta não bloqueada, ou null se todas estão bloqueadas agora. */
  draw(isBlocked) {
    for (let tries = 0; tries < this.ids.length; tries++) {
      if (!this.cards.length) this.cards = shuffle(this.ids);
      const id = this.cards.pop();
      if (!isBlocked(id)) return id;
    }
    return null;
  }
}

const COMMON_CHANCE = 0.25;

/** Filtro da mistura: só as em comum e/ou uma década (1980 = anos 80). */
export const NO_FILTER = Object.freeze({ common: false, decade: null });

export function normalizeFilter(f) {
  const decade = Number(f?.decade);
  return {
    common: Boolean(f?.common),
    decade: Number.isInteger(decade) && decade % 10 === 0 && decade >= 1900 && decade <= 2100 ? decade : null,
  };
}

export const decadeOf = (track) => (track.year ? Math.floor(track.year / 10) * 10 : null);

export class Mixer {
  /**
   * @param {Map<string, Array>} likedByUser userId -> tracks
   * @param {{ common: boolean, decade: number|null }} filter
   */
  constructor(likedByUser, filter = NO_FILTER) {
    this.filter = normalizeFilter(filter);
    const all = new Map(); // id -> { track, likedBy: Set }
    for (const [userId, tracks] of likedByUser) {
      for (const t of tracks) {
        const entry = all.get(t.id) || { track: t, likedBy: new Set() };
        entry.likedBy.add(userId);
        all.set(t.id, entry);
      }
    }

    // Décadas de tudo que existe (sem filtro), para o front mostrar as opções.
    this.decades = {};
    for (const { track } of all.values()) {
      const d = decadeOf(track);
      if (d) this.decades[d] = (this.decades[d] || 0) + 1;
    }
    this.totalSize = all.size;

    const { common: onlyCommon, decade } = this.filter;
    const passes = (e) => (!onlyCommon || e.likedBy.size > 1) && (!decade || decadeOf(e.track) === decade);
    this.tracks = new Map([...all].filter(([, e]) => passes(e)));

    this.decks = [...likedByUser]
      .map(([userId, tracks]) => ({ userId, ids: tracks.filter((t) => this.tracks.has(t.id)).map((t) => t.id) }))
      .filter((d) => d.ids.length)
      .map(({ userId, ids }) => ({ userId, deck: new Deck(ids) }));
    const common = [...this.tracks.values()].filter((e) => e.likedBy.size > 1).map((e) => e.track.id);
    this.commonDeck = common.length ? new Deck(common) : null;
    this.turn = 0;
  }

  get size() {
    return this.tracks.size;
  }

  get commonCount() {
    return this.commonDeck ? this.commonDeck.ids.length : 0;
  }

  /** Próxima faixa, evitando ids em `recent` (Set). */
  next(recent) {
    if (!this.decks.length) return null;
    // Com poucas músicas na rádio não dá para evitar repetição.
    const blocked = (id) => recent.has(id) && recent.size < this.size;

    // Ordem de tentativa: às vezes as em comum, depois a pessoa da vez e, se as
    // curtidas dela já tocaram todas há pouco, as próximas pessoas da roda.
    const order = [];
    if (this.commonDeck && Math.random() < COMMON_CHANCE) order.push(this.commonDeck);
    for (let k = 0; k < this.decks.length; k++) order.push(this.decks[(this.turn + k) % this.decks.length].deck);
    this.turn++;

    let id = null;
    for (const deck of order) {
      id = deck.draw(blocked);
      if (id) break;
    }
    // Tudo tocou há pouco (rádio pequena): aí sim repete.
    if (!id) id = order[order.length - 1].draw(() => false);
    const entry = this.tracks.get(id);
    return entry ? { ...entry.track, likedBy: [...entry.likedBy] } : null;
  }
}
