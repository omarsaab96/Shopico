import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Linking, StyleSheet, TouchableOpacity, View } from "react-native";
import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { useIsFocused } from "@react-navigation/native";
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import Feather from "@expo/vector-icons/Feather";
import Screen from "../../components/Screen";
import Text from "../../components/Text";
import { useAuth } from "../../lib/auth";
import { useTheme } from "../../lib/theme";
import { useI18n } from "../../lib/i18n";
import api, { getBranchId } from "../../lib/api";

export default function ScanScreen() {
  const { user, loading: authLoading, refreshUser } = useAuth();
  const { palette } = useTheme();
  const { isRTL } = useI18n();
  const router = useRouter();
  const focused = useIsFocused();
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const [branch, setBranch] = useState<{ _id: string; name: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const [torch, setTorch] = useState(false);
  const [active, setActive] = useState(AppState.currentState === "active");
  const scanned = useRef(false);
  const canView = user?.role === "staff" && user?.permissions?.includes("products:view");
  const copy = (en: string, ar: string) => isRTL ? ar : en;

  useEffect(() => {
    const listener = AppState.addEventListener("change", state => { setActive(state === "active"); if (state === "active") void getPermission(); });
    return () => listener.remove();
  }, [getPermission]);
  useFocusEffect(useCallback(() => {
    scanned.current = false;
    setCameraError(false); setTorch(false);
    void refreshUser().catch(() => {});
    if (!canView) { setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true); setError(false); setBranch(null);
    Promise.all([api.get("/branches/me", { signal: controller.signal }), getBranchId()])
      .then(([res, selected]) => {
        if (controller.signal.aborted) return;
        const assigned: { _id: string; name: string }[] = res.data.data || [];
        setBranch(assigned.find(item => item._id === selected) || assigned[0] || null);
      }).catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => { controller.abort(); scanned.current = true; };
  }, [canView, refreshUser]));

  const searchBarcode = (data: string) => {
    const value = data.trim();
    if (scanned.current || !focused || !active || !branch || !canView || !value) return;
    scanned.current = true;
    router.push({ pathname: "/staff/[kind]", params: { kind: "products", branchId: branch._id, barcode: value } });
  };
  const onScan = ({ data }: BarcodeScanningResult) => searchBarcode(data);

  if (authLoading) return null;
  if (user?.role !== "staff") return <Redirect href="/(tabs)/store" />;
  return <Screen>
    <Text style={[styles.title, { color: palette.text }]}>{copy("Scan", "مسح الباركود")}</Text>
    {!canView ? <Text style={{ color: palette.muted }}>{copy("You need View products permission to scan products.", "تحتاج إلى صلاحية عرض المنتجات لمسح الباركود.")}</Text> : loading || !permission ? <View style={styles.center}><ActivityIndicator color={palette.accent} /></View> : !branch ? <View style={styles.center}>
      <Text style={{ color: palette.muted, textAlign: "center" }}>{error ? copy("Could not load your branches. Return to Home and try again.", "تعذر تحميل الفروع. عد إلى الرئيسية وحاول مجدداً.") : copy("No branch assigned. Contact your administrator.", "لا يوجد فرع معين. تواصل مع المسؤول.")}</Text>
    </View> : !permission.granted ? <View style={styles.center}>
      <Feather name="camera" size={42} color={palette.accent} />
      <Text style={{ color: palette.text, textAlign: "center", lineHeight: 24 }}>{copy("Allow camera access to scan product barcodes.", "اسمح بالوصول إلى الكاميرا لمسح باركود المنتجات.")}</Text>
      <TouchableOpacity style={[styles.button, { backgroundColor: palette.accent }]} onPress={() => { if (permission.canAskAgain) void requestPermission(); else void Linking.openSettings(); }}>
        <Text style={styles.buttonText}>{permission.canAskAgain ? copy("Allow camera", "السماح بالكاميرا") : copy("Open settings", "فتح الإعدادات")}</Text>
      </TouchableOpacity>
    </View> : <>
      {/* <Text style={{ color: palette.muted, marginBottom: 12 }}>{branch.name}</Text> */}
      <View style={styles.preview}>
        {focused && active && !cameraError && <CameraView style={StyleSheet.absoluteFill} facing="back" autofocus="on" enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e", "code128", "code39", "code93", "itf14", "codabar"] }}
          onBarcodeScanned={onScan} onMountError={() => setCameraError(true)} />}
        <View pointerEvents="none" style={styles.frame} />
        {cameraError && <View style={styles.center}><Text style={styles.buttonText}>{copy("Could not open the camera", "تعذر فتح الكاميرا")}</Text></View>}
      </View>
      <View style={styles.footer}>
        <Text style={{ flex: 1, color: palette.muted, lineHeight: 22 }}>{copy("Point the camera at a barcode. Matching products will open automatically.", "وجّه الكاميرا نحو الباركود. ستفتح المنتجات المطابقة تلقائياً.")}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={copy("Toggle flashlight", "تشغيل أو إطفاء المصباح")} accessibilityState={{ selected: torch }} onPress={() => setTorch(value => !value)} style={[styles.torch, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <Feather name={torch ? "zap" : "zap-off"} size={22} color={palette.accent} />
        </TouchableOpacity>
      </View>
    </>}
  </Screen>;
}
const styles = StyleSheet.create({
  title: { fontSize: 24, fontWeight: "800", marginBottom: 16, lineHeight: 34 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 18, padding: 20 },
  preview: { flex: 1, minHeight: 220, backgroundColor: "#111", borderRadius: 24, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  frame: { width: "82%", height: 150, borderWidth: 2, borderColor: "#fff", borderRadius: 16 },
  footer: { flexDirection: "row", gap: 14, alignItems: "center", paddingVertical: 18 },
  torch: { padding: 14, borderRadius: 14, borderWidth: 1 },
  button: { paddingHorizontal: 22, paddingVertical: 14, borderRadius: 14 }, buttonText: { color: "#fff", fontWeight: "700", textAlign: "center" },
});
