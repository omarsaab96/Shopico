import { getCouponOrderNumber, couponOrderMessage, countQualifyingCouponOrders } from "../utils/couponOrder";
import { calculateDeliveryFee, getRangeDeliveryPricing } from "../utils/deliveryFee";
import { ProductUnit, assertProductQuantity, roundAmount } from "../utils/productUnits";
import { staffOrderFilter, assertStaffOrderAvailable } from "../utils/orderCancellation";
import { assertOrderCanRemainActive } from "../utils/orderRefund";
import { Types } from "mongoose";
import { CheckoutLock } from "../models/CheckoutLock";
import { Cart } from "../models/Cart";
import { Order } from "../models/Order";
import { findProductVariant, getEffectiveVariantPrice, getVariantAttributes, isVariantAvailable, Product } from "../models/Product";
import { RewardToken } from "../models/RewardToken";
import { User } from "../models/User";
import { Wallet } from "../models/Wallet";
import { WalletTransaction } from "../models/WalletTransaction";
import { PointsTransaction } from "../models/PointsTransaction";
import { Settings } from "../models/Settings";
import { Coupon } from "../models/Coupon";
import { CouponRedemption } from "../models/CouponRedemption";
import { calculatePointsEarned } from "../utils/pricing";
import { getRouteDistanceKm } from "../utils/routeDistance";
import { getOpeningStatus } from "../utils/openingHours";
import { Branch } from "../models/Branch";
import { ensureWalletBalances, getPrimaryCurrency, getWalletCurrencyBalance } from "./walletService";
import { DriverStatus, OrderStatus, PaymentMethod } from "../types";
import { AuditLog } from "../models/AuditLog";
import { updateMembershipOnBalanceChange } from "../utils/membership";
import { Address } from "../models/Address";
import { Currency } from "../models/Currency";

interface CheckoutItemInput {
  unit?: ProductUnit;
  productId: string;
  variantId?: string;
  quantity: number;
}

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const getOrderCurrencyFilter = async (currencyId?: string, branchId?: string) => {
  if (!currencyId) return {};
  const filter: Record<string, unknown>[] = [{ currency: currencyId }];
  if (branchId) {
    const primary = await getPrimaryCurrency(branchId);
    if (primary._id.toString() === currencyId) {
      filter.push({ currency: { $exists: false } }, { currency: null });
    }
  }
  return { $or: filter };
};

export const getOrdersForUser = async (userId: Types.ObjectId, branchId?: string, currencyId?: string, currencyBranchId?: string) => {
  const currencyFilter = await getOrderCurrencyFilter(currencyId, currencyBranchId || branchId);
  return Order.find({ user: userId, ...(branchId ? { branchId } : {}), ...currencyFilter })
    .sort({ createdAt: -1 })
    .populate("currency")
    .populate("refunds.currency")
    .populate("items.product")
    .populate("addressRef");
};

const ACTIVE_DRIVER_ORDER_STATUSES: OrderStatus[] = ["PENDING", "PROCESSING", "SHIPPING"];

const syncDriverStatus = async (driverId?: Types.ObjectId | string | null) => {
  if (!driverId) return;

  const activeOrder = await Order.exists({
    driverId,
    status: { $in: ACTIVE_DRIVER_ORDER_STATUSES },
  });
  const nextStatus: DriverStatus = activeOrder ? "BUSY" : "AVAILABLE";

  await User.findByIdAndUpdate(driverId, { driverStatus: nextStatus });
};

export const getAllOrders = async (opts?: {
  status?: string;
  paymentStatus?: string;
  q?: string;
  from?: string;
  to?: string;
  branchId?: string;
  currencyId?: string;
}) => {
  const filter: Record<string, unknown> = {};
  if (opts?.branchId) filter.branchId = opts.branchId;
  const currencyFilter = await getOrderCurrencyFilter(opts?.currencyId, opts?.branchId);
  filter.$and = [staffOrderFilter(), ...((currencyFilter as any).$or ? [currencyFilter] : [])];
  if (opts?.status) filter.status = opts.status;
  if (opts?.paymentStatus) filter.paymentStatus = opts.paymentStatus;
  if (opts?.from || opts?.to) {
    const createdAt: Record<string, Date> = {};
    if (opts.from) {
      const fromDate = new Date(opts.from);
      if (!Number.isNaN(fromDate.getTime())) {
        createdAt.$gte = fromDate;
      }
    }
    if (opts.to) {
      const toDate = new Date(opts.to);
      if (!Number.isNaN(toDate.getTime())) {
        toDate.setHours(23, 59, 59, 999);
        createdAt.$lte = toDate;
      }
    }
    if (Object.keys(createdAt).length > 0) {
      filter.createdAt = createdAt;
    }
  }

  if (opts?.q) {
    const normalizedQuery = opts.q.trim();
    const users = await User.find({
      $or: [
        { email: { $regex: normalizedQuery, $options: "i" } },
        { name: { $regex: normalizedQuery, $options: "i" } },
      ],
    }).select("_id");
    const userIds = users.map((u) => u._id);
    const escapedQuery = escapeRegex(normalizedQuery);
    const orClauses = [
      userIds.length ? { user: { $in: userIds } } : null,
      Types.ObjectId.isValid(normalizedQuery) ? { _id: new Types.ObjectId(normalizedQuery) } : null,
      { $expr: { $regexMatch: { input: { $toString: "$_id" }, regex: escapedQuery, options: "i" } } },
      { address: { $regex: normalizedQuery, $options: "i" } },
    ].filter(Boolean) as Record<string, unknown>[];
    if (orClauses.length) {
      if (filter.$and) (filter.$and as Record<string, unknown>[]).push({ $or: orClauses });
      else filter.$or = orClauses;
    }
  }

  return Order.find(filter)
    .sort({ createdAt: -1 })
    .populate("currency")
    .populate("refunds.currency")
    .populate("user")
    .populate("items.product")
    .populate("addressRef");
};

