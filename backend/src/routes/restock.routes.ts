import { Router } from "express";
import { z } from "zod";
import { authenticate, authorize, requirePermissions } from "../middleware/auth";
import { requireBranchContext } from "../middleware/branch";
import { catchAsync } from "../utils/catchAsync";
import { sendSuccess, sendError } from "../utils/response";
import { Product } from "../models/Product";
import { RestockRequest } from "../models/RestockRequest";

const objectId = z.string().regex(/^[a-f\d]{24}$/i);
export const restockSchema = z.object({
  productId: objectId,
  quantity: z.number().finite().positive().max(1e9),
  unit: z.enum(["piece", "box", "g", "kg", "ml", "l"]),
  note: z.string().trim().max(500).default(""),
}).refine(input => !["piece", "box"].includes(input.unit) || Number.isInteger(input.quantity), "Pieces and boxes require whole quantities");
const router = Router();
router.use(authenticate, authorize("admin", "manager", "staff"), requireBranchContext);
router.post("/", requirePermissions("restocks:create"), catchAsync(async (req, res) => {
  const input = restockSchema.parse(req.body);
  const product = await Product.findOne({ _id: input.productId, branchId: req.branchId });
  if (!product) return sendError(res, "Product not found in this branch", 404);
  const request = await RestockRequest.create({ ...input, product: product._id, productName: product.name,
    barcode: product.originalBarcode || product.barcode, branchId: req.branchId, requestedBy: req.user!._id });
  sendSuccess(res, request, "Restock requested", 201);
}));
router.get("/", requirePermissions("restocks:view"), catchAsync(async (req, res) => {
  const page = z.coerce.number().int().min(1).max(100000).default(1).parse(req.query.page);
  const status = z.enum(["PENDING", "ACQUIRED", "CANCELLED"]).optional().parse(req.query.status);
  const filter = { branchId: req.branchId, ...(status ? { status } : {}) };
  const [items, total] = await Promise.all([
    RestockRequest.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 50).limit(50)
      .populate("requestedBy", "name").populate("resolvedBy", "name").populate("product", "name images"),
    RestockRequest.countDocuments(filter),
  ]);
  sendSuccess(res, { items, total, page });
}));
router.patch("/:id", requirePermissions("restocks:view", "restocks:manage"), catchAsync(async (req, res) => {
  const id = objectId.parse(req.params.id);
  const { status } = z.object({ status: z.enum(["ACQUIRED", "CANCELLED"]) }).parse(req.body);
  const updated = await RestockRequest.findOneAndUpdate({ _id: id, branchId: req.branchId, status: "PENDING" },
    { $set: { status, resolvedBy: req.user!._id, resolvedAt: new Date() } }, { new: true });
  if (!updated) return sendError(res, "Request is unavailable or already resolved. Refresh the list.", 409);
  sendSuccess(res, updated);
}));
router.delete("/:id", authorize("admin"), catchAsync(async (req, res) => {
  const id = objectId.parse(req.params.id);
  const deleted = await RestockRequest.findOneAndDelete({ _id: id, branchId: req.branchId });
  if (!deleted) return sendError(res, "Restock request not found", 404);
  sendSuccess(res, { deleted: true });
}));
export default router;
