import { roundAmount } from "./productUnits";

export interface DeliveryPriceRange {
  upToKm: number | null;
  price: number;
}

interface DeliveryRangePricing {
  deliveryRanges?: DeliveryPriceRange[];
  deliveryPricingMode?: "PER_KM" | "RANGES";
  deliveryRangeEndKm?: number;
  deliveryRangeFee?: number;
  deliveryAdditionalRatePerKm?: number;
}

export interface DeliveryPricingBreakdown {
  kind: "FLAT" | "ADDITIONAL_KM";
  fromKm: number;
  upToKm: number | null;
  baseFee: number;
  ratePerKm: number;
  additionalKm: number;
  fee: number;
}

export function getRangeDeliveryPricing(distanceKm: number, ranges?: DeliveryPriceRange[]): DeliveryPricingBreakdown | null {
  if (!ranges?.length) return null;
  const index = ranges.findIndex(range => range.upToKm === null || distanceKm <= range.upToKm);
  const range = ranges[index];
  if (!range) throw { status: 400, message: "Delivery ranges must cover all distances" };
  const previous = ranges[index - 1];
  const fromKm = previous?.upToKm ?? 0;
  if (range.upToKm !== null) {
    return { kind: "FLAT", fromKm, upToKm: range.upToKm, baseFee: range.price, ratePerKm: 0, additionalKm: 0, fee: roundAmount(range.price) };
  }
  const baseFee = previous?.price ?? 0;
  const additionalKm = Math.ceil(Math.max(0, distanceKm - fromKm));
  return { kind: "ADDITIONAL_KM", fromKm, upToKm: null, baseFee, ratePerKm: range.price, additionalKm, fee: roundAmount(baseFee + additionalKm * range.price) };
}

export function calculateDeliveryFee(distanceKm: number, freeKm: number, ratePerKm: number, pricing?: DeliveryRangePricing) {
  if (pricing?.deliveryRanges?.length) {
    return getRangeDeliveryPricing(distanceKm, pricing.deliveryRanges)!.fee;
  }
  // Compatibility for branches that have not saved their range table yet.
  if (pricing?.deliveryPricingMode === "RANGES") {
    if (distanceKm <= freeKm) return 0;
    const extraKm = Math.ceil(Math.max(0, distanceKm - (pricing.deliveryRangeEndKm ?? 3)));
    return roundAmount((pricing.deliveryRangeFee ?? 15) + extraKm * (pricing.deliveryAdditionalRatePerKm ?? 5));
  }
  const billableKm = Math.ceil(Math.max(0, distanceKm - freeKm));
  return roundAmount(billableKm * ratePerKm);
}