export const getOrderById = async (id: string, userId?: Types.ObjectId, branchId?: string, driverId?: Types.ObjectId) => {
  const filter: Record<string, unknown> = { _id: id };
  if (branchId) filter.branchId = branchId;
  if (driverId) filter.driverId = driverId;
  const order = await Order.findOne(filter)
    .populate("currency")
    .populate("refunds.currency")
    .populate("user", "name phone phoneCountryCode email")
    .populate("statusHistory.actor", "name email")
    .populate("driverId", "name phone phoneCountryCode email driverStatus ratingAverage ratingCount")
    .populate("branchId")
    .populate("items.product")
    .populate("addressRef");
  if (!order) return null;
  if (!userId) assertStaffOrderAvailable(order);
  const orderUserId =
    typeof order.user === "string"
      ? order.user
      : ((order.user as { _id?: Types.ObjectId | string } | null)?._id?.toString() ?? order.user?.toString());
  if (userId && orderUserId !== userId.toString()) return null;
  return order;
};

const populateOrderDetail = (query: ReturnType<typeof Order.findById>) =>
  query
    .populate("statusHistory.actor", "name email")
    .populate("currency")
    .populate("refunds.currency")
    .populate("user")
    .populate("driverId")
    .populate("branchId")
    .populate("items.product")
    .populate("addressRef");

const syncDriverRatingAggregate = async (driverId: Types.ObjectId | string) => {
  const ratedOrders = await Order.find({
    driverId,
    driverRating: { $ne: null },
  }).select("driverRating");

  const ratingCount = ratedOrders.length;
  const ratingAverage = ratingCount
    ? Number(
        (
          ratedOrders.reduce((sum, item) => sum + Number(item.driverRating || 0), 0) /
          ratingCount
        ).toFixed(2)
      )
    : 0;

  await User.findByIdAndUpdate(driverId, { ratingCount, ratingAverage });
};

const buildOrderItems = async (itemsInput?: CheckoutItemInput[], userId?: Types.ObjectId, branchId?: string) => {
  if (itemsInput && itemsInput.length > 0) {
    const ids = itemsInput.map((i) => i.productId);
    const products = await Product.find({ _id: { $in: ids }, ...(branchId ? { branchId } : {}), isPublic: { $ne: false } });
    const productMap = new Map(products.map((p) => [p._id.toString(), p]));
    return itemsInput.map((item) => {
      const product = productMap.get(item.productId);
      if (!product) throw { status: 404, message: "Product not found" };
      const variant = findProductVariant(product, item.variantId);
      if (item.variantId && !variant) throw { status: 404, message: "Product variant not found" };
      if (!isVariantAvailable(product, variant)) throw { status: 404, message: "Product not found" };
      assertProductQuantity(item.quantity, product.unit, item.unit);
      const price = getEffectiveVariantPrice(product, variant);
      return { unit: product.unit || "piece", unitLabel: product.unitLabel, product: product._id, variantId: variant?._id, variantAttributes: getVariantAttributes(variant), quantity: item.quantity, price };
    });
  }
  if (!userId) throw { status: 400, message: "No items provided" };
  const cart = await Cart.findOne({ user: userId });
  if (!cart || cart.items.length === 0) throw { status: 400, message: "Cart is empty" };
  const cartIds = cart.items.map((item) => item.product);
  const products = await Product.find({ _id: { $in: cartIds }, ...(branchId ? { branchId } : {}), isPublic: { $ne: false } });
  const productMap = new Map(products.map((p) => [p._id.toString(), p]));
  const filtered = cart.items.filter((item) => {
    const product = productMap.get(item.product.toString());
    if (!product) return false;
    const variant = findProductVariant(product, item.variantId?.toString());
    if (item.variantId && !variant) return false;
    return isVariantAvailable(product, variant);
  });
  if (filtered.length === 0) throw { status: 400, message: "Cart items not available for this branch" };
  return filtered.map((item) => {
    const product = productMap.get(item.product.toString())!;
    const variant = findProductVariant(product, item.variantId?.toString());
    assertProductQuantity(item.quantity, product.unit, item.unit);
    const price = getEffectiveVariantPrice(product, variant);
    return { unit: product.unit || "piece", unitLabel: product.unitLabel, product: product._id, variantId: variant?._id, variantAttributes: getVariantAttributes(variant), quantity: item.quantity, price };
  });
};

const getSettingsSnapshot = async (branchId: string) => {
  const settings = (await Settings.findOne({ branchId })) || (await Settings.create({ branchId }));
  return settings;
};

const getCurrencyId = (currency: any) => {
  if (!currency) return "";
  if (typeof currency === "string") return currency;
  return currency._id?.toString?.() || currency.toString?.() || "";
};

const getCouponCurrency = async (branchId: string, currency: any) => {
  const currencyId = getCurrencyId(currency);
  return currencyId
    ? Currency.findOne({ _id: currencyId, branchId, isActive: true })
    : getPrimaryCurrency(branchId);
};

