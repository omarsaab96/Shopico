import { Schema, model } from "mongoose";

const schema = new Schema({
  branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
  product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
  productName: { type: String, required: true },
  barcode: String,
  quantity: { type: Number, required: true, min: Number.MIN_VALUE },
  unit: { type: String, enum: ["piece", "box", "g", "kg", "ml", "l"], required: true },
  note: { type: String, default: "" },
  requestedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  status: { type: String, enum: ["PENDING", "ACQUIRED", "CANCELLED"], default: "PENDING" },
  resolvedBy: { type: Schema.Types.ObjectId, ref: "User" },
  resolvedAt: Date,
}, { timestamps: true });
schema.index({ branchId: 1, createdAt: -1 });
export const RestockRequest = model("RestockRequest", schema);
