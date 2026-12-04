import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { existsSync } from "fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import { Product } from "../models/Product";
import { Order } from "../models/Order";
import { RewardToken } from "../models/RewardToken";
import { PointsTransaction } from "../models/PointsTransaction";
import { redeemPointsCoupon, getPersonalCoupons } from "../services/pointsService";
import { User } from "../models/User";
import { Wallet } from "../models/Wallet";
import { Branch } from "../models/Branch";
import { Currency } from "../models/Currency";
import { Coupon } from "../models/Coupon";
import { updateCart, syncCart } from "../services/cartService";
import { createOrder, estimateOrderDelivery, updateOrderStatus } from "../services/orderService";
import { cancelCustomerOrder } from "../services/orderCancellationService";
import { previewOrderItemRefund, refundOrderItem } from "../services/orderRefundService";
import { Settings } from "../models/Settings";
import { getSettings, updateSettings } from "../services/settingsService";
import { staffOrderFilter } from "../utils/orderCancellation";
import { getRouteDistanceKm } from "../utils/routeDistance";
import { randomUUID } from "crypto";
import type { Request, Response } from "express";
import { listAvailableCoupons, validateCoupon } from "../controllers/couponController";

vi.mock("../utils/routeDistance", () => ({ getRouteDistanceKm: vi.fn(async () => 0) }));
let mongo: MongoMemoryServer;
let branchId: string, userId: Types.ObjectId, currencyId: Types.ObjectId;
let piece: any, grams: any, liquid: any;
beforeAll(async () => {
  const installed = `${process.env.ProgramFiles || "C:/Program Files"}/MongoDB/Server/8.0/bin/mongod.exe`;
  const systemBinary = process.env.MONGOMS_SYSTEM_BINARY || (process.platform === "win32" && existsSync(installed) ? installed : undefined);
  mongo = await MongoMemoryServer.create({ binary: { systemBinary, version: "8.0.17" } });
  await mongoose.connect(mongo.getUri());
  await Promise.all([Product.init(), Wallet.init(), User.init(), Coupon.init()]);
}, 120000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });
beforeEach(async () => {
  vi.mocked(getRouteDistanceKm).mockResolvedValue(0);
  await Promise.all(Object.values(mongoose.models).map(Model => Model.deleteMany({})));
  const branch = await Branch.create({ name: "Test", address: "Test", lat: 0, lng: 0 });
  branchId = String(branch._id);
  const user = await User.create({ name: "Buyer", email: "units@test.com", role: "customer", branchIds: [branchId], points: 250 });
  userId = user._id;
  const currency = await Currency.create({ branchId, symbol: { en: "SYP" }, exchangeRate: 1, isPrimary: true, isActive: true });
  currencyId = currency._id;
  await Wallet.create({ user: userId, balance: 1000, balances: [{ currency: currencyId, amount: 1000 }] });
  [piece, grams, liquid] = await Product.create([
    { branchId, name: "Box", barcode: "piece", price: 12.5, unitLabel: "علبة" },
    { branchId, name: "Walnuts", barcode: "g", price: 0.6, unit: "g" },
    { branchId, name: "Liquid", barcode: "ml", price: 0.08, unit: "ml" },
  ]);
});
const inputs = () => [
  { productId: String(piece._id), unit: "piece" as const, quantity: 2 },
  { productId: String(grams._id), unit: "g" as const, quantity: 250 },
  { productId: String(liquid._id), unit: "ml" as const, quantity: 375 },
];
const submit = (items = inputs(), paymentMethod: "WALLET" | "CASH_ON_DELIVERY" = "CASH_ON_DELIVERY", couponCodes?: string[]) => createOrder(userId, branchId, { address: "Test address", lat: 0, lng: 0, paymentMethod, items, couponCodes });

test("checkout records the creator and preserves it after account deletion", async () => {
  await submit();
  const order = await Order.findOne({ user: userId }).orFail();
  expect(String(order.createdBy)).toBe(String(userId));
  expect(String(order.statusHistory[0].actor)).toBe(String(userId));
  const staffId = new Types.ObjectId();
  await Order.updateOne({ _id: order._id }, { $set: { cancellationUntil: new Date(0) } });
  await updateOrderStatus(String(order._id), "CANCELLED", undefined, branchId, undefined, undefined, staffId);
  const changed = await Order.findById(order._id).orFail();
  expect(String(changed.statusHistory[changed.statusHistory.length - 1].actor)).toBe(String(staffId));
  expect(changed.statusHistory[changed.statusHistory.length - 1].at).toBeInstanceOf(Date);
  await User.updateOne({ _id: userId }, { $set: { deletedAt: new Date() } });
  const stored = await Order.findById(order!._id).populate("createdBy").orFail();
  expect(String((stored.createdBy as any)._id)).toBe(String(userId));
  expect((stored.createdBy as any).deletedAt).toBeInstanceOf(Date);
  await Order.updateOne({ _id: order!._id }, { $set: { createdBy: new Types.ObjectId() } });
  expect(String((await Order.findById(order!._id).orFail()).createdBy)).toBe(String(userId));
});

test.each(["PROCESSING", "SHIPPING", "DELIVERED", "CANCELLED"] as const)("unapproved Sham Cash orders cannot move to %s", async status => {
  const order = await Order.create({ user: userId, branchId, status: "PENDING", paymentMethod: "SHAM_CASH", paymentStatus: "PENDING", subtotal: 100, deliveryFee: 0, deliveryDistanceKm: 0, total: 100, address: "Test", items: [{ product: piece._id, quantity: 1, price: 100 }] });
  await expect(updateOrderStatus(String(order._id), status, undefined, branchId)).rejects.toMatchObject({ status: 400, message: "Confirm the Sham Cash payment before moving this order out of pending" });
  expect(await Order.findById(order._id)).toMatchObject({ status: "PENDING", paymentStatus: "PENDING" });
});

