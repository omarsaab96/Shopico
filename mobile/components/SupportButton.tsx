import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Alert, Linking, StyleSheet, TouchableOpacity } from "react-native";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import Text from "./Text";
import api from "../lib/api";
import { useI18n } from "../lib/i18n";

export default function SupportButton({ branchId }: { branchId?: string }) {
  const [contact, setContact] = useState<{ branchId: string; phone: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const { t } = useI18n();

  useFocusEffect(useCallback(() => {
    let cancelled = false;
    setContact(null);
    setLoading(Boolean(branchId));
    if (!branchId) return;
    api.get("/settings/support", { headers: { "x-branch-id": branchId } })
      .then(res => {
        if (!cancelled) setContact({ branchId, phone: res.data.data?.supportPhone || "" });
      })
      .catch(() => { if (!cancelled) setContact(null); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [branchId]));

  const openSupport = async () => {
    if (loading) return;
    setLoading(true);
    let phone = contact?.branchId === branchId ? contact?.phone || "" : "";
    try {
      if (branchId) {
        try {
          const res = await api.get("/settings/support", { headers: { "x-branch-id": branchId } });
          phone = res.data.data?.supportPhone?.trim() || "";
          setContact({ branchId, phone });
        } catch {
          // Keep a previously loaded number if the latest request fails.
        }
        if (!phone) {
          const res = await api.get("/branches/public");
          phone = res.data.data?.find((branch: { _id: string; phone?: string }) => branch._id === branchId)?.phone?.trim() || "";
        }
      }
      const whatsappNumber = phone.replace(/\D/g, "").replace(/^00/, "");
      if (!whatsappNumber) {
        Alert.alert(t("needSupport"), t("supportUnavailable"));
        return;
      }
      try {
        await Linking.openURL(`https://wa.me/${whatsappNumber}`);
      } catch {
        Alert.alert(t("needSupport"), `${t("supportWhatsAppFailed")} ${phone}`);
      }
    } catch {
      Alert.alert(t("needSupport"), t("supportUnavailable"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <TouchableOpacity
      style={[styles.button]}
      onPress={openSupport}
      disabled={loading}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={t("needSupport")}
      accessibilityState={{ disabled: loading }}
    >
      <FontAwesome name="whatsapp" size={16} color="#fff" />
      <Text weight="bold" style={styles.label}>{t("needSupport")}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.5)",
    backgroundColor: "rgba(255,255,255,0.12)",
    flexShrink: 1
  },
  label: { color: "#fff", fontSize: 12, flexShrink: 1 },


});
