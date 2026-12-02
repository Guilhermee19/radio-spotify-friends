import { Mixer } from './mixer.js';
import { store } from '../store/index.js';
import { getLikedTracks, play } from '../spotify.js';
import { publicUser } from '../auth.js';
import { fastForward, loadRadioState, saveRadioState } from './persistence.js';

const LIKED_TTL = 6 * 60 * 60_000;
const QUEUE_SIZE = 20;
const REACTIONS = ['🔥', '❤️', '😂', '🕺', '👏', '🤯'];
const REACTION_COOLDOWN_MS = 500;
const likedCache = new Map(); // userId -> { tracks, fetchedAt }

async function likedFor(userId, force = false) {
  const cached = likedCache.get(userId);
  if (!force && cached && Date.now() - cached.fetchedAt < LIKED_TTL) return cached.tracks;
  try {
    const tracks = await getLikedTracks(userId);
    likedCache.set(userId, { tracks, fetchedAt: Date.now() });
    return tracks;
  } catch (e) {
    console.warn(`[radio] não consegui ler as curtidas de ${userId}:`, e.reason || e.message);
    return cached ? cached.tracks : [];
  }
}

/** Uma rádio: fila contínua com relógio no servidor. Continua tocando mesmo sem ninguém ouvindo. */
export class Radio {
  constructor(room, io) {
    this.room = room;
    this.io = io;
    this.channel = `radio:${room.code}`;
    this.mixer = new Mixer(new Map());
    this.members = [];
    this.queue = [];
    this.history = [];
    this.current = null; // track + startedAt
    this.timer = null;
    this.listeners = new Map(); // socketId -> { socket, userId, mode, deviceId, lastReactAt }
    this.skipVotes = new Set(); // userIds que votaram para pular a faixa atual
    this.loading = null;
    this.restored = false;
  }

  async load({ force = false } = {}) {
    if (this.loading) return this.loading;
    this.loading = (async () => {
      const ids = await store.listMemberIds(this.room.id);
      const users = await store.getUsers(ids);
      const liked = new Map();
      await Promise.all(users.map(async (u) => liked.set(u.id, await likedFor(u.id, force))));
      this.mixer = new Mixer(liked);
      this.members = users.map((u) => ({ ...publicUser(u), likedCount: liked.get(u.id)?.length || 0 }));

      // Na primeira carga, retoma o estado salvo (fila incluída). Nas seguintes
      // (membro novo, refresh de 6h), refaz a fila para a mistura nova valer já.
      if (!this.restored) {
        this.restored = true;
        await this.restore();
      } else {
        this.queue = [];
      }
      this.fillQueue();
      if (!this.current) this.advance();
      else {
        this.persist();
        this.broadcast();
      }
    })().finally(() => {
      this.loading = null;
    });
    return this.loading;
  }

  fillQueue() {
    const recent = new Set([...this.history.slice(-50), ...this.queue.map((t) => t.id)]);
    if (this.current) recent.add(this.current.id);
    while (this.queue.length < QUEUE_SIZE) {
      const t = this.mixer.next(recent);
      if (!t) break;
      recent.add(t.id);
      this.queue.push(t);
    }
  }

  async restore() {
    const saved = await loadRadioState(this.room.id);
    if (!saved) return;
    const { current, queue, history } = fastForward(saved);
    this.queue = queue;
    this.history = history;
    if (current) {
      this.current = current;
      this.scheduleNext();
      console.log(`[radio ${this.room.code}] retomada em "${current.name}"`);
    }
  }

  scheduleNext() {
    clearTimeout(this.timer);
    const remaining = this.current.startedAt + this.current.durationMs - Date.now();
    this.timer = setTimeout(() => this.advance(), Math.max(0, remaining) + 400);
  }

  persist() {
    saveRadioState(this.room.id, { current: this.current, queue: this.queue, history: this.history });
  }

  advance() {
    clearTimeout(this.timer);
    this.skipVotes.clear();
    if (this.current) this.history.push(this.current.id);
    if (this.history.length > 200) this.history = this.history.slice(-100);

    this.fillQueue();
    const next = this.queue.shift();
    this.fillQueue();
    this.current = next ? { ...next, startedAt: Date.now() } : null;

    if (this.current) {
      this.scheduleNext();
      this.syncAll();
    }
    this.persist();
    this.broadcast();
  }

