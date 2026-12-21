import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

function readEnvCredentials(): { url: string; anonKey: string } {
  const url = String(import.meta.env.VITE_SUPABASE_URL ?? '').trim();
  const anonKey = String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = readEnvCredentials();
  return Boolean(url && anonKey && /^https?:\/\//i.test(url));
}

export function getSupabaseClient(): SupabaseClient | null {
  const { url, anonKey } = readEnvCredentials();
  if (!url || !anonKey || !/^https?:\/\//i.test(url)) {
    return null;
  }

  const key = `${url}|${anonKey}`;
  if (!cachedClient || cachedKey !== key) {
    cachedClient = createClient(url, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    cachedKey = key;
  }
  return cachedClient;
}
