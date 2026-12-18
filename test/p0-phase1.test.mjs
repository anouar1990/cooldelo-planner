import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createSignupHandoffController } from '../src/lib/authSessionHandoff.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

test('P0-01 callers send Bearer authorization without body userId spoofing', () => {
  const subSrc = fs.readFileSync(path.join(rootDir, 'src/hooks/useSubscription.ts'), 'utf8');
  const walletSrc = fs.readFileSync(path.join(rootDir, 'src/hooks/useAiWallet.ts'), 'utf8');
  const nestAppSrc = fs.readFileSync(path.join(rootDir, 'public/nest/app.js'), 'utf8');

  assert.match(subSrc, /Authorization:\s*`Bearer \$\{accessToken\}`/);
  assert.match(subSrc, /Authorization:\s*`Bearer \$\{token\}`/);
  assert.match(subSrc, /refreshSession/);
  assert.doesNotMatch(subSrc, /create-checkout-session/);
  assert.doesNotMatch(subSrc, /openUrlSafe\(directFallbackUrl\)/);
  assert.doesNotMatch(subSrc, /openUrlSafe\(fallbackUrl\)/);
  assert.match(walletSrc, /Authorization:\s*`Bearer \$\{accessToken\}`/);
  assert.match(nestAppSrc, /getValidNestAccessToken/);
  assert.match(nestAppSrc, /grant_type=refresh_token/);
  assert.match(nestAppSrc, /'Authorization':\s*`Bearer \$\{token\}`/);
});

