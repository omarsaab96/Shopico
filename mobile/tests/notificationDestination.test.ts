import { expect, test } from "vitest";
import { notificationDestination, notificationTargetBranch, type NotificationTapAction } from "../lib/notificationDestination";
const id = "64a000000000000000000001";
const branchId = "64a000000000000000000002";
test.each(["home", "cart", "categories", "orders", "wallet", "points", "membership", "profile", "addresses", "notifications"])("opens the selected %s page", page => {
  expect(notificationDestination({ action: { kind: "PAGE", page } })).toBe(`/${page}`);
});
test("opens store, category and product routes", () => {
  expect(notificationDestination({ action: { kind: "PAGE", page: "store" } })).toBe("/(tabs)/store");
  expect(notificationDestination({ action: { kind: "PRODUCT", id } })).toBe(`/products/${id}`);
  expect(notificationDestination({ action: { kind: "CATEGORY", id } })).toBe(`/categories/${id}`);
});
test("unsafe or malformed destinations fall back to the notification inbox", () => {
  for (const action of [{ kind: "PAGE", page: "javascript:alert(1)" }, { kind: "PAGE", page: "__proto__" }, { kind: "PRODUCT", id: "../wallet" }, { kind: "CATEGORY", id: "" }]) {
    expect(notificationDestination({ action: action as NotificationTapAction })).toBe("/notifications");
  }
});
test("legacy driver, customer and wallet notifications retain their destinations", () => {
  expect(notificationDestination({ orderId: id }, "driver")).toBe(`/driver-orders/${id}`);
  expect(notificationDestination({ orderId: id }, "customer")).toBe(`/orders/${id}`);
  expect(notificationDestination({ screen: "wallet" })).toBe("/wallet");
  expect(notificationDestination({ screen: "membership" })).toBe("/membership");
  expect(notificationDestination(undefined)).toBe("/home");
});
test("branch-scoped targets carry the campaign branch while account pages keep the current branch", () => {
  expect(notificationTargetBranch({ branchId, action: { kind: "PRODUCT", id } })).toBe(branchId);
  expect(notificationTargetBranch({ branchId, action: { kind: "CATEGORY", id } })).toBe(branchId);
  expect(notificationTargetBranch({ branchId, action: { kind: "PAGE", page: "store" } })).toBe(branchId);
  expect(notificationTargetBranch({ branchId, action: { kind: "PAGE", page: "profile" } })).toBeNull();
  expect(notificationTargetBranch({ branchId: "invalid", action: { kind: "PRODUCT", id } })).toBeNull();
});
