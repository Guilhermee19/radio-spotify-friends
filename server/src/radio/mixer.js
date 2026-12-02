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

  draw(isBlocked) {
    for (let tries = 0; tries < this.ids.length; tries++) {
      if (!this.cards.length) this.cards = shuffle(this.ids);
      const id = this.cards.pop();
      if (!isBlocked(id)) return id;
    }
    if (!this.cards.length) this.cards = shuffle(this.ids);
    return this.cards.pop() ?? null;
  }
}

const COMMON_CHANCE = 0.25;

export class Mixer {
  /** @param {Map<string, Array>} likedByUser userId -> tracks */
  constructor(likedByUser) {
    this.tracks = new Map(); // id -> { track, likedBy: Set }
    for (const [userId, tracks] of likedByUser) {
      for (const t of tracks) {
        const entry = this.tracks.get(t.id) || { track: t, likedBy: new Set() };
        entry.likedBy.add(userId);
        this.tracks.set(t.id, entry);
      }
    }
    this.decks = [...likedByUser]
      .filter(([, tracks]) => tracks.length)
      .map(([userId, tracks]) => ({ userId, deck: new Deck(tracks.map((t) => t.id)) }));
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

    let id = null;
    if (this.commonDeck && Math.random() < COMMON_CHANCE) id = this.commonDeck.draw(blocked);
    if (!id) {
      const { deck } = this.decks[this.turn % this.decks.length];
      this.turn++;
      id = deck.draw(blocked);
    }
    const entry = this.tracks.get(id);
    return entry ? { ...entry.track, likedBy: [...entry.likedBy] } : null;
  }
}
