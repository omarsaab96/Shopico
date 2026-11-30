import { getCouponOrderNumber, couponOrderMessage } from "../utils/couponOrder";
import { ProductUnit, assertProductQuantity, roundAmount } from "../utils/productUnits";
import { Types } from "mongoose";
import { Coupon } from "../models/Coupon";
import { Order } from "../models/Order";
import { CouponRedemption } from "../models/CouponRedemption";
import { User } from "../models/User";
import { findProductVariant, getEffectiveVariantPrice, Product } from "../models/Product";
import { couponSchema, couponValidateSchema } from "../validators/couponValidators";
import { catchAsync } from "../utils/catchAsync";
import { sendSuccess } from "../utils/response";
import { AuthRequest } from "../types/auth";
import { Currency } from "../models/Currency";
import { getPrimaryCurrency } from "../services/walletService";

const normalizeCode = (code: string) => code.trim().toUpperCase();

const resolveAssignments = (payload: {
  assignedUsers?: string[] | null;
  assignedProducts?: string[] | null;
  assignedMembershipLevels?: string[] | null;
}) => {
  const users = payload.assignedUsers || [];
  const products = payload.assignedProducts || [];
  const levels = payload.assignedMembershipLevels || [];
  const hasUsers = users.length > 0;
  const hasProducts = products.length > 0;
  const hasLevels = levels.length > 0;
  const total = Number(hasUsers) + Number(hasProducts) + Number(hasLevels);
  if (total > 1) return { error: "Coupon can be assigned to only one type" };
  if (hasUsers) return { users, products: [], levels: [] };
  if (hasProducts) return { users: [], products, levels: [] };
  if (hasLevels) return { users: [], products: [], levels };
  return { users: [], products: [], levels: [] };
};

type ProductMeta = { price: number; name?: string | null };

const getItemKey = (item: { productId: string; variantId?: string }) => `${item.productId}:${item.variantId || ""}`;

const getProductMetaMap = async (items: { productId: string; variantId?: string; unit?: ProductUnit; quantity: number }[]) => {
  const ids = items.map((i) => i.productId);
  const products = await Product.find({ _id: { $in: ids } });
  const productMap = new Map(products.map((p) => [p._id.toString(), p]));
  return new Map(items.flatMap((item) => {
    const product = productMap.get(item.productId);
    if (!product) return [];
    assertProductQuantity(item.quantity, product.unit, item.unit);
    const variant = findProductVariant(product, item.variantId);
    return [[
      getItemKey(item),
      {
        price: getEffectiveVariantPrice(product, variant),
        name: product.name,
      },
    ]];
  }));
};

const getEligibleSubtotal = (
  coupon: { assignedProducts?: Array<Types.ObjectId | string> },
  items: { productId: string; variantId?: string; unit?: ProductUnit; quantity: number }[],
  priceMap: Map<string, ProductMeta>,
  fallbackSubtotal: number
) => {
  if (!coupon.assignedProducts || coupon.assignedProducts.length === 0) return fallbackSubtotal;
  const eligibleIds = new Set(coupon.assignedProducts.map((id) => id.toString()));
  return items.reduce((sum, item) => {
    if (!eligibleIds.has(item.productId)) return sum;
    const meta = priceMap.get(getItemKey(item));
    if (!meta) return sum;
    return roundAmount(sum + roundAmount(meta.price * item.quantity));
  }, 0);
};

const computeCouponDiscount = (
  coupon: {
    discountType: string;
    discountValue: number;
    freeDelivery: boolean;
  },
  eligibleSubtotal: number,
  deliveryFee: number,
  couponCurrency?: { exchangeRate?: number; isPrimary?: boolean } | null
) => {
  if (coupon.freeDelivery) return { discount: 0, freeDelivery: true, exceedsSubtotal: false };
  const rawDiscount =
    coupon.discountType === "PERCENT"
      ? (eligibleSubtotal * coupon.discountValue) / 100
      : coupon.discountValue * (couponCurrency?.isPrimary ? 1 : Number(couponCurrency?.exchangeRate || 1));
  const exceedsSubtotal = coupon.discountType === "FIXED" && roundAmount(rawDiscount) > roundAmount(eligibleSubtotal);
  const discount = roundAmount(Math.max(0, coupon.discountType === "FIXED" ? rawDiscount : Math.min(eligibleSubtotal, rawDiscount)));
  return { discount, freeDelivery: false, exceedsSubtotal };
};

