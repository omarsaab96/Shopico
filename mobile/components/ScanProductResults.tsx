import RestockRequestModal from "./RestockRequestModal";
import { matchesProductBarcode } from "../lib/barcodeMatch";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import Feather from "@expo/vector-icons/Feather";
import Text from "./Text";
import StaffCatalogEditor from "./StaffCatalogEditor";
import api from "../lib/api";
import { useAuth } from "../lib/auth";
import { useTheme } from "../lib/theme";
import { useI18n } from "../lib/i18n";
import { useCurrency } from "../lib/currency";
import {
  quantityStep,
  priceBasis,
  type ProductUnit,
} from "../lib/productUnits";

type Product = {
  _id: string;
  name: string;
  description?: string;
  barcode?: string;
  originalBarcode?: string;
  price: number;
  marketValue?: number;
  useMarketValue?: boolean;
  promoPrice?: number;
  isPromoted?: boolean;
  isAvailable?: boolean;
  isPublic?: boolean;
  unit?: ProductUnit;
  unitLabel?: string;
  images?: { url: string; fileId?: string }[];
  variants?: { barcode?: string; isPublic?: boolean }[];
  categories?: { _id: string; name: string }[];
};

export default function ScanProductResults({
  barcode,
  branchId,
  customer = false,
}: {
  barcode: string;
  branchId: string;
  customer?: boolean;
}) {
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
  const canView = customer
    ? !user || user.role === "customer"
    : user?.role === "staff" && user.permissions?.includes("products:view");
  const canRestock = Boolean(
    !customer && canView && user?.permissions?.includes("restocks:create"),
  );
  const canManage =
    !customer && canView && user?.permissions?.includes("products:manage");
  const copy = (en: string, ar: string) => (isRTL ? ar : en);

  useEffect(() => {
    if (!canView) return;
    const controller = new AbortController();
    busy.current = true;
    setLoading(true);
    setError(false);
    api
      .get(customer ? "/products/barcode" : "/products/staff/barcode", {
        signal: controller.signal,
        headers: { "x-branch-id": branchId },
        params: { barcode, page, limit: 20, includeUnavailable: true },
      })
      .then((res) => {
        if (controller.signal.aborted) return;
        const data = res.data.data;
        if (
          !Array.isArray(data?.items) ||
          !Number.isInteger(data.total) ||
          data.total < data.items.length ||
          data.items.some(
            (item: Product) => !matchesProductBarcode(item, barcode, customer),
          )
        ) {
          throw new Error("Invalid barcode search response");
        }
        setItems((previous) =>
          page === 1
            ? data.items
            : [
                ...previous,
                ...data.items.filter(
                  (item: Product) =>
                    !previous.some((value) => value._id === item._id),
                ),
              ],
        );
        setTotal(data.total);
        setHasMore(data.hasMore);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setItems([]);
          setTotal(0);
          setHasMore(false);
          setError(true);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
          busy.current = false;
        }
      });
    return () => controller.abort();
  }, [barcode, branchId, page, revision, canView, customer]);

  if (!canView) return null;
  return (
    <>
      <FlatList
        style={{ flex: 1 }}
        contentContainerStyle={[
          styles.content,
          customer && !user && { paddingBottom: 100 },
        ]}
        data={items}
        keyExtractor={(item) => item._id}
        ListHeaderComponent={
          !error && (!loading || items.length) ? (
            <Text style={{ color: palette.muted }}>
              {total.toLocaleString()} {copy(total === 1 ? "product found" : "products found", "منتج مطابق")}
            </Text>
          ) : null
        }
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (hasMore && !busy.current && !loading && !error) {
            busy.current = true;
            setPage((value) => value + 1);
          }
        }}
        ListEmptyComponent={
          !loading && !error ? (
            <View style={styles.empty}>
              <Feather name="search" size={28} color={palette.muted} />
              <Text style={{ color: palette.muted, textAlign: "center" }}>
                {copy(
                  "No products match this barcode in this branch.",
                  "لا توجد منتجات مطابقة لهذا الباركود في هذا الفرع.",
                )}
              </Text>
            </View>
          ) : null
        }
        ListFooterComponent={
          <View style={{ paddingVertical: 16 }}>
            {loading && <ActivityIndicator color={palette.accent} />}
            {error && (
              <TouchableOpacity
                onPress={() => setRevision((value) => value + 1)}
              >
                <Text style={{ color: palette.muted }}>
                  {copy(
                    "Could not load results. Tap to retry.",
                    "تعذر تحميل النتائج. اضغط للمحاولة مجدداً.",
                  )}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        }
        renderItem={({ item }) => {
          const promoted = Boolean(
            item.isPromoted && item.promoPrice !== undefined,
          );
          const original =
            item.useMarketValue && item.marketValue !== undefined
              ? item.marketValue
              : item.price;
          const current = promoted ? item.promoPrice! : item.price;
          const discount =
            promoted && original > 0 && current < original
              ? Math.round((1 - current / original) * 100)
              : 0;
          const scale = quantityStep(item);
          const basis = priceBasis(item, isRTL) || item.unitLabel;
          const statusColor = item.isAvailable ? "#15803d" : "#dc2626";
          const content = (
            <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border, direction: isRTL ? "rtl" : "ltr" }]}>
              <View style={styles.productRow}>
                <View style={[styles.imageFrame, { borderColor: palette.border }]}>
                  {item.images?.[0]?.url ? <Image source={{ uri: item.images[0].url }} style={styles.image} resizeMode="contain" /> : <Feather name="package" size={30} color={palette.muted} />}
                </View>
                <View style={styles.productInfo}>
                  <Text weight="bold" numberOfLines={2} style={[styles.productName, { color: palette.text }]}>{item.name}</Text>
                  {Boolean(user) && <View style={styles.priceRow}>
                    <Text weight="bold" style={[styles.price, { color: palette.accent }]}>{formatMoney(current * scale)}</Text>
                    {promoted && <Text style={[styles.oldPrice, { color: palette.muted }]}>{formatMoney(original * scale)}</Text>}
                    {discount > 0 && <Text weight="semibold" style={[styles.discount, { color: palette.accent }]}>{discount}% {copy("off", "خصم")}</Text>}
                  </View>}
                  {!!basis && <Text style={[styles.unit, { color: palette.muted }]}>{basis}</Text>}
                </View>
              </View>
              <View style={styles.metadataRow}>
                <View style={[styles.statusBadge, { backgroundColor: item.isAvailable ? "rgba(21,128,61,0.08)" : "rgba(220,38,38,0.08)" }]}>
                  <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
                  <Text weight="medium" style={[styles.statusText, { color: statusColor }]}>{item.isAvailable ? copy("Available", "متاح") : copy("Unavailable", "غير متاح")}</Text>
                </View>
                {item.isPublic === false && <View style={[styles.statusBadge, { backgroundColor: palette.surface }]}><Feather name="eye-off" size={12} color={palette.muted} /><Text style={[styles.statusText, { color: palette.muted }]}>{copy("Unpublished", "غير منشور")}</Text></View>}
                {!!item.categories?.length && <Text numberOfLines={1} style={[styles.categories, { color: palette.muted }]}>{item.categories.map(value => value.name).join(" · ")}</Text>}
              </View>
              <View style={[styles.barcodeRow, {  }]}>
                <View style={styles.barcodeLabel}><Feather name="maximize" size={14} color={palette.muted} /><Text style={[styles.barcodeCaption, { color: palette.muted }]}>{copy("Barcode", "الباركود")}</Text></View>
                <Text selectable style={[styles.barcodeValue, { color: palette.text }]}>{item.originalBarcode || item.barcode || barcode}</Text>
              </View>
              
              {!customer && canRestock && <View style={[styles.actions, {  }]}>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${copy("Request restock", "طلب تزويد المخزون")} ${item.name}`} accessibilityState={{ disabled: !canRestock }} disabled={!canRestock}
                  onPress={() => { if (canRestock) setRestocking(item); }} activeOpacity={0.8}
                  style={[styles.restockButton, { backgroundColor: canRestock ? palette.accent : palette.surface }]}>
                  <Feather name="package" size={18} color={canRestock ? "#fff" : palette.muted} />
                  <Text weight="bold" style={[styles.actionText, { color: canRestock ? "#fff" : palette.muted }]}>{copy("Request restock", "طلب تزويد المخزون")}</Text>
                </TouchableOpacity>
                {canManage && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${copy("Edit", "تعديل")} ${item.name}`} onPress={() => setEditing(item)} activeOpacity={0.8} style={[styles.edit, { borderColor: palette.border, backgroundColor: palette.card }]}>
                  <Feather name="edit-2" size={18} color={palette.accent} />
                </TouchableOpacity>}
              </View>}
            </View>
          );
          return customer ? (
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => router.push(`/products/${item._id}`)}
            >
              {content}
            </TouchableOpacity>
          ) : (
            content
          );
        }}
      />
      {restocking && canRestock && (
        <RestockRequestModal
          product={restocking}
          branchId={branchId}
          onClose={() => setRestocking(null)}
        />
      )}
      <StaffCatalogEditor
        kind="products"
        branchId={branchId}
        entry={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          setPage(1);
          setItems([]);
          setRevision((value) => value + 1);
        }}
      />
    </>
  );
}
const styles = StyleSheet.create({
  content: { gap: 12, paddingBottom: 16 },
  card: { gap: 14, borderWidth: 1, borderRadius: 20, padding: 16 },
  productRow: { flexDirection:'row', alignItems: "center", gap: 14, justifyContent:'center' },
  imageFrame: { width: 130, height: 130, borderRadius: 16, alignItems: "center", justifyContent: "center", flexShrink: 0, borderWidth:1,overflow:'hidden' },
  image: { width: 130, height: 130 },
  productInfo: { flex: 1, minWidth: 0, gap: 6 },
  productName: { fontSize: 15, lineHeight: 23, textAlign:'center' },
  priceRow: { flexDirection: "row", alignItems: "center", justifyContent:'center', flexWrap: "wrap", gap: 6 },
  price: { fontSize: 19, lineHeight: 27 },
  oldPrice: { fontSize: 12, textDecorationLine: "line-through" },
  discount: { fontSize: 10, backgroundColor: "rgba(255,122,31,0.1)", paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6 },
  unit: { fontSize: 12, textAlign:'center',marginBottom:20 },
  metadataRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
  statusBadge: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8 },
  statusDot: { width: 5, height: 5, borderRadius: 3 },
  statusText: { fontSize: 11 },
  categories: { flex: 1, minWidth: 90, fontSize: 11, lineHeight: 18 },
  barcodeRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 9 },
  barcodeLabel: { flexDirection: "row", alignItems: "center", gap: 6 },
  barcodeCaption: { fontSize: 11 },
  barcodeValue: { fontSize: 12, letterSpacing: 1, writingDirection: "ltr", textAlign: "left", flexShrink: 1 },
  actions: { flexDirection: "row", alignItems: "center", gap: 10 },
  restockButton: { flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 11, paddingHorizontal: 12, borderRadius: 12 },
  actionText: { fontSize: 13, flexShrink: 1, textAlign: "center" },
  edit: { width: 44, height: 44, borderWidth: 1, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", gap: 12, paddingVertical: 24 },
});
