import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Linking, Modal, TouchableOpacity, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../lib/theme";
import { useI18n } from "../lib/i18n";
import { parseReferralQr } from "../lib/referral";
import Text from "./Text";
import Button from "./Button";

export default function ReferralQrScanner({ onScanned, onClose }: { onScanned: (code: string) => void; onClose: () => void }) {
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const { palette } = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [active, setActive] = useState(AppState.currentState === "active");
  const [error, setError] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const scanned = useRef(false);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => {
      setActive(state === "active"); if (state === "active") void getPermission();
    });
    return () => subscription.remove();
  }, [getPermission]);
  return <Modal animationType="slide" onRequestClose={onClose}>
    <View style={{ flex: 1, backgroundColor: palette.background, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16, paddingHorizontal: 20, gap: 20 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <Text weight="bold" style={{ flex: 1, color: palette.text, fontSize: 22 }}>{t("scanReferralQr")}</Text>
        <TouchableOpacity accessibilityRole="button" onPress={onClose} style={{ padding: 12 }}><Text style={{ color: palette.text }}>{t("close")}</Text></TouchableOpacity>
      </View>
      <Text style={{ color: palette.muted }}>{t("referralScanHint")}</Text>
      {!permission ? <ActivityIndicator color={palette.accent} /> : !permission.granted ? <View style={{ gap: 16 }}>
        <Text style={{ color: palette.text }}>{t("referralCameraPermission")}</Text>
        <Button title={permission.canAskAgain ? t("referralAllowCamera") : t("referralOpenSettings")} onPress={() => { if (permission.canAskAgain) void requestPermission(); else void Linking.openSettings(); }} />
      </View> : <>
        <View style={{ flex: 1, minHeight: 220, maxHeight: 460, borderRadius: 24, overflow: "hidden", backgroundColor: "#111" }}>
          {active && !cameraError && <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onMountError={() => setCameraError(true)}
            onBarcodeScanned={({ data }) => {
              if (!active || scanned.current) return;
              scanned.current = true;
              const code = parseReferralQr(data);
              if (code) onScanned(code); else setError(true);
            }} />}
        </View>
        {(error || cameraError) && <Text accessibilityRole="alert" style={{ color: palette.text }}>{t(cameraError ? "referralCameraError" : "invalidReferralQr")}</Text>}
        {(error || cameraError) && <Button title={t("referralRetry")} onPress={() => { scanned.current = false; setError(false); setCameraError(false); }} />}
      </>}
    </View>
  </Modal>;
}
