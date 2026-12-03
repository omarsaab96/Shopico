import { createHash } from "crypto";
import { Types } from "mongoose";
import { Order, IOrder } from "../models/Order";
import { Product, findProductVariant, getEffectiveVariantPrice, getVariantAttributes, isVariantAvailable } from "../models/Product";
import { Currency } from "../models/Currency";
import { Coupon } from "../models/Coupon";
import { assertStaffOrderAvailable } from "../utils/orderCancellation";
import { refundMoney } from "../utils/orderRefund";
import { settleOrderReplacement } from "./refundSettlementService";

export type ReplacementInput = {
  itemIndex: number; quantity: number; productId: string; variantId?: string; replacementQuantity: number;
};

function assertReplaceable(order: IOrder) {
  assertStaffOrderAvailable(order);
  if (order.isLocked) throw { status: 409, message: "Unlock this order before replacing items" };
  if (!order.acceptReplacements) throw { status: 400, message: "The customer has not approved replacements" };
  if (!["PENDING", "PROCESSING"].includes(order.status)) throw { status: 400, message: "Items can only be replaced while pending or processing" };
  if (order.refunds.some(entry => entry.settlementStatus === "PENDING") || order.replacements.some(entry => entry.settlementStatus === "PENDING")) {
    throw { status: 409, message: "Wait for pending adjustments to complete" };
  }
}

export async function findReplacementProducts(orderId: string, branchId: string, query: string) {
  const order = await Order.findOne({ _id: orderId, branchId });
  if (!order) throw { status: 404, message: "Order not found" };
  assertReplaceable(order);
  const q = query.trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return Product.find({ branchId, isAvailable: true, isPublic: { $ne: false }, ...(q ? { $or: [{ name: { $regex: q, $options: "i" } }, { barcode: { $regex: q, $options: "i" } }] } : {}) })
    .select("name price promoPrice isPromoted images variants unit unitLabel isAvailable isPublic")
    .sort({ name: 1 }).limit(30).lean();
}

async function context(order: IOrder, input: ReplacementInput) {
  assertReplaceable(order);
  const item = order.items[input.itemIndex];
  if (!Number.isInteger(input.itemIndex) || !item || !Number.isSafeInteger(input.quantity) || input.quantity <= 0 || input.quantity > item.quantity - (item.refundedQuantity || 0)) {
    throw { status: 400, message: "Invalid quantity to replace" };
  }
  if (!Number.isSafeInteger(input.replacementQuantity) || input.replacementQuantity <= 0) throw { status: 400, message: "Choose a positive replacement quantity" };
  const product = await Product.findOne({ _id: input.productId, branchId: order.branchId });
  if (!product) throw { status: 404, message: "Replacement product not found in this branch" };
  const variant = findProductVariant(product, input.variantId);
  if ((input.variantId && !variant) || (product.variants.length && !input.variantId)) throw { status: 400, message: "Choose a replacement variant" };
  if (!isVariantAvailable(product, variant)) throw { status: 400, message: "Replacement is unavailable" };
  const primary = await Currency.findOne({ branchId: order.branchId, isPrimary: true });
  const currency = order.currency ? await Currency.findOne({ _id: order.currency, branchId: order.branchId }) : primary;
  if (!primary || !currency) throw { status: 400, message: "Order currency not configured" };
  const rate = order.currencyExchangeRate ?? (currency.isPrimary ? 1 : currency.exchangeRate);
  if (!Number.isFinite(rate) || rate <= 0) throw { status: 400, message: "Invalid order exchange rate" };
  // Order totals and product prices are stored in branch primary currency.
  const price = refundMoney(getEffectiveVariantPrice(product, variant));
  if (!Number.isFinite(price) || price < 0) throw { status: 400, message: "Invalid replacement price" };
  let deliveryDiscount = order.deliveryDiscount;
  if (deliveryDiscount === undefined) {
    const codes = order.couponCodes?.length ? order.couponCodes : order.couponCode ? [order.couponCode] : [];
    const freeDelivery = codes.length && await Coupon.exists({ branchId: order.branchId, code: { $in: codes }, freeDelivery: true });
    deliveryDiscount = freeDelivery ? Math.min(order.deliveryFee, order.couponDiscount || 0) : 0;
  }
  deliveryDiscount = Math.min(order.deliveryFee, Math.max(0, deliveryDiscount));
  const gross = refundMoney(item.price * input.quantity);
  const discountRate = order.subtotal > 0 ? Math.min(1, Math.max(0, order.discount - deliveryDiscount) / order.subtotal) : 0;
  const removedDiscount = refundMoney(gross * discountRate);
  const originalAmount = refundMoney(gross - removedDiscount);
  const replacementAmount = refundMoney(price * input.replacementQuantity);
  const subtotal = refundMoney(order.subtotal - gross + replacementAmount);
  const discount = refundMoney(Math.max(deliveryDiscount, order.discount - removedDiscount));
  const total = refundMoney(Math.max(0, subtotal + order.deliveryFee - discount));
  const difference = refundMoney(total - order.total);
  if (![gross, subtotal, total, replacementAmount].every(Number.isFinite) || subtotal < 0) throw { status: 409, message: "Order totals are inconsistent" };
  const paid = order.paymentStatus === "CONFIRMED";
  const balance = refundMoney((order.replacementBalanceDue || 0) + difference);
  // Offset uncollected replacement charges before issuing a wallet credit.
  const credit = paid ? Math.max(0, -balance) : 0;
  const balanceDue = Math.max(0, balance);
  const walletAmount = refundMoney(credit / rate);
  const variantName = Object.values(variant?.attributes || {}).join(" / ");
  const replacementName = [product.name, variantName].filter(Boolean).join(" / ");
  const couponShare = Math.max(0, (order.couponDiscount || 0) - deliveryDiscount);
  const couponDiscount = refundMoney(Math.max(deliveryDiscount, (order.couponDiscount || 0) - (order.subtotal > 0 ? couponShare * gross / order.subtotal : 0)));
  const preview = {
    originalAmount, replacementAmount, difference, price, newTotal: total,
    walletAmount, walletCurrency: currency, walletCredit: credit, balanceDue,
    cashToCollect: paid ? balanceDue : total, replacementName,
    replacementUnit: product.unit || "piece", replacementUnitLabel: product.unitLabel,
  };
  const token = createHash("sha256").update(JSON.stringify({ input: [input.itemIndex, input.quantity, input.productId, input.variantId || null, input.replacementQuantity], version: order.get("__v"), total: order.total, payment: order.paymentStatus, preview, productVersion: product.updatedAt, primary: String(primary._id) })).digest("hex");
  return { ...preview, token, subtotal, discount, couponDiscount, deliveryDiscount, rate, product, variant, currency, primary };
}

