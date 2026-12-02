import crypto from 'node:crypto';
import express from 'express';
import { requireAuth, publicUser } from './auth.js';
import { store } from './store/index.js';
import { getAccessToken, getDevices, likedStatus, setLiked, isMissingScope } from './spotify.js';
import { getRadio } from './radio/manager.js';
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

export function apiRouter() {
  const r = express.Router();
  r.use(express.json());

  r.get('/health', (_req, res) => res.json({ ok: true, store: store.name }));

  r.use(requireAuth);

  r.get('/me', wrap(async (req, res) => {
    res.json(publicUser(await store.getUser(req.userId)));
  }));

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
