import { Category } from "../models/Category";
import { getCategories } from "../controllers/categoryController";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { Request, Response } from "express";
import { existsSync } from "fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import { Product } from "../models/Product";
import { getProductSummary, listProducts, listAllProductsAdmin, listProductsAdminPaginated } from "../controllers/productController";

let mongo: MongoMemoryServer;
const branchId = new Types.ObjectId();
beforeAll(async () => {
  const installed = `${process.env.ProgramFiles || "C:/Program Files"}/MongoDB/Server/8.0/bin/mongod.exe`;
  const systemBinary = process.env.MONGOMS_SYSTEM_BINARY || (process.platform === "win32" && existsSync(installed) ? installed : undefined);
  mongo = await MongoMemoryServer.create({ binary: { systemBinary, version: "8.0.17" } });
  await mongoose.connect(mongo.getUri());
}, 120000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });
beforeEach(async () => {
  await Product.deleteMany({});
  const rows = [
    { name: "Cheap", price: 49 },
    { name: "Boundary 50", price: 50 },
    { name: "Boundary 1000", price: 1000 },
    { name: "Expensive", price: 1001 },
    { name: "Promotion", price: 2000, promoPrice: 20, isPromoted: true },
    { name: "Grams", price: 0.6, unit: "g" },
    { name: "Liquid", price: 0.08, unit: "ml" },
    { name: "Free promotion", price: 100, promoPrice: 0, isPromoted: true },
    { name: "Hidden", price: 1, isPublic: false },
    { name: "Unavailable", price: 1, isAvailable: false },
    { name: "Other branch", price: 1, branchId: new Types.ObjectId() },
  ];
  await Product.insertMany(rows.map((row, index) => ({ branchId, barcode: `filter-${index}`, ...row })));
});
const list = async (query: Record<string, string>) => {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
  const next = vi.fn();
  await listProducts({ branchId: String(branchId), query } as unknown as Request, res as unknown as Response, next);
  expect(next).not.toHaveBeenCalled();
  return res.json.mock.calls[0][0].data;
};
const names = (items: any[]) => items.map(item => item.name);

test.each([listAllProductsAdmin, listProductsAdminPaginated])("admin availability filter supports yes, no and all with branch isolation", async handler => {
  const run = async (query: Record<string, string>) => {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
    const next = vi.fn();
    await handler({ branchId: String(branchId), query } as unknown as Request, res as unknown as Response, next);
    expect(next).not.toHaveBeenCalled();
    const data = res.json.mock.calls[0][0].data;
    if (!Array.isArray(data)) expect(data.total).toBe(data.items.length);
    return Array.isArray(data) ? data : data.items;
  };
  expect(names(await run({ isAvailable: "false", includeUnavailable: "true" }))).toEqual(["Unavailable"]);
  expect(await run({ isAvailable: "true", includeUnavailable: "true" })).toHaveLength(9);
  expect(await run({ includeUnavailable: "true" })).toHaveLength(10);
  expect(await run({ isAvailable: "false", isPublic: "false", includeUnavailable: "true" })).toHaveLength(0);
});

test("price sorting runs before pagination using promotions and displayed unit quantities", async () => {
  const first = await list({ sort: "priceAsc", page: "1", limit: "3" });
  const second = await list({ sort: "priceAsc", page: "2", limit: "3" });
  expect(names(first.items)).toEqual(["Free promotion", "Liquid", "Promotion"]);
  expect(names(second.items)).toEqual(["Cheap", "Boundary 50", "Grams"]);
  expect(first).toMatchObject({ total: 8, hasMore: true });
  expect(first.items[0]).not.toHaveProperty("_displayPrice");
  const descending = await list({ sort: "priceDesc", page: "1", limit: "2" });
  expect(names(descending.items)).toEqual(["Expensive", "Boundary 1000"]);
});

test("strict price ranges exclude boundary values and count only matching visible products", async () => {
  const cheap = await list({ priceBelow: "50", sort: "priceAsc", page: "1" });
  expect(names(cheap.items)).toEqual(["Free promotion", "Liquid", "Promotion", "Cheap"]);
  expect(cheap.total).toBe(4);
  const below1000 = await list({ priceBelow: "1000", page: "1" });
  expect(below1000.total).toBe(6);
  const above1000 = await list({ priceAbove: "1000", page: "1" });
  expect(names(above1000.items)).toEqual(["Expensive"]);
});

test("search and category filters combine with price filters; empty results retain pagination metadata", async () => {
  const category = new Types.ObjectId();
  await Product.updateOne({ name: "Promotion" }, { categories: [category] });
  const matching = await list({ q: "promo", category: String(category), priceBelow: "50", page: "1" });
  expect(names(matching.items)).toEqual(["Promotion"]);
  expect(matching.items[0].categories).toBeInstanceOf(Array);
  const empty = await list({ q: "missing", priceAbove: "1000", page: "1" });
  expect(empty).toMatchObject({ items: [], total: 0, hasMore: false });
});