test("Sham Cash approval, driver assignment and processing are saved together", async () => {
  const driver = await User.create({ name: "Driver", email: "sham-driver@test.com", role: "driver", branchIds: [branchId] });
  const order = await Order.create({ user: userId, branchId, status: "PENDING", paymentMethod: "SHAM_CASH", paymentStatus: "PENDING", subtotal: 100, deliveryFee: 0, deliveryDistanceKm: 0, total: 100, address: "Test", items: [{ product: piece._id, quantity: 1, price: 100 }] });
  await expect(updateOrderStatus(String(order._id), "PROCESSING", "CONFIRMED", branchId, String(new Types.ObjectId()))).rejects.toMatchObject({ status: 400 });
  expect(await Order.findById(order._id)).toMatchObject({ status: "PENDING", paymentStatus: "PENDING" });
  await updateOrderStatus(String(order._id), "PROCESSING", "CONFIRMED", branchId, String(driver._id));
  expect(await Order.findById(order._id)).toMatchObject({ status: "PROCESSING", paymentStatus: "CONFIRMED", driverId: driver._id });
  await expect(updateOrderStatus(String(order._id), "PROCESSING", "PENDING", branchId)).rejects.toMatchObject({ status: 400 });
  await updateOrderStatus(String(order._id), "SHIPPING", undefined, branchId);
  expect(await Order.findById(order._id)).toMatchObject({ paymentStatus: "CONFIRMED" });
});

test("minimum order rejects a small subtotal before charging or consuming rewards", async () => {
  await Settings.create({ branchId, minimumOrderAmount: 206, rewardValue: 50 });
  await RewardToken.create({ user: userId });
  await expect(createOrder(userId, branchId, {
    address: "Test", lat: 0, lng: 0, paymentMethod: "WALLET", useReward: true, items: inputs(),
  })).rejects.toMatchObject({ status: 400, message: "Order subtotal is below the minimum order amount" });
  expect(await Order.countDocuments()).toBe(0);
  expect((await Wallet.findOne({ user: userId }).orFail()).balance).toBe(1000);
  expect(await RewardToken.countDocuments({ consumed: false })).toBe(1);
});

test("minimum order accepts the exact subtotal before coupons in any display currency", async () => {
  await Settings.create({ branchId, minimumOrderAmount: 205, rewardValue: 50 });
  await RewardToken.create({ user: userId });
  const foreign = await Currency.create({ branchId, symbol: { en: "USD" }, exchangeRate: 10, isActive: true });
  const coupon = await redeemPointsCoupon(userId, branchId, "minimum-order-coupon", String(foreign._id));
  const order = await createOrder(userId, branchId, {
    address: "Test", lat: 0, lng: 0, paymentMethod: "CASH_ON_DELIVERY", currencyId: String(foreign._id),
    items: inputs(), couponCodes: [coupon.code],
  });
  expect(order).toMatchObject({ subtotal: 205, couponDiscount: 50, total: 155 });
});

test("zero minimum permits small orders", async () => {
  await Settings.create({ branchId, minimumOrderAmount: 0 });
  expect(await submit([{ productId: String(piece._id), unit: "piece", quantity: 1 }])).toMatchObject({ subtotal: 12.5 });
});

test("mixed units produce matching cart, checkout and wallet totals; cancellation returns the full debit", async () => {
  const cart = await syncCart(userId, branchId, inputs());
  expect(cart.subtotal).toBe(205);
  expect(cart.items.map(item => item.unit)).toEqual(["piece", "g", "ml"]);
  await submit(inputs(), "WALLET");
  const order = await Order.findOne({ user: userId }).orFail();
  expect(order.total).toBe(205);
  expect(order.items.map(item => item.unit)).toEqual(["piece", "g", "ml"]);
  expect(order.items[0].unitLabel).toBe("علبة");
  expect((await Wallet.findOne({ user: userId }).orFail()).balance).toBe(795);
  await cancelCustomerOrder(String(order._id), userId);
  expect((await Wallet.findOne({ user: userId }).orFail()).balance).toBe(1000);
});

test("saved-cart checkout uses base units and current server prices", async () => {
  await updateCart(userId, branchId, inputs());
  await Product.updateOne({ _id: grams._id }, { $set: { price: 0.7 } });
  await createOrder(userId, branchId, { address: "Test address", lat: 0, lng: 0, paymentMethod: "CASH_ON_DELIVERY" });
  const order = await Order.findOne({ user: userId }).orFail();
  expect(order.total).toBe(230);
  expect(order.items[1]).toMatchObject({ unit: "g", quantity: 250, price: 0.7 });
});

test("stale units are rejected at cart save and checkout and removed during sync", async () => {
  const stale = [{ productId: String(grams._id), unit: "piece" as const, quantity: 2 }];
  await expect(updateCart(userId, branchId, stale)).rejects.toMatchObject({ status: 409 });
  await expect(submit(stale)).rejects.toMatchObject({ status: 409 });
  const synced = await syncCart(userId, branchId, stale);
  expect(synced.items).toHaveLength(0);
  expect(synced.removedItems).toHaveLength(1);
  expect(await Order.countDocuments()).toBe(0);
});

test("promotional variant prices use the parent's selling unit", async () => {
  grams.variants.push({ price: 0.8, isPromoted: true, promoPrice: 0.5, attributes: { grade: "Premium" } });
  await grams.save();
  await createOrder(userId, branchId, { address: "Test address", lat: 0, lng: 0, paymentMethod: "CASH_ON_DELIVERY", items: [{ productId: String(grams._id), variantId: String(grams.variants[0]._id), quantity: 250, unit: "g" }] });
  expect((await Order.findOne({ user: userId }).orFail()).subtotal).toBe(125);
});

test("product-specific percentage coupons use the measured quantity", async () => {
  await Coupon.create({ branchId, code: "GRAMS10", discountType: "PERCENT", discountValue: 10, assignedProducts: [grams._id], isActive: true });
  await submit(inputs(), "CASH_ON_DELIVERY", ["GRAMS10"]);
  const order = await Order.findOne({ user: userId }).orFail();
  expect(order.discount).toBe(15);
  expect(order.total).toBe(190);
});

test("refunds retain the order's gram unit and rate after the product changes", async () => {
  await submit([{ productId: String(grams._id), unit: "g", quantity: 250 }], "WALLET");
  const order = await Order.findOne({ user: userId }).orFail();
  await Order.updateOne({ _id: order._id }, { $set: { cancellationUntil: new Date(Date.now() - 1) } });
  await Product.updateOne({ _id: grams._id }, { $set: { unit: "piece", price: 500 } });
  const preview = await previewOrderItemRefund(String(order._id), branchId, 0, 50);
  expect(preview.amount).toBe(30);
  await refundOrderItem(String(order._id), branchId, userId, { itemIndex: 0, quantity: 50, requestId: randomUUID(), expectedTotal: preview.expectedTotal, expectedRefundedQuantity: preview.expectedRefundedQuantity, expectedPaymentStatus: preview.expectedPaymentStatus, expectedAmount: preview.amount, expectedWalletAmount: preview.walletAmount, expectedCancelOrder: preview.cancelOrder });
  const updated = await Order.findById(order._id).orFail();
  expect(updated.items[0]).toMatchObject({ unit: "g", quantity: 250, refundedQuantity: 50, price: 0.6 });
  expect(updated.total).toBe(120);
  expect((await Wallet.findOne({ user: userId }).orFail()).balance).toBe(880);
});

