import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { existsSync } from "fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import { Order } from "../models/Order";
import { User } from "../models/User";
import { Branch } from "../models/Branch";
import { Product } from "../models/Product";
import { Currency } from "../models/Currency";
import { Wallet } from "../models/Wallet";
import { Coupon } from "../models/Coupon";
import { Settings } from "../models/Settings";
import { PointsTransaction } from "../models/PointsTransaction";
import { createOrder, estimateOrderDelivery, updateOrderStatus, assignDriverToOrder, updateOrderDetails, updateOrderDriverLocation, getOrdersForDriver } from "../services/orderService";
import { getRouteDistanceKm } from "../utils/routeDistance";
import { createOrderSchema, deliveryEstimateSchema } from "../validators/orderValidators";
import { cancelCustomerOrder } from "../services/orderCancellationService";
vi.mock("../utils/routeDistance", () => ({ getRouteDistanceKm: vi.fn(async () => 7) }));
let mongo: MongoMemoryServer;
let branch: any, user: any, product: any, currency: any, driver: any;
const input = (extra: Record<string, any> = {}) => ({ fulfillmentType: "PICKUP" as const, paymentMethod: "CASH_ON_DELIVERY" as const, items: [{ productId: String(product._id), quantity: 2 }], ...extra });
const submit = async (extra: Record<string, any> = {}) => {
  await createOrder(user._id, String(branch._id), input(extra));
  return Order.findOne({ user: user._id }).sort({ createdAt: -1 }).orFail();
};
const release = async (order: any) => { await Order.updateOne({ _id: order._id }, { $set: { cancellationUntil: new Date(0) } }); return String(order._id); };
beforeAll(async () => {
  const installed = `${process.env.ProgramFiles || "C:/Program Files"}/MongoDB/Server/8.0/bin/mongod.exe`;
  mongo = await MongoMemoryServer.create({ binary: { systemBinary: process.env.MONGOMS_SYSTEM_BINARY || (process.platform === "win32" && existsSync(installed) ? installed : undefined), version: "8.0.17" } });
  await mongoose.connect(mongo.getUri(), { dbName: "pickup_tests" });
  await Promise.all([User.init(), Order.init(), Wallet.init(), Product.init(), Coupon.init()]);
}, 120000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });
beforeEach(async () => {
  vi.mocked(getRouteDistanceKm).mockClear();
  await Promise.all(Object.values(mongoose.models).map(Model => Model.deleteMany({})));
  branch = await Branch.create({ name: "Central", address: "Main street", lat: 33.5, lng: 36.3 });
  user = await User.create({ name: "Buyer", email: "buyer@test.com", role: "customer", branchIds: [branch._id] });
  driver = await User.create({ name: "Driver", email: "driver@test.com", role: "driver", branchIds: [branch._id] });
  product = await Product.create({ name: "Chocolate", price: 100, branchId: branch._id });
  currency = await Currency.create({ branchId: branch._id, symbol: { en: "SYP" }, exchangeRate: 1, isPrimary: true, isActive: true });
  await Wallet.create({ user: user._id, balance: 1000, balances: [{ currency: currency._id, amount: 1000 }] });
  await Settings.create({ branchId: branch._id, deliveryFreeKm: 0, deliveryRatePerKm: 20, orderCancellationWindowSeconds: 120, pointsPerAmount: 100 });
});
test("pickup needs no address, ignores supplied customer locations, and never calls routing", async () => {
  const order = await submit({ addressId: String(new Types.ObjectId()), address: "Customer address", lat: 1, lng: 2, expectedDeliveryFee: 0 });
  expect(order).toMatchObject({ fulfillmentType: "PICKUP", address: "Central — Main street", lat: 33.5, lng: 36.3, deliveryFee: 0, deliveryDistanceKm: 0, total: 200, addressRef: null, driverId: null, deliveryPricing: null });
  expect(getRouteDistanceKm).not.toHaveBeenCalled();
  const estimate = await estimateOrderDelivery(user._id, String(branch._id), { fulfillmentType: "PICKUP" });
  expect(estimate).toMatchObject({ deliveryFee: 0, distanceKm: 0, deliveryPricing: null });
  expect(estimate.openingStatus).toBeDefined(); expect(getRouteDistanceKm).not.toHaveBeenCalled();
});
test("omitted fulfillment remains delivery and requires a customer location", async () => {
  expect(createOrderSchema.parse({ paymentMethod: "WALLET" }).fulfillmentType).toBe("DELIVERY");
  expect(deliveryEstimateSchema.parse({}).fulfillmentType).toBe("DELIVERY");
  await expect(submit({ fulfillmentType: undefined })).rejects.toMatchObject({ status: 400, message: "Address and location are required" });
  const order = await submit({ fulfillmentType: undefined, address: "Home", lat: 33, lng: 36 });
  expect(order?.fulfillmentType).toBe("DELIVERY"); expect(order?.deliveryFee).toBe(140); expect(order?.total).toBe(340);
  expect(getRouteDistanceKm).toHaveBeenCalledTimes(1);
});
test("pickup wallets pay only products, product coupons apply, and cancellation refunds correctly", async () => {
  await Coupon.create({ branchId: branch._id, code: "TEN", discountType: "PERCENT", discountValue: 10 });
  const order = await submit({ paymentMethod: "WALLET", couponCode: "TEN" });
  expect(order).toMatchObject({ deliveryFee: 0, discount: 20, total: 180, paymentStatus: "CONFIRMED" });
  expect((await Wallet.findOne({ user: user._id }))?.balance).toBe(820);
  await cancelCustomerOrder(String(order!._id), user._id);
  expect((await Wallet.findOne({ user: user._id }))?.balance).toBe(1000);
  expect((await Order.findById(order!._id))?.status).toBe("CANCELLED");
});
test("minimum order and quote validation still run before payment", async () => {
  await expect(submit({ expectedDeliveryFee: 99, paymentMethod: "WALLET" })).rejects.toMatchObject({ status: 409 });
  await Settings.updateOne({ branchId: branch._id }, { $set: { minimumOrderAmount: 201 } });
  await expect(submit({ paymentMethod: "WALLET" })).rejects.toMatchObject({ status: 400 });
  expect(await Order.countDocuments()).toBe(0); expect((await Wallet.findOne({ user: user._id }))?.balance).toBe(1000);
});
test("delivery-only coupons cannot consume a pickup discount or debit the wallet", async () => {
  const coupon = await Coupon.create({ branchId: branch._id, code: "FREESHIP", discountType: "FIXED", discountValue: 0, freeDelivery: true });
  await expect(submit({ paymentMethod: "WALLET", couponCode: "FREESHIP" })).rejects.toMatchObject({ status: 400, message: "Delivery coupons cannot be used for store pickup" });
  expect((await Coupon.findById(coupon._id))?.usedCount).toBe(0); expect((await Wallet.findOne({ user: user._id }))?.balance).toBe(1000);
});
test("staff prepare pickup without a driver, confirm cash when collected, and earn points once", async () => {
  const order = await submit(); const id = await release(order);
  await updateOrderStatus(id, "PROCESSING", undefined, String(branch._id));
  await expect(updateOrderStatus(id, "DELIVERED", undefined, String(branch._id))).rejects.toMatchObject({ status: 400, message: "Confirm cash received before completing pickup" });
  await updateOrderStatus(id, "DELIVERED", "CONFIRMED", String(branch._id));
  await updateOrderStatus(id, "DELIVERED", "CONFIRMED", String(branch._id));
  const saved = await Order.findById(id).orFail();
  expect(saved).toMatchObject({ status: "DELIVERED", paymentStatus: "CONFIRMED", driverId: null });
  expect(await PointsTransaction.countDocuments({ user: user._id, type: "EARN" })).toBe(1);
  expect((saved as any).notificationOutbox.find((event: any) => event.type === "ORDER_STATUS" && event.status === "DELIVERED").fulfillmentType).toBe("PICKUP");
});
test("all driver assignment paths, shipping and driver tracking reject pickup orders", async () => {
  const order = await submit(); const id = await release(order); const branchId = String(branch._id), driverId = String(driver._id);
  await expect(assignDriverToOrder(id, driverId, branchId)).rejects.toMatchObject({ status: 400 });
  await expect(updateOrderDetails(id, { driverId }, branchId)).rejects.toMatchObject({ status: 400 });
  await expect(updateOrderStatus(id, "PROCESSING", undefined, branchId, driverId)).rejects.toMatchObject({ status: 400 });
  await expect(updateOrderStatus(id, "SHIPPING", undefined, branchId)).rejects.toMatchObject({ status: 400 });
  await expect(updateOrderDriverLocation(id, driver._id, 33, 36, true)).rejects.toMatchObject({ status: 400 });
  expect(await getOrdersForDriver(driver._id)).toHaveLength(0);
  expect((await Order.findById(id))?.status).toBe("PENDING");
});