const handleWalletDebit = async (userId: Types.ObjectId, branchId: string, amount: number, reference: string, currencyId?: string) => {
  const wallet = await Wallet.findOne({ user: userId });
  if (!wallet) throw { status: 404, message: "Wallet not found" };
  const primary = await getPrimaryCurrency(branchId);
  const currency = currencyId
    ? await Currency.findOne({ _id: currencyId, branchId, isActive: true })
    : primary;
  if (!currency) throw { status: 404, message: "Currency not found" };
  await ensureWalletBalances(wallet, branchId);
  const debitCurrencyId = currency._id.toString();
  const exchangeRate = Number(currency.exchangeRate || 1);
  const debitAmount = currency.isPrimary ? amount : amount / (exchangeRate > 0 ? exchangeRate : 1);
  const balance = getWalletCurrencyBalance(wallet, debitCurrencyId);
  if (balance < debitAmount) throw { status: 400, message: "Insufficient wallet balance" };
  const nextBalance = balance - debitAmount;
  const item = (wallet.balances || []).find((entry: any) => getCurrencyId(entry.currency) === debitCurrencyId);
  if (item) item.amount = nextBalance;
  else wallet.balances.push({ currency: currency._id, amount: nextBalance });
  wallet.balance = getWalletCurrencyBalance(wallet, primary._id.toString());
  await wallet.save();
  await WalletTransaction.create({
    user: userId,
    amount: debitAmount,
    currency: currency._id,
    type: "DEBIT",
    source: "ORDER",
    reference,
    balanceAfter: nextBalance,
  });
  const user = await User.findById(userId);
  if (user) await updateMembershipOnBalanceChange(user, nextBalance, branchId, debitCurrencyId);
  return { amount: debitAmount, currency: currency._id, primaryCurrency: primary._id };
};

const tryConsumeRewardToken = async (userId: Types.ObjectId, rewardValue: number, apply: boolean) => {
  if (!apply) return { applied: false, discount: 0, tokenId: undefined };
  if (!(rewardValue > 0)) throw { status: 409, message: "Points reward is not available" };
  const token = await RewardToken.findOneAndUpdate(
    { user: userId, consumed: false },
    { $set: { consumed: true } },
    { new: true, sort: { createdAt: 1, _id: 1 } }
  );
  if (!token) throw { status: 409, message: "Points reward is no longer available. Please review your cart." };
  return { applied: true, discount: rewardValue, tokenId: token._id };
};

const normalizeCouponCode = (code: string) => code.trim().toUpperCase();

const applyCoupon = async (
  userId: Types.ObjectId,
  branchId: string,
  subtotal: number,
  deliveryFee: number,
  items: { product: Types.ObjectId; variantId?: Types.ObjectId | string; variantAttributes?: Record<string, string>; quantity: number; price: number }[],
  orderCurrencyId: string,
  code?: string
) => {
  if (!code) return { coupon: null, discount: 0, freeDelivery: false };
  const normalized = normalizeCouponCode(code);
  const coupon = await Coupon.findOne({ code: normalized, isActive: true, branchId });
  if (!coupon) throw { status: 404, message: "Coupon not found" };
  const orderNumber = getCouponOrderNumber(coupon);
  if (orderNumber !== undefined && await countQualifyingCouponOrders(userId) + 1 !== orderNumber) {
    throw { status: 400, message: couponOrderMessage(orderNumber) };
  }
  if (coupon.rewardToken && coupon.usedCount > 0) throw { status: 409, message: "Coupon already used" };
  if (coupon.expiresAt && coupon.expiresAt.getTime() < Date.now()) {
    throw { status: 400, message: "Coupon expired" };
  }
  if (coupon.assignedUsers && coupon.assignedUsers.length > 0) {
    const allowed = coupon.assignedUsers.some((id) => id.toString() === userId.toString());
    if (!allowed) {
      throw { status: 403, message: "Coupon not available for this user" };
    }
  }
  if (coupon.assignedMembershipLevels && coupon.assignedMembershipLevels.length > 0) {
    const user = await User.findById(userId).select("membershipLevel");
    const level = user?.membershipLevel || "None";
    if (!coupon.assignedMembershipLevels.includes(level)) {
      throw { status: 403, message: "Coupon not available for this membership level" };
    }
  }
  const userUsedCount = await CouponRedemption.countDocuments({ coupon: coupon._id, user: userId });
  const legacyScope = coupon.maxUsesScope || "PER_USER";
  const maxUsesPerUser = coupon.maxUsesPerUser ?? (legacyScope === "PER_USER" ? coupon.maxUses : undefined);
  const maxUsesGlobal = coupon.maxUsesGlobal ?? (legacyScope === "GLOBAL" ? coupon.maxUses : undefined);
  if (coupon.usageType === "SINGLE" && userUsedCount > 0) {
    throw { status: 400, message: "Coupon already used" };
  }
  if (coupon.usageType === "MULTIPLE") {
    if (maxUsesPerUser && userUsedCount >= maxUsesPerUser) {
      throw { status: 400, message: "Coupon usage limit reached" };
    }
    if (maxUsesGlobal && (coupon.usedCount || 0) >= maxUsesGlobal) {
      throw { status: 400, message: "Coupon usage limit reached" };
    }
  }
  if (roundAmount(subtotal) < roundAmount(coupon.minimumOrderAmount || 0)) {
    throw { status: 400, message: "Order subtotal is below the coupon minimum order amount" };
  }
  let eligibleSubtotal = subtotal;
  if (coupon.assignedProducts && coupon.assignedProducts.length > 0) {
    const eligibleIds = new Set(coupon.assignedProducts.map((id) => id.toString()));
    eligibleSubtotal = items.reduce((sum, item) => {
      if (!eligibleIds.has(item.product.toString())) return sum;
      return roundAmount(sum + roundAmount(item.price * item.quantity));
    }, 0);
    if (eligibleSubtotal <= 0) {
      throw { status: 400, message: "Coupon not applicable to these items" };
    }
  }

  let fixedCouponCurrency = null;
  if (!coupon.freeDelivery && coupon.discountType === "FIXED") {
    fixedCouponCurrency = await getCouponCurrency(branchId, coupon.currency);
    if (!fixedCouponCurrency) throw { status: 400, message: "Coupon currency not found" };
    if (fixedCouponCurrency._id.toString() !== orderCurrencyId) {
      throw { status: 400, message: "Coupon is not available for the selected currency" };
    }
  }

  const rawDiscount = coupon.discountType === "PERCENT"
    ? (eligibleSubtotal * coupon.discountValue) / 100
    : coupon.discountValue * (fixedCouponCurrency?.isPrimary ? 1 : Number(fixedCouponCurrency?.exchangeRate || 1));
  if (!coupon.freeDelivery && coupon.discountType === "FIXED" && roundAmount(rawDiscount) > roundAmount(eligibleSubtotal)) {
    throw { status: 400, message: "Coupon value exceeds the cart subtotal" };
  }
  const maxTotal = eligibleSubtotal;
  const discount = coupon.freeDelivery ? deliveryFee : Math.max(0, Math.min(maxTotal, rawDiscount));
  return { coupon, discount, freeDelivery: coupon.freeDelivery };
};

