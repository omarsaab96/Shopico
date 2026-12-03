import mongoose, { Schema } from "mongoose";
const message = { en: { type: String, required: true }, ar: { type: String, required: true } };
const schema = new Schema({
  branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true, index: true },
  actor: { type: Schema.Types.ObjectId, ref: "User", required: true },
  requestId: { type: String, required: true },
  payloadHash: { type: String, required: true, select: false },
  title: message, body: message,
  action: { type: Schema.Types.Mixed, default: () => ({ kind: "PAGE", page: "notifications" }) },
  audience: { type: Schema.Types.Mixed, required: true },
  recipients: { type: [Schema.Types.ObjectId], required: true, select: false },
  recipientCount: { type: Number, required: true },
  processedCount: { type: Number, default: 0 },
  status: { type: String, enum: ["QUEUED", "SENDING", "COMPLETED"], default: "QUEUED", index: true },
}, { timestamps: true });
schema.index({ branchId: 1, requestId: 1 }, { unique: true });
export const NotificationCampaign = mongoose.model("NotificationCampaign", schema);
