import { DriverDeliveryConflictError, SINGLE_DRIVER_DELIVERY_INDEX } from "../utils/driverDelivery";
import { ProductUnit } from "../utils/productUnits";
import type { DeliveryPricingBreakdown } from "../utils/deliveryFee";
import { notificationOutbox } from "../notifications/outbox";
import mongoose, { Document, Schema, Types } from "mongoose";
import { OrderStatus, PaymentMethod } from "../types";

export interface IOrderItem {
  product: Types.ObjectId | string;
  variantId?: Types.ObjectId | string;
  variantAttributes?: Record<string, string>;
  unit?: ProductUnit;
  unitLabel?: string;
  quantity: number;
  price: number;
  refundedQuantity?: number;
}

export interface IOrderRefund {
  kind?: "CUSTOMER_CANCELLATION";
  requestId: string;
  itemIndex: number;
  quantity: number;
  amount: number;
  walletAmount: number;
  currency?: Types.ObjectId | string;
  disposition: "WALLET" | "TOTAL_REDUCTION";
  primaryCurrency?: Types.ObjectId | string;
  settlementStatus: "PENDING" | "COMPLETED";
  cancelledOrder?: boolean;
  notificationSent?: boolean;
  actor: Types.ObjectId | string;
  at: Date;
}

export interface IOrderReplacement {
  notificationSent?: boolean;
  requestId: string;
  itemIndex: number;
  quantity: number;
  originalName: string;
  replacementName: string;
  replacementIndex: number;
  productId: Types.ObjectId | string;
  variantId?: Types.ObjectId | string;
  replacementQuantity: number;
  originalAmount: number;
  replacementAmount: number;
  difference: number;
  walletAmount: number;
  currency: Types.ObjectId | string;
  primaryCurrency: Types.ObjectId | string;
  balanceDue: number;
  actor: Types.ObjectId | string;
  at: Date;
  settlementStatus: "PENDING" | "COMPLETED";
}

export interface IOrderStatusEntry {
  status: OrderStatus;
  at: Date;
  actor?: Types.ObjectId | string;
}

export interface IOrderDriverLocation {
  lat?: number;
  lng?: number;
  updatedAt: Date;
}

export interface ICashSettlement {
  requestId: string;
  driver: Types.ObjectId | string;
  actor: Types.ObjectId | string;
  amount: number;
  currency: Types.ObjectId | string;
  at: Date;
  note?: string;
}

