export type AuthMode = 'signin' | 'signup';
export type IntendedPlan = 'starter' | 'pro';
export type IntendedCycle = 'monthly' | 'annual';
export type WorkspaceDestination = 'dashboard' | 'account' | 'billing' | 'credits' | 'settings';

export const ALLOWED_WORKSPACE_DESTINATIONS: ReadonlySet<WorkspaceDestination> = new Set([
  'dashboard',
  'account',
  'billing',
  'credits',
  'settings',
]);

const PLAN_STORAGE_KEY = '0machine_intended_plan';
const CYCLE_STORAGE_KEY = '0machine_intended_cycle';
const DEST_STORAGE_KEY = '0machine_intended_dest';

export function parseWorkspaceDestination(raw?: string | null): WorkspaceDestination | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toLowerCase();
  if (!clean) return null;
  if (ALLOWED_WORKSPACE_DESTINATIONS.has(clean as WorkspaceDestination)) {
    return clean as WorkspaceDestination;
  }
  return null;
}

export function captureWorkspaceDestination(
  search?: string,
  storage?: Pick<Storage, 'setItem'> | null
): WorkspaceDestination | null {
  const rawSearch =
    search !== undefined
      ? search
      : typeof window !== 'undefined' && window.location
        ? window.location.search
        : '';
  const targetStorage =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? (() => {
            try {
              return window.sessionStorage;
            } catch {
              return null;
            }
          })()
        : null;

  try {
    const params = new URLSearchParams(rawSearch);
    const parsed = parseWorkspaceDestination(params.get('dest'));
    if (parsed && targetStorage) {
      targetStorage.setItem(DEST_STORAGE_KEY, parsed);
    }
    return parsed;
  } catch {
    return null;
  }
}

export function consumeWorkspaceDestination(
  storage?: Pick<Storage, 'getItem' | 'removeItem'> | null
): WorkspaceDestination | null {
  const targetStorage =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? (() => {
            try {
              return window.sessionStorage;
            } catch {
              return null;
            }
          })()
        : null;

  if (!targetStorage) return null;
  try {
    const raw = targetStorage.getItem(DEST_STORAGE_KEY);
    targetStorage.removeItem(DEST_STORAGE_KEY);
    return parseWorkspaceDestination(raw);
  } catch {
    return null;
  }
}

export interface InitialAuthContext {
  initialMode: AuthMode;
  callbackError: string;
}

/**
 * Resolves initial Sign In / Sign Up mode and preserves optional ?plan=&cycle=
 * handoff params + maps expired/invalid callback hash errors safely for display.
 */
export function resolveInitialAuthContext(): InitialAuthContext {
  if (typeof window === 'undefined') {
    return { initialMode: 'signin', callbackError: '' };
  }

  let initialMode: AuthMode = 'signin';
  let callbackError = '';

  try {
    const searchParams = new URLSearchParams(window.location.search);
    const modeParam = (searchParams.get('mode') || '').trim().toLowerCase();
    const planParam = (searchParams.get('plan') || '').trim().toLowerCase();
    const cycleParam = (searchParams.get('cycle') || '').trim().toLowerCase();

    if (planParam === 'starter' || planParam === 'pro') {
      sessionStorage.setItem(PLAN_STORAGE_KEY, planParam);
    }
    if (cycleParam === 'monthly' || cycleParam === 'annual') {
      sessionStorage.setItem(CYCLE_STORAGE_KEY, cycleParam);
    }

    const hasAdAttribution = Boolean(
      searchParams.get('utm_source') ||
        searchParams.get('fbclid') ||
        searchParams.get('gclid') ||
        searchParams.get('ttclid')
    );

    if (modeParam === 'signin') {
      initialMode = 'signin';
    } else if (
      modeParam === 'signup' ||
      planParam === 'starter' ||
      planParam === 'pro' ||
      hasAdAttribution
    ) {
      initialMode = 'signup';
    }

    const hashStr = window.location.hash.startsWith('#')
      ? window.location.hash.slice(1)
      : window.location.hash;
    const hashParams = new URLSearchParams(hashStr);
    const errCode = searchParams.get('error_code') || hashParams.get('error_code') || '';
    const errDesc =
      searchParams.get('error_description') || hashParams.get('error_description') || '';

    if (errCode === 'otp_expired' || errDesc.toLowerCase().includes('expired')) {
      callbackError =
        'Your verification link has expired. Sign in or enter your details again to request a fresh code.';
    } else if (searchParams.get('error') || hashParams.get('error')) {
      callbackError =
        'Authentication link could not be verified. Please sign in or try registering again.';
    }
  } catch {
    // Ignore storage / URL parsing errors in restricted browser modes
  }

  return { initialMode, callbackError };
}

/**
 * Peeks at any landing-page plan/cycle selection stored during signup handoff without clearing it.
 */
export function peekIntendedPlanSelection(): {
  plan?: IntendedPlan;
  cycle?: IntendedCycle;
} {
  if (typeof window === 'undefined') return {};
  try {
    const rawPlan = (sessionStorage.getItem(PLAN_STORAGE_KEY) || '').toLowerCase();
    const rawCycle = (sessionStorage.getItem(CYCLE_STORAGE_KEY) || '').toLowerCase();
    return {
      plan: rawPlan === 'starter' || rawPlan === 'pro' ? rawPlan : undefined,
      cycle: rawCycle === 'monthly' || rawCycle === 'annual' ? rawCycle : undefined,
    };
  } catch {
    return {};
  }
}

/**
 * Reads and clears any landing-page plan/cycle selection stored during signup handoff.
 */
export function consumeIntendedPlanSelection(): {
  plan?: IntendedPlan;
  cycle?: IntendedCycle;
} {
  if (typeof window === 'undefined') return {};
  try {
    const rawPlan = (sessionStorage.getItem(PLAN_STORAGE_KEY) || '').toLowerCase();
    const rawCycle = (sessionStorage.getItem(CYCLE_STORAGE_KEY) || '').toLowerCase();
    sessionStorage.removeItem(PLAN_STORAGE_KEY);
    sessionStorage.removeItem(CYCLE_STORAGE_KEY);
    return {
      plan: rawPlan === 'starter' || rawPlan === 'pro' ? rawPlan : undefined,
      cycle: rawCycle === 'monthly' || rawCycle === 'annual' ? rawCycle : undefined,
    };
  } catch {
    return {};
  }
}

/**
 * Sanitizes Supabase auth errors so internal config details or sensitive tokens are never shown.
 */
export function formatSafeAuthError(rawMessage?: string | null): string {
  const msg = String(rawMessage || '').trim();
  const lower = msg.toLowerCase();
  if (!msg) return 'Authentication failed. Please try again.';
  if (lower.includes('already') || lower.includes('registered')) {
    return 'An account with this email address already exists. Please sign in.';
  }
  if (lower.includes('invalid login') || lower.includes('invalid credentials')) {
    return 'Incorrect email or password. Please check your details and try again.';
  }
  if (lower.includes('expired') || lower.includes('invalid token') || lower.includes('otp')) {
    return 'Verification code is invalid or expired. Please request a new code.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Please confirm your email address with the verification code or link sent to your inbox.';
  }
  if (lower.includes('rate limit') || lower.includes('too many')) {
    return 'Too many attempts. Please wait a minute before trying again.';
  }
  if (lower.includes('password') && lower.includes('6')) {
    return 'Password must be at least 6 characters.';
  }
  return msg.slice(0, 180);
}
