import { randomUUID } from "crypto";
import mongoose, { Schema } from "mongoose";

// TTL recovery prevents a terminated API process from blocking checkout indefinitely.
// A token keeps an old request from deleting a replacement lock after recovery.
const CheckoutLockSchema = new Schema({
  _id: { type: Schema.Types.ObjectId, required: true },
  token: { type: String, default: randomUUID, required: true },
  expiresAt: { type: Date, default: () => new Date(Date.now() + 10 * 60 * 1000), required: true },
}, { versionKey: false });

CheckoutLockSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const CheckoutLock = mongoose.model("CheckoutLock", CheckoutLockSchema);
