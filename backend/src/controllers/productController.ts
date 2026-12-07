import { parseProductUnit, ProductUnit, roundAmount } from "../utils/productUnits";
import { catchAsync } from "../utils/catchAsync";
import { Product, type IProduct } from "../models/Product";
import { Category } from "../models/Category";
import { bulkCategorySchema, bulkPriceSchema, productSchema, productUpdateSchema } from "../validators/productValidators";
import { sendSuccess } from "../utils/response";
import { AuditLog } from "../models/AuditLog";
import { AuthRequest } from "../types/auth";
import * as xlsx from "xlsx";
import { getDefaultBranchId } from "../utils/branch";
import { Types, type PipelineStage } from "mongoose";

const NO_CATEGORY_FILTER = "__no_category__";

const normalizeVariants = (variants?: { _id?: string }[]) =>
  (variants || []).map((variant) => {
    const { _id, ...rest } = variant;
    if (_id && Types.ObjectId.isValid(_id)) {
      return { ...rest, _id: new Types.ObjectId(_id) };
    }
    return rest;
  });

const applyCategoryFilter = (filter: Record<string, unknown>, category?: string) => {
  if (!category) return;
  filter.categories = category === NO_CATEGORY_FILTER ? { $size: 0 } : category;
};

const applyProductImageFilter = (filter: Record<string, unknown>, hasImage?: string) => {
  if (hasImage === "yes") {
    filter["images.0"] = { $exists: true };
  }
  if (hasImage === "no") {
    filter["images.0"] = { $exists: false };
  }
};

export const listProducts = catchAsync(async (req, res) => {
  const {
    q,
    category,
    hasImage,
    page: rawPage,
    limit: rawLimit,
    includeUnavailable,
    sort,
    priceBelow,
    priceAbove,
  } = req.query as { q?: string; category?: string; hasImage?: string; page?: string; limit?: string; includeUnavailable?: string; sort?: string; priceBelow?: string; priceAbove?: string };
  const branchId = req.branchId || (await getDefaultBranchId());
  if (!branchId) return res.status(400).json({ success: false, message: "Branch not configured" });
  const filter: Record<string, unknown> = { branchId, isPublic: { $ne: false } };
  if (q) filter.name = { $regex: q, $options: "i" };
  applyCategoryFilter(filter, category);
  applyProductImageFilter(filter, hasImage);
  if (!includeUnavailable || includeUnavailable !== "true") filter.isAvailable = true;

  const page = Math.max(1, Number(rawPage) || 1);
  const limit = Math.min(100, Math.max(1, Number(rawLimit) || 20));
  const shouldPaginate = Boolean(rawPage) || Boolean(rawLimit);

  const parsePriceBound = (value?: string) => {
    if (value === undefined) return undefined;
    const number = Number(value);
    if (!value.trim() || !Number.isFinite(number) || number < 0) {
      throw { status: 400, message: "Price bounds must be non-negative numbers" };
    }
    return number;
  };
  const below = parsePriceBound(priceBelow);
  const above = parsePriceBound(priceAbove);
  if (sort && !["relevance", "priceAsc", "priceDesc"].includes(sort)) {
    return res.status(400).json({ success: false, message: "Invalid product sort" });
  }

  // Aggregation does not cast branch/category IDs. Reuse Mongoose's query casting.
  const match = Product.find(filter).cast(Product);
  const pipeline: PipelineStage[] = [
    { $match: match },
    { $set: { _featuredPriority: { $cond: [{ $eq: ["$isFeatured", true] }, 1, 0] }, _displayPrice: { $multiply: [
      { $cond: ["$isPromoted", { $ifNull: ["$promoPrice", "$price"] }, "$price"] },
      { $cond: [{ $in: ["$unit", ["g", "ml"]] }, 100, 1] },
    ] } } },
  ];
  if (below !== undefined || above !== undefined) {
    pipeline.push({ $match: { _displayPrice: {
      ...(below !== undefined ? { $lt: below } : {}),
      ...(above !== undefined ? { $gt: above } : {}),
    } } });
  }
  const ordering: Record<string, 1 | -1> = sort === "priceAsc" || sort === "priceDesc"
    ? { _featuredPriority: -1, _displayPrice: sort === "priceAsc" ? 1 : -1, _id: -1 }
    : { _featuredPriority: -1, createdAt: -1, _id: -1 };
  pipeline.push({ $facet: {
    items: [
      { $sort: ordering },
      ...(shouldPaginate ? [{ $skip: (page - 1) * limit }] : []),
      { $limit: shouldPaginate ? limit : 100 },
      { $unset: ["_displayPrice", "_featuredPriority"] },
    ],
    count: [{ $count: "total" }],
  } });
  const [result] = await Product.aggregate(pipeline);
  const items = await Product.populate(result.items as IProduct[], { path: "categories" });
  const total = result.count[0]?.total || 0;
  return sendSuccess(res, shouldPaginate
    ? { items, total, page, limit, hasMore: (page - 1) * limit + items.length < total }
    : items);
});

