import { findReplacementProducts, previewOrderReplacement, replaceOrderItem } from "../services/orderReplacementService";
import { replacementPreviewSchema, replacementItemSchema } from "../validators/orderValidators";
import { Order } from "../models/Order";
import { cancelCustomerOrder, skipCustomerCancellationWindow } from "../services/orderCancellationService";
import { previewOrderItemRefund, refundOrderItem } from "../services/orderRefundService";
import { refundItemPreviewSchema, refundItemSchema } from "../validators/orderValidators";
import { catchAsync } from "../utils/catchAsync";
import {
  assignDriverSchema,
  createOrderSchema,
  deliveryEstimateSchema,
  driverLocationSchema,
  driverStatusSchema,
  rateDriverSchema,
  updateOrderDetailsSchema,
  updateOrderStatusSchema,
} from "../validators/orderValidators";
import {
  deleteOrder,
  assignDriverToOrder,
  createOrder,
  estimateOrderDelivery,
  getAllOrders,
  getOrderById,
  getOrdersForUser,
  getOrdersForDriver,
  rateDriverForOrder,
  updateOrderDetails,
  updateOrderDriverLocation,
  updateOrderStatus,
  updateOrderStatusAsDriver,
} from "../services/orderService";
import { sendSuccess } from "../utils/response";
import { AuthRequest } from "../types/auth";

export const listOrders = catchAsync(async (req: AuthRequest, res) => {
  const branchId = req.user?.role === "customer" ? undefined : req.branchId;
  const { currencyId } = req.query as { currencyId?: string };
  if (req.user?.role !== "customer" && !branchId) {
    return res.status(400).json({ success: false, message: "Branch access required" });
  }
  const orders = await getOrdersForUser(req.user!._id, branchId, currencyId, req.branchId);
  sendSuccess(res, orders);
});

export const listDriverOrders = catchAsync(async (req: AuthRequest, res) => {
  const orders = await getOrdersForDriver(req.user!._id);
  sendSuccess(res, orders);
});

export const listOrdersAdmin = catchAsync(async (req, res) => {
  const { q, status, paymentStatus, from, to, currencyId } = req.query as {
    q?: string;
    status?: string;
    paymentStatus?: string;
    from?: string;
    to?: string;
    currencyId?: string;
  };
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const orders = await getAllOrders({ q, status, paymentStatus, from, to, currencyId, branchId: req.branchId });
  sendSuccess(res, orders);
});

export const getOrder = catchAsync(async (req: AuthRequest, res) => {
  const isCustomer = req.user?.role === "customer";
  const isDriver = req.user?.role === "driver";
  const branchId = isCustomer || isDriver ? undefined : req.branchId;
  if (!isCustomer && !isDriver && !branchId) {
    return res.status(400).json({ success: false, message: "Branch access required" });
  }
  const order = await getOrderById(req.params.id, isCustomer ? req.user!._id : undefined, branchId, isDriver ? req.user!._id : undefined);
  if (!order) return res.status(404).json({ success: false, code: isDriver ? "ORDER_NOT_ASSIGNED" : "ORDER_NOT_FOUND", message: isDriver ? "This order is no longer assigned to you" : "Order not found" });
  sendSuccess(res, { ...order.toObject(), serverTime: new Date() });
});

export const createOrderHandler = catchAsync(async (req: AuthRequest, res) => {
  const payload = createOrderSchema.parse(req.body);
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const order = await createOrder(req.user!._id, req.branchId, payload);
  sendSuccess(res, order, "Order created", 201);
});

export const estimateDelivery = catchAsync(async (req: AuthRequest, res) => {
  const payload = deliveryEstimateSchema.parse(req.body);
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const estimate = await estimateOrderDelivery(req.user!._id, req.branchId, payload);
  sendSuccess(res, estimate);
});

export const adminUpdateOrder = catchAsync(async (req, res) => {
  const payload = updateOrderStatusSchema.parse(req.body);
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const order = await updateOrderStatus(req.params.id, payload.status, payload.paymentStatus, req.branchId, payload.driverId, undefined, req.user!._id);
  sendSuccess(res, order, "Order updated");
});

export const assignDriver = catchAsync(async (req: AuthRequest, res) => {
  const payload = assignDriverSchema.parse(req.body);
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const order = await assignDriverToOrder(req.params.id, payload.driverId, req.branchId);
  sendSuccess(res, order, "Driver assigned");
});

