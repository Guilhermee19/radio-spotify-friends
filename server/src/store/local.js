// Armazenamento em arquivo JSON para desenvolvimento sem Supabase.
import fs from 'node:fs';
import path from 'node:path';

// LOCAL_DB_FILE permite apontar para outro arquivo (os testes usam um temporário).
const file = path.resolve(process.env.LOCAL_DB_FILE || 'data/db.json');
let db = { users: {}, rooms: {}, members: [] };

if (fs.existsSync(file)) db = JSON.parse(fs.readFileSync(file, 'utf8'));

let saveTimer;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(db, null, 2));
  }, 200);
}

export const localStore = {
  name: 'local',
  async getUser(id) {
    return db.users[id] || null;
  },
  async upsertUser(user) {
    db.users[user.id] = { ...db.users[user.id], ...user };
    persist();
    return db.users[user.id];
  },
  async getUsers(ids) {
    return ids.map((id) => db.users[id]).filter(Boolean);
  },
  async createRoom(room) {
    db.rooms[room.id] = room;
    persist();
    return room;
  },
  async getRoomByCode(code) {
    return Object.values(db.rooms).find((r) => r.code === code) || null;
  },
  async listRooms() {
    return Object.values(db.rooms);
  },
  async listRoomsForUser(userId) {
    const ids = db.members.filter((m) => m.user_id === userId).map((m) => m.room_id);
    return ids.map((id) => db.rooms[id]).filter(Boolean);
  },
  async addMember(roomId, userId) {
    if (!db.members.some((m) => m.room_id === roomId && m.user_id === userId)) {
      db.members.push({ room_id: roomId, user_id: userId, joined_at: new Date().toISOString() });
      persist();
    }
  },
  async removeMember(roomId, userId) {
    db.members = db.members.filter((m) => !(m.room_id === roomId && m.user_id === userId));
    persist();
  },
  async setRoomOwner(roomId, userId) {
    if (db.rooms[roomId]) db.rooms[roomId].owner_id = userId;
    persist();
  },
  async listMemberIds(roomId) {
    return db.members.filter((m) => m.room_id === roomId).map((m) => m.user_id);
  },
  async deleteRoom(roomId) {
    delete db.rooms[roomId];
    db.members = db.members.filter((m) => m.room_id !== roomId);
    if (db.radioStates) delete db.radioStates[roomId];
    persist();
  },
  // Curtidas importadas por arquivo (quem entra com Google)
  async getUserTracks(userId) {
    return db.userTracks?.[userId] || null;
  },
  async setUserTracks(userId, tracks) {
    db.userTracks = { ...db.userTracks, [userId]: tracks };
    persist();
  },
  async getRadioState(roomId) {
    return db.radioStates?.[roomId] || null;
  },
  async saveRadioState(roomId, state) {
    db.radioStates = { ...db.radioStates, [roomId]: state };
    persist();
  },
};