// Staff dashboards need totals for the whole branch, including unpublished stock.
export const getProductSummary = catchAsync(async (req, res) => {
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const filter: Record<string, unknown> = { branchId: req.branchId };
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (q) filter.name = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  const total = await Product.countDocuments(filter);
  sendSuccess(res, { total });
});

export const listAllProductsAdmin = catchAsync(async (req, res) => {
  const { q, category, hasImage, isPublic, isAvailable, isFeatured, includeUnavailable } = req.query as { q?: string; category?: string; hasImage?: string; isPublic?: string; isAvailable?: string; isFeatured?: string; includeUnavailable?: string };
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const filter: Record<string, unknown> = { branchId: req.branchId };
  if (q) filter.name = { $regex: q, $options: "i" };
  applyCategoryFilter(filter, category);
  applyProductImageFilter(filter, hasImage);
  if (isFeatured === "true") filter.isFeatured = true;
  if (isFeatured === "false") filter.isFeatured = { $ne: true };
  if (isPublic === "true") filter.isPublic = { $ne: false };
  if (isPublic === "false") filter.isPublic = false;
  if (isAvailable === "true" || isAvailable === "false") filter.isAvailable = isAvailable === "true";
  else if (!includeUnavailable || includeUnavailable !== "true") filter.isAvailable = true;

  const products = await Product.find(filter).populate("categories").sort({ createdAt: -1 });
  sendSuccess(res, products);
});

export const listProductsAdminPaginated = catchAsync(async (req, res) => {
  const {
    q,
    barcode,
    category,
    hasImage,
    isPublic,
    isAvailable,
    isFeatured,
    page: rawPage,
    limit: rawLimit,
    includeUnavailable,
  } = req.query as { barcode?: string; q?: string; category?: string; hasImage?: string; isPublic?: string; isAvailable?: string; isFeatured?: string; page?: string; limit?: string; includeUnavailable?: string };
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const filter: Record<string, unknown> = { branchId: req.branchId };
  if (q) filter.name = { $regex: q, $options: "i" };
  if (barcode !== undefined) {
    const value = String(barcode).trim();
    if (!value || value.length > 256) return res.status(400).json({ success: false, message: "Invalid barcode" });
    // Some cameras report UPC-A as EAN-13 with a leading zero.
    const values = /^0[0-9]{12}$/.test(value) ? [value, value.slice(1)] : /^[0-9]{12}$/.test(value) ? [value, `0${value}`] : [value];
    filter.$or = [{ originalBarcode: { $in: values } }, { barcode: { $in: values } }, { "variants.barcode": { $in: values } }];
  }
  applyCategoryFilter(filter, category);
  applyProductImageFilter(filter, hasImage);
  if (isFeatured === "true") filter.isFeatured = true;
  if (isFeatured === "false") filter.isFeatured = { $ne: true };
  if (isPublic === "true") filter.isPublic = { $ne: false };
  if (isPublic === "false") filter.isPublic = false;
  if (isAvailable === "true" || isAvailable === "false") filter.isAvailable = isAvailable === "true";
  else if (!includeUnavailable || includeUnavailable !== "true") filter.isAvailable = true;

  const page = Math.max(1, Number(rawPage) || 1);
  const limit = Math.min(200, Math.max(1, Number(rawLimit) || 50));
  const total = await Product.countDocuments(filter);
  const items = await Product.find(filter)
    .populate("categories")
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .lean();
  const hasMore = (page - 1) * limit + items.length < total;
  sendSuccess(res, { items, total, page, limit, hasMore });
});

export const getProduct = catchAsync(async (req, res) => {
  const branchId = req.branchId || (await getDefaultBranchId());
  if (!branchId) return res.status(400).json({ success: false, message: "Branch not configured" });
  const product = await Product.findOne({ _id: req.params.id, branchId, isPublic: { $ne: false } }).populate("categories");
  if (!product) return res.status(404).json({ success: false, message: "Product not found" });
  sendSuccess(res, product);
});

