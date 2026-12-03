import { activateNotifications, drainNotificationOutboxes } from "../notifications/worker";
import { Notification, NotificationDevice, NotificationPush, NotificationRuntime } from "../models/Notification";
import { Product } from "../models/Product";
import { previewOrderReplacement, replaceOrderItem, findReplacementProducts, type ReplacementInput } from "../services/orderReplacementService";
import { settleDriverCash, listCashSettlements } from "../services/cashSettlementService";
﻿import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { existsSync } from "fs";
import { randomUUID } from "crypto";
import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import { previewOrderItemRefund, refundOrderItem } from "../services/orderRefundService";
import { recoverPendingRefunds } from "../services/refundSettlementService";
import { Order, IOrder } from "../models/Order";
import { Wallet } from "../models/Wallet";
import { WalletTransaction } from "../models/WalletTransaction";
import { Currency } from "../models/Currency";
import { AuditLog } from "../models/AuditLog";
import { User } from "../models/User";

let mongo: MongoMemoryServer;
let order: IOrder;
let branchId: string;
let primaryId: Types.ObjectId;
let userId: Types.ObjectId;
const actorId = new Types.ObjectId();

beforeAll(async () => {
  const installed = `${process.env.ProgramFiles || "C:/Program Files"}/MongoDB/Server/8.0/bin/mongod.exe`;
  const systemBinary = process.env.MONGOMS_SYSTEM_BINARY || (process.platform === "win32" && existsSync(installed) ? installed : undefined);
  mongo = await MongoMemoryServer.create({ binary: { systemBinary, version: "8.0.17" } });
  await mongoose.connect(mongo.getUri(), { dbName: "replacement_standalone_tests" });
  const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
  expect(hello.setName).toBeUndefined();
  await Promise.all([Wallet.init(), Order.init(), User.init(), Notification.init(), NotificationPush.init(), NotificationDevice.init()]);
}, 120000);

afterAll(async () => { await mongoose.disconnect(); if (mongo) await mongo.stop(); });
beforeEach(async () => {
  vi.restoreAllMocks();
  await Promise.all([Notification.deleteMany({}), NotificationDevice.deleteMany({}), NotificationPush.deleteMany({}), NotificationRuntime.deleteMany({}), Order.deleteMany({}), Product.deleteMany({}), Wallet.deleteMany({}), WalletTransaction.deleteMany({}), AuditLog.deleteMany({}), Currency.deleteMany({}), User.deleteMany({})]);
  vi.spyOn(mongoose.connection, "transaction").mockImplementation(() => { throw new Error("Transactions must not be used on standalone MongoDB"); });
  await activateNotifications();
  branchId = new Types.ObjectId().toString();
  const primary = await Currency.create({ branchId, symbol: { en: "SYP" }, exchangeRate: 1, isPrimary: true, isActive: true });
  primaryId = primary._id;
  const user = await User.create({ name: "Customer", email: "refund-test@example.com", role: "customer", branchIds: [branchId] });
  userId = user._id;
  await Wallet.create({ user: userId, balance: 50, balances: [{ currency: primaryId, amount: 50 }] });
  order = await Order.create({ acceptReplacements: true, user: userId, branchId, currency: primaryId, currencyExchangeRate: 1, deliveryDiscount: 0, status: "PENDING", paymentMethod: "WALLET", paymentStatus: "CONFIRMED", subtotal: 100, deliveryFee: 10, deliveryDistanceKm: 1, discount: 0, total: 110, address: "Test address", items: [{ product: new Types.ObjectId(), quantity: 2, price: 25 }, { product: new Types.ObjectId(), quantity: 1, price: 50 }] });
});


async function product(price = 15, extra = {}) {
  return Product.create({ name: "Replacement", barcode: randomUUID(), branchId, price, isAvailable: true, isPublic: true, ...extra });
}
async function request(p?: Awaited<ReturnType<typeof product>>, extra: Partial<ReplacementInput> = {}) {
  const replacement = p || await product();
  const input = { itemIndex: 0, quantity: 1, productId: String(replacement._id), replacementQuantity: 1, ...extra };
  const preview = await previewOrderReplacement(String(order._id), branchId, input);
  return { ...input, requestId: randomUUID(), expectedPreview: preview.token };
}
const apply = (input: Awaited<ReturnType<typeof request>>) => replaceOrderItem(String(order._id), branchId, actorId, input);
const freshOrder = () => Order.findById(order._id).orFail();
const freshWallet = () => Wallet.findOne({ user: userId }).orFail();

