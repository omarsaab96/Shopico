import type { ReactNode } from "react";
import { Animated, Image, StyleSheet, TouchableOpacity, View, type StyleProp, type ViewStyle } from "react-native";
import { useRouter } from "expo-router";
import Feather from "@expo/vector-icons/Feather";
import { useTheme } from "../lib/theme";
import { useI18n } from "../lib/i18n";
import { useNotifications } from "../lib/notifications";
import SupportButton from "./SupportButton";
import Text from "./Text";

export function HomeTopBar({ branchId }: { branchId?: string }) {
  const { isDark } = useTheme();
  const { t } = useI18n();
  const { unreadCount } = useNotifications();
  const router = useRouter();
  return <View style={styles.topBar}>
    <View style={styles.brandWrap}>
      <Image source={isDark ? require("../assets/shopico_logo.png") : require("../assets/shopico_logo-black.png")} style={styles.brandLogo} />
    </View>
    <View style={styles.actions}>
      <TouchableOpacity style={styles.iconBtn} accessibilityLabel={t("pushNotifications")} onPress={() => router.push("/notifications")}>
        <Feather name="bell" size={16} color="#fff" />
        {unreadCount > 0 && <View style={styles.badge}><Text weight="bold" style={styles.badgeText}>{unreadCount > 99 ? "99+" : unreadCount}</Text></View>}
      </TouchableOpacity>
      <SupportButton branchId={branchId} />
    </View>
  </View>;
}

export default function HomeHeader({ branchId, children, style }: { branchId?: string; children: ReactNode; style?: Animated.WithAnimatedValue<StyleProp<ViewStyle>> }) {
  return <Animated.View style={[styles.hero, style]}>
    <HomeTopBar branchId={branchId} />
    {children}
  </Animated.View>;
}

const styles = StyleSheet.create({
  hero: { gap: 10 },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  brandWrap: { alignItems: "center", justifyContent: "center" },
  brandLogo: { height: 26, width: 90, resizeMode: "contain", tintColor: "#fff" },
  actions: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  iconBtn: { width: 24, height: 24, borderRadius: 22, borderWidth: 1, borderColor: "rgba(255,255,255,0.5)", backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 5 },
  badge: { position: "absolute", top: -5, right: -6, backgroundColor: "#dc2626", borderRadius: 10, paddingHorizontal: 3, paddingVertical: 1, alignItems: "center", justifyContent: "center", flexDirection: "row" },
  badgeText: { color: "#fff", fontSize: 10, lineHeight: 12, flexShrink: 1 },
});
