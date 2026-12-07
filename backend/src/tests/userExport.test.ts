import { afterEach, expect, test, vi } from "vitest";
import * as XLSX from "xlsx";
import { User } from "../models/User";
import { exportUsers } from "../controllers/userController";

afterEach(() => vi.restoreAllMocks());

const request = (body: unknown) => ({ branchId: "branch", user: { role: "staff", permissions: ["users:roles:customer:view"] }, body });
const response = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn(), setHeader: vi.fn(), send: vi.fn() });

test("exports selected columns in Arabic with branch and role scope and literal search", async () => {
  const lean = vi.fn().mockResolvedValue([{ name: "=1+1", email: "hidden@example.com", role: "customer", phone: "0123", phoneCountryCode: "+963" }]);
  const select = vi.fn().mockReturnValue({ sort: vi.fn().mockReturnValue({ lean }) });
  const find = vi.spyOn(User, "find").mockReturnValue({ select } as any);
  const res = response();
  const next = vi.fn();
  await exportUsers(request({ fields: ["name", "role", "phone"], roles: ["customer"], lang: "ar", q: "a.b" }) as any, res as any, next);
  expect(next).not.toHaveBeenCalled();
  expect(find).toHaveBeenCalledWith(expect.objectContaining({ branchIds: "branch", deletedAt: null, role: { $in: ["customer"] }, $or: [{ name: { $regex: "a\\.b", $options: "i" } }, { email: { $regex: "a\\.b", $options: "i" } }] }));
  const workbook = XLSX.read(res.send.mock.calls[0][0], { type: "buffer" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  expect(workbook.SheetNames).toEqual(["المستخدمون"]);
  expect(XLSX.utils.sheet_to_json(sheet, { header: 1 })).toEqual([["الاسم", "الدور", "الهاتف"], ["=1+1", "عميل", "+9630123"]]);
  expect(sheet.A2.t).toBe("s");
  expect(sheet.A2.f).toBeUndefined();
  expect(workbook.Workbook?.Views?.[0].RTL).toBe(true);
});

test("rejects unauthorized roles and invalid fields before querying users", async () => {
  const find = vi.spyOn(User, "find");
  for (const [body, status] of [
    [{ fields: ["name"], roles: ["admin"], lang: "en" }, 403],
    [{ fields: ["password"], roles: ["customer"], lang: "en" }, 400],
    [{ fields: [], roles: ["customer"], lang: "en" }, 400],
  ] as const) {
    const res = response();
    await exportUsers(request(body) as any, res as any, vi.fn());
    expect(res.status).toHaveBeenCalledWith(status);
  }
  expect(find).not.toHaveBeenCalled();
});

test("even administrators cannot export admin users, including mixed role selections", async () => {
  const find = vi.spyOn(User, "find");
  for (const roles of [["admin"], ["customer", "admin"]]) {
    const req = request({ fields: ["name"], roles, lang: "en" });
    req.user.role = "admin";
    const res = response();
    await exportUsers(req as any, res as any, vi.fn());
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.send).not.toHaveBeenCalled();
  }
  expect(find).not.toHaveBeenCalled();
});
