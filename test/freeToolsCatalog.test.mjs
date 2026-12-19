import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FREE_WORKSHOP_TOOLS,
  DEFAULT_FREE_TOOL_SLUG,
  buildFreeToolUrl,
  getFreeToolBySlug,
} from '../src/lib/freeToolsCatalog.ts';

const EXPECTED_SLUGS = [
  'box-generator',
  'birdhouse-generator',
  'test-matrix',
  'living-hinge',
  'photo-to-svg',
  'image-to-dxf',
  'halftone-generator',
  'depth-map',
  'puzzle-maker',
  'family-crossword',
];

test('FREE_WORKSHOP_TOOLS contains all 10 unique landing-page tool slugs', () => {
  const slugs = FREE_WORKSHOP_TOOLS.map((t) => t.slug);
  assert.equal(slugs.length, 10);
  assert.equal(new Set(slugs).size, 10);
  for (const expected of EXPECTED_SLUGS) {
    assert.ok(slugs.includes(expected), `Missing tool slug: ${expected}`);
  }
});

test('buildFreeToolUrl appends ?embed=1 for valid tools when embed=true', () => {
  const url = buildFreeToolUrl('halftone-generator', true);
  assert.ok(
    url.endsWith('/tools/halftone-generator?embed=1'),
    `Unexpected URL: ${url}`
  );

  const external = buildFreeToolUrl('halftone-generator', false);
  assert.ok(
    external.endsWith('/tools/halftone-generator'),
    `Unexpected external URL: ${external}`
  );
  assert.ok(!external.includes('embed=1'));
});

test('buildFreeToolUrl and getFreeToolBySlug reject traversal/invalid slugs safely', () => {
  const malicious = '../../evil';
  assert.equal(getFreeToolBySlug(malicious).slug, DEFAULT_FREE_TOOL_SLUG);
  const url = buildFreeToolUrl(malicious, true);
  assert.ok(
    url.endsWith(`/tools/${DEFAULT_FREE_TOOL_SLUG}?embed=1`),
    `Unexpected fallback URL: ${url}`
  );
});
