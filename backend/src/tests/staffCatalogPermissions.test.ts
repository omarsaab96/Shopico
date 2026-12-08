import { describe, expect, test, vi } from "vitest";
import productRoutes from "../routes/product.routes";
import categoryRoutes from "../routes/category.routes";

const route = (router: any, path: string, method: string) => router.stack.find((layer: any) => layer.route?.path === path && layer.route.methods[method]).route.stack;
const run = (handler: any, permissions: string[], role = "staff", assigned = true) => {
  const branch = "507f1f77bcf86cd799439011";
  const req: any = { user: { role, permissions, branchIds: assigned ? [branch] : [] }, headers: { "x-branch-id": branch }, query: {} };
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
  const next = vi.fn();
  handler(req, res, next);
  return { req, res, next };
};

describe.each([
  [productRoutes, "/staff/catalog", "products:view"],
  [productRoutes, "/staff/barcode", "products:view"],
  [productRoutes, "/summary", "products:view"],
  [categoryRoutes, "/staff/catalog", "categories:view"],
] as const)("staff catalog route %s %s", (router, path, permission) => {
  test("requires role, view permission, and assigned branch", () => {
    const handlers = route(router, path, "get");
    expect(run(handlers[1].handle, [permission], "customer").res.status).toHaveBeenCalledWith(403);
    expect(run(handlers[2].handle, []).res.status).toHaveBeenCalledWith(403);
    expect(run(handlers[2].handle, [permission]).next).toHaveBeenCalledOnce();
    expect(run(handlers[3].handle, [permission], "staff", false).res.status).toHaveBeenCalledWith(403);
    expect(run(handlers[3].handle, [permission]).next).toHaveBeenCalledOnce();
  });
});

test.each([[productRoutes, "products"], [categoryRoutes, "categories"]] as const)("management routes require view and manage together", (router, entity) => {
  for (const [path, method] of [["/", "post"], ["/:id", "put"], ["/:id", "delete"]]) {
    const handler = route(router, path, method)[2].handle;
    expect(run(handler, [`${entity}:view`]).res.status).toHaveBeenCalledWith(403);
    expect(run(handler, [`${entity}:manage`]).res.status).toHaveBeenCalledWith(403);
    expect(run(handler, [`${entity}:view`, `${entity}:manage`]).next).toHaveBeenCalledOnce();
  }
});


test("barcode routes reject missing values rather than listing the catalog", () => {
  for (const [path, index] of [["/barcode", 1], ["/staff/barcode", 4]] as const) {
    const handler = route(productRoutes, path, "get")[index].handle;
    expect(run(handler, ["products:view"]).res.status).toHaveBeenCalledWith(400);
  }
});
