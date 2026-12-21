import { TextInput } from "./TextInput";
import { useRef, useState } from "react";
import { Modal, ScrollView, TouchableOpacity, View } from "react-native";
import Text from "./Text";
import api from "../lib/api";
import { useTheme } from "../lib/theme";
import { useI18n } from "../lib/i18n";

type Product = { _id: string; name: string; unit?: string };
export default function RestockRequestModal({ product, branchId, onClose }: { product: Product; branchId: string; onClose: () => void }) {
  const { palette } = useTheme();
  const { isRTL } = useI18n();
  const copy = (en: string, ar: string) => isRTL ? ar : en;
  const units = ["piece", "box", "g", "kg", "ml", "l"];
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState(product.unit === "g" || product.unit === "ml" ? product.unit : "piece");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const amount = Number(quantity);
  const valid = Number.isFinite(amount) && amount > 0 && amount <= 1e9 && (!["piece", "box"].includes(unit) || Number.isInteger(amount));
  const label = (value: string) => ({ piece: copy("Pieces", "قطعة"), box: copy("Boxes", "صندوق"), g: copy("Grams (g)", "غرام"), kg: copy("Kilograms (kg)", "كيلوغرام"), ml: copy("Millilitres (ml)", "مليلتر"), l: copy("Litres (L)", "لتر") }[value] || value);
  const submit = async () => {
    if (!valid || submitting.current) return;
    submitting.current = true; setBusy(true); setError("");
    try { await api.post("/restocks", { productId: product._id, quantity: amount, unit, note }, { headers: { "x-branch-id": branchId } }); setSuccess(true); }
    catch (err: any) { setError(err?.response?.data?.message || copy("Could not send request. Please try again.", "تعذر إرسال الطلب. حاول مجدداً.")); }
    finally { submitting.current = false; setBusy(false); }
  };
  const button = { padding: 14, borderRadius: 12, backgroundColor: palette.surface };
  const input = { backgroundColor: palette.surface, color: palette.text, borderColor: palette.border, borderWidth: 1, borderRadius: 12, padding: 12 };
  return <Modal transparent animationType="slide" onRequestClose={() => { if (!busy) onClose(); }}>
    <View style={{ flex: 1, justifyContent: "center", padding: 20, backgroundColor: "rgba(0,0,0,0.5)" }}>
      <ScrollView style={{ flexGrow: 0, maxHeight: "90%", backgroundColor: palette.card, borderRadius: 20 }} contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Text style={{ color: palette.text, fontSize: 20, fontWeight: "800" }}>{copy("Request restock", "طلب تزويد المخزون")}</Text>
        <Text style={{ color: palette.text }}>{product.name}</Text>
        {success ? <Text accessibilityRole="alert" style={{ color: palette.accent }}>{copy("Restock request sent to management.", "تم إرسال طلب التزويد إلى الإدارة.")}</Text> : <>
          <Text style={{ color: palette.text }}>{copy("Quantity", "الكمية")}</Text>
          <TextInput accessibilityLabel={copy("Quantity", "الكمية")} style={input} keyboardType="decimal-pad" value={quantity} onChangeText={setQuantity} editable={!busy} />
          <Text style={{ color: palette.text }}>{copy("Unit", "الوحدة")}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, direction: isRTL ? "rtl" : "ltr" }}>
            {units.map(value => {
              const selected = unit === value;
              return <TouchableOpacity key={value} accessibilityRole="radio" accessibilityLabel={label(value)} accessibilityState={{ checked: selected, disabled: busy }} disabled={busy} activeOpacity={0.85} onPress={() => setUnit(value)}
                style={{ paddingHorizontal: 18, paddingVertical: 10, minHeight: 42, borderRadius: 999, borderWidth: 1, borderColor: selected ? palette.accent : palette.border, backgroundColor: selected ? palette.accent : palette.surface, alignItems: "center", justifyContent: "center", opacity: busy ? 0.6 : 1 }}>
                <Text weight={selected ? "bold" : "medium"} style={{ color: selected ? "#fff" : palette.text, textAlign: "center" }}>{label(value)}</Text>
              </TouchableOpacity>;
            })}
          </View>
          <Text style={{ color: palette.text }}>{copy("Notes (optional)", "ملاحظات (اختياري)")}</Text>
          <TextInput accessibilityLabel={copy("Notes", "ملاحظات")} style={input} value={note} onChangeText={setNote} maxLength={500} multiline editable={!busy} />
          <Text style={{ color: palette.muted }}>{copy("For boxes, describe the pack size in the notes if needed.", "للصناديق، يمكن توضيح حجم العبوة في الملاحظات.")}</Text>
          {!!error && <Text accessibilityRole="alert" style={{ color: palette.text }}>{error}</Text>}
          <TouchableOpacity accessibilityRole="button" disabled={!valid || busy} style={[button, { backgroundColor: palette.accent, opacity: !valid || busy ? 0.5 : 1 }]} onPress={() => void submit()}><Text style={{ color: "#fff", textAlign: "center" }}>{busy ? copy("Sending…", "جار الإرسال…") : copy("Send request", "إرسال الطلب")}</Text></TouchableOpacity>
        </>}
        <TouchableOpacity accessibilityRole="button" disabled={busy} style={button} onPress={onClose}><Text style={{ color: palette.text, textAlign: "center" }}>{copy("Close", "إغلاق")}</Text></TouchableOpacity>
      </ScrollView>
    </View>
  </Modal>;
}
