export const STRIPE_SESSION_ID_REGEX = /^cs_(?:test|live)_[A-Za-z0-9_]+$/;

export type CheckoutVerificationStatus =
  | 'idle'
  | 'verifying'
  | 'activated'
  | 'missing'
  | 'invalid'
  | 'cancelled'
  | 'pending_timeout';

export interface CheckoutVerificationState {
  status: CheckoutVerificationStatus;
  planLabel?: string;
  message?: string;
  isTrial?: boolean;
}

export type VerifySessionClassification =
  | 'verified_ai_recharge'
  | 'verified_trial'
  | 'verified_purchase'
  | 'terminal_cancelled'
  | 'terminal_invalid'
  | 'retry';

const TERMINAL_CANCELLED_STATUSES = new Set([
  'canceled',
  'cancelled',
  'expired',
  'incomplete_expired',
  'unpaid',
  'past_due',
]);

/**
 * Classifies `/api/verify-session` responses fail-closed so Meta `Purchase` or
 * `StartTrial` events can ONLY fire after Stripe confirms a valid paid or
 * active-trial Checkout Session server-side.
 */
export function classifyVerifySessionResponse(
  httpStatus: number,
  data: any
): VerifySessionClassification {
  if (httpStatus === 200 && data && typeof data === 'object') {
    if (data.isAiRecharge === true) {
      if (
        data.paid === true &&
        typeof data.amountUsd === 'number' &&
        Number.isFinite(data.amountUsd) &&
        data.amountUsd > 0
      ) {
        return 'verified_ai_recharge';
      }
      if (TERMINAL_CANCELLED_STATUSES.has(String(data.status || '').toLowerCase())) {
        return 'terminal_cancelled';
      }
      return 'retry';
    }

    if (data.isPro === true) {
      const hasNumericAmount =
        typeof data.amountUsd === 'number' && Number.isFinite(data.amountUsd);
      if (
        data.isTrial === true ||
        (String(data.status || '').toLowerCase() === 'trialing' &&
          hasNumericAmount &&
          data.amountUsd === 0)
      ) {
        return 'verified_trial';
      }

      if (data.paid === true && hasNumericAmount && data.amountUsd > 0) {
        return 'verified_purchase';
      }

      return 'retry';
    }

    const statusLower = String(data.status || '').toLowerCase();
    if (TERMINAL_CANCELLED_STATUSES.has(statusLower)) {
      return 'terminal_cancelled';
    }
  }

  const errorText = String(data?.error || data?.message || '');
  if (
    httpStatus === 400 ||
    httpStatus === 404 ||
    /no such checkout\.session|valid stripe session_id|not a subscription|resource_missing/i.test(
      errorText
    )
  ) {
    return 'terminal_invalid';
  }

  return 'retry';
}
