import { AuditLog } from "../models/AuditLog";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { existsSync } from "fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import jwt from "jsonwebtoken";
import app from "../app";
import { env } from "../config/env";
import { User } from "../models/User";
import { Product } from "../models/Product";
import { RestockRequest } from "../models/RestockRequest";
let mongo: MongoMemoryServer;
let server: ReturnType<typeof app.listen>;
let base: string;
let staff: any;
let product: any;
let branch: string;
const request = (method: string, path = "", body?: unknown, selected = branch) => fetch(`${base}/api/restocks${path}`, {
  method, headers: { Authorization: `Bearer ${jwt.sign({ sub: String(staff._id) }, env.jwtSecret)}`, "Content-Type": "application/json", "x-branch-id": selected },
  body: body ? JSON.stringify(body) : undefined,
});
beforeAll(async () => {
  const installed = `${process.env.ProgramFiles || "C:/Program Files"}/MongoDB/Server/8.0/bin/mongod.exe`;
  mongo = await MongoMemoryServer.create({ binary: { systemBinary: process.env.MONGOMS_SYSTEM_BINARY || (process.platform === "win32" && existsSync(installed) ? installed : undefined), version: "8.0.17" } });
  await mongoose.connect(mongo.getUri(), { dbName: "restock_tests" });
  server = app.listen(0); await new Promise<void>(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
}, 120000);
afterAll(async () => { server?.closeAllConnections(); if (server) await new Promise<void>(resolve => server.close(() => resolve())); await mongoose.disconnect(); await mongo?.stop(); });
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Product.deleteMany({}), RestockRequest.deleteMany({})]);
  branch = String(new Types.ObjectId());
  staff = await User.create({ name: "Staff", email: "staff@test.com", role: "staff", branchIds: [branch], permissions: ["restocks:create", "restocks:view", "restocks:manage"] });
  product = await Product.create({ name: "Cheese", unit: "g", price: 1, branchId: branch });
});
test("stores kg separately from selling units and resolves with attribution once", async () => {
  const response = await request("POST", "", { productId: String(product._id), quantity: 10, unit: "kg", note: "Urgent" });
  expect(response.status).toBe(201);
  const entry = (await response.json()).data;
  expect(entry).toMatchObject({ quantity: 10, unit: "kg", productName: "Cheese", status: "PENDING", requestedBy: String(staff._id) });
  const list = (await (await request("GET")).json()).data;
  expect(list.total).toBe(1); expect(list.items[0].requestedBy.name).toBe("Staff");
  expect((await request("PATCH", `/${entry._id}`, { status: "ACQUIRED" })).status).toBe(200);
  expect((await request("PATCH", `/${entry._id}`, { status: "CANCELLED" })).status).toBe(409);
  const saved = await RestockRequest.findById(entry._id);
  expect(String(saved?.resolvedBy)).toBe(String(staff._id)); expect(saved?.resolvedAt).toBeInstanceOf(Date);
  expect((await Product.findById(product._id))?.unit).toBe("g");
});
test("rejects invalid quantities, unsupported units and cross-branch products", async () => {
  for (const [quantity, unit] of [[0, "kg"], [-1, "g"], [1.5, "box"], [1.5, "piece"], [10, "unsupported"], [1e10, "ml"]]) {
    expect((await request("POST", "", { productId: String(product._id), quantity, unit })).status).toBe(400);
  }
  expect((await request("POST", "", { productId: String(product._id), quantity: 2, unit: "box" })).status).toBe(201);
  product.branchId = new Types.ObjectId(); await product.save();
  expect((await request("POST", "", { productId: String(product._id), quantity: 10, unit: "kg" })).status).toBe(404);
});
test("enforces individual permissions and branch isolation", async () => {
  staff.permissions = ["restocks:create"]; await staff.save();
  expect((await request("GET")).status).toBe(403);
  const entry = (await (await request("POST", "", { productId: String(product._id), quantity: 10, unit: "kg" })).json()).data;
  expect((await request("PATCH", `/${entry._id}`, { status: "ACQUIRED" })).status).toBe(403);
  staff.permissions = ["restocks:view"]; await staff.save();
  expect((await request("POST", "", { productId: String(product._id), quantity: 10, unit: "kg" })).status).toBe(403);
  const other = String(new Types.ObjectId()); staff.branchIds.push(other); await staff.save();
  expect((await (await request("GET", "", undefined, other)).json()).data.total).toBe(0);
  staff.role = "customer"; await staff.save();
  expect((await request("GET")).status).toBe(403);
});


test("all supported request units work with every product selling unit", async () => {
  for (const sellingUnit of ["piece", "g", "ml"]) {
    product.unit = sellingUnit; await product.save();
    for (const unit of ["piece", "box", "g", "kg", "ml", "l"]) {
      const quantity = ["piece", "box"].includes(unit) ? 2 : 1.5;
      const response = await request("POST", "", { productId: String(product._id), quantity, unit });
      expect(response.status).toBe(201);
      const entry = (await response.json()).data;
      expect(entry).toMatchObject({ quantity, unit, status: "PENDING" });
      expect(await RestockRequest.findById(entry._id).lean()).toMatchObject({ quantity, unit });
    }
    expect((await Product.findById(product._id))?.unit).toBe(sellingUnit);
  }
});


test("admins can delete pending, acquired and cancelled requests in their branch", async () => {
  staff.role = "admin"; await staff.save();
  for (const status of ["PENDING", "ACQUIRED", "CANCELLED"]) {
    const entry = await RestockRequest.create({ branchId: branch, product: product._id, productName: product.name, requestedBy: staff._id, quantity: 10, unit: "kg", status });
    const response = await request("DELETE", `/${entry._id}`);
    expect(response.status).toBe(200);
    expect((await response.json()).data.deleted).toBe(true);
    expect(await RestockRequest.findById(entry._id)).toBeNull();
    expect((await request("DELETE", `/${entry._id}`)).status).toBe(404);
  }
  expect((await (await request("GET")).json()).data.total).toBe(0);
  expect(await Product.findById(product._id)).not.toBeNull();
});
test("non-admin roles cannot delete requests even with restock management permission", async () => {
  const entry = await RestockRequest.create({ branchId: branch, product: product._id, productName: product.name, requestedBy: staff._id, quantity: 10, unit: "kg" });
  for (const role of ["staff", "manager", "customer", "driver"]) {
    staff.role = role; await staff.save();
    expect((await request("DELETE", `/${entry._id}`)).status).toBe(403);
    expect(await RestockRequest.findById(entry._id)).not.toBeNull();
  }
});
test("deletion is scoped to the selected assigned branch and validates IDs", async () => {
  staff.role = "admin";
  const otherBranch = String(new Types.ObjectId()); staff.branchIds.push(otherBranch); await staff.save();
  const entry = await RestockRequest.create({ branchId: otherBranch, product: product._id, productName: product.name, requestedBy: staff._id, quantity: 10, unit: "kg" });
  expect((await request("DELETE", `/${entry._id}`)).status).toBe(404);
  expect(await RestockRequest.findById(entry._id)).not.toBeNull();
  expect((await request("DELETE", "/invalid-id")).status).toBe(400);
  expect((await request("DELETE", `/${entry._id}`, undefined, otherBranch)).status).toBe(200);
  await vi.waitFor(async () => {
    expect(await AuditLog.countDocuments({ "metadata.path": `/api/restocks/${entry._id}`, "metadata.method": "DELETE", user: staff._id, result: "SUCCESS", "metadata.branchId": otherBranch })).toBe(1);
  });
});
