import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { existsSync } from "fs";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import jwt from "jsonwebtoken";
import app from "../app";
import { env } from "../config/env";
import { User } from "../models/User";
import { Wallet } from "../models/Wallet";
import { getMyReferralCode } from "../services/referralService";
let mongo: MongoMemoryServer;
let server: ReturnType<typeof app.listen>;
let base: string;
const registration = { name: "New friend", email: "friend@test.com", password: "test-password", phoneCountry: "SY", phone: "0944123456", confirmPhone: "+963944123456" };
const register = (extra: Record<string, unknown> = {}) => fetch(`${base}/api/auth/register`, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...registration, ...extra }),
});
beforeAll(async () => {
  const installed = `${process.env.ProgramFiles || "C:/Program Files"}/MongoDB/Server/8.0/bin/mongod.exe`;
  mongo = await MongoMemoryServer.create({ binary: { systemBinary: process.env.MONGOMS_SYSTEM_BINARY || (process.platform === "win32" && existsSync(installed) ? installed : undefined), version: "8.0.17" } });
  await mongoose.connect(mongo.getUri(), { dbName: "referral_tests" });
  await User.init();
  server = app.listen(0); await new Promise<void>(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
}, 120000);
afterAll(async () => { server?.closeAllConnections(); if (server) await new Promise<void>(resolve => server.close(() => resolve())); await mongoose.disconnect(); await mongo?.stop(); });
beforeEach(async () => { await Promise.all([User.deleteMany({}), Wallet.deleteMany({})]); });

test("registration stays optional and creates a unique invite code", async () => {
  const response = await register(); expect(response.status).toBe(201);
  const user = (await response.json()).data.user;
  expect(user.referralCode).toMatch(/^[A-F0-9]{12}$/); expect(user.referredBy).toBeUndefined();
  const second = await register({ email: "second@test.com", referralCode: "   " });
  expect(second.status).toBe(201);
  expect((await second.json()).data.user.referralCode).not.toBe(user.referralCode);
});
test("normalizes a referral and persists the relationship only on registration", async () => {
  const inviter = await User.create({ name: "Inviter", email: "inviter@test.com", role: "staff" });
  const response = await register({ referralCode: ` ${inviter.referralCode!.toLowerCase()} ` });
  expect(response.status).toBe(201);
  const data = (await response.json()).data;
  expect(data.user.referredBy).toBe(String(inviter._id));
  expect((await User.findById(data.user._id).lean())?.referredBy?.toString()).toBe(String(inviter._id));
  const edit = await fetch(`${base}/api/auth/me`, { method: "PUT", headers: { Authorization: `Bearer ${data.accessToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ name: "Changed", referredBy: null, referralCode: "ABCDEF123456" }) });
  expect(edit.status).toBe(200);
  const saved = await User.findById(data.user._id).lean();
  expect(saved?.referredBy?.toString()).toBe(String(inviter._id)); expect(saved?.referralCode).toBe(data.user.referralCode);
});
test("rejects invalid and deleted-account codes before creating a user or wallet", async () => {
  const inviter = await User.create({ name: "Deleted", email: "deleted@test.com", deletedAt: new Date() });
  for (const code of ["bad", "FFFFFFFFFFFF", inviter.referralCode]) {
    expect((await register({ referralCode: code })).status).toBe(400);
  }
  expect(await User.countDocuments({ email: registration.email })).toBe(0);
  expect(await Wallet.countDocuments()).toBe(0);
});
test("assigns one persisted code to legacy users even on concurrent requests", async () => {
  const inviter = await User.create({ name: "Legacy", email: "legacy@test.com" });
  await User.collection.updateOne({ _id: inviter._id }, { $unset: { referralCode: "" } });
  const codes = await Promise.all(Array.from({ length: 6 }, () => getMyReferralCode(String(inviter._id))));
  expect(new Set(codes).size).toBe(1);
  expect((await User.findById(inviter._id).lean())?.referralCode).toBe(codes[0]);
  expect((await register({ referralCode: codes[0] })).status).toBe(201);
});
test("invite endpoint requires authentication and returns a stable code for any role", async () => {
  expect((await fetch(`${base}/api/auth/me/referral`)).status).toBe(401);
  const user = await User.create({ name: "Driver", email: "driver@test.com", role: "driver" });
  const headers = { Authorization: `Bearer ${jwt.sign({ sub: String(user._id) }, env.jwtSecret)}` };
  for (let i = 0; i < 2; i++) {
    const response = await fetch(`${base}/api/auth/me/referral`, { headers });
    expect(response.status).toBe(200); expect((await response.json()).data.referralCode).toBe(user.referralCode);
  }
  await expect(User.create({ name: "Duplicate", email: "duplicate@test.com", referralCode: user.referralCode })).rejects.toMatchObject({ code: 11000 });
});
