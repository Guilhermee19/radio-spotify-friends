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
