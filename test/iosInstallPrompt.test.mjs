import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  dismissIosInstallPrompt,
  evaluateIosInstallPrompt,
  IOS_A2HS_MIN_VISITS,
} from '../src/lib/iosInstallPrompt.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function createMemStorage() {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function createThrowingStorage() {
  return {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
  };
}

const IPHONE_SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1';
const ANDROID_CHROME_UA =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const MAC_CHROME_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const WIN_EDGE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';

test('Unauthenticated users never see iOS install prompt and storage stays untouched', () => {
  const local = createMemStorage();
  const session = createMemStorage();
  for (const uid of [null, undefined, '', '   ']) {
    const res = evaluateIosInstallPrompt(uid, {
      userAgent: IPHONE_SAFARI_UA,
      localStorage: local,
      sessionStorage: session,
    });
    assert.equal(res.shouldShow, false);
    assert.equal(res.reason, 'no_user');
  }
  assert.equal(local.map.size, 0);
  assert.equal(session.map.size, 0);
});

test('Non-iOS devices never see iOS install prompt', () => {
  const local = createMemStorage();
  for (const ua of [ANDROID_CHROME_UA, MAC_CHROME_UA, WIN_EDGE_UA]) {
    const res = evaluateIosInstallPrompt('user-1', {
      userAgent: ua,
      platform: 'MacIntel',
      maxTouchPoints: 0,
      localStorage: local,
      sessionStorage: createMemStorage(),
    });
    assert.equal(res.shouldShow, false);
    assert.equal(res.reason, 'not_ios');
  }
});

test('iOS Safari already running in standalone PWA mode never sees prompt', () => {
  const res1 = evaluateIosInstallPrompt('user-1', {
    userAgent: IPHONE_SAFARI_UA,
    standalone: true,
    localStorage: createMemStorage(),
    sessionStorage: createMemStorage(),
  });
  assert.equal(res1.shouldShow, false);
  assert.equal(res1.reason, 'standalone');

  const res2 = evaluateIosInstallPrompt('user-1', {
    userAgent: IPHONE_SAFARI_UA,
    matchMediaStandalone: true,
    localStorage: createMemStorage(),
    sessionStorage: createMemStorage(),
  });
  assert.equal(res2.shouldShow, false);
  assert.equal(res2.reason, 'standalone');
});

test('iPhone Safari shows prompt strictly on 2nd distinct session and deduplicates reloads', () => {
  assert.equal(IOS_A2HS_MIN_VISITS, 2);
  const local = createMemStorage();
  const session1 = createMemStorage();

  // Visit #1
  const v1 = evaluateIosInstallPrompt('user-1', {
    userAgent: IPHONE_SAFARI_UA,
    localStorage: local,
    sessionStorage: session1,
  });
  assert.equal(v1.shouldShow, false);
  assert.equal(v1.visitCount, 1);
  assert.equal(v1.reason, 'first_visit');

  // Reload during Visit #1 (same sessionStorage)
  const v1Reload = evaluateIosInstallPrompt('user-1', {
    userAgent: IPHONE_SAFARI_UA,
    localStorage: local,
    sessionStorage: session1,
  });
  assert.equal(v1Reload.shouldShow, false);
  assert.equal(v1Reload.visitCount, 1);
  assert.equal(v1Reload.reason, 'first_visit');

  // Visit #2 (fresh sessionStorage, persisted localStorage)
  const session2 = createMemStorage();
  const v2 = evaluateIosInstallPrompt('user-1', {
    userAgent: IPHONE_SAFARI_UA,
    localStorage: local,
    sessionStorage: session2,
  });
  assert.equal(v2.shouldShow, true);
  assert.equal(v2.visitCount, 2);
  assert.equal(v2.browser, 'safari');
  assert.equal(v2.reason, 'ok');
});

test('iOS Chrome and iPadOS 13+ desktop UA trigger prompt on 2nd visit with right browser hint', () => {
  const localChrome = createMemStorage();
  evaluateIosInstallPrompt('u-chrome', {
    userAgent: IPHONE_CHROME_UA,
    localStorage: localChrome,
    sessionStorage: createMemStorage(),
  });
  const c2 = evaluateIosInstallPrompt('u-chrome', {
    userAgent: IPHONE_CHROME_UA,
    localStorage: localChrome,
    sessionStorage: createMemStorage(),
  });
  assert.equal(c2.shouldShow, true);
  assert.equal(c2.browser, 'chrome');

  const localIpad = createMemStorage();
  const ipadEnv = {
    userAgent: MAC_CHROME_UA,
    platform: 'MacIntel',
    maxTouchPoints: 5,
    localStorage: localIpad,
  };
  const i1 = evaluateIosInstallPrompt('u-ipad', { ...ipadEnv, sessionStorage: createMemStorage() });
  assert.equal(i1.shouldShow, false);
  const i2 = evaluateIosInstallPrompt('u-ipad', { ...ipadEnv, sessionStorage: createMemStorage() });
  assert.equal(i2.shouldShow, true);
});

test('Dismissal persists per userId and separate user starts fresh at Visit #1', () => {
  const local = createMemStorage();

  // user-A visits twice, dismisses
  evaluateIosInstallPrompt('user-A', {
    userAgent: IPHONE_SAFARI_UA,
    localStorage: local,
    sessionStorage: createMemStorage(),
  });
  const a2 = evaluateIosInstallPrompt('user-A', {
    userAgent: IPHONE_SAFARI_UA,
    localStorage: local,
    sessionStorage: createMemStorage(),
  });
  assert.equal(a2.shouldShow, true);

  dismissIosInstallPrompt('user-A', local);
  const a3 = evaluateIosInstallPrompt('user-A', {
    userAgent: IPHONE_SAFARI_UA,
    localStorage: local,
    sessionStorage: createMemStorage(),
  });
  assert.equal(a3.shouldShow, false);
  assert.equal(a3.reason, 'dismissed');

  // user-B on same device starts fresh
  const b1 = evaluateIosInstallPrompt('user-B', {
    userAgent: IPHONE_SAFARI_UA,
    localStorage: local,
    sessionStorage: createMemStorage(),
  });
  assert.equal(b1.shouldShow, false);
  assert.equal(b1.visitCount, 1);

  const b2 = evaluateIosInstallPrompt('user-B', {
    userAgent: IPHONE_SAFARI_UA,
    localStorage: local,
    sessionStorage: createMemStorage(),
  });
  assert.equal(b2.shouldShow, true);
  assert.equal(b2.visitCount, 2);
});

test('Private Browsing throwing storage errors fails safely without throwing', () => {
  const throwing = createThrowingStorage();
  const res = evaluateIosInstallPrompt('user-priv', {
    userAgent: IPHONE_SAFARI_UA,
    localStorage: throwing,
    sessionStorage: throwing,
  });
  assert.equal(res.shouldShow, false);
  assert.doesNotThrow(() => dismissIosInstallPrompt('user-priv', throwing));
});

test('App.tsx mounts IosInstallBanner inside authenticated shell and fix-import-meta copies PWA assets', () => {
  const app = read('App.tsx');
  assert.match(app, /import \{ IosInstallBanner \} from '\.\/src\/components\/IosInstallBanner'/);
  assert.match(app, /<IosInstallBanner[\s\S]*userId=\{session\.user\.id\}/);
  assert.match(app, /activeRouteName === 'Paywall'/);

  const fixScript = read('scripts/fix-import-meta.js');
  assert.match(fixScript, /'apple-icon\.png'/);
  assert.match(fixScript, /'icon-512\.png'/);
  assert.match(fixScript, /'manifest\.json'/);
});