const getCurrencyId = (currency?: any) => {
  if (!currency) return "";
  if (typeof currency === "string") return currency;
  return currency._id?.toString?.() || currency.toString?.() || "";
};

const resolveCouponCurrency = async (branchId: string, currencyId?: string | null) => {
  if (!currencyId) return getPrimaryCurrency(branchId);
  return Currency.findOne({ _id: currencyId, branchId, isActive: true });
};

const validateCouponCurrency = async (
  branchId: string,
  coupon: { discountType: string; freeDelivery: boolean; currency?: any },
  selectedCurrencyId?: string | null
) => {
  if (coupon.freeDelivery || coupon.discountType === "PERCENT") return { ok: true, currency: null as any, message: "" };
  const couponCurrency = await resolveCouponCurrency(branchId, getCurrencyId(coupon.currency) || undefined);
  if (!couponCurrency) return { ok: false, currency: null as any, message: "Coupon currency not found" };
  const selectedCurrency = await resolveCouponCurrency(branchId, selectedCurrencyId);
  if (!selectedCurrency) return { ok: false, currency: null as any, message: "Currency not found" };
  if (couponCurrency._id.toString() !== selectedCurrency._id.toString()) {
    return { ok: false, currency: null as any, message: "Coupon is not available for the selected currency" };
  }
  return { ok: true, currency: couponCurrency, message: "" };
};

const ensureValidDiscount = (payload: {
  discountType?: string;
  discountValue?: number;
  freeDelivery?: boolean;
  usageType?: string;
  maxUses?: number;
}) => {
  if (payload.discountType === "PERCENT" && payload.discountValue !== undefined && payload.discountValue > 100) {
    return "Percentage discount cannot exceed 100";
  }
  if (payload.freeDelivery && payload.discountValue && payload.discountValue > 0) {
    return "Coupon cannot have free delivery and a discount at the same time";
  }
  if (!payload.freeDelivery && payload.discountValue !== undefined && payload.discountValue <= 0) {
    return "Discount value must be greater than 0";
  }
  if (payload.usageType === "MULTIPLE" && payload.maxUses !== undefined && payload.maxUses <= 0) {
    return "Max uses must be greater than 0";
  }
  return null;
};

