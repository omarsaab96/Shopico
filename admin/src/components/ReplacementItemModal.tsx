import { useEffect, useState } from "react";
import { fetchOrderById, fetchReplacementProducts, previewOrderItemReplacement, replaceOrderItem, type ItemReplacementPreview } from "../api/client";
import type { Order, Product } from "../types/api";
import { useI18n } from "../context/I18nContext";
import { unitLabel } from "../utils/productUnits";
import ModalSurface from "./ModalSurface";

export default function ReplacementItemModal({ order, itemIndex, onClose, onChange, formatMoney }: {
  order: Order; itemIndex: number; onClose: () => void; onChange: (order: Order) => void;
  formatMoney: (amount: number) => string;
}) {
  const { t, lang } = useI18n();
  const [query, setQuery] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [selected, setSelected] = useState<Product | null>(null);
  const [variantId, setVariantId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [replacementQuantity, setReplacementQuantity] = useState(1);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<ItemReplacementPreview | null>(null);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const item = order.items[itemIndex];
  const remaining = item.quantity - (item.refundedQuantity || 0);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try { const result = await fetchReplacementProducts(order._id, query); if (!cancelled) { setProducts(result); setError(""); } }
      catch (err: any) { if (!cancelled) setError(err?.response?.data?.message || t("orders.replacementFailed")); }
      finally { if (!cancelled) setLoading(false); }
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, order._id, t]);
  useEffect(() => { setPreview(null); setRequestId(crypto.randomUUID()); }, [quantity, replacementQuantity, selected, variantId]);
  const valid = selected && Number.isSafeInteger(quantity) && quantity > 0 && quantity <= remaining && Number.isSafeInteger(replacementQuantity) && replacementQuantity > 0 && (!selected.variants?.length || variantId);
  const submit = async () => {
    if (!valid || busy || !selected) return;
    setBusy(true); setError("");
    const input = { itemIndex, quantity, productId: selected._id, ...(variantId ? { variantId } : {}), replacementQuantity };
    try {
      if (!preview) setPreview(await previewOrderItemReplacement(order._id, input));
      else {
        onChange(await replaceOrderItem(order._id, { ...input, requestId, expectedPreview: preview.token }));
        onClose();
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || t("orders.replacementFailed"));
      if (err?.response?.status === 409) {
        setPreview(null); setRequestId(crypto.randomUUID());
        try { onChange(await fetchOrderById(order._id)); } catch { /* Keep error visible. */ }
      }
    } finally { setBusy(false); }
  };
  return <div className="modal-backdrop" onClick={() => !busy && onClose()}>
    <ModalSurface className="modal" role="dialog" aria-modal="true" aria-labelledby="replacement-title" onClick={event => event.stopPropagation()}>
      <div className="modal-header"><div id="replacement-title" className="modal-title">{t("orders.replaceItem")}</div><button type="button" className="ghost-btn" disabled={busy} onClick={onClose}>{t("close")}</button></div>
      <div className="form">
        <label>{t("orders.quantityToReplace")} ({unitLabel(item, lang === "ar")})<input type="number" min={1} max={remaining} step={1} value={quantity} disabled={busy} onChange={event => setQuantity(Number(event.target.value))} /></label>
        <label>{t("orders.searchReplacement")}<input autoFocus value={query} disabled={busy} onChange={event => setQuery(event.target.value)} /></label>
        {loading ? <p role="status">{t("loading")}</p> : <div style={{ maxHeight: 220, overflowY: "auto", display: "grid", gap: 6 }}>
          {products.map(product => <button type="button" className={selected?._id === product._id ? "primary" : "ghost-btn"} key={product._id} disabled={busy} aria-pressed={selected?._id === product._id} onClick={() => { setSelected(product); setVariantId(""); setReplacementQuantity(quantity); }} style={{ textAlign: "start" }}>{product.name} — {formatMoney(product.isPromoted && product.promoPrice !== undefined ? product.promoPrice : product.price)} / 1 {unitLabel(product, lang === "ar")}</button>)}
          {!products.length && <p>{t("orders.noReplacementProducts")}</p>}
        </div>}
        {selected && <>
          <p><strong>{t("orders.selectedReplacement")}: {selected.name}</strong></p>
          {!!selected.variants?.length && <label>{t("orders.replacementVariant")}<select value={variantId} disabled={busy} onChange={event => setVariantId(event.target.value)}>
            <option value="">{t("orders.chooseVariant")}</option>
            {selected.variants.filter(variant => (variant.isAvailable ?? selected.isAvailable) && variant.isPublic !== false).map(variant => <option key={variant._id} value={variant._id}>{Object.entries(variant.attributes).map(([key, value]) => `${key}: ${value}`).join(" / ") || variant.sku || variant._id}</option>)}
          </select></label>}
          <label>{t("orders.replacementQuantity")} ({unitLabel(selected, lang === "ar")})<input type="number" min={1} step={1} value={replacementQuantity} disabled={busy} onChange={event => setReplacementQuantity(Number(event.target.value))} /></label>
        </>}
        {preview && <div className="order-refund-preview">
          <div>{t("orders.originalNetAmount")}: <strong>{formatMoney(preview.originalAmount)}</strong></div>
          <div>{t("orders.replacementAmount")}: <strong>{formatMoney(preview.replacementAmount)}</strong></div>
          <div>{t("orders.replacementDifference")}: <strong>{formatMoney(preview.difference)}</strong></div>
          <div>{t("orders.newTotal")}: <strong>{formatMoney(preview.newTotal)}</strong></div>
          {preview.walletCredit > 0 && <div>{t("orders.walletCredit")}: <strong>{formatMoney(preview.walletCredit)}</strong></div>}
          <div>{t("orders.cashDueOnDelivery")}: <strong>{formatMoney(preview.cashToCollect)}</strong></div>
          <p className="muted">{t("orders.replacementCashNotice")}</p>
        </div>}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <div className="modal-actions"><button type="button" className="ghost-btn" disabled={busy} onClick={onClose}>{t("cancel")}</button><button type="button" className="primary" disabled={busy || !valid} onClick={submit}>{busy ? t("saving") : t(preview ? "orders.confirmReplacement" : "orders.previewReplacement")}</button></div>
    </ModalSurface>
  </div>;
}
