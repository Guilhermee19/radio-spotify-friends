import { io, Socket } from 'socket.io-client';
import { apiUrl, session } from './api';

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(apiUrl || undefined, {
      auth: (cb) => cb({ token: session.get() }),
      transports: ['websocket', 'polling'],
    });
  }
  return socket;
}