export const createProduct = catchAsync(async (req, res) => {
  const payload = productSchema.parse(req.body);
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const product = await Product.create({
    unit: payload.unit ?? "piece",
    unitLabel: payload.unitLabel,
    name: payload.name,
    description: payload.description,
    barcode: payload.barcode,
    originalBarcode: payload.originalBarcode,
    price: payload.price,
    marketValue: payload.marketValue,
    useMarketValue: payload.useMarketValue ?? false,
    promoPrice: payload.promoPrice,
    isPromoted: payload.isPromoted ?? false,
    categories: payload.categories,
    images: payload.images,
    variants: normalizeVariants(payload.variants),
    isAvailable: payload.isAvailable ?? true,
    isPublic: payload.isPublic ?? true,
    isFeatured: payload.isFeatured ?? false,
    branchId: req.branchId,
  });
  sendSuccess(res, product, "Product created", 201);
});

export const updateProduct = catchAsync(async (req, res) => {
  const payload = productUpdateSchema.partial().parse(req.body);
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const update = {
    ...payload,
    ...(payload.variants ? { variants: normalizeVariants(payload.variants) } : {}),
  };
  const product = await Product.findOneAndUpdate({ _id: req.params.id, branchId: req.branchId }, update, { new: true });
  if (!product) return res.status(404).json({ success: false, message: "Product not found" });
  sendSuccess(res, product, "Product updated");
});

export const deleteProduct = catchAsync(async (req, res) => {
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const deleted = await Product.findOneAndDelete({ _id: req.params.id, branchId: req.branchId });
  if (!deleted) return res.status(404).json({ success: false, message: "Product not found" });
  sendSuccess(res, deleted, "Product deleted");
});

export const unpublishProductsWithoutImages = catchAsync(async (req, res) => {
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const result = await Product.updateMany(
    { branchId: req.branchId, isPublic: { $ne: false }, "images.0": { $exists: false } },
    { $set: { isPublic: false } }
  );
  sendSuccess(res, { modifiedCount: result.modifiedCount }, "Products without images unpublished");
});

export const bulkUpdatePrices = catchAsync(async (req, res) => {
  const payload = bulkPriceSchema.parse(req.body);
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  if (payload.amountType === "PERCENT" && payload.mode === "DISCOUNT" && payload.amount > 100) {
    return res.status(400).json({ success: false, message: "Percentage discount cannot exceed 100" });
  }

  const isPercent = payload.amountType === "PERCENT";
  const amountValue = payload.amount;
  const multiplier = isPercent ? amountValue / 100 : null;

  const rawPrice = isPercent
    ? {
      $multiply: [
        "$price",
        payload.mode === "INCREASE"
          ? { $add: [1, multiplier] }
          : { $subtract: [1, multiplier] },
      ],
    }
    : payload.mode === "INCREASE"
      ? { $add: ["$price", amountValue] }
      : { $subtract: ["$price", amountValue] };

  const price = payload.mode === "DISCOUNT" ? { $max: [0, rawPrice] } : rawPrice;

  const result = await Product.updateMany({ branchId: req.branchId }, [{ $set: { price } }], { updatePipeline: true });
  const modifiedCount = (result as any).modifiedCount ?? (result as any).nModified ?? 0;
  sendSuccess(res, { modifiedCount }, "Prices updated");
});

export const bulkUpdateCategories = catchAsync(async (req: AuthRequest, res) => {
  const payload = bulkCategorySchema.parse(req.body);
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  if (payload.categoryIds.some((id) => !Types.ObjectId.isValid(id)) || payload.productIds.some((id) => !Types.ObjectId.isValid(id))) {
    return res.status(400).json({ success: false, message: "Invalid product or category id" });
  }

  const categories = await Category.find({ _id: { $in: payload.categoryIds }, branchId: req.branchId }).select("_id name").lean();
  if (categories.length !== new Set(payload.categoryIds).size) {
    return res.status(404).json({ success: false, message: "Category not found" });
  }

  const result = await Product.updateMany(
    { _id: { $in: payload.productIds }, branchId: req.branchId },
    { $set: { categories: payload.categoryIds } }
  );
  const matchedCount = (result as any).matchedCount ?? (result as any).n ?? 0;
  const modifiedCount = (result as any).modifiedCount ?? (result as any).nModified ?? 0;

  await AuditLog.create({
    user: req.user?._id,
    type: "products",
    action: "PRODUCTS_BULK_CATEGORY_UPDATE",
    result: "SUCCESS",
    metadata: {
      productIds: payload.productIds,
      categoryIds: payload.categoryIds,
      matchedCount,
      modifiedCount,
    },
  });

  sendSuccess(res, { matchedCount, modifiedCount, categories }, "Product categories updated");
});

