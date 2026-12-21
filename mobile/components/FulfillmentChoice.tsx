import Feather from "@expo/vector-icons/Feather";
import { ActivityIndicator, TouchableOpacity, View } from "react-native";
import Text from "./Text";
import { useTheme } from "../lib/theme";
import { useI18n } from "../lib/i18n";

export type FulfillmentType = "DELIVERY" | "PICKUP";
export default function FulfillmentChoice({ value, onChange, branch, disabled, loading }: {
  value: FulfillmentType; onChange: (value: FulfillmentType) => void;
  branch?: { name: string; address: string } | null; disabled?: boolean; loading?: boolean;
}) {
  const { palette } = useTheme();
  const { t } = useI18n();
  return <View style={{ gap: 12, marginBottom: 14 }}>
    <Text weight="bold" style={{ color: palette.text }}>{t("fulfillmentMethod")}</Text>
    <View style={{ flexDirection: "row", gap: 10 }}>
      {(["DELIVERY", "PICKUP"] as const).map(option => <TouchableOpacity key={option} accessibilityRole="radio" accessibilityState={{ checked: value === option, disabled }} disabled={disabled} onPress={() => onChange(option)}
        style={{ flex: 1, borderWidth: 1, borderColor: value === option ? palette.accent : palette.border, borderRadius: 14, padding: 12, alignItems: "center", gap: 8, backgroundColor: palette.surface }}>
        <Feather name={option === "PICKUP" ? "shopping-bag" : "truck"} size={22} color={value === option ? palette.accent : palette.muted} />
        <Text weight="bold" style={{ color: value === option ? palette.accent : palette.text, textAlign: "center" }}>{t(option === "PICKUP" ? "pickupInStore" : "homeDelivery")}</Text>
      </TouchableOpacity>)}
    </View>
    {value === "PICKUP" && <View style={{ backgroundColor: palette.surface, borderRadius: 16, padding: 14, gap: 6 }}>
      <Text weight="bold" style={{ color: palette.text }}>{t("pickupLocation")}</Text>
      {loading ? <ActivityIndicator color={palette.accent} /> : <><Text weight="bold" style={{ color: palette.text }}>{branch?.name || t("pickupStoreUnavailable")}</Text><Text style={{ color: palette.muted }}>{branch?.address}</Text></>}
      <Text style={{ color: palette.muted }}>{t("pickupNoDeliveryFee")}</Text>
    </View>}
  </View>;
}