const applyCoupons = async (
  userId: Types.ObjectId,
  branchId: string,
  subtotal: number,
  deliveryFee: number,
  items: { product: Types.ObjectId; variantId?: Types.ObjectId | string; variantAttributes?: Record<string, string>; quantity: number; price: number }[],
  codes: string[],
  orderCurrencyId: string
) => {
  if (!codes.length) return { coupons: [], discount: 0, deliveryDiscount: 0 };
  let freeDeliveryApplied = false;
  let discountTotal = 0;
  let productDiscountTotal = 0;
  const coupons = [];
  for (const code of codes) {
    const result = await applyCoupon(userId, branchId, subtotal, deliveryFee, items, orderCurrencyId, code);
    if (!result.coupon) continue;
    let discount = result.discount;
    if (!result.freeDelivery && result.coupon.discountType === "PERCENT") {
      // Apply the coupon's eligible share to the remaining merchandise value.
      const remaining = Math.max(0, subtotal - productDiscountTotal);
      discount = subtotal > 0 ? roundAmount(discount * remaining / subtotal) : 0;
    }
    if (result.freeDelivery) {
      if (freeDeliveryApplied) {
        discount = 0;
      } else {
        freeDeliveryApplied = true;
      }
    }
    if (!result.freeDelivery) {
      productDiscountTotal = roundAmount(productDiscountTotal + discount);
      if (productDiscountTotal > roundAmount(subtotal)) {
        throw { status: 400, message: "Combined coupon discounts exceed the cart subtotal" };
      }
    }
    discountTotal = roundAmount(discountTotal + discount);
    coupons.push(result.coupon);
  }
  return { coupons, discount: discountTotal, deliveryDiscount: freeDeliveryApplied ? deliveryFee : 0 };
};

const maybeGenerateReward = async (userId: Types.ObjectId, newPoints: number, branchId: string) => {
  const settings = await getSettingsSnapshot(branchId);
  const threshold = settings.rewardThresholdPoints;
  const user = await User.findById(userId);
  if (!user) return;
  const currentTotal = user.points;
  const previousRewards = Math.floor(currentTotal / threshold);
  const nextTotal = currentTotal + newPoints;
  const newRewards = Math.floor(nextTotal / threshold) - previousRewards;
  user.points = nextTotal;
  await user.save();
  if (newRewards > 0) {
    const tokens = Array.from({ length: newRewards }).map(() => ({ user: userId }));
    await RewardToken.create(tokens);
  }
};

export const createOrder = async (
  userId: Types.ObjectId,
  branchId: string,
  payload: {
    fulfillmentType?: "DELIVERY" | "PICKUP";
    address?: string;
    lat?: number;
    lng?: number;
    addressId?: string;
    paymentMethod: PaymentMethod;
    notes?: string;
    useReward?: boolean;
    acceptReplacements?: boolean;
    couponCode?: string;
    couponCodes?: string[];
    currencyId?: string;
    expectedDeliveryFee?: number;
    items?: CheckoutItemInput[];
  }
) => {
  // The user ID is the lock's primary key, so this also protects multiple API instances.
  let lock;
  try {
    lock = await CheckoutLock.create({ _id: userId });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      throw { status: 409, message: "Another checkout is in progress. Please try again." };
    }
    throw error;
  }
  try {
    return await createOrderWithLock(userId, branchId, payload);
  } finally {
    await CheckoutLock.deleteOne({ _id: userId, token: lock.token });
  }
};