test("cheaper replacement updates quantities, total, wallet, ledger and history", async () => {
  await apply(await request());
  const updated = await freshOrder();
  expect(updated.total).toBe(100);
  expect(updated.items[0].quantity).toBe(1);
  expect(updated.items[2].quantity).toBe(1);
  expect(updated.items[2].price).toBe(15);
  expect(updated.replacementBalanceDue).toBe(0);
  expect(updated.replacementWalletCredit).toBe(10);
  expect(updated.replacements[0].settlementStatus).toBe("COMPLETED");
  expect((await freshWallet()).balance).toBe(60);
  expect(await WalletTransaction.countDocuments({ source: "ORDER_ITEM_REPLACEMENT" })).toBe(1);
  expect(await AuditLog.countDocuments({ action: "ORDER_ITEM_REPLACEMENT" })).toBe(1);
  expect(mongoose.connection.transaction).not.toHaveBeenCalled();
});

test("higher replacement quantity creates a cash balance without debiting the wallet", async () => {
  await apply(await request(await product(20), { quantity: 2, replacementQuantity: 3 }));
  const updated = await freshOrder();
  expect(updated.items[0].quantity).toBe(0);
  expect(updated.items[2].quantity).toBe(3);
  expect(updated.total).toBe(120);
  expect(updated.replacementBalanceDue).toBe(10);
  expect((await freshWallet()).balance).toBe(50);
  expect(await WalletTransaction.countDocuments({})).toBe(0);
});

test("unpaid orders change payable total without creating wallet money", async () => {
  await Order.updateOne({ _id: order._id }, { $set: { paymentStatus: "PENDING", paymentMethod: "CASH_ON_DELIVERY" } });
  await apply(await request());
  expect((await freshOrder()).total).toBe(100);
  expect((await freshOrder()).replacementBalanceDue).toBe(0);
  expect((await freshWallet()).balance).toBe(50);
});

test("subsequent cheaper replacement offsets cash due before crediting a wallet", async () => {
  await apply(await request(await product(40)));
  expect((await freshOrder()).replacementBalanceDue).toBe(15);
  await apply(await request(await product(20), { itemIndex: 2 }));
  expect((await freshOrder()).replacementBalanceDue).toBe(0);
  expect((await freshWallet()).balance).toBe(55);
});

test("refund of an expensive replacement does not credit uncollected cash", async () => {
  await apply(await request(await product(40)));
  const preview = await previewOrderItemRefund(String(order._id), branchId, 2, 1);
  expect(preview.amount).toBe(40);
  expect(preview.walletAmount).toBe(25);
  await refundOrderItem(String(order._id), branchId, actorId, {
    itemIndex: 2, quantity: 1, requestId: randomUUID(), expectedTotal: preview.expectedTotal,
    expectedRefundedQuantity: preview.expectedRefundedQuantity, expectedPaymentStatus: preview.expectedPaymentStatus,
    expectedAmount: preview.amount, expectedWalletAmount: preview.walletAmount, expectedCancelOrder: preview.cancelOrder,
  });
  expect((await freshWallet()).balance).toBe(75);
  expect((await freshOrder()).replacementBalanceDue).toBe(0);
});

test("foreign wallet credit uses the saved rate, not current rate", async () => {
  const currency = await Currency.create({ branchId, symbol: { en: "USD" }, exchangeRate: 20, isPrimary: false, isActive: true });
  await Order.updateOne({ _id: order._id }, { $set: { currency: currency._id, currencyExchangeRate: 10 } });
  await apply(await request());
  const updated = await freshOrder();
  expect(updated.items[2].price).toBe(15);
  expect(updated.replacements[0].walletAmount).toBe(1);
  const wallet = await freshWallet();
  expect(wallet.balances.find(entry => String(entry.currency) === String(currency._id))?.amount).toBe(1);
});

