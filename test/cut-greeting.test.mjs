import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getCutTimeGreeting } from '../src/lib/cutGreeting.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

test('getCutTimeGreeting returns Good morning with coffee mood for 05:00 - 11:59', () => {
    const early = getCutTimeGreeting(new Date(2026, 11, 27, 5, 0));
    assert.equal(early.period, 'morning');
    assert.equal(early.headline, 'Good morning!');
    assert.equal(early.mood, 'coffee');
    assert.match(early.body, /ask me/i);
    assert.match(early.body, /here to help you/i);

    const late = getCutTimeGreeting(new Date(2026, 11, 27, 11, 30));
    assert.equal(late.period, 'morning');
    assert.equal(late.headline, 'Good morning!');
    assert.equal(late.mood, 'coffee');
});

test('getCutTimeGreeting returns Good afternoon with happy mood for 12:00 - 17:59', () => {
    const noon = getCutTimeGreeting(new Date(2026, 11, 27, 12, 0));
    assert.equal(noon.period, 'afternoon');
    assert.equal(noon.headline, 'Good afternoon!');
    assert.equal(noon.mood, 'happy');
    assert.match(noon.body, /ask me/i);
    assert.match(noon.body, /here to help you/i);

    const late = getCutTimeGreeting(new Date(2026, 11, 27, 17, 45));
    assert.equal(late.period, 'afternoon');
    assert.equal(late.headline, 'Good afternoon!');
    assert.equal(late.mood, 'happy');
});

test('getCutTimeGreeting returns Good evening with happy mood for 18:00 - 04:59', () => {
    for (const [h, m] of [[18, 0], [23, 30], [0, 48], [4, 59]]) {
        const g = getCutTimeGreeting(new Date(2026, 11, 27, h, m));
        assert.equal(g.period, 'evening');
        assert.equal(g.headline, 'Good evening!');
        assert.equal(g.mood, 'happy');
        assert.match(g.body, /ask me/i);
        assert.match(g.body, /here to help you/i);
    }
});

test('LaserExpertBubble wires Cut first-contact pop-out greeting cleanly', () => {
    const src = fs.readFileSync(
        path.join(ROOT, 'src/components/LaserExpertBubble.tsx'),
        'utf8'
    );
    assert.match(src, /getCutTimeGreeting/);
    assert.match(src, /0machine_cut_greeted_v1/);
    assert.match(src, /framed=\{false\}/);
    assert.match(src, /Ask Cut/);
});
