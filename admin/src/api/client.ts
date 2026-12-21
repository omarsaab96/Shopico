import axios from "axios";
import type { ApiUser, Branch, Category, Product, Order, WalletTopUp, Settings, Announcement, Coupon, Currency } from "../types/api";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE || "http://localhost:4000/api",
  withCredentials: true,
});

const handleUnauthorized = () => {
  localStorage.removeItem("accessToken");
  localStorage.removeItem("refreshToken");

  if (window.location.pathname !== "/login") {
    window.location.replace("/login");
  }
};

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("accessToken");
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  const branchId = localStorage.getItem("branchId");
  if (branchId) {
    config.headers = config.headers || {};
    config.headers["x-branch-id"] = branchId;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const requestUrl = String(error?.config?.url || "");
    const isAuthRequest =
      requestUrl.includes("/auth/login") ||
      requestUrl.includes("/auth/password-status") ||
      requestUrl.includes("/auth/set-password");

    if (status === 401 && !isAuthRequest) {
      handleUnauthorized();
    }

    return Promise.reject(error);
  }
);

export interface AuthResponse {
  user: ApiUser;
  accessToken: string;
  refreshToken: string;
}

export const login = async (email: string, password: string) => {
  const res = await api.post<{ data: AuthResponse }>("/auth/login", { email, password });
  return res.data.data;
};

export const checkPasswordStatus = async (email: string, setupToken?: string) => {
  const res = await api.post<{ data: { exists: boolean; hasPassword: boolean; canSetPassword?: boolean } }>("/auth/password-status", { email, setupToken });
  return res.data.data;
};

export const setInitialPassword = async (email: string, setupToken: string, password: string) => {
  const res = await api.post<{ data: AuthResponse }>("/auth/set-password", { email, setupToken, password });
  return res.data.data;
};

export const fetchProfile = async () => {
  const res = await api.get<{ data: { user: ApiUser } }>("/auth/me");
  return res.data.data.user;
};

export const fetchUsers = async (params?: { q?: string; role?: string }) => {
  const res = await api.get<{ data: ApiUser[] }>("/users", { params });
  return res.data.data;
};

export type HasImageFilter = "yes" | "no";

export const fetchCategories = async (params?: { q?: string; hasImage?: HasImageFilter }) => {
  const res = await api.get<{ data: Category[] }>("/categories", { params });
  return res.data.data;
};

export const fetchProducts = async (params?: { q?: string; category?: string; hasImage?: HasImageFilter; includeUnavailable?: boolean; page?: number; limit?: number }) => {
  const res = await api.get<{ data: Product[] | { items: Product[]; total: number; page: number; limit: number; hasMore: boolean } }>("/products", {
    params: {
      ...params,
      includeUnavailable: params?.includeUnavailable ? "true" : undefined,
    },
  });
  return res.data.data;
};

export const fetchAllProducts = async (params?: { q?: string; category?: string; hasImage?: HasImageFilter; isPublic?: boolean; isAvailable?: boolean; isFeatured?: boolean; includeUnavailable?: boolean }) => {
  const res = await api.get<{ data: Product[] }>("/products/admin/all", {
    params: {
      ...params,
      includeUnavailable: params?.includeUnavailable ? "true" : undefined,
    },
  });
  return res.data.data;
};

export const fetchProductsAdmin = async (params?: { q?: string; category?: string; hasImage?: HasImageFilter; isPublic?: boolean; isAvailable?: boolean; isFeatured?: boolean; includeUnavailable?: boolean; page?: number; limit?: number }) => {
  const res = await api.get<{ data: { items: Product[]; total: number; page: number; limit: number; hasMore: boolean } }>(
    "/products/admin",
    {
      params: {
        ...params,
        includeUnavailable: params?.includeUnavailable ? "true" : undefined,
      },
    }
  );
  return res.data.data;
};

export const saveProduct = async (payload: Partial<Product>) => {
  if (payload._id) {
    const res = await api.put<{ data: Product }>(`/products/${payload._id}`, payload);
    return res.data.data;
  }
  const res = await api.post<{ data: Product }>("/products", payload);
  return res.data.data;
};

export const deleteProduct = async (id: string) => api.delete(`/products/${id}`);

