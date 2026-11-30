import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { existsSync } from "fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import { Category } from "../models/Category";
import { createCategory, getCategories, reorderCategories } from "../controllers/categoryController";
import { categoryReorderSchema } from "../validators/categoryValidators";
let mongo: MongoMemoryServer;
const branchId = String(new Types.ObjectId());
const otherBranch = String(new Types.ObjectId());
beforeAll(async () => {
  const installed = `${process.env.ProgramFiles || "C:/Program Files"}/MongoDB/Server/8.0/bin/mongod.exe`;
  const systemBinary = process.env.MONGOMS_SYSTEM_BINARY || (process.platform === "win32" && existsSync(installed) ? installed : undefined);
  mongo = await MongoMemoryServer.create({ binary: { systemBinary, version: "8.0.17" } });
  await mongoose.connect(mongo.getUri());
}, 120000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });
beforeEach(async () => { await Category.deleteMany({}); });
async function invoke(handler: any, body = {}, query = {}) {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
  const next = vi.fn();
  await handler({ branchId, body, query }, res, next);
  expect(next).not.toHaveBeenCalled();
  return res;
}
test("saved category order is returned to admin and customers, and new categories append", async () => {
  const cats = await Category.create(["A", "B", "C"].map(name => ({ name, branchId })));
  const ids = [cats[2], cats[0], cats[1]].map(cat => String(cat._id));
  await invoke(reorderCategories, { branchId, categoryIds: ids });
  const res = await invoke(getCategories);
  expect(res.json.mock.calls[0][0].data.map((cat: any) => String(cat._id))).toEqual(ids);
  await invoke(createCategory, { name: "New" });
  const updated = await invoke(getCategories);
  expect(updated.json.mock.calls[0][0].data.map((cat: any) => cat.name)).toEqual(["C", "A", "B", "New"]);
  const filtered = await invoke(getCategories, {}, { q: "A|C" });
  expect(filtered.json.mock.calls[0][0].data.map((cat: any) => cat.name)).toEqual(["C", "A"]);
});
test("partial, stale and cross-branch lists cannot change category order", async () => {
  const a = await Category.create({ name: "A", branchId });
  const b = await Category.create({ name: "B", branchId: otherBranch });
  for (const body of [{ branchId, categoryIds: [] }, { branchId, categoryIds: [String(b._id)] }, { branchId: otherBranch, categoryIds: [String(a._id)] }]) {
    expect((await invoke(reorderCategories, body)).status).toHaveBeenCalledWith(409);
  }
  expect((await Category.findById(a._id))?.sortOrder).toBe(0);
  expect((await Category.findById(b._id))?.sortOrder).toBe(0);
});
test("duplicate and invalid category IDs are rejected", () => {
  expect(categoryReorderSchema.safeParse({ branchId, categoryIds: [branchId, branchId] }).success).toBe(false);
  expect(categoryReorderSchema.safeParse({ branchId, categoryIds: ["invalid"] }).success).toBe(false);
});