export const adminUpdateOrderDetails = catchAsync(async (req, res) => {
  const payload = updateOrderDetailsSchema.parse(req.body);
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const order = await updateOrderDetails(req.params.id, payload, req.branchId);
  sendSuccess(res, order, "Order updated");
});

export const updateDriverLocation = catchAsync(async (req: AuthRequest, res) => {
  const payload = driverLocationSchema.parse(req.body);
  const isPrivileged = ["admin", "manager", "staff"].includes(req.user?.role || "");
  const order = await updateOrderDriverLocation(req.params.id, req.user!._id, payload.lat, payload.lng, isPrivileged);
  sendSuccess(res, order, "Driver location updated");
});

export const updateDriverStatus = catchAsync(async (req: AuthRequest, res) => {
  const payload = driverStatusSchema.parse(req.body);
  const order = await updateOrderStatusAsDriver(req.params.id, req.user!._id, payload.status);
  sendSuccess(res, order, "Order updated");
});

export const rateDriver = catchAsync(async (req: AuthRequest, res) => {
  const payload = rateDriverSchema.parse(req.body);
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const order = await rateDriverForOrder(req.params.id, req.user!._id, payload.rating, req.branchId);
  sendSuccess(res, order, "Driver rated");
});

export const previewItemRefund = catchAsync(async (req, res) => {
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const payload = refundItemPreviewSchema.parse(req.body);
  sendSuccess(res, await previewOrderItemRefund(req.params.id, req.branchId, payload.itemIndex, payload.quantity));
});

export const adminRefundItem = catchAsync(async (req, res) => {
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const payload = refundItemSchema.parse(req.body);
  await refundOrderItem(req.params.id, req.branchId, req.user!._id, payload);
  sendSuccess(res, await getOrderById(req.params.id, undefined, req.branchId), "Item refunded");
});

export const cancelOrder = catchAsync(async (req: AuthRequest, res) => {
  await cancelCustomerOrder(req.params.id, req.user!._id);
  const order = await getOrderById(req.params.id, req.user!._id);
  sendSuccess(res, order ? { ...order.toObject(), serverTime: new Date() } : order, "Order cancelled");
});

export const skipCancellationWindow = catchAsync(async (req: AuthRequest, res) => {
  await skipCustomerCancellationWindow(req.params.id, req.user!._id);
  const order = await getOrderById(req.params.id, req.user!._id);
  sendSuccess(res, order ? { ...order.toObject(), serverTime: new Date() } : order, "Cancellation window skipped");
});

export const setOrderLock = catchAsync(async (req: AuthRequest, res) => {
  if (typeof req.body?.isLocked !== "boolean") return res.status(400).json({ success: false, message: "isLocked must be a boolean" });
  const order = await Order.findOne({ _id: req.params.id, branchId: req.branchId });
  if (!order) return res.status(404).json({ success: false, message: "Order not found" });
  if (req.body.isLocked && (order.refunds.some(refund => refund.settlementStatus === "PENDING") || order.replacements.some(entry => entry.settlementStatus === "PENDING"))) {
    return res.status(409).json({ success: false, message: "Wait for pending refunds to complete before locking this order" });
  }
  order.isLocked = req.body.isLocked;
  order.lockedAt = order.isLocked ? new Date() : null;
  order.lockedBy = order.isLocked ? req.user!._id : null;
  order.$locals.changingOrderLock = true;
  await order.save();
  sendSuccess(res, order, order.isLocked ? "Order locked" : "Order unlocked");
});

export const adminDeleteOrder = catchAsync(async (req: AuthRequest, res) => {
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  await deleteOrder(req.params.id, req.branchId);
  sendSuccess(res, null, "Order deleted");
});

export const listReplacementProducts = catchAsync(async (req, res) => {
  if (!req.branchId) return res.status(400).json({ message: "Branch access required" });
  sendSuccess(res, await findReplacementProducts(req.params.id, req.branchId, String(req.query.q || "")));
});
export const previewItemReplacement = catchAsync(async (req, res) => {
  if (!req.branchId) return res.status(400).json({ message: "Branch access required" });
  sendSuccess(res, await previewOrderReplacement(req.params.id, req.branchId, replacementPreviewSchema.parse(req.body)));
});
export const adminReplaceItem = catchAsync(async (req, res) => {
  if (!req.branchId) return res.status(400).json({ message: "Branch access required" });
  await replaceOrderItem(req.params.id, req.branchId, req.user!._id, replacementItemSchema.parse(req.body));
  sendSuccess(res, await getOrderById(req.params.id, undefined, req.branchId), "Item replaced");
});
