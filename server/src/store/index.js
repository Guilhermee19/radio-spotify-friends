import { config } from '../config.js';

const useSupabase = Boolean(config.supabase.url && config.supabase.serviceKey);

export const store = useSupabase
  ? (await import('./supabase.js')).supabaseStore
  : (await import('./local.js')).localStore;
