import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import {
  PRODUCTION_SUPABASE_REF,
  isPreviewOrStagingContext,
  resolveBillingApiBaseUrl,
  resolveSupabaseRuntimeConfig,
} from '../src/lib/runtimeEnv.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

test('isPreviewOrStagingContext detects staging flags and Vercel/staging preview hosts', () => {
  assert.equal(isPreviewOrStagingContext({ appEnv: 'staging' }), true);
  assert.equal(isPreviewOrStagingContext({ appEnv: 'preview' }), true);
  assert.equal(isPreviewOrStagingContext({ hostname: 'lasercut-planner-git-staging.vercel.app' }), true);
  assert.equal(isPreviewOrStagingContext({ hostname: 'app-staging.0machine.com' }), true);
  assert.equal(isPreviewOrStagingContext({ hostname: 'app.0machine.com', appEnv: 'production' }), false);
  assert.equal(isPreviewOrStagingContext({ hostname: 'localhost' }), false);
});

test('resolveSupabaseRuntimeConfig blocks production Supabase fallback in staging/preview', () => {
  assert.throws(
    () =>
      resolveSupabaseRuntimeConfig({
        url: '',
        anonKey: 'staging-anon',
        appEnv: 'staging',
        hostname: 'app-staging.0machine.com',
        defaultUrl: `https://${PRODUCTION_SUPABASE_REF}.supabase.co`,
        defaultAnonKey: 'prod-anon',
      }),
    /EXPO_PUBLIC_SUPABASE_URL is required/
  );

  assert.throws(
    () =>
      resolveSupabaseRuntimeConfig({
        url: `https://${PRODUCTION_SUPABASE_REF}.supabase.co`,
        anonKey: 'staging-anon',
        appEnv: '',
        hostname: 'lasercut-planner-preview.vercel.app',
        defaultUrl: `https://${PRODUCTION_SUPABASE_REF}.supabase.co`,
        defaultAnonKey: 'prod-anon',
      }),
    /cannot use production Supabase/
  );

  const stagingOk = resolveSupabaseRuntimeConfig({
    url: 'https://stagingproj123.supabase.co',
    anonKey: 'staging-anon',
    appEnv: 'staging',
    hostname: 'lasercut-planner-preview.vercel.app',
    defaultUrl: `https://${PRODUCTION_SUPABASE_REF}.supabase.co`,
    defaultAnonKey: 'prod-anon',
  });
  assert.deepEqual(stagingOk, {
    url: 'https://stagingproj123.supabase.co',
    anonKey: 'staging-anon',
  });

  // Production unchanged
  const prodOk = resolveSupabaseRuntimeConfig({
    url: '',
    anonKey: '',
    appEnv: 'production',
    hostname: 'app.0machine.com',
    defaultUrl: `https://${PRODUCTION_SUPABASE_REF}.supabase.co`,
    defaultAnonKey: 'prod-anon',
  });
  assert.equal(prodOk.url, `https://${PRODUCTION_SUPABASE_REF}.supabase.co`);
});

test('resolveBillingApiBaseUrl prevents *.vercel.app / staging fallbacks to www.0machine.com while preserving prod & localhost', () => {
  assert.throws(
    () =>
      resolveBillingApiBaseUrl({
        configuredUrl: '',
        appEnv: 'staging',
        hostname: 'lasercut-planner-git-staging.vercel.app',
        port: '',
        isWeb: true,
      }),
    /EXPO_PUBLIC_BILLING_API_URL is required/
  );

  assert.throws(
    () =>
      resolveBillingApiBaseUrl({
        configuredUrl: 'https://www.0machine.com',
        appEnv: 'staging',
        hostname: 'app-staging.0machine.com',
        port: '',
        isWeb: true,
      }),
    /cannot point to production host/
  );

  assert.equal(
    resolveBillingApiBaseUrl({
      configuredUrl: 'https://0machine-landing-git-staging.vercel.app/',
      appEnv: 'staging',
      hostname: 'lasercut-planner-git-staging.vercel.app',
      port: '',
      isWeb: true,
    }),
    'https://0machine-landing-git-staging.vercel.app'
  );

  // Production behavior unchanged
  assert.equal(
    resolveBillingApiBaseUrl({
      configuredUrl: '',
      appEnv: 'production',
      hostname: 'app.0machine.com',
      port: '',
      isWeb: true,
    }),
    'https://www.0machine.com'
  );

  // Localhost behavior unchanged
  assert.equal(
    resolveBillingApiBaseUrl({
      configuredUrl: '',
      appEnv: '',
      hostname: 'localhost',
      port: '8081',
      isWeb: true,
    }),
    'http://localhost:3199'
  );
});

test('/nest runtime-config fail-closed guard rejects staging without explicit staging config', async () => {
  const nestAppSrc = fs.readFileSync(path.join(rootDir, 'public/nest/app.js'), 'utf8');
  const laserAiSrc = fs.readFileSync(path.join(rootDir, 'public/nest/engine/laser-ai.js'), 'utf8');
  const fixImportSrc = fs.readFileSync(path.join(rootDir, 'scripts/fix-import-meta.js'), 'utf8');
  const nestHtmlSrc = fs.readFileSync(path.join(rootDir, 'public/nest/index.html'), 'utf8');

  assert.match(nestHtmlSrc, /\/nest\/runtime-config\.js/);
  assert.match(fixImportSrc, /runtime-config\.js/);
  assert.match(fixImportSrc, /Staging build blocked/);
  assert.match(nestAppSrc, /window\.__OMACHINE_RUNTIME_CONFIG__/);
  assert.match(laserAiSrc, /window\.__OMACHINE_RUNTIME_CONFIG__/);

  // Verify LaserAiEngine fail-closed behavior in VM on preview hostname without staging billingApiUrl
  const sandbox = {
    console, Math, JSON, Object, Array, Number, String, Boolean, Set, Map, Promise, Date, RegExp, Error,
    AbortController, setTimeout, clearTimeout,
    document: { createElement: () => ({ getContext: () => ({}) }) },
    localStorage: { getItem: () => null, setItem() {} },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    window: {
      location: { hostname: 'lasercut-planner-preview.vercel.app', port: '' },
      __OMACHINE_RUNTIME_CONFIG__: { appEnv: 'staging', billingApiUrl: '' },
      dispatchEvent() {},
    },
    fetch: async () => {
      throw new Error('fetch should not be reached when staging billingApiUrl is missing');
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(`${laserAiSrc}\nthis.LaserAiEngine = LaserAiEngine;`, sandbox);
  const engine = new sandbox.LaserAiEngine();
  await assert.rejects(
    () => engine.generateFromPrompt('Custom mechanical bracket', 'standard', { targetWidthMm: 100 }),
    /Staging isolation error: missing billingApiUrl/
  );
});