test.each([[1, 0], [2, 15], [3, 15], [3.2, 20], [4.2, 25]])("range delivery at %s km has identical estimated and charged fees", async (distance, fee) => {
  vi.mocked(getRouteDistanceKm).mockResolvedValue(distance);
  await Settings.create({ branchId, deliveryFreeKm: 1, deliveryRanges: [{ upToKm: 1, price: 0 }, { upToKm: 3, price: 15 }, { upToKm: null, price: 5 }] });
  const estimate = await estimateOrderDelivery(userId, branchId, { lat: 0, lng: 0 });
  await submit(inputs(), "WALLET");
  const order = await Order.findOne({ user: userId }).orFail();
  expect(estimate.deliveryFee).toBe(fee);
  expect(order.deliveryFee).toBe(fee);
  expect(order.total).toBe(205 + fee);
  expect((await Wallet.findOne({ user: userId }).orFail()).balance).toBe(1000 - order.total);
});

test("range tables persist through settings updates and invalid tables do not overwrite saved prices", async () => {
  const deliveryRanges = [{ upToKm: 0.5, price: 0 }, { upToKm: 2.5, price: 12.5 }, { upToKm: null, price: 25 }];
  await updateSettings(branchId, { deliveryRanges });
  expect((await getSettings(branchId)).deliveryRanges?.map(range => ({ upToKm: range.upToKm, price: range.price }))).toEqual(deliveryRanges);
  await expect(updateSettings(branchId, { deliveryRanges: [{ upToKm: 1, price: 10 }] })).rejects.toThrow();
  vi.mocked(getRouteDistanceKm).mockResolvedValue(2.5);
  expect((await estimateOrderDelivery(userId, branchId, { lat: 0, lng: 0 })).deliveryFee).toBe(12.5);
});

test("orders store the same delivery pricing breakdown as estimates and keep it after settings change", async () => {
  vi.mocked(getRouteDistanceKm).mockResolvedValue(4.2);
  const deliveryRanges = [{ upToKm: 1, price: 0 }, { upToKm: 3, price: 15 }, { upToKm: null, price: 5 }];
  await updateSettings(branchId, { deliveryRanges });
  const estimate = await estimateOrderDelivery(userId, branchId, { lat: 0, lng: 0 });
  expect(estimate.deliveryPricing).toMatchObject({ kind: "ADDITIONAL_KM", fromKm: 3, baseFee: 15, ratePerKm: 5, additionalKm: 2, fee: 25 });
  await submit(inputs(), "WALLET");
  const order = await Order.findOne({ user: userId }).orFail();
  expect(order.deliveryPricing).toEqual(estimate.deliveryPricing);
  expect(order.deliveryFee).toBe(25);
  await updateSettings(branchId, { deliveryRanges: [{ upToKm: null, price: 100 }] });
  expect((await Order.findById(order._id).orFail()).deliveryPricing).toEqual(estimate.deliveryPricing);
  expect((await estimateOrderDelivery(userId, branchId, { lat: 0, lng: 0 })).deliveryFee).toBe(500);
});

test("fractional delivery distance has identical estimated and charged fees", async () => {
  vi.mocked(getRouteDistanceKm).mockResolvedValue(93.69);
  await Settings.create({ branchId, deliveryFreeKm: 1, deliveryRatePerKm: 5 });
  const estimate = await estimateOrderDelivery(userId, branchId, { lat: 0, lng: 0 });
  await submit(inputs(), "WALLET");
  const order = await Order.findOne({ user: userId }).orFail();
  expect(estimate.deliveryFee).toBe(465);
  expect(order.deliveryFee).toBe(estimate.deliveryFee);
  expect(order.total).toBe(205 + estimate.deliveryFee);
  expect((await Wallet.findOne({ user: userId }).orFail()).balance).toBe(1000 - order.total);
});


const submitWithReward = (paymentMethod: "WALLET" | "CASH_ON_DELIVERY" = "CASH_ON_DELIVERY", couponCodes?: string[]) =>
  createOrder(userId, branchId, { address: "Test address", lat: 0, lng: 0, paymentMethod, items: inputs(), useReward: true, couponCodes });

test("selected points reward reduces the order and wallet charge and consumes one token", async () => {
  await Settings.create({ branchId, rewardValue: 50 });
  await RewardToken.create([{ user: userId }, { user: userId }]);
  const order = await submitWithReward("WALLET");
  expect(order).toMatchObject({ subtotal: 205, discount: 50, total: 155, rewardApplied: true });
  expect((await Wallet.findOne({ user: userId }).orFail()).balance).toBe(845);
  expect(await RewardToken.countDocuments({ user: userId, consumed: true })).toBe(1);
  expect(await RewardToken.countDocuments({ user: userId, consumed: false })).toBe(1);
});

test("a reward remains unused when checkout has not selected it", async () => {
  await Settings.create({ branchId, rewardValue: 50 });
  await RewardToken.create({ user: userId });
  const order = await submit();
  expect(order).toMatchObject({ total: 205, rewardApplied: false });
  expect(await RewardToken.countDocuments({ consumed: false })).toBe(1);
});

test("reward discount stacks with coupons and cannot make the total negative", async () => {
  await Settings.create({ branchId, rewardValue: 500 });
  await RewardToken.create({ user: userId });
  await Coupon.create({ branchId, code: "REWARD10", discountType: "PERCENT", discountValue: 10, isActive: true });
  const order = await submitWithReward("CASH_ON_DELIVERY", ["REWARD10"]);
  expect(order).toMatchObject({ couponDiscount: 20.5, discount: 520.5, total: 0, rewardApplied: true });
  expect(await RewardToken.countDocuments({ consumed: true })).toBe(1);
});

test("missing reward rejects checkout instead of charging the undiscounted price", async () => {
  await Settings.create({ branchId, rewardValue: 50 });
  await expect(submitWithReward("WALLET")).rejects.toMatchObject({ status: 409 });
  expect(await Order.countDocuments()).toBe(0);
  expect((await Wallet.findOne({ user: userId }).orFail()).balance).toBe(1000);
});

