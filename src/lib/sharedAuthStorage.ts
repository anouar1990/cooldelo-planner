/**
 * Cross-subdomain chunked cookie storage adapter for Supabase Auth (Web only).
 *
 * Mirrors 0machine-landing/app/lib/shared-auth-storage.js identically so
 * https://0machine.com, https://www.0machine.com, https://app.0machine.com,
 * and local dev ports (localhost:3000 <-> localhost:8085) share sessions cleanly.
 *
 * Native iOS/Android continue using AsyncStorage untouched.
 */

export const CHUNK_SIZE = 3000;
const MAX_CLEARED_CHUNKS = 16;
const COOKIE_MAX_AGE_SECONDS = 34560000; // 400 days (browser max)
const AUTH_COOKIE_KEY_PATTERN = /^sb-[a-z0-9-]+-auth-token(?:\.\d+)?$/i;

export interface CookieDocLike {
  cookie: string;
}

export interface LocationLike {
  hostname?: string;
  protocol?: string;
}

export interface StorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SharedAuthStorageOptions {
  getDocument?: () => CookieDocLike | null;
  getLocation?: () => LocationLike | null;
  getLocalStorage?: () => StorageLike | null;
}

export function resolveCookieDomain(hostname?: string | null): string | null {
  const host = String(hostname || '').toLowerCase().trim();
  if (!host) return null;
  if (host === '0machine.com' || host.endsWith('.0machine.com')) {
    return '.0machine.com';
  }
  return null;
}

function defaultGetDocument(): CookieDocLike | null {
  return typeof document !== 'undefined' ? document : null;
}

function defaultGetLocation(): LocationLike | null {
  return typeof window !== 'undefined' && window.location ? window.location : null;
}

function defaultGetLocalStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

function parseCookies(cookieString: string): Map<string, string> {
  const map = new Map<string, string>();
  if (!cookieString || typeof cookieString !== 'string') return map;
  const parts = cookieString.split(';');
  for (const part of parts) {
    const eqIndex = part.indexOf('=');
    if (eqIndex === -1) continue;
    const rawName = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    if (!rawName) continue;
    map.set(rawName, rawValue);
  }
  return map;
}

function buildCookieAttributes({
  maxAge,
  domain,
  isSecure,
}: {
  maxAge: number;
  domain: string | null;
  isSecure: boolean;
}): string {
  const attrs = ['Path=/', 'SameSite=Lax', `Max-Age=${maxAge}`];
  if (domain) attrs.push(`Domain=${domain}`);
  if (isSecure) attrs.push('Secure');
  return attrs.join('; ');
}

function expireCookieVariants(
  doc: CookieDocLike | null,
  name: string,
  domain: string | null,
  isSecure: boolean
): void {
  if (!doc) return;
  doc.cookie = `${name}=; ${buildCookieAttributes({ maxAge: 0, domain: null, isSecure })}`;
  if (domain) {
    doc.cookie = `${name}=; ${buildCookieAttributes({ maxAge: 0, domain, isSecure })}`;
  }
}

function readCookieValue(doc: CookieDocLike | null, key: string): string | null {
  if (!doc) return null;
  const cookies = parseCookies(doc.cookie);
  if (cookies.has(key)) {
    const raw = cookies.get(key) ?? '';
    try {
      return raw === '' ? null : decodeURIComponent(raw);
    } catch {
      return raw || null;
    }
  }

  const chunks: string[] = [];
  for (let i = 0; i < 64; i += 1) {
    const chunkKey = `${key}.${i}`;
    if (!cookies.has(chunkKey)) break;
    chunks.push(cookies.get(chunkKey) ?? '');
  }
  if (chunks.length === 0) return null;

  const joined = chunks.join('');
  try {
    return joined === '' ? null : decodeURIComponent(joined);
  } catch {
    return joined || null;
  }
}

function writeCookieValue(
  doc: CookieDocLike | null,
  key: string,
  value: string,
  domain: string | null,
  isSecure: boolean
): void {
  if (!doc) return;
  const encoded = encodeURIComponent(value);
  const attrs = buildCookieAttributes({
    maxAge: COOKIE_MAX_AGE_SECONDS,
    domain,
    isSecure,
  });

  if (encoded.length <= CHUNK_SIZE) {
    doc.cookie = `${key}=${encoded}; ${attrs}`;
    for (let i = 0; i < MAX_CLEARED_CHUNKS; i += 1) {
      expireCookieVariants(doc, `${key}.${i}`, domain, isSecure);
    }
    return;
  }

  expireCookieVariants(doc, key, domain, isSecure);
  const chunkCount = Math.ceil(encoded.length / CHUNK_SIZE);
  for (let i = 0; i < chunkCount; i += 1) {
    const slice = encoded.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
    doc.cookie = `${key}.${i}=${slice}; ${attrs}`;
  }
  for (let i = chunkCount; i < Math.max(chunkCount, MAX_CLEARED_CHUNKS); i += 1) {
    expireCookieVariants(doc, `${key}.${i}`, domain, isSecure);
  }
}

