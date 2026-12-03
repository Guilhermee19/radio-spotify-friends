import { Mixer, NO_FILTER, normalizeFilter } from './mixer.js';
import { store } from '../store/index.js';
import { getLikedTracks, getTrackById, play } from '../spotify.js';
import { extractTrackIds } from '../library.js';
import { isGoogleId, publicUser } from '../auth.js';
import { fastForward, loadRadioState, saveRadioState } from './persistence.js';

const LIKED_TTL = 6 * 60 * 60_000;
const QUEUE_SIZE = 20;
const REACTIONS = ['🔥', '❤️', '😂', '🕺', '👏', '🤯'];
const REACTION_COOLDOWN_MS = 500;
const CHAT_KEPT = 50;
const CHAT_MAX_CHARS = 300;
const CHAT_COOLDOWN_MS = 700;
const CHAT_PERSIST_DELAY_MS = 3000;
const DEVICE_RETRY_DELAYS_MS = [500, 1000, 1500, 2000, 3000]; // ~8 s no total
const ADDED_KEPT = 500;
const likedCache = new Map(); // userId -> { tracks, fetchedAt }

/** Descarta as curtidas em cache de alguém (ex.: salvou uma música agora). */
export function forgetLiked(userId) {
  likedCache.delete(userId);
}

