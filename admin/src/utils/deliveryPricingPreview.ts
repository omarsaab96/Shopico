export interface DeliveryPreviewRange { upToKm: number | null; price: number }
export function deliveryPricingPreview(distanceKm: number, ranges: DeliveryPreviewRange[]) {
  if (!Number.isFinite(distanceKm) || distanceKm < 0 || !ranges.length) return null;
  const index = ranges.findIndex(range => range.upToKm === null || distanceKm <= range.upToKm);
  if (index < 0) return null;
  const range = ranges[index];
  const previous = ranges[index - 1];
  const additionalKm = range.upToKm === null ? Math.ceil(Math.max(0, distanceKm - (previous?.upToKm ?? 0))) : 0;
  const baseFee = range.upToKm === null ? previous?.price ?? 0 : range.price;
  const rate = range.upToKm === null ? range.price : 0;
  return { distanceKm, baseFee, additionalKm, rate, isAdditional: range.upToKm === null,
    fee: Math.round((baseFee + additionalKm * rate + Number.EPSILON) * 1e8) / 1e8 };
}
export function deliveryExampleDistances(ranges: DeliveryPreviewRange[]) {
  const lastLimit = ranges.at(-2)?.upToKm ?? 0;
  return [...new Set([0, ...ranges.flatMap(range => range.upToKm === null ? [] : [range.upToKm]),
    lastLimit + 0.1, lastLimit + 1, lastLimit + 2.5].map(value => Math.round(value * 1e8) / 1e8))].sort((a, b) => a - b);
}
