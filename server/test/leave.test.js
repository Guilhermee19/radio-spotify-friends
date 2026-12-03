import { test } from 'node:test';
import assert from 'node:assert/strict';
import './setup.js';

const { store } = await import('../src/store/index.js');
const { initRadios, getRadio, findRadio, leaveRoom } = await import('../src/radio/manager.js');

const sent = [];
initRadios({ to: () => ({ emit: (event, payload) => sent.push([event, payload]) }) });

const track = (id) => ({ id, uri: `spotify:track:${id}`, name: id, durationMs: 10_000_000 });

async function makeRoom(code, members) {
  for (const id of members) {
    await store.upsertUser({ id, display_name: id, avatar_url: null, product: null });
    await store.setUserTracks(id, [track(`${id}-1`), track(`${id}-2`)]);
  }
  const room = await store.createRoom({ id: `room-${code}`, code, name: code, owner_id: members[0], created_at: new Date().toISOString() });
  for (const id of members) await store.addMember(room.id, id);
  await getRadio(room).load();
  return room;
}

test('o dono sai: a rádio passa para o membro mais antigo e as músicas dele saem da mistura', async () => {
  const room = await makeRoom('sai001', ['google:ana', 'google:bia', 'google:cris']);
  const result = await leaveRoom(room, 'google:ana');
  assert.deepEqual(result, { deleted: false });
  assert.equal((await store.getRoomByCode('sai001')).owner_id, 'google:bia');
  assert.deepEqual(await store.listMemberIds(room.id), ['google:bia', 'google:cris']);
  const radio = findRadio('sai001');
  assert.equal(radio.room.owner_id, 'google:bia');
  assert.ok(![...radio.liked.keys()].includes('google:ana'));
  radio.shutdown();
});

test('a última pessoa sai: a rádio é apagada', async () => {
  const room = await makeRoom('sai002', ['google:duda']);
  const result = await leaveRoom(room, 'google:duda');
  assert.deepEqual(result, { deleted: true });
  assert.equal(await store.getRoomByCode('sai002'), null);
  assert.equal(findRadio('sai002'), null);
  assert.ok(sent.some(([event, p]) => event === 'radio:deleted' && p.code === 'sai002'));
});
