import ScanProductResults from "./ScanProductResults";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, AppState, Easing, Image, Linking, StyleSheet, TouchableOpacity, View } from "react-native";
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useIsFocused } from "@react-navigation/native";
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import Feather from "@expo/vector-icons/Feather";
import Screen from "./Screen";
import Text from "./Text";
import { useAuth } from "../lib/auth";
import { useTheme } from "../lib/theme";
import { useI18n } from "../lib/i18n";
import api, { getBranchId } from "../lib/api";

export default function BarcodeScanner({ customer = false }: { customer?: boolean }) {
  const router = useRouter();
  const { branchId: requestedBranch } = useLocalSearchParams<{ branchId?: string }>();
  const { user, loading: authLoading, refreshUser } = useAuth();
  const { palette } = useTheme();
  const { isRTL } = useI18n();
  const focused = useIsFocused();
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const [branch, setBranch] = useState<{ _id: string; name: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const [torch, setTorch] = useState(false);
  const [active, setActive] = useState(AppState.currentState === "active");
  const scanned = useRef(false);
  const camera = useRef<CameraView>(null);
  const previewHeight = useRef(new Animated.Value(150)).current;
  const expandedHeight = useRef(150);
  const scanEpoch = useRef(0);
  const [barcode, setBarcode] = useState("");
  const [snapshot, setSnapshot] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const canView = customer ? !user || user.role === "customer" : user?.role === "staff" && user?.permissions?.includes("products:view");
  const canSimulateScan = __DEV__ && !customer && user?.role === "staff" && canView;
  const copy = (en: string, ar: string) => isRTL ? ar : en;

  useEffect(() => {
    const listener = AppState.addEventListener("change", state => { setActive(state === "active"); if (state === "active") void getPermission(); else { scanEpoch.current += 1; scanned.current = false; setCapturing(false); } });
    return () => listener.remove();
  }, [getPermission]);
  useFocusEffect(useCallback(() => {
    scanned.current = false;
    scanEpoch.current += 1; setBarcode(""); setSnapshot(null); setCapturing(false);
    setCameraError(false); setTorch(false);
    if (user) void refreshUser().catch(() => { });
    if (!canView) { setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true); setError(false); setBranch(null);
    Promise.all([api.get(customer ? "/branches/public" : "/branches/me", { signal: controller.signal }), getBranchId()])
      .then(([res, selected]) => {
        if (controller.signal.aborted) return;
        const assigned: { _id: string; name: string }[] = res.data.data || [];
        setBranch(assigned.find(item => item._id === (customer ? requestedBranch || selected : selected)) || assigned[0] || null);
      }).catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => { controller.abort(); scanned.current = true; scanEpoch.current += 1; };
  }, [canView, refreshUser, customer, requestedBranch, user?._id]));

  const processBarcode = async (data: string, simulated = false) => {
    if (simulated && !canSimulateScan) return;
    const value = data.trim();
    if (scanned.current || !focused || !active || !branch || !canView || !value) return;
    scanned.current = true;
    const epoch = ++scanEpoch.current;
    setCapturing(true);
    let uri: string | null = null;
    try {
      const picture = simulated ? undefined : await camera.current?.takePictureAsync({ quality: 0.5, shutterSound: false });
      uri = picture?.uri || null;
    } catch { /* A failed snapshot should not discard a successfully decoded barcode. */ }
    if (epoch !== scanEpoch.current) return;
    previewHeight.stopAnimation();
    previewHeight.setValue(expandedHeight.current);
    setSnapshot(uri); setBarcode(value); setTorch(false); setCapturing(false);
    Animated.timing(previewHeight, {
      toValue: 150, duration: 380, easing: Easing.inOut(Easing.cubic), useNativeDriver: false,
    }).start();
  };
  const onScan = ({ data }: BarcodeScanningResult) => { void processBarcode(data); };
  const scanAgain = () => {
    scanEpoch.current += 1; scanned.current = false;
    previewHeight.stopAnimation();
    setBarcode(""); setSnapshot(null); setCapturing(false); setCameraError(false); setTorch(false);
  };

  if (authLoading) return null;
  if (customer ? user && user.role !== "customer" : user?.role !== "staff") return <Redirect href="/(tabs)/store" />;
  return <Screen>
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 5 }}>
      {customer && <TouchableOpacity accessibilityRole="button" accessibilityLabel={copy("Back", "\u0631\u062c\u0648\u0639")} onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)/store")} style={{ padding: 8 }}><Feather name={isRTL ? "arrow-right" : "arrow-left"} size={22} color={palette.text} /></TouchableOpacity>}
      <Text style={[styles.title, { marginBottom: 0, flex: 1 }, { color: palette.text }]}>
        {copy("Scan", "مسح الباركود")}
      </Text>

    </View>
    <View style={styles.hint}>
      <Text style={{ color: palette.muted, lineHeight: 22 }}>
        {copy("Point the camera at a barcode to find products.", "\u0648\u062c\u0651\u0647 \u0627\u0644\u0643\u0627\u0645\u064a\u0631\u0627 \u0646\u062d\u0648 \u0627\u0644\u0628\u0627\u0631\u0643\u0648\u062f \u0644\u0644\u0628\u062d\u062b \u0639\u0646 \u0627\u0644\u0645\u0646\u062a\u062c\u0627\u062a.")}
      </Text>
    </View>
    {canSimulateScan && !barcode && <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={copy("Simulate barcode scan 8697480069140 (development only)", "محاكاة مسح الباركود 8697480069140 (للتطوير فقط)")}
      disabled={loading || !branch || !focused || !active || capturing}
      onPress={() => { void processBarcode("633152001382", true); }}
      style={[styles.simulate, { backgroundColor: palette.surface, borderColor: palette.border, opacity: loading || !branch || !focused || !active || capturing ? 0.5 : 1 }]}>
      <Feather name="code" size={18} color={palette.accent} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={{ color: palette.accent, fontWeight: "700" }}>{copy("Simulate scan (development)", "محاكاة المسح (للتطوير)")}</Text>
        <Text style={{ color: palette.muted, fontSize: 12 }}>8697480069140</Text>
      </View>
    </TouchableOpacity>}
    {!canView ? <Text style={{ color: palette.muted }}>{copy("You need View products permission to scan products.", "تحتاج إلى صلاحية عرض المنتجات لمسح الباركود.")}</Text> : loading || (!permission && !barcode) ? <View style={styles.center}><ActivityIndicator color={palette.accent} /></View> : !branch ? <View style={styles.center}>
      <Text style={{ color: palette.muted, textAlign: "center" }}>{error ? copy("Could not load your branches. Return to Home and try again.", "تعذر تحميل الفروع. عد إلى الرئيسية وحاول مجدداً.") : copy("No branch assigned. Contact your administrator.", "لا يوجد فرع معين. تواصل مع المسؤول.")}</Text>
    </View> : !permission?.granted && !barcode ? <View style={styles.center}>
      <Feather name="camera" size={42} color={palette.accent} />
      <Text style={{ color: palette.text, textAlign: "center", lineHeight: 24 }}>{copy("Allow camera access to scan product barcodes.", "اسمح بالوصول إلى الكاميرا لمسح باركود المنتجات.")}</Text>
      <TouchableOpacity style={[styles.button, { backgroundColor: palette.accent }]} onPress={() => { if (permission?.canAskAgain) void requestPermission(); else void Linking.openSettings(); }}>
        <Text style={styles.buttonText}>{permission?.canAskAgain ? copy("Allow camera", "السماح بالكاميرا") : copy("Open settings", "فتح الإعدادات")}</Text>
      </TouchableOpacity>
    </View> : <View style={{ flex: 1, paddingBottom: user.role == "customer" ? 60 : 20, overflow: "hidden" }}>

      <Animated.View style={[styles.preview, barcode ? [styles.snapshot, { height: previewHeight }] : null]}
        onLayout={event => {
          if (!barcode) expandedHeight.current = event.nativeEvent.layout.height;
        }}>
        {barcode ? snapshot ? <Image source={{ uri: snapshot }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <View style={styles.center}><Feather name="check-circle" size={32} color="#fff" /></View> : focused && active && !cameraError && <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" autofocus="on" enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e", "code128", "code39", "code93", "itf14", "codabar"] }}
          onBarcodeScanned={capturing ? undefined : onScan} onMountError={() => setCameraError(true)} />}
        {!barcode && <View pointerEvents="none" style={styles.frame} />}
        {capturing && <ActivityIndicator color="#fff" style={StyleSheet.absoluteFill} />}
        {!barcode && <TouchableOpacity accessibilityRole="button" accessibilityLabel={copy("Toggle flashlight", "\u062a\u0634\u063a\u064a\u0644 \u0623\u0648 \u0625\u0637\u0641\u0627\u0621 \u0627\u0644\u0645\u0635\u0628\u0627\u062d")} accessibilityState={{ selected: torch }} disabled={capturing} onPress={() => setTorch(value => !value)} style={styles.torch}>
          <Feather name={torch ? "zap" : "zap-off"} size={22} color="#fff" />
        </TouchableOpacity>}
        {barcode && <View style={styles.barcodeLabel}><Text style={styles.buttonText}>{barcode}</Text></View>}
        {cameraError && !barcode && <View style={styles.center}><Text style={styles.buttonText}>{copy("Could not open the camera", "\u062a\u0639\u0630\u0631 \u0641\u062a\u062d \u0627\u0644\u0643\u0627\u0645\u064a\u0631\u0627")}</Text></View>}
      </Animated.View>

      {barcode && <>
        <View style={styles.resultHeader}>
          <Text style={{ color: palette.text, fontSize: 18, fontWeight: "800" }}>{copy("Results", "\u0627\u0644\u0646\u062a\u0627\u0626\u062c")}</Text>
          <TouchableOpacity accessibilityRole="button" onPress={scanAgain} style={[styles.rescan, { backgroundColor: palette.accent }]}>
            <Feather name="maximize" size={16} color="#fff" />
            <Text style={styles.buttonText}>{copy("Scan again", "\u0645\u0633\u062d \u0645\u062c\u062f\u062f\u0627\u064b")}</Text>
          </TouchableOpacity>
        </View>
        <ScanProductResults key={`${branch._id}|${barcode}`} barcode={barcode} branchId={branch._id} customer={customer} />
      </>}
    </View>}
  </Screen>;
}
const styles = StyleSheet.create({
  simulate: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 14, borderWidth: 1, marginBottom: 12 },
  title: { fontSize: 24, fontWeight: "800", marginBottom: 0, lineHeight: 32 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 18, padding: 20 },
  preview: { flex: 1, minHeight: 220, backgroundColor: "#111", borderRadius: 24, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  frame: { width: "82%", height: 150, borderWidth: 2, borderColor: "#fff", borderRadius: 16 },
  hint: { flexDirection: "row", gap: 14, alignItems: "center", marginBottom: 10 },
  snapshot: { flex: 0, minHeight: 0, borderRadius: 18 },
  torch: { position: "absolute", top: 14, right: 14, width: 46, height: 46, borderRadius: 23, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" },
  barcodeLabel: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.55)", padding: 8 },
  resultHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, paddingVertical: 14 },
  rescan: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12 },
  button: { paddingHorizontal: 22, paddingVertical: 14, borderRadius: 14 }, buttonText: { color: "#fff", fontWeight: "700", textAlign: "center" },
});
