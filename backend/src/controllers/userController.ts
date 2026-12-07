import * as XLSX from "xlsx";
import { z } from "zod";
import { catchAsync } from "../utils/catchAsync";
import bcrypt from "bcryptjs";
import { User } from "../models/User";
import { createPasswordSetupToken, getPasswordSetupExpiry } from "../services/authService";
import { Wallet } from "../models/Wallet";
import { PointsTransaction } from "../models/PointsTransaction";
import { WalletTransaction } from "../models/WalletTransaction";
import { Address } from "../models/Address";
import { sendSuccess } from "../utils/response";
import { createUserSchema, updateUserBranchesSchema, updateUserPermissionsSchema, updateUserSchema } from "../validators/userValidators";
import { AuditLog } from "../models/AuditLog";
import { UserRole } from "../types";
import { refreshMembershipFromWallet } from "../utils/membership";
import { ensureWalletBalances } from "../services/walletService";
import { parsePhoneNumberFromString } from "libphonenumber-js/max";
import { normalizePhone } from "../utils/phone";

const PERMISSION_CONTROLLED_USER_ROLES: UserRole[] = ["manager", "staff", "driver", "customer"];
const CREATABLE_USER_ROLES: UserRole[] = ["manager", "staff", "driver", "customer"];

const viewRolePermission = (role: UserRole) => `users:roles:${role}:view`;
const createRolePermission = (role: UserRole) => `users:roles:${role}:create`;

const hasPermission = (req: any, permission: string) => {
  const permissions = req.user?.permissions || [];
  return permissions.includes(permission);
};

const getVisibleUserRoles = (req: any): UserRole[] => {
  const roles = PERMISSION_CONTROLLED_USER_ROLES.filter((role) => hasPermission(req, viewRolePermission(role)));
  return req.user?.role === "admin" ? ["admin", ...roles] : roles;
};

const getCreatableUserRoles = (req: any): UserRole[] => {
  return CREATABLE_USER_ROLES.filter((role) => hasPermission(req, createRolePermission(role)));
};

const getScopedUserFilter = (req: any, baseFilter: Record<string, unknown> = {}) => {
  const visibleRoles = getVisibleUserRoles(req);
  return { ...baseFilter, deletedAt: null, role: { $in: visibleRoles } };
};

const canViewRole = (req: any, role?: UserRole) => {
  if (!role) return true;
  return getVisibleUserRoles(req).includes(role);
};

const canCreateOrAssignRole = (req: any, role?: UserRole) => {
  if (!role) return true;
  return getCreatableUserRoles(req).includes(role);
};

export const listUsers = catchAsync(async (req, res) => {
  const { q, role } = req.query as { q?: string; role?: string };
  // Existing selectors use the array response; the users page opts into pagination.
  const paginated = req.query.page !== undefined;
  const positiveInteger = (value: unknown, fallback: number) => {
    const number = Number(value);
    return Number.isSafeInteger(number) && number > 0 ? number : fallback;
  };
  const requestedPage = positiveInteger(req.query.page, 1);
  const limit = Math.min(100, positiveInteger(req.query.limit, 25));
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const filter: Record<string, unknown> = getScopedUserFilter(req, { branchIds: req.branchId });
  if (role) {
    if (!canViewRole(req, role as UserRole)) return sendSuccess(res, paginated ? { users: [], total: 0, page: 1, limit } : []);
    filter.role = role;
  }
  if (q) {
    filter.$or = [
      { name: { $regex: q, $options: "i" } },
      { email: { $regex: q, $options: "i" } },
    ];
  }
  if (paginated) {
    const total = await User.countDocuments(filter);
    const page = Math.min(requestedPage, Math.max(1, Math.ceil(total / limit)));
    const users = await User.find(filter).select("-password -passwordSetupToken -passwordSetupExpires")
      .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit);
    return sendSuccess(res, { users, total, page, limit });
  }
  const users = await User.find(filter).select("-password -passwordSetupToken -passwordSetupExpires").sort({ createdAt: -1, _id: -1 });
  sendSuccess(res, users);
});

const exportFields = ["name", "email", "phone", "role", "membershipLevel", "points", "createdAt"] as const;
const exportSchema = z.object({
  fields: z.array(z.enum(exportFields)).min(1).max(exportFields.length),
  roles: z.array(z.enum(["customer", "staff", "manager", "driver", "admin"])).min(1).max(5),
  lang: z.enum(["en", "ar"]),
  q: z.string().max(200).optional(),
});

