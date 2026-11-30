// Null explicitly disables the condition; undefined preserves older first-order coupons.
export const getCouponOrderNumber = (coupon: { orderNumber?: number | null; firstOrderOnly?: boolean }) =>
  coupon.orderNumber === undefined ? (coupon.firstOrderOnly ? 1 : undefined) : coupon.orderNumber ?? undefined;

export const couponOrderMessage = (orderNumber: number) => orderNumber === 1
  ? "Coupon is only available for your first order"
  : `Coupon is only available for order number ${orderNumber}`;
