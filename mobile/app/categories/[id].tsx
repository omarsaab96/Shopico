import { useAuth } from "../../lib/auth";
import { TextInput } from "../../components/TextInput";
import FloatingCartBanner from "../../components/FloatingCartBanner";
import { quantityStep, formatQuantity, priceBasis, ProductUnit } from "../../lib/productUnits";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Keyboard,
  LayoutChangeEvent,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
  Platform
} from "react-native";
import AntDesign from "@expo/vector-icons/AntDesign";
import Feather from "@expo/vector-icons/Feather";
import FontAwesome from "@expo/vector-icons/FontAwesome";

import Screen from "../../components/Screen";
import Text from "../../components/Text";
import api from "../../lib/api";
import { useCart } from "../../lib/cart";
import { useCurrency } from "../../lib/currency";
import { useI18n } from "../../lib/i18n";
import { useTheme } from "../../lib/theme";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { translate } from "@shopify/react-native-skia";

type Category = {
  _id: string;
  name: string;
  description?: string;
  imageUrl?: string;
};

type Product = {
  unit?: ProductUnit;
  unitLabel?: string;
  _id: string;
  name: string;
  description?: string;
  price: number;
  promoPrice?: number;
  isPromoted?: boolean;
  images?: { url: string }[];
  variants?: { _id: string }[];
  useMarketValue:boolean;
  marketValue:number;
};

