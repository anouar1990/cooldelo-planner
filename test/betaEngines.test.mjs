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