  positionMs() {
    return this.current ? Date.now() - this.current.startedAt : 0;
  }

  // ---------- ouvintes ----------

  addListener(socket, userId) {
    this.listeners.set(socket.id, { socket, userId, mode: 'off', deviceId: null, lastReactAt: 0 });
    socket.join(this.channel);
    socket.emit('radio:state', this.snapshot());
    this.broadcast();
  }

  removeListener(socket) {
    const l = this.listeners.get(socket.id);
    if (!l) return;
    this.listeners.delete(socket.id);
    socket.leave(this.channel);
    // Quem saiu da rádio deixa de contar na votação (o quórum também cai).
    if (!this.onlineUserIds().has(l.userId)) this.skipVotes.delete(l.userId);
    if (!this.checkSkipVotes()) this.broadcast();
  }

  setMode(socket, { mode, deviceId }) {
    const l = this.listeners.get(socket.id);
    if (!l) return;
    l.mode = ['browser', 'connect'].includes(mode) ? mode : 'off';
    l.deviceId = deviceId || null;
    this.syncListener(l);
    this.broadcast();
  }

  async syncListener(l) {
    if (l.mode === 'off' || !this.current) return;
    if (l.mode === 'browser' && !l.deviceId) return;
    try {
      await play(l.userId, { uri: this.current.uri, positionMs: this.positionMs(), deviceId: l.deviceId });
      l.socket.emit('player:synced', { trackId: this.current.id });
    } catch (e) {
      l.socket.emit('player:error', { reason: e.reason || 'UNKNOWN', status: e.status, message: e.message });
    }
  }

  syncAll() {
    for (const l of this.listeners.values()) this.syncListener(l);
  }

  resync(socket) {
    const l = this.listeners.get(socket.id);
    if (l) this.syncListener(l);
  }

  onlineUserIds() {
    return new Set([...this.listeners.values()].map((l) => l.userId));
  }

  /** Maioria simples de quem está na rádio agora: 1→1, 2→2, 3→2, 4→3. */
  skipsNeeded() {
    return Math.floor(this.onlineUserIds().size / 2) + 1;
  }

  checkSkipVotes() {
    if (!this.current || !this.skipVotes.size || this.skipVotes.size < this.skipsNeeded()) return false;
    this.advance();
    return true;
  }

  /** Dono pula na hora; os outros votam (votar de novo retira o voto). */
  voteSkip(userId) {
    if (!this.current) return { skipped: false };
    if (userId === this.room.owner_id) {
      this.advance();
      return { skipped: true };
    }
    if (this.skipVotes.has(userId)) this.skipVotes.delete(userId);
    else this.skipVotes.add(userId);
    const skipped = this.checkSkipVotes();
    if (!skipped) this.broadcast();
    return { skipped, voted: this.skipVotes.has(userId) };
  }

  react(socket, emoji) {
    const l = this.listeners.get(socket.id);
    if (!l || !REACTIONS.includes(emoji)) return;
    const now = Date.now();
    if (now - l.lastReactAt < REACTION_COOLDOWN_MS) return;
    l.lastReactAt = now;
    this.io.to(this.channel).emit('radio:reaction', {
      id: `${now}-${socket.id}`,
      userId: l.userId,
      emoji,
      trackId: this.current?.id || null,
    });
  }

  // ---------- estado ----------

  snapshot() {
    const listening = new Map();
    for (const l of this.listeners.values()) {
      const prev = listening.get(l.userId);
      if (!prev || prev === 'off') listening.set(l.userId, l.mode);
    }
    return {
      room: { code: this.room.code, name: this.room.name, ownerId: this.room.owner_id },
      current: this.current,
      queue: this.queue.slice(0, 15),
      members: this.members.map((m) => ({ ...m, online: listening.has(m.id), mode: listening.get(m.id) || null })),
      stats: { tracks: this.mixer.size, common: this.mixer.commonCount },
      skip: { votes: [...this.skipVotes], needed: this.skipsNeeded() },
      reactions: REACTIONS,
      loading: Boolean(this.loading),
      serverTime: Date.now(),
    };
  }

  broadcast() {
    this.io.to(this.channel).emit('radio:state', this.snapshot());
  }
}
