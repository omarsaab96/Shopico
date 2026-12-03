import DeliveryPricingSummary from "./DeliveryPricingSummary";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useI18n } from "../context/I18nContext";

type Range = { upToKm: number | null; price: number };
const MAX_DISTANCE_KM = 300;
const colors = ["#f97316", "#eab308", "#22c55e", "#06b6d4", "#6366f1", "#a855f7", "#ec4899"];

export default function DeliveryRangeSlider({ ranges, disabled, onChange, currency = "SYP" }: {
  ranges: Range[]; disabled: boolean; onChange: (ranges: Range[]) => void; currency?: string;
}) {
  const { t, dir } = useI18n();
  const isRTL = dir === "rtl";
  const track = useRef<HTMLDivElement>(null);
  const dragClientX = useRef(0);
  const edgeTick = useRef(0);
  const [selected, setSelected] = useState(0);
  const [dragging, setDragging] = useState<number | null>(null);
  const [scale, setScale] = useState(() => Math.min(MAX_DISTANCE_KM, Math.max(5, (ranges.at(-2)?.upToKm || 0) * 1.4)));
  const selectedIndex = Math.min(selected, Math.max(0, ranges.length - 1));
  const active = ranges[selectedIndex];
  const lastLimit = ranges.at(-2)?.upToKm || 0;
  useEffect(() => { if (lastLimit > scale) setScale(Math.min(MAX_DISTANCE_KM, Math.max(5, lastLimit * 1.4))); }, [lastLimit, scale]);
  const position = (km: number) => km / scale * 88;
  const fractionAt = (rect: { left: number; width: number }, clientX: number) =>
    Math.max(0, Math.min(1, (isRTL ? rect.left + rect.width - clientX : clientX - rect.left) / (rect.width * 0.88)));
  const color = (index: number) => colors[index % colors.length];
  const interval = (index: number) => `${index ? ranges[index - 1].upToKm : 0} – ${ranges[index].upToKm ?? "∞"} ${t("delivery.km")}`;
  const setLimit = (index: number, value: number) => {
    if (disabled || !Number.isFinite(value)) return;
    const lower = index ? ranges[index - 1].upToKm! : 0;
    const upper = ranges[index + 1]?.upToKm ?? Infinity;
    const gap = Math.min(0.01, (upper - lower) / 4);
    const limit = Math.min(MAX_DISTANCE_KM, Math.max(lower + gap, Math.min(upper - gap, value)));
    onChange(ranges.map((range, i) => i === index ? { ...range, upToKm: limit } : range));
  };
  const move = (index: number, clientX: number) => {
    if (!track.current || disabled) return;
    const rect = track.current.getBoundingClientRect();
    if (!rect.width) return;
    const fraction = fractionAt(rect, clientX);
    // Only the final finite point can extend the axis; other points keep their neighbors.
    const nextScale = index === ranges.length - 2 && fraction >= 0.92
      ? Math.min(MAX_DISTANCE_KM, scale + Math.max(0.25, scale * 0.02)) : scale;
    if (nextScale !== scale) setScale(nextScale);
    const km = fraction * nextScale;
    setLimit(index, Math.round(km * 100) / 100);
  };
  useEffect(() => {
    if (dragging === null || disabled || scale >= MAX_DISTANCE_KM) return;
    let frame: number;
    const tick = (time: number) => {
      const rect = track.current?.getBoundingClientRect();
      // Continue extending while held at the edge, even when the pointer is stationary.
      if (rect && rect.width > 0 && dragging === ranges.length - 2 &&
        fractionAt(rect, dragClientX.current) >= 0.92 && time - edgeTick.current >= 160) {
        edgeTick.current = time;
        move(dragging, dragClientX.current);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [dragging, disabled, scale, ranges, isRTL]);
  const addPoint = (value: number) => {
    if (disabled || ranges.length >= 50 || !Number.isFinite(value) || value <= 0 || value > MAX_DISTANCE_KM ||
      ranges.some(range => range.upToKm !== null && Math.abs(range.upToKm - value) < 0.01)) return;
    const index = ranges.findIndex(range => range.upToKm === null || value < range.upToKm);
    if (index < 0) return;
    const previous = ranges[index - 1];
    const price = ranges[index].upToKm === null
      ? (previous?.price ?? 0) + Math.ceil(value - (previous?.upToKm ?? 0)) * ranges[index].price
      : ranges[index].price;
    onChange([...ranges.slice(0, index), { upToKm: value, price }, ...ranges.slice(index)]);
    setSelected(index);
  };
  const removePoint = (index: number) => {
    if (disabled || ranges[index]?.upToKm == null) return;
    onChange(ranges.filter((_, i) => i !== index));
    setSelected(Math.max(0, index - 1));
    setDragging(null);
  };
  if (!active) return null;
  return <div className="delivery-range-slider">
    {/* <p className="muted delivery-slider-hint">{t("delivery.sliderHint")} {t("delivery.maxLimit")}</p> */}
    <div className="delivery-slider-scroll">
      <div className="delivery-slider-axis" dir={isRTL ? "rtl" : "ltr"}>
        <div className="delivery-slider-track" ref={track} tabIndex={disabled ? -1 : 0} role="group"
          aria-label={t("delivery.pointActions")} onClick={event => {
            if (!track.current || disabled) return;
            const rect = track.current.getBoundingClientRect();
            if (!rect.width) return;
            const fraction = fractionAt(rect, event.clientX);
            addPoint(Math.round(fraction * scale * 100) / 100);
          }} onKeyDown={event => {
            if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
            event.preventDefault();
            const start = selectedIndex ? ranges[selectedIndex - 1].upToKm! : 0;
            addPoint(active.upToKm === null ? start + 1 : (start + active.upToKm) / 2);
          }}>
          {ranges.map((range, index) => {
            const start = index ? position(ranges[index - 1].upToKm!) : 0;
            const end = range.upToKm === null ? 100 : position(range.upToKm);
            return <div key={index} role="group" className={`delivery-slider-section${selectedIndex === index ? " is-selected" : ""}`}
              style={{ insetInlineStart: `${start}%`, width: `${Math.max(0, end - start)}%`, "--range-color": color(index) } as CSSProperties}
              aria-label={interval(index)} title={range.upToKm === null ? t("delivery.lastRateHint") : undefined} onClick={() => setSelected(index)}>
              <div className="delivery-slider-price-field" onClick={event => event.stopPropagation()}>
              <input id={`delivery-slider-price-${index}`} className="delivery-slider-price-input" dir="ltr" type="number" min="0" step="any" required
                style={{ width: `${Math.max(1, String(range.price).length) + 0.5}ch` }}
                aria-label={`${t(range.upToKm === null ? "delivery.ratePrice" : "delivery.sectionPrice")}: ${interval(index)}`} value={range.price} disabled={disabled}
                onClick={event => event.stopPropagation()}
                onKeyDown={event => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    event.stopPropagation();
                    event.currentTarget.blur();
                  }
                }}
                onFocus={() => setSelected(index)} onChange={event => {
                  if (disabled) return;
                  onChange(ranges.map((item, i) => i === index ? { ...item, price: Number(event.target.value) } : item));
                }} />
              <bdi className="delivery-slider-currency" aria-hidden="true">{currency}</bdi>
              </div>
              {range.upToKm === null && <span className="delivery-slider-rate-label" dir="auto">{t("delivery.perAdditionalKm")}</span>}
            </div>;
          })}
          <span className="delivery-slider-endpoint start">0</span>
          <span className="delivery-slider-endpoint end">∞</span>
          {ranges.slice(0, -1).map((range, index) => <button key={index} type="button" role="slider"
            className={`delivery-slider-point${dragging === index ? " is-dragging" : ""}`}
            style={{ insetInlineStart: `${position(range.upToKm!)}%`, "--range-color": color(index) } as CSSProperties}
            disabled={disabled} aria-label={`${t("delivery.rangeLimit")} ${index + 1}`}
            aria-valuemin={index ? ranges[index - 1].upToKm! : 0} aria-valuemax={ranges[index + 1]?.upToKm ?? scale}
            aria-valuenow={range.upToKm!} aria-valuetext={`${range.upToKm} ${t("delivery.km")}`}
            title={t("delivery.removePointHint")}
            onContextMenu={event => { event.preventDefault(); event.stopPropagation(); removePoint(index); }}
            onClick={event => { event.stopPropagation(); setSelected(index); }} onPointerDown={event => {
              if (event.button !== 0) return;
              dragClientX.current = event.clientX;
              edgeTick.current = performance.now();
              setSelected(index); setDragging(index); event.currentTarget.setPointerCapture(event.pointerId);
            }} onPointerMove={event => {
              dragClientX.current = event.clientX;
              if (dragging === index && event.currentTarget.hasPointerCapture(event.pointerId)) move(index, event.clientX);
            }}
            onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); setDragging(null); }}
            onPointerCancel={() => setDragging(null)} onLostPointerCapture={() => setDragging(null)}
            onKeyDown={event => {
              if (event.key === "Delete" || event.key === "Backspace") { event.preventDefault(); removePoint(index); return; }
              const step = event.shiftKey ? 1 : 0.1;
              const next = event.key === (isRTL ? "ArrowLeft" : "ArrowRight") || event.key === "ArrowUp" ? range.upToKm! + step
                : event.key === (isRTL ? "ArrowRight" : "ArrowLeft") || event.key === "ArrowDown" ? range.upToKm! - step
                : event.key === "Home" ? (index ? ranges[index - 1].upToKm! : 0)
                : event.key === "End" ? (ranges[index + 1]?.upToKm ?? scale) : null;
              if (next !== null) { event.preventDefault(); setSelected(index); setLimit(index, Math.round(next * 100) / 100); }
            }}>
            <span className="delivery-slider-pin" aria-hidden="true" />
            <span className="delivery-slider-point-value" dir="ltr">{range.upToKm}</span>
          </button>)}
        </div>
      </div>
    </div>
    <DeliveryPricingSummary ranges={ranges} currency={currency} />
    {/* <div className="delivery-slider-legend" aria-label={t("delivery.ranges")}>
      {ranges.map((range, index) => <button key={index} type="button" className={`delivery-slider-chip${selectedIndex === index ? " is-selected" : ""}`}
        aria-pressed={selectedIndex === index} onClick={() => setSelected(index)}>
        <span className="delivery-slider-dot" style={{ background: color(index) }} aria-hidden="true" />
        <bdi dir="ltr">{interval(index)}</bdi><span>{range.price === 0 && range.upToKm !== null ? t("delivery.free") : <><bdi dir="ltr">{range.price} {currency}</bdi>{range.upToKm === null && <> {t("delivery.perAdditionalKm")}</>}</>}</span>
      </button>)}
    </div> */}
    {/* <div className="delivery-slider-editor" style={{ "--range-color": color(selectedIndex) } as CSSProperties}>
      <strong><bdi>{interval(selectedIndex)}</bdi></strong>
      {active.upToKm !== null ? <label htmlFor="delivery-slider-limit">{t("delivery.upTo")}
        <input id="delivery-slider-limit" type="number" min="0" max={MAX_DISTANCE_KM} step="any" required value={active.upToKm} disabled={disabled}
          onChange={event => { if (event.target.value !== "") setLimit(selectedIndex, Number(event.target.value)); }} />
      </label> : <span className="muted">{t("delivery.noLimit")}</span>}
    </div> */}
  </div>;
}
