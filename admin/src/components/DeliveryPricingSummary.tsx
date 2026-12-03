import { useState } from "react";
import { useI18n } from "../context/I18nContext";
import { deliveryExampleDistances, deliveryPricingPreview, type DeliveryPreviewRange } from "../utils/deliveryPricingPreview";

export default function DeliveryPricingSummary({ ranges, currency }: { ranges: DeliveryPreviewRange[]; currency: string }) {
  const { t } = useI18n();
  const [distance, setDistance] = useState("5");
  const result = distance.trim() ? deliveryPricingPreview(Number(distance), ranges) : null;
  const formula = (row: NonNullable<typeof result>) => row.isAdditional
    ? <bdi dir="ltr">{row.baseFee} + {row.additionalKm} × {row.rate}</bdi>
    : row.fee === 0 ? t("delivery.free") : t("delivery.flatPrice");
  return <section className="delivery-pricing-summary" aria-label={t("delivery.costExamples")}>
    <h4>{t("delivery.costExamples")}</h4>
    <p className="muted">{t("delivery.previewHint")}</p>
    <div className="delivery-pricing-rules">
      {ranges.map((range, index) => <div className="delivery-pricing-rule" key={index}>
        <bdi dir="ltr">{index ? ranges[index - 1].upToKm : 0} – {range.upToKm ?? "∞"} {t("delivery.km")}</bdi>
        <span>{range.upToKm === null ? <><bdi dir="ltr">{index ? ranges[index - 1].price : 0} {currency}</bdi> + <bdi dir="ltr">{range.price} {currency}</bdi> {t("delivery.perAdditionalKm")}</> : range.price === 0 ? t("delivery.free") : <bdi dir="ltr">{range.price} {currency}</bdi>}</span>
      </div>)}
    </div>
    <div className="delivery-pricing-examples-scroll">
      <table className="table delivery-pricing-examples">
        <thead><tr><th>{t("delivery.exampleDistance")}</th><th>{t("delivery.calculation")}</th><th>{t("delivery.exampleTotal")}</th></tr></thead>
        <tbody>{deliveryExampleDistances(ranges).map(value => {
          const row = deliveryPricingPreview(value, ranges);
          if (!row) return null;
          return <tr key={value}><td><bdi dir="ltr">{value} {t("delivery.km")}</bdi></td><td>{formula(row)}</td><td><bdi dir="ltr">{row.fee} {currency}</bdi></td></tr>;
        })}</tbody>
      </table>
    </div>
    <div className="delivery-pricing-try">
      <label>{t("delivery.tryDistance")}
        <input type="number" min="0" step="any" dir="ltr" value={distance} onChange={event => setDistance(event.target.value)}
          onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); } }} />
      </label>
      <output aria-live="polite">{result && <>{formula(result)} = <bdi dir="ltr">{result.fee} {currency}</bdi></>}</output>
    </div>
    <p className="muted">{t("delivery.lastRateHint")}</p>
  </section>;
}
