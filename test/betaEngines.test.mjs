import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateBatchPersonalization,
  parseNameList,
  cleanLaserSvg,
  DIRTY_SAMPLE_SVG,
  calculateChannelProfit,
  encodeUrlPayload,
  decodeUrlPayload,
} from '../src/lib/betaEngines.ts';

test('generateBatchPersonalization splits 50 names across sheets, auto-fits long names, escapes XML & outputs DXF', () => {
  const names = Array.from({ length: 49 }, (_, i) => `Guest ${i + 1}`);
  names.push('Alexander <Maximilian> & Co');

  const res = generateBatchPersonalization({
    names,
    shape: 'keychain',
    itemWidthMm: 80,
    itemHeightMm: 28,
    holeDiameterMm: 4,
    bedWidthMm: 400,
    bedHeightMm: 300,
    spacingMm: 4,
    mode: 'engrave',
  });

  assert.equal(res.totalNames, 50);
  assert.ok(res.totalSheets >= 2, `Expected >=2 sheets, got ${res.totalSheets}`);
  const allItems = res.sheets.flatMap((s) => s.items);
  assert.equal(allItems.length, 50);

  const shortItem = allItems.find((i) => i.name === 'Guest 1');
  const longItem = allItems.find((i) => i.name.includes('Alexander'));
  assert.ok(shortItem && longItem);
  assert.ok(
    longItem.fontSizeMm < shortItem.fontSizeMm,
    `Long name (${longItem.fontSizeMm}) should shrink below short name (${shortItem.fontSizeMm})`
  );

  const lastSheet = res.sheets[res.sheets.length - 1];
  assert.ok(lastSheet.svg.includes('&lt;Maximilian&gt; &amp; Co'));
  assert.ok(!lastSheet.svg.includes('<Maximilian>'));
  assert.ok(lastSheet.dxf.includes('SECTION'));
  assert.ok(lastSheet.dxf.includes('EOF'));
});

test('parseNameList handles newlines, commas, and blank entries', () => {
  assert.deepEqual(parseNameList('Sarah,\n  Liam ;  \nNoah, Emma'), ['Sarah', 'Liam', 'Noah', 'Emma']);
});

test('cleanLaserSvg removes duplicate exact & reversed segments, strips specks, detects open paths, and sanitizes scripts', () => {
  const dirtyWithXss =
    DIRTY_SAMPLE_SVG.replace('</svg>', '<script>alert(1)</script><circle cx="60" cy="40" r="10" onload="alert(2)"/></svg>');
  const res = cleanLaserSvg(dirtyWithXss, {
    removeDuplicates: true,
    removeSpecks: true,
    minSpeckMm: 0.5,
    normalizeHairline: true,
    mapLightBurnColors: true,
  });

  assert.equal(res.stats.duplicatesRemoved, 2, 'Should remove both reversed duplicate segments');
  assert.equal(res.stats.specksRemoved, 2, 'Should remove 2 micro-specks < 0.5mm');
  assert.equal(res.stats.openPathsDetected, 1, 'Should detect 1 open path missing Z close');
  assert.ok(!res.cleanedSvg.includes('<script'), 'Must strip script tags');
  assert.ok(!res.cleanedSvg.includes('onload='), 'Must strip inline event handlers');
  assert.ok(res.dxfString.includes('SECTION') && res.dxfString.includes('EOF'));
});

test('calculateChannelProfit handles Etsy, Offsite Ads, Shopify, and Wholesale break-even warnings', () => {
  const etsy = calculateChannelProfit({
    productionCostPerUnit: 5,
    qty: 1,
    targetMarginPct: 40,
    channel: 'etsy',
    packagingPerUnit: 1,
    shippingPerOrder: 0,
    scrapPct: 10,
    etsyOffsiteAds: false,
  });
  assert.equal(etsy.platformFeePct, 9.5);
  assert.equal(etsy.platformFixedFeePerOrder, 0.45);
  assert.ok(etsy.recommendedUnitPrice > etsy.breakEvenUnitPrice);
  assert.ok(etsy.netProfitPerUnit > 0);

  const etsyAds = calculateChannelProfit({
    productionCostPerUnit: 5,
    qty: 1,
    targetMarginPct: 40,
    channel: 'etsy',
    packagingPerUnit: 1,
    shippingPerOrder: 0,
    scrapPct: 10,
    etsyOffsiteAds: true,
  });
  assert.equal(etsyAds.platformFeePct, 21.5);
  assert.ok(etsyAds.recommendedUnitPrice > etsy.recommendedUnitPrice);

  const shopify = calculateChannelProfit({
    productionCostPerUnit: 5,
    qty: 1,
    targetMarginPct: 40,
    channel: 'shopify',
    packagingPerUnit: 1,
    shippingPerOrder: 0,
    scrapPct: 10,
  });
  assert.equal(shopify.platformFeePct, 2.9);
  assert.equal(shopify.platformFixedFeePerOrder, 0.3);

  const wholesaleLoss = calculateChannelProfit({
    productionCostPerUnit: 10,
    qty: 50,
    targetMarginPct: 20,
    channel: 'wholesale',
    packagingPerUnit: 1,
    shippingPerOrder: 0,
    scrapPct: 10,
    wholesaleDiscountPct: 60,
  });
  assert.equal(wholesaleLoss.wholesaleBelowBreakEven, true);
});

