import mongoose, { Document, Schema, Types } from "mongoose";

export type CouponDiscountType = "PERCENT" | "FIXED";
export type CouponUsageType = "SINGLE" | "MULTIPLE";
export type CouponMaxUsesScope = "PER_USER" | "GLOBAL";

export interface ICoupon extends Document {
  code: string;
  rewardToken?: Types.ObjectId;
  rewardRequestKey?: string;
  title?: string;
  description?: string;
  discountType: CouponDiscountType;
  discountValue: number;
  minimumOrderAmount?: number;
  firstOrderOnly?: boolean;
  orderNumber?: number | null;
  currency?: Types.ObjectId | string;
  freeDelivery: boolean;
  restricted: boolean;
  expiresAt?: Date;
  assignedUsers?: Array<Types.ObjectId | string>;
  assignedProducts?: Array<Types.ObjectId | string>;
  assignedMembershipLevels?: string[];
  usageType: CouponUsageType;
  maxUses?: number;
  maxUsesScope?: CouponMaxUsesScope;
  maxUsesPerUser?: number;
  maxUsesGlobal?: number;
  usedCount: number;
  isActive: boolean;
  branchId: Types.ObjectId | string;
  createdAt: Date;
  updatedAt: Date;
}

const CouponSchema = new Schema<ICoupon>(
  {
    code: { type: String, required: true, index: true },
    rewardToken: { type: Schema.Types.ObjectId, ref: "RewardToken" },
    rewardRequestKey: { type: String },
    title: { type: String },
    description: { type: String },
    discountType: { type: String, enum: ["PERCENT", "FIXED"], required: true },
    discountValue: { type: Number, required: true },
    minimumOrderAmount: { type: Number, min: 0, default: 0 },
    firstOrderOnly: { type: Boolean, default: false },
    orderNumber: { type: Number, min: 1, validate: { validator: (value: number | null) => value == null || Number.isSafeInteger(value), message: "Order number must be a positive integer" } },
    currency: { type: Schema.Types.ObjectId, ref: "Currency" },
    freeDelivery: { type: Boolean, default: false },
    restricted: { type: Boolean, default: false },
    expiresAt: { type: Date },
    assignedUsers: { type: [Schema.Types.ObjectId], ref: "User", default: [] },
    assignedProducts: { type: [Schema.Types.ObjectId], ref: "Product", default: [] },
    assignedMembershipLevels: { type: [String], default: [] },
    usageType: { type: String, enum: ["SINGLE", "MULTIPLE"], default: "SINGLE" },
    maxUses: { type: Number },
    maxUsesScope: { type: String, enum: ["PER_USER", "GLOBAL"], default: "PER_USER" },
    maxUsesPerUser: { type: Number },
    maxUsesGlobal: { type: Number },
    usedCount: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
  },
  { timestamps: true }
);

CouponSchema.index({ branchId: 1, code: 1 }, { unique: true });
CouponSchema.index({ rewardToken: 1 }, { unique: true, sparse: true });
CouponSchema.index({ rewardRequestKey: 1 }, { unique: true, sparse: true });

export const Coupon = mongoose.model<ICoupon>("Coupon", CouponSchema);