test("keeps delivery discount and removes only the original coupon share", async () => {
  await Order.updateOne({ _id: order._id }, { $set: { discount: 20, couponDiscount: 20, deliveryDiscount: 10, total: 90 } });
  await apply(await request());
  const updated = await freshOrder();
  expect(updated.discount).toBe(17.5);
  expect(updated.couponDiscount).toBe(17.5);
  expect(updated.deliveryDiscount).toBe(10);
  expect(updated.total).toBe(82.5);
  expect((await freshWallet()).balance).toBe(57.5);
});

test("variant promotional price and unit are snapshotted", async () => {
  const p = await product(50, { unit: "g", variants: [{ attributes: { Size: "Small" }, price: 0.04, promoPrice: 0.02, isPromoted: true }] });
  await apply(await request(p, { variantId: String(p.variants[0]._id), replacementQuantity: 1000 }));
  const updated = await freshOrder();
  expect(updated.items[2]).toMatchObject({ quantity: 1000, price: 0.02, unit: "g" });
  expect(updated.total).toBe(105);
});

test("concurrent duplicate submissions apply and credit once", async () => {
  const payload = await request();
  await Promise.allSettled([apply(payload), apply(payload), apply(payload)]);
  await apply(payload);
  await recoverPendingRefunds();
  expect((await freshOrder()).replacements).toHaveLength(1);
  expect((await freshWallet()).balance).toBe(60);
  expect(await WalletTransaction.countDocuments({})).toBe(1);
});

test("different stale requests cannot replace twice", async () => {
  const first = await request();
  const results = await Promise.allSettled([apply(first), apply({ ...first, requestId: randomUUID() })]);
  expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
  expect((await freshOrder()).replacements).toHaveLength(1);
});

test("settlement recovers after interruption without duplicate credit", async () => {
  const payload = await request();
  const failure = vi.spyOn(Wallet.prototype, "save").mockRejectedValueOnce(new Error("interrupted"));
  await apply(payload);
  failure.mockRestore();
  expect((await freshOrder()).replacements[0].settlementStatus).toBe("PENDING");
  expect((await freshWallet()).balance).toBe(50);
  await recoverPendingRefunds();
  await apply(payload);
  expect((await freshWallet()).balance).toBe(60);
  expect((await freshOrder()).replacements[0].settlementStatus).toBe("COMPLETED");
  expect(await WalletTransaction.countDocuments({})).toBe(1);
});

test("stale product prices require another preview", async () => {
  const p = await product();
  const input = await request(p);
  await Product.updateOne({ _id: p._id }, { $set: { price: 30 } });
  await expect(apply(input)).rejects.toMatchObject({ status: 409 });
  expect((await freshOrder()).total).toBe(110);
});

test("consent, branch, availability, quantities and locks are enforced", async () => {
  const p = await product();
  const input = { itemIndex: 0, quantity: 1, productId: String(p._id), replacementQuantity: 1 };
  await expect(previewOrderReplacement(String(order._id), branchId, { ...input, quantity: 3 })).rejects.toMatchObject({ status: 400 });
  await expect(previewOrderReplacement(String(order._id), branchId, { ...input, replacementQuantity: 0 })).rejects.toMatchObject({ status: 400 });
  await expect(previewOrderReplacement(String(order._id), String(new Types.ObjectId()), input)).rejects.toMatchObject({ status: 404 });
  await Product.updateOne({ _id: p._id }, { $set: { isAvailable: false } });
  await expect(previewOrderReplacement(String(order._id), branchId, input)).rejects.toMatchObject({ status: 400 });
  await Product.updateOne({ _id: p._id }, { $set: { isAvailable: true } });
  await Order.updateOne({ _id: order._id }, { $set: { acceptReplacements: false } });
  await expect(previewOrderReplacement(String(order._id), branchId, input)).rejects.toMatchObject({ status: 400 });
  await Order.updateOne({ _id: order._id }, { $set: { acceptReplacements: true, isLocked: true } });
  await expect(previewOrderReplacement(String(order._id), branchId, input)).rejects.toMatchObject({ status: 409 });
});

test("product search stays within this branch and available catalog", async () => {
  await product();
  await product(20, { name: "Hidden", isAvailable: false });
  await product(20, { name: "Foreign", branchId: new Types.ObjectId() });
  const results = await findReplacementProducts(String(order._id), branchId, "Replace");
  expect(results.map(result => result.name)).toEqual(["Replacement"]);
});

