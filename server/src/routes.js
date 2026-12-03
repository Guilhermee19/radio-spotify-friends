import crypto from 'node:crypto';
import express from 'express';
import { requireAuth, publicUser, isGoogleId, createSpotifyLink, setOnLibrarySaved } from './auth.js';
import { store } from './store/index.js';
import { getAccessToken, getDevices, likedStatus, setLiked, isMissingScope, searchTracks } from './spotify.js';
import { getRadio, findRadio, removeRadio, leaveRoom } from './radio/manager.js';
import { extractTrackIds, resolveTracks } from './library.js';
import { forgetLiked } from './radio/engine.js';

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
function roomCode() {
  return Array.from(crypto.randomBytes(6), (b) => ALPHABET[b % ALPHABET.length]).join('');
}

function roomSummary(room) {
  const radio = getRadio(room);
  const s = radio.snapshot();
  return {
    code: room.code,
    name: room.name,
    ownerId: room.owner_id,
    current: s.current,
    members: s.members,
    online: s.members.filter((m) => m.online).length,
  };
}

const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);

// Importação de curtidas em andamento, por usuário: { done, total, error }
const importing = new Map();

/** Curtidas novas de alguém: refaz a mistura das rádios em que a pessoa está. */
async function refreshUserRadios(userId) {
  for (const room of await store.listRoomsForUser(userId)) await findRadio(room.code)?.load();
}
setOnLibrarySaved(refreshUserRadios);

/** Busca os dados das faixas, salva e refaz a mistura das rádios da pessoa. Roda em segundo plano. */
async function importLibrary(userId, ids) {
  const job = { done: false, total: ids.length, error: null };
  importing.set(userId, job);
  try {
    const tracks = await resolveTracks(ids);
    await store.setUserTracks(userId, tracks);
    await refreshUserRadios(userId);
    console.log(`[library] ${userId}: ${tracks.length} de ${ids.length} faixas importadas`);
  } catch (e) {
    console.error('[library] importação falhou:', e);
    job.error = e.reason || 'falha_na_importacao';
  } finally {
    job.done = true;
  }
}