export async function previewOrderReplacement(orderId: string, branchId: string, input: ReplacementInput) {
  const order = await Order.findOne({ _id: orderId, branchId });
  if (!order) throw { status: 404, message: "Order not found" };
  const result = await context(order, input);
  const { product, variant, primary, currency, subtotal, discount, couponDiscount, deliveryDiscount, rate, ...preview } = result;
  return preview;
}

export async function replaceOrderItem(orderId: string, branchId: string, actor: Types.ObjectId, input: ReplacementInput & { requestId: string; expectedPreview: string }) {
  const order = await Order.findOne({ _id: orderId, branchId });
  if (!order) throw { status: 404, message: "Order not found" };
  assertStaffOrderAvailable(order);
  const previous = order.replacements.find(entry => entry.requestId === input.requestId);
  if (previous) {
    if (previous.itemIndex !== input.itemIndex || previous.quantity !== input.quantity || String(previous.productId) !== input.productId || String(previous.variantId || "") !== (input.variantId || "") || previous.replacementQuantity !== input.replacementQuantity) throw { status: 409, message: "Replacement request already used" };
  } else {
    const request: ReplacementInput = { itemIndex: input.itemIndex, quantity: input.quantity, productId: input.productId, ...(input.variantId ? { variantId: input.variantId } : {}), replacementQuantity: input.replacementQuantity };
    const result = await context(order, request);
    if (result.token !== input.expectedPreview) throw { status: 409, message: "Order or product price changed. Preview the replacement again" };
    const item = order.items[input.itemIndex];
    const original = await Product.findById(item.product).select("name");
    // Keep line indexes stable for existing refund history; retain refunded units.
    item.quantity -= input.quantity;
    const replacementIndex = order.items.length;
    order.items.push({ product: result.product._id, variantId: result.variant?._id, variantAttributes: getVariantAttributes(result.variant), unit: result.product.unit || "piece", unitLabel: result.product.unitLabel, quantity: input.replacementQuantity, price: result.price, refundedQuantity: 0 });
    order.subtotal = result.subtotal;
    order.discount = result.discount;
    order.couponDiscount = result.couponDiscount;
    order.deliveryDiscount = result.deliveryDiscount;
    order.total = result.newTotal;
    order.currencyExchangeRate = result.rate;
    order.replacementBalanceDue = result.balanceDue;
    order.replacementWalletCredit = refundMoney((order.replacementWalletCredit || 0) + result.walletCredit);
    order.replacements.push({
      requestId: input.requestId, itemIndex: input.itemIndex, quantity: input.quantity,
      originalName: [original?.name || "Unknown product", ...Object.values(item.variantAttributes || {})].join(" / "),
      replacementName: result.replacementName, replacementIndex, productId: result.product._id, variantId: result.variant?._id,
      replacementQuantity: input.replacementQuantity, originalAmount: result.originalAmount, replacementAmount: result.replacementAmount,
      difference: result.difference, walletAmount: result.walletAmount, currency: result.currency._id, primaryCurrency: result.primary._id,
      balanceDue: result.balanceDue, actor, at: new Date(), settlementStatus: "PENDING",
    });
    try {
      order.$locals.notifyStaff = false;
      await order.save();
    } catch (error: any) {
      if (error?.name !== "VersionError") throw error;
      // A retry with this request ID resolves whether the concurrent writer was us.
      const saved = await Order.exists({ _id: orderId, branchId, replacements: { $elemMatch: {
        requestId: input.requestId, itemIndex: input.itemIndex, quantity: input.quantity,
        productId: input.productId, replacementQuantity: input.replacementQuantity,
        ...(input.variantId ? { variantId: input.variantId } : { variantId: { $exists: false } }),
      } } });
      if (!saved) throw { status: 409, message: "Order changed. Preview the replacement again" };
    }
  }
  try { await settleOrderReplacement(orderId, branchId, input.requestId); }
  catch { console.warn("Replacement settlement pending", { orderId, requestId: input.requestId }); }
}
