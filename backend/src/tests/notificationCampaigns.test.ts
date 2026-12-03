import { Category } from "../models/Category";
import { audienceSchema, campaignActionSchema } from "../notifications/campaigns";
import { randomUUID } from "crypto";
import { NotificationCampaign } from "../models/NotificationCampaign";
import { campaignRecipients, campaignSchema, queueCampaign, drainNotificationCampaigns } from "../notifications/campaigns";
import { Cart } from "../models/Cart";
import { Product } from "../models/Product";
import { existsSync } from "fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import jwt from "jsonwebtoken";
import app from "../app";
import { env } from "../config/env";
import { User } from "../models/User";
import { Order } from "../models/Order";
import { TopUpRequest } from "../models/TopUpRequest";
import { WalletTransaction } from "../models/WalletTransaction";
import { Announcement } from "../models/Announcement";
import { Notification, NotificationDevice, NotificationPreferences, NotificationPush } from "../models/Notification";
import { activateNotifications, drainNotificationOutboxes, deliverNotificationPushes } from "../notifications/worker";
import { dispatchEvent } from "../notifications/service";
import { sourceEvents } from "../notifications/outbox";
import { RewardToken } from "../models/RewardToken";
import { Settings } from "../models/Settings";
import { assignDriverToOrder, updateOrderStatus, updateOrderStatusAsDriver, updateOrderDetails } from "../services/orderService";
import { signAccessToken } from "../services/tokenService";

let mongo: MongoMemoryServer;
let server: ReturnType<typeof app.listen>;
let base: string;
let customer: any, driver: any, staff: any, outsider: any;
let branch: Types.ObjectId;
const realFetch = globalThis.fetch;
const token = (user: any) => jwt.sign({ sub: String(user._id) }, env.jwtSecret, { expiresIn: "1h" });
const api = (user: any, path: string, options: RequestInit = {}) => realFetch(`${base}/api${path}`, { ...options, headers: { Authorization: `Bearer ${token(user)}`, "Content-Type": "application/json", "x-branch-id": String(branch), ...options.headers } });
beforeAll(async () => {
  const installed = `${process.env.ProgramFiles || "C:/Program Files"}/MongoDB/Server/8.0/bin/mongod.exe`;
  const systemBinary = process.env.MONGOMS_SYSTEM_BINARY || (process.platform === "win32" && existsSync(installed) ? installed : undefined);
  mongo = await MongoMemoryServer.create({ binary: { systemBinary, version: "8.0.17" } });
  await mongoose.connect(mongo.getUri());
  await Promise.all([Notification.init(), NotificationDevice.init(), NotificationPreferences.init(), NotificationPush.init(), NotificationCampaign.init(), User.init()]);
  server = app.listen(0);
  await new Promise<void>(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
}, 120000);
afterAll(async () => { server?.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); await mongoose.disconnect(); await mongo?.stop(); });
beforeEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(Object.values(mongoose.models).map(Model => Model.deleteMany({})));
  await activateNotifications();
  branch = new Types.ObjectId();
  [customer, driver, staff, outsider] = await User.create([
    { name: "Customer", email: "customer@test.com", role: "customer", branchIds: [branch] },
    { name: "Driver", email: "driver@test.com", role: "driver", branchIds: [branch] },
    { name: "Staff", email: "staff@test.com", role: "staff", branchIds: [branch], permissions: ["orders:view", "wallet:topups:view"] },
    { name: "Other branch", email: "other@test.com", role: "staff", branchIds: [new Types.ObjectId()], permissions: ["orders:view"] },
  ]);
});


const payload = (audience: any = { kind: "ALL" }, expectedCount = 1) => campaignSchema.parse({
  requestId: randomUUID(), audience, expectedCount, title: { en: "Cart reminder" }, body: { en: "Your items are waiting" },
});

test("campaigns create only inbox notifications and push jobs, never a home-screen announcement", async () => {
  await NotificationDevice.create({ user: customer._id, token: "ExpoPushToken[campaign-device]" });
  await queueCampaign(String(branch), staff._id, payload());
  expect(await Notification.countDocuments({ type: "CAMPAIGN" })).toBe(0);
  await drainNotificationOutboxes();
  expect(await Announcement.countDocuments()).toBe(0);
  const item = await Notification.findOne({ user: customer._id, type: "CAMPAIGN" }).orFail();
  expect(item.title).toMatchObject({ en: "Cart reminder", ar: "Cart reminder" });
  expect(item.data.screen).toBe("notifications");
  expect(await NotificationPush.countDocuments({ notification: item._id })).toBe(1);
  expect((await NotificationCampaign.findOne())?.status).toBe("COMPLETED");
});