export const importProductsFromExcel = async (file: File) => {
  const form = new FormData();
  form.append("file", file);
  const res = await api.post<{ data: { created: number; updated: number; skipped: number; total: number } }>(
    "/products/import",
    form,
    { headers: { "Content-Type": "multipart/form-data" } }
  );
  return res.data.data;
};

export const previewProductsImport = async (
  file: File,
  signal?: AbortSignal,
  onUploadProgress?: (progress: { percent: number; loaded: number; total: number }) => void
) => {
  const form = new FormData();
  form.append("file", file);
  const res = await api.post<{ data: {
    preview: {
      barcode: string;
      originalBarcode?: string;
      previousOriginalBarcode?: string;
      name: string;
      price: number | null;
      unit?: "piece" | "g" | "ml";
      unitLabel?: string;
      sourceUnit?: string;
      previousUnit?: "piece" | "g" | "ml";
      previousUnitLabel?: string;
      hasStock: boolean;
      action: string;
      reason?: string;
      reasonDetail?: string;
      previousName?: string;
      previousPrice?: number;
      previousHasStock?: boolean;
    }[];
    created: number; updated: number; skipped: number; total: number;
  } }>(
    "/products/import/preview",
    form,
    {
      headers: { "Content-Type": "multipart/form-data" },
      signal,
      onUploadProgress: onUploadProgress
        ? (event) => {
          if (!event.total) return;
          onUploadProgress({
            percent: Math.min(100, Math.round((event.loaded / event.total) * 100)),
            loaded: event.loaded,
            total: event.total,
          });
        }
        : undefined,
    }
  );
  return res.data.data;
};

export const bulkUpdateProductPrices = async (payload: {
  mode: "INCREASE" | "DISCOUNT";
  amountType: "FIXED" | "PERCENT";
  amount: number;
}) => {
  const res = await api.post<{ data: { modifiedCount: number } }>("/products/bulk-price", payload);
  return res.data.data;
};

export const bulkUpdateProductCategories = async (payload: {
  productIds: string[];
  categoryIds: string[];
}) => {
  const res = await api.post<{ data: { matchedCount: number; modifiedCount: number; categories: Category[] } }>(
    "/products/bulk-category",
    payload
  );
  return res.data.data;
};

export const fetchOrders = async (params?: {
  q?: string;
  status?: string;
  paymentStatus?: string;
  currencyId?: string;
  from?: string;
  to?: string;
}) => {
  const res = await api.get<{ data: Order[] }>("/orders/admin", { params });
  return res.data.data;
};

export const fetchOrderById = async (id: string) => {
  const res = await api.get<{ data: Order }>(`/orders/${id}`);
  return res.data.data;
};

export const updateOrderDetails = async (id: string, payload: { notes?: string; driverId?: string | null }) => {
  const res = await api.put<{ data: Order }>(`/orders/${id}`, payload);
  return res.data.data;
};

export const updateOrderStatus = async (id: string, status: string, paymentStatus?: string, driverId?: string) => {
  const res = await api.put<{ data: Order }>(`/orders/${id}/status`, { status, paymentStatus, driverId });
  return res.data.data;
};

export const assignOrderDriver = async (id: string, driverId: string) => {
  const res = await api.put<{ data: Order }>(`/orders/${id}/assign-driver`, { driverId });
  return res.data.data;
};

export const fetchDrivers = async () => {
  const users = await fetchUsers();
  return users.filter((user) => user.role === "driver");
};

export const fetchTopUps = async (params?: { status?: string; method?: string; q?: string; from?: string; to?: string }) => {
  const res = await api.get<{ data: WalletTopUp[] }>("/wallet/topups/admin", { params });
  return res.data.data;
};

export const updateTopUp = async (id: string, status: string, adminNote?: string) => {
  const res = await api.put<{ data: WalletTopUp }>(`/wallet/topups/${id}`, { status, adminNote });
  return res.data.data;
};

export const createTopUpRequestAdmin = async (payload: {
  userId?: string;
  email?: string;
  amount: number;
  currencyId?: string;
  method: "CASH_STORE" | "SHAM_CASH" | "BANK_TRANSFER";
  note?: string;
}) => {
  const res = await api.post<{ data: WalletTopUp }>("/wallet/topups/admin/request", payload);
  return res.data.data;
};

