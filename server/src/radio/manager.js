import { Radio } from './engine.js';
import { store } from '../store/index.js';

const radios = new Map(); // code -> Radio
let io;

export function initRadios(socketServer) {
  io = socketServer;
}

export function getRadio(room) {
  let radio = radios.get(room.code);
  if (!radio) {
    radio = new Radio(room, io);
    radios.set(room.code, radio);
    radio.load().catch((e) => console.error(`[radio ${room.code}] falha ao carregar:`, e));
  }
  return radio;
}

export function removeRadio(code) {
  radios.get(code)?.shutdown();
  radios.delete(code);
}

/**
 * Tira alguém da rádio. Se não sobrar ninguém, a rádio é apagada; se quem saiu era o dono,
 * a rádio passa para o membro mais antigo. Devolve { deleted }.
 */
export async function leaveRoom(room, userId) {
  await store.removeMember(room.id, userId);
  const rest = await store.listMemberIds(room.id);
  if (!rest.length) {
    removeRadio(room.code);
    await store.deleteRoom(room.id);
    return { deleted: true };
  }
  const newOwner = room.owner_id === userId ? rest[0] : null;
  if (newOwner) await store.setRoomOwner(room.id, newOwner);
  await getRadio({ ...room, owner_id: newOwner || room.owner_id }).removeMember(userId, newOwner);
  return { deleted: false };
}

export function findRadio(code) {
  return radios.get(code) || null;
}

/** Liga todas as rádios na subida do servidor, para ficarem sempre no ar. */
export async function bootAllRadios() {
  const rooms = await store.listRooms();
  for (const room of rooms) {
    getRadio(room);
    await new Promise((r) => setTimeout(r, 300)); // espaça as chamadas à API do Spotify
  }
  console.log(`[radio] ${rooms.length} rádio(s) no ar`);

  // Atualiza as curtidas de todo mundo a cada 6h
  setInterval(() => {
    for (const radio of radios.values()) radio.load({ force: true }).catch(() => {});
  }, 6 * 60 * 60_000).unref();
}
