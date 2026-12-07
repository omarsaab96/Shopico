import StaffSearchResults from "./StaffSearchResults";
import { useFocusEffect, useRouter } from "expo-router";
import { BottomSheetModal, BottomSheetBackdrop, BottomSheetView } from "@gorhom/bottom-sheet";
import HomeHeader from "./HomeHeader";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Text from "./Text";
import api, { getBranchId, setBranchId as persistBranchId } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useTheme } from "../lib/theme";
import { useI18n } from "../lib/i18n";

type Branch = { _id: string; name: string };
type Category = { _id: string; name: string; imageUrl?: string };

export default function StaffDashboard() {
  const { user, refreshUser } = useAuth();
  useFocusEffect(useCallback(() => { void refreshUser().catch(() => {}); }, [refreshUser]));
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { palette } = useTheme();
  const { t, isRTL } = useI18n();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState("");
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [branchesLoading, setBranchesLoading] = useState(true);
  const [error, setError] = useState("");
  const [branchError, setBranchError] = useState(false);
  const [categoryError, setCategoryError] = useState(false);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [revision, setRevision] = useState(0);
  const canViewProducts = user?.role === "staff" && user?.permissions?.includes("products:view");
  const canViewCategories = user?.role === "staff" && user?.permissions?.includes("categories:view");
  const copy = (en: string, ar: string) => isRTL ? ar : en;
  const card = { backgroundColor: palette.card, borderColor: palette.border };
  const branchSheetRef = useRef<BottomSheetModal>(null);
  const renderBackdrop = useCallback((props: any) => <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} />, []);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    setBranchesLoading(true);
    setBranchError(false);
    api.get("/branches/me", { signal: controller.signal }).then(async res => {
      const assigned: Branch[] = res.data.data || [];
      const saved = await getBranchId();
      if (controller.signal.aborted) return;
      setBranches(assigned);
      setBranchId(current => assigned.some(branch => branch._id === current) ? current : assigned.find(branch => branch._id === saved)?._id || assigned[0]?._id || "");
    }).catch(() => { if (!controller.signal.aborted) setBranchError(true); })
      .finally(() => { if (!controller.signal.aborted) setBranchesLoading(false); });
    return () => controller.abort();
  }, [user?._id, revision]);

  useEffect(() => {
    setCategories([]);
    if (!branchId || !canViewCategories) { setCategoriesLoading(false); return; }
    const controller = new AbortController();
    setCategoryError(false);
    setCategoriesLoading(true);
    api.get("/categories/staff/catalog", { params: {}, headers: { "x-branch-id": branchId }, signal: controller.signal })
      .then(res => setCategories(res.data.data || []))
      .catch(() => { if (!controller.signal.aborted) setCategoryError(true); })
      .finally(() => { if (!controller.signal.aborted) setCategoriesLoading(false); });
    return () => controller.abort();
  }, [branchId, revision, canViewCategories]);

  useEffect(() => {
    if (!branchId || !canViewProducts) return;
    const controller = new AbortController();
    setLoading(true);
    setTotal(null);
    setError("");
    api.get("/products/summary", {
      headers: { "x-branch-id": branchId }, signal: controller.signal,
      params: {},
    }).then(res => {
      const data = res.data.data;
      setTotal(data.total);
    }).catch(() => { if (!controller.signal.aborted) setError(isRTL ? "تعذر تحميل المنتجات" : "Could not load products"); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [branchId, revision, canViewProducts, isRTL]);

  const refresh = () => { setRevision(value => value + 1); };

  return <View style={{ flex: 1, backgroundColor: palette.accent, paddingTop: insets.top + 15, direction: isRTL ? "rtl" : "ltr" }}>
    <View style={[styles.hero, { backgroundColor: palette.accent }]}>
    <HomeHeader branchId={branchId} style={{ height: 100 }}>
      <View style={styles.locationRow}>
        <View style={styles.identityRow}>
          <Feather name="user" size={18} color="#fff" />
          <View style={styles.locationText}>
            <Text style={[styles.locationLabel, { textAlign: isRTL ? "right" : "left" }]}>{t("hello")}</Text>
            <Text style={styles.locationValue} numberOfLines={1}>{user?.name}</Text>
          </View>
        </View>
        <TouchableOpacity onPress={() => branchSheetRef.current?.present()} accessibilityRole="button" accessibilityLabel={t("selectBranch")} style={styles.branchSelector}>
          <View style={styles.separator} />
          <Ionicons name="storefront-outline" size={18} color="#fff" />
          <View style={styles.locationText}>
            <Text style={[styles.locationLabel, { textAlign: isRTL ? "right" : "left" }]}>{t("fromBranch")}</Text>
            <Text style={styles.locationValue} numberOfLines={1}>{branches.find(branch => branch._id === branchId)?.name || t("selectBranch")}</Text>
          </View>
        </TouchableOpacity>
      </View>
    </HomeHeader>
    {(canViewProducts || canViewCategories) && branchId ? <>
      <View style={[styles.search, card]}>
        <Feather name="search" size={20} color={palette.muted} />
        <TextInput value={search} onChangeText={setSearch} placeholder={copy("Search products and categories", "\u0627\u0628\u062d\u062b \u0639\u0646 \u0645\u0646\u062a\u062c \u0623\u0648 \u0641\u0626\u0629")} placeholderTextColor={palette.muted} accessibilityLabel={copy("Search products and categories", "\u0627\u0628\u062d\u062b \u0639\u0646 \u0645\u0646\u062a\u062c \u0623\u0648 \u0641\u0626\u0629")} autoCorrect={false} style={{ flex: 1, color: palette.text, textAlign: isRTL ? "right" : "left", paddingVertical: 10 }} />
        {!!search && <TouchableOpacity onPress={() => setSearch("")} accessibilityLabel={copy("Clear search", "مسح البحث")}><Feather name="x" size={20} color={palette.muted} /></TouchableOpacity>}
      </View>
    </> : null}
    </View>
    {query && branchId ? <View style={[styles.catalog, { backgroundColor: palette.background }]}><StaffSearchResults branchId={branchId} query={query} /></View> : <ScrollView style={[styles.catalog, { backgroundColor: palette.background }]}
      contentContainerStyle={styles.dashboardContent}
      refreshControl={<RefreshControl refreshing={loading || branchesLoading || categoriesLoading} onRefresh={refresh} tintColor={palette.accent} />}>
      {(branchError || categoryError || !!error) && <TouchableOpacity onPress={refresh}>
        <Text style={{ color: palette.muted }}>{error || copy("Could not load counts", "\u062a\u0639\u0630\u0631 \u062a\u062d\u0645\u064a\u0644 \u0627\u0644\u0623\u0639\u062f\u0627\u062f")} - {t("retry")}</Text>
      </TouchableOpacity>}
      {!branchesLoading && !branchId && <Text style={{ color: palette.muted }}>{t("selectBranch")}</Text>}
      {!canViewProducts && !canViewCategories && <Text style={{ color: palette.muted }}>{copy("No catalog permissions assigned. Check with your manager.", "لم يتم تعيين أي صلاحيات للكتالوج. يرجى مراجعة مديرك.")}</Text>}
      <View style={styles.statsGrid}>
        {canViewCategories && <TouchableOpacity accessibilityRole="button" disabled={!branchId} onPress={() => router.push({ pathname: "/staff/[kind]", params: { kind: "categories", branchId, searchQuery: query } })} style={[styles.statCard, card]}>
          <View style={[styles.statIcon, { backgroundColor: "rgba(37,99,235,0.12)" }]}><Feather name="grid" size={20} color="#2563eb" /></View>
          <Text style={[styles.statValue, { color: palette.text }]}>{branchesLoading || categoriesLoading || !branchId || categoryError ? "-" : categories.length.toLocaleString()}</Text>
          <Text style={[styles.statLabel, { color: palette.muted }]}>{copy("Categories", "\u0627\u0644\u0641\u0626\u0627\u062a")}</Text>
        </TouchableOpacity>}
        {canViewProducts && <TouchableOpacity accessibilityRole="button" disabled={!branchId} onPress={() => router.push({ pathname: "/staff/[kind]", params: { kind: "products", branchId, searchQuery: query } })} style={[styles.statCard, card]}>
          <View style={[styles.statIcon, { backgroundColor: "rgba(255,122,31,0.12)" }]}><Feather name="package" size={20} color={palette.accent} /></View>
          <Text style={[styles.statValue, { color: palette.text }]}>{loading || total === null || !branchId || error ? "-" : total.toLocaleString()}</Text>
          <Text style={[styles.statLabel, { color: palette.muted }]}>{copy("Products", "\u0627\u0644\u0645\u0646\u062a\u062c\u0627\u062a")}</Text>
        </TouchableOpacity>}
      </View>
    </ScrollView>}
    <BottomSheetModal ref={branchSheetRef} enablePanDownToClose backdropComponent={renderBackdrop} backgroundStyle={{ backgroundColor: palette.card, borderRadius: 20 }}>
      <BottomSheetView style={{ paddingHorizontal: 16, paddingBottom: Math.max(insets.bottom, 16) }}>
        <Text style={{ paddingTop: 10, color: palette.text, fontSize: 18, fontWeight: "900", marginBottom: 10, textAlign: isRTL ? "right" : "left" }}>{t("fromBranch")}</Text>
        {branchesLoading ? <ActivityIndicator color={palette.accent} /> : branches.length === 0 ? <Text style={{ color: palette.muted }}>{t("noBranches")}</Text> : branches.map(branch => {
          const active = branch._id === branchId;
          return <TouchableOpacity key={branch._id} accessibilityRole="button" accessibilityState={{ selected: active }} activeOpacity={0.9}
            style={[styles.branchItem, { backgroundColor: active ? "rgba(249,115,22,0.14)" : palette.surface, borderColor: active ? palette.accent : palette.border }]}
            onPress={() => { setBranchId(branch._id); void persistBranchId(branch._id); branchSheetRef.current?.dismiss(); }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ color: palette.text, fontWeight: "900", flex: 1 }}>{branch.name}</Text>
              {active && <Feather name="check" size={18} color={palette.accent} />}
            </View>
          </TouchableOpacity>;
        })}
      </BottomSheetView>
    </BottomSheetModal>

  </View>;
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: 16, paddingBottom: 10 },
  catalog: { flex: 1, paddingHorizontal: 16, paddingTop: 16, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  locationRow: { flexDirection: "row", gap: 10 },
  identityRow: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1, minWidth: 0 },
  branchSelector: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1, minWidth: 0, paddingHorizontal: 10 },
  locationText: { flex: 1, gap: 2 },
  locationLabel: { color: "#fff", fontSize: 13, lineHeight: 16, fontWeight: "700" },
  locationValue: { color: "#fff", fontSize: 13, lineHeight: 16 },
  separator: { position: "absolute", height: 25, width: 1, backgroundColor: "#fff", top: 5, start: 0, opacity: 0.5 },
  notificationButton: { width: 24, height: 24, borderRadius: 22, borderWidth: 1, borderColor: "rgba(255,255,255,0.5)", backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center" },
  logo: { width: 90, height: 26, tintColor: "#fff" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  chips: { gap: 8, paddingBottom: 14 }, chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, borderWidth: 1 },
  search: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 0, borderRadius: 999, height: 48, paddingHorizontal: 14 },
  dashboardContent: { paddingBottom: 24, gap: 14 },
  branchItem: { borderRadius: 14, borderWidth: 1, padding: 12, marginBottom: 10 },
  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  statCard: { flexBasis: "47%", flexGrow: 1, minHeight: 150, borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  statIcon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  statValue: { fontSize: 24, fontWeight: "900", lineHeight: 30 },
  statLabel: { fontSize: 12, fontWeight: "800" },
});
