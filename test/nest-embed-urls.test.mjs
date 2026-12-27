import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const ROOT = path.resolve(import.meta.dirname, '..');

test('LaserAiScreen points iframe directly to /nest/index.html?tool=laserai to avoid 301 query stripping', () => {
    const src = fs.readFileSync(
        path.join(ROOT, 'src/screens/LaserAiScreen.tsx'),
        'utf8'
    );
    assert.match(src, /const STUDIO_URL = '\/nest\/index\.html\?tool=laserai';/);
    assert.match(src, /const EXTERNAL_STUDIO_URL = 'https:\/\/app\.0machine\.com\/nest\?tool=laserai';/);
});

test('NestingEstimatorScreen points embedded iframe directly to /nest/index.html with all query params preserved', () => {
    const src = fs.readFileSync(
        path.join(ROOT, 'src/screens/NestingEstimatorScreen.tsx'),
        'utf8'
    );
    assert.match(
        src,
        /const EMBEDDED_NEST_URL = '\/nest\/index\.html\?sw=600&sh=400&sp=2&pw=80&ph=80&qty=24&embed=1';/
    );
});

test('public/nest/app.js declares studioErrorOverlay before openLaserAiModal and auto-open', () => {
    const src = fs.readFileSync(path.join(ROOT, 'public/nest/app.js'), 'utf8');
    const declIdx = src.indexOf("const studioErrorOverlay = document.getElementById('studioErrorOverlay');");
    const openIdx = src.indexOf('function openLaserAiModal()');
    const autoOpenIdx = src.indexOf("if (urlParams.get('tool') === 'laserai'");
    assert.ok(declIdx > 0, 'studioErrorOverlay declaration missing');
    assert.ok(openIdx > declIdx, 'studioErrorOverlay must be declared before openLaserAiModal()');
    assert.ok(autoOpenIdx > declIdx, 'studioErrorOverlay must be declared before ?tool=laserai auto-open');
});

test('LaserAiEngine keeps closed contours when _removeDuplicateSegments pops closing vertex', () => {
    const geom = require(path.join(ROOT, 'public/nest/engine/geometry.js'));
    const src = fs.readFileSync(path.join(ROOT, 'public/nest/engine/laser-ai.js'), 'utf8');
    const ctx = {
        console,
        Math,
        Uint8Array,
        Array,
        Object,
        Number,
        String,
        Boolean,
        Error,
        Promise,
        URL,
        Set,
        Map,
        document: { createElement: () => ({ width: 0, height: 0, getContext: () => ({}) }) },
        module: { exports: {} },
        require: () => geom,
    };
    vm.runInNewContext(src, ctx);
    const engine = new ctx.module.exports();

    const w = 100;
    const h = 100;
    const grid = new Uint8Array(w * h);
    for (let y = 20; y < 80; y++) {
        for (let x = 20; x < 80; x++) {
            grid[y * w + x] = 1;
        }
    }
    const loops = engine._extractContours(grid, w, h, 12);
    const simp = loops.map((l) => engine._simplifyLoop(l, 1.5));
    const healed = engine._healOpenContours(simp, 2.5);
    const classified = engine._classifyLoops(healed.closed);

    assert.ok(healed.closed.length >= 1, `Expected closed contour, got ${healed.closed.length}`);
    assert.ok(classified.outer.length >= 4, `Expected outer polygon with >=4 pts, got ${classified.outer.length}`);
});
