import { afterEach, expect, test, vi } from "vitest";
import express from "express";
import { AddressInfo } from "net";
import { Types } from "mongoose";
import router from "../routes/user.routes";
import { User } from "../models/User";
import { signAccessToken } from "../services/tokenService";

afterEach(() => vi.restoreAllMocks());

test("account activity is admin-only even when staff have user permissions", async () => {
  const app = express(); app.use("/users", router);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const branchId = new Types.ObjectId();
  const record = { name: "Deleted customer", deletedAt: new Date(), deletionSource: "SELF" };
  const query: any = {};
  for (const method of ["select", "populate", "sort", "skip", "limit"]) query[method] = vi.fn().mockReturnValue(query);
  query.lean = vi.fn().mockResolvedValue([record]);
  const find = vi.spyOn(User, "find").mockReturnValue(query);
  vi.spyOn(User, "countDocuments").mockResolvedValue(1);
  const lookup = vi.spyOn(User, "findById");
  try {
    for (const role of ["manager", "staff", "driver", "customer", "admin"]) {
      const user = new User({ name: role, email: `${role}@test.com`, role, branchIds: [branchId], permissions: ["users:view", "users:about:view"] });
      lookup.mockResolvedValue(user);
      const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/users/account-activity?status=deleted&q=a.b`, { headers: { authorization: `Bearer ${signAccessToken(user)}`, "x-branch-id": String(branchId) } });
      expect(response.status).toBe(role === "admin" ? 200 : 403);
      if (role === "admin") {
        expect((await response.json()).data.users[0].deletionSource).toBe("SELF");
        expect(find).toHaveBeenCalledWith(expect.objectContaining({ branchIds: String(branchId), deletedAt: { $ne: null }, $or: [{ name: { $regex: "a\\.b", $options: "i" } }, { email: { $regex: "a\\.b", $options: "i" } }] }));
      }
    }
    expect(find).toHaveBeenCalledTimes(1);
  } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
});
