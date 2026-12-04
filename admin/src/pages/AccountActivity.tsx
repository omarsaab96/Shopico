import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useBranch } from "../context/BranchContext";
import { useI18n } from "../context/I18nContext";
import Card from "../components/Card";
import NoAccess from "../components/NoAccess";
import api from "../api/client";

type Account = { _id: string; name: string; email: string; role: string; createdAt: string; deletedAt?: string | null; deletionSource?: "SELF" | "ADMIN" | null; deletedBy?: { name: string; email: string } | null };
const AccountActivity = () => {
  const { user } = useAuth();
  const { selectedBranchId } = useBranch();
  const { lang } = useI18n();
  const ar = lang === "ar";
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ users: Account[]; total: number; limit: number }>({ users: [], total: 0, limit: 50 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    if (user?.role !== "admin" || !selectedBranchId) return;
    let cancelled = false;
    setLoading(true); setError("");
    const timer = setTimeout(() => {
      api.get("/users/account-activity", { params: { status, q: search, page } })
        .then(res => { if (!cancelled) setData(res.data.data); })
        .catch(() => { if (!cancelled) setError(ar ? "تعذر تحميل نشاط الحسابات" : "Unable to load account activity"); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [user?.role, selectedBranchId, status, search, page, ar]);
  useEffect(() => { setPage(1); }, [selectedBranchId]);
  if (user?.role !== "admin") return <NoAccess />;
  const date = (value?: string | null) => value ? new Date(value).toLocaleString(ar ? "ar-IQ" : "en-US", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "—";
  return <Card title={ar ? "نشاط الحسابات" : "Account activity"} subTitle="">
    <p className="muted">{ar ? "الحسابات المنضمة والمحذوفة في الفرع المحدد" : "Joined and deleted accounts in the selected branch"}</p>
    <div className="card-actions">
      <input aria-label={ar ? "البحث بالاسم أو البريد" : "Search name or email"} placeholder={ar ? "البحث بالاسم أو البريد" : "Search name or email"} value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
      <select aria-label={ar ? "حالة الحساب" : "Account status"} value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}>
        <option value="all">{ar ? "جميع الحسابات" : "All accounts"}</option>
        <option value="active">{ar ? "نشط" : "Active"}</option>
        <option value="deleted">{ar ? "محذوف" : "Deleted"}</option>
      </select>
    </div>
    {error ? <p role="alert">{error}</p> : loading ? <p>{ar ? "جار التحميل..." : "Loading..."}</p> : <>
      <p className="muted">{ar ? "عدد الحسابات" : "Accounts"}: {data.total}</p>
      <div style={{ overflowX: "auto" }}><table className="table"><thead><tr>
        {(ar ? ["الاسم", "البريد الإلكتروني", "الدور", "الحالة", "تاريخ الانضمام", "تاريخ الحذف", "طريقة الحذف", "حُذف بواسطة"] : ["Name", "Email", "Role", "Status", "Joined", "Deleted", "Deletion source", "Deleted by"]).map(label => <th key={label}>{label}</th>)}
      </tr></thead><tbody>
        {data.users.map(account => <tr key={account._id}>
          <td>{account.name}</td><td>{account.email}</td><td>{account.role}</td>
          <td>{account.deletedAt ? (ar ? "محذوف" : "Deleted") : (ar ? "نشط" : "Active")}</td>
          <td>{date(account.createdAt)}</td><td>{date(account.deletedAt)}</td>
          <td>{!account.deletedAt ? "—" : account.deletionSource === "SELF" ? (ar ? "حذف ذاتي" : "Self-deleted") : account.deletionSource === "ADMIN" ? (ar ? "بواسطة الإدارة" : "Staff deletion") : (ar ? "غير مسجل" : "Not recorded")}</td>
          <td>{account.deletedBy?.name || account.deletedBy?.email || (account.deletedAt ? (ar ? "غير مسجل" : "Not recorded") : "—")}</td>
        </tr>)}
        {!data.users.length && <tr><td colSpan={8}>{ar ? "لا توجد حسابات" : "No accounts found"}</td></tr>}
      </tbody></table></div>
      <div className="card-actions">
        <button className="ghost-btn" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>{ar ? "السابق" : "Previous"}</button>
        <span>{page} / {Math.max(1, Math.ceil(data.total / data.limit))}</span>
        <button className="ghost-btn" disabled={page * data.limit >= data.total} onClick={() => setPage(p => p + 1)}>{ar ? "التالي" : "Next"}</button>
      </div>
    </>}
  </Card>;
};
export default AccountActivity;
