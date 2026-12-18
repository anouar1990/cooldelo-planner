import { Platform } from 'react-native';
import { createClient } from '@supabase/supabase-js';
import { resolveSupabaseRuntimeConfig } from './runtimeEnv';
import { createSharedAuthStorage } from './sharedAuthStorage';

// Read credentials from environment variables — never hardcode secrets in source.
// Values are defined in .env.local (gitignored) using the EXPO_PUBLIC_ prefix.
const DEFAULT_SUPABASE_URL = 'https://kfydsuuelaxaffntdjxh.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtmeWRzdXVlbGF4YWZmbnRkanhoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI1NDM1NDQsImV4cCI6MjA4ODExOTU0NH0._hb_RTEmoUevs3fjlv3IaZksZo7Ho3AdIdprYA1OaGQ';

const runtimeHost =
  Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.hostname : '';

const { url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY } = resolveSupabaseRuntimeConfig({
  url: process.env.EXPO_PUBLIC_SUPABASE_URL,
  anonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  appEnv: process.env.EXPO_PUBLIC_APP_ENV,
  hostname: runtimeHost,
  defaultUrl: DEFAULT_SUPABASE_URL,
  defaultAnonKey: DEFAULT_SUPABASE_ANON_KEY,
});

// Safe public project URL only (zero keys/secrets) for runtime environment verification.
export const ACTIVE_SUPABASE_URL = SUPABASE_URL;

if (
  typeof __DEV__ !== 'undefined' &&
  __DEV__ &&
  (!process.env.EXPO_PUBLIC_SUPABASE_URL || !process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY)
) {
  console.warn(
    'Warning: Missing Supabase credentials in process.env. Ensure EXPO_PUBLIC_SUPABASE_URL and ' +
    'EXPO_PUBLIC_SUPABASE_ANON_KEY are configured in the build environment.'
  );
}

// On web, Supabase MUST detect the session token from the URL (email confirm,
// password reset links). On native, we use AsyncStorage instead.
const isWeb = Platform.OS === 'web';

const authStorage = isWeb
  ? createSharedAuthStorage()
  : (() => {
    // Lazy-require so the native module is never bundled on web
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const AsyncStorage = require('@react-native-async-storage/async-storage').default;
    return AsyncStorage;
  })();

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: authStorage,
    autoRefreshToken: true,
    persistSession: true,
    // Must be true on web so email-confirm & password-reset URLs are handled
    detectSessionInUrl: isWeb,
  },
});
