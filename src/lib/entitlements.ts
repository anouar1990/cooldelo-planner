export type PlanType = 'free' | 'starter' | 'pro';
export type BillingCycle = 'monthly' | 'annual';
export type SubscriptionStatus = 'free' | 'active' | 'past_due' | 'cancelled' | 'trialing';

export type SubscriptionFeature =
  | 'inventory'
  | 'design_downloads'
  | 'pdf_invoices'
  | 'nesting'
  | 'csv_export'
  | 'whatsapp'
  | 'analytics'
  | 'team';

export const STARTER_NESTING_MAX_PARTS = 25;

export function canPlanAccessFeature(
  plan: PlanType,
  status: SubscriptionStatus,
  feature: SubscriptionFeature
): boolean {
  // Exclude design_downloads during 3-day trial period to prevent file scraping
  if (feature === 'design_downloads' && status === 'trialing') {
    return false;
  }

  if (plan === 'pro') {
    return true;
  }

  if (plan === 'starter') {
    return (
      feature === 'inventory' ||
      feature === 'design_downloads' ||
      feature === 'pdf_invoices' ||
      feature === 'nesting'
    );
  }

  return false;
}

export function getNestingPartLimit(plan: PlanType): number | null {
  if (plan === 'pro') return null;
  if (plan === 'starter') return STARTER_NESTING_MAX_PARTS;
  return 0;
}

export interface NestingValidationResult {
  valid: boolean;
  allowed: boolean;
  normalizedQty: number | null;
  maxParts: number | null;
  reason: 'ok' | 'invalid_input' | 'free_restricted' | 'starter_limit_exceeded';
  message?: string;
}

/**
 * Parses and validates part quantity inputs strictly as positive integers (>= 1)
 * and enforces plan-level True-Shape Nesting caps (Free = blocked, Starter = 25 max,
 * Pro = unlimited).
 */
export function validateNestingPartCount(
  plan: PlanType,
  rawQuantity: number | string
): NestingValidationResult {
  const maxParts = getNestingPartLimit(plan);

  let parsed: number | null = null;
  if (typeof rawQuantity === 'number') {
    if (Number.isSafeInteger(rawQuantity) && rawQuantity >= 1) {
      parsed = rawQuantity;
    }
  } else if (typeof rawQuantity === 'string') {
    const trimmed = rawQuantity.trim();
    if (/^\d+$/.test(trimmed)) {
      const asInt = Number.parseInt(trimmed, 10);
      if (Number.isSafeInteger(asInt) && asInt >= 1) {
        parsed = asInt;
      }
    }
  }

  if (parsed === null) {
    return {
      valid: false,
      allowed: false,
      normalizedQty: null,
      maxParts,
      reason: 'invalid_input',
      message: 'Enter a valid whole number of parts (minimum 1).',
    };
  }

  if (plan === 'free') {
    return {
      valid: true,
      allowed: false,
      normalizedQty: parsed,
      maxParts,
      reason: 'free_restricted',
      message:
        'True-Shape Sheet Nesting requires Starter ($9/mo, up to 25 parts) or Workshop Pro ($19/mo, unlimited).',
    };
  }

  if (plan === 'starter' && parsed > STARTER_NESTING_MAX_PARTS) {
    return {
      valid: true,
      allowed: false,
      normalizedQty: parsed,
      maxParts,
      reason: 'starter_limit_exceeded',
      message: `Starter plan supports up to ${STARTER_NESTING_MAX_PARTS} parts per nest (requested ${parsed}). Reduce parts to ${STARTER_NESTING_MAX_PARTS} or upgrade to Workshop Pro ($19/mo) for unlimited multi-sheet nesting.`,
    };
  }

  return {
    valid: true,
    allowed: true,
    normalizedQty: parsed,
    maxParts,
    reason: 'ok',
  };
}

/**
 * Validates adding or importing a batch of parts into an existing nesting workspace.
 */
export function validateNestingImportBatch(
  plan: PlanType,
  currentTotalParts: number,
  incomingParts: number
): NestingValidationResult {
  if (
    !Number.isSafeInteger(currentTotalParts) ||
    currentTotalParts < 0 ||
    !Number.isSafeInteger(incomingParts) ||
    incomingParts < 1
  ) {
    return {
      valid: false,
      allowed: false,
      normalizedQty: null,
      maxParts: getNestingPartLimit(plan),
      reason: 'invalid_input',
      message: 'Invalid part count detected during import.',
    };
  }

  return validateNestingPartCount(plan, currentTotalParts + incomingParts);
}
