import { View } from "react-native";
import Text from "./Text";
import Money from "./Money";
import { useI18n } from "../lib/i18n";
import { useTheme } from "../lib/theme";
import type { Currency } from "../lib/currency";

export default function OrderReplacementBalance({ order, currency }: {
  order: { fulfillmentType?: string; replacements?: unknown[]; status?: string; paymentStatus?: string; total?: number; replacementBalanceDue?: number; replacementWalletCredit?: number; cashSettlement?: unknown };
  currency?: Currency;
}) {
  const { t } = useI18n();
  const { palette } = useTheme();
  if (!order.replacements?.length) return null;
  const cashDue = order.status === "CANCELLED" || order.cashSettlement ? 0 : order.paymentStatus === "CONFIRMED" ? order.replacementBalanceDue || 0 : order.total || 0;
  return <View style={{ gap: 8, paddingVertical: 12 }}>
    <Text weight="bold" style={{ color: palette.text }}>{t(order.fulfillmentType === "PICKUP" ? "cashOnPickup" : "cashDueOnDelivery")}</Text>
    <Money style={{ color: palette.text }} amount={cashDue} currency={currency} />
    {!!order.replacementWalletCredit && <>
      <Text style={{ color: palette.muted }}>{t("replacementWalletCredit")}</Text>
      <Money style={{ color: palette.text }} amount={order.replacementWalletCredit} currency={currency} />
    </>}
  </View>;
}