test("relevance preserves the existing newest-first ordering", async () => {
  await Product.collection.updateOne({ name: "Cheap" }, { $set: { createdAt: new Date("2030-01-01") } });
  const result = await list({ sort: "relevance", priceBelow: "50", page: "1" });
  expect(result.items[0].name).toBe("Cheap");
});


test("category pagination exposes all 565 eligible products beyond the legacy 100 cap", async () => {
  const category = new Types.ObjectId();
  const createdAt = new Date("2026-01-01");
  await Product.insertMany(Array.from({ length: 565 }, (_, index) => ({
    branchId, barcode: `category-${index}`, name: `Category product ${index}`,
    price: 10, categories: [category], images: [{ url: "https://example.com/product.jpg", fileId: "test-image" }],
    isPublic: true, isAvailable: true, createdAt,
  })));
  const ids: string[] = [];
  for (let page = 1; page <= 6; page++) {
    const result = await list({ category: String(category), page: String(page), limit: "100" });
    expect(result.total).toBe(565);
    expect(result.items).toHaveLength(page === 6 ? 65 : 100);
    expect(result.hasMore).toBe(page < 6);
    ids.push(...result.items.map((item: any) => String(item._id)));
  }
  expect(new Set(ids).size).toBe(565);
});


test.each(["relevance", "priceAsc", "priceDesc"])("featured products take priority before pagination with %s sorting", async sort => {
  await Product.deleteMany({});
  const category = new Types.ObjectId();
  await Product.insertMany([
    { name: "Match featured cheap", price: 20, isFeatured: true, createdAt: new Date("2020-01-01") },
    { name: "Match featured costly", price: 80, isFeatured: true, createdAt: new Date("2021-01-01") },
    { name: "Match regular cheap", price: 1, createdAt: new Date("2025-01-01") },
    { name: "Match regular costly", price: 99, createdAt: new Date("2026-01-01") },
    { name: "Match hidden", price: 10, isFeatured: true, isPublic: false },
    { name: "Match unavailable", price: 10, isFeatured: true, isAvailable: false },
    { name: "Match out of range", price: 200, isFeatured: true },
    { name: "No search match", price: 15, isFeatured: true },
    { name: "Match other category", price: 15, isFeatured: true, categories: [] },
    { name: "Match other branch", price: 15, isFeatured: true, branchId: new Types.ObjectId() },
  ].map((row, index) => ({ branchId, barcode: `featured-${index}`, categories: [category], ...row })));
  const query = { sort, category: String(category), q: "^Match", priceBelow: "100", page: "1", limit: "2" };
  const first = await list(query);
  expect(first.total).toBe(4);
  expect(first.items.every((item: any) => item.isFeatured)).toBe(true);
  expect(names(first.items)).toEqual(sort === "priceAsc" ? ["Match featured cheap", "Match featured costly"] : ["Match featured costly", "Match featured cheap"]);
  const second = await list({ ...query, page: "2" });
  expect(second.items.every((item: any) => !item.isFeatured)).toBe(true);
  expect(second.hasMore).toBe(false);
  expect(first.items[0]).not.toHaveProperty("_featuredPriority");
});

test("default home, category, search and unpaginated requests prioritize featured products", async () => {
  const category = new Types.ObjectId();
  await Product.collection.updateOne({ name: "Cheap" }, { $set: { isFeatured: true, categories: [category], createdAt: new Date("2020-01-01") } });
  await Product.collection.updateOne({ name: "Expensive" }, { $set: { categories: [category], createdAt: new Date("2030-01-01") } });
  const queries: Record<string, string>[] = [{}, { page: "1" }, { page: "1", category: String(category) }, { page: "1", q: "Cheap|Expensive" }];
  for (const query of queries) {
    const result = await list(query);
    expect((Array.isArray(result) ? result : result.items)[0].name).toBe("Cheap");
  }
  await Product.updateOne({ name: "Cheap" }, { $set: { isFeatured: false } });
  expect((await list({ page: "1" })).items[0].name).toBe("Expensive");
});


test.each([listAllProductsAdmin, listProductsAdminPaginated])("admin featured filter supports all, yes and no with legacy products", async handler => {
  await Product.updateOne({ name: "Cheap" }, { $set: { isFeatured: true } });
  await Product.collection.updateOne({ name: "Expensive" }, { $unset: { isFeatured: "" } });
  const run = async (query: Record<string, string>) => {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
    const next = vi.fn();
    await handler({ branchId: String(branchId), query: { includeUnavailable: "true", ...query } } as unknown as Request, res as unknown as Response, next);
    expect(next).not.toHaveBeenCalled();
    const data = res.json.mock.calls[0][0].data;
    return Array.isArray(data) ? data : data.items;
  };
  expect(names(await run({ isFeatured: "true" }))).toEqual(["Cheap"]);
  const regular = names(await run({ isFeatured: "false" }));
  expect(regular).not.toContain("Cheap");
  expect(regular).toContain("Expensive");
  expect(regular).not.toContain("Other branch");
  expect(await run({})).toHaveLength(10);
  expect(await run({ isFeatured: "true", q: "missing" })).toHaveLength(0);
});


