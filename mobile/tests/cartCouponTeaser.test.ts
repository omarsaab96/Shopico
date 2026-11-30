import { describe, expect, it } from "vitest";
import { closestCartCoupon, resolveCartCouponOffers, type CartCouponOffer } from "../lib/cartCouponTeaser";

const offer = (overrides: Partial<CartCouponOffer> = {}): CartCouponOffer => ({
  _id: "a", code: "MY800", isPersonal: true, disabled: true, discountType: "FIXED", discount: 800, amountToUnlock: 20, ...overrides,
});

describe("cart coupon teaser", () => {
  it("selects the closest personal discount and prefers more value on a tie", () => {
    const closest = offer({ _id: "closest", discount: 900 });
    expect(closestCartCoupon([offer({ amountToUnlock: 50 }), offer(), closest])).toBe(closest);
  });
  it.each([
    { disabled: false },
    { amountToUnlock: 0 }, { amountToUnlock: -20 }, { amountToUnlock: NaN }, { discount: Infinity },
  ])("omits coupons that cannot support the teaser: %j", overrides => {
    expect(closestCartCoupon([offer(overrides)])).toBeNull();
  });
  it("hides when the coupon becomes usable as the cart grows", () => {
    expect(closestCartCoupon([offer()])?.amountToUnlock).toBe(20);
    expect(closestCartCoupon([offer({ amountToUnlock: 0, disabled: false })])).toBeNull();
  });
});

describe("cart coupon teaser with existing API responses", () => {
  const legacy = { _id: "personal", code: "MY800", discount: 800, discountType: "FIXED", disabled: true };
  it("shows the 20 shortfall without requiring new backend metadata", () => {
    const offers = resolveCartCouponOffers([legacy], [{ _id: "personal" }], 780);
    expect(closestCartCoupon(offers)).toMatchObject({ code: "MY800", amountToUnlock: 20, discount: 800, isPersonal: true });
  });
  it("does not advertise public coupons as belonging to the user", () => {
    expect(closestCartCoupon(resolveCartCouponOffers([legacy], [], 780))).toBeNull();
  });
  it("uses server-calculated eligibility amounts when provided", () => {
    const offers = resolveCartCouponOffers([{ ...legacy, isPersonal: true, amountToUnlock: 60, requiresEligibleProducts: true }], [], 780);
    expect(closestCartCoupon(offers)?.amountToUnlock).toBe(60);
  });
  it("does not guess shortfalls for product-restricted coupons", () => {
    const offers = resolveCartCouponOffers([legacy], [{ _id: "personal", assignedProducts: ["product"] }], 780);
    expect(closestCartCoupon(offers)).toBeNull();
  });
  it("hides the teaser once the coupon value is covered", () => {
    expect(closestCartCoupon(resolveCartCouponOffers([legacy], [{ _id: "personal" }], 800))).toBeNull();
  });
});


describe("public threshold offers", () => {
  it("uses the existing teaser for a public 7.5 percent coupon below 2500", () => {
    const result = closestCartCoupon(resolveCartCouponOffers([offer({ isPersonal: false, code: "FIRST-ORDER-7.5%", discountType: "PERCENT", discountValue: 7.5, minimumOrderAmount: 2500, discount: 45, amountToUnlock: 1900 })], [], 600));
    expect(result).toMatchObject({ code: "FIRST-ORDER-7.5%", amountToUnlock: 1900, discountValue: 7.5, minimumOrderAmount: 2500 });
  });
  it("supports public fixed discounts and free delivery with a minimum", () => {
    expect(closestCartCoupon([offer({ isPersonal: false })])).not.toBeNull();
    expect(closestCartCoupon([offer({ isPersonal: false, freeDelivery: true, discount: 0, minimumOrderAmount: 2500, amountToUnlock: 1900 })])).not.toBeNull();
  });
  it("does not infer percentage minimums from their current monetary discount", () => {
    const offers = resolveCartCouponOffers([{ _id: "p", code: "PERCENT", disabled: true, isPersonal: true, discountType: "PERCENT", discount: 45 }], [], 600);
    expect(closestCartCoupon(offers)).toBeNull();
  });
});