export default function CategoryDetail() {
  const { user } = useAuth();
  const router = useRouter();
  const [floatingCartHeight, setFloatingCartHeight] = useState(0);
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const insets = useSafeAreaInsets();

  const [products, setProducts] = useState<Product[]>([]);
  const [productTotal, setProductTotal] = useState(0);
  const [pageError, setPageError] = useState(false);
  const loadNextPage = useRef<() => void>(() => {});
  const [loadedProductQuery, setLoadedProductQuery] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeCategoryId, setActiveCategoryId] = useState(id);
  const [categoryName, setCategoryName] = useState("");
  const [productsLoading, setProductsLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [searching, setSearching] = useState(false);

  const { items, addItem, setQuantity } = useCart();
  const { palette, isDark } = useTheme();
  const { t, isRTL } = useI18n();
  const { selectedCurrency, formatMoney } = useCurrency();
  const categoryScrollRef = useRef<ScrollView>(null);
  const categoryPillLayouts = useRef<Record<string, { x: number; width: number }>>({});
  const [categoryBandWidth, setCategoryBandWidth] = useState(0);
  const tr = (en: string, ar: string) => isRTL ? ar : en;

  const scrollCategoryPillIntoView = useCallback((categoryId: string, animated = true) => {
    const frame = requestAnimationFrame(() => {
      const layout = categoryPillLayouts.current[categoryId];
      if (!layout || categoryBandWidth === 0) return;
      categoryScrollRef.current?.scrollTo({
        x: Math.max(0, layout.x + layout.width / 2 - categoryBandWidth / 2),
        animated,
      });
    });

    return () => cancelAnimationFrame(frame);
  }, [categoryBandWidth]);

  const styles = useMemo(() => createStyles(palette, isRTL, isDark, insets), [palette, isRTL, isDark, insets]);
  const fallbackLogo = isDark
    ? require("../../assets/shopico_logo.png")
    : require("../../assets/shopico_logo-black.png");

  useEffect(() => {
    setActiveCategoryId(id);
  }, [id]);

  useEffect(() => {
    api
      .get("/categories")
      .then((res) => setCategories(res.data.data || []))
      .catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    const activeCategory = categories.find((category) => category._id === activeCategoryId);
    setCategoryName(activeCategory?.name || name || "");
  }, [activeCategoryId, categories, name]);

  useEffect(() => {
    const handle = setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => clearTimeout(handle);
  }, [search]);

  useEffect(() => {
    let active = true;
    let loading = false;
    let nextPage = 1;
    let hasMore = true;

    setProducts([]);
    setProductTotal(0);
    setLoadedProductQuery(null);
    setPageError(false);

    const loadPage = async () => {
      if (!active || loading || !hasMore) return;
      loading = true;
      setProductsLoading(true);
      setSearching(nextPage === 1 && Boolean(debouncedSearch));
      setPageError(false);
      try {
        const res = await api.get("/products", { params: {
          category: activeCategoryId,
          ...(debouncedSearch ? { q: debouncedSearch } : {}),
          page: nextPage,
          limit: 100,
        } });
        if (!active) return;
        const data = res.data.data as { items: Product[]; total: number; hasMore: boolean };
        const firstPage = nextPage === 1;
        setProducts(previous => firstPage ? data.items : [
          ...previous,
          ...data.items.filter(item => !previous.some(existing => existing._id === item._id)),
        ]);
        setProductTotal(data.total);
        setLoadedProductQuery(`${activeCategoryId}:${debouncedSearch}`);
        hasMore = data.hasMore;
        nextPage += 1;
      } catch {
        if (active) setPageError(true);
      } finally {
        loading = false;
        if (active) {
          setSearching(false);
          setProductsLoading(false);
        }
      }
    };
    loadNextPage.current = () => { void loadPage(); };
    void loadPage();
    return () => { active = false; };
  }, [activeCategoryId, debouncedSearch]);

  useEffect(() => {
    return scrollCategoryPillIntoView(activeCategoryId);
  }, [activeCategoryId, categories.length, scrollCategoryPillIntoView]);

  const renderCategoryBand = () => {
    if (categories.length === 0) return null;

    return (
      <View style={{ marginHorizontal: -16 }}>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', marginBottom: 12, paddingHorizontal: 16 }}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tr("Back", "رجوع")}
            onPress={() => router.canGoBack() ? router.back() : router.replace("/home")}
            style={styles.iconButton}>
            <Feather name={isRTL ? "arrow-right" : "arrow-left"} size={21} color={palette.text} />
          </TouchableOpacity>

          <View style={styles.searchWrap}>
            <Feather name="search" size={18} color={palette.muted} style={styles.searchIcon} />
            <TextInput
              style={styles.searchInput}
              placeholder={t("searchProductsInCategory")}
              placeholderTextColor={palette.muted}
              value={search}
              onChangeText={setSearch}
            />

            {searching ? (
              <ActivityIndicator size="small" color={palette.accent} style={styles.searchRight} />
            ) : search.trim() ? (
              <TouchableOpacity
                style={styles.searchRight}
                onPress={() => {
                  setSearch("");
                  Keyboard.dismiss();
                }}
              >
                <AntDesign name="close" size={18} color={palette.text} />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        <View style={styles.categoryBand}>
          <ScrollView
            ref={categoryScrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.categoryPillRow}
            onLayout={(event) => setCategoryBandWidth(event.nativeEvent.layout.width)}
          >
            <View style={{ width: 8 }}></View>
            {categories.map((category) => {
              const active = category._id === activeCategoryId;
              return (
                <TouchableOpacity
                  key={category._id}
                  style={[styles.categoryPill, active && styles.categoryPillActive]}
                  activeOpacity={0.85}
                  onLayout={(event: LayoutChangeEvent) => {
                    categoryPillLayouts.current[category._id] = event.nativeEvent.layout;
                    if (category._id === activeCategoryId) {
                      scrollCategoryPillIntoView(category._id, false);
                    }
                  }}
                  onPress={() => {
                    if (!active) {
                      setActiveCategoryId(category._id);
                      setSearch("");
                    }
                  }}
                >
                  <Text
                    weight={active ? "black" : "bold"}
                    style={[styles.categoryPillText, active && styles.categoryPillTextActive]}
                    numberOfLines={1}
                  >
                    {category.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
            <View></View>
          </ScrollView>
        </View>
      </View>
    );
  };

  const renderProduct = ({ item }: { item: Product; index: number }) => {
    const hasVariants = Boolean(item.variants?.length);
    const existing = items.find((cartItem) => cartItem.productId === item._id && !cartItem.variantId);
    const effectivePrice = item.isPromoted && item.promoPrice !== undefined ? item.promoPrice : item.price;

    const addProduct = () => {
      if (hasVariants) {
        router.push(`/products/${item._id}`);
        return;
      }

      addItem({
        productId: item._id,
        name: item.name,
        price: effectivePrice,
        originalPrice: item.isPromoted && item.promoPrice !== undefined ? item.price : undefined,
        isPromoted: item.isPromoted && item.promoPrice !== undefined,
        image: item.images?.[0]?.url,
        unit: item.unit || "piece",
        unitLabel: item.unitLabel,
        quantity: quantityStep(item),
      });
    };

    return (
      <View style={styles.productGridItem}>
        <View style={styles.productCard}>
          <TouchableOpacity
            style={styles.productPressable}
            activeOpacity={0.8}
            onPress={() => router.push(`/products/${item._id}`)}
          >
            {user && item.isPromoted && item.promoPrice !== undefined && item.price > 0 ? (
              <View style={styles.promoRow}>
                <Text style={styles.promoBadge}>
                  {item.useMarketValue ? Math.round((1 - item.promoPrice / item.marketValue) * 100) : Math.round((1 - item.promoPrice / item.price) * 100)}% {t("off") ?? "off"}
                </Text>
              </View>
            ) : null}

            <View
              style={[
                styles.prodImgBox,
                !item.images?.[0]?.url && { backgroundColor: isDark ? "#333" : "#f0f0f0" },
              ]}
            >
              <Image
                source={item.images?.[0]?.url ? { uri: item.images[0].url } : fallbackLogo}
                style={[
                  styles.productImg,
                  !item.images?.[0]?.url && { tintColor: isDark ? "#444" : "#dedede" },
                ]}
              />

              {existing ? (
                <View style={styles.qtyRow}>
                  <TouchableOpacity
                    style={styles.qtyBtn}
                    onPress={() => setQuantity(existing.productId, existing.quantity - quantityStep(item), existing.variantId)}
                  >
                    {existing.quantity > 1 ? (
                      <AntDesign name="minus" size={20} color={palette.text} />
                    ) : (
                      <FontAwesome name="trash-o" size={20} color={palette.text} />
                    )}
                  </TouchableOpacity>

                  <Text style={styles.qtyVal}>{formatQuantity(existing.quantity, item, isRTL)}</Text>

                  <TouchableOpacity style={styles.qtyBtn} onPress={addProduct}>
                    <AntDesign name="plus" size={20} color={palette.text} />
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity style={styles.addBtn} onPress={addProduct}>
                  <AntDesign name="plus" size={20} color={palette.text} />
                </TouchableOpacity>
              )}
            </View>

            <View style={{ marginBottom: 4 }}>
              {Boolean(user) && <View style={[styles.priceRow]}>
                <Text style={[styles.productPrice, item.isPromoted && { color: palette.accent }]}>
                  {formatMoney(effectivePrice * quantityStep(item), selectedCurrency)}
                </Text>
                {item.isPromoted && item.promoPrice !== undefined &&
                  <Text style={styles.productOldPrice} numberOfLines={1}>
                    {item.useMarketValue ? formatMoney(item.marketValue * quantityStep(item), selectedCurrency) : formatMoney(item.price * quantityStep(item), selectedCurrency)}
                  </Text>}
              </View>}

              <Text style={styles.productName} numberOfLines={2}>
                {item.name}
              </Text>
            </View>

            <View style={[styles.priceRow]}>
              {priceBasis(item, isRTL) &&
                <Text style={{ borderWidth: 1, borderColor: isDark ? palette.border : "rgba(15, 23, 42, 0.08)", paddingVertical: Platform.OS == "ios" ? 2 : 0, paddingHorizontal: 4, borderRadius: 5, fontSize: 10 }}>
                  {priceBasis(item, isRTL)}
                </Text>
              }
            </View>



          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <Screen>
      <Text weight="black" style={styles.title}>{categoryName || t("products")}</Text>

      {renderCategoryBand()}

      <Text style={styles.itemCount} accessibilityLiveRegion="polite">
        {t("categoryItemCount")}: {loadedProductQuery === `${activeCategoryId}:${debouncedSearch}` && search.trim() === debouncedSearch ? productTotal : "…"}
      </Text>

      <View style={styles.contentWrap}>
        <FlatList
          data={products}
          key="category-products-grid"
          keyExtractor={(p) => p._id}
          numColumns={2}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.productListContent,
            floatingCartHeight > 0 && { paddingBottom: floatingCartHeight },
            !user && { paddingBottom: insets.bottom + 100 },
          ]}
          columnWrapperStyle={styles.productRow}
          // ListHeaderComponent={renderCategoryBand()}
          renderItem={renderProduct}
          onEndReached={() => { if (!pageError) loadNextPage.current(); }}
          onEndReachedThreshold={0.5}
          ListFooterComponent={pageError ? (
            <TouchableOpacity onPress={() => loadNextPage.current()} style={styles.productsLoader}>
              <Text style={styles.emptyText}>{tr("Could not load products. Tap to retry.", "تعذر تحميل المنتجات. اضغط لإعادة المحاولة.")}</Text>
            </TouchableOpacity>
          ) : productsLoading && products.length > 0 ? (
            <ActivityIndicator color={palette.accent} style={styles.productsLoader} />
          ) : null}
          ListEmptyComponent={
            pageError ? null : productsLoading ? (
              <View style={styles.productsLoader}>
                <ActivityIndicator size="large" color={palette.accent} />
              </View>
            ) : (
              <Text style={styles.emptyText}>{t("emptyProducts") ?? "No products found."}</Text>
            )
          }
        />

        <FloatingCartBanner bottom={insets.bottom + 10} onOccupiedHeightChange={setFloatingCartHeight} />
      </View>
    </Screen>
  );
}

const createStyles = (palette: any, isRTL: boolean, isDark: boolean, insets: any) => {
  const row = "row" as const;
  const align = isRTL ? ("right" as const) : ("left" as const);

  const cardShadow = {
    shadowColor: "#000",
    shadowOpacity: isDark ? 0.18 : 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: isDark ? 2 : 1,
  };

  const hairline = isDark ? palette.border : "rgba(15, 23, 42, 0.08)";

  return StyleSheet.create({
    title: {
      fontSize: 22,
      fontWeight: "900",
      color: palette.text,
      marginBottom: 4,
      textAlign: align,
      lineHeight: 28
    },
    itemCount: {
      color: palette.muted,
      fontSize: 13,
      textAlign: align,
      marginBottom: 12,
      fontWeight:700
    },
    iconButton: {
      width: 42,
      height: 42,
      borderRadius: 14,
      backgroundColor: palette.card,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: palette.border
    },

    searchWrap: {
      flex: 1,
      position: "relative",
      height: 48,
      borderRadius: 999,
      backgroundColor: palette.card,
      borderWidth: 1,
      borderColor: palette.border,
      justifyContent: "center",
      ...cardShadow,
    },
    searchIcon: {
      position: "absolute",
      left: 14,
      top: 14,
    },
    searchInput: {
      paddingHorizontal: 44,
      color: palette.text,
      textAlign: align,
      fontSize: 14,
      fontWeight: "600",
    },
    searchRight: {
      position: "absolute",
      right: 14,
      top: 14,
    },

    categoryBand: {
      marginBottom: 15,
      // paddingVertical: 10,
      // borderTopWidth: 1,
      // borderBottomWidth: 1,
      // borderColor: hairline,
    },
    categoryPillRow: {
      flexDirection: row,
      gap: 8,
      paddingRight: 2,
    },
    categoryPill: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: hairline,
      backgroundColor: palette.card,
    },
    categoryPillActive: {
      backgroundColor: isDark ? "transparent" : "#000",
      // backgroundColor: isDark ? "#2f2f2f" : "rgba(249,115,22,0.12)",
      borderColor: isDark ? "#2f2f2f" : "transparent",
    },
    categoryPillText: {
      color: palette.text,
      fontSize: 12,
      textAlign: "center",
      lineHeight: 16
    },
    categoryPillTextActive: {
      color: isDark ? palette.text : "#fff",
    },

    productListContent: {
      paddingBottom: 16,
    },
    contentWrap: {
      flex: 1,
      position: "relative",
    },
    productRow: {
      gap: 12,
      marginBottom: 12,
      justifyContent: "space-between",
    },
    productGridItem: {
      width: "48%",
    },
    productCard: {},
    productPressable: {
      gap: 0,
    },
    prodImgBox: {
      borderRadius: 16,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: hairline,
      marginBottom: 10,
      position: "relative",
      backgroundColor: '#fff'
    },
    productImg: {
      height: 150,
      aspectRatio: 1,
      resizeMode: "contain",
    },
    priceRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    productPrice: {
      color: isDark ? "#fff" : "#000",
      fontWeight: "900",
      fontSize: 18,
      lineHeight: 24,
    },
    productOldPrice: {
      color: palette.muted,
      fontWeight: "700",
      fontSize: 12,
      lineHeight: 12,
      textDecorationLine: "line-through",
    },
    promoRow: {
      flexDirection: row,
      justifyContent: "flex-start",
      position: "absolute",
      // marginTop: 4,
      zIndex: 1,
      elevation: 1,

    },
    promoBadge: {
      backgroundColor: palette.accent,
      color: "#fff",
      fontSize: 12,
      fontWeight: "800",
      paddingHorizontal: 8,
      paddingVertical: Platform.OS == "ios" ? 4 : 2,
      borderTopLeftRadius: isRTL ? 0 : 15,
      borderTopRightRadius: isRTL ? 15 : 0,
      borderBottomLeftRadius: isRTL ? 15 : 0,
      borderBottomRightRadius: isRTL ? 0 : 15
    },
    productName: {
      color: palette.text,
      fontWeight: isRTL ? "500" : "900",
      // textAlign: "left",
    },
    addBtn: {
      backgroundColor: isDark ? "#444" : "#fff",
      borderRadius: 15,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: hairline,
      position: "absolute",
      width: 30,
      height: 30,
      bottom: 10,
      right: 10,
      ...cardShadow,
    },
    qtyRow: {
      backgroundColor: isDark ? "#444" : "#fff",
      borderRadius: 15,
      alignItems: "center",
      justifyContent: "center",
      flexDirection: row,
      borderWidth: 1,
      borderColor: hairline,
      position: "absolute",
      height: 30,
      bottom: 10,
      right: 10,
      gap: 10,
      paddingHorizontal: 10,
      ...cardShadow,
    },
    qtyBtn: {
      alignItems: "center",
      justifyContent: "center",
    },
    qtyVal: {
      color: palette.text,
      fontSize: 16,
      lineHeight: isRTL ? 34 : 24,
      fontWeight: "900",
      minWidth: 44,
      textAlign: "center",
    },
    emptyText: {
      color: palette.muted,
      textAlign: align,
      marginTop: 16,
    },
    productsLoader: {
      paddingVertical: 40,
      alignItems: "center",
      justifyContent: "center",
    },

  });
};
