export type AuthSessionOrigin =
  | 'init'
  | 'signin'
  | 'signup'
  | 'otp_verify'
  | 'auth_state_signed_in'
  | 'token_refresh'
  | 'other';

export interface AuthConversionDecision {
  shouldTrack: boolean;
  method: string;
  reason: string;
}

export interface AuthUserLike {
  id?: string | null;
  created_at?: string | null;
  last_sign_in_at?: string | null;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
  app_metadata?: { provider?: string } | null;
  identities?: Array<{ provider?: string }> | null;
}

const CONFIRMATION_RECENCY_MS = 10 * 60 * 1000;
const SAME_SESSION_DRIFT_MS = 2 * 60 * 1000;

export function resolveAuthMethod(user: AuthUserLike | null | undefined): string {
  return user?.app_metadata?.provider || user?.identities?.[0]?.provider || 'email';
}

/**
 * Determines whether a Supabase auth session transition represents a newly
 * verified registration that should fire `CompleteRegistration` (`signup_completed`).
 *
 * Delayed email OTP/link confirmations hours or days after `created_at` qualify,
 * whereas ordinary sign-ins, token refreshes, unverified sessions, and returning
 * OAuth logins never trigger `CompleteRegistration`.
 */
export function shouldTrackCompleteRegistration(
  user: AuthUserLike | null | undefined,
  origin: AuthSessionOrigin,
  nowMs: number = Date.now(),
  urlHints?: { authCallbackType?: string | null }
): AuthConversionDecision {
  const method = resolveAuthMethod(user);

  if (!user?.id) {
    return { shouldTrack: false, method, reason: 'missing_user_id' };
  }

  if (origin === 'signin' || origin === 'token_refresh' || origin === 'other') {
    return { shouldTrack: false, method, reason: `ignored_origin_${origin}` };
  }

  if (origin === 'otp_verify') {
    return { shouldTrack: true, method, reason: 'verified_signup_otp' };
  }

  if (origin === 'signup') {
    if (method === 'email' && !(user.email_confirmed_at || user.confirmed_at)) {
      return { shouldTrack: false, method, reason: 'email_not_confirmed' };
    }
    return { shouldTrack: true, method, reason: 'immediate_signup_session' };
  }

  // Remaining origins: 'init' or 'auth_state_signed_in' (handles OAuth & email confirmation link redirects)
  if (method === 'email') {
    const confirmedIso = user.email_confirmed_at || user.confirmed_at;
    if (!confirmedIso) {
      return { shouldTrack: false, method, reason: 'email_not_confirmed' };
    }

    if (urlHints?.authCallbackType === 'signup') {
      return { shouldTrack: true, method, reason: 'signup_callback_link' };
    }

    const confirmedMs = Date.parse(confirmedIso);
    const lastSignInMs = user.last_sign_in_at ? Date.parse(user.last_sign_in_at) : confirmedMs;
    if (
      Number.isFinite(confirmedMs) &&
      nowMs - confirmedMs >= -60_000 &&
      nowMs - confirmedMs <= CONFIRMATION_RECENCY_MS &&
      Number.isFinite(lastSignInMs) &&
      Math.abs(lastSignInMs - confirmedMs) <= SAME_SESSION_DRIFT_MS
    ) {
      return { shouldTrack: true, method, reason: 'fresh_email_confirmation' };
    }

    return { shouldTrack: false, method, reason: 'returning_email_user' };
  }

  // OAuth (e.g. Google): genuine first-time registration when created_at and last_sign_in_at match within recency window
  const createdMs = user.created_at ? Date.parse(user.created_at) : NaN;
  const lastSignInMs = user.last_sign_in_at ? Date.parse(user.last_sign_in_at) : createdMs;
  if (
    Number.isFinite(createdMs) &&
    nowMs - createdMs >= -60_000 &&
    nowMs - createdMs <= CONFIRMATION_RECENCY_MS &&
    Number.isFinite(lastSignInMs) &&
    Math.abs(lastSignInMs - createdMs) <= SAME_SESSION_DRIFT_MS
  ) {
    return { shouldTrack: true, method, reason: 'new_oauth_registration' };
  }

  return { shouldTrack: false, method, reason: 'returning_oauth_user' };
}
