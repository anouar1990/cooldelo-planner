import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearAllSharedAuthCookies,
  createSharedAuthStorage,
  resolveCookieDomain,
} from '../src/lib/sharedAuthStorage.ts';
import {
  createSharedAuthStorage as createLandingSharedAuthStorage,
} from '../../0machine-landing/app/lib/shared-auth-storage.js';
import {
  captureWorkspaceDestination,
  consumeWorkspaceDestination,
  parseWorkspaceDestination,
} from '../src/lib/authHandoff.ts';

function createFakeCookieDocument() {
  const jar = new Map();
  return {
    jar,
    get cookie() {
      return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    },
    set cookie(header) {
      const parts = header.split(';').map((s) => s.trim());
      const eq = parts[0].indexOf('=');
      const name = parts[0].slice(0, eq);
      const value = parts[0].slice(eq + 1);
      const maxAgePart = parts.find((p) => p.toLowerCase().startsWith('max-age='));
      const maxAge = maxAgePart ? Number(maxAgePart.split('=')[1]) : undefined;
      if (maxAge === 0) {
        jar.delete(name);
      } else {
        jar.set(name, value);
      }
    },
  };
}

function createFakeStorage() {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key(idx) {
      return [...map.keys()][idx] ?? null;
    },
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
  };
}

test('resolveCookieDomain matches landing repo rules identically', () => {
  assert.equal(resolveCookieDomain('0machine.com'), '.0machine.com');
  assert.equal(resolveCookieDomain('www.0machine.com'), '.0machine.com');
  assert.equal(resolveCookieDomain('app.0machine.com'), '.0machine.com');
  assert.equal(resolveCookieDomain('localhost'), null);
  assert.equal(resolveCookieDomain('127.0.0.1'), null);
  assert.equal(resolveCookieDomain('preview.vercel.app'), null);
});

test('Cross-repo storage parity: cookie written by 0machine-landing is read & cleared by lasercut-planner', () => {
  const sharedDoc = createFakeCookieDocument();
  const landingLs = createFakeStorage();
  const appLs = createFakeStorage();

  const landingStorage = createLandingSharedAuthStorage({
    getDocument: () => sharedDoc,
    getLocation: () => ({ hostname: 'www.0machine.com', protocol: 'https:' }),
    getLocalStorage: () => landingLs,
  });
  const appStorage = createSharedAuthStorage({
    getDocument: () => sharedDoc,
    getLocation: () => ({ hostname: 'app.0machine.com', protocol: 'https:' }),
    getLocalStorage: () => appLs,
  });

  const sessionPayload = JSON.stringify({
    access_token: 't'.repeat(2800),
    refresh_token: 'r'.repeat(1600),
    user: { id: 'c0000000-0000-4000-8000-000000000001', email: 'demo@example.com' },
  });

  landingStorage.setItem('sb-aokqgkwlbnxclrnawtja-auth-token', sessionPayload);
  assert.equal(appStorage.getItem('sb-aokqgkwlbnxclrnawtja-auth-token'), sessionPayload);

  // Logout on app clears shared cookie so landing sees signed-out immediately
  clearAllSharedAuthCookies({
    getDocument: () => sharedDoc,
    getLocation: () => ({ hostname: 'app.0machine.com', protocol: 'https:' }),
    getLocalStorage: () => appLs,
  });
  landingLs.removeItem('sb-aokqgkwlbnxclrnawtja-auth-token');
  assert.equal(landingStorage.getItem('sb-aokqgkwlbnxclrnawtja-auth-token'), null);
});

test('parseWorkspaceDestination enforces strict allowlist and rejects open redirects', () => {
  assert.equal(parseWorkspaceDestination('dashboard'), 'dashboard');
  assert.equal(parseWorkspaceDestination('account'), 'account');
  assert.equal(parseWorkspaceDestination('billing'), 'billing');
  assert.equal(parseWorkspaceDestination('credits'), 'credits');
  assert.equal(parseWorkspaceDestination('settings'), 'settings');
  assert.equal(parseWorkspaceDestination('  SETTINGS  '), 'settings');

  assert.equal(parseWorkspaceDestination('https://evil.example'), null);
  assert.equal(parseWorkspaceDestination('javascript:alert(1)'), null);
  assert.equal(parseWorkspaceDestination('../admin'), null);
  assert.equal(parseWorkspaceDestination('unknown_screen'), null);
  assert.equal(parseWorkspaceDestination(''), null);
  assert.equal(parseWorkspaceDestination(null), null);
});

test('captureWorkspaceDestination and consumeWorkspaceDestination survive login handoff', () => {
  const sessionStorage = createFakeStorage();

  const captured = captureWorkspaceDestination('?mode=signin&dest=credits', sessionStorage);
  assert.equal(captured, 'credits');
  assert.equal(consumeWorkspaceDestination(sessionStorage), 'credits');
  // Second consume returns null (one-shot)
  assert.equal(consumeWorkspaceDestination(sessionStorage), null);

  // Invalid destination is ignored and never stored
  const rejected = captureWorkspaceDestination('?dest=https://evil.example', sessionStorage);
  assert.equal(rejected, null);
  assert.equal(consumeWorkspaceDestination(sessionStorage), null);
});