export function apiRouter() {
  const r = express.Router();
  // O arquivo de curtidas pode ter alguns MB; o resto da API só recebe JSON pequeno.
  const smallJson = express.json();
  const bigJson = express.json({ limit: '15mb' });
  r.use((req, res, next) => (req.path === '/me/library' ? bigJson : smallJson)(req, res, next));

  r.get('/health', (_req, res) => res.json({ ok: true, store: store.name }));

  r.use(requireAuth);

  r.get('/me', wrap(async (req, res) => {
    res.json(publicUser(await store.getUser(req.userId)));
  }));

  // ---------- curtidas importadas por arquivo (quem entra com Google) ----------
  r.get('/me/library', wrap(async (req, res) => {
    const tracks = (await store.getUserTracks(req.userId)) || [];
    const job = importing.get(req.userId);
    res.json({ count: tracks.length, importing: Boolean(job && !job.done), error: job?.done ? job.error : null });
  }));

  r.post('/me/library', wrap(async (req, res) => {
    if (!isGoogleId(req.userId)) return res.status(400).json({ error: 'spotify_account' });
    if (importing.get(req.userId)?.done === false) return res.status(409).json({ error: 'already_importing' });
    const ids = extractTrackIds(req.body?.text);
    if (!ids.length) return res.status(400).json({ error: 'no_tracks' });
    importLibrary(req.userId, ids);
    res.status(202).json({ found: ids.length });
  }));

  // Conta Google conectando o Spotify: devolve o código de uso único para o /auth/login.
  r.post('/me/spotify-link', wrap(async (req, res) => {
    if (!isGoogleId(req.userId)) return res.status(400).json({ error: 'spotify_account' });
    res.json({ code: createSpotifyLink(req.userId) });
  }));

  // Rotas que falam com o Spotify em nome da pessoa: só para contas Spotify.
  const spotifyOnly = (req, res, next) =>
    isGoogleId(req.userId) ? res.status(400).json({ error: 'spotify_only' }) : next();
  r.use(['/me/token', '/me/devices', '/me/liked'], spotifyOnly);

  // Token curto para o Spotify Web Playback SDK no navegador
  r.get('/me/token', wrap(async (req, res) => {
    res.json({ accessToken: await getAccessToken(req.userId) });
  }));

  r.get('/me/devices', wrap(async (req, res) => {
    res.json(await getDevices(req.userId));
  }));

  // ---------- salvar nas minhas curtidas ----------
  const TRACK_ID = /^[A-Za-z0-9]{1,40}$/;

  r.get('/me/liked', wrap(async (req, res) => {
    const ids = String(req.query.ids || '').split(',').filter((id) => TRACK_ID.test(id)).slice(0, 50);
    if (!ids.length) return res.json({});
    res.json(await likedStatus(req.userId, ids));
  }));

  r.put('/me/liked/:id', wrap(async (req, res) => saveLiked(req, res, true)));
  r.delete('/me/liked/:id', wrap(async (req, res) => saveLiked(req, res, false)));

  async function saveLiked(req, res, liked) {
    if (!TRACK_ID.test(req.params.id)) return res.status(400).json({ error: 'invalid_track' });
    try {
      await setLiked(req.userId, req.params.id, liked);
    } catch (e) {
      if (isMissingScope(e)) return res.status(403).json({ error: 'reauth_required' });
      throw e;
    }
    forgetLiked(req.userId); // a próxima leitura das curtidas já inclui a mudança
    res.json({ id: req.params.id, liked });
  }

  // Busca de músicas para adicionar numa rádio (token do app: funciona para qualquer conta).
  r.get('/search', wrap(async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 100);
    if (q.length < 2) return res.json([]);
    res.json(await searchTracks(q));
  }));

  r.get('/rooms', wrap(async (req, res) => {
    const rooms = await store.listRoomsForUser(req.userId);
    res.json(rooms.map(roomSummary));
  }));

  r.post('/rooms', wrap(async (req, res) => {
    const name = String(req.body?.name || '').trim().slice(0, 60) || 'Rádio dos amigos';
    const room = await store.createRoom({
      id: crypto.randomUUID(),
      code: roomCode(),
      name,
      owner_id: req.userId,
      created_at: new Date().toISOString(),
    });
    await store.addMember(room.id, req.userId);
    getRadio(room);
    res.status(201).json(roomSummary(room));
  }));

  r.get('/rooms/:code', wrap(async (req, res) => {
    const room = await store.getRoomByCode(req.params.code);
    if (!room) return res.status(404).json({ error: 'not_found' });
    const memberIds = await store.listMemberIds(room.id);
    res.json({ ...roomSummary(room), isMember: memberIds.includes(req.userId) });
  }));

  // Só o dono apaga. A rádio sai do ar para todo mundo e o chat vai junto.
  r.delete('/rooms/:code', wrap(async (req, res) => {
    const room = await store.getRoomByCode(req.params.code);
    if (!room) return res.status(404).json({ error: 'not_found' });
    if (room.owner_id !== req.userId) return res.status(403).json({ error: 'not_owner' });
    removeRadio(room.code);
    await store.deleteRoom(room.id);
    res.json({ ok: true });
  }));

  // Sair da rádio. A última pessoa a sair apaga a rádio.
  r.post('/rooms/:code/leave', wrap(async (req, res) => {
    const room = await store.getRoomByCode(req.params.code);
    if (!room) return res.status(404).json({ error: 'not_found' });
    if (!(await store.listMemberIds(room.id)).includes(req.userId)) return res.status(400).json({ error: 'not_member' });
    res.json(await leaveRoom(room, req.userId));
  }));

  r.post('/rooms/:code/join', wrap(async (req, res) => {
    const room = await store.getRoomByCode(req.params.code);
    if (!room) return res.status(404).json({ error: 'not_found' });
    await store.addMember(room.id, req.userId);
    const radio = getRadio(room);
    await radio.load(); // traz as curtidas do novo membro para a mistura
    res.json(roomSummary(room));
  }));

  r.use((err, _req, res, _next) => {
    console.error('[api]', err);
    res.status(err.status || 500).json({ error: err.reason || 'internal_error', message: err.message });
  });

  return r;
}
