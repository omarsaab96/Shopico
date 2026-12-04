import { listReplacementProducts, previewItemReplacement, adminReplaceItem } from "../controllers/orderController";
import { adminDeleteOrder, setOrderLock } from "../controllers/orderController";
import { cancelOrder, skipCancellationWindow } from "../controllers/orderController";
import { previewItemRefund, adminRefundItem } from "../controllers/orderController";
import { Router } from "express";
import {
  adminUpdateOrder,
  adminUpdateOrderDetails,
  assignDriver,
  createOrderHandler,
  estimateDelivery,
  getOrder,
  listDriverOrders,
  listOrders,
  listOrdersAdmin,
  rateDriver,
  updateDriverLocation,
  updateDriverStatus,
} from "../controllers/orderController";
import { authenticate, authorize, requirePermissions } from "../middleware/auth";
import { attachBranchContext, requireBranchContext } from "../middleware/branch";
import { User } from "../models/User";
import { catchAsync } from "../utils/catchAsync";
import { sendSuccess } from "../utils/response";

const router = Router();

router.get("/", authenticate, attachBranchContext, listOrders);
router.get("/driver", authenticate, authorize("driver"), listDriverOrders);
router.get("/drivers", authenticate, authorize("admin", "manager", "staff"), requirePermissions("orders:view", "orders:update"), requireBranchContext, catchAsync(async (req, res) => {
  const drivers = await User.find({ deletedAt: null, role: "driver", branchIds: req.branchId }).select("name driverStatus").sort({ name: 1 });
  sendSuccess(res, drivers);
}));
router.get(
  "/admin",
  authenticate,
  authorize("admin", "manager", "staff"),
  requirePermissions("orders:view"),
  requireBranchContext,
  listOrdersAdmin
);
router.get("/:id", authenticate, attachBranchContext, getOrder);
router.post("/delivery-estimate", authenticate, requireBranchContext, estimateDelivery);
router.post("/", authenticate, requireBranchContext, createOrderHandler);
router.post("/:id/cancel", authenticate, authorize("customer"), cancelOrder);
router.post("/:id/skip-cancellation", authenticate, skipCancellationWindow);
router.get("/:id/replacement-products", authenticate, authorize("admin", "manager", "staff"), requirePermissions("orders:view", "orders:update"), requireBranchContext, listReplacementProducts);
router.post("/:id/replace-item/preview", authenticate, authorize("admin", "manager", "staff"), requirePermissions("orders:view", "orders:update"), requireBranchContext, previewItemReplacement);
router.post("/:id/replace-item", authenticate, authorize("admin", "manager", "staff"), requirePermissions("orders:view", "orders:update"), requireBranchContext, adminReplaceItem);
router.post("/:id/refund-item/preview", authenticate, authorize("admin", "manager", "staff"), requirePermissions("orders:view", "orders:update"), requireBranchContext, previewItemRefund);
router.post("/:id/refund-item", authenticate, authorize("admin", "manager", "staff"), requirePermissions("orders:view", "orders:update"), requireBranchContext, adminRefundItem);
router.delete("/:id", authenticate, authorize("admin"), requireBranchContext, adminDeleteOrder);
router.put("/:id/lock", authenticate, authorize("admin"), requireBranchContext, setOrderLock);
router.put("/:id", authenticate, authorize("admin", "manager", "staff"), requirePermissions("orders:view", "orders:update"), requireBranchContext, adminUpdateOrderDetails);
router.put("/:id/status", authenticate, authorize("admin", "manager", "staff"), requirePermissions("orders:view", "orders:update"), requireBranchContext, adminUpdateOrder);
router.put(
  "/:id/assign-driver",
  authenticate,
  authorize("admin", "manager", "staff"),
  requirePermissions("orders:view", "orders:update"),
  requireBranchContext,
  assignDriver
);
router.put("/:id/driver-location", authenticate, authorize("driver", "admin", "manager", "staff"), updateDriverLocation);
router.put("/:id/driver-status", authenticate, authorize("driver"), updateDriverStatus);
router.post("/:id/driver-rating", authenticate, authorize("customer"), requireBranchContext, rateDriver);

export default router;