test("failed wallet payment releases the selected reward for retry", async () => {
  await Settings.create({ branchId, rewardValue: 50 });
  await RewardToken.create({ user: userId });
  await Wallet.updateOne({ user: userId }, { balance: 0, balances: [{ currency: currencyId, amount: 0 }] });
  await expect(submitWithReward("WALLET")).rejects.toBeDefined();
  expect(await Order.countDocuments()).toBe(0);
  expect(await RewardToken.countDocuments({ consumed: false })).toBe(1);
  const retry = await submitWithReward();
  expect(retry).toMatchObject({ total: 155, rewardApplied: true });
});

test("concurrent checkouts cannot spend the same reward twice", async () => {
  await Settings.create({ branchId, rewardValue: 50 });
  await RewardToken.create({ user: userId });
  const results = await Promise.allSettled([submitWithReward(), submitWithReward()]);
  expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
  expect(results.filter(result => result.status === "rejected")).toHaveLength(1);
  expect(await Order.countDocuments({ rewardApplied: true })).toBe(1);
  expect(await RewardToken.countDocuments({ consumed: true })).toBe(1);
});


test("redeeming points creates a personal one-time coupon even with an empty cart", async () => {
  await Settings.create({ branchId, rewardValue: 50 });
  await RewardToken.create({ user: userId });
  const coupon = await redeemPointsCoupon(userId, branchId, "personal-coupon-request", String(currencyId));
  expect(coupon).toMatchObject({ discountType: "FIXED", discountValue: 50, usageType: "SINGLE", maxUsesPerUser: 1, maxUsesGlobal: 1 });
  expect(coupon.assignedUsers?.map(String)).toEqual([String(userId)]);
  expect(await RewardToken.countDocuments({ consumed: true })).toBe(1);
  expect((await getPersonalCoupons(userId, branchId)).map(c => c.code)).toEqual([coupon.code]);
  expect((await User.findById(userId).orFail()).points).toBe(150);
  expect(await PointsTransaction.findOne({ user: userId, type: "REDEEM" })).toMatchObject({ points: -100 });
  expect(await getPersonalCoupons(new Types.ObjectId(), branchId)).toHaveLength(0);
});

test("retrying the same coupon conversion does not spend another reward", async () => {
  await Settings.create({ branchId, rewardValue: 50 });
  await RewardToken.create([{ user: userId }, { user: userId }]);
  const first = await redeemPointsCoupon(userId, branchId, "retry-coupon-request");
  const retry = await redeemPointsCoupon(userId, branchId, "retry-coupon-request");
  expect(String(retry._id)).toBe(String(first._id));
  expect(await Coupon.countDocuments()).toBe(1);
  expect(await RewardToken.countDocuments({ consumed: false })).toBe(1);
  expect((await User.findById(userId).orFail()).points).toBe(150);
  expect(await PointsTransaction.countDocuments({ type: "REDEEM" })).toBe(1);
});

test("coupon conversion preserves the reward value in the selected currency", async () => {
  await Settings.create({ branchId, rewardValue: 50 });
  await RewardToken.create({ user: userId });
  const foreign = await Currency.create({ branchId, symbol: { en: "USD" }, exchangeRate: 10, isActive: true });
  const coupon = await redeemPointsCoupon(userId, branchId, "currency-coupon-request", String(foreign._id));
  expect(coupon.discountValue).toBe(5);
  const order = await createOrder(userId, branchId, { address: "Test", lat: 0, lng: 0, paymentMethod: "CASH_ON_DELIVERY", currencyId: String(foreign._id), items: inputs(), couponCodes: [coupon.code] });
  expect(order).toMatchObject({ subtotal: 205, couponDiscount: 50, total: 155 });
});

test("saved points coupons apply at checkout once and disappear from the drawer", async () => {
  await Settings.create({ branchId, rewardValue: 50 });
  await RewardToken.create({ user: userId });
  const coupon = await redeemPointsCoupon(userId, branchId, "use-personal-coupon");
  const order = await submit(inputs(), "WALLET", [coupon.code]);
  expect(order).toMatchObject({ total: 155, couponDiscount: 50 });
  expect(await getPersonalCoupons(userId, branchId)).toHaveLength(0);
  await expect(submit(inputs(), "CASH_ON_DELIVERY", [coupon.code])).rejects.toMatchObject({ status: 409 });
  expect((await Coupon.findById(coupon._id).orFail()).usedCount).toBe(1);
});

test("personal reward coupons reject another user's checkout", async () => {
  await Settings.create({ branchId, rewardValue: 50 });
  await RewardToken.create({ user: userId });
  const coupon = await redeemPointsCoupon(userId, branchId, "private-coupon-request");
  await expect(createOrder(new Types.ObjectId(), branchId, { address: "Test", lat: 0, lng: 0, paymentMethod: "CASH_ON_DELIVERY", items: inputs(), couponCodes: [coupon.code] })).rejects.toMatchObject({ status: 403 });
});

test("failed wallet payment leaves the issued coupon in the drawer for retry", async () => {
  await Settings.create({ branchId, rewardValue: 50 });
  await RewardToken.create({ user: userId });
  const coupon = await redeemPointsCoupon(userId, branchId, "failed-payment-coupon");
  await Wallet.updateOne({ user: userId }, { balance: 0, balances: [{ currency: currencyId, amount: 0 }] });
  await expect(submit(inputs(), "WALLET", [coupon.code])).rejects.toBeDefined();
  expect(await getPersonalCoupons(userId, branchId)).toHaveLength(1);
  const retry = await submit(inputs(), "CASH_ON_DELIVERY", [coupon.code]);
  expect(retry).toMatchObject({ total: 155 });
});

test("concurrent orders cannot redeem a personal points coupon twice", async () => {
  await Settings.create({ branchId, rewardValue: 50 });
  await RewardToken.create({ user: userId });
  const coupon = await redeemPointsCoupon(userId, branchId, "concurrent-coupon-request");
  const results = await Promise.allSettled([submit(inputs(), "CASH_ON_DELIVERY", [coupon.code]), submit(inputs(), "CASH_ON_DELIVERY", [coupon.code])]);
  expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
  expect((await Coupon.findById(coupon._id).orFail()).usedCount).toBe(1);
});