const normalizeBarcode = (value: unknown) => {
  if (value === null || value === undefined) return "";
  if (typeof value === "number" && Number.isFinite(value)) return String(Math.trunc(value));
  const raw = String(value).trim();
  if (!raw) return "";
  return raw.replace(/\s+/g, "");
};

const parseNumber = (value: unknown) => {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/,/g, "").trim();
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
};

type ImportAction = "create" | "update" | "skip";
type ImportEntry = {
  barcode: string;
  originalBarcode?: string;
  previousOriginalBarcode?: string;
  name: string;
  price: number | null;
  unit?: ProductUnit;
  unitLabel?: string;
  invalidUnit?: boolean;
  sourceUnit?: string;
  hasStock: boolean;
};
type ImportDecision = {
  barcode: string;
  originalBarcode?: string;
  previousOriginalBarcode?: string;
  name: string;
  price: number | null;
  unit?: ProductUnit;
  unitLabel?: string;
  invalidUnit?: boolean;
  sourceUnit?: string;
  hasStock: boolean;
  action: ImportAction;
  reason?: string;
  reasonDetail?: string;
  previousUnit?: ProductUnit;
  previousUnitLabel?: string;
  previousName?: string;
  previousPrice?: number;
  previousHasStock?: boolean;
};

export const readImportEntries = (buffer: Buffer) => {
  const workbook = xlsx.read(buffer, { type: "buffer" });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return [] as ImportEntry[];
  const sheet = workbook.Sheets[sheetName];
  const rows = xlsx.utils.sheet_to_json<unknown[]>(sheet, { defval: null, header: 1, raw: true });
  if (rows.length === 0) return [] as ImportEntry[];

  const normalizeHeader = (value: unknown) =>
    String(value || "")
      .trim()
      .replace(/\s+/g, " ")
      .toLowerCase();

  const headerLabels = {
    barcode: ["الرمز"],
    originalBarcode: ["الباركود"],
    name: ["الاسم"],
    price: ["المستهلك"],
    unit: ["واحدة القياس", "وحدة القياس", "unit"],
    stock: ["الرصيد الحالي"],
  };

  let headerRowIndex = -1;
  let headerRow: string[] = [];

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!Array.isArray(row)) continue;
    const normalized = row.map((cell) => normalizeHeader(cell));
    const hasBarcode = normalized.some((cell) => headerLabels.barcode.some((label) => cell.includes(normalizeHeader(label))));
    const hasName = normalized.some((cell) => headerLabels.name.some((label) => cell.includes(normalizeHeader(label))));
    const hasPrice = normalized.some((cell) => headerLabels.price.some((label) => cell.includes(normalizeHeader(label))));
    if (hasBarcode && hasName && hasPrice) {
      headerRowIndex = i;
      headerRow = normalized;
      break;
    }
  }

  if (headerRowIndex === -1) return [] as ImportEntry[];

  const getIndex = (labels: string[]) =>
    headerRow.findIndex((cell) => labels.some((label) => cell.includes(normalizeHeader(label))));

  const barcodeIndex = getIndex(headerLabels.barcode);
  const originalBarcodeIndex = getIndex(headerLabels.originalBarcode);
  const nameIndex = getIndex(headerLabels.name);
  const priceIndex = getIndex(headerLabels.price);
  const stockIndex = getIndex(headerLabels.stock);
  const unitIndex = getIndex(headerLabels.unit);

  const entries: ImportEntry[] = [];
  for (let i = headerRowIndex + 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (!Array.isArray(row)) continue;
    const rawBarcode = barcodeIndex >= 0 ? row[barcodeIndex] : null;
    const rawName = nameIndex >= 0 ? row[nameIndex] : null;
    const rawPrice = priceIndex >= 0 ? row[priceIndex] : null;
    const rawStock = stockIndex >= 0 ? row[stockIndex] : null;

    const barcode = normalizeBarcode(rawBarcode);
    const name = typeof rawName === "string" ? rawName.trim() : String(rawName || "").trim();
    const sourceUnit = unitIndex >= 0 ? String(row[unitIndex] ?? "").trim() : undefined;
    const measurement = sourceUnit !== undefined ? parseProductUnit(sourceUnit) : undefined;
    const rawParsedPrice = parseNumber(rawPrice);
    const price = rawParsedPrice === null ? null : roundAmount(rawParsedPrice / (measurement?.divisor || 1));
    const stockQty = parseNumber(rawStock);
    const hasStock = Boolean(stockQty && stockQty > 0);

    if (!barcode && !name && price === null && stockQty === null) {
      continue;
    }
    entries.push({ barcode, originalBarcode: originalBarcodeIndex >= 0 ? normalizeBarcode(row[originalBarcodeIndex]) : undefined, name, price, hasStock, sourceUnit, unit: measurement?.unit, unitLabel: measurement?.unitLabel, invalidUnit: sourceUnit !== undefined && !measurement });
  }

  return entries;
};