test("staff product summary includes unpublished and unavailable products in only the selected branch", async () => {
  for (const [query, total] of [[{}, 10], [{ q: "Hidden" }, 1], [{ q: "[" }, 0]] as const) {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
    const next = vi.fn();
    await getProductSummary({ branchId: String(branchId), query } as unknown as Request, res as unknown as Response, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.json.mock.calls[0][0].data.total).toBe(total);
  }
});


test("category pagination preserves legacy lists, branch scope, counts, and page boundaries", async () => {
  await Category.deleteMany({});
  const categoryRows = await Category.insertMany(Array.from({ length: 23 }, (_, index) => ({ name: `Category ${index}`, branchId, sortOrder: index })));
  await Category.create({ name: "Other branch category", branchId: new Types.ObjectId() });
  await Product.updateOne({ barcode: "filter-0" }, { $set: { categories: [categoryRows[20]._id] } });
  const run = async (query: Record<string, string>) => {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
    const next = vi.fn();
    await getCategories({ branchId: String(branchId), query } as unknown as Request, res as unknown as Response, next);
    expect(next).not.toHaveBeenCalled();
    return res.json.mock.calls[0][0].data;
  };
  expect(await run({})).toHaveLength(23);
  const first = await run({ page: "1", limit: "20" });
  const second = await run({ page: "2", limit: "20" });
  expect(first).toMatchObject({ total: 23, hasMore: true, page: 1 });
  expect(first.items).toHaveLength(20);
  expect(second).toMatchObject({ total: 23, hasMore: false, page: 2 });
  expect(second.items).toHaveLength(3);
  expect(second.items[0].productCount).toBe(1);
  expect(new Set([...first.items, ...second.items].map(item => String(item._id))).size).toBe(23);
});


test("barcode scanning matches actual, legacy, and variant barcodes with branch isolation", async () => {
  await Product.create({ branchId, barcode: "scan-code", originalBarcode: "0012345678905", name: "Hidden barcode product", price: 5, isPublic: false, isAvailable: false });
  await Product.create({ branchId: new Types.ObjectId(), barcode: "other-code", originalBarcode: "0012345678905", name: "Other branch scan", price: 5 });
  await Product.create({ branchId, barcode: "variant-parent", name: "Variant barcode product", price: 5, variants: [{ barcode: "VAR-001", attributes: { size: "Large" } }] });
  const run = async (barcode: string) => {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
    const next = vi.fn();
    await listProductsAdminPaginated({ branchId: String(branchId), query: { barcode, includeUnavailable: "true", limit: "20" } } as unknown as Request, res as unknown as Response, next);
    expect(next).not.toHaveBeenCalled();
    return res.json.mock.calls[0][0].data;
  };
  expect(names((await run("0012345678905")).items)).toEqual(["Hidden barcode product"]);
  expect(names((await run("012345678905")).items)).toEqual(["Hidden barcode product"]);
  expect(names((await run("scan-code")).items)).toEqual(["Hidden barcode product"]);
  expect(names((await run("VAR-001")).items)).toEqual(["Variant barcode product"]);
  expect((await run("scan")).total).toBe(0);
  expect((await run("missing")).total).toBe(0);
});


test("customer barcode scanning excludes unpublished products, private variants, and other branches", async () => {
  await Product.create({ branchId, name: "Public scan", barcode: "public-scan-code", originalBarcode: "6281103290336", price: 10 });
  await Product.create({ branchId, name: "Private scan", barcode: "private-scan-code", originalBarcode: "6281103290336", price: 10, isPublic: false });
  await Product.create({ branchId: new Types.ObjectId(), name: "Other branch scan", barcode: "remote-scan-code", originalBarcode: "6281103290336", price: 10 });
  await Product.create({ branchId, name: "Variant scan", barcode: "variant-scan", price: 10, variants: [
    { barcode: "PUBLIC-VARIANT", attributes: { size: "Small" } },
    { barcode: "PRIVATE-VARIANT", attributes: { size: "Large" }, isPublic: false },
  ] });
  expect(names((await list({ barcode: "6281103290336", page: "1", limit: "20" })).items)).toEqual(["Public scan"]);
  expect(names((await list({ barcode: "public-scan-code", page: "1" })).items)).toEqual(["Public scan"]);
  expect(names((await list({ barcode: "PUBLIC-VARIANT", page: "1" })).items)).toEqual(["Variant scan"]);
  expect((await list({ barcode: "PRIVATE-VARIANT", page: "1" })).total).toBe(0);
  expect((await list({ barcode: "628110", page: "1" })).total).toBe(0);
});
