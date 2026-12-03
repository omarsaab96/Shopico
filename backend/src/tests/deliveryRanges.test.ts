import { expect, test } from "vitest";
import { calculateDeliveryFee } from "../utils/deliveryFee";
import { deliveryRangesSchema, updateSettingsSchema } from "../validators/settingsValidators";

const pricing = { deliveryRanges: [{ upToKm: 1, price: 0 }, { upToKm: 3, price: 15 }, { upToKm: 5, price: 22.5 }, { upToKm: null, price: 30 }] };
test.each([[0, 0], [1, 0], [1.001, 15], [3, 15], [3.001, 22.5], [5, 22.5], [5.001, 52.5], [100, 2872.5]])(
  "distance %s gets the flat section price or final additional kilometre rate %s", (distance, expected) => {
    expect(calculateDeliveryFee(distance, 1, 5000, pricing)).toBe(expected);
  }
);
test("a single unlimited range charges per kilometre from zero or supports free delivery", () => {
  expect(calculateDeliveryFee(50, 1, 5, { deliveryRanges: [{ upToKm: null, price: 7 }] })).toBe(350);
  expect(calculateDeliveryFee(50, 1, 5, { deliveryRanges: [{ upToKm: null, price: 0 }] })).toBe(0);
});
test("branches without a saved range table retain existing pricing until configured", () => {
  expect(calculateDeliveryFee(3.2, 1, 5)).toBe(15);
});
test("fractional limits are exact and do not round distances into another section", () => {
  const ranges = { deliveryRanges: [{ upToKm: 1.5, price: 0 }, { upToKm: 2.75, price: 12.5 }, { upToKm: null, price: 16.25 }] };
  expect(calculateDeliveryFee(2.75, 1, 5, ranges)).toBe(12.5);
  expect(calculateDeliveryFee(2.751, 1, 5, ranges)).toBe(28.75);
});
test("range validation rejects empty tables, duplicate or descending limits, missing final coverage and invalid prices", () => {
  for (const ranges of [[], [{ upToKm: 1, price: 0 }], [{ upToKm: null, price: 0 }, { upToKm: null, price: 5 }], [{ upToKm: 2, price: 0 }, { upToKm: 1, price: 5 }, { upToKm: null, price: 10 }], [{ upToKm: 1, price: 0 }, { upToKm: 1, price: 5 }, { upToKm: null, price: 10 }], [{ upToKm: null, price: -1 }], [{ upToKm: null, price: Infinity }]]) {
    expect(deliveryRangesSchema.safeParse(ranges).success).toBe(false);
  }
  expect(deliveryRangesSchema.safeParse(pricing.deliveryRanges).success).toBe(true);
});
test("settings accept range pricing without any per-kilometre fields", () => {
  expect(updateSettingsSchema.safeParse({ ...pricing,
    allowMultipleCoupons: false, membershipGraceDays: 14,
    membershipThresholds: { silver: 1, gold: 2, platinum: 3, diamond: 4 },
    pointsPerAmount: 1, rewardThresholdPoints: 1, rewardValue: 0,
  }).success).toBe(true);
});

test("finite range limits are capped at 300 km and the last section still covers farther deliveries", () => {
  const deliveryRanges = [{ upToKm: 300, price: 20 }, { upToKm: null, price: 30 }];
  expect(deliveryRangesSchema.safeParse(deliveryRanges).success).toBe(true);
  expect(deliveryRangesSchema.safeParse([{ upToKm: 300.01, price: 20 }, { upToKm: null, price: 30 }]).success).toBe(false);
  expect(calculateDeliveryFee(301, 1, 5, { deliveryRanges })).toBe(50);
});

test("the final rate adds whole started kilometres to the previous flat fee", () => {
  const deliveryRanges = [{ upToKm: 1, price: 0 }, { upToKm: 3, price: 15 }, { upToKm: null, price: 5 }];
  for (const [distance, fee] of [[3, 15], [3.01, 20], [4, 20], [4.01, 25], [5, 25]]) {
    expect(calculateDeliveryFee(distance, 0, 0, { deliveryRanges })).toBe(fee);
  }
});
