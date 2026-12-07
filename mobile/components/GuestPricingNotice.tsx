import { useEffect, useState } from "react";
import { Keyboard, StyleSheet, TouchableOpacity, View } from "react-native";
import { useRouter, useSegments } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Feather from "@expo/vector-icons/Feather";
import Text from "./Text";
import { useAuth } from "../lib/auth";
import { useTheme } from "../lib/theme";
import { useI18n } from "../lib/i18n";

export default function GuestPricingNotice() {
  const { user, loading } = useAuth();
  const { palette } = useTheme();
  const { isRTL } = useI18n();
  const segments = useSegments() as string[];
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => setKeyboardVisible(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const inTabs = segments[0] === "(tabs)";
  const catalog = inTabs || ["home", "products", "categories", "cart"].includes(segments[0] || "");
  if (user || loading || !catalog || keyboardVisible) return null;
  return <View pointerEvents="box-none" style={[styles.position, { bottom: (inTabs ? 64 + insets.bottom : insets.bottom) + 12 }]}>
    <TouchableOpacity accessibilityRole="button" onPress={() => router.push("/auth/register")} activeOpacity={0.9} style={[styles.toast, { backgroundColor: palette.text, flexDirection: isRTL ? "row-reverse" : "row" }]}>
      <Feather name="lock" size={18} color={palette.background} />
      <Text style={{ color: palette.background, flex: 1, fontSize: 13, fontWeight: "700", textAlign: isRTL ? "right" : "left", lineHeight: 20 }}>{isRTL ? "أنشئ حساباً لرؤية الأسعار" : "Create an account to see prices"}</Text>
      <Feather name={isRTL ? "arrow-left" : "arrow-right"} size={18} color={palette.background} />
    </TouchableOpacity>
  </View>;
}
const styles = StyleSheet.create({
  position: { position: "absolute", left: 16, right: 16, zIndex: 1000, elevation: 12 },
  toast: { alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 14, borderRadius: 16, shadowColor: "#000", shadowOpacity: 0.16, shadowOffset: { width: 0, height: 4 }, shadowRadius: 12, elevation: 6 },
});
