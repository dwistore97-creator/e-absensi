import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const STORAGE_OVERRIDE_KEY = 'eabsensi_supabase_override';

const envSupabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const envSupabaseAnonKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

interface StoredSupabaseOverride {
  url: string;
  anonKey: string;
}

function readStoredOverride(): StoredSupabaseOverride | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_OVERRIDE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSupabaseOverride>;
    const url = String(parsed?.url || '').trim();
    const anonKey = String(parsed?.anonKey || '').trim();
    if (url && anonKey && /^https?:\/\//i.test(url)) {
      return { url, anonKey };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function parseJwtRole(token: string): string | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(atob(b64)) as { role?: unknown };
    return typeof json?.role === 'string' ? json.role : null;
  } catch {
    return null;
  }
}

export function validatePublicSupabaseCredentials(url: string, key: string): void {
  const cleanUrl = url.trim().replace(/\/+$/, '');
  const cleanKey = key.trim();
  if (!cleanUrl || !/^https?:\/\/.+/i.test(cleanUrl)) {
    throw new Error('Project URL Supabase tidak valid. Harus diawali https:// (contoh: https://xxx.supabase.co).');
  }
  if (!cleanKey || cleanKey.length < 20) {
    throw new Error('Anon / Publishable Key Supabase tidak valid.');
  }
  if (/^sb_secret_/i.test(cleanKey) || parseJwtRole(cleanKey) === 'service_role') {
    throw new Error(
      'Ditolak demi keamanan: Jangan gunakan Service Role / Secret Key di aplikasi frontend. Gunakan hanya Anon / Public Key.'
    );
  }
}

const storedOverride = readStoredOverride();
const supabaseUrl = storedOverride?.url || envSupabaseUrl;
const supabaseAnonKey = storedOverride?.anonKey || envSupabaseAnonKey;

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    /^https?:\/\//i.test(supabaseUrl)
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function getSupabaseConnectionInfo(): {
  url: string;
  anonKeyMasked: string;
  hasEnvDefaults: boolean;
  isCustomOverride: boolean;
  isConfigured: boolean;
  projectRef: string;
} {
  const activeUrl = supabaseUrl;
  const activeKey = supabaseAnonKey;
  const masked =
    activeKey.length > 16
      ? `${activeKey.slice(0, 10)}••••••••${activeKey.slice(-6)}`
      : activeKey
      ? '••••••••'
      : '';

  let projectRef = '';
  try {
    if (activeUrl) {
      const host = new URL(activeUrl).hostname;
      projectRef = host.split('.')[0] || '';
    }
  } catch {
    projectRef = '';
  }

  return {
    url: activeUrl,
    anonKeyMasked: masked,
    hasEnvDefaults: Boolean(envSupabaseUrl && envSupabaseAnonKey),
    isCustomOverride: Boolean(storedOverride),
    isConfigured: isSupabaseConfigured,
    projectRef,
  };
}

export async function testSupabaseConnection(
  testUrl?: string,
  testAnonKey?: string
): Promise<{
  ok: boolean;
  latencyMs: number;
  configTableOk: boolean;
  schemaReady: boolean;
  message: string;
}> {
  const targetUrl = (testUrl ?? supabaseUrl).trim().replace(/\/+$/, '');
  const targetKey = (testAnonKey ?? supabaseAnonKey).trim();
  validatePublicSupabaseCredentials(targetUrl, targetKey);

  const client = createClient(targetUrl, targetKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const started = performance.now();
  const [cfgRes, adminRpcRes] = await Promise.all([
    client.from('app_config').select('key').limit(1),
    client.rpc('has_any_admin'),
  ]);
  const latencyMs = Math.round(performance.now() - started);

  if (cfgRes.error) {
    if (/does not exist|could not find the table/i.test(cfgRes.error.message)) {
      return {
        ok: false,
        latencyMs,
        configTableOk: false,
        schemaReady: false,
        message:
          'Koneksi API Supabase berhasil, tetapi tabel belum tersedia. Jalankan skrip supabase/schema.sql di SQL Editor Supabase.',
      };
    }
    if (/invalid api key|jwt/i.test(cfgRes.error.message)) {
      return {
        ok: false,
        latencyMs,
        configTableOk: false,
        schemaReady: false,
        message: 'Anon Key tidak valid untuk Project URL tersebut.',
      };
    }
    return {
      ok: false,
      latencyMs,
      configTableOk: false,
      schemaReady: false,
      message: `Gagal terhubung ke tabel Supabase: ${cfgRes.error.message}`,
    };
  }

  const schemaReady = !adminRpcRes.error;
  return {
    ok: true,
    latencyMs,
    configTableOk: true,
    schemaReady,
    message: schemaReady
      ? `Terhubung ke Supabase (${latencyMs} ms). Tabel dan fungsi SQL siap digunakan.`
      : `Terhubung ke tabel app_config (${latencyMs} ms), namun beberapa fungsi RPC belum lengkap. Jalankan ulang supabase/schema.sql.`,
  };
}

export function saveSupabaseOverride(url: string, anonKey: string): void {
  const cleanUrl = url.trim().replace(/\/+$/, '');
  const cleanKey = anonKey.trim();
  validatePublicSupabaseCredentials(cleanUrl, cleanKey);
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(
    STORAGE_OVERRIDE_KEY,
    JSON.stringify({ url: cleanUrl, anonKey: cleanKey })
  );
}

export function clearSupabaseOverride(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(STORAGE_OVERRIDE_KEY);
}

export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Konfigurasi Supabase belum diatur. Tambahkan VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY di variabel lingkungan (.env / Vercel).'
    );
  }
  return supabase;
}

export function isSafeMediaUrl(rawUrl: string): boolean {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