const SIGNED_OUT_MARKER_COOKIE = '0machine_auth_signed_out';

export function createSharedAuthStorage({
  getDocument = defaultGetDocument,
  getLocation = defaultGetLocation,
  getLocalStorage = defaultGetLocalStorage,
}: SharedAuthStorageOptions = {}) {
  function getContext() {
    const doc = getDocument();
    const loc = getLocation();
    const storage = getLocalStorage();
    const domain = resolveCookieDomain(loc?.hostname);
    const isSecure = loc?.protocol === 'https:';
    return { doc, storage, domain, isSecure };
  }

  return {
    getItem(key: string): string | null {
      const { doc, storage, domain, isSecure } = getContext();
      const fromCookie = readCookieValue(doc, key);
      if (fromCookie !== null) {
        return fromCookie;
      }

      // Never resurrect a session from localStorage after a cross-subdomain sign-out
      if (doc && readCookieValue(doc, SIGNED_OUT_MARKER_COOKIE) === '1') {
        if (storage) {
          try {
            storage.removeItem(key);
          } catch {
            // Ignore restricted storage errors
          }
        }
        return null;
      }

      if (storage) {
        try {
          const legacy = storage.getItem(key);
          if (legacy !== null && legacy !== '') {
            if (doc) {
              writeCookieValue(doc, key, legacy, domain, isSecure);
            }
            return legacy;
          }
        } catch {
          // Ignore restricted storage errors
        }
      }
      return null;
    },

    setItem(key: string, value: string): void {
      const { doc, storage, domain, isSecure } = getContext();
      const strValue = typeof value === 'string' ? value : String(value ?? '');
      if (doc) {
        writeCookieValue(doc, key, strValue, domain, isSecure);
        expireCookieVariants(doc, SIGNED_OUT_MARKER_COOKIE, domain, isSecure);
      }
      if (storage) {
        try {
          storage.setItem(key, strValue);
        } catch {
          // Ignore quota or restricted storage errors
        }
      }
    },

    removeItem(key: string): void {
      const { doc, storage, domain, isSecure } = getContext();
      if (doc) {
        expireCookieVariants(doc, key, domain, isSecure);
        for (let i = 0; i < MAX_CLEARED_CHUNKS; i += 1) {
          expireCookieVariants(doc, `${key}.${i}`, domain, isSecure);
        }
        const markerAttrs = buildCookieAttributes({
          maxAge: COOKIE_MAX_AGE_SECONDS,
          domain,
          isSecure,
        });
        doc.cookie = `${SIGNED_OUT_MARKER_COOKIE}=1; ${markerAttrs}`;
      }
      if (storage) {
        try {
          storage.removeItem(key);
        } catch {
          // Ignore restricted storage errors
        }
      }
    },
  };
}

export function clearAllSharedAuthCookies({
  getDocument = defaultGetDocument,
  getLocation = defaultGetLocation,
  getLocalStorage = defaultGetLocalStorage,
}: SharedAuthStorageOptions = {}): void {
  const doc = getDocument();
  const loc = getLocation();
  const storage = getLocalStorage();
  const domain = resolveCookieDomain(loc?.hostname);
  const isSecure = loc?.protocol === 'https:';

  if (doc) {
    const cookies = parseCookies(doc.cookie);
    const baseKeys = new Set<string>();
    for (const name of cookies.keys()) {
      if (AUTH_COOKIE_KEY_PATTERN.test(name)) {
        expireCookieVariants(doc, name, domain, isSecure);
        baseKeys.add(name.replace(/\.\d+$/, ''));
      }
    }
    for (const base of baseKeys) {
      expireCookieVariants(doc, base, domain, isSecure);
      for (let i = 0; i < MAX_CLEARED_CHUNKS; i += 1) {
        expireCookieVariants(doc, `${base}.${i}`, domain, isSecure);
      }
    }
    const markerAttrs = buildCookieAttributes({
      maxAge: COOKIE_MAX_AGE_SECONDS,
      domain,
      isSecure,
    });
    doc.cookie = `${SIGNED_OUT_MARKER_COOKIE}=1; ${markerAttrs}`;
  }

  if (storage) {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < storage.length; i += 1) {
        const k = storage.key(i);
        if (k && AUTH_COOKIE_KEY_PATTERN.test(k)) {
          toRemove.push(k);
        }
      }
      toRemove.forEach((k) => storage.removeItem(k));
    } catch {
      // Ignore storage errors
    }
  }
}