test("specific customers, branch audience and membership levels are scoped correctly", async () => {
  const gold = await User.create({ name: "Gold", email: "gold@test.com", role: "customer", branchIds: [branch], membershipLevel: "Gold" });
  const other = await User.create({ name: "Other", email: "other-customer@test.com", role: "customer", branchIds: [new Types.ObjectId()], membershipLevel: "Gold" });
  expect((await campaignRecipients(String(branch), { kind: "ALL" })).map(String)).toEqual(expect.arrayContaining([String(customer._id), String(gold._id)]));
  expect((await campaignRecipients(String(branch), { kind: "MEMBERSHIP", level: "Gold" })).map(String)).toEqual([String(gold._id)]);
  expect((await campaignRecipients(String(branch), { kind: "USER", userId: String(customer._id) })).map(String)).toEqual([String(customer._id)]);
  expect(await campaignRecipients(String(branch), { kind: "USER", userId: String(other._id) })).toHaveLength(0);
});

test("cart targeting requires items from the selected branch and excludes empty carts", async () => {
  const [local, remote] = await Product.create([
    { branchId: branch, name: "Local", barcode: "local", price: 10 },
    { branchId: new Types.ObjectId(), name: "Remote", barcode: "remote", price: 10 },
  ]);
  const [remoteUser, emptyUser] = await User.create([
    { name: "Remote cart", email: "remote-cart@test.com", role: "customer", branchIds: [branch] },
    { name: "Empty cart", email: "empty-cart@test.com", role: "customer", branchIds: [branch] },
  ]);
  await Cart.create([
    { user: customer._id, items: [{ product: local._id, quantity: 1, priceSnapshot: 10 }] },
    { user: remoteUser._id, items: [{ product: remote._id, quantity: 1, priceSnapshot: 10 }] },
    { user: emptyUser._id, items: [] },
  ]);
  expect((await campaignRecipients(String(branch), { kind: "CART" })).map(String)).toEqual([String(customer._id)]);
});

test("promotion and push preferences prevent campaign pushes while preserving inbox entries", async () => {
  await NotificationDevice.create({ user: customer._id, token: "ExpoPushToken[no-promotions]" });
  await NotificationPreferences.create({ user: customer._id, pushEnabled: true, promotionsEnabled: false });
  await queueCampaign(String(branch), staff._id, payload());
  await drainNotificationCampaigns();
  expect(await Notification.countDocuments({ type: "CAMPAIGN" })).toBe(1);
  expect(await NotificationPush.countDocuments()).toBe(0);
});

test("send retries and worker replay do not duplicate messages or push jobs", async () => {
  await NotificationDevice.create({ user: customer._id, token: "ExpoPushToken[idempotent-campaign]" });
  const value = payload();
  await Promise.all([queueCampaign(String(branch), staff._id, value), queueCampaign(String(branch), staff._id, value)]);
  expect(await NotificationCampaign.countDocuments()).toBe(1);
  await drainNotificationCampaigns();
  await NotificationCampaign.updateMany({}, { status: "QUEUED", processedCount: 0 });
  await drainNotificationCampaigns();
  expect(await Notification.countDocuments({ type: "CAMPAIGN" })).toBe(1);
  expect(await NotificationPush.countDocuments()).toBe(1);
  await expect(queueCampaign(String(branch), staff._id, { ...value, body: { en: "Changed", ar: "Changed" } })).rejects.toMatchObject({ status: 409 });
});

test("partial failures retry from the durable queue and do not lose a notification", async () => {
  await NotificationDevice.create({ user: customer._id, token: "ExpoPushToken[retry-campaign]" });
  await queueCampaign(String(branch), staff._id, payload());
  vi.spyOn(NotificationPush, "updateOne").mockRejectedValueOnce(new Error("Temporary failure"));
  await expect(drainNotificationCampaigns()).rejects.toThrow("Temporary failure");
  expect((await NotificationCampaign.findOne())?.processedCount).toBe(0);
  await drainNotificationCampaigns();
  expect(await Notification.countDocuments({ type: "CAMPAIGN" })).toBe(1);
  expect(await NotificationPush.countDocuments()).toBe(1);
});