test("failed coupon creation releases the points reward", async () => {
  await Settings.create({ branchId, rewardValue: 50 });
  await RewardToken.create({ user: userId });
  const create = vi.spyOn(Coupon, "create").mockRejectedValueOnce(new Error("write failed"));
  await expect(redeemPointsCoupon(userId, branchId, "failed-write-coupon-request")).rejects.toThrow("write failed");
  create.mockRestore();
  expect(await RewardToken.countDocuments({ consumed: false })).toBe(1);
  expect((await User.findById(userId).orFail()).points).toBe(250);
  expect(await PointsTransaction.countDocuments({ type: "REDEEM" })).toBe(0);
});


test("concurrent retries create one coupon and preserve the other reward token", async () => {
  await Settings.create({ branchId, rewardValue: 50 });
  await RewardToken.create([{ user: userId }, { user: userId }]);
  const results = await Promise.all([
    redeemPointsCoupon(userId, branchId, "same-concurrent-request"),
    redeemPointsCoupon(userId, branchId, "same-concurrent-request"),
  ]);
  expect(String(results[0]._id)).toBe(String(results[1]._id));
  expect(await Coupon.countDocuments()).toBe(1);
  expect(await RewardToken.countDocuments({ consumed: false })).toBe(1);
  expect((await User.findById(userId).orFail()).points).toBe(150);
  expect(await PointsTransaction.countDocuments({ type: "REDEEM" })).toBe(1);
});

test("insufficient points cannot be redeemed even with an available reward token", async () => {
  await Settings.create({ branchId, rewardValue: 50 });
  await RewardToken.create({ user: userId });
  await User.updateOne({ _id: userId }, { $set: { points: 35 } });
  await expect(redeemPointsCoupon(userId, branchId, "insufficient-points")).rejects.toMatchObject({ status: 409 });
  expect((await User.findById(userId).orFail()).points).toBe(35);
  expect(await RewardToken.countDocuments({ consumed: false })).toBe(1);
  expect(await Coupon.countDocuments()).toBe(0);
  expect(await PointsTransaction.countDocuments({ type: "REDEEM" })).toBe(0);
});

test("no available reward creates no personal coupon", async () => {
  await Settings.create({ branchId, rewardValue: 50 });
  await expect(redeemPointsCoupon(userId, branchId, "no-reward-coupon-request")).rejects.toMatchObject({ status: 409 });
  expect(await Coupon.countDocuments()).toBe(0);
});


test("fixed coupons larger than the subtotal are rejected without spending them", async () => {
  await Settings.create({ branchId, rewardValue: 800 });
  await RewardToken.create({ user: userId });
  const coupon = await redeemPointsCoupon(userId, branchId, "oversize-coupon-request");
  await expect(submit(inputs(), "WALLET", [coupon.code])).rejects.toMatchObject({ status: 400, message: "Coupon value exceeds the cart subtotal" });
  expect(await Order.countDocuments()).toBe(0);
  expect((await Coupon.findById(coupon._id).orFail()).usedCount).toBe(0);
  expect(await getPersonalCoupons(userId, branchId)).toHaveLength(1);
});

test("a fixed coupon equal to the subtotal is allowed", async () => {
  await Coupon.create({ branchId, code: "EXACT205", discountType: "FIXED", discountValue: 205, currency: currencyId });
  expect(await submit(inputs(), "CASH_ON_DELIVERY", ["EXACT205"])).toMatchObject({ subtotal: 205, total: 0, couponDiscount: 205 });
});

test("combined fixed coupons cannot exceed the merchandise subtotal", async () => {
  await Settings.create({ branchId, allowMultipleCoupons: true });
  await Coupon.create([
    { branchId, code: "FIX150", discountType: "FIXED", discountValue: 150, currency: currencyId },
    { branchId, code: "FIX100", discountType: "FIXED", discountValue: 100, currency: currencyId },
    { branchId, code: "PERCENT60A", discountType: "PERCENT", discountValue: 60 },
    { branchId, code: "PERCENT60B", discountType: "PERCENT", discountValue: 60 },
  ]);
  for (const codes of [["FIX150", "FIX100"], ["PERCENT60A", "FIX150"]]) {
    await expect(submit(inputs(), "CASH_ON_DELIVERY", codes)).rejects.toMatchObject({ status: 400, message: "Combined coupon discounts exceed the cart subtotal" });
  }
  expect(await Order.countDocuments()).toBe(0);
});

test("free delivery is separate from the merchandise discount limit", async () => {
  vi.mocked(getRouteDistanceKm).mockResolvedValue(2);
  await Settings.create({ branchId, allowMultipleCoupons: true, deliveryFreeKm: 0, deliveryRatePerKm: 500 });
  await Coupon.create([
    { branchId, code: "FULL205", discountType: "FIXED", discountValue: 205, currency: currencyId },
    { branchId, code: "FREEDELIVERY", discountType: "FIXED", discountValue: 800, freeDelivery: true },
  ]);
  const order = await submit(inputs(), "CASH_ON_DELIVERY", ["FULL205", "FREEDELIVERY"]);
  expect(order).toMatchObject({ subtotal: 205, deliveryFee: 1000, total: 0, discount: 1205, deliveryDiscount: 1000 });
});

test("fixed coupon eligibility uses converted primary currency values", async () => {
  const foreign = await Currency.create({ branchId, symbol: { en: "USD" }, exchangeRate: 10, isActive: true });
  await Coupon.create({ branchId, code: "FOREIGN21", discountType: "FIXED", discountValue: 21, currency: foreign._id });
  await expect(createOrder(userId, branchId, { address: "Test", lat: 0, lng: 0, paymentMethod: "CASH_ON_DELIVERY", currencyId: String(foreign._id), items: inputs(), couponCodes: ["FOREIGN21"] })).rejects.toMatchObject({ status: 400 });
});


test("coupon previews mark oversize fixed values disabled and reject applying their codes", async () => {
  await Coupon.create({ branchId, code: "PREVIEW800", discountType: "FIXED", discountValue: 800, currency: currencyId });
  const req = { branchId, user: { _id: userId, membershipLevel: "None" }, body: { code: "PREVIEW800", items: inputs(), subtotal: 205, deliveryFee: 0, currencyId: String(currencyId) } } as unknown as Request;
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
  const next = vi.fn();
  await listAvailableCoupons(req, res as unknown as Response, next);
  expect(next).not.toHaveBeenCalled();
  expect(res.json.mock.calls[0][0].data).toEqual(expect.arrayContaining([expect.objectContaining({ code: "PREVIEW800", discountValue: 800, discount: 800, disabled: true })]));
  await validateCoupon(req, res as unknown as Response, next);
  expect(res.status).toHaveBeenCalledWith(400);
});


