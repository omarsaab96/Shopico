import { TouchableOpacity, View } from "react-native";
import Text from "./Text";
import { useI18n } from "../lib/i18n";
import { useTheme } from "../lib/theme";

export default function ReplacementPreference({ value, onValueChange, disabled }: {
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const { palette } = useTheme();
  return (
    <TouchableOpacity
      onPress={() => onValueChange(!value)}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value, disabled: Boolean(disabled) }}
      accessibilityLabel={`${t("acceptReplacements")}. ${t("replacementPriceNotice")}`}
      style={{ flexDirection: "row", alignItems: "center", gap: 10, opacity: disabled ? 0.5 : 1, backgroundColor: palette.surface, paddingVertical:5, paddingHorizontal: 20, borderRadius: 20 }}
    >
      <View style={{
        width: 22,
        height: 22,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: value ? palette.accent : palette.border,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: value ? palette.accentSoft : palette.card,

      }}>
        {value ? <Text weight="bold" style={{ color: palette.text }}>✓</Text> : null}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight="bold" style={{ color: palette.text }}>{t("acceptReplacements")}</Text>
        <Text style={{ color: palette.muted, fontSize: 12, fontWeight: "500" }}>{t("replacementPriceNotice")}</Text>
      </View>
    </TouchableOpacity>
  );
}
