import type { AuthSessionOrigin } from './authConversion';

export interface DeferredSessionRecord<TSession = unknown> {
  session: TSession;
  origin: AuthSessionOrigin;
}

export interface SignupHandoffController<TSession = unknown> {
  beginDeferredSignup: () => void;
  stashIfDeferred: (session: TSession, origin?: AuthSessionOrigin) => boolean;
  cancelDeferredSignup: () => void;
  commitDeferredSession: (
    fallbackSession?: TSession | null,
    fallbackOrigin?: AuthSessionOrigin
  ) => DeferredSessionRecord<TSession> | null;
  isDeferred: () => boolean;
}

/**
 * Coordinates deferred signup & OTP verification transitions so background
 * `onAuthStateChange('SIGNED_IN')` events cannot prematurely unmount the auth
 * screen or race with `SignupSuccessTransition` -> `completeSession(...)`.
 */
export function createSignupHandoffController<TSession = unknown>(): SignupHandoffController<TSession> {
  let deferred = false;
  let committed = false;
  let pending: DeferredSessionRecord<TSession> | null = null;

  const isSpecificOrigin = (origin?: AuthSessionOrigin) =>
    origin === 'otp_verify' || origin === 'signup';

  return {
    beginDeferredSignup() {
      deferred = true;
      committed = false;
      pending = null;
    },

    stashIfDeferred(session: TSession, origin: AuthSessionOrigin = 'other') {
      if (!deferred) {
        return false;
      }
      if (session) {
        if (!pending) {
          pending = { session, origin };
        } else {
          // Keep specific transition origin ('otp_verify' / 'signup') over generic 'auth_state_signed_in'
          const nextOrigin = isSpecificOrigin(origin) ? origin : pending.origin;
          pending = { session, origin: nextOrigin };
        }
      }
      return true;
    },

    cancelDeferredSignup() {
      deferred = false;
      committed = false;
      pending = null;
    },

    commitDeferredSession(
      fallbackSession: TSession | null = null,
      fallbackOrigin: AuthSessionOrigin = 'signup'
    ) {
      if (committed) {
        return null;
      }

      if (pending) {
        const resolved = pending;
        deferred = false;
        committed = true;
        pending = null;
        return resolved;
      }

      if (deferred && fallbackSession) {
        deferred = false;
        committed = true;
        pending = null;
        return { session: fallbackSession, origin: fallbackOrigin };
      }

      if (!deferred && fallbackSession) {
        committed = true;
        return { session: fallbackSession, origin: fallbackOrigin };
      }

      deferred = false;
      pending = null;
      return null;
    },

    isDeferred() {
      return deferred;
    },
  };
}
