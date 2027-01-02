export type IosBrowserKind = 'safari' | 'chrome' | 'other';

export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
};

export type IosInstallEnv = {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  standalone?: boolean;
  matchMediaStandalone?: boolean;
  localStorage?: StorageLike | null;
  sessionStorage?: StorageLike | null;
};

export type IosInstallPromptReason =
  | 'ok'
  | 'no_user'
  | 'not_ios'
  | 'standalone'
  | 'dismissed'
  | 'first_visit';

export type IosInstallPromptDecision = {
  shouldShow: boolean;
  visitCount: number;
  browser: IosBrowserKind;
  reason: IosInstallPromptReason;
};

export const IOS_A2HS_MIN_VISITS = 2;

const VISITS_KEY_PREFIX = '0machine_ios_a2hs_visits_';
const SESSION_KEY_PREFIX = '0machine_ios_a2hs_session_';
const DISMISSED_KEY_PREFIX = '0machine_ios_a2hs_dismissed_';

function safeStorageGet(storage: StorageLike | null | undefined, key: string): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(storage: StorageLike | null | undefined, key: string, value: string): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function getDefaultEnv(): IosInstallEnv {
  if (typeof window === 'undefined') return {};
  const nav = typeof navigator !== 'undefined' ? (navigator as any) : undefined;
  let matchMediaStandalone = false;
  try {
    matchMediaStandalone =
      typeof window.matchMedia === 'function' &&
      Boolean(window.matchMedia('(display-mode: standalone)').matches);
  } catch {
    matchMediaStandalone = false;
  }

  let local: StorageLike | null = null;
  let session: StorageLike | null = null;
  try {
    local = window.localStorage ?? null;
  } catch {
    local = null;
  }
  try {
    session = window.sessionStorage ?? null;
  } catch {
    session = null;
  }

  return {
    userAgent: typeof nav?.userAgent === 'string' ? nav.userAgent : '',
    platform: typeof nav?.platform === 'string' ? nav.platform : '',
    maxTouchPoints: typeof nav?.maxTouchPoints === 'number' ? nav.maxTouchPoints : 0,
    standalone: Boolean(nav?.standalone),
    matchMediaStandalone,
    localStorage: local,
    sessionStorage: session,
  };
}

export function isIosWebDevice(env: IosInstallEnv = getDefaultEnv()): boolean {
  const ua = env.userAgent || '';
  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  const platform = env.platform || '';
  const maxTouchPoints = typeof env.maxTouchPoints === 'number' ? env.maxTouchPoints : 0;
  return platform === 'MacIntel' && maxTouchPoints > 1;
}

export function detectIosBrowser(userAgent: string = ''): IosBrowserKind {
  if (/CriOS/i.test(userAgent)) return 'chrome';
  if (/FxiOS|EdgiOS|OPiOS/i.test(userAgent)) return 'other';
  if (/Safari/i.test(userAgent)) return 'safari';
  return 'other';
}

export function isStandalonePwa(env: IosInstallEnv = getDefaultEnv()): boolean {
  return Boolean(env.standalone || env.matchMediaStandalone);
}

export function evaluateIosInstallPrompt(
  userId: string | null | undefined,
  env?: IosInstallEnv
): IosInstallPromptDecision {
  const resolved = env ?? getDefaultEnv();
  const browser = detectIosBrowser(resolved.userAgent || '');
  const uid = (userId || '').trim();

  if (!uid) {
    return { shouldShow: false, visitCount: 0, browser, reason: 'no_user' };
  }

  if (!isIosWebDevice(resolved)) {
    return { shouldShow: false, visitCount: 0, browser, reason: 'not_ios' };
  }

  if (isStandalonePwa(resolved)) {
    return { shouldShow: false, visitCount: 0, browser, reason: 'standalone' };
  }

  const dismissedKey = `${DISMISSED_KEY_PREFIX}${uid}`;
  if (safeStorageGet(resolved.localStorage, dismissedKey) === '1') {
    return { shouldShow: false, visitCount: 0, browser, reason: 'dismissed' };
  }

  const visitsKey = `${VISITS_KEY_PREFIX}${uid}`;
  const sessionKey = `${SESSION_KEY_PREFIX}${uid}`;

  const rawVisits = safeStorageGet(resolved.localStorage, visitsKey);
  const parsedVisits = rawVisits ? parseInt(rawVisits, 10) : 0;
  let visitCount = Number.isFinite(parsedVisits) && parsedVisits > 0 ? parsedVisits : 0;

  // Fail closed when persistent storage is unavailable (e.g. restricted Private Browsing)
  if (!resolved.localStorage) {
    return { shouldShow: false, visitCount: 0, browser, reason: 'first_visit' };
  }

  const countedThisSession = safeStorageGet(resolved.sessionStorage, sessionKey) === '1';
  if (!countedThisSession) {
    const nextCount = visitCount + 1;
    const savedVisit = safeStorageSet(resolved.localStorage, visitsKey, String(nextCount));
    if (!savedVisit) {
      return { shouldShow: false, visitCount: 0, browser, reason: 'first_visit' };
    }
    safeStorageSet(resolved.sessionStorage, sessionKey, '1');
    visitCount = nextCount;
  }

  if (visitCount < IOS_A2HS_MIN_VISITS) {
    return { shouldShow: false, visitCount, browser, reason: 'first_visit' };
  }

  return { shouldShow: true, visitCount, browser, reason: 'ok' };
}

export function dismissIosInstallPrompt(
  userId: string | null | undefined,
  localStorage?: StorageLike | null
): void {
  const uid = (userId || '').trim();
  if (!uid) return;
  const storage = localStorage === undefined ? getDefaultEnv().localStorage : localStorage;
  safeStorageSet(storage, `${DISMISSED_KEY_PREFIX}${uid}`, '1');
}
