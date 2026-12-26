import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { existsSync } from "fs";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import app from "../app";
import { AuditLog } from "../models/AuditLog";
import { User } from "../models/User";
import { sendPasswordResetOtp } from "../services/emailService";
vi.mock("../services/emailService", () => ({ sendPasswordResetOtp: vi.fn(), sendEmailVerificationOtp: vi.fn() }));
let mongo: MongoMemoryServer;
let server: ReturnType<typeof app.listen>;
let base: string;
const email = "reset@example.com";
const post = (path: string, body: object) => fetch(`${base}/api/auth/${path}`, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
const code = () => {
  const calls = vi.mocked(sendPasswordResetOtp).mock.calls;
  return calls[calls.length - 1][1];
};
beforeAll(async () => {
  const installed = `${process.env.ProgramFiles || "C:/Program Files"}/MongoDB/Server/8.0/bin/mongod.exe`;
  mongo = await MongoMemoryServer.create({ binary: { systemBinary: process.env.MONGOMS_SYSTEM_BINARY || (process.platform === "win32" && existsSync(installed) ? installed : undefined), version: "8.0.17" } });
  await mongoose.connect(mongo.getUri(), { dbName: "password_reset_tests" });
  await User.init();
  server = app.listen(0); await new Promise<void>(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
}, 120000);
afterAll(async () => { server?.closeAllConnections(); if (server) await new Promise<void>(resolve => server.close(() => resolve())); await mongoose.disconnect(); await mongo?.stop(); });
beforeEach(async () => {
  vi.resetAllMocks(); vi.spyOn(AuditLog, "create").mockResolvedValue({} as never); await User.deleteMany({});
  await User.create({ name: "Reset User", email, password: await bcrypt.hash("old-password", 10) });
});
test("delivers a code, resets the password, allows login and rejects reuse", async () => {
  expect((await post("forgot-password", { email: " RESET@EXAMPLE.COM " })).status).toBe(200);
  const otp = code(); expect(otp).toMatch(/^\d{6}$/);
  const stored = await User.findOne({ email }).select("+passwordResetOtpHash");
  expect(stored!.passwordResetOtpHash).not.toBe(otp);
  expect((await post("reset-password", { email, otp, password: "new-password" })).status).toBe(200);
  expect((await post("login", { email, password: "new-password" })).status).toBe(200);
  expect((await post("login", { email, password: "old-password" })).status).toBe(401);
  expect((await post("reset-password", { email, otp, password: "another-password" })).status).toBe(400);
});
test("unknown, deleted and cooldown requests have the same response", async () => {
  const first = await (await post("forgot-password", { email })).json();
  expect(await (await post("forgot-password", { email })).json()).toEqual(first);
  expect(await (await post("forgot-password", { email: "unknown@example.com" })).json()).toEqual(first);
  await User.updateOne({ email }, { $set: { deletedAt: new Date() } });
  expect(await (await post("forgot-password", { email })).json()).toEqual(first);
  expect(sendPasswordResetOtp).toHaveBeenCalledTimes(1);
});
test("rejects expired codes and locks the code after five failed attempts", async () => {
  await post("forgot-password", { email }); const otp = code();
  const wrong = otp === "123456" ? "654321" : "123456";
  for (let i = 0; i < 5; i++) expect((await post("reset-password", { email, otp: wrong, password: "new-password" })).status).toBe(400);
  expect((await post("reset-password", { email, otp, password: "new-password" })).status).toBe(400);
  await User.updateOne({ email }, { $set: { passwordResetAttempts: 0, passwordResetExpires: new Date(0) } });
  expect((await post("reset-password", { email, otp, password: "new-password" })).status).toBe(400);
});
test("failed delivery releases the cooldown for a retry", async () => {
  vi.mocked(sendPasswordResetOtp).mockRejectedValueOnce({ status: 502, message: "Delivery failed" });
  expect((await post("forgot-password", { email })).status).toBe(502);
  expect((await post("forgot-password", { email })).status).toBe(200);
  expect(sendPasswordResetOtp).toHaveBeenCalledTimes(2);
});
test("resending invalidates the previous code and concurrent resets consume it once", async () => {
  await post("forgot-password", { email });
  const previous = (await User.findOne({ email }).select("+passwordResetOtpHash"))!.passwordResetOtpHash;
  await User.updateOne({ email }, { $set: { passwordResetSentAt: new Date(0) } });
  await post("forgot-password", { email });
  expect((await User.findOne({ email }).select("+passwordResetOtpHash"))!.passwordResetOtpHash).not.toBe(previous);
  const responses = await Promise.all([1, 2].map(() => post("reset-password", { email, otp: code(), password: "new-password" })));
  expect(responses.map(r => r.status).sort()).toEqual([200, 400]);
});
