import mongoose, { Document, Schema, Types } from "mongoose";

export interface ICategory extends Document {
  name: string;
  sortOrder?: number;
  description?: string;
  imageUrl?: string;
  branchId: Types.ObjectId | string;
  createdAt: Date;
  updatedAt: Date;
}

const CategorySchema = new Schema<ICategory>(
  {
    name: { type: String, required: true },
    sortOrder: { type: Number, default: 0 },
    description: { type: String },
    imageUrl: { type: String },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
  },
  { timestamps: true }
);

CategorySchema.index({ branchId: 1, sortOrder: 1, _id: 1 });
CategorySchema.index({ branchId: 1, name: 1 }, { unique: true });

export const Category = mongoose.model<ICategory>("Category", CategorySchema);
