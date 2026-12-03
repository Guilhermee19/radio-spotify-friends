// Armazenamento no Supabase. O schema está no README (seção "Banco de dados").
import { createClient } from '@supabase/supabase-js';
import { config } from '../config.js';

const sb = createClient(config.supabase.url, config.supabase.serviceKey, {
  auth: { persistSession: false },
});

function check({ data, error }) {
  if (error) throw new Error(`Supabase: ${error.message}`);
  return data;
}

export const supabaseStore = {
  name: 'supabase',
  async getUser(id) {
    return check(await sb.from('users').select('*').eq('id', id).maybeSingle());
  },
  async upsertUser(user) {
    // Atualização parcial (ex.: só tokens renovados) precisa de UPDATE: no upsert o
    // Postgres valida os NOT NULL da linha inteira antes de resolver o conflito.
    const query = user.display_name
      ? sb.from('users').upsert(user)
      : sb.from('users').update(user).eq('id', user.id);
    return check(await query.select().single());
  },
  async getUsers(ids) {
    if (!ids.length) return [];
    return check(await sb.from('users').select('*').in('id', ids));
  },
  async createRoom(room) {
    return check(await sb.from('rooms').insert(room).select().single());
  },
  async getRoomByCode(code) {
    return check(await sb.from('rooms').select('*').eq('code', code).maybeSingle());
  },
  async listRooms() {
    return check(await sb.from('rooms').select('*'));
  },
  async listRoomsForUser(userId) {
    const rows = check(await sb.from('room_members').select('rooms(*)').eq('user_id', userId));
    return rows.map((r) => r.rooms).filter(Boolean);
  },
  async addMember(roomId, userId) {
    check(
      await sb
        .from('room_members')
        .upsert({ room_id: roomId, user_id: userId }, { onConflict: 'room_id,user_id', ignoreDuplicates: true }),
    );
  },
  async removeMember(roomId, userId) {
    check(await sb.from('room_members').delete().eq('room_id', roomId).eq('user_id', userId));
  },
  async setRoomOwner(roomId, userId) {
    check(await sb.from('rooms').update({ owner_id: userId }).eq('id', roomId));
  },
  async listMemberIds(roomId) {
    const rows = check(await sb.from('room_members').select('user_id').eq('room_id', roomId).order('joined_at'));
    return rows.map((r) => r.user_id);
  },
  async deleteRoom(roomId) {
    check(await sb.from('rooms').delete().eq('id', roomId)); // membros e estado saem em cascata
  },
  async getUserTracks(userId) {
    const row = check(await sb.from('user_tracks').select('tracks').eq('user_id', userId).maybeSingle());
    return row?.tracks || null;
  },
  async setUserTracks(userId, tracks) {
    check(await sb.from('user_tracks').upsert({ user_id: userId, tracks, updated_at: new Date().toISOString() }));
  },
  async getRadioState(roomId) {
    const row = check(await sb.from('radio_state').select('state').eq('room_id', roomId).maybeSingle());
    return row?.state || null;
  },
  async saveRadioState(roomId, state) {
    check(await sb.from('radio_state').upsert({ room_id: roomId, state, updated_at: new Date().toISOString() }));
  },
};