const createOrderWithLock = async (
  userId: Types.ObjectId,
  branchId: string,
  payload: Parameters<typeof createOrder>[2]
) => {
  const isPickup = payload.fulfillmentType === "PICKUP";
  let address = payload.address;
  let lat = payload.lat;
  let lng = payload.lng;
  let addressRef: Types.ObjectId | undefined;

  if (!isPickup && payload.addressId) {
    const saved = await Address.findOne({ _id: payload.addressId, user: userId });
    if (!saved) throw { status: 404, message: "Address not found" };
    address = saved.address;
    lat = saved.lat;
    lng = saved.lng;
    addressRef = saved._id;
  }

  if (!isPickup && (!address || lat === undefined || lng === undefined)) {
    throw { status: 400, message: "Address and location are required" };
  }

  const items = await buildOrderItems(payload.items, userId, branchId);
  const settings = await getSettingsSnapshot(branchId);
  const branch = await Branch.findById(branchId).select("name address lat lng openingHours timeZone");
  if (!branch) throw { status: 404, message: "Branch not found" };
  if (isPickup) {
    address = `${branch.name} — ${branch.address}`;
    lat = branch.lat; lng = branch.lng;
  }
  const subtotal = roundAmount(items.reduce((sum, item) => sum + roundAmount(item.price * item.quantity), 0));
  if (subtotal < roundAmount(settings.minimumOrderAmount ?? 0)) {
    throw { status: 400, message: "Order subtotal is below the minimum order amount" };
  }
  const distanceKm = isPickup ? 0 : await getRouteDistanceKm(
    { lat: branch.lat, lng: branch.lng },
    { lat: lat!, lng: lng! }
  );
  const deliveryFee = isPickup ? 0 : calculateDeliveryFee(distanceKm, settings.deliveryFreeKm, settings.deliveryRatePerKm, settings);
  if (payload.expectedDeliveryFee !== undefined && roundAmount(payload.expectedDeliveryFee) !== deliveryFee) {
    throw { status: 409, code: "DELIVERY_PRICE_CHANGED", message: "Delivery pricing changed. Review the updated total before placing your order." };
  }

  const requestedCodes = (payload.couponCodes && payload.couponCodes.length)
    ? payload.couponCodes
    : payload.couponCode ? [payload.couponCode] : [];
  const normalizedCodes = Array.from(new Set(requestedCodes.map(normalizeCouponCode))).filter(Boolean);
  if (!settings.allowMultipleCoupons && normalizedCodes.length > 1) {
    throw { status: 400, message: "Multiple coupons are not allowed" };
  }
  const primaryCurrency = await getPrimaryCurrency(branchId);
  const orderCurrency = payload.currencyId
    ? await Currency.findOne({ _id: payload.currencyId, branchId, isActive: true })
    : primaryCurrency;
  if (!orderCurrency) throw { status: 404, message: "Currency not found" };
  const couponResult = await applyCoupons(userId, branchId, subtotal, deliveryFee, items, normalizedCodes, orderCurrency._id.toString());
  if (isPickup && couponResult.coupons.some(coupon => coupon.freeDelivery)) throw { status: 400, message: "Delivery coupons cannot be used for store pickup" };
  const rewardResult = await tryConsumeRewardToken(userId, settings.rewardValue, payload.useReward ?? false);
  const discount = roundAmount(rewardResult.discount + couponResult.discount);
  const total = roundAmount(Math.max(0, subtotal + deliveryFee - discount));

  const reservedRewardCoupons: Types.ObjectId[] = [];
  const order = await (async () => {
    for (const coupon of couponResult.coupons.filter(coupon => coupon.rewardToken)) {
      const claimed = await Coupon.findOneAndUpdate(
        { _id: coupon._id, usedCount: 0, isActive: true }, { $inc: { usedCount: 1 } }, { new: true }
      );
      if (!claimed) throw { status: 409, message: "Points coupon is no longer available" };
      reservedRewardCoupons.push(coupon._id);
    }
    let walletDebit: { amount: number; currency: Types.ObjectId; primaryCurrency: Types.ObjectId } | undefined;
    if (payload.paymentMethod === "WALLET") {
      walletDebit = await handleWalletDebit(userId, branchId, total, "ORDER", orderCurrency._id.toString());
    }

    return await Order.create({
      user: userId,
      fulfillmentType: isPickup ? "PICKUP" : "DELIVERY",
      createdBy: userId,
      openingStatus: getOpeningStatus(branch),
      branchId,
      currency: orderCurrency._id,
      currencyExchangeRate: orderCurrency.isPrimary ? 1 : Number(orderCurrency.exchangeRate || 1),
      cancellationUntil: new Date(Date.now() + (settings.orderCancellationWindowSeconds ?? 120) * 1000),
      walletDebitAmount: walletDebit?.amount,
      walletDebitCurrency: walletDebit?.currency,
      walletPrimaryCurrency: walletDebit?.primaryCurrency,
      deliveryDiscount: couponResult.deliveryDiscount,
      items,
      status: "PENDING",
      paymentMethod: payload.paymentMethod,
      paymentStatus: payload.paymentMethod === "WALLET" ? "CONFIRMED" : "PENDING",
      address,
      addressRef: addressRef ?? null,
      lat,
      lng,
      notes: payload.notes,
      acceptReplacements: payload.acceptReplacements,
      subtotal,
      deliveryFee,
      deliveryPricing: isPickup ? null : getRangeDeliveryPricing(distanceKm, settings.deliveryRanges),
      deliveryDistanceKm: distanceKm,
      discount,
      couponCode: couponResult.coupons[0]?.code,
      couponCodes: couponResult.coupons.map((c) => c.code),
      couponDiscount: couponResult.discount,
      total,
      rewardApplied: rewardResult.applied,
      statusHistory: [{ status: "PENDING", at: new Date(), actor: userId }],
    });
  })().catch(async (error) => {
    // A failed payment/order write must leave the selected reward available for retry.
    if (reservedRewardCoupons.length) {
      await Coupon.updateMany({ _id: { $in: reservedRewardCoupons } }, { $set: { usedCount: 0 } });
    }
    if (rewardResult.tokenId) {
      await RewardToken.updateOne({ _id: rewardResult.tokenId }, { $set: { consumed: false } });
    }
    throw error;
  });

  if (couponResult.coupons.length) {
    await CouponRedemption.insertMany(
      couponResult.coupons.map((coupon) => ({ coupon: coupon._id, user: userId, order: order._id }))
    );
    await Coupon.updateMany(
      { _id: { $in: couponResult.coupons.map((c) => c._id), $nin: reservedRewardCoupons } },
      { $inc: { usedCount: 1 } }
    );
  }

  await Cart.findOneAndUpdate({ user: userId }, { items: [] });
  await AuditLog.create({ user: userId, type: "orders", action: "ORDER_CREATED", result: "SUCCESS", metadata: { orderId: order._id } });
  return populateOrderDetail(Order.findById(order._id));
};