export interface IOrder extends Document {
  fulfillmentType: "DELIVERY" | "PICKUP";
  isLocked: boolean;
  lockedAt?: Date | null;
  lockedBy?: Types.ObjectId | string | null;
  openingStatus?: { isOpen: boolean; nextOpeningAt: string | null; timeZone: string };
  user: Types.ObjectId | string;
  createdBy?: Types.ObjectId | string;
  items: IOrderItem[];
  branchId: Types.ObjectId | string;
  currency?: Types.ObjectId | string;
  currencyExchangeRate?: number;
  deliveryDiscount?: number;
  replacementBalanceDue: number;
  replacementWalletCredit: number;
  replacements: IOrderReplacement[];
  refundTotal: number;
  refunds: IOrderRefund[];
  addressRef?: Types.ObjectId | string | null;
  driverId?: Types.ObjectId | string;
  driverLocation?: IOrderDriverLocation | null;
  driverReadyAt?: Date | null;
  driverStartedAt?: Date | null;
  driverStartedBy?: Types.ObjectId | string | null;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: "PENDING" | "CONFIRMED";
  cashSettlement?: ICashSettlement | null;
  address: string;
  driverRating?: number | null;
  driverRatedAt?: Date | null;
  lat?: number;
  lng?: number;
  notes?: string;
  acceptReplacements?: boolean;
  subtotal: number;
  deliveryFee: number;
  deliveryPricing?: DeliveryPricingBreakdown | null;
  deliveryDistanceKm: number;
  discount: number;
  couponCode?: string;
  couponCodes?: string[];
  couponDiscount?: number;
  total: number;
  rewardApplied: boolean;
  statusHistory: IOrderStatusEntry[];
  cancellationUntil?: Date;
  cancelledByCustomer?: boolean;
  walletDebitAmount?: number;
  walletDebitCurrency?: Types.ObjectId;
  walletPrimaryCurrency?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const OrderItemSchema = new Schema<IOrderItem>(
  {
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    variantId: { type: Schema.Types.ObjectId },
    variantAttributes: { type: Schema.Types.Mixed },
    unit: { type: String, enum: ["piece", "g", "ml"], default: "piece" },
    unitLabel: { type: String },
    quantity: { type: Number, required: true },
    price: { type: Number, required: true },
    refundedQuantity: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const StatusEntrySchema = new Schema<IOrderStatusEntry>(
  {
    status: { type: String, required: true },
    at: { type: Date, default: Date.now },
    actor: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { _id: false }
);

const DriverLocationSchema = new Schema<IOrderDriverLocation>(
  {
    lat: { type: Number },
    lng: { type: Number },
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const OrderSchema = new Schema<IOrder>(
  {
    fulfillmentType: { type: String, enum: ["DELIVERY", "PICKUP"], default: "DELIVERY", immutable: true },
    isLocked: { type: Boolean, default: false },
    lockedAt: { type: Date, default: null },
    lockedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    openingStatus: { isOpen: Boolean, nextOpeningAt: String, timeZone: String },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", immutable: true },
    items: { type: [OrderItemSchema], required: true },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true, index: true },
    currency: { type: Schema.Types.ObjectId, ref: "Currency" },
    currencyExchangeRate: { type: Number },
    deliveryDiscount: { type: Number },
    cancellationUntil: { type: Date },
    cancelledByCustomer: { type: Boolean, default: false },
    walletDebitAmount: { type: Number },
    walletDebitCurrency: { type: Schema.Types.ObjectId, ref: "Currency" },
    walletPrimaryCurrency: { type: Schema.Types.ObjectId, ref: "Currency" },
    replacementBalanceDue: { type: Number, default: 0, min: 0 },
    replacementWalletCredit: { type: Number, default: 0, min: 0 },
    replacements: { type: [new Schema<IOrderReplacement>({
      requestId: { type: String, required: true },
      itemIndex: Number, quantity: Number, originalName: String, replacementName: String,
      replacementIndex: Number, productId: { type: Schema.Types.ObjectId, ref: "Product" },
      variantId: Schema.Types.ObjectId, replacementQuantity: Number,
      originalAmount: Number, replacementAmount: Number, difference: Number,
      walletAmount: Number, currency: { type: Schema.Types.ObjectId, ref: "Currency" },
      primaryCurrency: { type: Schema.Types.ObjectId, ref: "Currency" },
      balanceDue: Number, actor: { type: Schema.Types.ObjectId, ref: "User" },
      at: { type: Date, default: Date.now },
      settlementStatus: { type: String, enum: ["PENDING", "COMPLETED"], default: "PENDING" },
      notificationSent: { type: Boolean, default: false },
    }, { _id: false })], default: [] },
    refundTotal: { type: Number, default: 0 },
    refunds: { type: [new Schema<IOrderRefund>({
      kind: { type: String, enum: ["CUSTOMER_CANCELLATION"] },
      requestId: { type: String, required: true },
      itemIndex: { type: Number, required: true },
      quantity: { type: Number, required: true },
      amount: { type: Number, required: true },
      walletAmount: { type: Number, required: true },
      currency: { type: Schema.Types.ObjectId, ref: "Currency" },
      disposition: { type: String, enum: ["WALLET", "TOTAL_REDUCTION"], required: true },
      primaryCurrency: { type: Schema.Types.ObjectId, ref: "Currency" },
      settlementStatus: { type: String, enum: ["PENDING", "COMPLETED"], default: "COMPLETED" },
      cancelledOrder: { type: Boolean, default: false },
      notificationSent: { type: Boolean, default: false },
      actor: { type: Schema.Types.ObjectId, ref: "User", required: true },
      at: { type: Date, default: Date.now },
    }, { _id: false })], default: [] },
    addressRef: { type: Schema.Types.ObjectId, ref: "Address", default: null },
    driverId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    driverReadyAt: { type: Date, default: null },
    driverStartedAt: { type: Date, default: null },
    driverStartedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    driverLocation: { type: DriverLocationSchema, default: null },
    status: { type: String, enum: ["PENDING", "PROCESSING", "SHIPPING", "DELIVERED", "CANCELLED"], default: "PENDING" },
    paymentMethod: { type: String, required: true },
    paymentStatus: { type: String, enum: ["PENDING", "CONFIRMED"], default: "PENDING" },
    cashSettlement: { type: new Schema<ICashSettlement>({
      requestId: { type: String, required: true },
      driver: { type: Schema.Types.ObjectId, ref: "User", required: true },
      actor: { type: Schema.Types.ObjectId, ref: "User", required: true },
      amount: { type: Number, required: true, min: 0 },
      currency: { type: Schema.Types.ObjectId, ref: "Currency", required: true },
      at: { type: Date, required: true },
      note: { type: String },
    }, { _id: false }), default: null },
    address: { type: String, required: true },
    driverRating: { type: Number, default: null, min: 1, max: 5 },
    driverRatedAt: { type: Date, default: null },
    lat: { type: Number },
    lng: { type: Number },
    notes: { type: String },
    acceptReplacements: { type: Boolean },
    subtotal: { type: Number, required: true },
    deliveryFee: { type: Number, required: true },
    deliveryPricing: { type: Schema.Types.Mixed, default: null },
    deliveryDistanceKm: { type: Number, required: true },
    discount: { type: Number, default: 0 },
    couponCode: { type: String },
    couponCodes: { type: [String], default: [] },
    couponDiscount: { type: Number, default: 0 },
    total: { type: Number, required: true },
    rewardApplied: { type: Boolean, default: false },
    statusHistory: { type: [StatusEntrySchema], default: [] },
  },
  { timestamps: true, optimisticConcurrency: true }
);

OrderSchema.index({ "refunds.settlementStatus": 1 });
OrderSchema.index({ "replacements.settlementStatus": 1 });
OrderSchema.index({ branchId: 1, paymentMethod: 1, status: 1, paymentStatus: 1, driverId: 1 });
OrderSchema.index({ branchId: 1, "cashSettlement.at": -1 });

// Driver IDs are global, so this also prevents overlapping deliveries across branches.
OrderSchema.index({ driverId: 1 }, {
  name: SINGLE_DRIVER_DELIVERY_INDEX,
  unique: true,
  partialFilterExpression: { status: "SHIPPING", driverId: { $type: "objectId" } },
});
OrderSchema.pre("save", async function () {
  if (this.status !== "SHIPPING" || !this.driverId) return;
  if (!this.isNew && !this.isModified("status") && !this.isModified("driverId")) return;
  const otherDelivery = await Order.exists({ _id: { $ne: this._id }, driverId: this.driverId, status: "SHIPPING" });
  if (otherDelivery) throw new DriverDeliveryConflictError();
});

// Optimistic concurrency prevents a document loaded before a lock from saving over it.
OrderSchema.pre("save", async function () {
  if (this.isNew) return;
  if (this.$locals.changingOrderLock) return;
  if (this.isModified("isLocked") || this.isModified("lockedAt") || this.isModified("lockedBy") ||
      await Order.exists({ _id: this._id, isLocked: true })) {
    throw { status: 409, code: "ORDER_LOCKED", message: "This order is locked. Only the admin can unlock it before changes are made." };
  }
});

OrderSchema.post("save", function (doc) { delete doc.$locals.changingOrderLock; });

notificationOutbox(OrderSchema, "order");

export const Order = mongoose.model<IOrder>("Order", OrderSchema);
