import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, SectionList, StyleSheet, TouchableOpacity, View } from "react-native";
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

type Result = {
  _id: string; name: string; description?: string; imageUrl?: string; productCount?: number;
  price?: number; promoPrice?: number; isPromoted?: boolean; isAvailable?: boolean; isPublic?: boolean;
  barcode?: string; originalBarcode?: string; unit?: ProductUnit; unitLabel?: string;
  images?: { url: string; fileId?: string }[]; categories?: { _id: string; name: string }[];
};

function useResults(kind: string, enabled: boolean, branchId: string, query: string, revision: number) {
  const [items, setItems] = useState<Result[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const busy = useRef(false);
  const key = `${branchId}|${query}|${enabled}|${revision}`;
  const [activeKey, setActiveKey] = useState(key);
  if (key !== activeKey) {
    setActiveKey(key); setPage(1); setItems([]); setTotal(0); setHasMore(false); setLoading(true);
  }
  useEffect(() => {
    if (!enabled) { setLoading(false); return; }
    const controller = new AbortController();
    busy.current = true; setLoading(true); setError(false);
    api.get(`/${kind}/staff/catalog`, {
      signal: controller.signal, headers: { "x-branch-id": branchId },
      params: { q: query, page, limit: 20, includeUnavailable: true },
    }).then(res => {
      if (controller.signal.aborted) return;
      const data = res.data.data;
      setItems(previous => page === 1 ? data.items : [...previous, ...data.items.filter((item: Result) => !previous.some(value => value._id === item._id))]);
      setTotal(data.total); setHasMore(data.hasMore);
    }).catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) { setLoading(false); busy.current = false; } });
    return () => controller.abort();
  }, [kind, enabled, branchId, query, page, revision]);
  const more = () => {
    if (enabled && !busy.current && !loading && !error && hasMore) { busy.current = true; setPage(value => value + 1); }
  };
  return { items, total, loading, error, more };
}

export default function StaffSearchResults({ branchId, query }: { branchId: string; query: string }) {
  const { user } = useAuth();
  const { palette } = useTheme();
  const { isRTL } = useI18n();
  const { formatMoney } = useCurrency();
  const router = useRouter();
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState<{ kind: string; item: Result } | null>(null);
  const canCategories = user?.permissions?.includes("categories:view");
  const canProducts = user?.permissions?.includes("products:view");
  const categories = useResults("categories", !!canCategories, branchId, query, revision);
  const products = useResults("products", !!canProducts, branchId, query, revision);
  const copy = (en: string, ar: string) => isRTL ? ar : en;
  const sections = [
    ...(canCategories ? [{ kind: "categories", title: copy("Categories", "الفئات"), data: categories.items, state: categories }] : []),
    ...(canProducts ? [{ kind: "products", title: copy("Products", "المنتجات"), data: products.items, state: products }] : []),
  ];
  return <>
    <SectionList sections={sections} key={`${branchId}|${query}`} keyExtractor={(item, index) => `${item._id}-${index}`} keyboardShouldPersistTaps="handled" stickySectionHeadersEnabled={false}
      contentContainerStyle={{ paddingBottom: 24 }}
      onEndReachedThreshold={0.4} onEndReached={() => { categories.more(); products.more(); }}
      renderSectionHeader={({ section }) => <View style={styles.sectionHeader}>
        <Text style={{ color: palette.text, fontSize: 17, fontWeight: "800" }}>{section.title} {section.state.loading && !section.state.items.length ? "" : `(${section.state.total.toLocaleString()})`}</Text>
      </View>}
      renderSectionFooter={({ section }) => <View style={{ paddingVertical: 8 }}>
        {section.state.loading ? <ActivityIndicator color={palette.accent} /> : section.state.error ? <TouchableOpacity onPress={() => setRevision(value => value + 1)}><Text style={{ color: palette.muted }}>{copy("Could not load results. Tap to retry.", "تعذر تحميل النتائج. اضغط للمحاولة مجدداً.")}</Text></TouchableOpacity> : !section.data.length ? <Text style={{ color: palette.muted }}>{copy("No matches", "لا توجد نتائج")}</Text> : null}
      </View>}
      renderItem={({ item, section }) => {
        const category = section.kind === "categories";
        const image = category ? item.imageUrl : item.images?.[0]?.url;
        const canManage = user?.permissions?.includes(`${section.kind}:manage`);
        const body = <>
          {image ? <Image source={{ uri: image }} style={styles.image} resizeMode="contain" /> : <View style={[styles.image, styles.placeholder, { backgroundColor: palette.surface }]}><Feather name={category ? "grid" : "package"} size={24} color={palette.muted} /></View>}
          <View style={{ flex: 1, gap: 5 }}>
            <Text style={{ color: palette.text, fontWeight: "700", lineHeight: 22 }}>{item.name}</Text>
            {category ? <Text style={{ color: palette.muted }}>{item.productCount || 0} {copy("products", "منتج")}</Text> : <>
              <Text style={{ color: palette.accent, fontWeight: "800" }}>{formatMoney((item.isPromoted && item.promoPrice !== undefined ? item.promoPrice : item.price || 0) * quantityStep(item))} {priceBasis(item, isRTL) || item.unitLabel || ""}</Text>
              {!!item.barcode && <Text style={{ color: palette.muted, fontSize: 11 }}>{item.barcode}</Text>}
            </>}
          </View>
          {canManage && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${copy("Edit", "تعديل")} ${item.name}`} style={[styles.edit, { backgroundColor: palette.surface }]} onPress={event => { event.stopPropagation(); setEditing({ kind: section.kind, item }); }}><Feather name="edit-2" size={18} color={palette.accent} /></TouchableOpacity>}
        </>;
        const card = [styles.item, { backgroundColor: palette.card, borderColor: palette.border }];
        return category ? <TouchableOpacity accessibilityRole="button" disabled={!canProducts} style={card} onPress={() => router.push({ pathname: "/staff/[kind]", params: { kind: "products", branchId, category: item._id, categoryName: item.name } })}>{body}</TouchableOpacity> : <View style={card}>{body}</View>;
      }} />
    <StaffCatalogEditor kind={editing?.kind || "products"} branchId={branchId} entry={editing?.item || null} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setRevision(value => value + 1); }} />
  </>;
}
const styles = StyleSheet.create({
  sectionHeader: { paddingTop: 8, paddingBottom: 12 },
  item: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 16, padding: 12, marginBottom: 10 },
  image: { width: 64, height: 72, borderRadius: 10 }, placeholder: { alignItems: "center", justifyContent: "center" },
  edit: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", alignSelf: "flex-start" },
});