export const listCoupons = catchAsync(async (req, res) => {
  const {
    q,
    consumed,
    enabled,
    expiresFrom,
    expiresTo,
  } = req.query as {
    q?: string;
    consumed?: string;
    enabled?: string;
    expiresFrom?: string;
    expiresTo?: string;
  };
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const filter: Record<string, any> = { branchId: req.branchId };

  if (enabled === "true") filter.isActive = true;
  if (enabled === "false") filter.isActive = false;

  if (expiresFrom) {
    const date = new Date(expiresFrom);
    if (!Number.isNaN(date.getTime())) {
      filter.expiresAt = { ...(filter.expiresAt || {}), $gte: date };
    }
  }
  if (expiresTo) {
    const date = new Date(expiresTo);
    if (!Number.isNaN(date.getTime())) {
      filter.expiresAt = { ...(filter.expiresAt || {}), $lte: date };
    }
  }

  if (q) {
    const isObjectId = Types.ObjectId.isValid(q);
    const users = isObjectId
      ? []
      : await User.find({
          $or: [
            { email: { $regex: q, $options: "i" } },
            { name: { $regex: q, $options: "i" } },
          ],
        }).select("_id");
    const userIds = [
      ...(isObjectId ? [new Types.ObjectId(q)] : []),
      ...users.map((u) => u._id),
    ];
    const orClauses = [
      { code: { $regex: q, $options: "i" } },
      { title: { $regex: q, $options: "i" } },
      { description: { $regex: q, $options: "i" } },
      userIds.length ? { assignedUsers: { $in: userIds } } : null,
    ].filter(Boolean) as Record<string, unknown>[];
    if (orClauses.length) filter.$or = orClauses;
  }

  const coupons = await Coupon.find(filter)
    .sort({ createdAt: -1 })
    .populate("currency")
    .populate("assignedUsers", "name email")
    .populate("assignedProducts", "name");
  if (consumed === "true" || consumed === "false") {
    const wantConsumed = consumed === "true";
    const filtered = coupons.filter((coupon) => {
      const legacyScope = coupon.maxUsesScope || "PER_USER";
      const globalCap = coupon.maxUsesGlobal ?? (legacyScope === "GLOBAL" ? coupon.maxUses : undefined);
      const threshold = coupon.usageType === "SINGLE"
        ? 1
        : (globalCap ?? Number.POSITIVE_INFINITY);
      const isConsumed = coupon.usedCount >= threshold;
      return wantConsumed ? isConsumed : !isConsumed;
    });
    return sendSuccess(res, filtered);
  }
  sendSuccess(res, coupons);
});

export const createCoupon = catchAsync(async (req, res) => {
  const payload = couponSchema.parse(req.body);
  if (payload.freeDelivery && payload.discountValue === undefined) payload.discountValue = 0;
  const error = ensureValidDiscount(payload);
  if (error) return res.status(400).json({ success: false, message: error });
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const couponCurrency = payload.discountType === "FIXED" && !payload.freeDelivery
    ? await resolveCouponCurrency(req.branchId, payload.currencyId)
    : null;
  if (payload.discountType === "FIXED" && !payload.freeDelivery && !couponCurrency) {
    return res.status(400).json({ success: false, message: "Currency is required for fixed coupons" });
  }
  const assignments = resolveAssignments(payload);
  if ("error" in assignments) return res.status(400).json({ success: false, message: assignments.error });
  const code = normalizeCode(payload.code);
  const coupon = await Coupon.create({
    ...payload,
    code,
    currency: couponCurrency?._id,
    assignedUsers: assignments.users.length ? assignments.users.map((id) => new Types.ObjectId(id)) : [],
    assignedProducts: assignments.products.length ? assignments.products.map((id) => new Types.ObjectId(id)) : [],
    assignedMembershipLevels: assignments.levels.length ? assignments.levels : [],
    branchId: req.branchId,
  });
  sendSuccess(res, coupon, "Coupon created", 201);
});

