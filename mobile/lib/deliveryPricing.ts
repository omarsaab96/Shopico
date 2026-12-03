export interface DeliveryPricing {
  kind: "FLAT" | "ADDITIONAL_KM";
  fromKm: number;
  upToKm: number | null;
  baseFee: number;
  ratePerKm: number;
  additionalKm: number;
  fee: number;
}

export function deliveryPricingLines(pricing: DeliveryPricing | null | undefined, t: (key: string) => string, money: (amount: number) => string, isRTL = false): string[] {
  if (!pricing) return [];
  const fill = (key: string, values: Record<string, string | number>) => Object.entries(values).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, isRTL ? `\u2066${value}\u2069` : String(value)), t(key));
  if (pricing.kind === "FLAT") {
    return [fill("deliveryRangePrice", { range: `${pricing.fromKm}–${pricing.upToKm ?? ""}`, price: pricing.fee === 0 ? t("freeDelivery") : money(pricing.fee) })];
  }
  return [
    fill("deliveryBasePrice", { distance: pricing.fromKm, price: money(pricing.baseFee) }),
    fill("deliveryAdditionalPrice", { count: pricing.additionalKm, price: money(pricing.ratePerKm) }),
  ];
}
