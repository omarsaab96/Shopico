import type { ReactNode } from "react";
import type { Order, OrderItem } from "../types/api";
import { useI18n } from "../context/I18nContext";
import { unitLabel } from "../utils/productUnits";

export default function OrderItemViewer({
  order,
  index,
  onClose,
  formatMoney,
  actions,
}: {
  order: Order;
  index: number;
  actions?: ReactNode;
  onClose: () => void;
  formatMoney: (amount: number) => string;
}) {
  const { lang, t } = useI18n();
  const copy = (en: string, ar: string) => (lang === "ar" ? ar : en);
  const item = order.items[index];
  const product = typeof item?.product === "object" ? item.product : null;
  const variant = product?.variants?.find(
    (value) => value._id === item.variantId,
  );
  const images = variant?.images?.length
    ? variant.images
    : product?.images || [];
  const name = (entry: OrderItem) =>
    typeof entry.product === "object"
      ? entry.product?.name || t("orders.unknownProduct")
      : t("orders.unknownProduct");
  const attributes = Object.keys(item?.variantAttributes || {}).length
    ? item.variantAttributes
    : variant?.attributes;
  return (
    <aside
      className="order-item-viewer"
      aria-label={copy("Ordered item details", "تفاصيل المنتج المطلوب")}
      dir={lang === "ar" ? "rtl" : "ltr"}
    >
      <div className="modal-header">
        <h3>{name(item)}</h3>
        <button
          type="button"
          className="ghost-btn"
          aria-label={t("close")}
          onClick={onClose}
        >
          ×
        </button>
      </div>
      {item && (
        <section dir={lang === "ar" ? "rtl" : "ltr"} style={{ minWidth: 0 }}>
          {actions}
          <div className="order-item-viewer-images">
            {images.map((image) => (
              <img key={image.url} src={image.url} alt={name(item)} />
            ))}
          </div>
          {!images.length && (
            <p className="muted">
              {copy("No image available", "لا توجد صورة")}
            </p>
          )}
          {product?.description && (
            <p style={{ whiteSpace: "pre-wrap" }}>{product.description}</p>
          )}
          <dl style={{ margin: 0 }}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'baseline'}}>
              <dt>{copy("Ordered quantity", "الكمية المطلوبة")}</dt>
              <dd style={{margin:0}}>
                {item.quantity} {unitLabel(item, lang === "ar")}
              </dd>
            </div>

            <div style={{display:'flex',justifyContent:'space-between',alignItems:'baseline'}}>
              <dt>{copy("Ordered unit price", "سعر الوحدة عند الطلب")}</dt>
              <dd style={{margin:0}}>
                {formatMoney(item.price)} / 1 {unitLabel(item, lang === "ar")}
              </dd>
            </div>

            <div style={{display:'flex',justifyContent:'space-between',alignItems:'baseline'}}>
              <dt>{t("total")}</dt>
              <dd style={{margin:0}}>{formatMoney(item.price * item.quantity)}</dd>
            </div>

            <div style={{display:'flex',justifyContent:'space-between',alignItems:'baseline'}}>
              <dt>{t("orders.refundedQuantity")}</dt>
              <dd style={{margin:0}}>
                {item.refundedQuantity || 0} {unitLabel(item, lang === "ar")}
              </dd>
            </div>

            <div style={{display:'flex',justifyContent:'space-between',alignItems:'baseline'}}>
              <dt>{copy("Remaining total", "الإجمالي المتبقي")}</dt>
              <dd style={{margin:0}}>
                {formatMoney(
                  item.price * (item.quantity - (item.refundedQuantity || 0)),
                )}
              </dd>
            </div>

            <div style={{display:'flex',justifyContent:'space-between',alignItems:'baseline'}}>
              {(variant?.barcode ||
                product?.originalBarcode ||
                product?.barcode) && (
                <>
                  <dt>{copy("Barcode", "الباركود")}</dt>
                  <dd style={{margin:0}}>
                    {variant?.barcode ||
                      product?.originalBarcode ||
                      product?.barcode}
                  </dd>
                </>
              )}
            </div>

            <div style={{display:'flex',justifyContent:'space-between',alignItems:'baseline'}}>
              {variant?.sku && (
                <>
                  <dt>SKU</dt>
                  <dd style={{margin:0}}>{variant.sku}</dd>
                </>
              )}
            </div>

            {Object.entries(attributes || {}).map(([key, value]) => (
              <div key={key} style={{display:'flex',justifyContent:'space-between',alignItems:'baseline'}}>
                <dt>{key}</dt>
                <dd style={{margin:0}}>{value}</dd>
              </div>
            ))}
          </dl>
          {!product && (
            <p className="muted">
              {copy(
                "This product is no longer available. Original order quantities and prices are shown.",
                "المنتج لم يعد متاحاً. يتم عرض كميات وأسعار الطلب الأصلية.",
              )}
            </p>
          )}
          {/* <p className="muted">{copy("Images and description reflect the current catalog.", "الصور والوصف من الكتالوج الحالي.")}</p> */}
        </section>
      )}
    </aside>
  );
}