export const updateCoupon = catchAsync(async (req, res) => {
  const payload = couponSchema.partial().parse(req.body);
  if (payload.freeDelivery && payload.discountValue === undefined) payload.discountValue = 0;
  const error = ensureValidDiscount(payload);
  if (error) return res.status(400).json({ success: false, message: error });
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const couponCurrency = payload.discountType === "FIXED" && !payload.freeDelivery
    ? await resolveCouponCurrency(req.branchId, payload.currencyId)
    : null;
  if (payload.discountType === "FIXED" && !payload.freeDelivery && !couponCurrency) {
    return res.status(400).json({ success: false, message: "Currency is required for fixed coupons" });
  }
  const assignments = resolveAssignments(payload);
  if ("error" in assignments) return res.status(400).json({ success: false, message: assignments.error });
  if (payload.code) payload.code = normalizeCode(payload.code);
  const update: Record<string, any> = { ...payload };
  const unset: Record<string, 1> = {};
  delete update.currencyId;
  if (payload.discountType === "FIXED" && !payload.freeDelivery) update.currency = couponCurrency?._id;
  if (payload.discountType === "PERCENT" || payload.freeDelivery) unset.currency = 1;
  if (Object.prototype.hasOwnProperty.call(req.body, "assignedUsers")) {
    update.assignedUsers = assignments.users.map((id) => new Types.ObjectId(id));
  }
  if (Object.prototype.hasOwnProperty.call(req.body, "assignedProducts")) {
    update.assignedProducts = assignments.products.map((id) => new Types.ObjectId(id));
  }
  if (Object.prototype.hasOwnProperty.call(req.body, "assignedMembershipLevels")) {
    update.assignedMembershipLevels = assignments.levels;
  }
  if (Object.prototype.hasOwnProperty.call(req.body, "assignedUsers") && assignments.users.length === 0) {
    unset.assignedUsers = 1;
    delete update.assignedUsers;
  }
  if (Object.prototype.hasOwnProperty.call(req.body, "assignedProducts") && assignments.products.length === 0) {
    unset.assignedProducts = 1;
    delete update.assignedProducts;
  }
  if (Object.prototype.hasOwnProperty.call(req.body, "assignedMembershipLevels") && assignments.levels.length === 0) {
    unset.assignedMembershipLevels = 1;
    delete update.assignedMembershipLevels;
  }
  if (Object.prototype.hasOwnProperty.call(req.body, "expiresAt") && !payload.expiresAt) {
    unset.expiresAt = 1;
    delete update.expiresAt;
  }
  const coupon = await Coupon.findOneAndUpdate(
    { _id: req.params.id, branchId: req.branchId },
    Object.keys(unset).length ? { $set: update, $unset: unset } : update,
    { new: true }
  );
  if (!coupon) return res.status(404).json({ success: false, message: "Coupon not found" });
  sendSuccess(res, coupon, "Coupon updated");
});

export const deleteCoupon = catchAsync(async (req, res) => {
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const deleted = await Coupon.findOneAndDelete({ _id: req.params.id, branchId: req.branchId });
  if (!deleted) return res.status(404).json({ success: false, message: "Coupon not found" });
  await CouponRedemption.deleteMany({ coupon: deleted._id });
  sendSuccess(res, deleted, "Coupon deleted");
});

