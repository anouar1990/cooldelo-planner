import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRODUCTION_SUPABASE_REF,
  STAGING_SUPABASE_REF,
  extractSupabaseProjectRef,
  resolveEnvironmentIdentity,
} from '../src/lib/environmentIdentity.ts';

const STAGING_URL = `https://${STAGING_SUPABASE_REF}.supabase.co`;
const PROD_URL = `https://${PRODUCTION_SUPABASE_REF}.supabase.co`;

function assertNoSecrets(obj) {
  const serialized = JSON.stringify(obj);
  for (const forbidden of ['sk_live_', 'sk_test_', 'pk_live_', 'pk_test_', 'whsec_', 'eyJ', 'service_role']) {
    assert.equal(serialized.includes(forbidden), false, `Identity payload leaked "${forbidden}"`);
  }
}

test('extractSupabaseProjectRef parses valid supabase.co URLs only', () => {
  assert.equal(extractSupabaseProjectRef(STAGING_URL), STAGING_SUPABASE_REF);
  assert.equal(extractSupabaseProjectRef(PROD_URL), PRODUCTION_SUPABASE_REF);
  assert.equal(extractSupabaseProjectRef('https://evil.example.com'), null);
  assert.equal(extractSupabaseProjectRef(''), null);
});

test('Localhost + Staging Supabase -> local_test (TEST MODE — STAGING)', () => {
  const id = resolveEnvironmentIdentity({
    hostname: 'localhost',
    origin: 'http://localhost:8085',
    deploymentEnv: 'staging',
    supabaseUrl: STAGING_URL,
    billingApiUrl: 'http://localhost:3199',
    stripePublishableKey: 'pk_test_fake_123',
    gitBranch: 'staging',
    commitSha: 'abcdef1234567890',
  });
  assert.equal(id.status, 'local_test');
  assert.equal(id.badgeLabel, 'TEST MODE — STAGING');
  assert.equal(id.isSafe, true);
  assert.equal(id.supabaseRef, STAGING_SUPABASE_REF);
  assert.equal(id.stripeMode, 'test');
  assert.equal(id.commitSha, 'abcdef123456');
  assertNoSecrets(id);
});

test('Staging Preview + Staging Supabase + Test Stripe -> staging', () => {
  const id = resolveEnvironmentIdentity({
    hostname: '0machine-staging.vercel.app',
    origin: 'https://0machine-staging.vercel.app',
    deploymentEnv: 'preview',
    supabaseUrl: STAGING_URL,
    billingApiUrl: 'https://0machine-landing-git-staging.vercel.app',
    stripeGatewayMode: 'sandbox',
  });
  assert.equal(id.status, 'staging');
  assert.equal(id.badgeLabel, 'TEST MODE — STAGING');
  assert.equal(id.isSafe, true);
  assert.equal(id.stripeMode, 'test');
  assertNoSecrets(id);
});

test('Production + Production Supabase + Live Stripe -> production', () => {
  const id = resolveEnvironmentIdentity({
    hostname: 'app.0machine.com',
    origin: 'https://app.0machine.com',
    deploymentEnv: 'production',
    supabaseUrl: PROD_URL,
    billingApiUrl: 'https://www.0machine.com',
    stripePublishableKey: 'pk_live_fake_123',
    stripeGatewayMode: 'live',
  });
  assert.equal(id.status, 'production');
  assert.equal(id.badgeLabel, 'LIVE PRODUCTION');
  assert.equal(id.isSafe, true);
  assert.equal(id.stripeMode, 'live');
  assertNoSecrets(id);
});

test('Mismatch: Localhost connected to Production Supabase -> mismatch STOP', () => {
  const id = resolveEnvironmentIdentity({
    hostname: 'localhost',
    deploymentEnv: 'development',
    supabaseUrl: PROD_URL,
  });
  assert.equal(id.status, 'mismatch');
  assert.equal(id.isSafe, false);
  assert.match(id.badgeLabel, /CRITICAL MISMATCH/);
  assertNoSecrets(id);
});

test('Mismatch: Staging Preview connected to Production Supabase -> mismatch STOP', () => {
  const id = resolveEnvironmentIdentity({
    hostname: 'my-preview.vercel.app',
    deploymentEnv: 'preview',
    supabaseUrl: PROD_URL,
  });
  assert.equal(id.status, 'mismatch');
  assert.equal(id.isSafe, false);
  assertNoSecrets(id);
});

test('Mismatch: Staging connected to Live Stripe -> mismatch STOP', () => {
  const id = resolveEnvironmentIdentity({
    hostname: 'my-preview.vercel.app',
    deploymentEnv: 'preview',
    supabaseUrl: STAGING_URL,
    stripePublishableKey: 'pk_live_fake_123',
  });
  assert.equal(id.status, 'mismatch');
  assert.equal(id.isSafe, false);
  assertNoSecrets(id);
});

test('Mismatch: Production connected to Staging Supabase -> mismatch STOP', () => {
  const id = resolveEnvironmentIdentity({
    hostname: 'app.0machine.com',
    deploymentEnv: 'production',
    supabaseUrl: STAGING_URL,
  });
  assert.equal(id.status, 'mismatch');
  assert.equal(id.isSafe, false);
  assertNoSecrets(id);
});

test('Mismatch: Production connected to Test Stripe -> mismatch STOP', () => {
  const id = resolveEnvironmentIdentity({
    hostname: 'app.0machine.com',
    deploymentEnv: 'production',
    supabaseUrl: PROD_URL,
    stripeGatewayMode: 'test',
  });
  assert.equal(id.status, 'mismatch');
  assert.equal(id.isSafe, false);
  assertNoSecrets(id);
});

test('Mismatch: Conflicting Stripe key vs gateway mode -> mismatch STOP', () => {
  const id = resolveEnvironmentIdentity({
    hostname: 'my-preview.vercel.app',
    deploymentEnv: 'preview',
    supabaseUrl: STAGING_URL,
    stripePublishableKey: 'pk_test_fake_123',
    stripeGatewayMode: 'live',
  });
  assert.equal(id.status, 'mismatch');
  assert.equal(id.isSafe, false);
  assertNoSecrets(id);
});

test('Unknown: Missing deploymentEnv even on production hostname -> UNKNOWN STOP', () => {
  const id = resolveEnvironmentIdentity({
    hostname: 'app.0machine.com',
    deploymentEnv: '',
    supabaseUrl: PROD_URL,
  });
  assert.equal(id.status, 'unknown');
  assert.equal(id.badgeLabel, 'UNKNOWN ENVIRONMENT — STOP');
  assert.equal(id.isSafe, false);
  assertNoSecrets(id);
});

test('Unknown: Valid host with unrecognized/missing Supabase ref -> UNKNOWN STOP', () => {
  const id = resolveEnvironmentIdentity({
    hostname: 'localhost',
    deploymentEnv: 'staging',
    supabaseUrl: 'https://unknownref12345.supabase.co',
  });
  assert.equal(id.status, 'unknown');
  assert.equal(id.isSafe, false);
  assertNoSecrets(id);
});
