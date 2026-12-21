import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Order, OrderItem } from "../types/api";
import { useI18n } from "../context/I18nContext";
import { unitLabel } from "../utils/productUnits";

export default function OrderItemViewer({ order, initialIndex, onClose, formatMoney }: { order: Order; initialIndex: number; onClose: () => void; formatMoney: (amount: number) => string }) {
  const [index, setIndex] = useState(initialIndex);
  const dialog = useRef<HTMLDialogElement>(null);
  const { lang, t } = useI18n();
  const copy = (en: string, ar: string) => lang === "ar" ? ar : en;
  useEffect(() => { dialog.current?.showModal(); }, []);
  const item = order.items[index];
  const product = typeof item?.product === "object" ? item.product : null;
  const variant = product?.variants?.find(value => value._id === item.variantId);
  const images = variant?.images?.length ? variant.images : product?.images || [];
  const name = (entry: OrderItem) => typeof entry.product === "object" ? entry.product?.name || t("orders.unknownProduct") : t("orders.unknownProduct");
  const attributes = Object.keys(item?.variantAttributes || {}).length ? item.variantAttributes : variant?.attributes;
  return createPortal(<dialog ref={dialog} className="order-item-viewer" aria-labelledby="order-item-viewer-title" onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="modal-header"><h2 id="order-item-viewer-title">{copy("Ordered item details", "تفاصيل المنتج المطلوب")}</h2><button autoFocus type="button" className="ghost-btn" onClick={onClose}>{t("close")}</button></div>
    <div className="order-item-viewer-grid" dir="ltr">
      <nav className="order-item-viewer-list" aria-label={t("orders.items")}>
        {order.items.map((entry, position) => <button key={position} type="button" className={position === index ? "primary" : "ghost-btn"} aria-pressed={position === index} onClick={() => setIndex(position)}>
          {name(entry)}<small style={{ display: "block" }}>{entry.quantity} {unitLabel(entry, lang === "ar")}{entry.variantId ? ` · ${Object.values(entry.variantAttributes || {}).join(" / ") || entry.variantId}` : ""}</small>
        </button>)}
      </nav>
      {item && <section dir={lang === "ar" ? "rtl" : "ltr"} style={{ minWidth: 0 }}>
        <h3>{name(item)}</h3>
        <div className="order-item-viewer-images">{images.map(image => <img key={image.url} src={image.url} alt={name(item)} />)}</div>
        {!images.length && <p className="muted">{copy("No image available", "لا توجد صورة")}</p>}
        {product?.description && <p style={{ whiteSpace: "pre-wrap" }}>{product.description}</p>}
        <dl><dt>{copy("Ordered quantity", "الكمية المطلوبة")}</dt><dd>{item.quantity} {unitLabel(item, lang === "ar")}</dd>
          <dt>{copy("Ordered unit price", "سعر الوحدة عند الطلب")}</dt><dd>{formatMoney(item.price)} / 1 {unitLabel(item, lang === "ar")}</dd>
          <dt>{t("total")}</dt><dd>{formatMoney(item.price * item.quantity)}</dd>
          <dt>{t("orders.refundedQuantity")}</dt><dd>{item.refundedQuantity || 0} {unitLabel(item, lang === "ar")}</dd>
          <dt>{copy("Remaining total", "الإجمالي المتبقي")}</dt><dd>{formatMoney(item.price * (item.quantity - (item.refundedQuantity || 0)))}</dd>
          {(variant?.barcode || product?.originalBarcode || product?.barcode) && <><dt>{copy("Barcode", "الباركود")}</dt><dd>{variant?.barcode || product?.originalBarcode || product?.barcode}</dd></>}
          {variant?.sku && <><dt>SKU</dt><dd>{variant.sku}</dd></>}
          {Object.entries(attributes || {}).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}
        </dl>
        {!product && <p className="muted">{copy("This product is no longer available. Original order quantities and prices are shown.", "المنتج لم يعد متاحاً. يتم عرض كميات وأسعار الطلب الأصلية.")}</p>}
        <p className="muted">{copy("Images and description reflect the current catalog.", "الصور والوصف من الكتالوج الحالي.")}</p>
      </section>}
    </div>
  </dialog>, document.body);
}
