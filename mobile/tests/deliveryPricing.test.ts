import { expect, test } from "vitest";
import { deliveryPricingLines, type DeliveryPricing } from "../lib/deliveryPricing";
const strings: Record<string, string> = {
  deliveryRangePrice: "{range} km: {price}", freeDelivery: "Free",
  deliveryBasePrice: "Up to {distance} km: {price}",
  deliveryAdditionalPrice: "+ {count} additional km x {price} per km",
};
const t = (key: string) => strings[key] || key;
const flat: DeliveryPricing = { kind: "FLAT", fromKm: 1, upToKm: 3, baseFee: 15, ratePerKm: 0, additionalKm: 0, fee: 15 };
test("flat and free ranges show the server amount", () => {
  expect(deliveryPricingLines(flat, t, amount => `${amount} SYP`)).toEqual(["1–3 km: 15 SYP"]);
  expect(deliveryPricingLines({ ...flat, fromKm: 0, upToKm: 1, fee: 0 }, t, amount => `${amount}`)).toEqual(["0–1 km: Free"]);
});
test("additional kilometre details use server quantities and currency formatting without recomputing fees", () => {
  const pricing: DeliveryPricing = { kind: "ADDITIONAL_KM", fromKm: 3, upToKm: null, baseFee: 15, ratePerKm: 5, additionalKm: 2, fee: 25 };
  expect(deliveryPricingLines(pricing, t, amount => `${amount} SYP`)).toEqual(["Up to 3 km: 15 SYP", "+ 2 additional km x 5 SYP per km"]);
  expect(deliveryPricingLines(pricing, t, amount => `${amount / 10} USD`)).toEqual(["Up to 3 km: 1.5 USD", "+ 2 additional km x 0.5 USD per km"]);
});
test("older servers with no breakdown do not show an invented price", () => {
  expect(deliveryPricingLines(null, t, String)).toEqual([]);
  expect(deliveryPricingLines(undefined, t, String)).toEqual([]);
});

test("RTL isolates complete distance ranges and money so Arabic cannot reverse the limits", () => {
  const arabic = (key: string) => ({ deliveryRangePrice: "{range} كم: {price}" }[key] || key);
  const lines = deliveryPricingLines(flat, arabic, amount => `${amount} ل.س`, true);
  expect(lines).toEqual(["\u20661–3\u2069 كم: \u206615 ل.س\u2069"]);
});

test("RTL additional kilometre quantities and foreign currencies stay isolated", () => {
  const pricing: DeliveryPricing = { kind: "ADDITIONAL_KM", fromKm: 3, upToKm: null, baseFee: 15, ratePerKm: 5, additionalKm: 2, fee: 25 };
  const arabic = (key: string) => ({ deliveryBasePrice: "حتى {distance} كم: {price}", deliveryAdditionalPrice: "+ {count} كم إضافي × {price} لكل كم" }[key] || key);
  expect(deliveryPricingLines(pricing, arabic, amount => `${amount} USD`, true)).toEqual([
    "حتى \u20663\u2069 كم: \u206615 USD\u2069",
    "+ \u20662\u2069 كم إضافي × \u20665 USD\u2069 لكل كم",
  ]);
});
