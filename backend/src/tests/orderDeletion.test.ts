import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { existsSync } from "fs";
import { randomUUID } from "crypto";
import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import jwt from "jsonwebtoken";
import app from "../app";
import { env } from "../config/env";
import { Order } from "../models/Order";
import { User } from "../models/User";
import { Currency } from "../models/Currency";
import { listCashSettlements, settleDriverCash } from "../services/cashSettlementService";
import { deleteOrder, updateOrderStatus } from "../services/orderService";

let mongo: MongoMemoryServer;
let server: ReturnType<typeof app.listen>;
let base: string;
let branch: string;
let currency: any;
let customer: any;
let driver: any;
let staff: any;
const createOrder = (extra: Record<string, unknown> = {}) => Order.create({
  user: customer._id, driverId: driver._id, branchId: branch, currency: currency._id,
  items: [{ product: new Types.ObjectId(), quantity: 1, price: 100 }],
  status: "DELIVERED", paymentMethod: "CASH_ON_DELIVERY", paymentStatus: "PENDING",
  address: "Test", subtotal: 100, total: 105, deliveryFee: 5, deliveryDistanceKm: 1,
  statusHistory: [{ status: "DELIVERED", at: new Date() }], ...extra,
});
const input = (orders: any[], extra = {}) => ({
  driverId: String(driver._id), requestId: randomUUID(),
  orders: orders.map(order => ({ orderId: String(order._id), expectedTotal: order.total, currencyId: String(order.currency || currency._id) })), ...extra,
});
const request = (user: any, method = "GET", body?: unknown, selectedBranch = branch) => fetch(`${base}/api/cash-settlements`, {
  method, headers: { Authorization: `Bearer ${jwt.sign({ sub: String(user._id) }, env.jwtSecret)}`, "x-branch-id": selectedBranch, "Content-Type": "application/json" },
  body: body ? JSON.stringify(body) : undefined,
});

beforeAll(async () => {
  const installed = `${process.env.ProgramFiles || "C:/Program Files"}/MongoDB/Server/8.0/bin/mongod.exe`;
  const systemBinary = process.env.MONGOMS_SYSTEM_BINARY || (process.platform === "win32" && existsSync(installed) ? installed : undefined);
  mongo = await MongoMemoryServer.create({ binary: { systemBinary, version: "8.0.17" } });
  await mongoose.connect(mongo.getUri(), { dbName: "cash_settlement_tests" });
  const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
  expect(hello.setName).toBeUndefined();
  server = app.listen(0);
  await new Promise<void>(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
}, 120000);
afterAll(async () => {
  server?.closeAllConnections();
  if (server) await new Promise<void>(resolve => server.close(() => resolve()));
  await new Promise(resolve => setTimeout(resolve, 100));
  await mongoose.disconnect(); await mongo?.stop();
});
beforeEach(async () => {
  await Promise.all([Order.deleteMany({}), User.deleteMany({}), Currency.deleteMany({})]);
  branch = String(new Types.ObjectId());
  [customer, driver, staff] = await User.create([
    { name: "Customer", email: "customer@test.com", branchIds: [branch] },
    { name: "Driver", email: "driver@test.com", role: "driver", branchIds: [branch] },
    { name: "Cashier", email: "cashier@test.com", role: "staff", branchIds: [branch], permissions: ["cash-settlements:view", "cash-settlements:manage"] },
  ]);
  currency = await Currency.create({ branchId: branch, symbol: { en: "SYP" }, exchangeRate: 1, isPrimary: true });
});


const remove = (orderId: string, actor: any, selectedBranch = branch) => fetch(`${base}/api/orders/${orderId}`, {
  method: "DELETE", headers: { Authorization: `Bearer ${jwt.sign({ sub: String(actor._id) }, env.jwtSecret)}`, "x-branch-id": selectedBranch },
});
const admin = () => User.create({ name: "Admin", role: "admin", email: "admin@test.com", branchIds: [branch] });

test("only admin can delete, and deletion releases the driver", async () => {
  const order = await createOrder({ status: "PROCESSING" });
  await User.updateOne({ _id: driver._id }, { driverStatus: "BUSY" });
  for (const actor of [staff, customer, driver]) expect((await remove(String(order._id), actor)).status).toBe(403);
  expect((await fetch(`${base}/api/orders/${order._id}`, { method: "DELETE" })).status).toBe(401);
  expect((await remove(String(order._id), await admin())).status).toBe(200);
  expect(await Order.findById(order._id)).toBeNull();
  expect((await User.findById(driver._id))?.driverStatus).toBe("AVAILABLE");
});

test("admin cannot delete an order in another branch", async () => {
  const order = await createOrder({ branchId: new Types.ObjectId() });
  expect((await remove(String(order._id), await admin())).status).toBe(404);
  expect(await Order.findById(order._id)).not.toBeNull();
});

test("locked orders and pending refunds cannot be deleted", async () => {
  const actor = await admin();
  const locked = await createOrder({ isLocked: true });
  expect((await remove(String(locked._id), actor)).status).toBe(409);
  const pending = await createOrder({ refunds: [{ requestId: "pending", itemIndex: 0, quantity: 1, amount: 10, walletAmount: 10, disposition: "WALLET", settlementStatus: "PENDING", actor: staff._id }] });
  expect((await remove(String(pending._id), actor)).status).toBe(409);
  expect(await Order.countDocuments()).toBe(2);
});

test("concurrent locks prevent deletion and other active orders keep the driver busy", async () => {
  const order = await createOrder({ status: "PROCESSING" });
  const originalDelete = Order.deleteOne.bind(Order);
  const spy = vi.spyOn(Order, "deleteOne").mockImplementationOnce((async (filter: any) => {
    await Order.updateOne({ _id: order._id }, { $set: { isLocked: true }, $inc: { __v: 1 } });
    return originalDelete(filter);
  }) as any);
  try { await expect(deleteOrder(String(order._id), branch)).rejects.toMatchObject({ status: 409 }); }
  finally { spy.mockRestore(); }
  expect(await Order.findById(order._id)).not.toBeNull();
  const other = await createOrder({ status: "PROCESSING" });
  await deleteOrder(String(other._id), branch);
  expect((await User.findById(driver._id))?.driverStatus).toBe("BUSY");
});