export const exportUsers = catchAsync(async (req, res) => {
  const parsed = exportSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid export options" });
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const { roles, lang, q } = parsed.data;
  const fields = [...new Set(parsed.data.fields)];
  const visibleRoles = getVisibleUserRoles(req);
  if (roles.some((role) => role === "admin" || !visibleRoles.includes(role))) {
    return res.status(403).json({ success: false, message: "Cannot export this type of user" });
  }
  const filter: Record<string, unknown> = getScopedUserFilter(req, { branchIds: req.branchId });
  filter.role = { $in: roles };
  if (q?.trim()) {
    const escaped = q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [{ name: { $regex: escaped, $options: "i" } }, { email: { $regex: escaped, $options: "i" } }];
  }
  const users = await User.find(filter).select([...fields, "phoneCountryCode"].join(" ")).sort({ createdAt: -1 }).lean();
  const labels = lang === "ar"
    ? { name: "الاسم", email: "البريد الإلكتروني", phone: "الهاتف", role: "الدور", membershipLevel: "مستوى العضوية", points: "النقاط", createdAt: "تاريخ التسجيل" }
    : { name: "Name", email: "Email", phone: "Phone", role: "Role", membershipLevel: "Membership Level", points: "Points", createdAt: "Registration date" };
  const roleLabels = lang === "ar"
    ? { customer: "عميل", staff: "موظف", manager: "مدير", driver: "سائق", admin: "مسؤول" }
    : { customer: "Customer", staff: "Staff", manager: "Manager", driver: "Driver", admin: "Admin" };
  const levels: Record<string, string> = lang === "ar"
    ? { none: "بدون عضوية", silver: "فضي", gold: "ذهبي", platinum: "بلاتيني", diamond: "ماسي" }
    : { none: "No membership", silver: "Silver", gold: "Gold", platinum: "Platinum", diamond: "Diamond" };
  const rows = users.map((user) => fields.map((field) => {
    if (field === "role") return roleLabels[user.role];
    if (field === "phone") return user.phone ? `${user.phoneCountryCode || ""}${user.phone}` : "";
    if (field === "membershipLevel") return levels[(user.membershipLevel || "none").toLowerCase()] || user.membershipLevel;
    if (field === "createdAt") return user.createdAt ? new Date(user.createdAt).toLocaleString(lang === "ar" ? "ar-SY" : "en-GB") : "";
    return user[field] ?? "";
  }));
  const sheet = XLSX.utils.aoa_to_sheet([fields.map((field) => labels[field]), ...rows]);
  sheet["!cols"] = fields.map((field) => ({ wch: field === "email" ? 35 : 24 }));
  const workbook = XLSX.utils.book_new();
  workbook.Workbook = { Views: [{ RTL: lang === "ar" }] };
  XLSX.utils.book_append_sheet(workbook, sheet, lang === "ar" ? "المستخدمون" : "Users");
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", 'attachment; filename="users.xlsx"');
  res.send(buffer);
});

export const getUserDetails = catchAsync(async (req, res) => {
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const user = await User.findOne(getScopedUserFilter(req, { _id: req.params.id, branchIds: req.branchId })).select("-password -passwordSetupToken -passwordSetupExpires");
  if (!user) return res.status(404).json({ success: false, message: "User not found" });
  let wallet = await Wallet.findOne({ user: user._id }).populate("balances.currency");
  if (wallet) wallet = await ensureWalletBalances(wallet, req.branchId).then((w) => w.populate("balances.currency"));
  await refreshMembershipFromWallet(user, wallet, req.branchId);
  const walletTx = await WalletTransaction.find({ user: user._id }).sort({ createdAt: -1 }).limit(20).populate("currency");
  const pointTx = await PointsTransaction.find({ user: user._id }).sort({ createdAt: -1 }).limit(20);
  const userId = user._id;
  const addresses = await Address.collection
    .find({ user: { $in: [userId, userId.toString()] } })
    .sort({ createdAt: -1 })
    .toArray();
  sendSuccess(res, { user, wallet, walletTx, pointTx, addresses });
});

export const createUser = catchAsync(async (req, res) => {
  const payload = createUserSchema.parse(req.body);
  if (!canCreateOrAssignRole(req, payload.role)) {
    return res.status(403).json({ success: false, message: "Cannot create this type of user" });
  }
  const existing = await User.findOne({ email: payload.email.toLowerCase() });
  if (existing) return res.status(400).json({ success: false, message: "Email already registered" });
  if (!req.branchId && (!payload.branchIds || payload.branchIds.length === 0)) {
    return res.status(400).json({ success: false, message: "Branch access required" });
  }

  const hashed = payload.password ? await bcrypt.hash(payload.password, 10) : null;
  const passwordSetupToken = hashed ? null : createPasswordSetupToken();
  const branchIds = payload.branchIds && payload.branchIds.length > 0
    ? payload.branchIds
    : req.branchId ? [req.branchId] : [];
  const allowedBranches = (req.user as any)?.branchIds?.map((id: any) => id.toString()) || [];
  const isAdmin = req.user?.role === "admin";
  if (!isAdmin && branchIds.some((id) => !allowedBranches.includes(id))) {
    return res.status(403).json({ success: false, message: "Cannot assign branches outside your scope" });
  }
  const user = await User.create({
    name: payload.name,
    email: payload.email.toLowerCase(),
    phone: payload.phone,
    password: hashed,
    passwordSetupToken,
    passwordSetupExpires: passwordSetupToken ? getPasswordSetupExpiry() : null,
    role: payload.role,
    permissions: payload.permissions || [],
    branchIds,
  });
  await Wallet.create({ user: user._id, balance: 0 });
  await AuditLog.create({ user: req.user?._id, type: "users", action: "ADMIN_CREATE_USER", result: "SUCCESS", metadata: { userId: user._id } });
  const safeUser = await User.findById(user._id).select("-password -passwordSetupToken -passwordSetupExpires");
  const data = safeUser?.toObject ? safeUser.toObject() : safeUser;
  sendSuccess(res, { ...data, setupToken: passwordSetupToken || undefined }, "User created", 201);
});

