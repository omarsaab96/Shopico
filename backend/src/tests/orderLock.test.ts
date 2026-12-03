import { authorize } from "../middleware/auth";
import { cancelCustomerOrder } from "../services/orderCancellationService";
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
  await mongoose.connect(mongo.getUri(), { dbName: "refund_standalone_tests" });
  const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
  expect(hello.setName).toBeUndefined();
  await Promise.all([Wallet.init(), Order.init(), User.init()]);
}, 120000);

afterAll(async () => { await mongoose.disconnect(); if (mongo) await mongo.stop(); });
beforeEach(async () => {
  vi.restoreAllMocks();
  await Promise.all([Order.deleteMany({}), Wallet.deleteMany({}), WalletTransaction.deleteMany({}), AuditLog.deleteMany({}), Currency.deleteMany({}), User.deleteMany({})]);
  vi.spyOn(mongoose.connection, "transaction").mockImplementation(() => { throw new Error("Transactions must not be used on standalone MongoDB"); });
  branchId = new Types.ObjectId().toString();
  const primary = await Currency.create({ branchId, symbol: { en: "SYP" }, exchangeRate: 1, isPrimary: true, isActive: true });
  primaryId = primary._id;
  const user = await User.create({ name: "Customer", email: "refund-test@example.com", role: "customer", branchIds: [branchId] });
  userId = user._id;
  await Wallet.create({ user: userId, balance: 50, balances: [{ currency: primaryId, amount: 50 }] });
  order = await Order.create({ user: userId, branchId, currency: primaryId, currencyExchangeRate: 1, deliveryDiscount: 0, status: "PENDING", paymentMethod: "WALLET", paymentStatus: "CONFIRMED", subtotal: 100, deliveryFee: 10, deliveryDistanceKm: 1, discount: 0, total: 110, address: "Test address", items: [{ product: new Types.ObjectId(), quantity: 2, price: 25 }, { product: new Types.ObjectId(), quantity: 1, price: 50 }] });
});

async function request(itemIndex = 0, quantity = 1) {
  const preview = await previewOrderItemRefund(order._id.toString(), branchId, itemIndex, quantity);
  return { itemIndex, quantity, requestId: randomUUID(), expectedRefundedQuantity: preview.expectedRefundedQuantity, expectedTotal: preview.expectedTotal, expectedPaymentStatus: preview.expectedPaymentStatus, expectedAmount: preview.amount, expectedWalletAmount: preview.walletAmount, expectedCancelOrder: preview.cancelOrder };
}
const apply = (payload: Awaited<ReturnType<typeof request>>) => refundOrderItem(order._id.toString(), branchId, actorId, payload);
const freshOrder = () => Order.findById(order._id).orFail();
const freshWallet = () => Wallet.findOne({ user: userId }).orFail();

test("locked orders reject saves and refunds without changing the wallet", async () => {
  order.isLocked = true;
  order.$locals.changingOrderLock = true;
  await order.save();
  const locked = await freshOrder();
  locked.notes = "Changed";
  await expect(locked.save()).rejects.toMatchObject({ status: 409, code: "ORDER_LOCKED" });
  await expect(apply(await request())).rejects.toMatchObject({ status: 409 });
  expect((await freshWallet()).balance).toBe(50);
  expect((await freshOrder()).total).toBe(110);
});

test("locking invalidates an older editor and unlocking restores edits", async () => {
  const stale = await freshOrder();
  order.isLocked = true;
  order.$locals.changingOrderLock = true;
  await order.save();
  stale.notes = "Stale edit";
  await expect(stale.save()).rejects.toMatchObject({ status: 409 });
  const locked = await freshOrder();
  locked.isLocked = false;
  locked.$locals.changingOrderLock = true;
  await locked.save();
  await expect(stale.save()).rejects.toMatchObject({ name: "VersionError" });
  const unlocked = await freshOrder();
  unlocked.notes = "Allowed edit";
  await unlocked.save();
  expect((await freshOrder()).notes).toBe("Allowed edit");
});

test("customers cannot cancel a locked order", async () => {
  order.cancellationUntil = new Date(Date.now() + 120000);
  order.isLocked = true;
  order.$locals.changingOrderLock = true;
  await order.save();
  await expect(cancelCustomerOrder(String(order._id), userId)).rejects.toMatchObject({ status: 409 });
  expect((await freshOrder()).status).toBe("PENDING");
});

test("only admin can access the lock endpoint authorization", () => {
  for (const role of ["manager", "staff", "driver", "customer"]) {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    const next = vi.fn();
    authorize("admin")({ user: { role } } as any, res as any, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  }
  const next = vi.fn();
  authorize("admin")({ user: { role: "admin" } } as any, {} as any, next);
  expect(next).toHaveBeenCalledOnce();
});
