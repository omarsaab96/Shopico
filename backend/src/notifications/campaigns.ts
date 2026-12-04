import { createHash } from "crypto";
import { Types } from "mongoose";
import { z } from "zod";
import { User } from "../models/User";
import { Product } from "../models/Product";
import { Category } from "../models/Category";
import { Cart } from "../models/Cart";
import { NotificationCampaign } from "../models/NotificationCampaign";
import { deliverCampaignNotification } from "./service";

export const audienceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ALL") }),
  z.object({ kind: z.literal("USERS"), userIds: z.array(z.string().regex(/^[a-f0-9]{24}$/i)).min(1).max(5000)
    .transform(ids => [...new Set(ids.map(id => id.toLowerCase()))].sort()) }),
  z.object({ kind: z.literal("LEVELS"), levels: z.array(z.enum(["None", "Silver", "Gold", "Platinum", "Diamond"])).min(1).max(5)
    .transform(levels => [...new Set(levels)].sort()) }),
  z.object({ kind: z.literal("USER"), userId: z.string().regex(/^[a-f0-9]{24}$/i) }),
  z.object({ kind: z.literal("MEMBERSHIP"), level: z.enum(["None", "Silver", "Gold", "Platinum", "Diamond"]) }),
  z.object({ kind: z.literal("CART") }),
]);
export const campaignPages = ["notifications", "home", "store", "cart", "categories", "orders", "wallet", "points", "membership", "profile", "addresses"] as const;
export const campaignActionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("PAGE"), page: z.enum(campaignPages) }),
  z.object({ kind: z.literal("CATEGORY"), id: z.string().regex(/^[a-f0-9]{24}$/i) }),
  z.object({ kind: z.literal("PRODUCT"), id: z.string().regex(/^[a-f0-9]{24}$/i) }),
]);
const messageSchema = (max: number) => z.object({ en: z.string().trim().max(max).default(""), ar: z.string().trim().max(max).default("") })
  .refine(value => Boolean(value.en || value.ar), "Enter a message in English or Arabic")
  .transform(value => ({ en: value.en || value.ar, ar: value.ar || value.en }));
export const campaignSchema = z.object({
  action: campaignActionSchema.default({ kind: "PAGE", page: "notifications" }),
  requestId: z.string().uuid(), audience: audienceSchema,
  title: messageSchema(100), body: messageSchema(500), expectedCount: z.number().int().nonnegative(),
});

export async function campaignRecipients(branchId: string, audience: z.infer<typeof audienceSchema>) {
  const filter: Record<string, unknown> = { deletedAt: null, role: "customer", branchIds: branchId };
  if (audience.kind === "USERS") filter._id = { $in: audience.userIds };
  if (audience.kind === "LEVELS") filter.membershipLevel = { $in: audience.levels };
  if (audience.kind === "USER") filter._id = audience.userId;
  if (audience.kind === "MEMBERSHIP") filter.membershipLevel = audience.level;
  if (audience.kind === "CART") {
    // Carts are global; only items belonging to the selected branch count.
    const carts = await Cart.aggregate([
      { $unwind: "$items" }, { $match: { "items.quantity": { $gt: 0 } } },
      { $lookup: { from: "products", localField: "items.product", foreignField: "_id", as: "product" } },
      { $match: { "product.branchId": new Types.ObjectId(branchId) } },
      { $group: { _id: "$user" } },
    ]);
    filter._id = { $in: carts.map(cart => cart._id) };
  }
  const users = await User.find(filter).select("_id").sort({ _id: 1 }).limit(50001).lean();
  if (users.length > 50000) throw { status: 400, message: "This audience is too large. Select a smaller audience." };
  return users.map(user => user._id);
}

export async function queueCampaign(branchId: string, actor: Types.ObjectId, payload: z.infer<typeof campaignSchema>) {
  const payloadHash = createHash("sha256").update(JSON.stringify({ title: payload.title, body: payload.body, audience: payload.audience, ...(payload.action.kind === "PAGE" && payload.action.page === "notifications" ? {} : { action: payload.action }) })).digest("hex");
  const filter = { branchId, requestId: payload.requestId };
  const previous = await NotificationCampaign.findOne(filter).select("+payloadHash");
  if (previous) {
    if (previous.payloadHash !== payloadHash) throw { status: 409, message: "This send request has already been used for a different notification" };
    return;
  }
  if (payload.action.kind === "PRODUCT" && !await Product.exists({ _id: payload.action.id, branchId })) {
    throw { status: 400, message: "Choose a product in the selected branch" };
  }
  if (payload.action.kind === "CATEGORY" && !await Category.exists({ _id: payload.action.id, branchId })) {
    throw { status: 400, message: "Choose a category in the selected branch" };
  }
  const recipients = await campaignRecipients(branchId, payload.audience);
  if (!recipients.length) throw { status: 409, message: "No matching customers" };
  if (recipients.length !== payload.expectedCount) throw { status: 409, message: "The audience changed. Preview the audience again before sending." };
  try {
    await NotificationCampaign.create({ ...filter, actor, payloadHash, title: payload.title, body: payload.body, audience: payload.audience, action: payload.action, recipients, recipientCount: recipients.length });
  } catch (error: any) {
    if (error?.code !== 11000) throw error;
    const existing = await NotificationCampaign.findOne(filter).select("+payloadHash");
    if (existing?.payloadHash !== payloadHash) throw { status: 409, message: "This send request has already been used" };
  }
}

export async function drainNotificationCampaigns() {
  const campaigns = await NotificationCampaign.find({ status: { $ne: "COMPLETED" } }).sort({ createdAt: 1 }).limit(5).select("+recipients");
  for (const campaign of campaigns) {
    const end = Math.min(campaign.recipientCount, campaign.processedCount + 100);
    for (let index = campaign.processedCount; index < end; index++) {
      const user = await User.findOne({ _id: campaign.recipients[index], deletedAt: null, role: "customer", branchIds: campaign.branchId });
      if (user) await deliverCampaignNotification(campaign, user);
      await NotificationCampaign.updateOne({ _id: campaign._id, status: { $ne: "COMPLETED" } }, {
        $max: { processedCount: index + 1 }, $set: { status: index + 1 === campaign.recipientCount ? "COMPLETED" : "SENDING" },
      });
    }
  }
}