export const listAvailableCoupons = catchAsync(async (req: AuthRequest, res) => {
  const { items = [], subtotal = 0, deliveryFee = 0, currencyId } = req.body as {
    items?: { productId: string; variantId?: string; unit?: ProductUnit; quantity: number }[];
    subtotal?: number;
    deliveryFee?: number;
    currencyId?: string;
  };
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const now = new Date();
  const coupons = await Coupon.find({
    branchId: req.branchId,
    isActive: true,
    restricted: { $ne: true },
    $or: [{ expiresAt: null }, { expiresAt: { $gte: now } }, { expiresAt: { $exists: false } }],
  });

  const priceMap = items.length > 0 ? await getProductMetaMap(items) : new Map<string, ProductMeta>();

  const previousOrderCount = coupons.some(coupon => getCouponOrderNumber(coupon) !== undefined)
    ? await Order.countDocuments({ user: req.user!._id }) : 0;
  const available = [];
  for (const coupon of coupons) {
    const orderNumber = getCouponOrderNumber(coupon);
    if (orderNumber !== undefined && previousOrderCount + 1 !== orderNumber) continue;
    if (coupon.rewardToken && coupon.usedCount > 0) continue;
    if (coupon.assignedUsers && coupon.assignedUsers.length > 0) {
      const allowed = coupon.assignedUsers.some((id) => id.toString() === req.user?._id.toString());
      if (!allowed) continue;
    }
    if (coupon.assignedMembershipLevels && coupon.assignedMembershipLevels.length > 0) {
      const level = req.user?.membershipLevel || "None";
      if (!coupon.assignedMembershipLevels.includes(level)) continue;
    }
    const userUsedCount = await CouponRedemption.countDocuments({ coupon: coupon._id, user: req.user!._id });
    const legacyScope = coupon.maxUsesScope || "PER_USER";
    const maxUsesPerUser = coupon.maxUsesPerUser ?? (legacyScope === "PER_USER" ? coupon.maxUses : undefined);
    const maxUsesGlobal = coupon.maxUsesGlobal ?? (legacyScope === "GLOBAL" ? coupon.maxUses : undefined);
    if (coupon.usageType === "SINGLE" && userUsedCount > 0) continue;
    if (coupon.usageType === "MULTIPLE") {
      if (maxUsesPerUser && userUsedCount >= maxUsesPerUser) continue;
      if (maxUsesGlobal && (coupon.usedCount || 0) >= maxUsesGlobal) continue;
    }

    const eligibleSubtotal = getEligibleSubtotal(coupon, items, priceMap, subtotal);
    if (coupon.assignedProducts && coupon.assignedProducts.length > 0 && eligibleSubtotal <= 0) continue;

    const currencyCheck = await validateCouponCurrency(req.branchId, coupon, currencyId);
    if (!currencyCheck.ok) continue;
    const { discount, freeDelivery, exceedsSubtotal } = computeCouponDiscount(coupon, eligibleSubtotal, deliveryFee, currencyCheck.currency);
    let assignedProductName: string | undefined;
    if (coupon.assignedProducts && coupon.assignedProducts.length > 0) {
      if (coupon.assignedProducts.length === 1) {
        const assignedProductId = coupon.assignedProducts[0].toString();
        const matched = items.find((item) => item.productId === assignedProductId);
        const meta = matched ? priceMap.get(getItemKey(matched)) : undefined;
        assignedProductName = meta?.name ?? undefined;
      } else {
        const assignedIds = new Set(coupon.assignedProducts.map((id) => id.toString()));
        const matched = items.find((item) => assignedIds.has(item.productId));
        if (matched) {
          assignedProductName = priceMap.get(getItemKey(matched))?.name ?? undefined;
        }
      }
    }

    const minimumShortfall = roundAmount(Math.max(0, (coupon.minimumOrderAmount || 0) - subtotal));
    available.push({
      _id: coupon._id,
      code: coupon.code,
      title: coupon.title,
      description: coupon.description,
      firstOrderOnly: getCouponOrderNumber(coupon) === 1,
      orderNumber: getCouponOrderNumber(coupon) ?? null,
      minimumOrderAmount: coupon.minimumOrderAmount || 0,
      disabled: exceedsSubtotal || minimumShortfall > 0,
      isPersonal: Boolean(coupon.assignedUsers?.some(id => id.toString() === req.user!._id.toString())),
      amountToUnlock: Math.max(minimumShortfall, exceedsSubtotal ? roundAmount(discount - eligibleSubtotal) : 0),
      requiresEligibleProducts: Boolean(coupon.assignedProducts?.length),
      disabledReason: minimumShortfall > 0 ? "Order subtotal is below the coupon minimum order amount" : exceedsSubtotal ? "Coupon value exceeds the cart subtotal" : undefined,
      freeDelivery,
      discount,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      currency: currencyCheck.currency || coupon.currency,
      maxUses: coupon.maxUses,
      maxUsesScope: legacyScope,
      maxUsesPerUser,
      maxUsesGlobal,
      usageType: coupon.usageType,
      usedCount: coupon.usedCount,
      userUsedCount,
      assignedProductName,
    });
  }

  sendSuccess(res, available);
});