test('encodeUrlPayload and decodeUrlPayload round-trip Unicode/Arabic/French safely', () => {
  const payload = {
    shop: 'Atelier Lumiére',
    client: 'أمين & سارة',
    title: 'Wedding Sign — مرحبا',
    qty: 25,
  };
  const encoded = encodeUrlPayload(payload);
  assert.ok(/^[A-Za-z0-9\-_]+$/.test(encoded), 'Should be strict base64url');
  const decoded = decodeUrlPayload(encoded);
  assert.deepEqual(decoded, payload);
  assert.equal(decodeUrlPayload('%%%not-valid%%%'), null);
});

test('Batch SVG is pure vector (no white background rect), generates dark previewSvg, supports subtitle/fontStyle & counts duplicates', () => {
  const res = generateBatchPersonalization({
    names: ['Emma', 'emma', 'Liam'],
    subtitle: 'June 14, 2026',
    fontStyle: 'serif',
    shape: 'keychain',
    itemWidthMm: 75,
    itemHeightMm: 28,
    holeDiameterMm: 4,
    bedWidthMm: 400,
    bedHeightMm: 300,
    spacingMm: 3,
    mode: 'engrave',
  });
  assert.equal(res.duplicateCount, 1);
  assert.ok(res.estimatedMinutes >= 1);
  assert.ok(!res.sheets[0].svg.includes('fill="#FFFFFF"'), 'Exported LightBurn SVG must NOT contain white background rect');
  assert.ok(res.sheets[0].svg.includes('June 14, 2026'), 'Exported SVG should include subtitle');
  assert.ok(res.sheets[0].svg.includes('Georgia'), 'Serif font stack should be applied');
  assert.ok(res.sheets[0].previewSvg.includes('fill="#16161A"'), 'previewSvg should use dark CAD sheet');
});

test('SVG Cleaner exports pure laser vectors, auto-closes open paths when requested, removes reversed 2-point path dupes & generates diff preview', () => {
  const svgWithPathDupe = `<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="80mm" viewBox="0 0 100 80">
    <path d="M 10 10 L 50 10" stroke="#EF4444" stroke-width="0.5"/>
    <path d="M 50 10 L 10 10" stroke="#EF4444" stroke-width="0.5"/>
    <path d="M 20 20 L 60 20 L 60 60 L 20 60" stroke="#EF4444" stroke-width="0.5"/>
  </svg>`;
  const res = cleanLaserSvg(svgWithPathDupe, { autoCloseOpenPaths: true });
  assert.equal(res.stats.duplicatesRemoved, 1, 'Should remove reversed 2-point path duplicate');
  assert.equal(res.stats.pathsClosed, 1, 'Should auto-close only the multi-segment open contour (not a single straight line)');
  assert.equal(res.stats.openPathsDetected, 1, 'Single straight 2-point line path remains open');
  assert.ok(!res.cleanedSvg.includes('fill="#FFFFFF"'), 'Cleaned SVG must NOT contain white background rect');
  assert.ok(res.cleanedSvg.includes(' Z"'), 'Closed path should end with Z');
  assert.ok(res.previewDiffSvg.includes('stroke-dasharray='), 'Diff preview should highlight removed geometry');
});

test('computeQuoteEstimate applies bulk discounts and minimum order floor accurately', async () => {
  const { computeQuoteEstimate, buildProofShareUrl, decodeUrlPayload } = await import('../src/lib/betaEngines.ts');
  const cfg = {
    shop: 'Test Shop',
    whatsapp: '+15551234567',
    currency: '$',
    machineRatePerMin: 1,
    markupPct: 50,
    minOrder: 20,
    materials: [{ id: 'b3', name: 'Birch', thicknessMm: 3, pricePerSqm: 30, speedMmS: 20 }],
  };
  const single = computeQuoteEstimate(cfg, { widthMm: 100, heightMm: 100, cutLengthMm: 400, materialId: 'b3', qty: 1 });
  assert.equal(single.minOrderApplied, true);
  assert.equal(single.totalPrice, 20);
  assert.equal(single.bulkDiscountPct, 0);

  const bulk50 = computeQuoteEstimate(cfg, { widthMm: 100, heightMm: 100, cutLengthMm: 400, materialId: 'b3', qty: 50 });
  assert.equal(bulk50.bulkDiscountPct, 20);
  assert.ok(bulk50.estimatedProfit > 0);
  assert.ok(bulk50.profitMarginPct > 0);

  const proofUrl = buildProofShareUrl({
    shop: 'My Shop',
    client: 'Client',
    title: 'Keychain Proof',
    line1: 'Sarah',
    material: 'birch',
    shape: 'circle',
    fontStyle: 'script',
    showHole: true,
    widthMm: 60,
    heightMm: 60,
    qty: 10,
    price: '$45',
  });
  const encoded = new URL(proofUrl).searchParams.get('p');
  const decoded = decodeUrlPayload(encoded);
  assert.equal(decoded.fontStyle, 'script');
  assert.equal(decoded.showHole, true);
});
