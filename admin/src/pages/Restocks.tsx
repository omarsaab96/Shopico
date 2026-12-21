import Card from "../components/Card";
import { useEffect, useState } from "react";
import { fetchRestocks, resolveRestock, type RestockEntry } from "../api/client";
import { useBranch } from "../context/BranchContext";
import { usePermissions } from "../hooks/usePermissions";
import { useI18n } from "../context/I18nContext";

export default function Restocks() {
  const { selectedBranchId } = useBranch();
  const { can } = usePermissions();
  const { lang } = useI18n();
  const copy = (en: string, ar: string) => lang === "ar" ? ar : en;
  const [status, setStatus] = useState("PENDING");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<{ items: RestockEntry[]; total: number }>({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { setPage(1); }, [selectedBranchId, status]);
  useEffect(() => {
    if (!selectedBranchId) return;
    const controller = new AbortController();
    setLoading(true); setError(""); setData({ items: [], total: 0 });
    fetchRestocks(selectedBranchId, page, status, controller.signal).then(value => {
      if (!controller.signal.aborted) setData(value);
    }).catch(() => { if (!controller.signal.aborted) setError(copy("Could not load requests.", "تعذر تحميل الطلبات.")); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [selectedBranchId, page, status, revision, lang]);
  const statusLabel = (value: string) => value === "PENDING" ? copy("Pending", "قيد الانتظار") : value === "ACQUIRED" ? copy("Acquired", "تم التوريد") : copy("Cancelled", "ملغي");
  const unitLabel = (value: string) => ({ piece: copy("pieces", "قطعة"), box: copy("boxes", "صندوق"), g: copy("g", "غ"), kg: copy("kg", "كغ"), ml: copy("ml", "مل"), l: copy("L", "لتر") }[value] || value);
  const resolve = async (entry: RestockEntry, next: "ACQUIRED" | "CANCELLED") => {
    if (!selectedBranchId || busy) return;
    setBusy(true); setError("");
    try { await resolveRestock(selectedBranchId, entry._id, next); setRevision(value => value + 1); }
    catch (err: any) { setError(err?.response?.data?.message || copy("Could not update request.", "تعذر تحديث الطلب.")); }
    finally { setBusy(false); }
  };
  const totalPages = Math.max(1, Math.ceil(data.total / 50));
  const date = (value: string) => new Date(value).toLocaleString(lang === "ar" ? "ar-SY" : "en-GB");
  const columns = [copy("Product", "المنتج"), copy("Requested quantity", "الكمية المطلوبة"), copy("Requested by / date", "مقدم الطلب / التاريخ"), copy("Notes", "ملاحظات"), copy("Status", "الحالة"), copy("Actions", "إجراءات")];
  return <Card title={copy("Restock requests", "طلبات تزويد المخزون")} subTitle={loading ? "" : `(${data.total})`}>
    <div className="restocks-page">
      <div className="page-header restocks-toolbar">
        <form className="filters" onSubmit={event => event.preventDefault()}>
          <select className="filter-select" aria-label={copy("Status", "الحالة")} value={status} disabled={busy} onChange={event => setStatus(event.target.value)}>
            <option value="">{copy("All statuses", "جميع الحالات")}</option>
            {["PENDING", "ACQUIRED", "CANCELLED"].map(value => <option key={value} value={value}>{statusLabel(value)}</option>)}
          </select>
        </form>
        <button type="button" className="primary" disabled={loading || busy} onClick={() => setRevision(value => value + 1)}>{copy("Refresh", "تحديث")}</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="restocks-table-wrap" aria-busy={loading}>
        <table className="table restocks-table">
          <thead><tr>{columns.map(label => <th key={label}>{label}</th>)}</tr></thead>
          <tbody>
            {loading ? Array.from({ length: 5 }, (_, index) => <tr key={index} className="productRow" aria-hidden="true">{columns.map((label, column) => <td key={label}><span className={`skeleton-line ${column === 0 ? "w-140" : "w-80"}`} /></td>)}</tr>) : data.items.map(entry => <tr key={entry._id}>
              <td><div className="restock-product">
                {entry.product?.images?.[0]?.url ? <img src={entry.product.images[0].url} alt="" className="restock-product-image" /> : <span className="restock-product-placeholder" aria-hidden="true">—</span>}
                <div><strong>{entry.productName}</strong>{entry.barcode && <div className="muted restock-meta" dir="ltr">{entry.barcode}</div>}</div>
              </div></td>
              <td><strong className="restock-quantity">{entry.quantity.toLocaleString(lang === "ar" ? "ar-SY" : "en-US")} {unitLabel(entry.unit)}</strong></td>
              <td><div>{entry.requestedBy?.name || "—"}</div><time className="muted restock-meta" dateTime={entry.createdAt}>{date(entry.createdAt)}</time></td>
              <td><div className="restock-note">{entry.note || <span className="muted">—</span>}</div></td>
              <td><span className={`restock-status restock-status-${entry.status.toLowerCase()}`}>{statusLabel(entry.status)}</span>{entry.resolvedAt && <div className="muted restock-meta restock-resolution">{entry.resolvedBy?.name}<time dateTime={entry.resolvedAt}>{date(entry.resolvedAt)}</time></div>}</td>
              <td>{can("restocks:manage") && entry.status === "PENDING" ? <div className="restock-actions"><button type="button" className="primary" disabled={busy} onClick={() => void resolve(entry, "ACQUIRED")}>{copy("Mark acquired", "تم التوريد")}</button><button type="button" className="ghost-btn" disabled={busy} onClick={() => void resolve(entry, "CANCELLED")}>{copy("Cancel request", "إلغاء الطلب")}</button></div> : <span className="muted">—</span>}</td>
            </tr>)}
            {!loading && !error && !data.items.length && <tr><td colSpan={columns.length}><div className="restocks-empty" role="status"><div className="empty-title">{copy("No requests found", "لا توجد طلبات")}</div><div className="muted">{copy("Restock requests for this branch will appear here. Choose another status or refresh to check for updates.", "ستظهر طلبات التزويد لهذا الفرع هنا. اختر حالة أخرى أو حدّث الصفحة للاطلاع على المستجدات.")}</div></div></td></tr>}
          </tbody>
        </table>
      </div>
      <nav className="users-pagination" aria-label={copy("Restock request pages", "صفحات طلبات التزويد")}>
        <span className="muted">{copy("Showing", "عرض")} {data.total && data.items.length ? (page - 1) * 50 + 1 : 0}–{Math.min(page * 50, data.total)} {copy("of", "من")} {data.total}</span>
        <div className="users-pagination-controls">
          <button type="button" className="ghost-btn" disabled={loading || page <= 1 || busy} onClick={() => setPage(value => value - 1)}>{copy("Previous", "السابق")}</button>
          <span>{page} / {totalPages}</span>
          <button type="button" className="ghost-btn" disabled={loading || page >= totalPages || busy} onClick={() => setPage(value => value + 1)}>{copy("Next", "التالي")}</button>
        </div>
      </nav>
    </div>
  </Card>;
}
