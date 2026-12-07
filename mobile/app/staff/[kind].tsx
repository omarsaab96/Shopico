import StaffCatalogEditor from "../../components/StaffCatalogEditor";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Image, StyleSheet, TextInput, TouchableOpacity, View } from "react-native";
import { useFocusEffect, Redirect, useLocalSearchParams, useRouter } from "expo-router";
import Feather from "@expo/vector-icons/Feather";
import Screen from "../../components/Screen";
import Text from "../../components/Text";
import { useAuth } from "../../lib/auth";
import { useTheme } from "../../lib/theme";
import { useI18n } from "../../lib/i18n";
import { useCurrency } from "../../lib/currency";
import { priceBasis, quantityStep, type ProductUnit } from "../../lib/productUnits";
import api from "../../lib/api";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Entry = {
  _id: string; name: string; description?: string; isFeatured?: boolean; imageUrl?: string; productCount?: number;
  images?: { url: string }[]; price?: number; promoPrice?: number; isPromoted?: boolean;
  isAvailable?: boolean; isPublic?: boolean; barcode?: string; originalBarcode?: string;
  unit?: ProductUnit; unitLabel?: string; categories?: { _id: string; name: string }[];
};
const LIMIT = 20;

export default function StaffCatalogScreen() {
  const { kind, branchId, category, categoryName, searchQuery, barcode } = useLocalSearchParams<{ kind: string; branchId: string; category?: string; categoryName?: string; searchQuery?: string; barcode?: string }>();
  const { user, loading: authLoading, refreshUser } = useAuth();
  useFocusEffect(useCallback(() => { void refreshUser().catch(() => { }); }, [refreshUser]));
  const router = useRouter();
  const { palette } = useTheme();
  const { isRTL, t } = useI18n();
  const { formatMoney } = useCurrency();
  const [search, setSearch] = useState(searchQuery || "");
  const [query, setQuery] = useState(searchQuery || "");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Entry[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const loadingMore = useRef(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const categories = kind === "categories";
  const canView = user?.role === "staff" && user?.permissions?.includes(`${kind}:view`);
  const canManage = canView && user?.permissions?.includes(`${kind}:manage`);
  const [editing, setEditing] = useState<Partial<Entry> & { name: string } | null>(null);
  const copy = (en: string, ar: string) => isRTL ? ar : en;
  const title = categories ? copy("Categories", "الفئات") : categoryName || copy("Products", "المنتجات");
  const criteria = `${kind}|${branchId}|${category || ""}|${query}|${barcode || ""}`;
  const [activeCriteria, setActiveCriteria] = useState(criteria);
  const insets = useSafeAreaInsets();


  if (activeCriteria !== criteria) {
    setActiveCriteria(criteria);
    setPage(1);
    setItems([]);
    setTotal(0);
    setHasMore(false);
    setLoading(true);
  }
  useEffect(() => { setSearch(searchQuery || ""); }, [searchQuery]);
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    if (!canView || !branchId || !["categories", "products"].includes(kind)) return;
    const controller = new AbortController();
    setLoading(true);
    loadingMore.current = true;
    setError(false);
    api.get(categories ? "/categories/staff/catalog" : "/products/staff/catalog", {
      signal: controller.signal, headers: { "x-branch-id": branchId },
      params: { barcode: barcode || undefined, page, limit: LIMIT, q: query || undefined, category: category || undefined, includeUnavailable: true },
    }).then(res => {
      if (controller.signal.aborted) return;
      const data = res.data.data;
      setItems(previous => page === 1 ? data.items : [...previous, ...data.items.filter((item: Entry) => !previous.some(existing => existing._id === item._id))]);
      setTotal(data.total);
      setHasMore(data.hasMore);
    })
      .catch(() => { if (!controller.signal.aborted) { setError(true); if (page === 1) setItems([]); } })
      .finally(() => { if (!controller.signal.aborted) { setLoading(false); loadingMore.current = false; } });
    return () => controller.abort();
  }, [canView, kind, categories, branchId, category, query, barcode, page, revision]);

  if (authLoading) return null;
  if (!user) return <Redirect href="/auth/login" />;
  if (user.role !== "staff" || !branchId || !["categories", "products"].includes(kind)) return <Redirect href="/(tabs)/store" />;
  if (!canView) return <Screen showBack><Text style={{ color: palette.text }}>{copy("You do not have permission to view this list.", "\u0644\u064a\u0633\u062a \u0644\u062f\u064a\u0643 \u0635\u0644\u0627\u062d\u064a\u0629 \u0644\u0639\u0631\u0636 \u0647\u0630\u0647 \u0627\u0644\u0642\u0627\u0626\u0645\u0629.")}</Text></Screen>;
  const card = { backgroundColor: palette.card, borderColor: palette.border };
  return <Screen>
    <View style={styles.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={copy("Back", "رجوع")} onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)/store")} style={[styles.back, card]}>
        <Feather name={isRTL ? "arrow-right" : "arrow-left"} size={21} color={palette.text} />
      </TouchableOpacity>
      <Text style={[styles.title, { color: palette.text }]}>{title}</Text>
    </View>
    <View style={[styles.search, card]}>
      <Feather name="search" size={18} color={palette.muted} />
      <TextInput value={search} onChangeText={setSearch} accessibilityLabel={copy("Search", "بحث")} placeholder={copy("Search by name", "ابحث بالاسم")} placeholderTextColor={palette.muted} autoCorrect={false} style={{ flex: 1, color: palette.text, textAlign: isRTL ? "right" : "left", paddingVertical: 12 }} />
      {!!search && <TouchableOpacity accessibilityLabel={copy("Clear search", "مسح البحث")} onPress={() => setSearch("")}><Feather name="x" size={18} color={palette.muted} /></TouchableOpacity>}
    </View>
    {!!barcode && <Text style={{ color: palette.muted, marginBottom: 8 }}>{copy("Barcode", "\u0627\u0644\u0628\u0627\u0631\u0643\u0648\u062f")}: {barcode}</Text>}
    <Text style={{ color: palette.muted, marginBottom: 12 }}>{loading && items.length === 0 ? t("loading") : `${total.toLocaleString()} ${title}`}</Text>
    {loading && items.length === 0 ?
      <View style={styles.center}>
        <ActivityIndicator color={palette.accent} /></View>
      :
      error && items.length === 0 ?
        <TouchableOpacity style={styles.center} onPress={() => setRevision(value => value + 1)}>
          <Text style={{ color: palette.text }}>
            {copy("Could not load this list. Tap to retry.", "تعذر تحميل القائمة. اضغط للمحاولة مجدداً.")}
          </Text>
        </TouchableOpacity>
        :
        <FlatList
          key={criteria}
          data={items}
          keyExtractor={item => item._id}
          contentContainerStyle={{ gap: 10, paddingBottom: insets.bottom + 20 }}
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (hasMore && !loading && !loadingMore.current && !error) {
              loadingMore.current = true;
              setPage(value => value + 1);
            }
          }}
          ListFooterComponent={<View style={{ paddingVertical: 16 }}>
            {loading && <ActivityIndicator color={palette.accent} />}
            {error && <TouchableOpacity onPress={() => setRevision(value => value + 1)}><Text style={{ color: palette.text }}>{copy("Could not load more. Tap to retry.", "\u062a\u0639\u0630\u0631 \u062a\u062d\u0645\u064a\u0644 \u0627\u0644\u0645\u0632\u064a\u062f. \u0627\u0636\u063a\u0637 \u0644\u0644\u0645\u062d\u0627\u0648\u0644\u0629 \u0645\u062c\u062f\u062f\u0627\u064b.")}</Text></TouchableOpacity>}
          </View>}
          ListEmptyComponent={<Text style={{ color: palette.muted }}>{copy("No results found", "لا توجد نتائج")}</Text>}
          renderItem={({ item }) => {
            const image = categories ? item.imageUrl : item.images?.[0]?.url;
            const content = <>
              {image ? <Image source={{ uri: image }} style={styles.image} resizeMode="contain" /> : <View style={[styles.image, styles.placeholder, { backgroundColor: palette.surface }]}><Feather name={categories ? "grid" : "package"} size={26} color={palette.muted} /></View>}
              <View style={{ flex: 1, gap: 5 }}>
                <Text style={{ color: palette.text, fontWeight: "700", lineHeight: 22 }}>{item.name}</Text>
                {categories ? <Text style={{ color: palette.muted }}>{(item.productCount || 0).toLocaleString()} {copy("products", "منتج")}</Text> : <>
                  <Text style={{ color: palette.accent, fontWeight: "800" }}>{formatMoney((item.isPromoted && item.promoPrice !== undefined ? item.promoPrice : item.price || 0) * quantityStep(item))} {priceBasis(item, isRTL) || item.unitLabel || ""}</Text>
                  {!!item.categories?.length && <Text style={{ color: palette.muted, fontSize: 12 }}>{item.categories.map(value => value.name).join(" · ")}</Text>}
                  <Text style={{ color: palette.muted, fontSize: 12 }}>{t(item.isAvailable ? "available" : "unavailable")}{item.isPublic === false ? ` · ${copy("Unpublished", "غير منشور")}` : ""}</Text>
                  {!!item.barcode && <Text style={{ color: palette.muted, fontSize: 11 }}>{copy("Code", "الرمز")}: {item.barcode}</Text>}
                  {!!item.originalBarcode && <Text style={{ color: palette.muted, fontSize: 11 }}>{copy("Barcode", "الباركود")}: {item.originalBarcode}</Text>}
                </>}
              </View>
              {canManage && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${copy("Edit", "\u062a\u0639\u062f\u064a\u0644")} ${item.name}`} onPress={(event) => { event.stopPropagation(); setEditing(item); }} style={[styles.editIcon, { backgroundColor: palette.surface }]}>
                <Feather name="edit-2" size={18} color={palette.accent} />
              </TouchableOpacity>}
              {categories && user.permissions?.includes("products:view") && <Feather name={isRTL ? "chevron-left" : "chevron-right"} size={18} color={palette.muted} />}
            </>;
            return <View style={{ gap: 6 }}>{categories ? <TouchableOpacity accessibilityRole="button" disabled={!user.permissions?.includes("products:view")} style={[styles.item, card]} onPress={() => router.push({ pathname: "/staff/[kind]", params: { kind: "products", branchId, category: item._id, categoryName: item.name } })}>{content}</TouchableOpacity> : <View style={[styles.item, card]}>{content}</View>}

            </View>;
          }} />}
    <StaffCatalogEditor kind={kind} branchId={branchId} entry={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setPage(1); setItems([]); setLoading(true); setRevision(value => value + 1); }} />
  </Screen>;
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", gap: 10, alignItems: "center", marginBottom: 14 },
  back: { width: 42, height: 42, borderRadius: 14, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, fontSize: 22, fontWeight: "800", lineHeight: 30 },
  search: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, marginBottom: 12 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  item: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 16, borderWidth: 1 },
  editIcon: { width: 40, height: 40, borderRadius: 12, alignSelf: "flex-start", alignItems: "center", justifyContent: "center" },
  image: { width: 72, height: 80, borderRadius: 10 }, placeholder: { alignItems: "center", justifyContent: "center" },
  pagination: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderTopWidth: 1, paddingVertical: 12 },
  pageButton: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 }, disabled: { opacity: 0.4 },
});
