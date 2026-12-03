import { verifySession } from './auth.js';
import { store } from './store/index.js';
import { getRadio } from './radio/manager.js';

export function mountSocket(io) {
  io.use((socket, next) => {
    const userId = verifySession(socket.handshake.auth?.token);
    if (!userId) return next(new Error('unauthorized'));
    socket.data.userId = userId;
    next();
  });

  io.on('connection', (socket) => {
    let radio = null;

    const leave = () => {
      radio?.removeListener(socket);
      radio = null;
    };

    socket.on('radio:join', async ({ code } = {}, ack) => {
      leave();
      const room = code && (await store.getRoomByCode(code));
      if (!room) return ack?.({ error: 'not_found' });
      const members = await store.listMemberIds(room.id);
      if (!members.includes(socket.data.userId)) return ack?.({ error: 'not_member' });
      radio = getRadio(room);
      radio.addListener(socket, socket.data.userId);
      ack?.({ ok: true });
    });

    socket.on('radio:leave', leave);
    socket.on('player:mode', (payload = {}) => radio?.setMode(socket, payload));
    socket.on('player:resync', () => radio?.resync(socket));
    socket.on('radio:skip', (ack) => {
      const result = radio ? radio.voteSkip(socket.data.userId) : { skipped: false };
      if (typeof ack === 'function') ack(result);
    });
    socket.on('radio:filter', (filter, ack) => {
      const result = radio ? radio.setFilter(socket.data.userId, filter) : { error: 'not_listening' };
      if (typeof ack === 'function') ack(result);
    });
    socket.on('radio:react', ({ emoji } = {}) => radio?.react(socket, emoji));
    socket.on('radio:add', async (payload = {}, ack) => {
      const result = radio ? await radio.addTrack(socket.data.userId, payload).catch(() => ({ error: 'failed' })) : { error: 'not_listening' };
      if (typeof ack === 'function') ack(result);
    });
    socket.on('radio:move', ({ from, to, trackId } = {}, ack) => {
      const result = radio ? radio.moveTrack(from, to, String(trackId || '')) : { error: 'not_listening' };
      if (typeof ack === 'function') ack(result);
    });
    socket.on('radio:shuffle', (ack) => {
      const result = radio ? radio.shuffleQueue() : { error: 'not_listening' };
      if (typeof ack === 'function') ack(result);
    });
    socket.on('radio:remove', ({ trackId } = {}, ack) => {
      const result = radio ? radio.removeTrack(socket.data.userId, String(trackId || '')) : { error: 'not_listening' };
      if (typeof ack === 'function') ack(result);
    });
    socket.on('radio:chat', ({ text } = {}, ack) => {
      const result = radio ? radio.sendChat(socket, text) : { error: 'not_listening' };
      if (typeof ack === 'function') ack(result);
    });
    socket.on('disconnect', leave);
  });
}