export const decideImportActions = (
  entries: ImportEntry[],
  existingMap: Map<string, { originalBarcode?: string; name?: string; price?: number; isAvailable?: boolean; unit?: ProductUnit; unitLabel?: string; isPromoted?: boolean; variants?: { price?: number; promoPrice?: number }[] }>
) => {
  const decisions: ImportDecision[] = [];
  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const sourceEntry of entries) {
    const entry = { ...sourceEntry };
    if (entry.invalidUnit || (entry.price !== null && entry.price < 0)) {
      decisions.push({ ...entry, action: "skip", reason: entry.invalidUnit ? "invalid_unit" : "invalid_price" });
      skipped += 1;
      continue;
    }
    if (!entry.barcode || entry.price === null) {
      decisions.push({ ...entry, action: "skip", reason: "missing_barcode_or_price" });
      skipped += 1;
      continue;
    }
    if (!entry.name) {
      decisions.push({ ...entry, action: "skip", reason: "missing_name" });
      skipped += 1;
      continue;
    }
    const existing = existingMap.get(entry.barcode);
    const exists = Boolean(existing);
    // Old spreadsheets must not erase the barcode saved by newer imports.
    entry.originalBarcode = entry.originalBarcode ?? existing?.originalBarcode;
    entry.unit = entry.unit ?? existing?.unit ?? "piece";
    if (entry.sourceUnit === undefined) entry.unitLabel = existing?.unitLabel;
    if (existing && entry.unit !== (existing.unit || "piece") && (existing.isPromoted || existing.variants?.some(v => v.price !== undefined || v.promoPrice !== undefined))) {
      decisions.push({ ...entry, action: "skip", reason: "unit_change_with_prices" });
      skipped += 1;
      continue;
    }
    if (!exists && !entry.hasStock) {
      decisions.push({ ...entry, action: "skip", reason: "no_stock_new" });
      skipped += 1;
      continue;
    }
    if (!exists) {
      decisions.push({ ...entry, action: "create", reason: "new_product" });
      created += 1;
      continue;
    }

    const desired = {
      unit: entry.unit,
      unitLabel: entry.unitLabel || "",
      name: entry.name,
      price: entry.price ?? undefined,
      isAvailable: entry.hasStock,
    };
    const hasChange =
      (entry.originalBarcode || "") !== (existing?.originalBarcode || "") ||
      desired.unit !== (existing?.unit || "piece") ||
      desired.unitLabel !== (existing?.unitLabel || "") ||
      desired.name !== existing?.name ||
      desired.price !== existing?.price ||
      desired.isAvailable !== existing?.isAvailable;

    if (!hasChange) {
      decisions.push({
        ...entry,
        action: "skip",
        reason: "no_change",
        previousUnit: existing?.unit || "piece",
        previousUnitLabel: existing?.unitLabel,
        previousOriginalBarcode: existing?.originalBarcode,
        previousName: existing?.name,
        previousPrice: existing?.price,
        previousHasStock: existing?.isAvailable,
      });
      skipped += 1;
      continue;
    }

    const changedFields: string[] = [];
    if ((entry.originalBarcode || "") !== (existing?.originalBarcode || "")) changedFields.push("originalBarcode");
    if (desired.unit !== (existing?.unit || "piece") || desired.unitLabel !== (existing?.unitLabel || "")) changedFields.push("unit");
    if (desired.name !== existing?.name) changedFields.push("name");
    if (desired.price !== existing?.price) changedFields.push("price");
    if (desired.isAvailable !== existing?.isAvailable) changedFields.push("availability");

    decisions.push({
      ...entry,
      action: "update",
      reason: "updated_fields",
      reasonDetail: changedFields.join(","),
      previousUnit: existing?.unit || "piece",
      previousUnitLabel: existing?.unitLabel,
      previousOriginalBarcode: existing?.originalBarcode,
      previousName: existing?.name,
      previousPrice: existing?.price,
      previousHasStock: existing?.isAvailable,
    });
    updated += 1;
  }

  return { decisions, created, updated, skipped };
};

