import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { escapeHtml, sanitizePostgrestSearch } from '../src/lib/htmlEscape.ts';
import { createSharedAuthStorage } from '../src/lib/sharedAuthStorage.ts';
import { createSharedAuthStorage as createLandingSharedAuthStorage } from '../../0machine-landing/app/lib/shared-auth-storage.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function createCookieJar() {
  const jar = new Map();
  return {
    get cookie() {
      return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    },
    set cookie(header) {
      const parts = header.split(';').map((p) => p.trim());
      const eq = parts[0].indexOf('=');
      if (eq === -1) return;
      const name = parts[0].slice(0, eq);
      const val = parts[0].slice(eq + 1);
      if (parts.some((p) => /^max-age=0$/i.test(p))) {
        jar.delete(name);
      } else {
        jar.set(name, val);
      }
    },
  };
}

function createMemoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i] ?? null,
  };
}

test('escapeHtml neutralizes XSS vectors and sanitizePostgrestSearch strips filter metacharacters', () => {
  assert.equal(
    escapeHtml('<script>alert("x\'&1")</script>'),
    '&lt;script&gt;alert(&quot;x&#39;&amp;1&quot;)&lt;/script&gt;'
  );
  assert.equal(escapeHtml(null), '');
  assert.equal(
    sanitizePostgrestSearch('box,id.neq.1) (tags.cs.{"admin"}'),
    'box id.neq.1 tags.cs. admin'
  );
});

test('Cross-subdomain sign-out marker stops localStorage from resurrecting deleted session', () => {
  const doc = createCookieJar();
  const appStorage = createMemoryStorage();
  const wwwStorage = createMemoryStorage();

  const appAuth = createSharedAuthStorage({
    getDocument: () => doc,
    getLocation: () => ({ hostname: 'app.0machine.com', protocol: 'https:' }),
    getLocalStorage: () => appStorage,
  });
  const wwwAuth = createLandingSharedAuthStorage({
    getDocument: () => doc,
    getLocation: () => ({ hostname: 'www.0machine.com', protocol: 'https:' }),
    getLocalStorage: () => wwwStorage,
  });

  appAuth.setItem('sb-test-auth-token', '{"access_token":"abc"}');
  assert.equal(wwwAuth.getItem('sb-test-auth-token'), '{"access_token":"abc"}');

  // Sign out on www.0machine.com (app.0machine.com localStorage still has stale token)
  wwwAuth.removeItem('sb-test-auth-token');
  assert.ok(appStorage.getItem('sb-test-auth-token'));

  // Returning to app.0machine.com must NOT resurrect the signed-out session
  assert.equal(appAuth.getItem('sb-test-auth-token'), null);
  assert.equal(appStorage.getItem('sb-test-auth-token'), null);
});

test('useAuth removes localStorage.clear wipe and implements PASSWORD_RECOVERY / updatePassword', () => {
  const src = read('src/hooks/useAuth.ts');
  assert.doesNotMatch(src, /localStorage\.clear\(\)/);
  assert.match(src, /signOut\(\{\s*scope:\s*'global'\s*\}\)/);
  assert.match(src, /PASSWORD_RECOVERY/);
  assert.match(src, /supabase\.auth\.updateUser\(\{\s*password:\s*newPassword\s*\}\)/);
  assert.match(src, /isPasswordRecovery/);
});

test('PaywallScreen and ProUpgradeModal enforce Decision 1 (Credit Packs Separate) and accurate math', () => {
  for (const file of ['src/screens/PaywallScreen.tsx', 'src/components/ProUpgradeModal.tsx']) {
    const src = read(file);
    assert.doesNotMatch(src, /300 LaserAI/i, `${file} must not promise 300 monthly credits`);
    assert.doesNotMatch(src, /50 LaserAI/i, `${file} must not promise 50 monthly credits`);
    assert.doesNotMatch(src, /\$14\.90/, `${file} must use $12.42/mo`);
    assert.doesNotMatch(src, /\$7\.90/, `${file} must use $6.58/mo`);
    assert.doesNotMatch(src, /Marc D\./, `${file} must remove fabricated testimonial`);
    assert.doesNotMatch(src, /420\+ fabrication/i, `${file} must remove unverified count`);
    assert.doesNotMatch(src, /0% waste/i, `${file} must remove impossible claim`);
    assert.doesNotMatch(src, /5,000\+/, `${file} must remove inflated DXF count`);
    assert.match(src, /\$12\.42/);
    assert.match(src, /\$4\.92/);
    assert.match(src, /\$59\/yr/);
    assert.doesNotMatch(src, /\$6\.58/, `${file} must use $4.92/mo for $59/yr`);
    assert.doesNotMatch(src, /\$79\/yr/, `${file} must use $59/yr`);
    assert.match(src, /Credit Packs Separate/i);
    assert.doesNotMatch(src, /14-day money-back/i, `${file} must not promise 14-day money-back refunds`);
    assert.match(src, /acceptedRefundPolicy/, `${file} must gate checkout on acceptedRefundPolicy checkbox`);
    assert.match(src, /Refund policy/i, `${file} must expose Refund policy tab`);
    assert.match(src, /non-refundable/i, `${file} must disclose non-refundable digital sales`);
  }

  const refundHtml = read('public/refund.html');
  assert.match(refundHtml, /COOLDELO LABS LLC/);
  assert.match(refundHtml, /non-refundable/i);
  assert.doesNotMatch(refundHtml, /30 days|3-day free trial|\$90/i);
});

