import { z } from "zod";

export const supportPhoneSchema = z.string().trim().max(40).refine(
  value => value === "" || (/^\+?[0-9 ()-]+$/.test(value) && value.replace(/\D/g, "").length >= 3 && value.replace(/\D/g, "").length <= 15),
  "Enter a valid support phone number"
);

export const deliveryRangesSchema = z.array(z.object({
  upToKm: z.number().positive().max(300).nullable(),
  price: z.number().nonnegative(),
})).min(1).max(50).superRefine((ranges, ctx) => {
  let previous = 0;
  ranges.forEach((range, index) => {
    if (index === ranges.length - 1) {
      if (range.upToKm !== null) ctx.addIssue({ code: "custom", path: [index, "upToKm"], message: "The final range must cover all remaining distances" });
    } else if (range.upToKm === null || range.upToKm <= previous) {
      ctx.addIssue({ code: "custom", path: [index, "upToKm"], message: "Range limits must increase without gaps or overlaps" });
    }
    if (range.upToKm !== null) previous = range.upToKm;
  });
});

export const updateSettingsSchema = z.object({
  supportPhone: supportPhoneSchema.optional(),
  shamCashWalletAddress: z.string().trim().min(1).max(200).optional(),
  shamCashQrUrl: z.union([z.literal(""), z.string().trim().url().refine(value => value.startsWith("https://"), "Use an HTTPS image URL")]).optional(),
  deliveryRanges: deliveryRangesSchema.optional(),
  deliveryFreeKm: z.number().nonnegative().optional(),
  deliveryRatePerKm: z.number().nonnegative().optional(),
  deliveryPricingMode: z.enum(["PER_KM", "RANGES"]).optional(),
  deliveryRangeEndKm: z.number().nonnegative().optional(),
  deliveryRangeFee: z.number().nonnegative().optional(),
  deliveryAdditionalRatePerKm: z.number().nonnegative().optional(),
  minimumOrderAmount: z.number().nonnegative().optional(),
  orderCancellationWindowSeconds: z.number().int().nonnegative().optional(),
  allowMultipleCoupons: z.boolean(),
  membershipGraceDays: z.number().int().nonnegative(),
  membershipThresholds: z.object({
    silver: z.number().nonnegative(),
    gold: z.number().nonnegative(),
    platinum: z.number().nonnegative(),
    diamond: z.number().nonnegative(),
  }),
  membershipThresholdsByCurrency: z.array(z.object({
    currency: z.string().min(1),
    thresholds: z.object({
      silver: z.number().nonnegative(),
      gold: z.number().nonnegative(),
      platinum: z.number().nonnegative(),
      diamond: z.number().nonnegative(),
    }),
  })).optional(),
  pointsPerAmount: z.number().positive(),
  rewardThresholdPoints: z.number().int().positive(),
  rewardValue: z.number().nonnegative(),
});
