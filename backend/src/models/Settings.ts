import mongoose, { Document, Schema, Types } from "mongoose";

export interface IMembershipThresholds {
  silver: number;
  gold: number;
  platinum: number;
  diamond: number;
}

export interface ISettings extends Document {
  branchId: Types.ObjectId | string;
  supportPhone: string;
  shamCashWalletAddress: string;
  shamCashQrUrl: string;
  deliveryFreeKm: number;
  deliveryRatePerKm: number;
  minimumOrderAmount: number;
  orderCancellationWindowSeconds: number;
  allowMultipleCoupons: boolean;
  membershipGraceDays: number;
  membershipThresholds: IMembershipThresholds;
  membershipThresholdsByCurrency: {
    currency: Types.ObjectId | string;
    thresholds: IMembershipThresholds;
  }[];
  pointsPerAmount: number;
  rewardThresholdPoints: number;
  rewardValue: number;
  createdAt: Date;
  updatedAt: Date;
}

const MembershipThresholdSchema = new Schema<IMembershipThresholds>(
  {
    silver: { type: Number, default: 1000000 },
    gold: { type: Number, default: 2000000 },
    platinum: { type: Number, default: 4000000 },
    diamond: { type: Number, default: 6000000 },
  },
  { _id: false }
);

const SettingsSchema = new Schema<ISettings>(
  {
    branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
    shamCashWalletAddress: { type: String, trim: true, default: "414ba0494cedd5ddc2d86d05ce21f3de" },
    shamCashQrUrl: { type: String, trim: true, default: "" },
    supportPhone: { type: String, trim: true, default: "" },
    deliveryFreeKm: { type: Number, default: 1 },
    deliveryRatePerKm: { type: Number, default: 5000 },
    minimumOrderAmount: { type: Number, min: 0, default: 0 },
    orderCancellationWindowSeconds: { type: Number, min: 0, default: 120 },
    allowMultipleCoupons: { type: Boolean, default: false },
    membershipGraceDays: { type: Number, default: 14 },
    membershipThresholds: { type: MembershipThresholdSchema, default: () => ({}) },
    membershipThresholdsByCurrency: {
      type: [
        new Schema(
          {
            currency: { type: Schema.Types.ObjectId, ref: "Currency", required: true },
            thresholds: { type: MembershipThresholdSchema, default: () => ({}) },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    pointsPerAmount: { type: Number, default: 10000 },
    rewardThresholdPoints: { type: Number, default: 100 },
    rewardValue: { type: Number, default: 80000 },
  },
  { timestamps: true }
);

SettingsSchema.index({ branchId: 1 }, { unique: true });

export const Settings = mongoose.model<ISettings>("Settings", SettingsSchema);
