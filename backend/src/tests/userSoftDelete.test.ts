import { afterEach, expect, test, vi } from "vitest";
import { User } from "../models/User";
import { loginUser, refreshTokens, getPasswordStatus, setPasswordForUser } from "../services/authService";
import { signAccessToken, signRefreshToken } from "../services/tokenService";
import { authenticate } from "../middleware/auth";
import { deleteUser } from "../controllers/userController";
import { Types } from "mongoose";

afterEach(() => vi.restoreAllMocks());

const deletedUser = () => new User({ name: "Deleted", email: "deleted@example.com", deletedAt: new Date() });

test("deleted users cannot log in or set up a password", async () => {
  vi.spyOn(User, "findOne").mockResolvedValue(deletedUser());
  await expect(loginUser("deleted@example.com", "password")).rejects.toMatchObject({ status: 401 });
  await expect(getPasswordStatus("deleted@example.com")).resolves.toEqual({ exists: false, hasPassword: false });
  await expect(setPasswordForUser("deleted@example.com", "token", "password")).rejects.toMatchObject({ status: 404 });
});

test("deletion blocks existing access and refresh tokens", async () => {
  const user = deletedUser();
  vi.spyOn(User, "findById").mockResolvedValue(user);
  await expect(refreshTokens(signRefreshToken(user))).rejects.toMatchObject({ status: 401 });
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  const next = vi.fn();
  await authenticate({ headers: { authorization: `Bearer ${signAccessToken(user)}` } } as any, res as any, next);
  expect(res.status).toHaveBeenCalledWith(401);
  expect(next).not.toHaveBeenCalled();
});

test("admin deletion updates the scoped user rather than removing the record", async () => {
  const id = new Types.ObjectId().toString();
  const update = vi.spyOn(User, "findOneAndUpdate").mockResolvedValue({ _id: id } as any);
  const remove = vi.spyOn(User, "findOneAndDelete");
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  const next = vi.fn();
  await deleteUser({ branchId: "branch", params: { id }, user: { _id: new Types.ObjectId(), role: "admin", permissions: ["users:roles:customer:view"] } } as any, res as any, next);
  expect(next).not.toHaveBeenCalled();
  expect(update).toHaveBeenCalledWith(expect.objectContaining({ _id: id, deletedAt: null, branchIds: "branch" }), expect.objectContaining({ $set: expect.objectContaining({ deletedAt: expect.any(Date) }) }), { new: true });
  expect(remove).not.toHaveBeenCalled();
});
