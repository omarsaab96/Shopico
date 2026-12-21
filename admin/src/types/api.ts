export type ProductUnit = "piece" | "g" | "ml";
export type UserRole = "customer" | "admin" | "manager" | "staff" | "driver";
export type DriverStatus = "AVAILABLE" | "BUSY";

export interface ApiUser {
  _id: string;
  name: string;
  email: string;
  role: UserRole;
  driverStatus?: DriverStatus;
  permissions?: string[];
  branchIds?: string[];
  phone?: string;
  phoneCountryCode?: string;
  phoneCountry?: string;
  phoneVerified?: boolean;
  membershipLevel?: string;
  points?: number;
  setupToken?: string;
}

export interface Category {
  sortOrder?: number;
  productCount?: number;
  _id: string;
  name: string;
  description?: string;
  imageUrl?: string | null;
}

export interface ProductImage {
  url: string;
  fileId: string;
}

export interface ProductVariant {
  _id?: string;
  sku?: string;
  barcode?: string;
  attributes: Record<string, string>;
  price?: number;
  promoPrice?: number;
  isPromoted?: boolean;
  isAvailable?: boolean;
  isPublic?: boolean;
  images?: ProductImage[];
}

export interface Product {
  isFeatured?: boolean;
  unit?: ProductUnit;
  unitLabel?: string;
  _id: string;
  name: string;
  description?: string;
  originalBarcode?: string;
  barcode?: string;
  price: number;
  marketValue?: number;
  useMarketValue?: boolean;
  promoPrice?: number;
  isPromoted?: boolean;
  isAvailable: boolean;
  isPublic?: boolean;
  images: ProductImage[];
  variants?: ProductVariant[];
  categories: Category[] | string[];
}

export interface OrderItem {
  variantId?: string;
  variantAttributes?: Record<string, string>;
  unit?: ProductUnit;
  unitLabel?: string;
  refundedQuantity?: number;
  product: Product | string;
  quantity: number;
  price: number;
}

export interface OrderAddressRef {
  _id: string;
  label: string;
  address: string;
  phone?: string;
}

export interface OrderRefund {
  settlementStatus?: "PENDING" | "COMPLETED";
  requestId: string;
  itemIndex: number;
  quantity: number;
  amount: number;
  walletAmount: number;
  currency?: Currency | string;
  disposition: "WALLET" | "TOTAL_REDUCTION";
  at: string;
}
export interface OrderReplacement {
  requestId: string; itemIndex: number; quantity: number; originalName: string; replacementName: string;
  replacementIndex: number; productId: string; variantId?: string; replacementQuantity: number;
  originalAmount: number; replacementAmount: number; difference: number; walletAmount: number;
  currency: Currency | string; balanceDue: number; at: string; settlementStatus: "PENDING" | "COMPLETED";
}

export interface Order {
  fulfillmentType?: "DELIVERY" | "PICKUP";
  replacements?: OrderReplacement[];
  replacementBalanceDue?: number;
  replacementWalletCredit?: number;
  acceptReplacements?: boolean;
  isLocked?: boolean;
  lockedAt?: string | null;
  lockedBy?: string | null;
  refundTotal?: number;
  refunds?: OrderRefund[];
  _id: string;
  user: ApiUser | string | null;
  createdBy?: string;
  items: OrderItem[];
  currency?: Currency | string;
  addressRef?: OrderAddressRef | string | null;
  driverId?: ApiUser | string | null;
  driverReadyAt?: string | null;
  driverStartedAt?: string | null;
  driverLocation?: { lat: number; lng: number; updatedAt?: string } | null;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  subtotal: number;
  deliveryFee: number;
  discount: number;
  couponCode?: string;
  couponCodes?: string[];
  couponDiscount?: number;
  total: number;
  address: string;
  deliveryDistanceKm: number;
  lat?: number;
  lng?: number;
  notes?: string;
  rewardApplied?: boolean;
  statusHistory?: { status: string; at: string; actor?: Pick<ApiUser, "_id" | "name" | "email"> | string | null }[];
  createdAt: string;
  updatedAt?: string;
}

export interface WalletTopUp {
  _id: string;
  user: ApiUser | string | null;
  amount: number;
  currency?: Currency | string;
  method: string;
  status: string;
  note?: string;
  adminNote?: string;
  createdAt: string;
}

export interface Settings {
  shamCashWalletAddress?: string;
  shamCashQrUrl?: string;
  supportPhone?: string;
  _id: string;
  deliveryRanges?: { upToKm: number | null; price: number }[];
  deliveryFreeKm: number;
  deliveryRatePerKm: number;
  deliveryPricingMode?: "PER_KM" | "RANGES";
  deliveryRangeEndKm?: number;
  deliveryRangeFee?: number;
  deliveryAdditionalRatePerKm?: number;
  minimumOrderAmount: number;
  orderCancellationWindowSeconds: number;
  allowMultipleCoupons: boolean;
  membershipGraceDays: number;
  membershipThresholds: { silver: number; gold: number; platinum: number; diamond: number };
  membershipThresholdsByCurrency?: {
    currency: Currency | string;
    thresholds: { silver: number; gold: number; platinum: number; diamond: number };
  }[];
  pointsPerAmount: number;
  rewardThresholdPoints: number;
  rewardValue: number;
}

export interface Branch {
  _id: string;
  name: string;
  address: string;
  phone?: string;
  lat: number;
  lng: number;
  openHours?: string;
  openingHours?: { day: number; start: string; end: string }[] | null;
  timeZone?: string;
  deliveryRadiusKm: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface Currency {
  _id: string;
  symbol: {
    en: string;
    ar?: string;
  };
  exchangeRate: number;
  isPrimary: boolean;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AnnouncementImage {
  url: string;
  fileId: string;
}

export interface Announcement {
  _id: string;
  title?: string;
  description?: string;
  link?: string;
  image?: AnnouncementImage;
  startsAt?: string;
  endsAt?: string;
  isEnabled: boolean;
  createdAt?: string;
  updatedAt?: string;
}


export type CouponDiscountType = "PERCENT" | "FIXED";
export type CouponUsageType = "SINGLE" | "MULTIPLE";
export type CouponMaxUsesScope = "PER_USER" | "GLOBAL";

export interface Coupon {
  _id: string;
  code: string;
  title?: string;
  description?: string;
  discountType: CouponDiscountType;
  discountValue: number;
  minimumOrderAmount?: number;
  firstOrderOnly?: boolean;
  orderNumber?: number | null;
  currency?: Currency | string;
  currencyId?: string;
  freeDelivery: boolean;
  restricted?: boolean;
  expiresAt?: string;
  assignedUsers?: ApiUser[] | string[] | null;
  assignedProducts?: Product[] | string[] | null;
  assignedMembershipLevels?: string[] | null;
  usageType: CouponUsageType;
  maxUses?: number;
  maxUsesScope?: CouponMaxUsesScope;
  maxUsesPerUser?: number;
  maxUsesGlobal?: number;
  usedCount?: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}