test("audience changes require review and queued audiences do not include later customers", async () => {
  await expect(queueCampaign(String(branch), staff._id, payload({ kind: "ALL" }, 2))).rejects.toMatchObject({ status: 409 });
  expect(await NotificationCampaign.countDocuments()).toBe(0);
  await queueCampaign(String(branch), staff._id, payload());
  const later = await User.create({ name: "Later", email: "later@test.com", role: "customer", branchIds: [branch] });
  await drainNotificationCampaigns();
  expect(await Notification.countDocuments({ user: later._id })).toBe(0);
});

test("admins and permitted managers can send; history does not expose recipient lists", async () => {
  const admin = await User.create({ name: "Admin", email: "admin-campaign@test.com", role: "admin", branchIds: [branch] });
  const manager = await User.create({ name: "Manager", email: "manager-campaign@test.com", role: "manager", branchIds: [branch] });
  for (const actor of [customer, driver, staff, manager]) {
    const denied = await api(actor, "/notification-campaigns/preview", { method: "POST", body: JSON.stringify({ audience: { kind: "ALL" } }) });
    expect(denied.status).toBe(403);
    expect((await api(actor, "/notification-campaigns")).status).toBe(403);
    expect((await api(actor, "/notification-campaigns", { method: "POST", body: JSON.stringify(payload()) })).status).toBe(403);
  }
  await User.updateOne({ _id: manager._id }, { $addToSet: { permissions: "notifications:send" } });
  expect((await api(manager, "/notification-campaigns/preview", { method: "POST", body: JSON.stringify({ audience: { kind: "ALL" } }) })).status).toBe(200);
  expect((await api(manager, "/notification-campaigns", { method: "POST", body: JSON.stringify(payload()) })).status).toBe(202);
  await NotificationCampaign.deleteMany({});
  const preview = await api(admin, "/notification-campaigns/preview", { method: "POST", body: JSON.stringify({ audience: { kind: "ALL" } }) });
  expect((await preview.json() as any).data.count).toBe(1);
  const value = payload();
  const sent = await api(admin, "/notification-campaigns", { method: "POST", body: JSON.stringify(value) });
  expect(sent.status).toBe(202);
  const retry = await api(admin, "/notification-campaigns", { method: "POST", body: JSON.stringify(value) });
  expect(retry.status).toBe(202);
  const history = (await (await api(admin, "/notification-campaigns")).json() as any).data;
  expect(history).toHaveLength(1);
  expect(history[0].recipients).toBeUndefined();
  expect(history[0].payloadHash).toBeUndefined();
  const search = await api(admin, "/notification-campaigns/customers?q=Customer");
  expect((await search.json() as any).data.map((user: any) => user._id)).toEqual([String(customer._id)]);
});

test("campaign pushes are skipped when preferences change after they were queued", async () => {
  await NotificationDevice.create({ user: customer._id, token: "ExpoPushToken[changed-preference]" });
  await queueCampaign(String(branch), staff._id, payload());
  await drainNotificationCampaigns();
  expect(await NotificationPush.countDocuments({ status: "PENDING" })).toBe(1);
  await NotificationPreferences.create({ user: customer._id, pushEnabled: true, promotionsEnabled: false });
  const send = vi.spyOn(globalThis, "fetch");
  await deliverNotificationPushes();
  expect(send).not.toHaveBeenCalled();
  expect(await NotificationPush.countDocuments({ status: "DONE" })).toBe(1);
});

test("tap actions are persisted and delivered with the notification for both app pages and catalog items", async () => {
  const product = await Product.create({ branchId: branch, name: "Destination product", barcode: "destination-product", price: 10 });
  const category = await Category.create({ branchId: branch, name: "Destination category" });
  for (const action of [{ kind: "PAGE", page: "cart" }, { kind: "PRODUCT", id: String(product._id) }, { kind: "CATEGORY", id: String(category._id) }]) {
    const value = campaignSchema.parse({ ...payload(), action });
    await queueCampaign(String(branch), staff._id, value);
    const campaign = await NotificationCampaign.findOne({ requestId: value.requestId }).orFail();
    expect(campaign.action).toEqual(action);
    await drainNotificationCampaigns();
    const notification = await Notification.findOne({ key: `campaign:${campaign._id}` }).orFail();
    expect(notification.data.action).toEqual(action);
    expect(notification.data.branchId).toBe(String(branch));
  }
});

