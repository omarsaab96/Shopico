import { useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Switch, TextInput, TouchableOpacity, View } from "react-native";
import Text from "./Text";
import api from "../lib/api";
import { useAuth } from "../lib/auth";
import { useTheme } from "../lib/theme";
import { useI18n } from "../lib/i18n";

type Draft = { _id?: string; name: string; description?: string; price?: number; promoPrice?: number; isPromoted?: boolean; barcode?: string; originalBarcode?: string; isAvailable?: boolean; isPublic?: boolean; isFeatured?: boolean; categories?: (string | { _id: string })[]; images?: { url: string; fileId?: string }[]; variants?: unknown[] };
export default function StaffCatalogEditor({ kind, branchId, entry, onClose, onSaved }: { kind: string; branchId: string; entry: Draft | null; onClose: () => void; onSaved: () => void }) {
  const { user } = useAuth();
  const { palette } = useTheme();
  const { isRTL } = useI18n();
  const categories = kind === "categories";
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [promoted, setPromoted] = useState(false);
  const [promoPrice, setPromoPrice] = useState("");
  const [barcode, setBarcode] = useState("");
  const [originalBarcode, setOriginalBarcode] = useState("");
  const [available, setAvailable] = useState(true);
  const [published, setPublished] = useState(false);
  const [featured, setFeatured] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const canManage = user?.role === "staff" && user.permissions?.includes(`${kind}:view`) && user.permissions?.includes(`${kind}:manage`);
  const copy = (en: string, ar: string) => isRTL ? ar : en;
  useEffect(() => {
    setName(entry?.name || ""); setDescription(entry?.description || "");
    setPrice(entry?.price === undefined ? "" : String(entry.price));
    setPromoted(entry?.isPromoted ?? false);
    setPromoPrice(entry?.promoPrice === undefined ? "" : String(entry.promoPrice));
    setBarcode(entry?.barcode || ""); setOriginalBarcode(entry?.originalBarcode || "");
    setAvailable(entry?.isAvailable ?? true); setPublished(entry?.isPublic ?? false); setFeatured(entry?.isFeatured ?? false);
    setError("");
  }, [entry]);
  const save = async () => {
    if (!canManage || !entry?._id || saving) return;
    if (!name.trim() || (!categories && (!price.trim() || !Number.isFinite(Number(price)) || Number(price) < 0))) {
      setError(copy("Enter a name and a valid non-negative price.", "أدخل الاسم وسعراً صحيحاً غير سالب.")); return;
    }
    if (!categories && promoted && (!promoPrice.trim() || !Number.isFinite(Number(promoPrice)) || Number(promoPrice) < 0)) {
      setError(copy("Enter a valid promotion price.", "\u0623\u062f\u062e\u0644 \u0633\u0639\u0631 \u0639\u0631\u0636 \u0635\u062d\u064a\u062d\u0627\u064b.")); return;
    }
    setSaving(true); setError("");
    try {
      const payload = categories ? { name: name.trim(), description } : {
        // Product update validation has defaults for arrays; preserve untouched data.
        ...(entry._id ? {
          categories: (entry.categories || []).map(value => typeof value === "string" ? value : value._id),
          images: entry.images || [], variants: entry.variants || [],
        } : {}),
        name: name.trim(), description, price: Number(price),
        ...(barcode.trim() ? { barcode: barcode.trim() } : {}), originalBarcode: originalBarcode.trim(),
        isAvailable: available, isPublic: published, isFeatured: featured,
        isPromoted: promoted, ...(promoted ? { promoPrice: Number(promoPrice) } : {}),
      };
      const config = { headers: { "x-branch-id": branchId } };
      await api.put(`/${kind}/${entry._id}`, payload, config);
      onSaved();
    } catch (failure: any) {
      setError(failure?.response?.status === 403 ? copy("You no longer have permission to manage this list.", "لم تعد لديك صلاحية إدارة هذه القائمة.") : failure?.response?.data?.message || copy("Could not save. Try again.", "تعذر الحفظ. حاول مجدداً."));
    } finally { setSaving(false); }
  };
  const field = (label: string, value: string, change: (value: string) => void, numeric = false) => <View style={styles.field}>
    <Text style={{ color: palette.text, fontWeight: "700" }}>{label}</Text>
    <TextInput editable={!saving} value={value} onChangeText={change} keyboardType={numeric ? "decimal-pad" : "default"} style={[styles.input, { color: palette.text, borderColor: palette.border, backgroundColor: palette.surface, textAlign: isRTL ? "right" : "left" }]} />
  </View>;
  return <Modal visible={!!entry?._id && !!canManage} transparent animationType="slide" onRequestClose={() => { if (!saving) onClose(); }}>
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.overlay}>
      <View style={[styles.sheet, { backgroundColor: palette.card, direction: isRTL ? "rtl" : "ltr" }]}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14 }}>
          <Text style={{ color: palette.text, fontSize: 20, fontWeight: "800" }}>{copy("Edit", "\u062a\u0639\u062f\u064a\u0644")} {categories ? copy("category", "فئة") : copy("product", "منتج")}</Text>
          {field(copy("Name", "الاسم"), name, setName)}
          {field(copy("Description", "الوصف"), description, setDescription)}
          {!categories && <>
            {field(copy("Price per base unit", "السعر لكل وحدة أساسية"), price, setPrice, true)}
            <View style={styles.toggle}>
              <Text style={{ color: palette.text }}>{copy("Promotion", "\u0639\u0631\u0636 \u062a\u0631\u0648\u064a\u062c\u064a")}</Text>
              <Switch disabled={saving} value={promoted} onValueChange={setPromoted} />
            </View>
            {promoted && field(copy("Promotion price per base unit", "\u0633\u0639\u0631 \u0627\u0644\u0639\u0631\u0636 \u0644\u0643\u0644 \u0648\u062d\u062f\u0629 \u0623\u0633\u0627\u0633\u064a\u0629"), promoPrice, setPromoPrice, true)}
            {field(copy("Product code", "الرمز"), barcode, setBarcode)}
            {field(copy("Barcode", "الباركود"), originalBarcode, setOriginalBarcode)}
            {[[copy("Available", "متاح"), available, setAvailable], [copy("Published", "منشور"), published, setPublished], [copy("Featured", "مميز"), featured, setFeatured]].map(([label, value, setter]) => <View key={String(label)} style={styles.toggle}><Text style={{ color: palette.text }}>{String(label)}</Text><Switch disabled={saving} value={Boolean(value)} onValueChange={setter as (value: boolean) => void} /></View>)}
          </>}
          {!!error && <Text style={{ color: "#dc2626" }}>{error}</Text>}
          <View style={styles.toggle}>
            <TouchableOpacity disabled={saving} onPress={onClose} style={styles.button}><Text style={{ color: palette.text }}>{copy("Cancel", "إلغاء")}</Text></TouchableOpacity>
            <TouchableOpacity disabled={saving} onPress={save} style={[styles.button, { backgroundColor: palette.accent }]}>{saving ? <ActivityIndicator color="#fff" /> : <Text style={{ color: "#fff", fontWeight: "800" }}>{copy("Save", "حفظ")}</Text>}</TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}
const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "center", padding: 16 },
  sheet: { borderRadius: 20, padding: 20, maxHeight: "90%" },
  field: { gap: 6 }, input: { borderRadius: 12, borderWidth: 1, padding: 12, minHeight: 44 },
  toggle: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  button: { paddingHorizontal: 22, paddingVertical: 12, borderRadius: 12 },
});
