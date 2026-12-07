import { beforeAll, expect, test } from "vitest";
import { resolve } from "node:path";

let normalizeUserPage: (data: unknown, page: number, limit: number) => unknown;
beforeAll(async () => {
  // Load the frontend utility without including frontend files in the backend build.
  const utilityPath = resolve(process.cwd(), "../admin/src/utils/userPagination.ts").split("\\").join("/");
  ({ normalizeUserPage } = await import(utilityPath));
});

test("accepts the server paginated response", () => {
  const data = { users: [], total: 60, page: 2, limit: 25 };
  expect(normalizeUserPage(data, 2, 25)).toEqual(data);
});

test("paginates legacy array responses without undefined totals", () => {
  const users = Array.from({ length: 60 }, (_, index) => ({ _id: String(index) }));
  expect(normalizeUserPage(users, 2, 25)).toEqual({ users: users.slice(25, 50), total: 60, page: 2, limit: 25 });
  expect(normalizeUserPage(users, 4, 25)).toEqual({ users: users.slice(50), total: 60, page: 3, limit: 25 });
  expect(normalizeUserPage([], 2, 25)).toEqual({ users: [], total: 0, page: 1, limit: 25 });
});

test.each([undefined, null, {}, { users: [] }, { users: [], total: -1, page: 1, limit: 25 }, { users: [], total: 0, page: 0, limit: 25 }])("rejects malformed responses before updating React state: %j", (data) => {
  expect(() => normalizeUserPage(data, 1, 25)).toThrow("Invalid users pagination response");
});
