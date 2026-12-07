import { catchAsync } from "../utils/catchAsync";
import { categoryReorderSchema, categorySchema } from "../validators/categoryValidators";
import { Types } from "mongoose";
import { Product } from "../models/Product";
import { Category } from "../models/Category";
import { sendSuccess } from "../utils/response";
import { getDefaultBranchId } from "../utils/branch";

export const getCategories = catchAsync(async (req, res) => {
  const { q, hasImage } = req.query as { q?: string; hasImage?: string };
  const branchId = req.branchId || (await getDefaultBranchId());
  if (!branchId) return res.status(400).json({ success: false, message: "Branch not configured" });
  const filter: Record<string, unknown> = {};
  filter.branchId = branchId;
  if (hasImage === "yes") {
    filter.imageUrl = { $exists: true, $nin: [null, ""] };
  }
  if (hasImage === "no") {
    filter.$or = [
      { imageUrl: { $exists: false } },
      { imageUrl: null },
      { imageUrl: "" },
    ];
  }
  if (q) {
    const searchFilter = [
      { name: { $regex: q, $options: "i" } },
      { description: { $regex: q, $options: "i" } },
    ];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchFilter }];
      delete filter.$or;
    } else {
      filter.$or = searchFilter;
    }
  }
  const paginated = req.query.page !== undefined || req.query.limit !== undefined;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const total = paginated ? await Category.countDocuments(filter) : 0;
  const query = Category.find(filter).sort({ sortOrder: 1, _id: 1 });
  if (paginated) query.skip((page - 1) * limit).limit(limit);
  const categories = await query;
  const counts = await Product.aggregate([
    { $match: { branchId: new Types.ObjectId(String(branchId)) } },
    { $project: { categories: { $setUnion: ["$categories", []] } } },
    { $unwind: "$categories" },
    { $group: { _id: "$categories", count: { $sum: 1 } } },
  ]);
  const countById = new Map(counts.map(entry => [String(entry._id), entry.count]));
  const items = categories.map(category => ({ ...category.toObject(), productCount: countById.get(String(category._id)) || 0 }));
  sendSuccess(res, paginated ? { items, total, page, limit, hasMore: page * limit < total } : items);
});

export const createCategory = catchAsync(async (req, res) => {
  const payload = categorySchema.parse(req.body);
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const last = await Category.findOne({ branchId: req.branchId }).sort({ sortOrder: -1 }).select("sortOrder");
  const category = await Category.create({ ...payload, branchId: req.branchId, sortOrder: (last?.sortOrder || 0) + 1 });
  sendSuccess(res, category, "Category created", 201);
});

export const updateCategory = catchAsync(async (req, res) => {
  const payload = categorySchema.partial().parse(req.body);
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const category = await Category.findOneAndUpdate(
    { _id: req.params.id, branchId: req.branchId },
    payload,
    { new: true }
  );
  if (!category) return res.status(404).json({ success: false, message: "Category not found" });
  sendSuccess(res, category, "Category updated");
});

export const deleteCategory = catchAsync(async (req, res) => {
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const deleted = await Category.findOneAndDelete({ _id: req.params.id, branchId: req.branchId });
  if (!deleted) return res.status(404).json({ success: false, message: "Category not found" });
  sendSuccess(res, deleted, "Category deleted");
});

export const reorderCategories = catchAsync(async (req, res) => {
  const { categoryIds, branchId } = categoryReorderSchema.parse(req.body);
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  if (branchId !== String(req.branchId)) return res.status(409).json({ success: false, message: "Branch changed. Refresh categories before reordering" });
  const categories = await Category.find({ branchId: req.branchId }).select("_id");
  const existing = new Set(categories.map(category => String(category._id)));
  if (categoryIds.length !== existing.size || categoryIds.some(id => !existing.has(id))) {
    return res.status(409).json({ success: false, message: "Category list changed. Refresh before reordering" });
  }
  if (categoryIds.length) await Category.bulkWrite(categoryIds.map((id, sortOrder) => ({
    updateOne: { filter: { _id: new Types.ObjectId(id), branchId }, update: { $set: { sortOrder } } },
  })));
  sendSuccess(res, { categoryIds }, "Category order saved");
});
