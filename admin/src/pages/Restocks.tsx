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
  return <div>
    <h1>{copy("Restock requests", "طلبات تزويد المخزون")}</h1>
    <div className="flex"><select aria-label={copy("Status", "الحالة")} value={status} disabled={busy} onChange={event => setStatus(event.target.value)}>
      <option value="">{copy("All statuses", "جميع الحالات")}</option>{["PENDING", "ACQUIRED", "CANCELLED"].map(value => <option key={value} value={value}>{statusLabel(value)}</option>)}
    </select><button className="ghost-btn" disabled={loading || busy} onClick={() => setRevision(value => value + 1)}>{copy("Refresh", "تحديث")}</button></div>
    {error && <p className="error" role="alert">{error}</p>}
    {loading ? <p>{copy("Loading…", "جار التحميل…")}</p> : <>
      <table className="table"><thead><tr>{[copy("Product", "المنتج"), copy("Requested quantity", "الكمية المطلوبة"), copy("Requested by / date", "مقدم الطلب / التاريخ"), copy("Notes", "ملاحظات"), copy("Status", "الحالة"), copy("Actions", "إجراءات")].map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{data.items.map(entry => <tr key={entry._id}>
          <td>{entry.product?.images?.[0]?.url && <img src={entry.product.images[0].url} alt="" style={{ width: 48, height: 48, objectFit: "contain" }} />}<div>{entry.productName}</div><small>{entry.barcode}</small></td>
          <td>{entry.quantity} {unitLabel(entry.unit)}</td><td>{entry.requestedBy?.name || "—"}<div>{new Date(entry.createdAt).toLocaleString()}</div></td>
          <td style={{ whiteSpace: "pre-wrap" }}>{entry.note || "—"}</td><td>{statusLabel(entry.status)}{entry.resolvedAt && <small style={{ display: "block" }}>{entry.resolvedBy?.name} · {new Date(entry.resolvedAt).toLocaleString()}</small>}</td>
          <td>{can("restocks:manage") && entry.status === "PENDING" && <div className="flex"><button className="primary" disabled={busy} onClick={() => void resolve(entry, "ACQUIRED")}>{copy("Mark acquired", "تم التوريد")}</button><button className="ghost-btn" disabled={busy} onClick={() => void resolve(entry, "CANCELLED")}>{copy("Cancel request", "إلغاء الطلب")}</button></div>}</td>
        </tr>)}</tbody></table>
      {!data.items.length && <p>{copy("No requests found.", "لا توجد طلبات.")}</p>}
      <div className="flex"><button disabled={page <= 1 || busy} onClick={() => setPage(value => value - 1)}>{copy("Previous", "السابق")}</button><span>{page} / {Math.max(1, Math.ceil(data.total / 50))}</span><button disabled={page * 50 >= data.total || busy} onClick={() => setPage(value => value + 1)}>{copy("Next", "التالي")}</button></div>
    </>}
  </div>;
}
