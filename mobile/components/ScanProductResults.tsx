import RestockRequestModal from "./RestockRequestModal";
import { matchesProductBarcode } from "../lib/barcodeMatch";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Image, StyleSheet, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import Feather from "@expo/vector-icons/Feather";
import Text from "./Text";
import StaffCatalogEditor from "./StaffCatalogEditor";
import api from "../lib/api";
import { useAuth } from "../lib/auth";
import { useTheme } from "../lib/theme";
import { useI18n } from "../lib/i18n";
import { useCurrency } from "../lib/currency";
import { quantityStep, priceBasis, type ProductUnit } from "../lib/productUnits";

type Product = {
  _id: string; name: string; description?: string; barcode?: string; originalBarcode?: string;
  price: number; marketValue?: number; useMarketValue?: boolean; promoPrice?: number; isPromoted?: boolean; isAvailable?: boolean; isPublic?: boolean;
  unit?: ProductUnit; unitLabel?: string; images?: { url: string; fileId?: string }[];
  variants?: { barcode?: string; isPublic?: boolean }[];
  categories?: { _id: string; name: string }[];
};

export default function ScanProductResults({ barcode, branchId, customer = false }: { barcode: string; branchId: string; customer?: boolean }) {
  const { user } = useAuth();
  const router = useRouter();
  const { palette } = useTheme();
  const { isRTL } = useI18n();
  const { formatMoney } = useCurrency();
  const [items, setItems] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [restocking, setRestocking] = useState<Product | null>(null);
  const [editing, setEditing] = useState<Product | null>(null);
  const busy = useRef(false);
  const canView = customer ? !user || user.role === "customer" : user?.role === "staff" && user.permissions?.includes("products:view");
  const canManage = !customer && canView && user?.permissions?.includes("products:manage");
  const copy = (en: string, ar: string) => isRTL ? ar : en;

  useEffect(() => {
    if (!canView) return;
    const controller = new AbortController();
    busy.current = true; setLoading(true); setError(false);
    api.get(customer ? "/products/barcode" : "/products/staff/barcode", {
      signal: controller.signal, headers: { "x-branch-id": branchId },
      params: { barcode, page, limit: 20, includeUnavailable: true },
    }).then(res => {
      if (controller.signal.aborted) return;
      const data = res.data.data;
      if (!Array.isArray(data?.items) || !Number.isInteger(data.total) || data.total < data.items.length || data.items.some((item: Product) => !matchesProductBarcode(item, barcode, customer))) {
        throw new Error("Invalid barcode search response");
      }
      setItems(previous => page === 1 ? data.items : [...previous, ...data.items.filter((item: Product) => !previous.some(value => value._id === item._id))]);
      setTotal(data.total); setHasMore(data.hasMore);
    }).catch(() => { if (!controller.signal.aborted) { setItems([]); setTotal(0); setHasMore(false); setError(true); } })
      .finally(() => { if (!controller.signal.aborted) { setLoading(false); busy.current = false; } });
    return () => controller.abort();
  }, [barcode, branchId, page, revision, canView, customer]);

  if (!canView) return null;
  return <>
    <FlatList style={{ flex: 1 }} contentContainerStyle={[styles.content, customer && !user && { paddingBottom: 100 }]} data={items} keyExtractor={item => item._id}
      ListHeaderComponent={!error && (!loading || items.length) ? <Text style={{ color: palette.muted }}>{total.toLocaleString()} {copy("matching products", "منتج مطابق")}</Text> : null}
      onEndReachedThreshold={0.4} onEndReached={() => { if (hasMore && !busy.current && !loading && !error) { busy.current = true; setPage(value => value + 1); } }}
      ListEmptyComponent={!loading && !error ? <View style={styles.empty}><Feather name="search" size={28} color={palette.muted} /><Text style={{ color: palette.muted, textAlign: "center" }}>{copy("No products match this barcode in this branch.", "لا توجد منتجات مطابقة لهذا الباركود في هذا الفرع.")}</Text></View> : null}
      ListFooterComponent={<View style={{ paddingVertical: 16 }}>{loading && <ActivityIndicator color={palette.accent} />}{error && <TouchableOpacity onPress={() => setRevision(value => value + 1)}><Text style={{ color: palette.muted }}>{copy("Could not load results. Tap to retry.", "تعذر تحميل النتائج. اضغط للمحاولة مجدداً.")}</Text></TouchableOpacity>}</View>}
      renderItem={({ item }) => {
        const promoted = Boolean(item.isPromoted && item.promoPrice !== undefined);
        const original = item.useMarketValue && item.marketValue !== undefined ? item.marketValue : item.price;
        const current = promoted ? item.promoPrice! : item.price;
        const discount = promoted && original > 0 && current < original ? Math.round((1 - current / original) * 100) : 0;
        const scale = quantityStep(item);
        const content = <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
        {item.images?.[0]?.url ? <Image source={{ uri: item.images[0].url }} style={styles.image} resizeMode="contain" /> : <View style={[styles.image, styles.placeholder, { backgroundColor: palette.surface }]}><Feather name="package" size={26} color={palette.muted} /></View>}
        <View style={{ flex: 1, gap: 5 }}>
          <Text style={{ color: palette.text, fontWeight: "700", lineHeight: 22 }}>{item.name}</Text>
          {Boolean(user) && <View style={styles.priceRow}>
            <Text style={{ color: palette.accent, fontWeight: "800" }}>{formatMoney(current * scale)}</Text>
            {promoted && <Text style={{ color: palette.muted, fontSize: 12, textDecorationLine: "line-through" }}>{formatMoney(original * scale)}</Text>}
            {discount > 0 && <Text style={[styles.discount, { color: palette.accent }]}>{discount}% {copy("off", "\u062e\u0635\u0645")}</Text>}
          </View>}
          {!!(priceBasis(item, isRTL) || item.unitLabel) && <Text style={{ color: palette.muted, fontSize: 11 }}>{priceBasis(item, isRTL) || item.unitLabel}</Text>}
          {!!item.categories?.length && <Text style={{ color: palette.muted, fontSize: 12 }}>{item.categories.map(value => value.name).join(" · ")}</Text>}
          <Text style={{ color: palette.muted, fontSize: 12 }}>{item.isAvailable ? copy("Available", "متاح") : copy("Unavailable", "غير متاح")}{item.isPublic === false ? ` · ${copy("Unpublished", "غير منشور")}` : ""}</Text>
          {!!item.originalBarcode && <Text style={{ color: palette.muted, fontSize: 11 }}>{item.originalBarcode}</Text>}
        </View>
        {!customer && user?.permissions?.includes("restocks:create") && <TouchableOpacity accessibilityRole="button" accessibilityLabel={copy("Request restock", "طلب تزويد المخزون")} onPress={() => setRestocking(item)} style={[styles.edit, { backgroundColor: palette.surface }]}><Feather name="package" size={18} color={palette.accent} /></TouchableOpacity>}
        {canManage && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${copy("Edit", "تعديل")} ${item.name}`} onPress={() => setEditing(item)} style={[styles.edit, { backgroundColor: palette.surface }]}><Feather name="edit-2" size={18} color={palette.accent} /></TouchableOpacity>}
      </View>;
        return customer ? <TouchableOpacity accessibilityRole="button" onPress={() => router.push(`/products/${item._id}`)}>{content}</TouchableOpacity> : content;
      }} />
    {restocking && <RestockRequestModal product={restocking} branchId={branchId} onClose={() => setRestocking(null)} />}
    <StaffCatalogEditor kind="products" branchId={branchId} entry={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setPage(1); setItems([]); setRevision(value => value + 1); }} />
  </>;
}
const styles = StyleSheet.create({
  content: { gap: 10, paddingBottom: 16 }, card: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 16, padding: 12 },
  priceRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 },
  discount: { fontSize: 11, fontWeight: "800", backgroundColor: "rgba(255,122,31,0.1)", paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6 },
  image: { width: 64, height: 72, borderRadius: 10 }, placeholder: { alignItems: "center", justifyContent: "center" },
  edit: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", alignSelf: "flex-start" },
  empty: { alignItems: "center", gap: 12, paddingVertical: 24 },
});
