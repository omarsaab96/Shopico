import { Product } from "../models/Product";
import { Category } from "../models/Category";
import { z } from "zod";
import { Router } from "express";
import { authenticate, authorize, requirePermissions } from "../middleware/auth";
import { requireBranchContext } from "../middleware/branch";
import { catchAsync } from "../utils/catchAsync";
import { sendSuccess } from "../utils/response";
import { User } from "../models/User";
import { NotificationCampaign } from "../models/NotificationCampaign";
import { audienceSchema, campaignSchema, campaignRecipients, queueCampaign } from "../notifications/campaigns";
const router = Router();
router.use(authenticate, authorize("admin", "manager", "staff"), (req, res, next) => {
  if (req.user?.role === "admin") return next();
  return requirePermissions("notifications:send")(req, res, next);
}, requireBranchContext);
router.get("/", catchAsync(async (req, res) => {
  sendSuccess(res, await NotificationCampaign.find({ branchId: req.branchId }).sort({ createdAt: -1 }).limit(30).lean());
}));
router.get("/customers", catchAsync(async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const paged = req.query.paged === "true";
  const cursor = typeof req.query.cursor === "string" && /^[a-f0-9]{24}$/i.test(req.query.cursor) ? req.query.cursor : undefined;
  const customers = await User.find({ deletedAt: null, role: "customer", branchIds: req.branchId,
    ...(q ? { $or: ["name", "email", "phone"].map(field => ({ [field]: { $regex: escaped, $options: "i" } })) } : {}),
    ...(paged && cursor ? { _id: { $gt: cursor } } : {}),
  }).select("name email phone").sort(paged ? { _id: 1 } : { name: 1 }).limit(paged ? 51 : 30).lean();
  sendSuccess(res, paged ? { items: customers.slice(0, 50), nextCursor: customers.length > 50 ? String(customers[49]._id) : null } : customers);
}));
router.get("/destinations", catchAsync(async (req, res) => {
  const kind = z.enum(["PRODUCT", "CATEGORY"]).parse(req.query.kind);
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const filter = { branchId: req.branchId, ...(q ? { name: { $regex: escaped, $options: "i" } } : {}) };
  const results = kind === "PRODUCT" ? await Product.find(filter).select("name").sort({ name: 1 }).limit(30).lean()
    : await Category.find(filter).select("name").sort({ name: 1 }).limit(30).lean();
  sendSuccess(res, results);
}));
router.post("/preview", catchAsync(async (req, res) => {
  const audience = audienceSchema.parse(req.body.audience);
  sendSuccess(res, { count: (await campaignRecipients(req.branchId!, audience)).length });
}));
router.post("/", catchAsync(async (req, res) => {
  await queueCampaign(req.branchId!, req.user!._id, campaignSchema.parse(req.body));
  sendSuccess(res, { queued: true }, "Notification queued", 202);
}));
export default router;