async function likedFor(userId, force = false) {
  // Quem entrou com Google tem as curtidas que importou por arquivo, já guardadas no banco.
  if (isGoogleId(userId)) return (await store.getUserTracks(userId)) || [];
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
    this.chat = []; // últimas CHAT_KEPT mensagens { id, userId, text, at, trackId }
    this.chatPersistTimer = null;
    this.liked = new Map(); // userId -> curtidas (sem filtro), para refazer a mistura sem ir ao Spotify
    this.filter = NO_FILTER;
    this.removed = new Set(); // ids tirados desta rádio: não voltam na mistura
    this.added = []; // faixas adicionadas aqui (busca ou link): { ...track, addedBy }
  }

  /** Curtidas de cada membro + o que foi adicionado na rádio (na conta de quem adicionou), menos o que foi removido. */
  mixSource() {
    const source = new Map();
    for (const [userId, tracks] of this.liked) source.set(userId, tracks.filter((t) => !this.removed.has(t.id)));
    for (const t of this.added) {
      if (this.removed.has(t.id)) continue;
      const list = source.get(t.addedBy) || [];
      if (!list.some((x) => x.id === t.id)) source.set(t.addedBy, [...list, t]);
    }
    return source;
  }

  /** Remonta a mistura (mantém o filtro se ainda achar músicas) e refaz a fila. */
  remix() {
    this.mixer = new Mixer(this.mixSource(), this.filter);
    if (!this.mixer.size && this.mixer.totalSize) {
      this.filter = NO_FILTER;
      this.mixer = new Mixer(this.mixSource());
    }
  }

  async load({ force = false } = {}) {
    if (this.loading) return this.loading;
    this.loading = (async () => {
      const ids = await store.listMemberIds(this.room.id);
      const users = await store.getUsers(ids);
      const liked = new Map();
      await Promise.all(users.map(async (u) => liked.set(u.id, await likedFor(u.id, force))));
      this.liked = liked;
      this.members = users.map((u) => ({ ...publicUser(u), likedCount: liked.get(u.id)?.length || 0 }));

      // Na primeira carga, retoma o estado salvo (fila e filtro incluídos). Nas
      // seguintes (membro novo, refresh de 6h), refaz a fila para a mistura nova valer já.
      if (!this.restored) {
        this.restored = true;
        await this.restore();
      } else {
        this.queue = [];
      }
      // Filtro salvo que não acha mais nada (ex.: quem tinha as músicas saiu): volta a tocar tudo.
      this.remix();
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
    this.chat = Array.isArray(saved.chat) ? saved.chat.slice(-CHAT_KEPT) : [];
    this.filter = normalizeFilter(saved.filter);
    this.removed = new Set(Array.isArray(saved.removed) ? saved.removed : []);
    this.added = Array.isArray(saved.added) ? saved.added.slice(-ADDED_KEPT) : [];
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
    if (this.deleted) return;
    clearTimeout(this.chatPersistTimer);
    this.chatPersistTimer = null;
    saveRadioState(this.room.id, {
      current: this.current,
      queue: this.queue,
      history: this.history,
      chat: this.chat,
      filter: this.filter,
      removed: [...this.removed],
      added: this.added,
    });
  }

  /**
   * Troca o filtro da mistura (só o dono). A música atual continua; a fila é refeita.
   * Devolve { ok } ou { error } para o ack do socket.
   */
  setFilter(userId, raw) {
    if (userId !== this.room.owner_id) return { error: 'not_owner' };
    const filter = normalizeFilter(raw);
    const mixer = new Mixer(this.mixSource(), filter);
    if (!mixer.size) return { error: 'empty' };
    this.filter = filter;
    this.mixer = mixer;
    this.queue = [];
    this.fillQueue();
    if (!this.current) this.advance();
    else {
      this.persist();
      this.broadcast();
    }
    return { ok: true };
  }

  // ---------- músicas da rádio: adicionar e remover ----------

  /** Quem pode tirar uma música: quem curtiu, quem adicionou ou o dono. */
  canRemove(userId, track) {
    return userId === this.room.owner_id || track.addedBy === userId || Boolean(track.likedBy?.includes(userId));
  }

  /** Tira a música da rádio (não volta mais na mistura). Se for a que está tocando, pula. */
  removeTrack(userId, trackId) {
    const track = this.current?.id === trackId ? this.current : this.queue.find((t) => t.id === trackId);
    if (!track) return { error: 'not_found' };
    if (!this.canRemove(userId, track)) return { error: 'not_allowed' };
    this.removed.add(trackId);
    this.added = this.added.filter((t) => t.id !== trackId);
    this.remix();
    this.queue = this.queue.filter((t) => t.id !== trackId);
    this.fillQueue();
    if (this.current?.id === trackId) this.advance();
    else {
      this.persist();
      this.broadcast();
    }
    return { ok: true };
  }

  /**
   * Adiciona uma música (id da busca ou link colado). Ela entra na mistura da rádio, na
   * conta de quem adicionou, e toca a seguir. Devolve { ok, track } ou { error }.
   */
  async addTrack(userId, { trackId, text } = {}, fetchTrack = getTrackById) {
    const id = trackId && /^[A-Za-z0-9]{22}$/.test(trackId) ? trackId : extractTrackIds(text, 1)[0];
    if (!id) return { error: 'invalid_link' };
    if (this.current?.id === id || this.queue.some((t) => t.id === id)) return { error: 'already_queued' };
    const found = await fetchTrack(id).catch(() => null);
    if (!found) return { error: 'not_found' };
    const track = { ...found, addedBy: userId };
    this.removed.delete(id);
    this.added = [...this.added.filter((t) => t.id !== id), track].slice(-ADDED_KEPT);
    this.remix();
    this.queue = [{ ...track, likedBy: [userId] }, ...this.queue].slice(0, QUEUE_SIZE);
    if (!this.current) this.advance();
    else {
      this.persist();
      this.broadcast();
    }
    return { ok: true, track: { id: track.id, name: track.name, artists: track.artists } };
  }

  // ---------- ordem da fila ----------

  /**
   * Muda uma música de posição na fila (arrastar e soltar). Vai pela posição, porque numa rádio
   * pequena a mesma faixa aparece mais de uma vez; o id confere se a fila não mudou no meio.
   */
  moveTrack(from, to, trackId) {
    from = Math.trunc(Number(from));
    if (!this.queue[from] || this.queue[from].id !== trackId) return { error: 'stale' };
    const target = Math.max(0, Math.min(this.queue.length - 1, Math.trunc(Number(to)) || 0));
    if (target !== from) {
      const [track] = this.queue.splice(from, 1);
      this.queue.splice(target, 0, track);
      this.persist();
      this.broadcast();
    }
    return { ok: true };
  }

  /** Embaralha a fila (a música atual continua tocando). */
  shuffleQueue() {
    for (let i = this.queue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]];
    }
    this.persist();
    this.broadcast();
    return { ok: true };
  }

  advance() {
    if (this.deleted) return;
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
    socket.emit('radio:chat:history', this.chat);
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
    l.mode = ['browser', 'connect', 'embed'].includes(mode) ? mode : 'off';
    l.deviceId = deviceId || null;
    this.syncListener(l);
    this.broadcast();
  }

  async syncListener(l) {
    // 'embed' (player embutido do Spotify) se acerta sozinho no navegador com o estado da rádio.
    if (!['browser', 'connect'].includes(l.mode) || !this.current) return;
    if (l.mode === 'browser' && !l.deviceId) return;
    const { mode, deviceId } = l;
    const track = this.current;
    // Outro play já assumiu (trocou de modo, de aparelho, de faixa ou saiu da rádio).
    const stale = () =>
      l.mode !== mode || l.deviceId !== deviceId || this.current !== track || this.listeners.get(l.socket.id) !== l;

    for (let attempt = 0; ; attempt++) {
      try {
        await play(l.userId, { uri: track.uri, positionMs: this.positionMs(), deviceId });
        if (!stale()) l.socket.emit('player:synced', { trackId: track.id });
        return;
      } catch (e) {
        if (stale()) return;
        // O player do navegador acabou de nascer e o Spotify ainda não o conhece: espera e tenta de novo.
        const deviceNotReady = mode === 'browser' && e.status === 404 && attempt < DEVICE_RETRY_DELAYS_MS.length;
        if (!deviceNotReady) {
          l.socket.emit('player:error', { reason: e.reason || 'UNKNOWN', status: e.status, message: e.message });
          return;
        }
        await new Promise((r) => setTimeout(r, DEVICE_RETRY_DELAYS_MS[attempt]));
        if (stale()) return;
      }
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

  /** Mensagem no chat da rádio. Devolve { ok } ou { error } para o ack do socket. */
  sendChat(socket, rawText) {
    const l = this.listeners.get(socket.id);
    if (!l) return { error: 'not_listening' };
    const text = String(rawText ?? '').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX_CHARS);
    if (!text) return { error: 'empty' };
    const now = Date.now();
    if (now - (l.lastChatAt || 0) < CHAT_COOLDOWN_MS) return { error: 'too_fast' };
    l.lastChatAt = now;

    const msg = { id: `${now}-${socket.id}`, userId: l.userId, text, at: now, trackId: this.current?.id || null };
    this.chat.push(msg);
    if (this.chat.length > CHAT_KEPT) this.chat = this.chat.slice(-CHAT_KEPT);
    this.io.to(this.channel).emit('radio:chat', msg);

    // Agrupa as gravações: uma conversa rápida vira uma escrita só no banco.
    if (!this.chatPersistTimer) this.chatPersistTimer = setTimeout(() => this.persist(), CHAT_PERSIST_DELAY_MS);
    return { ok: true };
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
      stats: {
        tracks: this.mixer.size,
        total: this.mixer.totalSize,
        common: this.mixer.commonCount,
        decades: this.mixer.decades,
      },
      filter: this.filter,
      skip: { votes: [...this.skipVotes], needed: this.skipsNeeded() },
      reactions: REACTIONS,
      loading: Boolean(this.loading),
      serverTime: Date.now(),
    };
  }

  broadcast() {
    if (this.deleted) return;
    this.io.to(this.channel).emit('radio:state', this.snapshot());
  }

  /** Alguém saiu da rádio: deixa de ouvir em todos os aparelhos e a mistura é refeita sem as curtidas dela. */
  async removeMember(userId, newOwnerId) {
    if (newOwnerId) this.room.owner_id = newOwnerId;
    for (const l of [...this.listeners.values()]) {
      if (l.userId === userId) this.removeListener(l.socket);
    }
    this.skipVotes.delete(userId);
    await this.load();
  }

  /** Tira a rádio do ar (o dono apagou): para o relógio, avisa quem está ouvindo e não grava mais nada. */
  shutdown() {
    this.deleted = true;
    clearTimeout(this.timer);
    clearTimeout(this.chatPersistTimer);
    this.io.to(this.channel).emit('radio:deleted', { code: this.room.code });
    for (const l of this.listeners.values()) l.socket.leave(this.channel);
    this.listeners.clear();
  }
}