test("replacement cash due on prepaid orders is included in driver settlement", async () => {
  await apply(await request(await product(40)));
  const driverId = new Types.ObjectId();
  await User.create({ _id: driverId, name: "Driver", email: "driver@example.com", role: "driver", branchIds: [branchId] });
  await Order.updateOne({ _id: order._id }, { $set: { status: "DELIVERED", driverId } });
  const outstanding = await listCashSettlements(branchId);
  expect(outstanding.orders[0].total).toBe(15);
  const result = await settleDriverCash(branchId, actorId, { driverId: String(driverId), requestId: randomUUID(), orders: [{ orderId: String(order._id), expectedTotal: 15, currencyId: String(primaryId) }] });
  expect(result.settledIds).toEqual([String(order._id)]);
  expect((await freshOrder()).replacementBalanceDue).toBe(0);
  expect((await freshOrder()).cashSettlement?.amount).toBe(15);
});

test("a failure after wallet credit cannot credit the replacement twice", async () => {
  const payload = await request();
  const failure = vi.spyOn(WalletTransaction, "updateOne").mockRejectedValueOnce(new Error("ledger interrupted"));
  await apply(payload);
  failure.mockRestore();
  expect((await freshWallet()).balance).toBe(60);
  expect((await freshOrder()).replacements[0].settlementStatus).toBe("PENDING");
  await recoverPendingRefunds();
  await apply(payload);
  expect((await freshWallet()).balance).toBe(60);
  expect(await WalletTransaction.countDocuments({})).toBe(1);
});

test("an unpaid higher price shows the added balance without double counting collectible cash", async () => {
  await Order.updateOne({ _id: order._id }, { $set: { paymentStatus: "PENDING", paymentMethod: "CASH_ON_DELIVERY" } });
  await apply(await request(await product(40)));
  const updated = await freshOrder();
  expect(updated.total).toBe(125);
  expect(updated.replacementBalanceDue).toBe(15);
  expect((await freshWallet()).balance).toBe(50);
});

test("replacement notifies customer once with item names, quantities and actual wallet credit", async () => {
  await NotificationDevice.create({ user: userId, token: "ExpoPushToken[replacement-test]", language: "ar" });
  const original = await product(25, { name: "Original apples" });
  await Order.updateOne({ _id: order._id }, { $set: { "items.0.product": original._id } });
  await apply(await request(await product(15, { name: "Replacement oranges" })));
  await drainNotificationOutboxes();
  await drainNotificationOutboxes();
  const notifications = await Notification.find({ user: userId, type: "ORDER_ITEM_REPLACED" });
  expect(notifications).toHaveLength(1);
  expect(notifications[0].body?.en).toContain("Original apples × 1");
  expect(notifications[0].body?.en).toContain("Replacement oranges × 1");
  expect(notifications[0].body?.en).toContain("10 SYP was credited to your wallet");
  expect(notifications[0].body?.ar).toContain("10 SYP");
  expect(notifications[0].data).toMatchObject({ orderId: String(order._id), screen: "order" });
  expect(await NotificationPush.countDocuments({ notification: notifications[0]._id })).toBe(1);
  expect((await freshOrder()).replacements[0].notificationSent).toBe(true);
});

test("higher priced replacement notification states cash due without claiming a wallet credit", async () => {
  await apply(await request(await product(40)));
  await drainNotificationOutboxes();
  const notification = await Notification.findOne({ user: userId, type: "ORDER_ITEM_REPLACED" }).orFail();
  expect(notification.body?.en).toContain("No money was added to your wallet");
  expect(notification.body?.en).toContain("Outstanding cash due on delivery: 15 SYP");
  expect((await freshWallet()).balance).toBe(50);
});

test("replacement notification waits for recovery before claiming a wallet credit", async () => {
  const payload = await request();
  const failure = vi.spyOn(Wallet.prototype, "save").mockRejectedValueOnce(new Error("interrupted"));
  await apply(payload);
  failure.mockRestore();
  await drainNotificationOutboxes();
  expect(await Notification.countDocuments({ user: userId, type: "ORDER_ITEM_REPLACED" })).toBe(0);
  await recoverPendingRefunds();
  await drainNotificationOutboxes();
  expect(await Notification.countDocuments({ user: userId, type: "ORDER_ITEM_REPLACED" })).toBe(1);
  expect((await freshWallet()).balance).toBe(60);
});
