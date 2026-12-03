const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const cache = new Map();
function load(file) {
  const resolved = path.resolve(__dirname, file);
  if (cache.has(resolved)) return cache.get(resolved);
  const sandbox = { exports: {}, require(name) {
    return name.startsWith('.') ? load(path.resolve(path.dirname(resolved), name + '.ts')) : require(name);
  } };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(resolved, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, sandbox);
  cache.set(resolved, sandbox.exports); return sandbox.exports;
}
const { deliveryPricingPreview, deliveryExampleDistances } = load('../src/utils/deliveryPricingPreview.ts');
const { calculateDeliveryFee } = load('../../backend/src/utils/deliveryFee.ts');
const ranges = [{ upToKm: 1, price: 0 }, { upToKm: 3, price: 15 }, { upToKm: null, price: 5 }];

test('examples include free delivery, exact boundaries, partial extra kilometres and full extras', () => {
  assert.deepEqual(Array.from(deliveryExampleDistances(ranges)), [0, 1, 3, 3.1, 4, 5.5]);
  assert.equal(deliveryPricingPreview(3, ranges).fee, 15);
  const extra = deliveryPricingPreview(3.1, ranges);
  assert.equal(extra.fee, 20);
  assert.equal(extra.baseFee, 15);
  assert.equal(extra.additionalKm, 1);
  assert.equal(extra.rate, 5);
  assert.equal(deliveryPricingPreview(5.5, ranges).fee, 30);
});

test('live previews match the backend charge for ranges, decimal prices and open-ended rates', () => {
  const configurations = [ranges,
    [{ upToKm: 0.5, price: 0 }, { upToKm: 2.75, price: 12.5 }, { upToKm: null, price: 2.25 }],
    [{ upToKm: null, price: 7 }], [{ upToKm: 300, price: 20 }, { upToKm: null, price: 0 }]];
  for (const deliveryRanges of configurations) {
    const distances = [...Array.from({ length: 601 }, (_, i) => i / 2), 300.1, 305.25,
      ...deliveryRanges.filter(r => r.upToKm !== null).flatMap(r => [r.upToKm, r.upToKm + 0.01])];
    for (const distance of distances) {
      assert.equal(deliveryPricingPreview(distance, deliveryRanges).fee, calculateDeliveryFee(distance, 0, 0, { deliveryRanges }));
    }
  }
});

test('preview responds to edits without mutating the ranges and ignores invalid test distances', () => {
  const original = JSON.stringify(ranges);
  assert.equal(deliveryPricingPreview(5, ranges).fee, 25);
  assert.equal(deliveryPricingPreview(5, [...ranges.slice(0, -1), { upToKm: null, price: 10 }]).fee, 35);
  assert.equal(JSON.stringify(ranges), original);
  for (const distance of [-1, NaN, Infinity]) assert.equal(deliveryPricingPreview(distance, ranges), null);
});