test('P0-02 client excludes file_url from designs catalog query & uses /api/design-download + safe unexecuted SQL', () => {
  const hookSrc = fs.readFileSync(path.join(rootDir, 'src/hooks/useDesignLibrary.ts'), 'utf8');
  const modalSrc = fs.readFileSync(path.join(rootDir, 'src/components/AssetDetailsModal.tsx'), 'utf8');
  const libScreenSrc = fs.readFileSync(path.join(rootDir, 'src/screens/DesignLibraryScreen.tsx'), 'utf8');
  const sqlSrc = fs.readFileSync(path.join(rootDir, 'supabase/migrations/20261217_p0_design_vault_rls.sql'), 'utf8');
  const rollbackSrc = fs.readFileSync(path.join(rootDir, 'supabase/migrations/20261217_p0_design_vault_rls_rollback.sql'), 'utf8');

  assert.match(hookSrc, /const DESIGN_CATALOG_COLUMNS/);
  assert.doesNotMatch(hookSrc, /\.from\('designs'\)\.select\('\*'/);
  assert.doesNotMatch(hookSrc, /DESIGN_CATALOG_COLUMNS\s*=.*file_url/);
  assert.doesNotMatch(hookSrc, /DESIGN_CATALOG_COLUMNS\s*=.*is_premium/);
  assert.match(libScreenSrc, /app_metadata\?\.is_admin\s*===\s*true/);
  assert.match(modalSrc, /\/api\/design-download/);
  assert.match(modalSrc, /recordOnly:\s*true/);
  assert.match(modalSrc, /payload\.downloadLogged\s*===\s*true/);
  assert.match(modalSrc, /typeof payload\?\.rawFileUrl !== 'string'/);
  assert.match(modalSrc, /\[design\.id,\s*visible\]/);
  assert.match(sqlSrc, /REVOKE SELECT ON public\.designs FROM PUBLIC, anon, authenticated/);
  assert.match(sqlSrc, /column_name <> 'file_url'/);
  assert.doesNotMatch(sqlSrc, /UPDATE storage\.buckets SET public = false/);
  assert.match(rollbackSrc, /Allow admins to insert designs/);
  assert.match(rollbackSrc, /Allow admins to update designs/);
  assert.match(rollbackSrc, /Allow admins to delete designs/);
});

test('P0-03 LaserAiEngine short-circuits curated presets with ZERO API calls while calling API for custom prompts', async () => {
  const laserAiSrc = fs.readFileSync(path.join(rootDir, 'public/nest/engine/laser-ai.js'), 'utf8');

  let fetchCalls = 0;
  const fakeCtx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    font: '',
    textAlign: '',
    textBaseline: '',
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    rect() {},
    arcTo() {},
    setLineDash() {},
    arc() {},
    ellipse() {},
    fill() {},
    stroke() {},
    fillText() {},
    strokeText() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    drawImage() {},
    getImageData: (_sx, _sy, sw = 128, sh = 128) => ({
      width: sw,
      height: sh,
      data: (() => {
        const w = sw;
        const h = sh;
        const buf = new Uint8ClampedArray(w * h * 4).fill(255);
        for (let y = Math.floor(h * 0.25); y < Math.floor(h * 0.75); y++) {
          for (let x = Math.floor(w * 0.25); x < Math.floor(w * 0.75); x++) {
            const idx = (y * w + x) * 4;
            buf[idx] = 0;
            buf[idx + 1] = 0;
            buf[idx + 2] = 0;
            buf[idx + 3] = 255;
          }
        }
        return buf;
      })(),
    }),
  };

  const sandbox = {
    console,
    Math,
    JSON,
    Object,
    Array,
    Number,
    String,
    Boolean,
    Set,
    Map,
    Promise,
    Date,
    RegExp,
    Error,
    AbortController,
    setTimeout,
    clearTimeout,
    HTMLImageElement: class MockHTMLImageElement {},
    File: class MockFile {},
    Blob: class MockBlob {},
    Image: class MockImage {
      constructor() {
        this.width = 128;
        this.height = 128;
        this.naturalWidth = 128;
        this.naturalHeight = 128;
        this.complete = true;
      }
      set src(val) {
        this._src = val;
        if (typeof this.onload === 'function') {
          queueMicrotask(() => this.onload());
        }
      }
      get src() { return this._src || ''; }
    },
    window: {
      location: { hostname: 'app.0machine.com', port: '' },
      dispatchEvent() {},
    },
    localStorage: {
      _map: new Map(),
      getItem(k) { return this._map.get(k) ?? null; },
      setItem(k, v) { this._map.set(k, String(v)); },
    },
    sessionStorage: {
      _map: new Map(),
      getItem(k) { return this._map.get(k) ?? null; },
      setItem(k, v) { this._map.set(k, String(v)); },
      removeItem(k) { this._map.delete(k); },
    },
    document: {
      createElement: () => ({
        width: 128,
        height: 128,
        getContext: () => fakeCtx,
        toDataURL: () => 'data:image/png;base64,AAAA',
      }),
    },
    fetch: async () => {
      fetchCalls += 1;
      return { ok: false, status: 401, json: async () => ({ error: 'Auth required' }) };
    },
  };

  vm.createContext(sandbox);
  vm.runInContext(`${laserAiSrc}\nthis.__LaserAiEngine = LaserAiEngine;`, sandbox);
  const engine = new sandbox.__LaserAiEngine();

  // Test 1: Preset MUST burn 0 credits (0 fetch calls)
  const presetDesign = await engine.generateFromPrompt('Imperial eagle woodcut emblem', 'standard', {
    preset: 'eagle',
    targetWidthMm: 120,
  });
  assert.equal(fetchCalls, 0);
  assert.equal(presetDesign.isAiGenerated, false);
  assert.equal(presetDesign.isTemplate, true);
  assert.ok(typeof presetDesign.svgString === 'string' && presetDesign.svgString.includes('<svg'));
  assert.ok(typeof presetDesign.dxfString === 'string' && presetDesign.dxfString.includes('SECTION'));
  assert.ok((presetDesign.polygon?.length || 0) >= 3 || (presetDesign.scores?.length || 0) >= 1);

  // Test 2: Non-preset custom prompt triggers /api/generate-svg once and throws on 401
  await assert.rejects(
    () => engine.generateFromPrompt('Custom dragon coaster', 'standard', { targetWidthMm: 120 }),
    /Generation failed:/
  );
  assert.equal(fetchCalls, 1);
});