test("catalog tap actions reject missing or other-branch destinations", async () => {
  const product = await Product.create({ branchId: new Types.ObjectId(), name: "Remote", barcode: "remote-target", price: 10 });
  const category = await Category.create({ branchId: new Types.ObjectId(), name: "Remote" });
  for (const action of [{ kind: "PRODUCT", id: String(product._id) }, { kind: "CATEGORY", id: String(category._id) }, { kind: "PRODUCT", id: String(new Types.ObjectId()) }]) {
    await expect(queueCampaign(String(branch), staff._id, campaignSchema.parse({ ...payload(), action }))).rejects.toMatchObject({ status: 400 });
  }
  expect(await NotificationCampaign.countDocuments()).toBe(0);
});

test("tap action changes cannot reuse a previous send request", async () => {
  const value = payload();
  await queueCampaign(String(branch), staff._id, value);
  await expect(queueCampaign(String(branch), staff._id, campaignSchema.parse({ ...value, action: { kind: "PAGE", page: "wallet" } }))).rejects.toMatchObject({ status: 409 });
});

test("tap action validation accepts only app destinations and valid catalog IDs", () => {
  for (const action of [{ kind: "PAGE", page: "javascript:alert(1)" }, { kind: "PAGE", page: "/admin" }, { kind: "PRODUCT", id: "../wallet" }, { kind: "CATEGORY", id: "" }, { kind: "URL", url: "https://example.com" }]) {
    expect(campaignActionSchema.safeParse(action).success).toBe(false);
  }
  expect(payload().action).toEqual({ kind: "PAGE", page: "notifications" });
});

test("destination search includes only matching products in the selected branch", async () => {
  const admin = await User.create({ name: "Admin", email: "destinations-admin@test.com", role: "admin", branchIds: [branch] });
  const local = await Product.create({ branchId: branch, name: "Apples", barcode: "local-target", price: 10 });
  await Product.create({ branchId: new Types.ObjectId(), name: "Apples", barcode: "other-target", price: 10 });
  const response = await api(admin, "/notification-campaigns/destinations?kind=PRODUCT&q=Apples");
  expect(response.status).toBe(200);
  expect((await response.json() as any).data.map((item: any) => item._id)).toEqual([String(local._id)]);
});

test("multiple selected customers and membership levels target unique customers in this branch", async () => {
  const gold = await User.create({ name: "Gold", email: "multi-gold@test.com", role: "customer", branchIds: [branch], membershipLevel: "Gold" });
  await User.updateOne({ _id: customer._id }, { membershipLevel: "Silver" });
  const other = await User.create({ name: "Other", email: "multi-remote@test.com", role: "customer", branchIds: [new Types.ObjectId()], membershipLevel: "Gold" });
  const selected = audienceSchema.parse({ kind: "USERS", userIds: [String(customer._id), String(gold._id), String(customer._id), String(other._id)] });
  const ids = (await campaignRecipients(String(branch), selected)).map(String);
  expect(ids).toHaveLength(2);
  expect(ids).toEqual(expect.arrayContaining([String(customer._id), String(gold._id)]));
  const levels = audienceSchema.parse({ kind: "LEVELS", levels: ["Gold", "Silver", "Gold"] });
  expect((await campaignRecipients(String(branch), levels)).map(String)).toEqual(ids);
  await queueCampaign(String(branch), staff._id, payload(levels, 2));
  await drainNotificationCampaigns();
  expect(await Notification.countDocuments({ type: "CAMPAIGN" })).toBe(2);
});
test("multiple-choice audiences reject empty selections and invalid levels", () => {
  for (const audience of [{ kind: "USERS", userIds: [] }, { kind: "USERS", userIds: ["invalid"] }, { kind: "LEVELS", levels: [] }, { kind: "LEVELS", levels: ["VIP"] }]) {
    expect(audienceSchema.safeParse(audience).success).toBe(false);
  }
});
test("customer selector pagination can reach customers beyond the first page", async () => {
  const admin = await User.create({ name: "Admin", email: "paged-admin@test.com", role: "admin", branchIds: [branch] });
  await User.insertMany(Array.from({ length: 55 }, (_, index) => ({ name: `Bulk ${index}`, email: `bulk-${index}@test.com`, role: "customer", branchIds: [branch] })));
  const first = (await (await api(admin, "/notification-campaigns/customers?paged=true&q=Bulk")).json() as any).data;
  expect(first.items).toHaveLength(50);
  expect(first.nextCursor).toBeTruthy();
  const second = (await (await api(admin, `/notification-campaigns/customers?paged=true&q=Bulk&cursor=${first.nextCursor}`)).json() as any).data;
  expect(second.items).toHaveLength(5);
  expect(second.nextCursor).toBeNull();
  expect(new Set([...first.items, ...second.items].map((user: any) => user._id)).size).toBe(55);
});