export const estimateOrderDelivery = async (
  userId: Types.ObjectId,
  branchId: string,
  payload: { fulfillmentType?: "DELIVERY" | "PICKUP"; addressId?: string; lat?: number; lng?: number }
) => {
  if (payload.fulfillmentType === "PICKUP") {
    const branch = await Branch.findById(branchId).select("openingHours timeZone");
    if (!branch) throw { status: 404, message: "Branch not found" };
    return { distanceKm: 0, deliveryFee: 0, deliveryPricing: null, openingStatus: getOpeningStatus(branch) };
  }
  let lat = payload.lat;
  let lng = payload.lng;

  if (payload.addressId) {
    const saved = await Address.findOne({ _id: payload.addressId, user: userId });
    if (!saved) throw { status: 404, message: "Address not found" };
    lat = saved.lat;
    lng = saved.lng;
  }

  if (lat === undefined || lng === undefined) {
    throw { status: 400, message: "Location is required" };
  }

  const settings = await getSettingsSnapshot(branchId);
  const branch = await Branch.findById(branchId).select("lat lng openingHours timeZone");
  if (!branch) throw { status: 404, message: "Branch not found" };

  const distanceKm = await getRouteDistanceKm(
    { lat: branch.lat, lng: branch.lng },
    { lat, lng }
  );
  const deliveryFee = calculateDeliveryFee(distanceKm, settings.deliveryFreeKm, settings.deliveryRatePerKm, settings);

  return { distanceKm, deliveryFee, deliveryPricing: getRangeDeliveryPricing(distanceKm, settings.deliveryRanges), openingStatus: getOpeningStatus(branch) };
};

const assertDriverCanChange = (
  order: { status: string; statusHistory?: { status: string }[]; driverId?: unknown },
  nextDriverId: string | null | undefined
) => {
  const delivered = order.status === "DELIVERED" || order.statusHistory?.some(entry => entry.status === "DELIVERED");
  if (delivered && String(order.driverId || "") !== String(nextDriverId || "")) {
    throw { status: 400, message: "The driver cannot be changed after an order has been delivered" };
  }
};