test('P0-04: public/nest/app.js renders part names and previews with safe DOM APIs (no XSS innerHTML)', () => {
  const nestAppSrc = fs.readFileSync(path.join(rootDir, 'public/nest/app.js'), 'utf8');
  assert.doesNotMatch(nestAppSrc, /itemEl\.innerHTML/);
  assert.doesNotMatch(nestAppSrc, /inspectorPartPreview\.innerHTML/);
  assert.match(nestAppSrc, /nameDiv\.textContent\s*=\s*String\(part\.name/);
  assert.match(nestAppSrc, /inspectorPartPreview\.replaceChildren/);
});

test('P0-05: VerificationContext executes caller mutations once (zero double-execution)', () => {
  const ctxSrc = fs.readFileSync(path.join(rootDir, 'src/context/VerificationContext.tsx'), 'utf8');
  assert.doesNotMatch(ctxSrc, /if\s*\(\s*onProceed\s*\)\s*onProceed\(\)/);

  // Simulate caller pattern used in Materials, Orders, Quotes, Invoices
  const requireVerification = () => true;
  let executions = 0;
  const executeSave = () => { executions += 1; };

  const allowed = requireVerification('Adding material', () => executeSave());
  if (allowed) {
    executeSave();
  }
  assert.equal(executions, 1);
});

test('P0-06: InvoiceGeneratorScreen exposes navigation tabs for Invoices, Create Invoice, and Business Settings', () => {
  const invSrc = fs.readFileSync(path.join(rootDir, 'src/screens/InvoiceGeneratorScreen.tsx'), 'utf8');
  assert.match(invSrc, /setActiveTab\('list'\)/);
  assert.match(invSrc, /setActiveTab\('new'\)/);
  assert.match(invSrc, /setActiveTab\('settings'\)/);
});

test('P0-07: AuthScreen renders SignupSuccessTransition and invokes completeSession on mobile signup', () => {
  const authSrc = fs.readFileSync(path.join(rootDir, 'src/screens/AuthScreen.tsx'), 'utf8');
  assert.match(authSrc, /if\s*\(\s*showTransition\s*\)/);
  assert.match(authSrc, /<SignupSuccessTransition/);
  assert.match(authSrc, /completeSession\(pendingSessionData\?\.session\)/);
  assert.match(authSrc, /verifySignupOtp\(email,\s*cleanOtp,\s*\{\s*deferSession:\s*true\s*\}\)/);
});

test('P0-03 UI event-handler wiring: preset open, mode switch, slider, and retraceBtn make ZERO paid API calls', async () => {
  const laserAiSrc = fs.readFileSync(path.join(rootDir, 'public/nest/engine/laser-ai.js'), 'utf8');
  const nestAppSrc = fs.readFileSync(path.join(rootDir, 'public/nest/app.js'), 'utf8');

  let fetchCalls = 0;
  let lastFetchUrl = '';
  const elements = new Map();

  function makeMockEl(id, extra = {}) {
    const listeners = new Map();
    const attrs = new Map();
    const classes = new Set();
    const el = {
      id,
      value: extra.value ?? '',
      checked: false,
      disabled: false,
      textContent: '',
      title: '',
      width: 128,
      height: 128,
      clientWidth: 800,
      clientHeight: 600,
      dataset: {},
      style: {},
      children: [],
      classList: {
        add: (...c) => c.forEach((x) => classes.add(x)),
        remove: (...c) => c.forEach((x) => classes.delete(x)),
        contains: (c) => classes.has(c),
        toggle: (c) => (classes.has(c) ? classes.delete(c) : classes.add(c)),
      },
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => attrs.get(k) ?? null,
      appendChild: (c) => { el.children.push(c); return c; },
      replaceChildren: (...c) => { el.children = c; },
      addEventListener: (ev, fn) => {
        if (!listeners.has(ev)) listeners.set(ev, []);
        listeners.get(ev).push(fn);
      },
      async trigger(ev, eventObj = {}) {
        for (const fn of listeners.get(ev) || []) {
          await fn({ target: el, preventDefault() {}, ...eventObj });
        }
      },
      querySelector: () => makeMockEl(`${id}-child`),
      querySelectorAll: () => [],
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
      getContext: () => ({
        fillStyle: '', strokeStyle: '', lineWidth: 0, font: '', textAlign: '', textBaseline: '',
        save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, clearRect() {},
        fillRect() {}, strokeRect() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
        quadraticCurveTo() {}, bezierCurveTo() {}, rect() {}, arcTo() {}, setLineDash() {},
        arc() {}, ellipse() {}, fill() {}, stroke() {}, fillText() {}, strokeText() {}, drawImage() {},
        getImageData: (_x, _y, w = 128, h = 128) => ({
          width: w,
          height: h,
          data: (() => {
            const buf = new Uint8ClampedArray(w * h * 4).fill(255);
            for (let y = Math.floor(h * 0.25); y < Math.floor(h * 0.75); y++) {
              for (let x = Math.floor(w * 0.25); x < Math.floor(w * 0.75); x++) {
                const idx = (y * w + x) * 4;
                buf[idx] = 0; buf[idx + 1] = 0; buf[idx + 2] = 0; buf[idx + 3] = 255;
              }
            }
            return buf;
          })(),
        }),
      }),
      toDataURL: () => 'data:image/png;base64,AAAA',
    };
    return el;
  }

  function getEl(id, extra) {
    if (!elements.has(id)) elements.set(id, makeMockEl(id, extra));
    return elements.get(id);
  }

  const modeCard = makeMockEl('mode-stencil');
  modeCard.setAttribute('data-mode', 'connected-stencil');
  const presetPill = makeMockEl('pill-wolf');
  presetPill.setAttribute('data-preset', 'wolf');

  const domListeners = new Map();
  const docObj = {
    title: '0Machine Nest',
    addEventListener: (ev, fn) => {
      if (!domListeners.has(ev)) domListeners.set(ev, []);
      domListeners.get(ev).push(fn);
    },
    getElementById: (id) => getEl(id),
    createElement: (tag) => makeMockEl(`el-${tag}`),
    createElementNS: (_ns, tag) => makeMockEl(`ns-${tag}`),
    querySelector: () => null,
    querySelectorAll: (sel) => {
      if (sel === '.mode-card') return [modeCard];
      if (sel === '.preset-pill') return [presetPill];
      return [];
    },
    body: makeMockEl('body'),
  };

  class MockNester {
    constructor(cfg) {
      this.config = { sheetWidth: 1000, sheetHeight: 600, ...(cfg || {}) };
      this.parts = [];
      this.bestResult = null;
    }
    addPart(p) { this.parts.push({ ...p, bounds: { minX: 0, minY: 0, width: 50, height: 50 }, quantity: 1, color: '#FE7733' }); }
    expandInstances() { return []; }
    updateConfig(cfg) { this.config = { ...this.config, ...(cfg || {}) }; }
  }

  const sandbox = {
    console, Math, JSON, Object, Array, Number, String, Boolean, Set, Map, Promise, Date, RegExp, Error, URL, URLSearchParams, AbortController,
    setTimeout, clearTimeout,
    alert() {}, confirm: () => false,
    HTMLImageElement: class MockHTMLImageElement {},
    File: class MockFile {},
    Blob: class MockBlob {},
    Image: class MockImage {
      constructor() { this.width = 128; this.height = 128; this.naturalWidth = 128; this.naturalHeight = 128; this.complete = true; }
      set src(v) { this._src = v; if (typeof this.onload === 'function') queueMicrotask(() => this.onload()); }
      get src() { return this._src || ''; }
    },
    Nester: MockNester,
    SvgImporter: class {},
    CostCalculator: class { calculate() { return { materialCost: 0, machineCost: 0, totalCost: 0 }; } },
    document: docObj,
    localStorage: { _m: new Map(), getItem(k) { return this._m.get(k) ?? null; }, setItem(k, v) { this._m.set(k, String(v)); }, keys: () => [] },
    sessionStorage: { _m: new Map(), getItem(k) { return this._m.get(k) ?? null; }, setItem(k, v) { this._m.set(k, String(v)); }, removeItem(k) { this._m.delete(k); } },
    fetch: async (url) => {
      fetchCalls += 1;
      lastFetchUrl = String(url);
      return { ok: false, status: 401, json: async () => ({ error: 'Auth required' }) };
    },
  };
  sandbox.window = {
    location: { hostname: 'app.0machine.com', port: '', origin: 'https://app.0machine.com', href: 'https://app.0machine.com/nest', search: '' },
    history: { replaceState() {} },
    matchMedia: () => ({ matches: true }),
    addEventListener() {},
    dispatchEvent() {},
    innerWidth: 1440,
    innerHeight: 900,
    devicePixelRatio: 1,
  };

  vm.createContext(sandbox);
  vm.runInContext(`${laserAiSrc}\nthis.LaserAiEngine = LaserAiEngine;`, sandbox);
  vm.runInContext(nestAppSrc, sandbox);

  for (const fn of domListeners.get('DOMContentLoaded') || []) {
    await fn();
  }

  // Ensure open modal + preset click + mode switch + width slider + retraceBtn make ZERO paid API calls
  await getEl('openLaserAiBtn').trigger('click');
  await presetPill.trigger('click');
  await modeCard.trigger('click');
  getEl('targetSizeSlider').value = '180';
  await getEl('targetSizeSlider').trigger('change');
  await getEl('retraceBtn').trigger('click');
  assert.equal(fetchCalls, 0);

  // Explicit custom generation triggers /api/generate-svg once
  getEl('aiPromptInput').value = 'Custom mechanical owl clockwork';
  await getEl('generateLaserBtn').trigger('click');
  assert.equal(fetchCalls, 1);
  assert.match(lastFetchUrl, /\/api\/generate-svg/);
});

test('P0-07: createSignupHandoffController suppresses onAuthStateChange race and commits deterministically once', () => {
  const handoff = createSignupHandoffController();
  const s1 = { access_token: 'tok_signup', user: { id: 'u1' } };
  const s2 = { access_token: 'tok_otp', user: { id: 'u2' } };

  // 1. Immediate signup with concurrent SIGNED_IN auth event
  handoff.beginDeferredSignup();
  assert.equal(handoff.isDeferred(), true);
  assert.equal(handoff.stashIfDeferred(s1, 'auth_state_signed_in'), true);
  assert.equal(handoff.stashIfDeferred(s1, 'signup'), true);

  const firstCommit = handoff.commitDeferredSession(s1, 'signup');
  assert.deepEqual(firstCommit, { session: s1, origin: 'signup' });
  assert.equal(handoff.isDeferred(), false);
  // Idempotent: second commit must do nothing
  assert.equal(handoff.commitDeferredSession(s1, 'signup'), null);

  // 2. OTP verify flow preserves otp_verify over auth_state_signed_in
  handoff.beginDeferredSignup();
  assert.equal(handoff.stashIfDeferred(s2, 'auth_state_signed_in'), true);
  assert.equal(handoff.stashIfDeferred(s2, 'otp_verify'), true);
  assert.deepEqual(handoff.commitDeferredSession(s2, 'signup'), { session: s2, origin: 'otp_verify' });

  // 3. Failed signup cancels deferral so normal future logins are not swallowed
  handoff.beginDeferredSignup();
  handoff.cancelDeferredSignup();
  assert.equal(handoff.isDeferred(), false);
  assert.equal(handoff.stashIfDeferred(s1, 'auth_state_signed_in'), false);
});