export const adminTopUpUser = async (userId: string, amount: number, note?: string, currencyId?: string) => {
  const res = await api.post<{ data: { wallet: { balance: number } } }>("/wallet/topups/admin/manual", {
    userId,
    amount,
    currencyId,
    note,
  });
  return res.data.data;
};

export const updateUserPermissions = async (userId: string, permissions: string[]) => {
  const res = await api.put<{ data: ApiUser }>(`/users/${userId}/permissions`, { permissions });
  return res.data.data;
};

export const updateUser = async (userId: string, payload: Partial<ApiUser>) => {
  const res = await api.put<{ data: ApiUser }>(`/users/${userId}`, payload);
  return res.data.data;
};

export const updateUserBranches = async (userId: string, branchIds: string[]) => {
  const res = await api.put<{ data: ApiUser }>(`/users/${userId}/branches`, { branchIds });
  return res.data.data;
};

export const deleteUser = async (userId: string) => {
  const res = await api.delete<{ data: { _id: string } }>(`/users/${userId}`);
  return res.data.data;
};

export const createUser = async (payload: {
  name: string;
  email: string;
  password?: string;
  role: string;
  phone?: string;
  permissions?: string[];
  branchIds?: string[];
}) => {
  const res = await api.post<{ data: ApiUser & { setupToken?: string } }>("/users", payload);
  return res.data.data;
};

export const fetchSettings = async () => {
  const res = await api.get<{ data: Settings }>("/settings");
  return res.data.data;
};

export const updateSettings = async (payload: Partial<Settings>) => {
  const res = await api.put<{ data: Settings }>("/settings", payload);
  return res.data.data;
};

export const fetchBranches = async (params?: { q?: string }) => {
  const res = await api.get<{ data: Branch[] }>("/branches", { params });
  return res.data.data;
};

export const fetchMyBranches = async () => {
  const res = await api.get<{ data: Branch[] }>("/branches/me");
  return res.data.data;
};

export const saveBranch = async (payload: Partial<Branch>) => {
  if (payload._id) {
    const res = await api.put<{ data: Branch }>(`/branches/${payload._id}`, payload);
    return res.data.data;
  }
  const res = await api.post<{ data: Branch }>("/branches", payload);
  return res.data.data;
};

export const deleteBranch = async (id: string) => api.delete(`/branches/${id}`);

export const fetchCurrencies = async (params?: { q?: string }) => {
  const res = await api.get<{ data: Currency[] }>("/currencies", { params });
  return res.data.data;
};

export const saveCurrency = async (payload: Partial<Currency>) => {
  if (payload._id) {
    const res = await api.put<{ data: Currency }>(`/currencies/${payload._id}`, payload);
    return res.data.data;
  }
  const res = await api.post<{ data: Currency }>("/currencies", payload);
  return res.data.data;
};

export const deleteCurrency = async (id: string) => api.delete(`/currencies/${id}`);

export const getImageKitAuth = async () => {
  const res = await api.get<{ data: { token: string; expire: number; signature: string; publicKey: string } }>(
    "/uploads/imagekit-auth"
  );
  return res.data.data;
};

export const fetchAnnouncements = async (params?: { q?: string; from?: string; to?: string }) => {
  const res = await api.get<{ data: Announcement[] }>("/announcements", { params });
  return res.data.data;
};

export const saveAnnouncement = async (payload: Partial<Announcement>) => {
  if (payload._id) {
    const res = await api.put<{ data: Announcement }>(`/announcements/${payload._id}`, payload);
    return res.data.data;
  }
  const res = await api.post<{ data: Announcement }>("/announcements", payload);
  return res.data.data;
};

export const deleteAnnouncement = async (id: string) => api.delete(`/announcements/${id}`);


export const fetchCoupons = async (params?: {
  q?: string;
  consumed?: boolean;
  enabled?: boolean;
  expiresFrom?: string;
  expiresTo?: string;
}) => {
  const res = await api.get<{ data: Coupon[] }>("/coupons", {
    params: {
      ...params,
      consumed: params?.consumed === undefined ? undefined : String(params.consumed),
      enabled: params?.enabled === undefined ? undefined : String(params.enabled),
    },
  });
  return res.data.data;
};

