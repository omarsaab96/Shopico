import { View } from "react-native";
import Text from "./Text";
import { useI18n } from "../lib/i18n";
import { useTheme } from "../lib/theme";
import { useCurrency, type Currency } from "../lib/currency";
import { deliveryPricingLines, type DeliveryPricing } from "../lib/deliveryPricing";

export default function DeliveryPricingDetails({ pricing, currency }: { pricing?: DeliveryPricing | null; currency?: Currency }) {
  const { t, isRTL } = useI18n();
  const { palette } = useTheme();
  const { formatMoney } = useCurrency();
  const lines = deliveryPricingLines(pricing, t, amount => formatMoney(amount, currency), isRTL);
  if (!lines.length) return null;
  const direction = { textAlign: isRTL ? "right" as const : "left" as const, writingDirection: isRTL ? "rtl" as const : "ltr" as const };
  return <View style={{ gap: 3, marginTop: 4, direction: isRTL ? "rtl" : "ltr", alignSelf: "stretch" }}>
    {lines.map((line, index) => <Text key={index} style={[{ color: palette.muted, fontSize: 12, lineHeight: 18 }, direction]}>{line}</Text>)}
    {pricing?.kind === "ADDITIONAL_KM" && <Text style={[{ color: palette.muted, fontSize: 11 }, direction]}>{t("deliveryAdditionalRounding")}</Text>}
  </View>;
}
