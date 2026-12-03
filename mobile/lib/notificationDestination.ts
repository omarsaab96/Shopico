export type NotificationTapAction = { kind: "PAGE"; page: string } | { kind: "PRODUCT" | "CATEGORY"; id: string };
const pages: Record<string, string> = {
  notifications: "/notifications", home: "/home", store: "/(tabs)/store", cart: "/cart", categories: "/categories",
  orders: "/orders", wallet: "/wallet", points: "/points", membership: "/membership", profile: "/profile", addresses: "/addresses",
};
const objectId = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{24}$/i.test(value);
export function notificationDestination(data: { orderId?: string; screen?: string; action?: NotificationTapAction } | undefined, role?: string): string {
  if (objectId(data?.orderId)) return role === "driver" ? `/driver-orders/${data.orderId}` : `/orders/${data.orderId}`;
  const action = data?.action;
  if (action) {
    if (action.kind === "PAGE") return Object.prototype.hasOwnProperty.call(pages, action.page) ? pages[action.page] : "/notifications";
    if (action.kind === "PRODUCT" && objectId(action.id)) return `/products/${action.id}`;
    if (action.kind === "CATEGORY" && objectId(action.id)) return `/categories/${action.id}`;
    return "/notifications";
  }
  return data?.screen && ["notifications", "wallet", "points", "membership"].includes(data.screen) ? pages[data.screen] : "/home";
}
export function notificationTargetBranch(data: { branchId?: string; action?: NotificationTapAction } | undefined): string | null {
  if (!objectId(data?.branchId)) return null;
  const action = data?.action;
  return action?.kind === "PRODUCT" || action?.kind === "CATEGORY" || (action?.kind === "PAGE" && ["home", "store", "cart", "categories"].includes(action.page)) ? data.branchId : null;
}
