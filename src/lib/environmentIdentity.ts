export const PRODUCTION_SUPABASE_REF = 'kfydsuuelaxaffntdjxh';
export const STAGING_SUPABASE_REF = 'aokqgkwlbnxclrnawtja';

export const PRODUCTION_WEB_HOSTS = new Set([
  '0machine.com',
  'www.0machine.com',
  'app.0machine.com',
]);

export type DeploymentContext = 'local' | 'staging' | 'production' | 'unknown';
export type SupabaseTarget = 'staging' | 'production' | 'unknown';
export type StripeMode = 'test' | 'live' | 'unknown';
export type EnvironmentStatus =
  | 'local_test'
  | 'staging'
  | 'production'
  | 'mismatch'
  | 'unknown';

export interface EnvironmentDetectionInput {
  hostname?: string | null;
  origin?: string | null;
  deploymentEnv?: string | null;
  supabaseUrl?: string | null;
  billingApiUrl?: string | null;
  stripePublishableKey?: string | null;
  stripeModeHint?: string | null;
  stripeGatewayMode?: string | null;
  gitBranch?: string | null;
  commitSha?: string | null;
}

export interface EnvironmentIdentity {
  status: EnvironmentStatus;
  deploymentContext: DeploymentContext;
  supabaseTarget: SupabaseTarget;
  stripeMode: StripeMode;
  badgeLabel: string;
  shortLabel: string;
  warningText: string;
  isSafe: boolean;
  mismatchReasons: string[];
  appUrl: string;
  supabaseRef: string;
  deploymentBranch: string;
  commitSha: string;
}