test("two ten-percent coupons compound: 1000 becomes 810", async () => {
  await Settings.create({ branchId, allowMultipleCoupons: true });
  await Product.updateOne({ _id: piece._id }, { price: 500 });
  await Coupon.create([
    { branchId, code: "TENFIRST", discountType: "PERCENT", discountValue: 10 },
    { branchId, code: "TENSECOND", discountType: "PERCENT", discountValue: 10 },
  ]);
  const order = await submit([{ productId: String(piece._id), unit: "piece", quantity: 2 }], "CASH_ON_DELIVERY", ["TENFIRST", "TENSECOND"]);
  expect(order).toMatchObject({ subtotal: 1000, couponDiscount: 190, total: 810 });
});

test("large percentages compound instead of exceeding the subtotal", async () => {
  await Settings.create({ branchId, allowMultipleCoupons: true });
  await Coupon.create([
    { branchId, code: "SIXTYFIRST", discountType: "PERCENT", discountValue: 60 },
    { branchId, code: "SIXTYSECOND", discountType: "PERCENT", discountValue: 60 },
  ]);
  expect(await submit(inputs(), "CASH_ON_DELIVERY", ["SIXTYFIRST", "SIXTYSECOND"])).toMatchObject({ subtotal: 205, couponDiscount: 172.2, total: 32.8 });
});

test("percentage after a fixed coupon applies to the remaining subtotal", async () => {
  await Settings.create({ branchId, allowMultipleCoupons: true });
  await Coupon.create([
    { branchId, code: "FIXED150", discountType: "FIXED", discountValue: 150, currency: currencyId },
    { branchId, code: "LAST60", discountType: "PERCENT", discountValue: 60 },
  ]);
  expect(await submit(inputs(), "CASH_ON_DELIVERY", ["FIXED150", "LAST60"])).toMatchObject({ subtotal: 205, couponDiscount: 183, total: 22 });
});

test("coupon minimum rejects below threshold without charging and accepts the exact subtotal", async () => {
  await Coupon.create({ branchId, code: "MINIMUM", discountType: "FIXED", discountValue: 10, currency: currencyId, minimumOrderAmount: 205 });
  await expect(submit([{ productId: String(piece._id), unit: "piece", quantity: 1 }], "WALLET", ["MINIMUM"])).rejects.toMatchObject({ status: 400, message: "Order subtotal is below the coupon minimum order amount" });
  expect(await Order.countDocuments()).toBe(0);
  expect((await Wallet.findOne({ user: userId }).orFail()).balance).toBe(1000);
  expect((await Coupon.findOne({ code: "MINIMUM" }).orFail()).usedCount).toBe(0);
  expect(await submit(inputs(), "CASH_ON_DELIVERY", ["MINIMUM"])).toMatchObject({ subtotal: 205, couponDiscount: 10, total: 195 });
});

test("coupon minimum previews show the shortfall excluding delivery and validation rejects the code", async () => {
  await Coupon.create({ branchId, code: "MINPREVIEW", discountType: "FIXED", discountValue: 10, currency: currencyId, minimumOrderAmount: 300 });
  const req = { branchId, user: { _id: userId, membershipLevel: "None" }, body: { code: "MINPREVIEW", items: inputs(), subtotal: 205, deliveryFee: 1000, currencyId: String(currencyId) } } as unknown as Request;
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
  const next = vi.fn();
  await listAvailableCoupons(req, res as unknown as Response, next);
  expect(next).not.toHaveBeenCalled();
  expect(res.json.mock.calls[0][0].data).toEqual(expect.arrayContaining([expect.objectContaining({ code: "MINPREVIEW", disabled: true, amountToUnlock: 95, minimumOrderAmount: 300 })]));
  await validateCoupon(req, res as unknown as Response, next);
  expect(res.status).toHaveBeenCalledWith(400);
});


test("first-order coupon includes customers registered after it was created and rejects their next order", async () => {
  await Coupon.create({ branchId, code: "WELCOME", discountType: "FIXED", discountValue: 10, currency: currencyId, firstOrderOnly: true, usageType: "MULTIPLE" });
  const newcomer = await User.create({ name: "New buyer", email: "future@test.com", role: "customer", branchIds: [branchId] });
  const payload = { address: "Test", lat: 0, lng: 0, paymentMethod: "CASH_ON_DELIVERY" as const, items: inputs(), couponCodes: ["WELCOME"] };
  expect(await createOrder(newcomer._id, branchId, payload)).toMatchObject({ couponDiscount: 10, total: 195 });
  await expect(createOrder(newcomer._id, branchId, payload)).rejects.toMatchObject({ status: 400, message: "Coupon is only available for your first order" });
  expect(await Order.countDocuments({ user: newcomer._id })).toBe(1);
});

test.each(["PENDING", "PROCESSING", "SHIPPING", "DELIVERED"])("first-order coupon excludes customers with a previous %s order in another branch", async status => {
  await Coupon.create({ branchId, code: "FIRST", discountType: "PERCENT", discountValue: 10, firstOrderOnly: true });
  await Order.create({ user: userId, branchId: new Types.ObjectId(), status, paymentMethod: "CASH_ON_DELIVERY", paymentStatus: "PENDING", subtotal: 100, deliveryFee: 0, deliveryDistanceKm: 0, total: 100, address: "Test", items: [{ product: piece._id, quantity: 1, price: 100 }] });
  const req = { branchId, user: { _id: userId }, body: { code: "FIRST", items: inputs(), subtotal: 205, currencyId: String(currencyId) } } as unknown as Request;
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
  const next = vi.fn();
  await listAvailableCoupons(req, res as unknown as Response, next);
  expect(res.json.mock.calls[0][0].data).toEqual([]);
  await validateCoupon(req, res as unknown as Response, next);
  expect(res.status).toHaveBeenCalledWith(400);
  await expect(submit(inputs(), "WALLET", ["FIRST"])).rejects.toMatchObject({ status: 400, message: "Coupon is only available for your first order" });
  expect((await Wallet.findOne({ user: userId }).orFail()).balance).toBe(1000);
  expect(next).not.toHaveBeenCalled();
});


