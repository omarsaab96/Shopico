import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { TextInput } from "../components/TextInput";
import { BottomSheetModal } from "../components/BottomSheetModal";
import { quantityStep, formatQuantity, priceBasis, ProductUnit } from "../lib/productUnits";
import { outstandingDriverCash, type CashCurrency } from "../lib/driverCash";
import { useNotifications } from "../lib/notifications";
import { Link, useFocusEffect, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import Money from "../components/Money";
import ActiveOrderBanner from "../components/ActiveOrderBanner";
import ActiveDriverDeliveryBanner from "../components/ActiveDriverDeliveryBanner";
import type { OrderPreview } from "../lib/orderPreview";
import {
  FlatList,
  View,
  StyleSheet,
  Animated,
  Easing,
  Image,
  TouchableOpacity,
  ActivityIndicator,
  Keyboard,
  Platform,
  Modal,
  ScrollView,
  useWindowDimensions,
  Linking,
  Alert,
  AppState,
  DeviceEventEmitter,
} from "react-native";
import {
  BottomSheetBackdrop,
  BottomSheetFooter,
  BottomSheetView,
} from "@gorhom/bottom-sheet";
import FontAwesome from '@expo/vector-icons/FontAwesome';

import SupportButton from "../components/SupportButton";
import HomeBanners from "../components/HomeBanners";
import Screen from "../components/Screen";
import api, { getBranchId, getBranchLock, setBranchId, setBranchLock } from "../lib/api";
import * as Location from "expo-location";
import { useCart } from "../lib/cart";
import { useTheme } from "../lib/theme";
import { useI18n } from "../lib/i18n";
import Feather from "@expo/vector-icons/Feather";
import AntDesign from "@expo/vector-icons/AntDesign";
import { useAuth } from "../lib/auth";
import { Skeleton } from "../components/Skeleton";
import ProgressBar from "../components/ProgressBar";
import Entypo from '@expo/vector-icons/Entypo';
import Text from "../components/Text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from '@expo/vector-icons/Ionicons';
import LottieView from "lottie-react-native";
import { useCurrency } from "../lib/currency";

type Category = { _id: string; name: string; imageUrl?: string };
type Product = {
  unit?: ProductUnit;
  unitLabel?: string;
  _id: string;
  name: string;
  description: string;
  price: number;
  promoPrice?: number;
  isPromoted?: boolean;
  images: { url: string }[];
  variants?: { _id: string }[];
  marketValue: number;
  useMarketValue: boolean;
};
type SortOption = "relevance" | "priceAsc" | "priceDesc";
type SkeletonProduct = { _id: string; __skeleton: true };
type PriceFilter = "all" | "lt50" | "lt1000" | "gt1000";
type SavedAddress = { _id: string; address: string; label?: string; lat: number; lng: number; updatedAt?: string; createdAt?: string };
type Branch = { _id: string; name: string; address: string; lat: number; lng: number };
type Announcement = {
  _id: string;
  title?: string;
  description?: string;
  link?: string;
  image?: { url: string };
  startsAt?: string;
  endsAt?: string;
  isEnabled?: boolean;
};
type DriverDashboardOrder = OrderPreview & {
  paymentMethod?: string;
  paymentStatus?: string;
};

export default function Home() {
  const { unreadCount } = useNotifications();
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const lottieRef = useRef<LottieView>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [categoriesLoaded, setCategoriesLoaded] = useState(false);
  const [categoriesExpanded, setCategoriesExpanded] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const productRequestRef = useRef(0);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshSkeleton, setRefreshSkeleton] = useState(false);
  const [bannerRefreshKey, setBannerRefreshKey] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [sortOption, setSortOption] = useState<SortOption>("relevance");
  const [priceFilter, setPriceFilter] = useState<PriceFilter>("all");
  const [latestAddress, setLatestAddress] = useState<string | null>(null);
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [selectedAddress, setSelectedAddress] = useState<SavedAddress | null>(null);
  const [selectedBranch, setSelectedBranch] = useState<Branch | null>(null);
  const [addressLoading, setAddressLoading] = useState(false);
  const [addressesReady, setAddressesReady] = useState(false);
  const [branchLoading, setBranchLoading] = useState(false);
  const [savedBranchReady, setSavedBranchReady] = useState(false);
  const [branchRestoreError, setBranchRestoreError] = useState(false);
  const [addressesError, setAddressesError] = useState(false);
  const [locationFallback, setLocationFallback] = useState(false);
  const [branchLocked, setBranchLocked] = useState(false);
  const [branchLockReady, setBranchLockReady] = useState(false);
  const [showBranchPrompt, setShowBranchPrompt] = useState(false);
  const [branchOptions, setBranchOptions] = useState<Branch[]>([]);
  const [branchPromptLoading, setBranchPromptLoading] = useState(false);
  const [lottieKey, setLottieKey] = useState(0);
  const [settings, setSettings] = useState<any>();
  const [wallet, setWallet] = useState<any>();
  const [membershipLoading, setMembershipLoading] = useState(false);
  const [membershipError, setMembershipError] = useState(false);
  const [profile, setProfile] = useState<any>(user);
  const [page, setPage] = useState(1);
  const searchInputRef = useRef<TextInput>(null);
  const scrollY = useRef(new Animated.Value(0)).current;
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [showAnnouncements, setShowAnnouncements] = useState(false);
  const [promoIndex, setPromoIndex] = useState(0);
  const [promoViewportWidth, setPromoViewportWidth] = useState(0);
  const [driverOrders, setDriverOrders] = useState<DriverDashboardOrder[]>([]);
  const [driverDashboardLoading, setDriverDashboardLoading] = useState(false);
  const [driverCashError, setDriverCashError] = useState(false);

  const membershipLoadingRef = useRef(false);
  const addressLoadingRef = useRef(false);
  const sheetRef = useRef<BottomSheetModal>(null);
  const addressSheetRef = useRef<BottomSheetModal>(null);
  const branchSheetRef = useRef<BottomSheetModal>(null);
  const membershipSheetRef = useRef<BottomSheetModal>(null);

  const snapPoints = useMemo(() => ["80%"], []);
  const membershipSnapPoints = useMemo(() => ["45%"], []);
  const renderBackdrop = useCallback(
    (props: any) => <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} />,
    []
  );

  const { palette, isDark } = useTheme();
  const { items, addItem, setQuantity, clear } = useCart();
  const { t, isRTL } = useI18n();
  const {
    selectedCurrency,
    primaryCurrency,
    getWalletBalance,
    getCurrencySymbol,
    formatMoney,
    refreshCurrencies,
    getMembershipThresholds,
    getMembershipLevel,
  } = useCurrency();
  const isDriver = user?.role === "driver";
  const customerSetupChecking = Boolean(user && !isDriver && (!branchLockReady || !savedBranchReady || !addressesReady || addressLoading || branchLoading));
  const customerNeedsSetup = Boolean(
    user &&
    !isDriver &&
    !branchRestoreError &&
    !addressesError &&
    branchLockReady &&
    savedBranchReady &&
    addressesReady &&
    !addressLoading &&
    !branchLoading &&
    (!selectedBranch || addresses.length === 0)
  );

  const styles = useMemo(() => createStyles(palette, isRTL, isDark, insets), [palette, isRTL, isDark, insets]);
  const updateSelectedBranch = useCallback((branch?: Branch | null) => {
    setSelectedBranch((prev) => (prev?._id === branch?._id ? prev : branch ?? null));
  }, []);

  const filterCount = useMemo(
    () => (priceFilter !== "all" ? 1 : 0) + (sortOption !== "relevance" ? 1 : 0),
    [priceFilter, sortOption]
  );

  const fallbackLogo = isDark ? require("../assets/shopico_logo.png") : require("../assets/shopico_logo-black.png");
  const fallbackLogoCat = require("../assets/adaptive-icon.png");
  const promoWidth = Math.min(360, windowWidth - 32);
  const promoSlideWidth = promoViewportWidth || promoWidth - 30;
  const hasAnnouncements = announcements.length > 0;
  const featuredCategoryLimit = 8;
  const categoryImageSize = 60;
  const categoryGridColumns = 4;
  const categoryCardHeight = 100;
  const categoryGridRowGap = 14;
  const categoryGridHeight = useRef(new Animated.Value(categoryCardHeight * 2 + categoryGridRowGap)).current;
  const showFeaturedCategorySkeleton = categoriesLoading || refreshSkeleton || (!categoriesLoaded && Boolean(selectedBranch) && categories.length === 0);
  const getCategoryGridHeight = useCallback(
    (rows: number) => {
      if (rows <= 0) return 0;
      return rows * categoryCardHeight + (rows - 1) * categoryGridRowGap;
    },
    [categoryCardHeight, categoryGridRowGap]
  );

  useEffect(() => {
    const itemCount = showFeaturedCategorySkeleton ? featuredCategoryLimit : categories.length;
    const rowCount = Math.ceil(itemCount / categoryGridColumns);
    const visibleRows = categoriesExpanded ? rowCount : Math.min(2, rowCount);
    Animated.timing(categoryGridHeight, {
      toValue: getCategoryGridHeight(visibleRows),
      duration: 650,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [
    categories.length,
    categoriesExpanded,
    categoryGridHeight,
    getCategoryGridHeight,
    showFeaturedCategorySkeleton,
  ]);

  const successLottieRef = useRef<LottieView>(null);

  const customFooter = (props: any) => (
    <BottomSheetFooter {...props}>
      <View style={styles.sheetFooterWrap}>
        {(priceFilter !== "all" || sortOption !== "relevance") && (
          <TouchableOpacity
            style={[styles.sheetBtn, styles.sheetBtnGhost]}
            onPress={() => {
              setPriceFilter("all");
              setSortOption("relevance");
            }}
          >
            <Text style={[styles.sheetBtnText, styles.sheetBtnTextGhost]}>{t("clear") ?? "Reset"}</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity style={styles.sheetBtn} onPress={() => sheetRef.current?.dismiss()}>
          <Text style={styles.sheetBtnText}>{t("apply") ?? "Apply"}</Text>
        </TouchableOpacity>
      </View>
    </BottomSheetFooter>
  );

  const fetchMembershipMeta = useCallback(() => {
    if (!user || membershipLoadingRef.current) return;
    membershipLoadingRef.current = true;
    setMembershipLoading(true);
    setMembershipError(false);

    Promise.all([api.get("/wallet"), api.get("/settings")])
      .then(([walletRes, settingsRes]) => {
        setWallet(walletRes.data.data.wallet || { balance: 0 });
        setSettings(settingsRes.data.data);
      })
      .catch(() => setMembershipError(true))
      .finally(() => {
        membershipLoadingRef.current = false;
        setMembershipLoading(false);
      });
  }, [user]);

  useEffect(() => {
    setProfile(user);
    if (user) {
      api.get("/auth/me").then((res) => setProfile(res.data.data.user)).catch(() => { });
    }
  }, [user]);

  const loadSavedBranch = useCallback(async (signal?: AbortSignal) => {
    setBranchLoading(true);
    setBranchRestoreError(false);
    try {
      const [locked, currentId] = await Promise.all([getBranchLock(), getBranchId()]);
      if (signal?.aborted) return;
      setBranchLocked(locked);
      if (!currentId) {
        updateSelectedBranch(null);
        return;
      }
      const res = await api.get("/branches/public", { timeout: 15000, signal });
      const list: Branch[] = res.data.data || [];
      updateSelectedBranch(list.find(branch => branch._id === currentId) || null);
    } catch {
      if (!signal?.aborted) setBranchRestoreError(true);
    } finally {
      if (!signal?.aborted) {
        setBranchLoading(false);
        setBranchLockReady(true);
        setSavedBranchReady(true);
      }
    }
  }, [updateSelectedBranch]);

  // Read persisted setup again when returning from setup or address management.
  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    void loadSavedBranch(controller.signal);
    return () => controller.abort();
  }, [loadSavedBranch]));

  const thresholds = getMembershipThresholds(settings, selectedCurrency);
  const balance = getWalletBalance(wallet, selectedCurrency);
  const membershipLevel = getMembershipLevel(balance, thresholds);
  const graceUntil = profile?.membershipGraceUntil ? new Date(profile.membershipGraceUntil) : null;
  const inGrace = !!(graceUntil && graceUntil.getTime() > Date.now() && membershipLevel !== "None");

  const membershipTone = useMemo(() => {
    // “Card tone” for light mode (orange-first like the reference).
    // In dark mode we keep it calm and rely on palette colors.
    const tones: Record<string, { cardBg: string; accent: string; badgeBg: string; badgeText: string; ring: string }> = {
      None: { cardBg: "#f8fafc", accent: "#64748b", badgeBg: "#e2e8f0", badgeText: "#0f172a", ring: "#cbd5e1" },
      Silver: { cardBg: "#f7f7f7", accent: "#94a3b8", badgeBg: "#e2e8f0", badgeText: "#0f172a", ring: "#cbd5e1" },
      Gold: { cardBg: "#fff7ed", accent: "#ea9b2b", badgeBg: "#fef3c7", badgeText: "#92400e", ring: "#fcd34d" },
      Platinum: { cardBg: "#f4f4f5", accent: "#6b7280", badgeBg: "#e4e4e7", badgeText: "#27272a", ring: "#d4d4d8" },
      Diamond: { cardBg: "#f0f9ff", accent: "#0ea5e9", badgeBg: "#e0f2fe", badgeText: "#0c4a6e", ring: "#7dd3fc" },
    };

    const base = tones[membershipLevel] || tones.None;

    if (isDark) {
      return {
        cardBg: palette.card,
        accent: palette.accent,
        badgeBg: palette.surface,
        badgeText: palette.text,
        ring: palette.border,
      };
    }

    return base;
  }, [membershipLevel, isDark, palette]);

  const currentThreshold = useMemo(() => {
    const map: Record<string, number> = {
      Silver: thresholds.silver,
      Gold: thresholds.gold,
      Platinum: thresholds.platinum,
      Diamond: thresholds.diamond,
    };
    return map[membershipLevel] || 0;
  }, [membershipLevel, thresholds]);

  const graceDays = settings?.membershipGraceDays ?? 14;

  const { nextLabel, remaining, progress } = useMemo(() => {
    const levels = [
      { name: "None", min: 0 },
      { name: "Silver", min: thresholds.silver },
      { name: "Gold", min: thresholds.gold },
      { name: "Platinum", min: thresholds.platinum },
      { name: "Diamond", min: thresholds.diamond },
    ];
    const currentIdx = levels.findIndex((l) => l.name === membershipLevel);
    const next = levels[currentIdx + 1];
    if (!next) return { nextLabel: "Max", remaining: 0, progress: 1 };

    const remaining = Math.max(0, next.min - balance);
    const range = next.min - levels[currentIdx].min || 1;
    const progress = Math.min(1, (balance - levels[currentIdx].min) / range);
    return { nextLabel: next.name, remaining, progress };
  }, [balance, membershipLevel, thresholds]);

  const fetchProducts = useCallback(
    (nextPage = 1, append = false) => {
      const requestId = ++productRequestRef.current;
      if (!append) setLoadingMore(false);
      const params: Record<string, any> = { page: nextPage, limit: 20 };
      if (debouncedSearch) params.q = debouncedSearch;
      params.sort = sortOption;
      // API prices are stored in primary currency; bounds follow the displayed currency.
      const rate = Number(selectedCurrency?.exchangeRate || 1);
      const multiplier = rate > 0 ? rate : 1;
      if (priceFilter === "lt50") params.priceBelow = 50 * multiplier;
      if (priceFilter === "lt1000") params.priceBelow = 1000 * multiplier;
      if (priceFilter === "gt1000") params.priceAbove = 1000 * multiplier;

      if (append) {
        setLoadingMore(true);
      } else if (nextPage === 1 && debouncedSearch.length === 0) {
        setLoadingProducts(true);
      } else {
        setLoadingProducts(true);
      }

      return api
        .get("/products", { params })
        .then((res) => {
          if (requestId !== productRequestRef.current) return;
          const payload = res.data.data;
          const items = Array.isArray(payload) ? payload : payload?.items || [];
          const more = Array.isArray(payload) ? false : Boolean(payload?.hasMore);

          setProducts((prev) => (append ? [...prev, ...items] : items));
          setHasMore(more);
          setPage(nextPage);
        })
        .catch(() => {
          if (requestId !== productRequestRef.current) return;
          if (!append) setProducts([]);
          setHasMore(false);
        })
        .finally(() => {
          if (requestId !== productRequestRef.current) return;
          if (append) {
            setLoadingMore(false);
          } else if (nextPage === 1 && debouncedSearch.length === 0) {
            setLoadingProducts(false);
          } else {
            setLoadingProducts(false);
          }
        });
    },
    [debouncedSearch, sortOption, priceFilter, selectedCurrency?._id, selectedCurrency?.exchangeRate]
  );

  const loadLatestAddress = useCallback(() => {
    if (!user) {
      setAddressLoading(false);
      setAddressesReady(true);
      setLatestAddress(null);
      setAddresses([]);
      setSelectedAddress(null);
      setLocationFallback(false);
      setRefreshing(false);
      return;
    }
    if (addressLoadingRef.current) return;
    addressLoadingRef.current = true;
    setAddressLoading(true);
    setAddressesError(false);
    api
      .get("/addresses", { timeout: 15000 })
      .then((res) => {
        const list: SavedAddress[] = res.data.data || [];
        const sorted = [...list].sort(
          (a, b) => new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime()
        );
        setAddresses(sorted);
        setSelectedAddress((prev) => {
          if (sorted.length === 0) return null;
          if (!prev) return sorted[0];
          const match = sorted.find((address) => address._id === prev._id);
          return match ? prev : sorted[0];
        });
      })
      .catch(() => {
        setAddressesError(true);
      })
      .finally(() => {
        addressLoadingRef.current = false;
        setAddressLoading(false);
        setAddressesReady(true);
      });
  }, [user]);

  const fetchNearestBranch = useCallback(async (address: SavedAddress | null) => {
    if (branchLocked) return;
    if (!address) {
      return;
    }
    setLocationFallback(false);
    setBranchLoading(true);
    try {
      const res = await api.get("/branches/nearest", {
        params: { lat: address.lat, lng: address.lng },
      });
      const payload = res.data?.data;
      const branch = payload?.branch as Branch | undefined;
      updateSelectedBranch(branch || null);
      if (branch?._id) {
        await setBranchId(branch._id);
        await refreshCurrencies();
        await setBranchLock(true);
        setBranchLocked(true);
      } else {
        await setBranchId(null);
      }
    } catch {
      updateSelectedBranch(null);
      await setBranchId(null);
    } finally {
      setBranchLoading(false);
    }
  }, [branchLocked, updateSelectedBranch]);

  const fetchNearestByLocation = useCallback(async () => {
    setBranchLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setLocationFallback(false);
        setBranchLoading(false);
        setShowBranchPrompt(true);
        return;
      }
      const pos = await Location.getCurrentPositionAsync({});
      const res = await api.get("/branches/nearest", {
        params: { lat: pos.coords.latitude, lng: pos.coords.longitude },
      });
      const payload = res.data?.data;
      const branch = payload?.branch as Branch | undefined;
      updateSelectedBranch(branch || null);
      if (branch?._id) {
        await setBranchId(branch._id);
        await refreshCurrencies();
        await setBranchLock(true);
        setBranchLocked(true);
      } else {
        await setBranchId(null);
      }
    } catch {
      updateSelectedBranch(null);
      await setBranchId(null);
      setLocationFallback(false);
      setShowBranchPrompt(true);
    } finally {
      setBranchLoading(false);
    }
  }, [updateSelectedBranch]);

  const loadBranchOptions = useCallback(async () => {
    setBranchPromptLoading(true);
    try {
      const res = await api.get("/branches/public");
      setBranchOptions(res.data.data || []);
    } finally {
      setBranchPromptLoading(false);
    }
  }, []);

  const loadDriverDashboard = useCallback(async () => {
    if (!isDriver) {
      setDriverOrders([]);
      return;
    }

    setDriverDashboardLoading(true);
    try {
      const res = await api.get("/orders/driver");
      setDriverOrders(res.data.data || []);
      setDriverCashError(false);
    } catch {
      setDriverCashError(true);
    } finally {
      setDriverDashboardLoading(false);
    }
  }, [isDriver]);

  useEffect(() => {
    if (!isDriver) return;
    const notifications = DeviceEventEmitter.addListener("shopico:notification", () => { void loadDriverDashboard(); });
    const foreground = AppState.addEventListener("change", state => { if (state === "active") void loadDriverDashboard(); });
    const timer = setInterval(() => { if (AppState.currentState === "active") void loadDriverDashboard(); }, 30000);
    return () => { notifications.remove(); foreground.remove(); clearInterval(timer); };
  }, [isDriver, loadDriverDashboard]);

  const lastCategoriesBranchRef = useRef<string | null>(null);
  useEffect(() => {
    if (authLoading) return;
    if (!selectedBranch) {
      lastCategoriesBranchRef.current = null;
      setCategories([]);
      setCategoriesLoading(false);
      setCategoriesLoaded(false);
      return;
    }
    const branchKey = selectedBranch?._id || "default";
    if (lastCategoriesBranchRef.current === branchKey) return;
    lastCategoriesBranchRef.current = branchKey;
    setCategoriesLoading(true);
    setCategoriesLoaded(false);
    api
      .get("/categories")
      .then((res) => setCategories(res.data.data || []))
      .catch(() => setCategories([]))
      .finally(() => {
        setCategoriesLoading(false);
        setCategoriesLoaded(true);
      });
  }, [authLoading, selectedBranch?._id]);

  useEffect(() => {
    api
      .get("/announcements/active")
      .then((res) => {
        const list = res.data.data || [];
        setAnnouncements(list);
        setPromoIndex(0);
        if (list.length > 0) setShowAnnouncements(true);
      })
      .catch(() => setAnnouncements([]));
  }, []);

  const lastMembershipBranchRef = useRef<string | null>(null);
  useEffect(() => {
    if (!authLoading && user && selectedBranch) {
      if (lastMembershipBranchRef.current === selectedBranch._id) return;
      lastMembershipBranchRef.current = selectedBranch._id;
      fetchMembershipMeta();
    } else if (!user) {
      lastMembershipBranchRef.current = null;
      setWallet(undefined);
      setSettings(undefined);
    }
  }, [authLoading, user, selectedBranch?._id, fetchMembershipMeta]);

  useEffect(() => {
    const nextLatestAddress = selectedAddress?.label || selectedAddress?.address || null;
    setLatestAddress((prev) => (prev === nextLatestAddress ? prev : nextLatestAddress));
  }, [selectedAddress]);

  useEffect(() => {
    if (!user) return;
    if (!selectedAddress && locationFallback && !branchLocked) {
      fetchNearestByLocation();
    }
  }, [user, selectedAddress, locationFallback, fetchNearestByLocation, branchLocked]);

  useEffect(() => {
    if (showBranchPrompt) {
      loadBranchOptions();
    }
  }, [showBranchPrompt, loadBranchOptions]);

  useEffect(() => {
    if (!customerNeedsSetup) return;
    router.replace("/setup");
  }, [customerNeedsSetup, router]);


  // useEffect(() => {
  //   if (!addressSheetOpen) return;
  //   if (addresses.length > 0) return;
  //   setLottieKey((prev) => prev + 1);
  //   setTimeout(() => {
  //     lottieRef.current?.reset();
  //     lottieRef.current?.play();
  //   }, 0);
  // }, [addressSheetOpen, addresses.length]);

  useEffect(() => {
    if (user && !isDriver && (!branchLockReady || addressLoading || branchLoading)) return;
    if (user && !isDriver && (!selectedBranch || addresses.length === 0)) {
      setProducts([]);
      setHasMore(false);
      setLoadingProducts(false);
      setRefreshing(false);
      return;
    }
    if (user && locationFallback && !selectedBranch) return;
    fetchProducts(1, false);
  }, [
    debouncedSearch,
    fetchProducts,
    selectedBranch?._id,
    user,
    locationFallback,
    isDriver,
    branchLockReady,
    addressLoading,
    branchLoading,
    addresses.length,
  ]);

  useFocusEffect(
    useCallback(() => {
      loadLatestAddress();
      loadDriverDashboard();
    }, [loadLatestAddress, loadDriverDashboard])
  );

  const SEARCH_DEBOUNCE_MS = 600;

  useEffect(() => {
    const handle = setTimeout(() => setDebouncedSearch(search.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [search]);



  const hasQuery = debouncedSearch.length > 0;
  const searching = loadingProducts && hasQuery;
  // const heroTranslateY = scrollY.interpolate({
  //   inputRange: [0, 120],
  //   outputRange: [0, -16],
  //   extrapolate: "clamp",
  // });


  const driverDashboard = useMemo(() => {
    const deliveredOrders = driverOrders.filter((order) => order.status === "DELIVERED");
    const pendingOrders = driverOrders.filter((order) => ["PENDING", "PROCESSING", "SHIPPING"].includes(order.status));
    const cashCollected = outstandingDriverCash(driverOrders, primaryCurrency);

    return {
      deliveredCount: deliveredOrders.length,
      pendingCount: pendingOrders.length,
      cashCollected,
      ratingAverage: Number(profile?.ratingAverage ?? user?.ratingAverage ?? 0),
      ratingCount: Number(profile?.ratingCount ?? user?.ratingCount ?? 0),
    };
  }, [driverOrders, profile, user, primaryCurrency]);

  const skeletonProducts = useMemo<SkeletonProduct[]>(
    () => Array.from({ length: 6 }, (_, i) => ({ _id: `skeleton-${i}`, __skeleton: true })),
    []
  );

  const openSheet = () => sheetRef.current?.present();
  const openAddressSheet = () => {
    if (!user) return;
    if (addresses.length === 0 && !addressLoadingRef.current) {
      loadLatestAddress();
    }
    addressSheetRef.current?.present();
  };
  const openBranchSheet = () => {
    if (branchOptions.length == 0 && !branchPromptLoading) {
      loadBranchOptions();
    }

    branchSheetRef.current?.present();
  };
  const openMembershipSheet = () => {
    if (!user) return;
    membershipSheetRef.current?.present();
    if (!wallet || !settings) fetchMembershipMeta();
  };

  const handleLoadMore = () => {
    if (loadingMore || loadingProducts || !hasMore) return;
    fetchProducts(page + 1, true);
  };

  const renderTopBar = () => (
    <View style={styles.topBar}>
      <View style={styles.brandWrap}>
        <Image source={fallbackLogo} style={styles.brandLogo} />
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <TouchableOpacity style={[styles.iconBtn]} accessibilityLabel={t("pushNotifications")} onPress={() => router.push("/notifications")}>
          <Feather name="bell" size={16} color={"#fff"} />

          {unreadCount > 0 &&
            <View style={[{
              position: "absolute",
              top: -5,
              right: -6,
              backgroundColor: "#dc2626",
              borderRadius: 10,
              paddingHorizontal: 3,
              paddingVertical: 1,
              alignItems: "center",
              justifyContent: "center",
              flexDirection: "row",
            }]}>
              <Text weight="bold" style={{ color: "#fff", fontSize: 10, lineHeight: 12, flexShrink: 1 }}>
                {unreadCount > 99 ? "99+" : unreadCount}
              </Text>
            </View>
          }
        </TouchableOpacity>

        <SupportButton branchId={selectedBranch?._id} />
      </View>
    </View>
  );

  const renderWalletCard = () => {
    if (!user) return null;
    if (hasQuery) return null;

    if (membershipLoading) {
      return (
        <View style={[styles.walletCard, { backgroundColor: membershipTone.cardBg }]}>
          <View style={styles.walletRow}>
            <View style={styles.walletTextCol}>
              <Skeleton width={120} height={16} colorScheme={isDark ? "dark" : "light"} />
              <Skeleton width={180} height={26} colorScheme={isDark ? "dark" : "light"} />
              <Skeleton width={140} height={12} colorScheme={isDark ? "dark" : "light"} />
            </View>
          </View>
        </View>
      );
    }

    if (!selectedBranch) {
      return (
        <TouchableOpacity activeOpacity={0.92} style={[styles.walletCard, { backgroundColor: membershipTone.cardBg }]} onPress={openBranchSheet}>
          <Text style={styles.walletLabel}>{t("wallet") ?? "Wallet"}</Text>
          <Text style={styles.walletMiniLabel}>{t("selectBranchFirst") ?? "Select a branch first."}</Text>
        </TouchableOpacity>
      );
    }

    if (!settings) {
      return (
        <TouchableOpacity activeOpacity={0.92} style={[styles.walletCard, { backgroundColor: membershipTone.cardBg }]} onPress={fetchMembershipMeta}>
          <Text style={styles.walletLabel}>{t("wallet") ?? "Wallet"}</Text>
          <Text style={styles.walletMiniLabel}>{t("membershipLoadError") ?? "Could not load membership details."}</Text>
        </TouchableOpacity>
      );
    }

    if (membershipError) {
      return (
        <TouchableOpacity activeOpacity={0.92} style={[styles.walletCard, { backgroundColor: membershipTone.cardBg }]} onPress={fetchMembershipMeta}>
          <Text style={styles.walletLabel}>{t("wallet") ?? "Wallet"}</Text>
          <Text style={styles.walletMiniLabel}>{t("membershipLoadError") ?? "Could not load membership details."}</Text>
        </TouchableOpacity>
      );
    }


    return (
      <TouchableOpacity activeOpacity={0.92} style={[styles.walletCard, { backgroundColor: membershipTone.cardBg }]} onPress={openMembershipSheet}>
        {/* “soft glow” like the reference */}
        <View style={[styles.walletGlowA, { backgroundColor: membershipTone.accent }]} />
        <View style={[styles.walletGlowB, { backgroundColor: membershipTone.accent }]} />

        <View style={styles.walletRow}>
          <View style={styles.walletTextCol}>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                <Text style={styles.walletLabel}>{t("balance") ?? "Balance"}</Text>
                <Entypo name="info-with-circle" size={20} color={palette.muted} />
              </View>
              <View style={styles.walletBadgeRow}>
                <View style={[styles.levelPill, { backgroundColor: membershipTone.badgeBg, borderColor: membershipTone.ring }]}>
                  <Feather name="award" size={14} color={membershipTone.badgeText} />
                  <Text style={[styles.levelPillText, { color: membershipTone.badgeText }]}>
                    {membershipLevel === "None" ? (t("standard") ?? "Standard") : t(membershipLevel)}
                  </Text>
                </View>
              </View>
            </View>
            <Text style={styles.walletValue}>
              {balance.toLocaleString(undefined, { maximumFractionDigits: 2 })}
              <Text style={{ fontWeight: 400, fontSize: 14 }}> {getCurrencySymbol(selectedCurrency)}</Text>
            </Text>
          </View>
        </View>

        <View style={{ marginTop: 10 }}>
          <ProgressBar progress={progress} />

          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {remaining > 0 && <Text style={styles.walletMini}>
              <Text style={styles.walletMiniLabel}>{t("remainingToNext") ?? "Remaining"}</Text>
              <Text style={styles.walletMiniHint}>{t(nextLabel)}</Text>
            </Text>}
            <Text style={styles.walletMiniValue}>
              {remaining > 0 ? `${remaining.toLocaleString()} ${getCurrencySymbol(selectedCurrency)}` : (t("congrats") ?? "Top level")}
            </Text>
          </View>

          {inGrace && (
            <View style={[styles.graceBox, { borderColor: membershipTone.ring }]}>
              <Text style={styles.graceTitle}>{t("gracePeriodActive") ?? "Grace period active"}</Text>
              <Text style={styles.graceCopy}>
                {(t("graceKeepLevel") ?? "Keep your balance above")} {currentThreshold.toLocaleString()} {getCurrencySymbol(selectedCurrency)}
              </Text>
              <Text style={styles.graceCopy}>
                {(t("graceUntil") ?? "Grace until")}: {graceUntil?.toLocaleDateString()}
              </Text>
            </View>
          )}

        </View>
      </TouchableOpacity>
    );
  };

  const renderSearchAndFilters = () => (
    <View style={styles.searchRow}>
      <View style={styles.searchWrap}>
        <Feather name="search" size={18} color={palette.muted} style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder={t("searchProducts") ?? "Search products"}
          placeholderTextColor={palette.muted}
          value={search}
          ref={searchInputRef}
          onChangeText={(text) => {
            setSearch(text);
            searchInputRef.current?.focus();
          }}
          returnKeyType="search"
          onSubmitEditing={() => Keyboard.dismiss()}
        />
        {searching ? (
          <ActivityIndicator size="small" color={palette.accent} style={styles.searchRight} />
        ) : search.trim() ? (
          <TouchableOpacity
            style={styles.searchRight}
            onPress={() => {
              setSearch("");
            }}
          >
            <AntDesign name="close" size={18} color={palette.text} />
          </TouchableOpacity>
        ) : null}
      </View>

      <TouchableOpacity style={styles.filterBtn} onPress={openSheet} activeOpacity={0.9}>
        <Feather name="sliders" size={18} color={palette.accent} />
        {filterCount > 0 ? (
          <View style={styles.filterDot}>
            <Text style={styles.filterDotText}>{filterCount}</Text>
          </View>
        ) : null}
      </TouchableOpacity>
    </View>
  );

  const renderCategoriesGrid = () => {
    if (hasQuery) return null;
    if (!showFeaturedCategorySkeleton && categories.length == 0) return null;
    const categoryItems: Category[] = showFeaturedCategorySkeleton
      ? Array.from({ length: featuredCategoryLimit }, (_, i) => ({ _id: `skeleton-${i}`, name: "" }))
      : categories;
    const canToggleCategories = !showFeaturedCategorySkeleton && categories.length > featuredCategoryLimit;
    const toggleCategoriesExpanded = () => {
      setCategoriesExpanded((expanded) => !expanded);
    };

    return (
      <View style={{ gap: 10, marginBottom: 10 }}>
        <View style={styles.sectionHead}>
          <Text weight="black" style={styles.sectionTitle}>{t("featuredCategories") ?? "Featured categories"}</Text>

          {canToggleCategories ? (
            <TouchableOpacity style={styles.categoryViewAllBtn} onPress={toggleCategoriesExpanded} activeOpacity={0.85}>
              <Text style={styles.sectionAction}>
                {categoriesExpanded ? (t("showLess") ?? "Show less") : (t("viewAll") ?? "View all")}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <Animated.View style={[styles.catGridClip, { height: categoryGridHeight }]}>
          <View style={styles.catGrid}>
            {categoryItems.map((item) =>
              showFeaturedCategorySkeleton ? (
                <View key={item._id} style={styles.catCard} pointerEvents="none">
                  <View style={[styles.catImgBox, { width: categoryImageSize, height: categoryImageSize }]}>
                    <Skeleton width={categoryImageSize} height={categoryImageSize} colorScheme={isDark ? "dark" : "light"} />
                  </View>
                  <Skeleton width={60} height={10} colorScheme={isDark ? "dark" : "light"} />
                </View>
              ) : (
                <Link key={item._id} href={{ pathname: `/categories/${item._id}`, params: { name: item.name } }} asChild>
                  <TouchableOpacity style={styles.catCard} activeOpacity={0.8}>
                    <View style={[styles.catImgBox, { width: categoryImageSize, height: categoryImageSize }]}>
                      {/* soft ?frosted? look: blurred bg + icon-like image */}
                      {item.imageUrl ? (
                        <>
                          {/* <Image source={{ uri: item.imageUrl }} style={styles.catBg} blurRadius={18} /> */}
                          {/* <View style={styles.catOverlay} /> */}
                          <Image source={{ uri: item.imageUrl }} style={styles.catIcon} />
                        </>
                      ) : (
                        <>
                          <View style={[styles.catOverlay, { backgroundColor: isDark ? '#333' : '#f0f0f0' }]} />
                          <Image source={fallbackLogoCat} style={[styles.catIcon, { tintColor: isDark ? '#444' : '#dedede', objectFit: 'contain' }]} />
                        </>
                      )}
                    </View>
                    <View style={styles.catNameWrap}>
                      <Text
                        style={styles.catName}
                        numberOfLines={2}
                        ellipsizeMode="tail"
                        textBreakStrategy="simple"
                      >
                        {item.name}
                      </Text>
                    </View>
                  </TouchableOpacity>
                </Link>
              )
            )}
          </View>
        </Animated.View>
      </View>
    );
  };

  const renderOnGoingOrder = () => <ActiveOrderBanner branchId={selectedBranch?._id} />;

  const renderHeader = () => (
    <View style={[styles.headerWrap]}>
      {renderOnGoingOrder()}

      {renderCategoriesGrid()}

      {!hasQuery && <HomeBanners branchId={selectedBranch?._id} refreshing={refreshSkeleton} refreshKey={bannerRefreshKey} />}

      <Text weight="black" style={[styles.sectionTitle, { marginBottom: 10 }]}>
        {hasQuery ? `${t("products") ?? "Products"} (${products.length})` : (t("freshPicks") ?? "Fresh picks")}
      </Text>
    </View>
  );

  const renderHero = () => (
    <Animated.View
      style={[
        styles.heroBlock,
        {
          // borderWidth: 1,
          opacity: scrollY.interpolate({ inputRange: [0, 70, 120], outputRange: [1, 0.35, 0], extrapolate: "clamp" }),
          height: scrollY.interpolate({ inputRange: [0, 150], outputRange: [100, 0], extrapolate: "clamp" }),
          // marginBottom: scrollY.interpolate({ inputRange: [0, 1], outputRange: [0, 16] }),
          transform: [
            {
              translateY: scrollY.interpolate({ inputRange: [0, 150], outputRange: [0, -10], extrapolate: "clamp" }),
            },
          ],
        },
      ]}
    >
      {renderTopBar()}
      {/* {renderWalletCard()} */}
      <View style={styles.greetingWrap}>
        <View style={styles.greetingCol}>
          {/* <Text style={styles.helloText}>
            {user ? `${t("hello") ?? "Hello"}, ${user.name}` : (t("helloShopper") ?? "Hello shopper")}
          </Text> */}

          {user ? (
            <View style={styles.locationRow}>
              <TouchableOpacity onPress={openAddressSheet} activeOpacity={0.9} style={[styles.addressRow]}>
                <Feather name="map-pin" size={18} color={'white'} />

                <View style={styles.locationTextWrap}>
                  <Text style={styles.addressLabel} numberOfLines={1}>
                    {t("deliveryTo") ?? "Delivery to"}
                  </Text>

                  {addressLoading ? (
                    <Skeleton width={100} height={14} colorScheme={isDark ? "dark" : "light"} />
                  ) : latestAddress ? (
                    <Text style={[styles.addressValue]} numberOfLines={1}>
                      {latestAddress}
                      {/* <Entypo name="chevron-down" size={12} color="black" /> */}
                    </Text>
                  ) : (
                    <Text style={[styles.addressValue]} numberOfLines={1}>
                      {t("selectAddress") ?? "Select address"}
                      {/* <Entypo name="chevron-down" size={12} color="black" /> */}
                    </Text>
                  )}

                  {!isRTL && <View style={styles.locationSeperator}></View>}
                </View>
              </TouchableOpacity>

              <TouchableOpacity onPress={openBranchSheet} activeOpacity={0.9} style={[styles.branchRow]}>
                {isRTL && <View style={styles.branchSeperator}></View>}
                <Ionicons name="storefront-outline" size={18} color={'white'} />

                <View style={styles.locationTextWrap}>
                  <Text style={styles.addressLabel} numberOfLines={1}>
                    {t("fromBranch") ?? "From branch"}
                  </Text>
                  {branchLoading ? (
                    <Skeleton width={100} height={14} colorScheme={isDark ? "dark" : "light"} />
                  ) : selectedBranch ? (
                    <Text style={[styles.addressValue]} numberOfLines={1}>
                      {selectedBranch.name}
                      {/* <Entypo name="chevron-down" size={12} color="black" /> */}
                    </Text>
                  ) : (
                    <Text style={styles.addressValue} numberOfLines={1}>
                      {locationFallback
                        ? (t("usingLocation") ?? "Using current location")
                        : (t("selectBranch") ?? "Select branch")}
                    </Text>
                  )}
                </View>


              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.locationRow}>
              <TouchableOpacity
                onPress={() => router.push("/auth/login")}
                activeOpacity={0.9}
                style={styles.addressRow}
              >
                <Feather name="log-in" size={18} color={'white'} />
                <View style={styles.locationTextWrap}>
                  <Text style={styles.addressLabel} numberOfLines={1}>
                    {t("hello") ?? "Hello"}, {t("guest") ?? "Guest"}!
                  </Text>
                  <Text style={[styles.addressValue]} numberOfLines={1}>
                    {t("loginToLoadLocation") ?? "Login to load your location"}
                  </Text>
                  {!isRTL && <View style={styles.locationSeperator}></View>}
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={openBranchSheet}
                activeOpacity={0.9}
                style={styles.branchRow}
              >
                {isRTL && <View style={styles.branchSeperator}></View>}
                <Ionicons name="storefront-outline" size={18} color={'white'} />
                <View style={styles.locationTextWrap}>
                  <Text style={styles.addressLabel} numberOfLines={1}>
                    {t("fromBranch") ?? "From branch"}
                  </Text>
                  {branchLoading ? (
                    <Skeleton width={100} height={14} colorScheme={isDark ? "dark" : "light"} />
                  ) : selectedBranch ? (
                    <Text style={[styles.addressValue]} numberOfLines={1}>
                      {selectedBranch.name}
                    </Text>
                  ) : (
                    <Text style={styles.addressValue} numberOfLines={1}>
                      {t("selectBranch") ?? "Select branch"}
                    </Text>
                  )}
                </View>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    </Animated.View>
  );

  const renderDriverHero = () => (
    <Animated.View
      style={[
        styles.heroBlock,
        {
          // borderWidth: 1,
          opacity: scrollY.interpolate({ inputRange: [0, 70, 120], outputRange: [1, 0.35, 0], extrapolate: "clamp" }),
          height: scrollY.interpolate({ inputRange: [0, 150], outputRange: [100, 0], extrapolate: "clamp" }),
          // marginBottom: scrollY.interpolate({ inputRange: [0, 1], outputRange: [0, 16] }),
          transform: [
            {
              translateY: scrollY.interpolate({ inputRange: [0, 150], outputRange: [0, -10], extrapolate: "clamp" }),
            },
          ],
        },
      ]}
    >
      {renderTopBar()}
      {/* {renderWalletCard()} */}
      <View style={styles.greetingWrap}>
        <View style={styles.greetingCol}>
          {/* <Text style={styles.helloText}>
            {user ? `${t("hello") ?? "Hello"}, ${user.name}` : (t("helloShopper") ?? "Hello shopper")}
          </Text> */}

          {user ? (
            <View style={styles.locationRow}>
              <TouchableOpacity onPress={openBranchSheet} activeOpacity={0.9} style={[styles.branchRow]}>
                <Ionicons name="storefront-outline" size={18} color={'white'} />

                <View style={styles.locationTextWrap}>
                  <Text style={styles.addressLabel} numberOfLines={1}>
                    {t("fromBranch") ?? "From branch"}
                  </Text>
                  {branchLoading ? (
                    <Skeleton width={100} height={14} colorScheme={isDark ? "dark" : "light"} />
                  ) : selectedBranch ? (
                    <Text style={[styles.addressValue]} numberOfLines={1}>
                      {selectedBranch.name}
                      {/* <Entypo name="chevron-down" size={12} color="black" /> */}
                    </Text>
                  ) : (
                    <Text style={styles.addressValue} numberOfLines={1}>
                      {locationFallback
                        ? (t("usingLocation") ?? "Using current location")
                        : (t("selectBranch") ?? "Select branch")}
                    </Text>
                  )}
                </View>


              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              onPress={() => {
                router.push("/auth/login");
              }}
              activeOpacity={0.9}
              style={styles.addressRow}
            >
              <Feather name="log-in" size={14} color={palette.muted} />
              <Text style={styles.addressValue} numberOfLines={1}>
                {t("loginToLoadLocation") ?? "Login to load your location"} · {t("login") ?? "Login"}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </Animated.View>
  );

  const renderDriverStatCard = (
    label: string,
    value: string,
    icon: keyof typeof Feather.glyphMap,
    tone: string,
    sublabel?: string
  ) => (
    <View style={styles.driverStatCard}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 }}>
        <View style={[styles.driverStatIcon, { backgroundColor: `${tone}1A` }]}>
          <Feather name={icon} size={20} color={tone} />
        </View>
        <Text style={[styles.driverStatLabel, { color: tone, flex: 1, paddingRight: isRTL ? 0 : 20, paddingLeft: isRTL ? 20 : 0 }]}>{label}</Text>
      </View>
      <Text style={styles.driverStatValue}>
        {value}
      </Text>
      {sublabel ? <Text style={styles.driverStatSub}>{sublabel}</Text> : null}
    </View>
  );

  const currentDriverDelivery = driverOrders.find(order => order.status === "SHIPPING" && order.driverStartedAt);

  const renderDriverDashboard = () => (
    <ScrollView
      style={styles.driverDashboardScroll}
      contentContainerStyle={styles.driverDashboardContent}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.driverDashboardHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.driverDashboardTitle}>
            {user?.name ? `${t("hello") ?? "Hello"}, ${user.name}` : t("driver") ?? "Driver"}
          </Text>
          <Text style={styles.driverDashboardSubtitle}>
            {t("driverDashboardSubtitle") ?? "Delivery overview"}
          </Text>
        </View>
        <TouchableOpacity style={styles.driverRefreshBtn} onPress={loadDriverDashboard} disabled={driverDashboardLoading}>
          {driverDashboardLoading ? (
            <ActivityIndicator size="small" color={palette.accent} />
          ) : (
            <Feather name="refresh-cw" size={18} color={palette.accent} />
          )}
        </TouchableOpacity>
      </View>

      {currentDriverDelivery && (
        <View style={styles.currentDeliverySection}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <MaterialIcons name="delivery-dining" size={20} color={isDark ? "#c4b5fd" : "#4f46e5"} />
            <Text weight="black" style={{ color: isDark ? "#c4b5fd" : "#4f46e5", fontSize: 14, lineHeight: 20 }}>{t("driverCurrentlyDelivering")}</Text>
          </View>
          <ActiveDriverDeliveryBanner order={currentDriverDelivery} embedded />
        </View>
      )}

      <View style={styles.driverStatsGrid}>
        {renderDriverStatCard(
          t("deliveredOrders") ?? "Delivered",
          driverDashboard.deliveredCount.toLocaleString(),
          "check-circle",
          "#16a34a"
        )}
        {renderDriverStatCard(
          t("pendingOrders") ?? "Pending",
          driverDashboard.pendingCount.toLocaleString(),
          "clock",
          "#2563eb"
        )}
        {renderDriverStatCard(
          `${t("driverRating") ?? "Rating"}`,
          driverDashboard.ratingCount > 0 ? driverDashboard.ratingAverage.toFixed(1) + ` (${driverDashboard.ratingCount})` : "-",
          "star",
          "#f59e0b",
          // driverDashboard.ratingCount > 0 ? ` ${t("ratings") ?? "ratings"}` : t("noRatingsYet") ?? "No ratings yet"
        )}
        {renderDriverStatCard(
          t("cashHeld"),
          driverCashError ? "?" : driverDashboard.cashCollected.length ? driverDashboard.cashCollected.map(entry => `${entry.amount.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${entry.currency ? (isRTL ? entry.currency.symbol.ar || entry.currency.symbol.en : entry.currency.symbol.en) : ""}`).join("\n") : formatMoney(0),
          "dollar-sign",
          palette.accent,
          driverCashError ? t("cashRefreshError") : undefined
        )}
      </View>
    </ScrollView>
  );

  return (
    <>
      <Modal visible={showAnnouncements && hasAnnouncements} transparent animationType="fade">
        <View style={styles.promoBackdrop}>
          <View style={[styles.promoSheet, { width: promoWidth }]}>
            <View style={styles.promoHeader}>
              <Text style={styles.promoTitle}>{t("announcements") ?? "Announcements"}</Text>
              <TouchableOpacity onPress={() => setShowAnnouncements(false)} style={styles.promoClose}>
                <Text style={styles.promoCloseText}>{t("close") ?? "Close"}</Text>
              </TouchableOpacity>
            </View>
            <ScrollView
              horizontal
              pagingEnabled
              style={styles.promoViewport}
              onLayout={(event) => setPromoViewportWidth(event.nativeEvent.layout.width)}
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={(e) => {
                const nextIndex = Math.round(e.nativeEvent.contentOffset.x / promoSlideWidth);
                setPromoIndex(nextIndex);
              }}
            >
              {announcements.map((announcement) => (
                <View key={announcement._id} style={[styles.promoSlide, { width: promoSlideWidth }]}>
                  <View style={styles.promoImageWrap}>
                    {announcement.image?.url ? (
                      <Image source={{ uri: announcement.image.url }} style={styles.promoImage} />
                    ) : (
                      <Image source={fallbackLogo} style={styles.promoFallback} />
                    )}
                  </View>

                  <View style={styles.promoContent}>
                    {announcement.title ? <Text style={styles.promoHeadline}>{announcement.title}</Text> : null}
                    {announcement.description ? <Text style={styles.promoCopy}>{announcement.description}</Text> : null}
                  </View>

                  {announcement.link ? (
                    <TouchableOpacity
                      style={styles.promoLinkBtn}
                      onPress={() => {
                        if (announcement.link && /^\/(products|categories)\/[a-f0-9]{24}$/i.test(announcement.link)) {
                          setShowAnnouncements(false);
                          router.push(announcement.link as `/products/${string}` | `/categories/${string}`);
                        } else if (announcement.link && /^https?:\/\//i.test(announcement.link)) {
                          void Linking.openURL(announcement.link).catch(() => { });
                        }
                      }}
                    >
                      <Text style={styles.promoLinkText}>{t("view") ?? "View"}</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ))}
            </ScrollView>
            {announcements.length > 1 ? (
              <View style={styles.promoDots}>
                {announcements.map((announcement, idx) => (
                  <View key={announcement._id} style={[styles.promoDot, idx === promoIndex && styles.promoDotActive]} />
                ))}
              </View>
            ) : null}
          </View>
        </View>
      </Modal>

      <View style={[styles.safe]} >
        {!isDriver ? (
          branchRestoreError || addressesError ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 16 }}>
              <Text style={{ color: palette.text, textAlign: "center" }}>{isRTL ? "\u062a\u0639\u0630\u0631 \u062a\u062d\u0645\u064a\u0644 \u0627\u0644\u0635\u0641\u062d\u0629" : "Could not load the home page"}</Text>
              <TouchableOpacity accessibilityRole="button" onPress={() => { void loadSavedBranch(); loadLatestAddress(); }} style={{ padding: 12 }}>
                <Text style={{ color: palette.accent }}>{(isRTL ? "\u062d\u0627\u0648\u0644 \u0645\u062c\u062f\u062f\u0627\u064b" : "Try again")}</Text>
              </TouchableOpacity>
            </View>
          ) : customerNeedsSetup || (customerSetupChecking && (!selectedBranch || addresses.length === 0)) ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <ActivityIndicator size="large" color={palette.accent} />
            </View>
          ) : (
            <View style={styles.container}>

              <View style={styles.stickyHeroWrap}>
                {renderHero()}

                <View style={styles.stickySearchWrap}>
                  {renderSearchAndFilters()}
                </View>
              </View>

              <View style={{ flex: 1, borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: palette.background, borderWidth: 1, borderColor: palette.background }}>

                <FlatList<Product | SkeletonProduct>
                  data={(refreshSkeleton || (loadingProducts && products.length === 0)) ? skeletonProducts : products}
                  numColumns={2}
                  showsVerticalScrollIndicator={false}
                  showsHorizontalScrollIndicator={false}
                  decelerationRate="fast"
                  keyboardShouldPersistTaps="handled"
                  keyExtractor={(p, idx) => `${p._id}-${idx}`}
                  contentContainerStyle={{ paddingVertical: 16, paddingHorizontal: 16 }}
                  columnWrapperStyle={styles.productRow}
                  ListHeaderComponent={renderHeader()}
                  onScroll={Animated.event(
                    [{ nativeEvent: { contentOffset: { y: scrollY } } }],
                    { useNativeDriver: false }
                  )}
                  scrollEventThrottle={16}
                  refreshing={false}
                  onRefresh={async () => {
                    setRefreshSkeleton(true);
                    setBannerRefreshKey(key => key + 1);
                    setRefreshing(true);
                    fetchMembershipMeta();
                    setCategoriesLoading(true);
                    try {
                      await Promise.all([
                        fetchProducts(1, false),
                        api
                          .get("/categories")
                          .then((res) => setCategories(res.data.data || []))
                          .catch(() => setCategories([])),
                      ]);
                    } finally {
                      setCategoriesLoading(false);
                      setRefreshing(false);
                      setRefreshSkeleton(false);
                    }
                  }}
                  onEndReached={handleLoadMore}
                  onEndReachedThreshold={0.4}
                  renderItem={({ item, index }) => {
                    if ("__skeleton" in item) {
                      return (
                        <View style={{ width: "48%" }}>
                          <View style={styles.productCard}>
                            <View style={styles.prodImgBox}>
                              <Skeleton width={300} height={120} colorScheme={isDark ? "dark" : "light"} />
                            </View>
                            <View style={{ paddingHorizontal: 8, paddingVertical: 10, gap: 6 }}>
                              <Skeleton width={120} height={12} colorScheme={isDark ? "dark" : "light"} />
                              <Skeleton width={80} height={12} colorScheme={isDark ? "dark" : "light"} />
                            </View>
                          </View>
                        </View>
                      );
                    }
                    const isLeft = index % 2 === 0;

                    return (
                      <View
                        style={{
                          width: "48%",
                        }}
                      >
                        <View style={styles.productCard}>
                          <Link href={`/products/${item._id}`} asChild>
                            <TouchableOpacity
                              style={styles.productPressable}
                              activeOpacity={0.8}
                            >
                              {item.isPromoted && item.promoPrice !== undefined && item.price > 0 ? (
                                <Text style={styles.promoBadge}>
                                  {Math.round((1 - item.promoPrice / (item.useMarketValue ? item.marketValue : item.price)) * 100)}% {t("off") ?? "off"}
                                </Text>
                              ) : null}

                              <View style={[
                                styles.prodImgBox,
                                !item.images?.[0]?.url && {
                                  backgroundColor: isDark ? '#333' : '#f0f0f0',
                                }
                              ]}>
                                <Image
                                  source={
                                    item.images?.[0]?.url
                                      ? { uri: item.images?.[0]?.url }
                                      : fallbackLogo
                                  }
                                  style={[
                                    styles.productImg,
                                    !item.images?.[0]?.url && { tintColor: isDark ? '#444' : '#dedede' },
                                  ]}
                                />

                                {(() => {
                                  const hasVariants = Boolean(item.variants?.length);
                                  const existing = items.find(
                                    (i) => i.productId === item._id && !i.variantId
                                  );

                                  if (existing) {
                                    return (
                                      <View style={styles.qtyRow}>
                                        <TouchableOpacity
                                          style={styles.qtyBtn}
                                          onPress={() =>
                                            setQuantity(existing.productId, existing.quantity - quantityStep(item), existing.variantId)
                                          }
                                        >
                                          {existing.quantity > quantityStep(item) ?
                                            <AntDesign name="minus" size={20} color={palette.text} />
                                            :
                                            <FontAwesome name="trash-o" size={20} color={palette.text} />
                                          }
                                        </TouchableOpacity>

                                        <Text style={styles.qtyVal}>{formatQuantity(existing.quantity, item, isRTL)}</Text>

                                        <TouchableOpacity
                                          style={styles.qtyBtn}
                                          onPress={() =>
                                            hasVariants ? router.push(`/products/${item._id}`) : addItem({
                                              productId: item._id,
                                              name: item.name,
                                              price: item.isPromoted && item.promoPrice !== undefined ? item.promoPrice : item.price,
                                              originalPrice: item.isPromoted && item.promoPrice !== undefined ? item.price : undefined,
                                              isPromoted: item.isPromoted && item.promoPrice !== undefined,
                                              image: item.images?.[0]?.url,
                                              unit: item.unit || "piece",
                                              unitLabel: item.unitLabel,
                                              quantity: quantityStep(item),
                                            })
                                          }
                                        >
                                          <AntDesign name="plus" size={20} color={palette.text} />
                                        </TouchableOpacity>
                                      </View>
                                    );
                                  }

                                  return (
                                    <TouchableOpacity
                                      style={styles.addBtn}
                                      onPress={() =>
                                        hasVariants ? router.push(`/products/${item._id}`) : addItem({
                                          productId: item._id,
                                          name: item.name,
                                          price: item.isPromoted && item.promoPrice !== undefined ? item.promoPrice : item.price,
                                          originalPrice: item.isPromoted && item.promoPrice !== undefined ? item.price : undefined,
                                          isPromoted: item.isPromoted && item.promoPrice !== undefined,
                                          image: item.images?.[0]?.url,
                                          unit: item.unit || "piece",
                                          unitLabel: item.unitLabel,
                                          quantity: quantityStep(item),
                                        })
                                      }
                                    >
                                      <AntDesign name="plus" size={20} color={palette.text} />
                                    </TouchableOpacity>
                                  );
                                })()}
                              </View>

                              <View style={styles.priceRow}>
                                <Money style={[
                                  styles.productPrice,
                                  item.isPromoted && { color: palette.accent }
                                ]}
                                  amount={(item.isPromoted && item.promoPrice !== undefined ? item.promoPrice : item.price) * quantityStep(item)}
                                  currency={selectedCurrency}
                                />

                                {item.isPromoted && item.promoPrice !== undefined &&
                                  <Money style={styles.productOldPrice} amount={item.useMarketValue ? item.marketValue * quantityStep(item) : item.price * quantityStep(item)} currency={selectedCurrency} />
                                }
                              </View>

                              <Text style={styles.productName} numberOfLines={2}>
                                {item.name}
                              </Text>

                              <View style={[styles.priceRow]}>
                                {priceBasis(item, isRTL) &&
                                  <Text style={{ borderWidth: 1, borderColor: isDark ? palette.border : "rgba(15, 23, 42, 0.08)", paddingVertical: Platform.OS == "ios" ? 2 : 0, paddingHorizontal: 4, borderRadius: 5, fontSize: 10 }}>
                                    {priceBasis(item, isRTL)}
                                  </Text>
                                }
                              </View>

                              {/* <Text style={styles.productDesc} numberOfLines={2}>
                                {item.description ? item.description : '-'}
                              </Text> */}
                            </TouchableOpacity>
                          </Link>
                        </View>
                      </View>
                    );
                  }}
                  ListFooterComponent={
                    <View style={{ paddingBottom: 0 }}>
                      {loadingMore ? (
                        <View style={{ paddingVertical: 10 }}>
                          <ActivityIndicator color={palette.accent} />
                        </View>
                      ) : null}
                      {!loadingProducts && hasQuery && products.length === 0 ? <Text style={styles.emptyText}>{t("emptyProducts") ?? "No products found."}</Text> : null}
                    </View>
                  }
                  ListEmptyComponent={() => (
                    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 40 }}>
                      {/* <LottieView
                        ref={successLottieRef}
                        loop={false}
                        style={{ width: 200, height: 200 }}
                        source={require("../assets/orderSuccess.json")}
                        onAnimationLoaded={() => {
                          successLottieRef.current?.play(0, 145);
                        }}
                        onAnimationFinish={() => {
                          successLottieRef.current?.play(145, 145);
                        }}
                      /> */}

                      <View style={styles.emptyBox}>
                        <LottieView
                          autoPlay
                          loop
                          style={{ width: 80, height: 80 }}
                          source={require("../assets/noorders.json")}
                        />
                        <Text style={styles.emptyTitle}>{t("noProducts") ?? "No products to show"}</Text>
                        <Text style={[styles.emptyText, { marginTop: 0 }]}>
                          {t("checkLater") ?? "Check again in a bit."}
                        </Text>
                      </View>
                    </View>
                  )}
                />
              </View>

              {/* Filters */}
              <BottomSheetModal
                ref={sheetRef}
                snapPoints={snapPoints}
                enablePanDownToClose
                backdropComponent={renderBackdrop}
                footerComponent={customFooter}
                backgroundStyle={{ backgroundColor: palette.card, borderRadius: 20 }}
                handleIndicatorStyle={{ backgroundColor: palette.muted }}
              >
                <BottomSheetView style={styles.sheetContainer}>
                  <View style={styles.sheetContent}>
                    <Text style={styles.sheetTitle}>{t("filters") ?? "Filters & Sort"}</Text>

                    <Text style={styles.sheetLabel}>{t("sortBy") ?? "Sort by"}</Text>
                    <View style={styles.sheetPills}>
                      {[
                        { id: "relevance", label: t("relevance") ?? "Newest first" },
                        { id: "priceAsc", label: t("priceLowHigh") ?? "Price: Low to High" },
                        { id: "priceDesc", label: t("priceHighLow") ?? "Price: High to Low" },
                      ].map((opt) => (
                        <TouchableOpacity
                          key={opt.id}
                          style={[styles.pill, sortOption === opt.id && styles.pillActive]}
                          onPress={() => setSortOption(opt.id as SortOption)}
                          activeOpacity={0.9}
                        >
                          <Text style={[styles.pillText, sortOption === opt.id && styles.pillTextActive]}>{opt.label}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>

                    <Text style={styles.sheetLabel}>{t("price")} ({getCurrencySymbol(selectedCurrency)})</Text>
                    <View style={styles.sheetPills}>
                      {[
                        { id: "all", label: t("all") ?? "All" },
                        { id: "lt50", label: t("under50") },
                        { id: "lt1000", label: t("under1000") },
                        { id: "gt1000", label: t("over1000") },
                      ].map((opt) => (
                        <TouchableOpacity
                          key={opt.id}
                          style={[styles.pill, priceFilter === opt.id && styles.pillActive]}
                          onPress={() => setPriceFilter(opt.id as PriceFilter)}
                          activeOpacity={0.9}
                        >
                          <Text style={[styles.pillText, priceFilter === opt.id && styles.pillTextActive]}>{opt.label}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                </BottomSheetView>
              </BottomSheetModal>

              {/* Addresses */}
              <BottomSheetModal
                ref={addressSheetRef}
                enablePanDownToClose
                backdropComponent={renderBackdrop}
                backgroundStyle={{ backgroundColor: palette.card, borderRadius: 20 }}
              >
                <BottomSheetView style={[styles.sheetContainer, { paddingBottom: 0 }]}>
                  {addressLoading ? (
                    <View style={{ paddingTop: 20, gap: 12 }}>
                      <Text style={styles.sheetTitle}>{t("deliveryTo") ?? "Delivery to"}</Text>
                      {Array.from({ length: 3 }).map((_, index) => (
                        <View key={`address-skeleton-${index}`} style={styles.addressItem}>
                          <Skeleton width={140} height={16} colorScheme={isDark ? "dark" : "light"} />
                          <Skeleton width={Math.max(100, windowWidth - 64)} height={14} colorScheme={isDark ? "dark" : "light"} />
                        </View>
                      ))}
                    </View>
                  ) : addresses.length === 0 ? (
                    <View style={{ alignItems: "center", paddingTop: 20 }}>
                      <LottieView
                        key={`address-lottie-${lottieKey}`}
                        ref={lottieRef}
                        autoPlay
                        loop
                        renderMode="SOFTWARE"
                        style={{ width: 100, height: 100 }}
                        source={require("../assets/address.json")}
                      />
                      <Text style={[styles.sheetText, { fontWeight: '400', marginVertical: 20 }]}>{t("noAddresses") ?? "No addresses saved yet."}</Text>
                      <View style={styles.sheetFooterWrap}>
                        <TouchableOpacity style={styles.sheetBtn} onPress={() => router.push("/addresses")} activeOpacity={0.9}>
                          <Text style={styles.sheetBtnText}>{t("Add") ?? "Add"}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : (
                    <>
                      <Text style={styles.sheetTitle}>{t("deliveryTo") ?? "Delivery to"}</Text>
                      {addresses.map((addr) => (
                        <TouchableOpacity
                          key={addr._id}
                          style={[styles.addressItem, selectedAddress?._id === addr._id && styles.addressItemActive]}
                          onPress={() => {
                            setSelectedAddress((prev) => (prev?._id === addr._id ? prev : addr));
                            addressSheetRef.current?.dismiss();
                          }}
                          activeOpacity={0.9}
                        >
                          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                            <Text style={styles.addressTitle}>{addr.label || (t("address") ?? "Address")}</Text>
                            {selectedAddress?._id === addr._id ? <Feather name="check" size={18} color={palette.accent} /> : null}
                          </View>
                          <Text style={styles.sheetText}>{addr.address}</Text>
                        </TouchableOpacity>
                      ))}
                    </>
                  )}
                </BottomSheetView>
              </BottomSheetModal>

              {/* Branch prompt */}
              <Modal visible={showBranchPrompt} transparent animationType="fade">
                <View style={styles.branchPromptBackdrop}>
                  <View style={styles.branchPromptCard}>
                    <Text style={styles.branchPromptTitle}>{t("selectBranch") ?? "Select branch"}</Text>
                    <Text style={styles.branchPromptCopy}>
                      {t("selectBranchCopy") ?? "No saved address or location access. Please choose a branch to browse products."}
                    </Text>
                    {branchPromptLoading ? (
                      <View style={{ paddingVertical: 12 }}>
                        <ActivityIndicator color={palette.accent} />
                      </View>
                    ) : (
                      <ScrollView style={{ maxHeight: 260 }}>
                        {branchOptions.map((branch) => (
                          <TouchableOpacity
                            key={branch._id}
                            style={styles.branchOption}
                            onPress={async () => {
                              updateSelectedBranch(branch);
                              await setBranchId(branch._id);
                              await refreshCurrencies();
                              await setBranchLock(true);
                              setBranchLocked(true);
                              setShowBranchPrompt(false);
                            }}
                            activeOpacity={0.9}
                          >
                            <Text style={styles.branchOptionTitle}>{branch.name}</Text>
                            <Text style={styles.branchOptionSub}>{branch.address}</Text>
                          </TouchableOpacity>
                        ))}
                      </ScrollView>
                    )}
                  </View>
                </View>
              </Modal>

              {/* Branches */}
              <BottomSheetModal
                ref={branchSheetRef}
                enablePanDownToClose
                backdropComponent={renderBackdrop}
                backgroundStyle={{ backgroundColor: palette.card, borderRadius: 20 }}
              >
                <BottomSheetView style={[styles.sheetContainer, { paddingBottom: 0 }]}>
                  <Text style={styles.sheetTitle}>{t("fromBranch") ?? "From branch"}</Text>
                  {items.length > 0 && (
                    <Text style={styles.sheetText}>
                      {t("branchChangeNote") ?? "Changing branch will clear your cart."}
                    </Text>
                  )}
                  {branchPromptLoading ? (
                    <View style={{ paddingVertical: 12 }}>
                      <ActivityIndicator color={palette.accent} />
                    </View>
                  ) : branchOptions.length === 0 ? (
                    <Text style={styles.sheetText}>
                      {t("noBranches") ?? "No branches available."}
                    </Text>
                  ) : (
                    branchOptions.map((branch) => {
                      const active = selectedBranch?._id === branch._id;
                      return (
                        <TouchableOpacity
                          key={branch._id}
                          style={[styles.addressItem, active && styles.addressItemActive]}
                          onPress={async () => {
                            if (active) {
                              branchSheetRef.current?.dismiss();
                              return;
                            }
                            const proceed = async () => {
                              if (items.length > 0) {
                                clear();
                              }
                              updateSelectedBranch(branch);
                              await setBranchId(branch._id);
                              await refreshCurrencies();
                              await setBranchLock(true);
                              setBranchLocked(true);
                              branchSheetRef.current?.dismiss();
                            };
                            if (items.length > 0) {
                              Alert.alert(
                                t("confirmBranchChange") ?? "Change branch?",
                                t("branchChangeConfirm") ?? "Changing branch will clear your cart. Continue?",
                                [
                                  { text: t("cancel") ?? "Cancel", style: "cancel" },
                                  { text: t("confirm") ?? "Confirm", style: "destructive", onPress: proceed },
                                ]
                              );
                              return;
                            }
                            proceed();
                          }}
                          activeOpacity={0.9}
                        >
                          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                            <Text style={styles.addressTitle}>{branch.name}</Text>
                            {active ? <Feather name="check" size={18} color={palette.accent} /> : null}
                          </View>
                          {/* <Text style={styles.sheetText}>{branch.address}</Text> */}
                        </TouchableOpacity>
                      );
                    })
                  )}

                  {/* <TouchableOpacity style={styles.closeBtn} onPress={() => branchSheetRef.current?.dismiss()} activeOpacity={0.9}>
                <Text style={styles.closeBtnText}>{t("close") ?? "Close"}</Text>
              </TouchableOpacity> */}
                </BottomSheetView>
              </BottomSheetModal>

              {/* Membership */}
              {/* <BottomSheetModal
            ref={membershipSheetRef}
            snapPoints={membershipSnapPoints}
            enablePanDownToClose
            backdropComponent={renderBackdrop}
            backgroundStyle={{ backgroundColor: palette.card, borderRadius: 20 }}
            handleIndicatorStyle={{ backgroundColor: palette.muted }}
          >
            <BottomSheetView style={styles.sheetContainer}>
              <Text style={styles.sheetTitle}>{t("membership") ?? "Membership"}</Text>

              {membershipLoading ? (
                <View style={{ paddingVertical: 10 }}>
                  <ActivityIndicator color={palette.accent} />
                </View>
              ) : membershipError ? (
                <Text style={styles.sheetText}>{t("membershipLoadError") ?? "Could not load membership details."}</Text>
              ) : (
                <View style={{ gap: 12 }}>
                  <View style={styles.kvRow}>
                    <Text style={styles.kvLabel}>{t("level") ?? "Level"}</Text>
                    <Text style={styles.kvValue}>{membershipLevel === "None" ? (t("standard") ?? "Standard") : t(membershipLevel)}</Text>
                  </View>

                  <View style={styles.kvRow}>
                    <Text style={styles.kvLabel}>{t("balance") ?? "Balance"}</Text>
                    <Text style={styles.kvValue}>{balance.toLocaleString()} SYP</Text>
                  </View>

                  {remaining > 0 && <View style={styles.kvRow}>
                    <View style={[styles.kvRow, { justifyContent: 'flex-start', gap: 0 }]}>
                      <Text style={styles.kvLabel}>{t("remainingToNext") ?? "Remaining"}</Text>
                      <Text style={styles.kvValue}>{t(nextLabel)}</Text>
                    </View>
                    <Text style={styles.kvValue}>
                      {remaining > 0 ? `${remaining.toLocaleString()} SYP` : (t("congrats") ?? "At top level")}
                    </Text>
                  </View>}
                  {remaining > 0 && <ProgressBar progress={progress} />}

                  <View style={styles.kvRow}>
                    <Text style={styles.kvLabel}>{t("graceDays") ?? "Grace days"}</Text>
                    <Text style={styles.kvValue}>{graceDays}</Text>
                  </View>

                  {inGrace && (
                    <View style={[styles.graceBox, { borderColor: membershipTone.ring }]}>
                      <Text style={styles.graceTitle}>{t("gracePeriodActive") ?? "Grace period active"}</Text>
                      <Text style={styles.graceCopy}>
                        {(t("graceKeepLevel") ?? "Keep your balance above")} {currentThreshold.toLocaleString()} SYP
                      </Text>
                      <Text style={[styles.graceCopy, { color: palette.muted }]}>
                        {(t("graceUntil") ?? "Grace until")}: {graceUntil?.toLocaleDateString()}
                      </Text>
                    </View>
                  )}
                </View>
              )}
            </BottomSheetView>
          </BottomSheetModal> */}
            </View>
          )
        ) : (
          <View style={styles.container}>
            <View style={styles.stickyHeroWrap}>
              {renderDriverHero()}
            </View>

            <View style={styles.driverDashboardPanel}>
              {renderDriverDashboard()}
            </View>
          </View>
        )}
      </View>
    </>
  );
}

const createStyles = (palette: any, isRTL: boolean, isDark: boolean, insets: any) => {
  const row = "row" as const;
  const align = isRTL ? ("right" as const) : ("left" as const);

  // “soft card” shadows (keeps iOS + Android reasonable)
  const cardShadow = {
    shadowColor: "#000",
    shadowOpacity: isDark ? 0.18 : 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: isDark ? 2 : 1,
  };

  const hairline = isDark ? palette.border : "rgba(15, 23, 42, 0.08)";

  return StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: palette.background,
      writingDirection: isRTL ? "rtl" : "ltr",
      direction: isRTL ? "rtl" : "ltr",
      // borderWidth:6
    },
    container: {
      flex: 1,
      paddingTop: insets.top + 15,
      // paddingHorizontal: 16,
      // paddingTop: 16,
      writingDirection: isRTL ? "rtl" : "ltr",
      direction: isRTL ? "rtl" : "ltr",
      backgroundColor: palette.accent,
    },
    emptyBox: {
      alignItems: "center",
      gap: 8,
      flex: 1,
      justifyContent: "center",
    },
    emptyTitle: { color: palette.text, fontSize: 18, fontWeight: "800" },
    browseBtn: {
      backgroundColor: palette.accent,
      paddingVertical: 10,
      paddingHorizontal: 16,
      borderRadius: 10,
      marginTop: 4,
    },
    browseBtnText: { color: "#fff", fontWeight: "700" },

    headerWrap: {
      // paddingTop: 10,
      // paddingHorizontal: 16,
      gap: 12,
    },
    heroBlock: {
      gap: 10,
    },
    locationRow: {
      flexDirection: "row",
      gap: 10,
    },
    stickyHeroWrap: {
      backgroundColor: palette.accent,
      // zIndex: 1,
      // marginHorizontal: -16,
      paddingHorizontal: 16,
      paddingBottom: 10,
      // gap: 10,
      // borderWidth: 1
    },
    stickySearchWrap: {
      backgroundColor: palette.accent,
      // borderBottomWidth: 1,
      // borderBottomColor: hairline,
      // borderWidth: 1
    },
    driverDashboardPanel: {
      flex: 1,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      backgroundColor: palette.background,
      borderWidth: 1,
      borderColor: palette.background,
      overflow: "hidden",
    },
    driverDashboardScroll: {
      flex: 1,
    },
    currentDeliverySection: {
      width: "100%",
      marginTop: 12,
      marginBottom: 4,
      padding: 14,
      gap: 8,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: "#4f46e5",
      backgroundColor: isDark ? "#242239" : "#f0edff",
    },
    driverDashboardContent: {
      padding: 16,
      paddingBottom: 24 + insets.bottom,
      gap: 16,

    },
    driverDashboardHeader: {
      flexDirection: 'row',
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    driverDashboardTitle: {
      color: palette.text,
      fontSize: 22,
      fontWeight: "900",
      lineHeight: 40,
      // textAlign: align,
    },
    driverDashboardSubtitle: {
      color: palette.muted,
      fontSize: 13,
      fontWeight: "700",
      lineHeight: 18,
      // textAlign: align,
    },
    driverRefreshBtn: {
      width: 42,
      height: 42,
      borderRadius: 14,
      backgroundColor: palette.card,
      borderWidth: 1,
      borderColor: hairline,
      alignItems: "center",
      justifyContent: "center",
    },
    driverStatsGrid: {
      flexDirection: 'row',
      flexWrap: "wrap",
      gap: 12,
    },
    driverStatCard: {
      flexBasis: "47%",
      flexGrow: 1,
      minHeight: 150,
      backgroundColor: palette.card,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: hairline,
      padding: 14,
      ...cardShadow,
    },
    driverStatIcon: {
      width: 38,
      height: 38,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
    },
    driverStatLabel: {
      color: palette.muted,
      fontSize: 12,
      fontWeight: "800",
      // textAlign: align,
    },
    driverStatValue: {
      color: palette.text,
      fontSize: 24,
      fontWeight: "900",
      lineHeight: 30
      // textAlign: align,
    },
    driverStatSub: {
      color: palette.muted,
      fontSize: 11,
      fontWeight: "700",
    },

    topBar: {
      flexDirection: 'row',
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 10
    },

    iconBtn: {
      width: 24,
      height: 24,
      // paddingHorizontal: 5,
      // paddingVertical: 2,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: "rgba(255,255,255,0.5)",
      backgroundColor: "rgba(255,255,255,0.12)",
      alignItems: "center",
      justifyContent: "center",
      // ...cardShadow,
      flexDirection: "row",
      gap: 5,
    },

    brandWrap: {
      // flex: 1,
      alignItems: "center",
      justifyContent: "center",
      // borderWidth: 1,
    },
    brandLogo: {
      height: 26,
      width: 90,
      resizeMode: "contain",
      opacity: isDark ? 0.95 : 1,
      tintColor: "#fff"
    },

    greetingWrap: {
      flexDirection: row,
      alignItems: "center",
      justifyContent: "space-between",
    },
    greetingCol: { flex: 1, gap: 6 },
    helloText: {
      color: palette.text,
      fontSize: 24,
      fontWeight: "900",
      textAlign: align,
      textTransform: 'capitalize'
    },
    addressRow: {
      flexDirection: row,
      alignItems: "center",
      gap: 10,
      flex: 1,
      minWidth: 0,
    },
    branchRow: {
      flexDirection: row,
      alignItems: "center",
      gap: 10,
      flex: 1,
      minWidth: 0,
      paddingHorizontal: 10,
    },
    locationTextWrap: {
      flex: 1,
      position: 'relative',
      gap: 2,
      // borderWidth:1
    },
    locationSeperator: {
      position: "absolute",
      height: 25,
      width: 1,
      backgroundColor: 'white',
      top: 5,
      end: -11,
      opacity: 0.5
    },
    branchSeperator: {
      position: "absolute",
      height: 25,
      width: 1,
      backgroundColor: 'white',
      top: 5,
      left: 0,
      right: 0,
      opacity: 0.5
    },
    branchPromptBackdrop: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.45)",
      alignItems: "center",
      justifyContent: "center",
      padding: 20,
    },
    branchPromptCard: {
      width: "100%",
      maxWidth: 420,
      borderRadius: 18,
      padding: 16,
      backgroundColor: palette.card,
      borderWidth: 1,
      borderColor: hairline,
    },
    branchPromptTitle: { fontSize: 18, fontWeight: "800", color: palette.text, marginBottom: 6 },
    branchPromptCopy: { fontSize: 13, color: palette.muted, marginBottom: 12 },
    branchOption: {
      padding: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: hairline,
      backgroundColor: palette.surface,
      marginBottom: 10,
    },
    branchOptionTitle: { fontSize: 14, fontWeight: "700", color: palette.text },
    branchOptionSub: { fontSize: 12, color: palette.muted, marginTop: 2 },
    addressLabel: { color: 'white', fontSize: 13, lineHeight: 16, fontWeight: "700", textAlign: align },
    addressValue: { color: 'white', fontSize: 13, lineHeight: 16, textAlign: align },

    walletCard: {
      borderRadius: 20,
      padding: 14,
      borderWidth: 1,
      borderColor: hairline,
      overflow: "hidden",
      ...cardShadow,
    },
    walletGlowA: {
      position: "absolute",
      width: 220,
      height: 220,
      borderRadius: 999,
      opacity: isDark ? 0.08 : 0.14,
      top: -120,
      start: -110,
    },
    walletGlowB: {
      position: "absolute",
      width: 260,
      height: 260,
      borderRadius: 999,
      opacity: isDark ? 0.06 : 0.12,
      bottom: -160,
      end: -140,
    },
    walletRow: { flexDirection: 'row', gap: 12, alignItems: "flex-start" },
    walletTextCol: { flex: 1, gap: 8 },

    walletLabel: { color: palette.text, fontSize: 20, fontWeight: "700", textAlign: align },
    walletValue: { color: palette.text, fontSize: 28, fontWeight: "900", textAlign: align },

    walletBadgeRow: { flexDirection: row, justifyContent: "flex-start" },
    levelPill: {
      flexDirection: row,
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRadius: 999,
      borderWidth: 1,
      backgroundColor: palette.surface,
    },
    levelPillText: { fontWeight: "800", fontSize: 12 },

    walletMini: {
      paddingTop: 5
    },
    walletMiniLabel: { color: palette.muted, fontWeight: "800", fontSize: 12, textAlign: align },
    walletMiniValue: { color: palette.text, fontWeight: "900", fontSize: 13, marginTop: 4, textAlign: align },
    walletMiniHint: { color: palette.muted, fontWeight: "700", fontSize: 12, marginTop: 2, textAlign: align },
    graceBox: {
      marginTop: 10,
      padding: 10,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: hairline,
      backgroundColor: isDark ? palette.surface : "#fffaf0",
      gap: 4,
    },
    graceTitle: { color: palette.accent, fontWeight: "800", fontSize: 13, textAlign: align },
    graceCopy: { color: palette.text, fontSize: 12, textAlign: align },

    searchRow: {
      flexDirection: 'row',
      gap: 10,
      alignItems: "center",
    },
    searchWrap: {
      flex: 1,
      position: "relative",
      backgroundColor: palette.card,
      // borderWidth: 1,
      // borderColor: hairline,
      borderRadius: 999,
      paddingHorizontal: 14,
      height: 48,
      justifyContent: "center",
      // ...cardShadow,
    },
    searchIcon: {
      position: "absolute",
      top: 14,
      left: 14,
      opacity: 0.9,
    },
    searchInput: {
      color: palette.text,
      paddingHorizontal: 34,
      fontSize: 14,
      fontWeight: "600",
      textAlign: align,
    },
    searchRight: {
      position: "absolute",
      top: 14,
      right: 14,
    },

    filterBtn: {
      minWidth: 48,
      height: 48,
      borderRadius: 16,
      backgroundColor: palette.card,
      // borderWidth: 1,
      // borderColor: hairline,
      flexDirection: 'row',
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
      paddingHorizontal: 10,
      // ...cardShadow,
    },
    filterDot: {
      minWidth: 18,
      height: 18,
      borderRadius: 999,
      backgroundColor: palette.accent,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 5,
    },
    filterDotText: { color: "#fff", fontWeight: "900", fontSize: 12, lineHeight: isRTL ? 22 : 16 },

    sectionHead: {
      flexDirection: 'row',
      alignItems: "center",
      justifyContent: "space-between",
    },
    sectionTitle: { color: palette.text, fontSize: 16, textAlign: align, lineHeight: 30 },
    sectionAction: { color: palette.accent, fontWeight: "900", textAlign: align },

    catGridClip: {
      overflow: "hidden",
    },
    catGrid: {
      flexDirection: row,
      flexWrap: "wrap",
      justifyContent: "center",
      rowGap: 12,
    },
    catCard: {
      flexBasis: "25%",
      maxWidth: "25%",
      // flex: 1,
      // backgroundColor: palette.card,
      // borderRadius: 18,
      paddingHorizontal: 3,
      // borderWidth: 1,
      // borderColor: hairline,
      alignItems: "center",
      gap: 5,
      // ...cardShadow,
      // maxWidth: 100
    },
    catImgBox: {
      borderRadius: 16,
      overflow: "hidden",
      backgroundColor: isDark ? "#2f2f2f" : palette.surface,
      alignItems: "center",
      justifyContent: "center",
      // borderWidth: 1,
    },
    catBg: {
      position: "absolute",
      width: "100%",
      height: "100%",
      resizeMode: "cover",
      opacity: 0.35,
      transform: [{ scale: 1.2 }],
    },
    catOverlay: {
      position: "absolute",
      width: "100%",
      height: "100%",
      backgroundColor: isDark ? "rgba(0,0,0,0.15)" : "rgba(255,255,255,0.45)",
    },
    catIcon: {
      width: "100%",
      height: "100%",
      resizeMode: "cover",
    },
    catNameWrap: {
      width: "100%",
      minHeight: 30,
      maxHeight: 30,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
    },
    catName: {
      width: "100%",
      color: palette.text,
      fontSize: 11,
      lineHeight: 15,
      textAlign: "center",
      fontWeight: isRTL ? "700" : "900",
      flexShrink: 1,
      flexWrap: "wrap",
    },
    categoryViewAllBtn: {
      alignSelf: "center",
      // paddingHorizontal: 18,
      // paddingVertical: 8,
    },

    productRow: {
      gap: 12,
      marginBottom: 12,
      // borderWidth:1,
      // paddingHorizontal: 16,
      justifyContent: 'space-between'
    },

    productCard: {
      // backgroundColor: palette.card,
      // borderRadius: 20,
      // padding: 5,
      // borderWidth: 1,
      // borderColor: hairline,
      // gap: 10,
      // ...cardShadow,
    },
    productPressable: { gap: 0 },
    prodImgBox: {
      // width: "100%",
      // height: 110,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: hairline,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 10,
      position: 'relative',
      backgroundColor: '#fff'
    },
    productImg: {
      height: 150,
      // width:'100%',
      aspectRatio: 1,
      resizeMode: "contain",
      // borderWidth:1
    },
    productName: { color: palette.text, fontWeight: isRTL ? "500" : "900", marginBottom: 4, textAlign: align },
    productDesc: { color: palette.muted, fontSize: 12, marginBottom: isRTL ? 0 : 10, textAlign: align },

    priceRow: {
      flexDirection: "row",
      alignItems: "baseline",
      gap: 5,
      // flexWrap: 'wrap'
    },
    productOldPrice: {
      color: palette.muted,
      fontWeight: "700",
      fontSize: 12,
      lineHeight: 12,
      textDecorationLine: "line-through",
    },
    promoBadge: {
      backgroundColor: palette.accent,
      color: "#fff",
      fontSize: 12,
      fontWeight: "800",
      paddingHorizontal: 8,
      paddingVertical: Platform.OS == "ios" ? 4 : 2, borderTopLeftRadius: isRTL ? 0 : 15,
      borderTopRightRadius: isRTL ? 15 : 0,
      borderBottomLeftRadius: isRTL ? 15 : 0,
      borderBottomRightRadius: isRTL ? 0 : 15,
      position: "absolute",
      zIndex: 1,
      elevation: 1,
    },
    productPrice: { color: isDark ? '#fff' : '#000', fontWeight: "900", fontSize: 18, lineHeight: 24 },

    addBtn: {
      backgroundColor: isDark ? '#444' : '#fff',
      borderRadius: 15,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: hairline,
      position: 'absolute',
      width: 30,
      height: 30,
      bottom: 10,
      right: 10,
      ...cardShadow,
    },
    addBtnText: { color: "#fff", fontWeight: "900" },

    qtyRow: {
      backgroundColor: isDark ? '#444' : '#fff',
      borderRadius: 15,
      alignItems: "center",
      justifyContent: "center",
      flexDirection: 'row',
      borderWidth: 1,
      borderColor: hairline,
      position: 'absolute',
      height: 30,
      bottom: 10,
      right: 10,
      gap: 10,
      paddingHorizontal: 10,
      ...cardShadow,
    },
    qtyBtn: {
      // width: 42,
      // height: 42,
      // borderRadius: 14,
      // backgroundColor: palette.surface,
      // borderWidth: 1,
      // borderColor: hairline,
      alignItems: "center",
      justifyContent: "center",
    },
    qtySym: { color: palette.text, fontSize: 18, fontWeight: "900" },
    qtyVal: { color: palette.text, fontSize: 16, fontWeight: "900", minWidth: 44, lineHeight: isRTL ? 34 : 24, textAlign: "center" },

    emptyText: { color: palette.muted, paddingHorizontal: 16, textAlign: align, marginTop: 10 },

    promoBackdrop: {
      flex: 1,
      backgroundColor: "rgba(15, 23, 42, 0.55)",
      alignItems: "center",
      justifyContent: "center",
      padding: 16,
    },
    promoSheet: {
      backgroundColor: palette.card,
      borderRadius: 20,
      padding: 14,
      gap: 12,
      borderWidth: 1,
      borderColor: hairline,
      ...cardShadow,
    },
    promoHeader: { flexDirection: row, alignItems: "center", justifyContent: "space-between" },
    promoTitle: { color: palette.text, fontWeight: "900", fontSize: 16, textAlign: align },
    promoClose: {
      paddingVertical: 6,
      paddingHorizontal: 10,
      borderRadius: 999,
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: hairline,
    },
    promoCloseText: { color: palette.text, fontWeight: "800", fontSize: 12 },
    promoViewport: { alignSelf: "stretch", flexGrow: 0, direction: "ltr" },
    promoSlide: { gap: 10, flexShrink: 0 },
    promoImageWrap: {
      width: "100%",
      aspectRatio: 1,
      borderRadius: 16,
      backgroundColor: palette.surface,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
      borderWidth: 1,
      borderColor: hairline,
    },
    promoImage: { width: "100%", height: "100%", resizeMode: "cover" },
    promoFallback: { width: 120, height: 40, resizeMode: "contain", opacity: isDark ? 0.9 : 0.8 },
    promoContent: { gap: 6 },
    promoHeadline: { color: palette.text, fontWeight: "900", fontSize: 18, textAlign: align },
    promoCopy: { color: palette.muted, fontWeight: "600", textAlign: align },
    promoLinkBtn: {
      backgroundColor: palette.accent,
      borderRadius: 14,
      paddingVertical: 12,
      alignItems: "center",
      justifyContent: "center",
    },
    promoLinkText: { color: "#fff", fontWeight: "900" },
    promoDots: { flexDirection: row, justifyContent: "center", gap: 6 },
    promoDot: { width: 6, height: 6, borderRadius: 999, backgroundColor: hairline },
    promoDotActive: { width: 16, backgroundColor: palette.accent },

    // Sheets
    sheetContainer: { paddingHorizontal: 16, paddingBottom: 100, flex: 1 },
    sheetContent: { flex: 1, gap: 6, alignItems: "flex-start" },
    sheetTitle: { paddingTop: 10, color: palette.text, fontSize: 18, fontWeight: "900", marginBottom: 10, textAlign: isRTL ? "right" : "left", alignSelf: "stretch" },
    sheetLabel: { color: palette.muted, fontWeight: "900", marginTop: 8, marginBottom: 6, textAlign: isRTL ? "right" : "left", alignSelf: "stretch" },
    sheetPills: { flexDirection: row, flexWrap: "wrap", gap: 10, alignSelf: "stretch", justifyContent: "flex-start" },

    pill: {
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: hairline,
      backgroundColor: palette.surface,
    },
    pillActive: {
      borderColor: palette.accent,
      backgroundColor: isDark ? palette.surface : "rgba(249,115,22,0.14)",
    },
    pillText: { color: palette.text, fontWeight: "800", textAlign: align },
    pillTextActive: { color: palette.text, fontWeight: "900" },

    sheetText: { color: palette.muted, fontWeight: "700", textAlign: align },

    sheetFooterWrap: {
      flexDirection: row,
      gap: 10,
      paddingHorizontal: 16,
      paddingBottom: 18,
      paddingTop: 10,
      backgroundColor: "transparent",
    },
    sheetBtn: {
      flex: 1,
      backgroundColor: palette.accent,
      borderRadius: 16,
      paddingVertical: 14,
      alignItems: "center",
      justifyContent: "center",
    },
    sheetBtnText: { color: "#fff", fontWeight: "900" },

    sheetBtnGhost: {
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: hairline,
    },
    sheetBtnTextGhost: { color: palette.text },

    addressItem: {
      padding: 12,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: 'hairline',
      backgroundColor: palette.surface,
      marginBottom: 10,
      gap: 6,
    },
    addressItemActive: {
      borderColor: palette.accent,
      backgroundColor: isDark ? palette.surface : "rgba(249,115,22,0.10)",
    },
    addressTitle: { color: palette.text, fontWeight: "900" },

    closeBtn: {
      marginTop: 4,
      borderRadius: 16,
      paddingVertical: 12,
      alignItems: "center",
      borderWidth: 1,
      borderColor: hairline,
      backgroundColor: palette.card,
    },
    closeBtnText: { color: palette.accent, fontWeight: "900" },

    kvRow: {
      flexDirection: 'row',
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    kvLabel: { color: palette.muted },
    kvValue: { color: palette.text, fontWeight: "900" },
  });
};
