import type { Types } from "mongoose";
import { Order } from "../models/Order";

// Active and delivered orders occupy an order number; cancelled orders do not.
export const countQualifyingCouponOrders = (user: Types.ObjectId | string) =>
  Order.countDocuments({ user, status: { $ne: "CANCELLED" } });

// Null explicitly disables the condition; undefined preserves older first-order coupons.
export const getCouponOrderNumber = (coupon: { orderNumber?: number | null; firstOrderOnly?: boolean }) =>
  coupon.orderNumber === undefined ? (coupon.firstOrderOnly ? 1 : undefined) : coupon.orderNumber ?? undefined;

export const couponOrderMessage = (orderNumber: number) => orderNumber === 1
  ? "Coupon is only available for your first order"
  : `Coupon is only available for order number ${orderNumber}`;
