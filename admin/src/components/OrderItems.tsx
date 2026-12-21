import OrderItemViewer from "./OrderItemViewer";
import ReplacementItemModal from "./ReplacementItemModal";
import ModalSurface from "./ModalSurface";
import { unitLabel } from "../utils/productUnits";
import { useEffect, useState } from "react";
import Card from "./Card";
import type { Currency, Order, OrderItem, Product } from "../types/api";
import { fetchOrderById, previewOrderItemRefund, refundOrderItem, type ItemRefundPreview } from "../api/client";
import { useI18n } from "../context/I18nContext";

type Props = {
  order: Order;
  canRefund: boolean;
  onChange: (order: Order) => void;
  formatMoney: (amount: number) => string;
  currencySymbol: (currency?: Currency | string) => string;
};

export default function OrderItems({ order, canRefund, onChange, formatMoney, currencySymbol }: Props) {
  const { t, lang } = useI18n();
  const [viewIndex, setViewIndex] = useState<number | null>(null);
  const [choiceIndex, setChoiceIndex] = useState<number | null>(null);
  const [replacementIndex, setReplacementIndex] = useState<number | null>(null);
  const [editor, setEditor] = useState<{ itemIndex: number; quantity: number; requestId: string } | null>(null);
  const [preview, setPreview] = useState<ItemRefundPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const hasPendingRefund = Boolean(order.refunds?.some(refund => refund.settlementStatus === "PENDING") || order.replacements?.some(entry => entry.settlementStatus === "PENDING"));
  useEffect(() => {
    if (!hasPendingRefund || busy) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const refreshed = await fetchOrderById(order._id);
        if (!cancelled) onChange(refreshed);
      } catch { /* Recovery continues on the server if connectivity is lost. */ }
    }, 5000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [hasPendingRefund, busy, order._id, onChange]);
  const name = (product: Product | string | null | undefined) => typeof product === "object" ? product?.name || t("orders.unknownProduct") : product || t("orders.unknownProduct");
  const itemVariant = (item: OrderItem) => typeof item.product === "object"
    ? item.product?.variants?.find(variant => variant._id === item.variantId)
    : undefined;
  const variantLabel = (item: OrderItem) => {
    const variant = itemVariant(item);
    const attributes = Object.keys(item.variantAttributes || {}).length ? item.variantAttributes : variant?.attributes;
    return Object.entries(attributes || {}).map(([key, value]) => `${key}: ${value}`).join(" / ")
      || variant?.sku || variant?.barcode || item.variantId || "";
  };
  const itemName = (item: OrderItem) => [name(item.product), variantLabel(item)].filter(Boolean).join(" — ");
  const eligible = canRefund && !order.isLocked && ["PENDING", "PROCESSING"].includes(order.status);
  const selectedItem = editor ? order.items[editor.itemIndex] : null;
  const rawMoney = (amount: number, currency?: Currency | string) => `${amount.toLocaleString(undefined, { maximumFractionDigits: 8 })} ${currencySymbol(currency)}`;

  const submit = async () => {
    if (!editor || busy) return;
    setBusy(true);
    setError("");
    try {
      if (!preview) {
        setPreview(await previewOrderItemRefund(order._id, editor.itemIndex, editor.quantity));
      } else {
        const updated = await refundOrderItem(order._id, {
          ...editor, expectedTotal: preview.expectedTotal, expectedRefundedQuantity: preview.expectedRefundedQuantity,
          expectedPaymentStatus: preview.expectedPaymentStatus, expectedAmount: preview.amount, expectedWalletAmount: preview.walletAmount,
          expectedCancelOrder: preview.cancelOrder,
        });
        onChange(updated);
        setEditor(null);
        setPreview(null);
        setSuccess(true);
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || t("orders.refundFailed"));
      if (err?.response?.status === 409) {
        setPreview(null);
        setEditor(current => current ? { ...current, requestId: crypto.randomUUID() } : null);
        try { onChange(await fetchOrderById(order._id)); } catch { /* Keep the error visible so staff can retry. */ }
      }
    } finally { setBusy(false); }
  };

  return (
    <Card title={t("orders.items")} subTitle={`(${order.items.length})`}>
      <div className={viewIndex !== null ? "order-items-layout is-split" : "order-items-layout"}>
      <div className="order-items-table" dir={lang === "ar" ? "rtl" : "ltr"}>
      <table className="table">
        <thead><tr><th>{t("name")}</th><th>{t("price")}</th><th>{t("orders.remainingOriginalQuantity")}</th><th>{t("orders.refundedQuantity")}</th><th>{t("total")}</th>{eligible && <th />}</tr></thead>
        <tbody>{order.items.map((item, index) => {
          const remaining = item.quantity - (item.refundedQuantity || 0);
          const label = variantLabel(item);
          const image = itemVariant(item)?.images?.[0]?.url
            || (typeof item.product === "object" ? item.product?.images?.[0]?.url : undefined);
          return <tr key={index} className={`order-item-clickable${viewIndex === index ? " is-selected" : ""}`} aria-selected={viewIndex === index} tabIndex={0} aria-label={itemName(item)} onClick={() => setViewIndex(index)} onKeyDown={event => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); setViewIndex(index); } }}>
            <td><div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              {image && <img src={image} alt={label || name(item.product)} style={{ width: 48, height: 48, objectFit: "contain", borderRadius: 6 }} />}
              <div>{name(item.product)}{label && <div className="muted">{label}</div>}</div>
            </div></td><td>{formatMoney(item.price)} / 1 {unitLabel(item, lang === "ar")}</td><td>{remaining} / {item.quantity} {unitLabel(item, lang === "ar")}</td>
            <td>{item.refundedQuantity || 0} {unitLabel(item, lang === "ar")}</td><td>{formatMoney(item.price * remaining)}</td>
            {eligible && <td><button type="button" className="ghost-btn" disabled={busy || hasPendingRefund || remaining <= 0} onClick={event => { event.stopPropagation(); if (order.acceptReplacements) { setEditor(null); setChoiceIndex(index); } else setEditor({ itemIndex: index, quantity: 1, requestId: crypto.randomUUID() }); setPreview(null); setError(""); setSuccess(false); }}>{t("orders.refundItem")}</button></td>}
          </tr>;
        })}</tbody>
      </table>
      </div>
      {viewIndex !== null && <OrderItemViewer order={order} index={viewIndex} onClose={() => setViewIndex(null)} formatMoney={formatMoney} />}
      </div>
      {choiceIndex !== null && <div className="modal-backdrop" onClick={() => setChoiceIndex(null)}>
        <ModalSurface className="modal" role="dialog" aria-modal="true" aria-labelledby="replace-or-refund-title" onClick={event => event.stopPropagation()}>
          <div className="modal-header"><div id="replace-or-refund-title" className="modal-title">{t("orders.replaceOrRefund")}</div><button type="button" className="ghost-btn" onClick={() => setChoiceIndex(null)}>{t("close")}</button></div>
          <p>{itemName(order.items[choiceIndex])}</p>
          <div className="modal-actions">
            <button type="button" className="ghost-btn" onClick={() => { setEditor({ itemIndex: choiceIndex, quantity: 1, requestId: crypto.randomUUID() }); setChoiceIndex(null); }}>{t("orders.refundItem")}</button>
            <button type="button" className="primary" onClick={() => { setReplacementIndex(choiceIndex); setChoiceIndex(null); }}>{t("orders.replaceItem")}</button>
          </div>
        </ModalSurface>
      </div>}
      {replacementIndex !== null && <ReplacementItemModal order={order} itemIndex={replacementIndex} onChange={onChange} onClose={() => setReplacementIndex(null)} formatMoney={formatMoney} />}
      {!!order.replacements?.length && <div className="order-refund-history">
        <h4>{t("orders.replacementHistory")}</h4>
        {order.replacements.map(entry => <div className="order-refund-history-row" key={entry.requestId}>
          <span>{entry.originalName} ? {entry.quantity} ? {entry.replacementName} ? {entry.replacementQuantity}</span>
          <span>{t("orders.replacementDifference")}: {formatMoney(entry.difference)}</span>
          {entry.walletAmount > 0 && <span>{t("orders.walletCredit")}: {rawMoney(entry.walletAmount, entry.currency)}</span>}
          <time dateTime={entry.at}>{new Date(entry.at).toLocaleString()}</time>
          {entry.settlementStatus === "PENDING" && <span role="status">{t("orders.replacementPending")}</span>}
        </div>)}
      </div>}
      {success && <p className="success" role="status">{t(order.refunds?.some(refund => refund.settlementStatus === "PENDING") ? "orders.refundPending" : "orders.refundSuccess")}</p>}
      {!success && order.refunds?.some(refund => refund.settlementStatus === "PENDING") && <p role="status">{t("orders.refundPending")}</p>}
      {editor && selectedItem && <div className="order-refund-editor">
        <h4>{t("orders.refundItem")}: {itemName(selectedItem)}</h4>
        <p className="muted">{t("orders.refundExplanation")}</p>
        <label>{t("orders.refundQuantity")} ({unitLabel(selectedItem, lang === "ar")})<input type="number" min={1} max={selectedItem.quantity - (selectedItem.refundedQuantity || 0)} step={1} value={editor.quantity} disabled={busy} onChange={event => { setEditor({ ...editor, quantity: Number(event.target.value), requestId: crypto.randomUUID() }); setPreview(null); }} /></label>
        {preview && <div className="order-refund-preview">
          <div>{t("orders.refundAmount")}: <strong>{formatMoney(preview.amount)}</strong></div>
          {preview.cancelOrder ? <div role="status"><strong>{t("orders.refundCancelsOrder")}</strong></div> : <div>{t("orders.newTotal")}: <strong>{formatMoney(preview.newTotal)}</strong></div>}
          <div>{preview.creditWallet ? t("orders.walletCredit") : t("orders.unpaidReduction")}{preview.creditWallet && <>: <strong>{rawMoney(preview.walletAmount, preview.currency)}</strong></>}</div>
        </div>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="flex">
          <button type="button" className="primary" disabled={busy || !Number.isInteger(editor.quantity) || editor.quantity <= 0 || editor.quantity > selectedItem.quantity - (selectedItem.refundedQuantity || 0)} onClick={submit}>{busy ? t("saving") : preview ? t(preview.cancelOrder ? "orders.confirmRefundAndCancel" : "orders.confirmRefund") : t("orders.previewRefund")}</button>
          <button type="button" className="ghost-btn" disabled={busy} onClick={() => { setEditor(null); setPreview(null); }}>{t("cancel")}</button>
        </div>
      </div>}
      {!!order.refunds?.length && <div className="order-refund-history">
        <h4>{t("orders.refundHistory")}</h4>
        {order.refunds.map(refund => <div className="order-refund-history-row" key={refund.requestId}>
          <span>{name(order.items[refund.itemIndex]?.product)} × {refund.quantity} {unitLabel(order.items[refund.itemIndex] || {}, lang === "ar")}</span>
          <span>{formatMoney(refund.amount)}</span>
          <span>{refund.disposition === "WALLET" ? `${t("orders.walletCredit")}: ${rawMoney(refund.walletAmount, refund.currency)}` : t("orders.unpaidReduction")}</span>
          <time dateTime={refund.at}>{new Date(refund.at).toLocaleString()}</time>
          {refund.settlementStatus === "PENDING" && <span>{t("orders.refundPending")}</span>}
        </div>)}
      </div>}
    </Card>
  );
}
