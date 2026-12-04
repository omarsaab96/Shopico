import { afterEach, expect, test, vi } from "vitest";
import { User } from "../models/User";
import { loginUser, refreshTokens, getPasswordStatus, setPasswordForUser } from "../services/authService";
import { signAccessToken, signRefreshToken } from "../services/tokenService";
import { authenticate } from "../middleware/auth";
import { deleteUser } from "../controllers/userController";
import { Types } from "mongoose";
import bcrypt from "bcryptjs";
import { deleteMe } from "../controllers/authController";
import { AuditLog } from "../models/AuditLog";
import { Notification, NotificationDevice, NotificationPreferences, NotificationPush } from "../models/Notification";

afterEach(() => vi.restoreAllMocks());

const deletedUser = () => new User({ name: "Deleted", email: "deleted@example.com", deletedAt: new Date() });

test("self deletion preserves the account and records the owner as the deleting user", async () => {
  const user = new User({ name: "Customer", email: "self@example.com", password: "hashed" });
  vi.spyOn(User, "findById").mockResolvedValue(user);
  vi.spyOn(bcrypt, "compare").mockImplementation(async () => true);
  const save = vi.spyOn(user, "save").mockResolvedValue(user);
  const remove = vi.spyOn(User, "findByIdAndDelete");
  vi.spyOn(AuditLog, "create").mockResolvedValue({} as any);
  for (const model of [Notification, NotificationDevice, NotificationPreferences, NotificationPush]) vi.spyOn(model as any, "deleteMany").mockResolvedValue({});
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn(), clearCookie: vi.fn() };
  const next = vi.fn();
  await deleteMe({ body: { password: "password" }, user } as any, res as any, next);
  expect(next).not.toHaveBeenCalled();
  expect(save).toHaveBeenCalled();
  expect(user.deletedAt).toBeInstanceOf(Date);
  expect(String(user.deletedBy)).toBe(String(user._id));
  expect(user.deletionSource).toBe("SELF");
  expect(remove).not.toHaveBeenCalled();
});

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
  expect(update).toHaveBeenCalledWith(expect.objectContaining({ _id: id, deletedAt: null, branchIds: "branch" }), expect.objectContaining({ $set: expect.objectContaining({ deletedAt: expect.any(Date), deletedBy: expect.any(Types.ObjectId), deletionSource: "ADMIN" }) }), { new: true });
  expect(remove).not.toHaveBeenCalled();
});
