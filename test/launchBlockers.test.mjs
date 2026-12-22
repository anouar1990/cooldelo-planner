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
  }
});

test('SettingsScreen wires Manage Subscription portal, server account delete, and Starter labels', () => {
  const settings = read('src/screens/SettingsScreen.tsx');
  assert.match(settings, /openCustomerPortal\(\)/);
  assert.match(settings, /Manage Subscription & Cancel/);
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