test.each([8, 9, 10])("order-ten coupons check previous count %i before creating the checkout order", async count => {
  await Order.insertMany(Array.from({ length: count }, () => ({ user: userId, branchId: new Types.ObjectId(), status: "DELIVERED", paymentMethod: "CASH_ON_DELIVERY", paymentStatus: "CONFIRMED", subtotal: 100, deliveryFee: 0, deliveryDistanceKm: 0, total: 100, address: "Test", items: [{ product: piece._id, quantity: 1, price: 100 }] })));
  await Coupon.create([
    { branchId, code: "TENTH", discountType: "FIXED", discountValue: 10, currency: currencyId, orderNumber: 10 },
    { branchId, code: "TENTHDELIVERY", discountType: "FIXED", discountValue: 0, freeDelivery: true, orderNumber: 10 },
  ]);
  const req = { branchId, user: { _id: userId }, body: { code: "TENTH", items: inputs(), subtotal: 205, currencyId: String(currencyId) } } as unknown as Request;
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
  const next = vi.fn();
  await listAvailableCoupons(req, res as unknown as Response, next);
  const offers = res.json.mock.calls[0][0].data;
  expect(offers.map((offer: any) => offer.code).sort()).toEqual(count === 9 ? ["TENTH", "TENTHDELIVERY"] : []);
  await validateCoupon(req, res as unknown as Response, next);
  if (count === 9) {
    expect(res.status).not.toHaveBeenCalledWith(400);
    await Settings.create({ branchId, deliveryFreeKm: 0, deliveryRatePerKm: 5, allowMultipleCoupons: true });
    vi.mocked(getRouteDistanceKm).mockResolvedValue(2);
    expect(await submit(inputs(), "CASH_ON_DELIVERY", ["TENTH", "TENTHDELIVERY"])).toMatchObject({ total: 195, deliveryDiscount: 10 });
    await expect(submit(inputs(), "WALLET", ["TENTH"])).rejects.toMatchObject({ status: 400, message: "Coupon is only available for order number 10" });
  } else {
    expect(res.status).toHaveBeenCalledWith(400);
    await expect(submit(inputs(), "WALLET", ["TENTH"])).rejects.toMatchObject({ status: 400, message: "Coupon is only available for order number 10" });
  }
  expect(next).not.toHaveBeenCalled();
});

test("explicit order-one coupon works with zero existing orders and disabling it removes the condition", async () => {
  const coupon = await Coupon.create({ branchId, code: "ORDERONE", discountType: "PERCENT", discountValue: 10, orderNumber: 1, usageType: "MULTIPLE", firstOrderOnly: true });
  expect(await submit(inputs(), "CASH_ON_DELIVERY", [coupon.code])).toMatchObject({ couponDiscount: 20.5 });
  await Order.updateMany({ user: userId }, { status: "DELIVERED" });
  await Coupon.updateOne({ _id: coupon._id }, { orderNumber: null });
  expect(await submit(inputs(), "CASH_ON_DELIVERY", [coupon.code])).toMatchObject({ couponDiscount: 20.5 });
});


test("order 16 personal coupon counts active orders and excludes cancelled orders", async () => {
  const history = [...Array(12).fill("DELIVERED"), "CANCELLED", "PENDING", "PROCESSING", "SHIPPING"];
  await Order.insertMany(history.map(status => ({ user: userId, branchId, status, paymentMethod: "CASH_ON_DELIVERY", paymentStatus: "PENDING", subtotal: 100, deliveryFee: 0, deliveryDistanceKm: 0, total: 100, address: "Test", items: [{ product: piece._id, quantity: 1, price: 100 }] })));
  await Coupon.create({ branchId, code: "OMAR16", discountType: "PERCENT", discountValue: 10, orderNumber: 16, assignedUsers: [userId], restricted: false, usageType: "SINGLE" });
  const req = { branchId, user: { _id: userId }, body: { code: "OMAR16", items: inputs(), subtotal: 205, currencyId: String(currencyId) } } as unknown as Request;
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
  const next = vi.fn();
  await listAvailableCoupons(req, res as unknown as Response, next);
  expect(res.json.mock.calls[0][0].data).toEqual(expect.arrayContaining([expect.objectContaining({ code: "OMAR16", discount: 20.5, disabled: false })]));
  await validateCoupon(req, res as unknown as Response, next);
  expect(res.status).not.toHaveBeenCalledWith(400);
  expect(await submit(inputs(), "CASH_ON_DELIVERY", ["OMAR16"])).toMatchObject({ subtotal: 205, couponDiscount: 20.5, total: 184.5 });
  await expect(submit(inputs(), "CASH_ON_DELIVERY", ["OMAR16"])).rejects.toMatchObject({ status: 400, message: "Coupon is only available for order number 16" });
  expect(next).not.toHaveBeenCalled();
});


test("public first-order percentage coupon stays visible below minimum and unlocks at 2500", async () => {
  await Coupon.create({ branchId, code: "FIRST-ORDER-7.5%", discountType: "PERCENT", discountValue: 7.5, orderNumber: 1, minimumOrderAmount: 2500, restricted: false, usageType: "SINGLE" });
  for (const subtotal of [600, 2500]) {
    const req = { branchId, user: { _id: userId }, body: { items: inputs(), subtotal, currencyId: String(currencyId) } } as unknown as Request;
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
    const next = vi.fn();
    await listAvailableCoupons(req, res as unknown as Response, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.json.mock.calls[0][0].data).toEqual(expect.arrayContaining([expect.objectContaining({ code: "FIRST-ORDER-7.5%", discountValue: 7.5, disabled: subtotal < 2500, amountToUnlock: Math.max(0, 2500 - subtotal) })]));
  }
  await Product.updateOne({ _id: piece._id }, { price: 2500 });
  expect(await submit([{ productId: String(piece._id), unit: "piece", quantity: 1 }], "CASH_ON_DELIVERY", ["FIRST-ORDER-7.5%"])).toMatchObject({ subtotal: 2500, couponDiscount: 187.5, total: 2312.5 });
});


test("cancelled orders restore order-number eligibility", async () => {
  await Coupon.create({ branchId, code: "RETRYFIRST", discountType: "PERCENT", discountValue: 10, orderNumber: 1, usageType: "MULTIPLE" });
  await submit(inputs(), "CASH_ON_DELIVERY", ["RETRYFIRST"]);
  await Order.updateMany({ user: userId }, { status: "CANCELLED" });
  expect(await submit(inputs(), "CASH_ON_DELIVERY", ["RETRYFIRST"])).toMatchObject({ couponDiscount: 20.5 });
});