export const previewProductsImport = catchAsync(async (req: AuthRequest, res) => {
  const file = (req as any).file as Express.Multer.File | undefined;
  if (!file) return res.status(400).json({ success: false, message: "File is required" });
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });

  const entries = readImportEntries(file.buffer);
  if (entries.length === 0) {
    return res.status(400).json({ success: false, message: "No rows found" });
  }

  const barcodes = entries.map((entry) => entry.barcode).filter(Boolean);
  const existing = await Product.find({ barcode: { $in: barcodes }, branchId: req.branchId })
    .select("barcode originalBarcode name price isAvailable unit unitLabel isPromoted variants")
    .lean();
  const existingMap = new Map(
    existing
      .filter((p) => p.barcode)
      .map((p) => [p.barcode as string, { originalBarcode: p.originalBarcode, name: p.name, price: p.price, isAvailable: p.isAvailable, unit: p.unit, unitLabel: p.unitLabel, isPromoted: p.isPromoted, variants: p.variants }])
  );

  const { decisions, created, updated, skipped } = decideImportActions(entries, existingMap);
  const preview = decisions;
  sendSuccess(res, { preview, created, updated, skipped, total: entries.length });
});

export const importProductsFromExcel = catchAsync(async (req: AuthRequest, res) => {
  const file = (req as any).file as Express.Multer.File | undefined;
  if (!file) return res.status(400).json({ success: false, message: "File is required" });
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });

  const entries = readImportEntries(file.buffer);
  if (entries.length === 0) {
    return res.status(400).json({ success: false, message: "No rows found" });
  }

  const barcodes = entries.map((entry) => entry.barcode).filter(Boolean);
  const existing = await Product.find({ barcode: { $in: barcodes }, branchId: req.branchId })
    .select("barcode originalBarcode name price isAvailable unit unitLabel isPromoted variants")
    .lean();
  const existingMap = new Map(
    existing
      .filter((p) => p.barcode)
      .map((p) => [p.barcode as string, { originalBarcode: p.originalBarcode, name: p.name, price: p.price, isAvailable: p.isAvailable, unit: p.unit, unitLabel: p.unitLabel, isPromoted: p.isPromoted, variants: p.variants }])
  );

  const { decisions, created, updated, skipped } = decideImportActions(entries, existingMap);
  const ops = [];

  for (const decision of decisions) {
    if (decision.action === "skip") continue;

    const update: Record<string, unknown> = {
      unit: decision.unit,
      unitLabel: decision.unitLabel || "",
      name: decision.name,
      price: decision.price,
      isAvailable: decision.hasStock,
      ...(decision.originalBarcode !== undefined ? { originalBarcode: decision.originalBarcode } : {}),
    };

    ops.push({
      updateOne: {
        filter: { barcode: decision.barcode, branchId: req.branchId },
        update: {
          $set: update,
          $setOnInsert: {
            barcode: decision.barcode,
            description: undefined,
            promoPrice: undefined,
            isPromoted: false,
            isPublic: false,
            isFeatured: false,
            categories: [],
            images: [],
            branchId: req.branchId,
          },
        },
        upsert: true,
      },
    });
  }

  if (ops.length === 0) {
    return res.status(200).json({ success: true, message: "No changes", data: { created, updated, skipped } });
  }

  await Product.bulkWrite(ops, { ordered: false });
  await AuditLog.create({
    user: req.user?._id,
    type: "products",
    action: "PRODUCTS_IMPORT",
    result: "SUCCESS",
    metadata: { created, updated, skipped, total: entries.length },
  });
  sendSuccess(res, { created, updated, skipped, total: entries.length }, "Products imported");
});
