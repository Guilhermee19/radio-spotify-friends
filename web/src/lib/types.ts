/** 'google': curtidas importadas por arquivo e áudio pelo player embutido do Spotify. */
export type Account = 'spotify' | 'google';

export type User = { id: string; name: string; avatar: string | null; premium: boolean; account: Account };

export type Library = { count: number; importing: boolean; error: string | null };

export type Track = {
  id: string;
  uri: string;
  name: string;
  artists: string;
  album: string;
  image: string | null;
  durationMs: number;
  likedBy: string[];
  addedBy?: string; // adicionada na rádio (busca ou link), e não vinda das curtidas
};

/** Resultado da busca de músicas (sem likedBy: ainda não está em nenhuma rádio). */
export type SearchTrack = Omit<Track, 'likedBy'>;

export type Member = User & { likedCount: number; online: boolean; mode: PlayMode | null };

export type RadioState = {
  room: { code: string; name: string; ownerId: string };
  current: (Track & { startedAt: number }) | null;
  queue: Track[];
  members: Member[];
  stats: { tracks: number; total: number; common: number; decades: Record<string, number> };
  filter: MixFilter;
  skip: { votes: string[]; needed: number };
  reactions: string[];
  loading: boolean;
  serverTime: number;
};

export type RoomSummary = {
  code: string;
  name: string;
  ownerId: string;
  current: RadioState['current'];
  members: Member[];
  online: number;
  isMember?: boolean;
};

export type Reaction = { id: string; userId: string; emoji: string; trackId: string | null };

export type ChatMessage = { id: string; userId: string; text: string; at: number; trackId: string | null };

/** Filtro da mistura: só as em comum e/ou uma década (1980 = anos 80). */
export type MixFilter = { common: boolean; decade: number | null };

export type PlayMode = 'off' | 'browser' | 'connect' | 'embed';

export type Device = { id: string; name: string; type: string; is_active: boolean };
