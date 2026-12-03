import { useI18n } from "../context/I18nContext";

export default function OrderLockBadge() {
  const { t } = useI18n();
  return <span className="order-lock-badge" title={t("orders.locked")} role="img" aria-label={t("orders.locked")}>
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V6a4 4 0 0 1 8 0v4" />
      <path d="M12 14v3" />
    </svg>
  </span>;
}
