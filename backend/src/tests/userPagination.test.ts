import { afterEach, expect, test, vi } from "vitest";
import { User } from "../models/User";
import { listUsers } from "../controllers/userController";

afterEach(() => vi.restoreAllMocks());

const request = (query: Record<string, string>) => ({ branchId: "branch", user: { role: "staff", permissions: ["users:roles:customer:view"] }, query });
const response = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn() });
const mockQuery = () => {
  const limit = vi.fn().mockResolvedValue([{ name: "Customer" }]);
  const skip = vi.fn().mockReturnValue({ limit });
  const sort = vi.fn().mockReturnValue({ skip });
  const select = vi.fn().mockReturnValue({ sort });
  const find = vi.spyOn(User, "find").mockReturnValue({ select } as any);
  return { limit, skip, sort, find };
};

test("paginates with a stable order and counts using the same branch, role and search scope", async () => {
  const count = vi.spyOn(User, "countDocuments").mockResolvedValue(63);
  const { find, sort, skip, limit } = mockQuery();
  const res = response();
  await listUsers(request({ page: "2", limit: "25", role: "customer", q: "Ali" }) as any, res as any, vi.fn());
  expect(count).toHaveBeenCalledWith(expect.objectContaining({ branchIds: "branch", deletedAt: null, role: "customer", $or: expect.any(Array) }));
  expect(find.mock.calls[0][0]).toEqual(count.mock.calls[0][0]);
  expect(sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
  expect(skip).toHaveBeenCalledWith(25);
  expect(limit).toHaveBeenCalledWith(25);
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { users: [{ name: "Customer" }], total: 63, page: 2, limit: 25 } }));
});

test("clamps the page after the last page is removed", async () => {
  vi.spyOn(User, "countDocuments").mockResolvedValue(25);
  const { skip } = mockQuery();
  const res = response();
  await listUsers(request({ page: "2" }) as any, res as any, vi.fn());
  expect(skip).toHaveBeenCalledWith(0);
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ page: 1, total: 25 }) }));
});

test("bounds pagination inputs and returns a valid empty page", async () => {
  vi.spyOn(User, "countDocuments").mockResolvedValue(0);
  const { skip, limit } = mockQuery();
  limit.mockResolvedValue([]);
  const res = response();
  await listUsers(request({ page: "Infinity", limit: "10000" }) as any, res as any, vi.fn());
  expect(skip).toHaveBeenCalledWith(0);
  expect(limit).toHaveBeenCalledWith(100);
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { users: [], page: 1, total: 0, limit: 100 } }));
});

test("unauthorized role filters return empty pagination without querying users", async () => {
  const find = vi.spyOn(User, "find");
  const res = response();
  await listUsers(request({ page: "2", role: "admin" }) as any, res as any, vi.fn());
  expect(find).not.toHaveBeenCalled();
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { users: [], total: 0, page: 1, limit: 25 } }));
});

test("preserves the array response for existing user selectors", async () => {
  const count = vi.spyOn(User, "countDocuments");
  vi.spyOn(User, "find").mockReturnValue({ select: vi.fn().mockReturnValue({ sort: vi.fn().mockResolvedValue([]) }) } as any);
  const res = response();
  await listUsers(request({}) as any, res as any, vi.fn());
  expect(count).not.toHaveBeenCalled();
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: [] }));
});
