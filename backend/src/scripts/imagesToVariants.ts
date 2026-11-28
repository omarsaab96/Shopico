import mongoose from "mongoose";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "../config/env";
import { Product } from "../models/Product";

// Preview by default. Existing variants and the original gallery are preserved.
const apply = process.argv.includes("--apply");

async function main() {
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 10000 });
  const totalProducts = await Product.countDocuments();
  console.log(`Connected database: ${mongoose.connection.name}; total products: ${totalProducts}.`);
  const products = await Product.find({
    "images.1": { $exists: true },
    "variants.0": { $exists: false },
  }).lean();
  const plans = products.map(product => ({
    product,
    variants: product.images.map((image, index) => ({
      _id: new mongoose.Types.ObjectId(),
      attributes: { Name: `Option ${index + 1}` },
      images: [{ url: image.url, fileId: image.fileId }],
    })),
  }));
  for (const { product, variants } of plans) {
    console.log(`${product._id}: ${product.name} -> ${variants.length} variants`);
  }
  console.log(`${apply ? "Apply" : "Preview"}: ${plans.length} products, ${plans.reduce((sum, p) => sum + p.variants.length, 0)} variants.`);
  if (!apply || !plans.length) return;

  // Persist the original records and generated IDs before the first write.
  const directory = path.resolve("backups");
  await mkdir(directory, { recursive: true });
  const backup = path.join(directory, `images-to-variants-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  await writeFile(backup, JSON.stringify(plans, null, 2), { flag: "wx" });
  console.log(`Backup: ${backup}`);
  let updated = 0;
  for (const { product, variants } of plans) {
    // Skip records edited after preview and make repeated runs harmless.
    const result = await Product.updateOne({
      _id: product._id,
      updatedAt: product.updatedAt,
      images: product.images,
      "variants.0": { $exists: false },
    }, { $set: { variants } });
    updated += result.modifiedCount;
  }
  console.log(`Updated ${updated} products; skipped ${plans.length - updated} concurrently changed products.`);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : "Migration failed");
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