export const updateUserPermissions = catchAsync(async (req, res) => {
  const payload = updateUserPermissionsSchema.parse(req.body);
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  const user = await User.findOneAndUpdate(
    getScopedUserFilter(req, { _id: req.params.id, branchIds: req.branchId }),
    { permissions: payload.permissions },
    { new: true }
  ).select("-password -passwordSetupToken -passwordSetupExpires");
  if (!user) return res.status(404).json({ success: false, message: "User not found" });
  sendSuccess(res, user);
});

export const updateUserBranches = catchAsync(async (req, res) => {
  const payload = updateUserBranchesSchema.parse(req.body);
  const allowedBranches = (req.user as any)?.branchIds?.map((id: any) => id.toString()) || [];
  const isAdmin = req.user?.role === "admin";
  const canAssign = isAdmin || payload.branchIds.every((id) => allowedBranches.includes(id));
  if (!canAssign) {
    return res.status(403).json({ success: false, message: "Cannot assign branches outside your scope" });
  }
  const user = await User.findOneAndUpdate(
    getScopedUserFilter(req, { _id: req.params.id }),
    { branchIds: payload.branchIds },
    { new: true }
  ).select("-password -passwordSetupToken -passwordSetupExpires");
  if (!user) return res.status(404).json({ success: false, message: "User not found" });
  sendSuccess(res, user);
});

export const updateUser = catchAsync(async (req, res) => {
  const payload = updateUserSchema.parse(req.body);
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  if (!canCreateOrAssignRole(req, payload.role)) {
    return res.status(403).json({ success: false, message: "Cannot assign this user role" });
  }

  if (payload.email) {
    const exists = await User.findOne({ email: payload.email.toLowerCase(), _id: { $ne: req.params.id } });
    if (exists) return res.status(400).json({ success: false, message: "Email already registered" });
    payload.email = payload.email.toLowerCase();
  }

  const update = { ...payload };
  if (payload.phone !== undefined) {
    const parsed = parsePhoneNumberFromString(payload.phone, { extract: false });
    const normalized = parsed?.country ? normalizePhone(payload.phone, parsed.country) : null;
    Object.assign(update, normalized || { phone: payload.phone, phoneCountryCode: "", phoneCountry: "" }, { phoneVerified: false });
  }
  const user = await User.findOneAndUpdate(
    getScopedUserFilter(req, { _id: req.params.id, branchIds: req.branchId }),
    update,
    { new: true }
  ).select("-password -passwordSetupToken -passwordSetupExpires");
  if (!user) return res.status(404).json({ success: false, message: "User not found" });
  sendSuccess(res, user);
});

export const deleteUser = catchAsync(async (req, res) => {
  if (!req.branchId) return res.status(400).json({ success: false, message: "Branch access required" });
  if (req.user?._id?.toString() === req.params.id) {
    return res.status(400).json({ success: false, message: "Cannot delete your own account" });
  }
  const user = await User.findOneAndUpdate(
    getScopedUserFilter(req, { _id: req.params.id, branchIds: req.branchId }),
    { $set: { deletedAt: new Date(), deletedBy: req.user!._id, deletionSource: "ADMIN", passwordSetupToken: null, passwordSetupExpires: null } },
    { new: true }
  );
  if (!user) return res.status(404).json({ success: false, message: "User not found" });
  sendSuccess(res, { _id: user._id }, "User deleted");
});

export const listAccountActivity = catchAsync(async (req, res) => {
  const { status, q } = req.query as { status?: string; q?: string };
  const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
  const limit = 50;
  const filter: Record<string, unknown> = { branchIds: req.branchId };
  if (status === "active") filter.deletedAt = null;
  if (status === "deleted") filter.deletedAt = { $ne: null };
  if (q?.trim()) {
    const escaped = q.trim().slice(0, 200).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [{ name: { $regex: escaped, $options: "i" } }, { email: { $regex: escaped, $options: "i" } }];
  }
  const [users, total] = await Promise.all([
    User.find(filter).select("name email role createdAt deletedAt deletedBy deletionSource")
      .populate("deletedBy", "name email").sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    User.countDocuments(filter),
  ]);
  sendSuccess(res, { users, total, page, limit });
});