function cleanStr(value?: string | null): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function extractSupabaseProjectRef(supabaseUrl?: string | null): string | null {
  const raw = cleanStr(supabaseUrl);
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const match = parsed.hostname.toLowerCase().match(/^([a-z0-9]{10,40})\.supabase\.co$/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

export function detectStripeMode({
  publishableKey,
  modeHint,
  gatewayMode,
}: {
  publishableKey?: string | null;
  modeHint?: string | null;
  gatewayMode?: string | null;
} = {}): { mode: StripeMode; conflict: boolean } {
  const detected: StripeMode[] = [];

  const pk = cleanStr(publishableKey);
  if (/^pk_test_/i.test(pk)) detected.push('test');
  else if (/^pk_live_/i.test(pk)) detected.push('live');

  const hint = cleanStr(modeHint).toLowerCase();
  if (hint === 'test' || hint === 'sandbox') detected.push('test');
  else if (hint === 'live' || hint === 'production') detected.push('live');

  const gw = cleanStr(gatewayMode).toLowerCase();
  if (gw === 'test' || gw === 'sandbox') detected.push('test');
  else if (gw === 'live' || gw === 'production') detected.push('live');

  const unique = Array.from(new Set(detected));
  if (unique.length === 0) return { mode: 'unknown', conflict: false };
  if (unique.length > 1) return { mode: 'unknown', conflict: true };
  return { mode: unique[0], conflict: false };
}

function isLocalHostname(host: string): boolean {
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

function isStagingHostname(host: string): boolean {
  return (
    host.endsWith('.vercel.app') ||
    host.startsWith('staging.') ||
    host.startsWith('app-staging.') ||
    host.startsWith('staging-')
  );
}

function classifyDeploymentContext(
  hostname: string,
  deploymentEnvRaw: string
): DeploymentContext {
  const env = deploymentEnvRaw.toLowerCase();

  // Never trust URL alone — require verified deploymentEnv alignment or explicit mismatch check.
  if (env === 'preview' || env === 'staging') {
    if (!hostname || isLocalHostname(hostname) || isStagingHostname(hostname)) {
      return isLocalHostname(hostname) ? 'local' : 'staging';
    }
    if (PRODUCTION_WEB_HOSTS.has(hostname)) {
      // Deployment claims staging/preview while running on a production domain -> unknown/unsafe until checked below.
      return 'staging';
    }
    return 'unknown';
  }

  if (env === 'development' || env === 'local' || env === 'test') {
    if (!hostname || isLocalHostname(hostname)) return 'local';
    if (isStagingHostname(hostname)) return 'staging';
    if (PRODUCTION_WEB_HOSTS.has(hostname)) return 'local';
    return 'unknown';
  }

  if (env === 'production') {
    if (PRODUCTION_WEB_HOSTS.has(hostname)) return 'production';
    if (isLocalHostname(hostname)) return 'local';
    if (isStagingHostname(hostname)) return 'staging';
    return 'unknown';
  }

  // Missing or unrecognized deploymentEnv cannot reliably prove environment identity.
  return 'unknown';
}

function extractHost(rawUrl?: string | null): string | null {
  const clean = cleanStr(rawUrl);
  if (!clean) return null;
  try {
    return new URL(clean).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function resolveEnvironmentIdentity(
  input: EnvironmentDetectionInput = {}
): EnvironmentIdentity {
  const hostname = cleanStr(input.hostname).toLowerCase();
  const origin = cleanStr(input.origin);
  const deploymentEnv = cleanStr(input.deploymentEnv);
  const supabaseRefRaw = extractSupabaseProjectRef(input.supabaseUrl);
  const billingHost = extractHost(input.billingApiUrl);

  const supabaseTarget: SupabaseTarget =
    supabaseRefRaw === PRODUCTION_SUPABASE_REF
      ? 'production'
      : supabaseRefRaw === STAGING_SUPABASE_REF
      ? 'staging'
      : 'unknown';

  const deploymentContext = classifyDeploymentContext(hostname, deploymentEnv);
  const stripeInfo = detectStripeMode({
    publishableKey: input.stripePublishableKey,
    modeHint: input.stripeModeHint,
    gatewayMode: input.stripeGatewayMode,
  });

  const mismatchReasons: string[] = [];

  if (stripeInfo.conflict) {
    mismatchReasons.push('Conflicting Stripe mode signals (test and live indicators both detected).');
  }

  const isNonProdContext = deploymentContext === 'local' || deploymentContext === 'staging';

  if (isNonProdContext) {
    if (supabaseTarget === 'production') {
      mismatchReasons.push(
        `Non-production UI (${deploymentContext}) is connected to PRODUCTION Supabase (${PRODUCTION_SUPABASE_REF}).`
      );
    }
    if (stripeInfo.mode === 'live') {
      mismatchReasons.push(
        `Non-production UI (${deploymentContext}) detected LIVE Stripe mode.`
      );
    }
    if (billingHost && PRODUCTION_WEB_HOSTS.has(billingHost)) {
      mismatchReasons.push(
        `Non-production UI (${deploymentContext}) is pointing to PRODUCTION billing host (${billingHost}).`
      );
    }
    if (PRODUCTION_WEB_HOSTS.has(hostname)) {
      mismatchReasons.push(
        `Deployment env (${deploymentEnv || 'unknown'}) conflicts with production host (${hostname}).`
      );
    }
  }

  if (deploymentContext === 'production') {
    if (supabaseTarget === 'staging') {
      mismatchReasons.push(
        `PRODUCTION UI is connected to STAGING Supabase (${STAGING_SUPABASE_REF}).`
      );
    }
    if (stripeInfo.mode === 'test') {
      mismatchReasons.push('PRODUCTION UI detected TEST Stripe mode.');
    }
    if (billingHost && isStagingHostname(billingHost)) {
      mismatchReasons.push(
        `PRODUCTION UI is pointing to non-production billing host (${billingHost}).`
      );
    }
  }

  const safeAppUrl = origin || (hostname ? `https://${hostname}` : 'Unverified');
  const safeRef = supabaseRefRaw || 'Unverified';
  const safeBranch = cleanStr(input.gitBranch) || 'Unavailable';
  const safeCommit = cleanStr(input.commitSha)
    ? cleanStr(input.commitSha).slice(0, 12)
    : 'Unavailable';

  if (mismatchReasons.length > 0) {
    return {
      status: 'mismatch',
      deploymentContext,
      supabaseTarget,
      stripeMode: stripeInfo.mode,
      badgeLabel: 'CRITICAL MISMATCH — STOP',
      shortLabel: 'MISMATCH — STOP',
      warningText: mismatchReasons[0],
      isSafe: false,
      mismatchReasons,
      appUrl: safeAppUrl,
      supabaseRef: safeRef,
      deploymentBranch: safeBranch,
      commitSha: safeCommit,
    };
  }

  if (deploymentContext === 'unknown' || supabaseTarget === 'unknown') {
    return {
      status: 'unknown',
      deploymentContext,
      supabaseTarget,
      stripeMode: stripeInfo.mode,
      badgeLabel: 'UNKNOWN ENVIRONMENT — STOP',
      shortLabel: 'UNKNOWN — STOP',
      warningText:
        'Environment could not be reliably verified. Stop before editing data or processing payments.',
      isSafe: false,
      mismatchReasons,
      appUrl: safeAppUrl,
      supabaseRef: safeRef,
      deploymentBranch: safeBranch,
      commitSha: safeCommit,
    };
  }

  if (deploymentContext === 'local' && supabaseTarget === 'staging') {
    return {
      status: 'local_test',
      deploymentContext,
      supabaseTarget,
      stripeMode: stripeInfo.mode,
      badgeLabel: 'TEST MODE — STAGING',
      shortLabel: 'TEST MODE',
      warningText: 'Localhost · All changes and data are test-only.',
      isSafe: true,
      mismatchReasons: [],
      appUrl: safeAppUrl,
      supabaseRef: safeRef,
      deploymentBranch: safeBranch,
      commitSha: safeCommit,
    };
  }

  if (deploymentContext === 'staging' && supabaseTarget === 'staging') {
    return {
      status: 'staging',
      deploymentContext,
      supabaseTarget,
      stripeMode: stripeInfo.mode,
      badgeLabel: 'TEST MODE — STAGING',
      shortLabel: 'TEST MODE',
      warningText: 'Staging Preview · All changes and data are test-only.',
      isSafe: true,
      mismatchReasons: [],
      appUrl: safeAppUrl,
      supabaseRef: safeRef,
      deploymentBranch: safeBranch,
      commitSha: safeCommit,
    };
  }

  return {
    status: 'production',
    deploymentContext,
    supabaseTarget,
    stripeMode: stripeInfo.mode,
    badgeLabel: 'LIVE PRODUCTION',
    shortLabel: 'LIVE PROD',
    warningText: 'Actions affect real customers and live business data.',
    isSafe: true,
    mismatchReasons: [],
    appUrl: safeAppUrl,
    supabaseRef: safeRef,
    deploymentBranch: safeBranch,
    commitSha: safeCommit,
  };
}