export const updateOrderStatus = async (
  orderId: string,
  status: OrderStatus,
  paymentStatus?: "PENDING" | "CONFIRMED",
  branchId?: string,
  driverId?: string,
  expectedDriverId?: string,
  actorId?: Types.ObjectId
) => {
  const filter: Record<string, unknown> = { _id: orderId };
  if (branchId) filter.branchId = branchId;
  const order = await Order.findOne(filter);
  if (!order) throw { status: 404, message: "Order not found" };
  assertStaffOrderAvailable(order);
  const isPickup = order.fulfillmentType === "PICKUP";
  if (isPickup && (driverId || expectedDriverId || status === "SHIPPING")) {
    throw { status: 400, message: "Pickup orders do not use delivery drivers or shipping status" };
  }
  if (isPickup && status === "DELIVERED" && order.paymentMethod === "CASH_ON_DELIVERY" && (paymentStatus ?? order.paymentStatus) !== "CONFIRMED") {
    throw { status: 400, message: "Confirm cash received before completing pickup" };
  }
  if (expectedDriverId) {
    if (String(order.driverId || "") !== expectedDriverId) throw { status: 403, message: "This order is no longer assigned to you" };
    if (order.status === "CANCELLED") throw { status: 400, message: "This order has been cancelled" };
    if (order.status === "DELIVERED" && status !== "DELIVERED") throw { status: 400, message: "This order is already completed" };
    if (status === "DELIVERED" && order.status !== "DELIVERED" && (order.status !== "SHIPPING" || !order.driverStartedAt)) throw { status: 400, message: "Start delivery before completing this order" };
    if (!["SHIPPING", "DELIVERED"].includes(status)) throw { status: 400, message: "Invalid driver status" };
  }
  if (order.paymentMethod === "SHAM_CASH" && status !== "PENDING" && (paymentStatus ?? order.paymentStatus) !== "CONFIRMED") {
    throw { status: 400, message: "Confirm the Sham Cash payment before moving this order out of pending" };
  }
  if (driverId !== undefined) assertDriverCanChange(order, driverId);
  if (order.cashSettlement && paymentStatus && paymentStatus !== "CONFIRMED") {
    throw { status: 400, message: "A settled cash payment cannot be reopened" };
  }
  if (order.paymentMethod === "CASH_ON_DELIVERY" && order.driverId && paymentStatus === "CONFIRMED" && order.paymentStatus !== "CONFIRMED") {
    throw { status: 400, message: "Receive the driver's cash through Cash settlements to confirm this payment" };
  }
  if (order.paymentMethod === "CASH_ON_DELIVERY" && order.driverId && order.status === "DELIVERED" && status !== "DELIVERED") {
    throw { status: 400, message: "A delivered cash order must keep its delivery status for settlement" };
  }
  assertOrderCanRemainActive(order, status);
  const previousDriverId = order.driverId;
  if (driverId) {
    const driver = await User.findOne({ _id: driverId, deletedAt: null, role: "driver", branchIds: order.branchId });
    if (!driver) throw { status: 400, message: "Choose a driver from this branch" };
    order.driverId = driver._id;
    if (String(previousDriverId || "") !== driverId) {
      order.driverLocation = null;
      order.driverStartedAt = null;
      order.driverStartedBy = null;
    }
  }
  if (!isPickup && ["PROCESSING", "SHIPPING"].includes(status) && !order.driverId) {
    throw { status: 400, message: status === "PROCESSING" ? "A driver must be assigned before processing" : "A driver must be assigned before shipping" };
  }
  if (!isPickup && ["PROCESSING", "SHIPPING"].includes(status) && !driverId && !await User.exists({ _id: order.driverId, deletedAt: null, role: "driver", branchIds: order.branchId })) {
    throw { status: 400, message: "Choose a driver from this branch" };
  }
  // Staff release an order to the driver; only the driver's start ships it.
  const markReady = !expectedDriverId && status === "SHIPPING" && !order.driverStartedAt;
  if (markReady) status = "PROCESSING";
  if (markReady) order.driverReadyAt = order.driverReadyAt || new Date();
  else if (["PENDING", "PROCESSING", "CANCELLED"].includes(status)) order.driverReadyAt = null;
  if (expectedDriverId && status === "SHIPPING" && !order.driverStartedAt) {
    order.driverStartedAt = new Date();
    order.driverStartedBy = new Types.ObjectId(expectedDriverId);
  }
  if (["PENDING", "PROCESSING"].includes(status)) {
    order.driverStartedAt = null;
    order.driverStartedBy = null;
    order.driverLocation = null;
  }
  const previousStatus = order.status;
  order.status = status;
  if (paymentStatus) order.paymentStatus = paymentStatus;
  order.statusHistory.push({ status, at: new Date(), actor: actorId || expectedDriverId });
  // Driver updates alert the dashboard; staff edits only alert customers/drivers.
  order.$locals.notifyStaff = Boolean(expectedDriverId);
  await order.save();
  await syncDriverStatus(order.driverId);
  if (previousDriverId && String(previousDriverId) !== String(order.driverId)) await syncDriverStatus(previousDriverId);

  if (status === "DELIVERED" && previousStatus !== "DELIVERED") {
    const settings = await getSettingsSnapshot(order.branchId.toString());
    const earned = calculatePointsEarned(order.subtotal, settings.pointsPerAmount);
    await PointsTransaction.create({ user: order.user, points: earned, type: "EARN", reference: order._id.toString() });
    await maybeGenerateReward(order.user as Types.ObjectId, earned, order.branchId.toString());
  }

  await AuditLog.create({ user: order.user, type: "orders", action: "ORDER_STATUS_UPDATE", result: "SUCCESS", metadata: { orderId: orderId, status } });
  return order;
};

export const assignDriverToOrder = async (orderId: string, driverId: string, branchId?: string) => {
  const filter: Record<string, unknown> = { _id: orderId };
  if (branchId) filter.branchId = branchId;
  const order = await Order.findOne(filter);
  if (!order) throw { status: 404, message: "Order not found" };
  assertStaffOrderAvailable(order);
  if (order.fulfillmentType === "PICKUP") throw { status: 400, message: "Pickup orders do not use delivery drivers" };
  assertDriverCanChange(order, driverId);
  const previousDriverId = order.driverId;

  const driver = await User.findOne({ _id: driverId, deletedAt: null, role: "driver", branchIds: order.branchId });
  if (!driver) throw { status: 404, message: "Driver not found" };

  order.driverId = driver._id;
  order.driverLocation = null;
  if (String(previousDriverId || "") !== String(driver._id)) {
    order.driverStartedAt = null;
    order.driverStartedBy = null;
  }
  order.$locals.notifyStaff = false;
  await order.save();
  await syncDriverStatus(driver._id);
  if (previousDriverId && previousDriverId.toString() !== driver._id.toString()) {
    await syncDriverStatus(previousDriverId);
  }
  return order;
};

export const updateOrderDetails = async (
  orderId: string,
  payload: { notes?: string; driverId?: string | null },
  branchId?: string
) => {
  const filter: Record<string, unknown> = { _id: orderId };
  if (branchId) filter.branchId = branchId;
  const order = await Order.findOne(filter);
  if (!order) throw { status: 404, message: "Order not found" };
  assertStaffOrderAvailable(order);
  if (order.fulfillmentType === "PICKUP" && payload.driverId) throw { status: 400, message: "Pickup orders do not use delivery drivers" };
  if (payload.driverId !== undefined) assertDriverCanChange(order, payload.driverId);
  order.$locals.notifyStaff = false;

  if (payload.notes !== undefined) {
    order.notes = payload.notes.trim() || undefined;
  }

  if (payload.driverId !== undefined) {
    const previousDriverId = order.driverId;
    if (!payload.driverId) {
      if (order.fulfillmentType !== "PICKUP" && ["PROCESSING", "SHIPPING"].includes(order.status)) throw { status: 400, message: "Processing and shipping orders must keep an assigned driver" };
      order.driverId = null as any;
      order.driverLocation = null;
      order.driverStartedAt = null;
      order.driverStartedBy = null;
      await order.save();
      if (previousDriverId) {
        await syncDriverStatus(previousDriverId);
      }
    } else {
      const driver = await User.findOne({ _id: payload.driverId, deletedAt: null, role: "driver", branchIds: order.branchId });
      if (!driver) throw { status: 404, message: "Driver not found" };
      order.driverId = driver._id;
      order.driverLocation = null;
      if (String(previousDriverId || "") !== String(driver._id)) {
        order.driverStartedAt = null;
        order.driverStartedBy = null;
      }
      await order.save();
      await syncDriverStatus(driver._id);
      if (previousDriverId && previousDriverId.toString() !== driver._id.toString()) {
        await syncDriverStatus(previousDriverId);
      }
    }
  } else {
    await order.save();
  }

  const populated = await populateOrderDetail(Order.findById(order._id));
  if (!populated) throw { status: 404, message: "Order not found" };
  return populated;
};