export const validateCoupon = catchAsync(async (req: AuthRequest, res) => {
  const payload = couponValidateSchema.parse(req.body);
  const code = normalizeCode(payload.code);
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const coupon = await Coupon.findOne({ code, isActive: true, branchId: req.branchId });
  if (!coupon) return res.status(404).json({ success: false, message: "Coupon not found" });

  const orderNumber = getCouponOrderNumber(coupon);
  if (orderNumber !== undefined && await Order.countDocuments({ user: req.user!._id }) + 1 !== orderNumber) {
    return res.status(400).json({ success: false, message: couponOrderMessage(orderNumber) });
  }
  if (coupon.expiresAt && coupon.expiresAt.getTime() < Date.now()) {
    return res.status(400).json({ success: false, message: "Coupon expired" });
  }

  if (coupon.assignedUsers && coupon.assignedUsers.length > 0) {
    const allowed = coupon.assignedUsers.some((id) => id.toString() === req.user?._id.toString());
    if (!allowed) {
      return res.status(403).json({ success: false, message: "Coupon not available for this user" });
    }
  }
  if (coupon.assignedMembershipLevels && coupon.assignedMembershipLevels.length > 0) {
    const level = req.user?.membershipLevel || "None";
    if (!coupon.assignedMembershipLevels.includes(level)) {
      return res.status(403).json({ success: false, message: "Coupon not available for this membership level" });
    }
  }

  if (coupon.rewardToken && coupon.usedCount > 0) {
    return res.status(409).json({ success: false, message: "Coupon already used" });
  }
  const userUsedCount = await CouponRedemption.countDocuments({ coupon: coupon._id, user: req.user!._id });
  const legacyScope = coupon.maxUsesScope || "PER_USER";
  const maxUsesPerUser = coupon.maxUsesPerUser ?? (legacyScope === "PER_USER" ? coupon.maxUses : undefined);
  const maxUsesGlobal = coupon.maxUsesGlobal ?? (legacyScope === "GLOBAL" ? coupon.maxUses : undefined);
  if (coupon.usageType === "SINGLE" && userUsedCount > 0) {
    return res.status(400).json({ success: false, message: "Coupon already used" });
  }
  if (coupon.usageType === "MULTIPLE") {
    if (maxUsesPerUser && userUsedCount >= maxUsesPerUser) {
      return res.status(400).json({ success: false, message: "Coupon usage limit reached" });
    }
    if (maxUsesGlobal && (coupon.usedCount || 0) >= maxUsesGlobal) {
      return res.status(400).json({ success: false, message: "Coupon usage limit reached" });
    }
  }

  if (roundAmount(payload.subtotal) < roundAmount(coupon.minimumOrderAmount || 0)) {
    return res.status(400).json({ success: false, message: "Order subtotal is below the coupon minimum order amount" });
  }
  let eligibleSubtotal = payload.subtotal;
  if (coupon.assignedProducts && coupon.assignedProducts.length > 0) {
    if (!payload.items || payload.items.length === 0) {
      return res.status(400).json({ success: false, message: "Coupon items are required" });
    }
    const priceMap = await getProductMetaMap(payload.items);
    eligibleSubtotal = getEligibleSubtotal(coupon, payload.items, priceMap, payload.subtotal);
    if (eligibleSubtotal <= 0) {
      return res.status(400).json({ success: false, message: "Coupon not applicable to these items" });
    }
  }

  const currencyCheck = await validateCouponCurrency(req.branchId, coupon, payload.currencyId);
  if (!currencyCheck.ok) {
    return res.status(400).json({ success: false, message: currencyCheck.message });
  }
  const result = computeCouponDiscount(coupon, eligibleSubtotal, payload.deliveryFee || 0, currencyCheck.currency);
  if (result.exceedsSubtotal) {
    return res.status(400).json({ success: false, message: "Coupon value exceeds the cart subtotal" });
  }
  sendSuccess(res, {
    code: coupon.code,
    discount: result.discount,
    discountType: coupon.discountType,
    discountValue: coupon.discountValue,
    currency: currencyCheck.currency || coupon.currency,
    freeDelivery: result.freeDelivery,
    usageType: coupon.usageType,
    maxUses: coupon.maxUses,
    maxUsesScope: legacyScope,
    maxUsesPerUser,
    maxUsesGlobal,
    usedCount: coupon.usedCount,
    userUsedCount,
  });
});