test('SettingsScreen wires Manage Subscription portal, server account delete, and Starter labels', () => {
  const settings = read('src/screens/SettingsScreen.tsx');
  assert.match(settings, /openCustomerPortal\(\)/);
  assert.match(settings, /Manage Subscription & Cancel/i);
  assert.match(settings, /\/api\/account\/delete/);
  assert.match(settings, /\$59\/yr/);
  assert.doesNotMatch(settings, /\$79\/yr/);
  assert.match(settings, /\$149\/yr/);

  const subHook = read('src/hooks/useSubscription.ts');
  assert.match(subHook, /cycle === 'annual'\s*\?\s*59\s*:\s*9/);
  assert.doesNotMatch(subHook, /cycle === 'annual'\s*\?\s*79\s*:\s*9/);

  const lang = read('src/context/LanguageContext.tsx');
  assert.match(lang, /price_starter_yr:\s*\{\s*en:\s*'\$59\/yr'/);
  assert.doesNotMatch(lang, /\$79\/yr/);

  const sidebar = read('src/components/ResponsiveTabBar.tsx');
  assert.match(sidebar, /Starter Plan/);
});

test('InvoiceGeneratorScreen escapes HTML in print view and never hardcodes Paid on sent mirror', () => {
  const src = read('src/screens/InvoiceGeneratorScreen.tsx');
  assert.match(src, /escapeHtml\(invoice\.client_name\)/);
  assert.match(src, /escapeHtml\(item\.description\)/);
  assert.match(src, /escapeHtml\(businessName/);
  assert.doesNotMatch(src, /addInvoice\(\{[\s\S]{0,200}status:\s*'Paid'/);
});

test('WorkshopContext scopes localStorage by userId and ai-chat hardens admin & expiry checks', () => {
  const ws = read('src/context/WorkshopContext.tsx');
  assert.match(ws, /0machine_u_\$\{userId\}_\$\{base\}/);

  const aiChat = read('supabase/functions/ai-chat/index.ts');
  assert.doesNotMatch(aiChat, /endsWith\('@0machine\.com'\)/);
  assert.doesNotMatch(aiChat, /endsWith\('@cooldelo\.com'\)/);
  assert.match(aiChat, /current_period_end/);
  assert.match(aiChat, /email_confirmed_at/);
});

test('App.tsx wires ResetPasswordScreen, /paywall linking, intended plan handoff, and non-Stripe /success', () => {
  const app = read('App.tsx');
  assert.match(app, /ResetPasswordScreen/);
  assert.match(app, /peekIntendedPlanSelection/);
  assert.match(app, /Paywall:\s*'paywall'/);
  assert.match(app, /provider === 'paypal' \|\| provider === 'razorpay' \|\| provider === 'nowpayments'/);
});

test('public/index.html uses updated Meta Pixel ID 1429957431108439', () => {
  const html = read('public/index.html');
  assert.match(html, /1429957431108439/);
  assert.doesNotMatch(html, /517991158551582/);
});

test('Android native readiness: AsyncStorage persistence, no unguarded localStorage, and clean permissions', () => {
  const ws = read('src/context/WorkshopContext.tsx');
  const calc = read('src/screens/CostCalculatorScreen.tsx');
  const prod = read('src/screens/ProductionScreen.tsx');
  const appJson = JSON.parse(read('app.json'));

  assert.match(ws, /import AsyncStorage from '@react-native-async-storage\/async-storage'/);
  assert.match(ws, /AsyncStorage\.multiGet/);
  assert.match(ws, /AsyncStorage\.setItem/);

  assert.match(calc, /import AsyncStorage from '@react-native-async-storage\/async-storage'/);
  assert.match(calc, /AsyncStorage\.getItem\('0machine_onboarded'\)/);
  assert.match(calc, /AsyncStorage\.setItem\('0machine_onboarded'/);
  assert.doesNotMatch(calc, /(?<!window\.)localStorage\.getItem/);

  assert.match(prod, /import AsyncStorage from '@react-native-async-storage\/async-storage'/);
  assert.match(prod, /AsyncStorage\.getItem\(STORAGE_KEY\)/);
  assert.match(prod, /AsyncStorage\.setItem\(STORAGE_KEY/);

  const blocked = appJson?.expo?.android?.blockedPermissions || [];
  for (const perm of [
    'android.permission.RECORD_AUDIO',
    'android.permission.READ_MEDIA_AUDIO',
    'android.permission.READ_MEDIA_VIDEO',
    'android.permission.READ_MEDIA_IMAGES',
    'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
    'android.permission.SYSTEM_ALERT_WINDOW',
  ]) {
    assert.ok(blocked.includes(perm), `app.json must block unused permission ${perm}`);
  }

  const pkg = JSON.parse(read('package.json'));
  assert.equal(
    pkg?.dependencies?.['expo-media-library'],
    undefined,
    'package.json must not depend on unused expo-media-library'
  );

  for (const rel of [
    'src/hooks/useSubscription.ts',
    'src/screens/LaserAiScreen.tsx',
    'src/screens/NestingEstimatorScreen.tsx',
    'src/screens/DashboardScreen.tsx',
  ]) {
    const src = read(rel);
    assert.match(src, /typeof window\.location !== 'undefined'/, `${rel} must guard window.location on native Android`);
  }
});

test('Option A Play Store Companion Mode, native OAuth deep links, and Digital Asset Links', () => {
  const billingSrc = read('src/lib/platformBilling.ts');
  assert.match(billingSrc, /export function isAndroidCompanionMode\(platformOS:\s*string\s*=\s*Platform\.OS\)/);
  assert.match(billingSrc, /return platformOS === 'android';/);
  assert.doesNotMatch(billingSrc, /\$\d/);
  assert.doesNotMatch(billingSrc, /https?:\/\//);

  for (const rel of [
    'src/screens/PaywallScreen.tsx',
    'src/components/ProUpgradeModal.tsx',
    'src/screens/LaserAiScreen.tsx',
    'src/screens/SettingsScreen.tsx',
    'src/hooks/useSubscription.ts',
    'src/hooks/useAiWallet.ts',
  ]) {
    assert.match(read(rel), /isAndroidCompanionMode/, `${rel} must check isAndroidCompanionMode`);
  }

  const useAuth = read('src/hooks/useAuth.ts');
  assert.match(useAuth, /zeromachine:\/\/auth\/callback/);
  assert.match(useAuth, /exchangeCodeForSession/);
  assert.match(useAuth, /Linking\.addEventListener/);
  assert.match(useAuth, /skipBrowserRedirect:\s*true/);
  assert.doesNotMatch(useAuth, /typeof window !== 'undefined' \? window\.location\.origin/);

  const appJson = JSON.parse(read('app.json'));
  assert.equal(appJson?.expo?.scheme, 'zeromachine');
  assert.equal(typeof appJson?.expo?.android?.versionCode, 'number');
  assert.ok(
    appJson?.expo?.android?.intentFilters?.some((f) =>
      f.data?.some((d) => d.host === 'app.0machine.com')
    ),
    'app.json must configure Android App Links intent filter for app.0machine.com'
  );

  const assetLinks = JSON.parse(read('public/.well-known/assetlinks.json'));
  assert.ok(Array.isArray(assetLinks) && assetLinks.length >= 1);
  assert.equal(assetLinks[0]?.target?.package_name, 'com.zeromachine.planner');
  assert.ok(assetLinks[0]?.relation?.includes('delegate_permission/common.handle_all_urls'));

  const vercelJson = JSON.parse(read('vercel.json'));
  assert.ok(
    vercelJson?.headers?.some((h) => h.source === '/.well-known/assetlinks.json'),
    'vercel.json must serve assetlinks.json with application/json header'
  );
});