export const updateOrderDriverLocation = async (
  orderId: string,
  userId: Types.ObjectId,
  lat: number,
  lng: number,
  allowOverride = false
) => {
  const order = await Order.findById(orderId);
  if (!order) throw { status: 404, message: "Order not found" };
  if (order.fulfillmentType === "PICKUP") throw { status: 400, message: "Pickup orders do not use driver tracking" };
  assertStaffOrderAvailable(order);

  if (!allowOverride) {
    if (!order.driverId) throw { status: 403, message: "Driver not assigned" };
    if (order.driverId.toString() !== userId.toString()) {
      throw { status: 403, message: "Forbidden" };
    }
    if (order.status === "SHIPPING" && !order.driverStartedAt) throw { status: 400, message: "Start delivery before sharing location" };
    if (order.status !== "SHIPPING") {
      throw { status: 400, message: "Order is not shipping" };
    }
  }

  order.driverLocation = { lat, lng, updatedAt: new Date() };
  await order.save();
  return order;
};

export const getOrdersForDriver = async (driverId: Types.ObjectId) => {
  const orders = await Order.find({ driverId, fulfillmentType: { $ne: "PICKUP" } })
    .sort({ createdAt: -1 })
    .populate("currency")
    .populate("refunds.currency")
    .populate("user", "name phone phoneCountryCode email")
    .populate("items.product")
    .populate("addressRef");
  return orders.map((order) => {
    const addressRef = order.addressRef as { lat?: number; lng?: number } | null;
    if ((order.lat === undefined || order.lng === undefined) && addressRef && typeof addressRef === "object") {
      order.set("lat", order.lat ?? addressRef.lat, { strict: false });
      order.set("lng", order.lng ?? addressRef.lng, { strict: false });
    }
    return order;
  });
};

export const updateOrderStatusAsDriver = async (orderId: string, userId: Types.ObjectId, status: OrderStatus) => {
  const order = await Order.findById(orderId);
  if (!order) throw { status: 404, message: "Order not found" };
  assertStaffOrderAvailable(order);
  if (!order.driverId) throw { status: 403, message: "Driver not assigned" };
  if (order.driverId.toString() !== userId.toString()) throw { status: 403, message: "Forbidden" };

  // Use the same completion path for drivers and staff so delivered orders also
  // award points/rewards and capture their notifications consistently.
  return updateOrderStatus(orderId, status, undefined, order.branchId.toString(), undefined, userId.toString());
};

export const rateDriverForOrder = async (
  orderId: string,
  userId: Types.ObjectId,
  rating: number,
  branchId?: string
) => {
  const filter: Record<string, unknown> = { _id: orderId };
  if (branchId) filter.branchId = branchId;

  const order = await Order.findOne(filter);
  if (!order) throw { status: 404, message: "Order not found" };
  assertStaffOrderAvailable(order);
  if (order.user.toString() !== userId.toString()) throw { status: 403, message: "Forbidden" };
  if (order.status !== "DELIVERED") throw { status: 400, message: "Only delivered orders can be rated" };
  if (!order.driverId) throw { status: 400, message: "No driver assigned to this order" };

  const driver = await User.findById(order.driverId);
  if (!driver || driver.role !== "driver") throw { status: 404, message: "Driver not found" };

  order.driverRating = rating;
  order.driverRatedAt = new Date();

  await order.save();
  await syncDriverRatingAggregate(driver._id);

  const populated = await populateOrderDetail(Order.findById(order._id));
  if (!populated) throw { status: 404, message: "Order not found" };
  return populated;
};

export const deleteOrder = async (orderId: string, branchId: string) => {
  const order = await Order.findOne({ _id: orderId, branchId });
  if (!order) throw { status: 404, message: "Order not found" };
  if (order.isLocked) throw { status: 409, message: "Unlock this order before deleting it" };
  if ((order.refunds.some(refund => refund.settlementStatus === "PENDING") || order.replacements.some(entry => entry.settlementStatus === "PENDING"))) {
    throw { status: 409, message: "Wait for pending refunds to complete before deleting this order" };
  }
  // The version and eligibility checks are atomic with deletion, including a concurrent lock or refund.
  const result = await Order.deleteOne({
    _id: order._id, branchId, __v: order.__v, isLocked: { $ne: true },
    "refunds.settlementStatus": { $ne: "PENDING" },
    "replacements.settlementStatus": { $ne: "PENDING" },
  });
  if (!result.deletedCount) throw { status: 409, message: "Order changed. Refresh and try again" };
  await syncDriverStatus(order.driverId);
};
