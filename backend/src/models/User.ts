import { createReferralCode } from "../utils/referrals";
import { notificationOutbox } from "../notifications/outbox";
import mongoose, { Document, Schema, Types } from "mongoose";
import { DriverStatus, UserRole } from "../types";

export interface IUser extends Document {
  referralCode?: string;
  referredBy?: Types.ObjectId | string;
  name: string;
  email: string;
  phone?: string;
  phoneCountryCode?: string;
  phoneCountry?: string;
  phoneVerified: boolean;
  password?: string | null;
  passwordSetupToken?: string | null;
  passwordSetupExpires?: Date | null;
  passwordResetOtpHash?: string | null;
  passwordResetExpires?: Date | null;
  passwordResetSentAt?: Date | null;
  passwordResetAttempts?: number;
  emailVerified: boolean;
  emailVerificationOtpHash?: string | null;
  emailVerificationOtpExpires?: Date | null;
  emailVerificationSentAt?: Date | null;
  role: UserRole;
  driverStatus?: DriverStatus;
  ratingAverage?: number;
  ratingCount?: number;
  permissions: string[];
  branchIds: Array<Types.ObjectId | string>;
  membershipLevel: string;
  membershipGraceUntil?: Date | null;
  points: number;
  deletedAt?: Date | null;
  deletedBy?: Types.ObjectId | string | null;
  deletionSource?: "SELF" | "ADMIN" | null;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    referralCode: { type: String, unique: true, sparse: true, default: createReferralCode, immutable: true },
    referredBy: { type: Schema.Types.ObjectId, ref: "User", immutable: true },
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true, index: true },
    phone: { type: String },
    phoneCountryCode: { type: String },
    phoneCountry: { type: String },
    phoneVerified: { type: Boolean, default: false },
    password: { type: String, required: false, default: null },
    passwordSetupToken: { type: String, required: false, default: null, index: true },
    passwordSetupExpires: { type: Date, required: false, default: null },
    passwordResetOtpHash: { type: String, select: false },
    passwordResetExpires: { type: Date, select: false },
    passwordResetSentAt: { type: Date, select: false },
    passwordResetAttempts: { type: Number, select: false },
    emailVerified: { type: Boolean, default: false },
    emailVerificationOtpHash: { type: String, required: false, default: null, select: false },
    emailVerificationOtpExpires: { type: Date, required: false, default: null, select: false },
    emailVerificationSentAt: { type: Date, required: false, default: null, select: false },
    role: { type: String, enum: ["customer", "admin", "manager", "staff", "driver"], default: "customer" },
    driverStatus: { type: String, enum: ["AVAILABLE", "BUSY"], default: "AVAILABLE" },
    ratingAverage: { type: Number, default: 0, min: 0 },
    ratingCount: { type: Number, default: 0, min: 0 },
    permissions: { type: [String], default: [] },
    branchIds: { type: [Schema.Types.ObjectId], ref: "Branch", default: [] },
    membershipLevel: { type: String, default: "None" },
    membershipGraceUntil: { type: Date, default: null },
    points: { type: Number, default: 0 },
    deletedAt: { type: Date, default: null, index: true },
    deletedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    deletionSource: { type: String, enum: ["SELF", "ADMIN", null], default: null },
  },
  { timestamps: true }
);

notificationOutbox(UserSchema, "user");

export const User = mongoose.model<IUser>("User", UserSchema);
