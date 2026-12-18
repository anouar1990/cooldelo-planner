export const PRODUCTION_SUPABASE_REF = 'kfydsuuelaxaffntdjxh';

export const PRODUCTION_WEB_HOSTS = new Set([
  '0machine.com',
  'www.0machine.com',
  'app.0machine.com',
]);

export function isPreviewOrStagingHost(hostname?: string | null): boolean {
  const host = String(hostname || '').toLowerCase().trim();
  if (!host) return false;
  return (
    host.endsWith('.vercel.app') ||
    host.startsWith('staging.') ||
    host.startsWith('app-staging.') ||
    host.startsWith('staging-')
  );
}

export function isPreviewOrStagingContext({
  appEnv,
  hostname,
}: {
  appEnv?: string | null;
  hostname?: string | null;
} = {}): boolean {
  const normalizedEnv = String(appEnv || '').toLowerCase().trim();
  if (normalizedEnv === 'staging' || normalizedEnv === 'preview') {
    return true;
  }
  return isPreviewOrStagingHost(hostname);
}

export function resolveSupabaseRuntimeConfig({
  url,
  anonKey,
  appEnv,
  hostname,
  defaultUrl,
  defaultAnonKey,
}: {
  url?: string | null;
  anonKey?: string | null;
  appEnv?: string | null;
  hostname?: string | null;
  defaultUrl: string;
  defaultAnonKey: string;
}): { url: string; anonKey: string } {
  const cleanUrl = typeof url === 'string' ? url.trim() : '';
  const cleanAnonKey = typeof anonKey === 'string' ? anonKey.trim() : '';

  if (isPreviewOrStagingContext({ appEnv, hostname })) {
    if (!cleanUrl) {
      throw new Error(
        'Staging misconfiguration: EXPO_PUBLIC_SUPABASE_URL is required in staging/preview.'
      );
    }
    if (!cleanAnonKey) {
      throw new Error(
        'Staging misconfiguration: EXPO_PUBLIC_SUPABASE_ANON_KEY is required in staging/preview.'
      );
    }
    if (cleanUrl.includes(PRODUCTION_SUPABASE_REF)) {
      throw new Error(
        `Staging isolation violation: staging/preview cannot use production Supabase (${PRODUCTION_SUPABASE_REF}).`
      );
    }
    return { url: cleanUrl, anonKey: cleanAnonKey };
  }

  return {
    url: cleanUrl || defaultUrl,
    anonKey: cleanAnonKey || defaultAnonKey,
  };
}

function normalizeHttpBaseUrl(rawUrl?: string | null): string | null {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function resolveBillingApiBaseUrl({
  configuredUrl,
  appEnv,
  hostname,
  port,
  isWeb,
  localDefaultPort = '3199',
}: {
  configuredUrl?: string | null;
  appEnv?: string | null;
  hostname?: string | null;
  port?: string | null;
  isWeb: boolean;
  localDefaultPort?: string;
}): string {
  const inStaging = isPreviewOrStagingContext({ appEnv, hostname });
  const normalizedConfigured = normalizeHttpBaseUrl(configuredUrl);

  if (inStaging) {
    if (!configuredUrl || !configuredUrl.trim()) {
      throw new Error(
        'Staging misconfiguration: EXPO_PUBLIC_BILLING_API_URL is required in staging/preview and cannot fall back to www.0machine.com.'
      );
    }
    if (!normalizedConfigured) {
      throw new Error(
        'Staging misconfiguration: EXPO_PUBLIC_BILLING_API_URL must be a valid http(s) URL.'
      );
    }
    const targetHost = new URL(normalizedConfigured).hostname.toLowerCase();
    if (PRODUCTION_WEB_HOSTS.has(targetHost)) {
      throw new Error(
        `Staging isolation violation: EXPO_PUBLIC_BILLING_API_URL cannot point to production host (${targetHost}).`
      );
    }
    return normalizedConfigured;
  }

  if (normalizedConfigured) {
    return normalizedConfigured;
  }

  if (isWeb) {
    const host = String(hostname || '').toLowerCase();
    const portStr = String(port || '');
    if (host === 'localhost' || host === '127.0.0.1') {
      if (portStr === localDefaultPort || portStr === '3000') return '';
      return `http://localhost:${localDefaultPort}`;
    }
    if (host === '0machine.com' || host === 'www.0machine.com') {
      return '';
    }
    return 'https://www.0machine.com';
  }

  return 'https://www.0machine.com';
}
