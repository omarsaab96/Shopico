import { describe, expect, test } from "vitest";
import { supportPhoneSchema, updateSettingsSchema } from "../validators/settingsValidators";

describe("support phone settings", () => {
  test("accepts formatted phone numbers and clearing the number", () => {
    expect(supportPhoneSchema.parse(" +963 (944) 123-456 ")).toBe("+963 (944) 123-456");
    expect(supportPhoneSchema.parse("")).toBe("");
  });
  test("accepts short hotline numbers", () => {
    expect(supportPhoneSchema.parse("5050")).toBe("5050");
    expect(supportPhoneSchema.parse("123")).toBe("123");
  });
  test("rejects URLs, dial commands, and invalid numbers", () => {
    for (const phone of ["https://example.com", "12", "+963123#123", "123;456", "1234567890123456"]) {
      expect(supportPhoneSchema.safeParse(phone).success).toBe(false);
    }
  });
  test("existing settings updates may omit the support number", () => {
    const payload = { deliveryFreeKm: 1, deliveryRatePerKm: 0, allowMultipleCoupons: false, membershipGraceDays: 14, membershipThresholds: { silver: 1, gold: 2, platinum: 3, diamond: 4 }, pointsPerAmount: 1, rewardThresholdPoints: 1, rewardValue: 0 };
    expect(updateSettingsSchema.safeParse(payload).success).toBe(true);
    expect(updateSettingsSchema.parse({ ...payload, shamCashWalletAddress: " new-wallet ", shamCashQrUrl: "https://example.com/qr.png" })).toMatchObject({ shamCashWalletAddress: "new-wallet", shamCashQrUrl: "https://example.com/qr.png" });
    expect(updateSettingsSchema.safeParse({ ...payload, shamCashQrUrl: "" }).success).toBe(true);
    for (const shamCashQrUrl of ["javascript:alert(1)", "http://example.com/qr.png", "invalid"]) {
      expect(updateSettingsSchema.safeParse({ ...payload, shamCashQrUrl }).success).toBe(false);
    }
    expect(updateSettingsSchema.safeParse({ ...payload, shamCashWalletAddress: " " }).success).toBe(false);
    expect(updateSettingsSchema.parse({ ...payload, supportPhone: "+963944123456" }).supportPhone).toBe("+963944123456");
    expect(updateSettingsSchema.parse({ ...payload, minimumOrderAmount: 150.5 }).minimumOrderAmount).toBe(150.5);
    expect(updateSettingsSchema.parse({ ...payload, minimumOrderAmount: 0 }).minimumOrderAmount).toBe(0);
    for (const minimumOrderAmount of [-1, Infinity, NaN, "100"]) {
      expect(updateSettingsSchema.safeParse({ ...payload, minimumOrderAmount }).success).toBe(false);
    }
  });
});


describe("cancellation window settings", () => {
  const schema = updateSettingsSchema.pick({ orderCancellationWindowSeconds: true });
  test("accepts whole seconds, zero, and older clients omitting the setting", () => {
    for (const value of [0, 30, 120, 600]) {
      expect(schema.parse({ orderCancellationWindowSeconds: value })).toEqual({ orderCancellationWindowSeconds: value });
    }
    expect(schema.parse({})).toEqual({});
  });
  test("rejects negative, fractional, non-finite, and non-numeric durations", () => {
    for (const value of [-1, 1.5, Infinity, NaN, "120", null]) {
      expect(schema.safeParse({ orderCancellationWindowSeconds: value }).success).toBe(false);
    }
  });
});