test("concurrent first-order checkouts create and charge only one order", async () => {
  await Coupon.create({ branchId, code: "FIRSTCONCURRENT", discountType: "PERCENT", discountValue: 10, orderNumber: 1, usageType: "MULTIPLE" });
  const results = await Promise.allSettled([
    submit(inputs(), "WALLET", ["FIRSTCONCURRENT"]),
    submit(inputs(), "WALLET", ["FIRSTCONCURRENT"]),
  ]);
  expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
  expect(results.filter(result => result.status === "rejected")).toHaveLength(1);
  expect(await Order.countDocuments({ user: userId })).toBe(1);
  expect((await Wallet.findOne({ user: userId }).orFail()).balance).toBe(815.5);
});

test("failed checkout releases its lock for retry", async () => {
  await expect(submit([{ productId: String(piece._id), unit: "piece", quantity: 0 }])).rejects.toBeDefined();
  expect(await submit()).toMatchObject({ subtotal: 205 });
});


test("cancellation window defaults to 120 seconds for existing branch settings", async () => {
  await Settings.collection.insertOne({ branchId: new Types.ObjectId(branchId) });
  const startedAt = Date.now();
  await submit();
  const order = await Order.findOne({ user: userId }).orFail();
  expect(order.cancellationUntil!.getTime()).toBeGreaterThanOrEqual(startedAt + 120000);
  expect(order.cancellationUntil!.getTime()).toBeLessThanOrEqual(Date.now() + 120000);
});

test("saved cancellation seconds apply to new orders in the selected branch only", async () => {
  const otherBranchId = String(new Types.ObjectId());
  await updateSettings(otherBranchId, { orderCancellationWindowSeconds: 75 });
  await updateSettings(branchId, { orderCancellationWindowSeconds: 30 });
  expect((await getSettings(branchId)).orderCancellationWindowSeconds).toBe(30);
  const startedAt = Date.now();
  await submit();
  const first = await Order.findOne({ user: userId }).orFail();
  const deadline = first.cancellationUntil!.getTime();
  expect(deadline).toBeGreaterThanOrEqual(startedAt + 30000);
  expect(deadline).toBeLessThanOrEqual(Date.now() + 30000);
  await updateSettings(branchId, { orderCancellationWindowSeconds: 0 });
  await submit();
  const orders = await Order.find({ user: userId }).sort({ createdAt: 1 });
  expect(orders[0].cancellationUntil!.getTime()).toBe(deadline);
  expect(orders[1].cancellationUntil!.getTime()).toBeLessThanOrEqual(Date.now());
  expect(await Order.countDocuments({ user: userId, ...staffOrderFilter() })).toBe(1);
  expect((await getSettings(otherBranchId)).orderCancellationWindowSeconds).toBe(75);
});

test("stale delivery quotes are rejected before charging the wallet", async () => {
  vi.mocked(getRouteDistanceKm).mockResolvedValue(4.2);
  await updateSettings(branchId, { deliveryRanges: [{ upToKm: 3, price: 15 }, { upToKm: null, price: 5 }] });
  await expect(createOrder(userId, branchId, { address: "Test", lat: 0, lng: 0, paymentMethod: "WALLET", items: inputs(), expectedDeliveryFee: 15 })).rejects.toMatchObject({ status: 409, code: "DELIVERY_PRICE_CHANGED" });
  expect(await Order.countDocuments()).toBe(0);
  expect((await Wallet.findOne({ user: userId }).orFail()).balance).toBe(1000);
});

test("admin settings API persists range prices and customer estimates and orders use those database values", async () => {
  const { default: app } = await import("../app");
  const { signAccessToken } = await import("../services/tokenService");
  const admin = await User.create({ name: "Admin", email: "pricing-admin@test.com", role: "admin", branchIds: [branchId], permissions: ["settings:view", "settings:manage"] });
  const customer = await User.findById(userId).orFail();
  const server = app.listen(0);
  await new Promise<void>(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as any).port}/api`;
  const headers = (actor: any) => ({ Authorization: `Bearer ${signAccessToken(actor)}`, "x-branch-id": branchId, "Content-Type": "application/json" });
  const deliveryRanges = [{ upToKm: 1, price: 0 }, { upToKm: 3, price: 15 }, { upToKm: null, price: 5 }];
  try {
    const current = (await getSettings(branchId)).toObject();
    const denied = await fetch(`${base}/settings`, { method: "PUT", headers: headers(customer), body: JSON.stringify({ ...current, deliveryRanges }) });
    expect(denied.status).toBe(403);
    const saved = await fetch(`${base}/settings`, { method: "PUT", headers: headers(admin), body: JSON.stringify({ ...current, deliveryRanges }) });
    expect(saved.status).toBe(200);
    expect((await saved.json() as any).data.deliveryRanges).toEqual(deliveryRanges);
    expect((await Settings.findOne({ branchId }).lean())?.deliveryRanges).toEqual(deliveryRanges);
    const loaded = await fetch(`${base}/settings`, { headers: headers(admin) });
    expect((await loaded.json() as any).data.deliveryRanges).toEqual(deliveryRanges);
    vi.mocked(getRouteDistanceKm).mockResolvedValue(4.2);
    const estimateResponse = await fetch(`${base}/orders/delivery-estimate`, { method: "POST", headers: headers(customer), body: JSON.stringify({ lat: 0, lng: 0 }) });
    expect(estimateResponse.status).toBe(200);
    const estimate = (await estimateResponse.json() as any).data;
    expect(estimate.deliveryFee).toBe(25);
    expect(estimate.deliveryPricing).toMatchObject({ baseFee: 15, additionalKm: 2, ratePerKm: 5, fee: 25 });
    const placed = await fetch(`${base}/orders`, { method: "POST", headers: headers(customer), body: JSON.stringify({ address: "Test address", lat: 0, lng: 0, paymentMethod: "CASH_ON_DELIVERY", items: inputs(), expectedDeliveryFee: 25 }) });
    expect(placed.status).toBe(201);
    const created = (await placed.json() as any).data;
    expect(created.deliveryFee).toBe(25);
    expect(created.deliveryPricing).toEqual(estimate.deliveryPricing);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}, 20000);