export const saveCoupon = async (payload: Partial<Coupon>) => {
  if (payload._id) {
    const res = await api.put<{ data: Coupon }>(`/coupons/${payload._id}`, payload);
    return res.data.data;
  }
  const res = await api.post<{ data: Coupon }>("/coupons", payload);
  return res.data.data;
};

export const deleteCoupon = async (id: string) => api.delete(`/coupons/${id}`);

export default api;

export const fetchBanners = async (params?: { q?: string; from?: string; to?: string }) => {
  const res = await api.get<{ data: Announcement[] }>("/banners", { params });
  return res.data.data;
};

export const saveBanner = async (payload: Partial<Announcement>) => {
  if (payload._id) {
    const res = await api.put<{ data: Announcement }>(`/banners/${payload._id}`, payload);
    return res.data.data;
  }
  const res = await api.post<{ data: Announcement }>("/banners", payload);
  return res.data.data;
};

export const deleteBanner = async (id: string) => api.delete(`/banners/${id}`);

export const unpublishProductsWithoutImages = async () => {
  const res = await api.post<{ data: { modifiedCount: number } }>("/products/unpublish-without-images");
  return res.data.data;
};

export type ItemRefundPreview = {
  cancelOrder: boolean;
  amount: number; newTotal: number; walletAmount: number; currency: Currency; creditWallet: boolean;
  expectedTotal: number; expectedRefundedQuantity: number; expectedPaymentStatus: "PENDING" | "CONFIRMED";
};
export const previewOrderItemRefund = async (orderId: string, itemIndex: number, quantity: number) => {
  const res = await api.post<{ data: ItemRefundPreview }>(`/orders/${orderId}/refund-item/preview`, { itemIndex, quantity });
  return res.data.data;
};
export const refundOrderItem = async (orderId: string, payload: {
  itemIndex: number; quantity: number; requestId: string; expectedTotal: number; expectedRefundedQuantity: number;
  expectedPaymentStatus: string; expectedAmount: number; expectedWalletAmount: number; expectedCancelOrder: boolean;
}) => {
  const res = await api.post<{ data: Order }>(`/orders/${orderId}/refund-item`, payload);
  return res.data.data;
};

export type ReplacementInput = { itemIndex: number; quantity: number; productId: string; variantId?: string; replacementQuantity: number };
export type ItemReplacementPreview = {
  token: string; originalAmount: number; replacementAmount: number; difference: number;
  price: number; newTotal: number; walletAmount: number; walletCurrency: Currency;
  walletCredit: number; balanceDue: number; cashToCollect: number; replacementName: string;
  replacementUnit: string; replacementUnitLabel?: string;
};
export const fetchReplacementProducts = async (orderId: string, q: string) => {
  const res = await api.get<{ data: Product[] }>(`/orders/${orderId}/replacement-products`, { params: { q } });
  return res.data.data;
};
export const previewOrderItemReplacement = async (orderId: string, payload: ReplacementInput) => {
  const res = await api.post<{ data: ItemReplacementPreview }>(`/orders/${orderId}/replace-item/preview`, payload);
  return res.data.data;
};
export const replaceOrderItem = async (orderId: string, payload: ReplacementInput & { requestId: string; expectedPreview: string }) => {
  const res = await api.post<{ data: Order }>(`/orders/${orderId}/replace-item`, payload);
  return res.data.data;
};

export interface RestockEntry {
  _id: string; productName: string; barcode?: string; quantity: number; unit: string; note: string;
  status: "PENDING" | "ACQUIRED" | "CANCELLED"; createdAt: string; resolvedAt?: string;
  requestedBy?: { name: string } | null; resolvedBy?: { name: string } | null;
  product?: { images?: { url: string }[] } | null;
}
export const fetchRestocks = async (branchId: string, page: number, status: string, signal?: AbortSignal) =>
  (await api.get<{ data: { items: RestockEntry[]; total: number } }>("/restocks", { headers: { "x-branch-id": branchId }, params: { page, status: status || undefined }, signal })).data.data;
export const resolveRestock = async (branchId: string, id: string, status: "ACQUIRED" | "CANCELLED") =>
  api.patch(`/restocks/${id}`, { status }, { headers: { "x-branch-id": branchId } });

export const deleteRestock = async (branchId: string, id: string) =>
  api.delete(`/restocks/${id}`, { headers: { "x-branch-id": branchId } });
