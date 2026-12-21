import FulfillmentChoice, { type FulfillmentType } from "../components/FulfillmentChoice";
import Feather from "@expo/vector-icons/Feather";
import ReplacementPreference from "../components/ReplacementPreference";
import DeliveryPricingDetails from "../components/DeliveryPricingDetails";
import type { DeliveryPricing } from "../lib/deliveryPricing";
import StoreClosedNotice, { type OpeningStatus } from "../components/StoreClosedNotice";
import { TextInput } from "../components/TextInput";
import OrderCancellation from "../components/OrderCancellation";
import MinimumOrderBanner from "../components/MinimumOrderBanner";
import ShamCashPaymentStep from "../components/ShamCashPaymentStep";
import { BottomSheetModal } from "../components/BottomSheetModal";
import QuantityControl from "../components/QuantityControl";
import { roundAmount } from "../lib/productUnits";
import { Link } from "expo-router";
import { useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { View, StyleSheet, Pressable, TouchableOpacity, Image, FlatList, RefreshControl, ActivityIndicator, Animated, useWindowDimensions, KeyboardAvoidingView, Platform, Alert } from "react-native";
import { ScrollView as GestureScrollView } from "react-native-gesture-handler";
import { BottomSheetBackdrop, BottomSheetScrollView, BottomSheetFooter, BottomSheetView } from "@gorhom/bottom-sheet";
import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Button from "../components/Button";
import Screen from "../components/Screen";
import Text from "../components/Text";
import { CartItem, useCart } from "../lib/cart";
import { useAuth } from "../lib/auth";
import { useTheme } from "../lib/theme";
import { useI18n } from "../lib/i18n";
import api, { getBranchId } from "../lib/api";
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import LottieView from "lottie-react-native";
import { Ionicons } from "@expo/vector-icons";
import Entypo from '@expo/vector-icons/Entypo';
import { useCurrency, type Currency } from "../lib/currency";
import Money from "../components/Money";
import CartCouponTeaser from "../components/CartCouponTeaser";

const COUPON_CARD_GAP = 15;
const COUPON_CARD_MAX_WIDTH = 200;

const cartItemKey = (item: CartItem) => `${item.productId}:${item.variantId || ""}`;
const CartItemSeparator = () => <View style={{ height: 10 }} />;

const CartItemRow = memo(function CartItemRow({ item, currency: selectedCurrency, onRemove, onSetQuantity }: {
  item: CartItem;
  currency?: Currency;
  onRemove: (productId: string, variantId?: string) => void;
  onSetQuantity: (productId: string, quantity: number, variantId?: string) => void;
}) {
  const router = useRouter();
  const { palette, isDark } = useTheme();
  const { t, isRTL } = useI18n();
  const styles = useMemo(() => createStyles(palette, isRTL, isDark), [palette, isRTL, isDark]);
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/products/[id]", params: { id: item.productId, ...(item.variantId ? { variantId: item.variantId } : {}) } })}
      accessibilityRole="link"
      accessibilityLabel={item.name}
      style={[styles.cartItem, item.unavailable && styles.cartItemUnavailable]}>

      {item.image ? (<View style={styles.itemImageWrap}>
        <Image source={{ uri: item.image }} style={styles.itemImage} />
      </View>
      ) : (<View style={[styles.itemImageWrap, { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.surface }]}>
        <MaterialIcons name="image-not-supported" size={24} color={palette.border} />
      </View>
      )}


      <View style={{ flex: 1, gap: 10 }}>
        <View style={styles.cartItemBody}>
          <View style={styles.itemTitleRow}>
            <Text weight="bold" style={[styles.name, item.unavailable && { color: isDark ? "#fecaca" : "#991b1b" }]}>{item.name}</Text>
            {/* {item.unavailable ? (
            <View style={styles.unavailableBadge}>
              <Text weight="bold" style={styles.unavailableBadgeText}>
                {t("unavailable") ?? "Unavailable"}
              </Text>
            </View>
          ) : null} */}
          </View>
        </View>

        <View style={styles.itemRow}>
          <View style={styles.itemRow}>
            <Pressable onPress={event => event.stopPropagation()} style={item.unavailable ? styles.itemActions : undefined}>
              {item.unavailable && <TouchableOpacity onPress={() => onRemove(item.productId, item.variantId)} style={styles.removeFromCartBtn}>
                {/* <MaterialIcons name="delete" size={20} color="#000" /> */}
                <FontAwesome name="trash-o" size={22} color={palette.text} />
              </TouchableOpacity>}

              {!item.unavailable &&
                <QuantityControl pill incart inspans quantity={item.quantity} product={item}
                  onChange={quantity => quantity === 0
                    ? onRemove(item.productId, item.variantId)
                    : onSetQuantity(item.productId, quantity, item.variantId)} />
              }
            </Pressable>

            {item.unavailable &&
              <TouchableOpacity style={styles.itemActions} onPress={() => router.replace("/(tabs)/store")}>
                {/* <FontAwesome name="refresh-o" size={22} color={palette.text} /> */}
                <MaterialIcons name="find-replace" size={22} color={palette.text} />
              </TouchableOpacity>
            }

          </View>

          {!item.unavailable && (
            <View style={styles.priceRow}>
              {item.originalPrice && item.originalPrice > item.price ? (
                // <Text style={styles.oldItemPrice}>{formatMoney(item.originalPrice * item.quantity, selectedCurrency)}</Text>
                <Money style={styles.oldItemPrice} amount={item.originalPrice * item.quantity} currency={selectedCurrency} />
              ) : null}
              {/* <Text weight="bold" style={styles.newItemPrice}>
                {formatMoney(roundAmount(item.price * item.quantity), selectedCurrency)}
              </Text> */}
              <Money style={styles.newItemPrice} amount={roundAmount(item.price * item.quantity)} currency={selectedCurrency} />
            </View>
          )}
          {/* {item.variantAttributes && Object.keys(item.variantAttributes).length > 0 ? (
            <Text style={styles.muted}>
              {Object.entries(item.variantAttributes).map(([key, value]) => `${key}: ${value}`).join(" / ")}
            </Text>
          ) : null} */}
          {item.unavailable &&
            <Text style={styles.unavailableText}>
              {t("cartItemUnavailable") ?? "This item is no longer available."}
            </Text>
          }
        </View>
      </View>
    </Pressable>
  );
});

function CartScreen() {
  const router = useRouter();
  const { checkout: checkoutRequest, couponCode: requestedCouponCode } = useLocalSearchParams<{ checkout?: string; couponCode?: string }>();
  const pendingRewardCoupon = useRef("");
  const isFocused = useIsFocused();
  const checkoutRequestHandled = useRef(false);
  const { items, removeItem, clear, setQuantity, replaceItems, reload } = useCart();
  const { user } = useAuth();
  const sheetRef = useRef<BottomSheetModal>(null);
  const clearSheetRef = useRef<BottomSheetModal>(null);
  const checkoutSheetRef = useRef<BottomSheetModal>(null);
  const [pendingRemove, setPendingRemove] = useState<{ productId: string; variantId?: string } | null>(null);
  const [skipConfirm, setSkipConfirm] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showAddresses, setShowAddresses] = useState(false);
  const [addresses, setAddresses] = useState<any[]>([]);
  const [fulfillmentType, setFulfillmentType] = useState<FulfillmentType>("DELIVERY");
  const isPickup = fulfillmentType === "PICKUP";
  const [selectedAddress, setSelectedAddress] = useState<any | null>(null);
  const [settings, setSettings] = useState<any | null>(null);
  const [selectedBranch, setSelectedBranch] = useState<any | null>(null);
  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [addressesLoading, setAddressesLoading] = useState(false);
  const [walletLoading, setWalletLoading] = useState(false);
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [branchLoading, setBranchLoading] = useState(false);
  const [deliveryEstimate, setDeliveryEstimate] = useState<{ distanceKm: number; deliveryFee: number; deliveryPricing?: DeliveryPricing | null; openingStatus?: OpeningStatus } | null>(null);
  const [deliveryEstimateLoading, setDeliveryEstimateLoading] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [cartSyncLoading, setCartSyncLoading] = useState(false);
  const [inputCouponCode, setInputCouponCode] = useState("");
  const [selectedCoupons, setSelectedCoupons] = useState<Array<{ code: string; discount: number; freeDelivery: boolean; discountType?: string; discountValue?: number }>>([]);
  const [availableCoupons, setAvailableCoupons] = useState<any[]>([]);
  const [autoApplyDisabled, setAutoApplyDisabled] = useState(false);
  const [couponError, setCouponError] = useState("");
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [couponsLoading, setCouponsLoading] = useState(false);
  const paymentMethods = ["WALLET", "CASH_ON_DELIVERY", "SHAM_CASH"] as const;
  const { height: windowHeight } = useWindowDimensions();
  const [paymentMethod, setPaymentMethod] = useState<typeof paymentMethods[number]>("WALLET");
  const [showPaymentOptions, setShowPaymentOptions] = useState(false);
  const [showCouponOptions, setShowCouponOptions] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [acceptReplacements, setAcceptReplacements] = useState(true);
  const submissionInFlight = useRef(false);
  const [shamCashPayment, setShamCashPayment] = useState<{ amount: number; currency?: Currency; payloadKey: string } | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkoutSuccess, setCheckoutSuccess] = useState(false);
  const [showSuccessContent, setShowSuccessContent] = useState(false);
  const [hideFooter, setHideFooter] = useState(false);
  const [successOrder, setSuccessOrder] = useState<any>(null);
  const [successOrderId, setSuccessOrderId] = useState<string | null>(null);
  const unavailableItems = items.filter((item) => item.unavailable);
  const hasUnavailableItems = unavailableItems.length > 0;
  const subtotal = roundAmount(items.reduce((sum, i) => (i.unavailable ? sum : sum + roundAmount(i.price * i.quantity)), 0));
  const minimumOrderAmount = roundAmount(Number(settings?.minimumOrderAmount ?? 0));
  const belowMinimumOrder = subtotal < minimumOrderAmount;
  const checkoutBlocked = hasUnavailableItems || belowMinimumOrder || settingsLoading || !settings;
  const originalSubtotal = items.reduce((sum, i) => {
    if (i.unavailable) return sum;
    const originalPrice = i.originalPrice && i.originalPrice > i.price ? i.originalPrice : i.price;
    return roundAmount(sum + roundAmount(originalPrice * i.quantity));
  }, 0);
  const hasPromotionalSubtotal = originalSubtotal > subtotal;
  const { palette, isDark } = useTheme();
  const { t, isRTL } = useI18n();
  const { selectedCurrency, getWalletBalance, getCurrencySymbol, convertFromPrimary, formatMoney } = useCurrency();
  const styles = useMemo(() => createStyles(palette, isRTL, isDark), [palette, isRTL, isDark]);
  const renderBackdrop = useMemo(() => (props: any) => <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} />, []);
  const renderCheckoutBackdrop = useMemo(() => (props: any) => <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} pressBehavior={submitting ? "none" : "close"} />, [submitting]);
  const addressRefreshOnVisit = useRef(false);
  const contentAnim = useRef(new Animated.Value(1)).current;
  const footerAnim = useRef(new Animated.Value(1)).current;
  const addressAnim = useRef(new Animated.Value(1)).current;
  const paymentAnim = useRef(new Animated.Value(1)).current;
  const autoApplyDisabledRef = useRef(false);
  const successAnim = useRef(new Animated.Value(0)).current;
  const successContentAnim = useRef(new Animated.Value(0)).current;
  const footerPaddingAnim = useRef(new Animated.Value(0)).current;
  const [contentHeight, setContentHeight] = useState(0);
  const [successHeight, setSuccessHeight] = useState(0);
  const [footerHeight, setFooterHeight] = useState(0);
  const successLottieRef = useRef<LottieView>(null);
  const couponScrollRef = useRef<any>(null);
  const pendingCouponScrollToEnd = useRef(false);

  const disableAutoApply = () => {
    autoApplyDisabledRef.current = true;
    setAutoApplyDisabled(true);
  };

  const resetAutoApply = () => {
    autoApplyDisabledRef.current = false;
    setAutoApplyDisabled(false);
  };

  const toCheckoutItem = (item: CartItem) => ({
    productId: item.productId,
    variantId: item.variantId,
    unit: item.unit || "piece",
    quantity: item.quantity,
  });

  const syncCartWithServer = useCallback(async () => {
    if (!user || !items.length) return { ok: true, changed: false };
    const before = items
      .map((item) => `${item.productId}:${item.variantId || ""}:${item.quantity}:${item.unit || "piece"}:${item.unitLabel || ""}:${item.price}:${item.unavailable ? "off" : "on"}`)
      .sort()
      .join("|");
    setCartSyncLoading(true);
    try {
      const res = await api.post("/cart/sync", {
        items: items
          .filter((item) => !item.unavailable)
          .map(toCheckoutItem),
      });
      const data = res.data.data || {};
      const syncedItems: CartItem[] = Array.isArray(data.items)
        ? data.items.map((item: CartItem) => ({ ...item, unavailable: false }))
        : [];
      const removedIds = new Set((Array.isArray(data.removedItems) ? data.removedItems : []).map((item: any) => `${item.productId}:${item.variantId || ""}`));
      const syncedIds = new Set(syncedItems.map((item) => `${item.productId}:${item.variantId || ""}`));
      const unavailableLocalItems = items
        .filter((item) => item.unavailable || removedIds.has(`${item.productId}:${item.variantId || ""}`))
        .filter((item) => !syncedIds.has(`${item.productId}:${item.variantId || ""}`))
        .map((item) => ({ ...item, unavailable: true }));
      const nextItems = [...syncedItems, ...unavailableLocalItems];
      const after = nextItems
        .map((item) => `${item.productId}:${item.variantId || ""}:${item.quantity}:${item.unit || "piece"}:${item.unitLabel || ""}:${item.price}:${item.unavailable ? "off" : "on"}`)
        .sort()
        .join("|");
      const changed = before !== after;
      if (changed) replaceItems(nextItems);
      return { ok: true, changed };
    } catch (err: any) {
      Alert.alert(t("checkout") ?? "Checkout", err?.response?.data?.message || err?.message || "Could not refresh cart");
      return { ok: false, changed: false };
    } finally {
      setCartSyncLoading(false);
    }
  }, [items, replaceItems, t, user]);
  const syncCartWithServerRef = useRef(syncCartWithServer);
  const cartItemsLengthRef = useRef(items.length);

  useEffect(() => {
    syncCartWithServerRef.current = syncCartWithServer;
  }, [syncCartWithServer]);

  useEffect(() => {
    cartItemsLengthRef.current = items.length;
  }, [items.length]);

  useEffect(() => {
    if (!checkoutSuccess) {
      footerPaddingAnim.setValue(footerHeight + 14);
    }
  }, [checkoutSuccess, footerHeight, footerPaddingAnim]);


  useEffect(() => {
    AsyncStorage.getItem("cart-remove-skip").then((val) => setSkipConfirm(val === "true"));
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadSettings();
    if (user && items.length) {
      await syncCartWithServer();
    } else {
      await reload();
    }
    setRefreshing(false);
  };

  const loadSettings = () => {
    setSettingsLoading(true);
    return api.get("/settings")
      .then((res) => setSettings(res.data.data))
      .catch(() => setSettings(null))
      .finally(() => setSettingsLoading(false));
  };

  const loadBranch = async () => {
    setBranchLoading(true);
    try {
      const branchId = await getBranchId();
      if (!branchId) {
        setSelectedBranch(null);
        return;
      }
      const res = await api.get("/branches/public");
      const list = res.data.data || [];
      const match = list.find((b: any) => b._id === branchId);
      setSelectedBranch(match || null);
    } finally {
      setBranchLoading(false);
    }
  };

  const loadWallet = () => {
    if (!user) {
      setWalletBalance(0);
      setWalletLoading(false);
      return;
    }
    setWalletLoading(true);
    api
      .get("/wallet")
      .then((res) => setWalletBalance(getWalletBalance(res.data.data.wallet, selectedCurrency)))
      .catch(() => setWalletBalance(0))
      .finally(() => setWalletLoading(false));
  };

  const loadAddresses = () => {
    if (!user) {
      setAddresses([]);
      setSelectedAddress(null);
      setAddressesLoading(false);
      return;
    }
    setAddressesLoading(true);
    api.get("/addresses")
      .then((res) => {
        const list = res.data.data || [];
        const sorted = [...list].sort((a, b) => new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime());
        setAddresses(sorted);
        setSelectedAddress((prev: any | null) => {
          if (prev) {
            const match = sorted.find((a: any) => a._id === prev._id);
            if (match) return match;
          }
          return sorted[0] || null;
        });
      })
      .catch(() => {
        setAddresses([]);
        setSelectedAddress(null);
      })
      .finally(() => setAddressesLoading(false));
  };

  useEffect(() => {
    loadBranch();
  }, []);

  useEffect(() => {
    AsyncStorage.getItem("last-payment-method")
      .then((stored) => {
        if (stored && (paymentMethods as readonly string[]).includes(stored)) {
          setPaymentMethod(stored as typeof paymentMethods[number]);
        } else {
          setPaymentMethod("WALLET");
          AsyncStorage.setItem("last-payment-method", "WALLET").catch(() => { });
        }
      })
      .catch(() => {
        setPaymentMethod("WALLET");
      });
  }, []);

  const selectPaymentMethod = (method: typeof paymentMethods[number]) => {
    setPaymentMethod(method);
    setShowPaymentOptions(false);
    AsyncStorage.setItem("last-payment-method", method).catch(() => { });
  };

  useEffect(() => {
    loadAddresses();
    loadWallet();
    loadBranch();
  }, [user, selectedCurrency?._id]);

  useEffect(() => {
    if (showSuccessContent) {
      requestAnimationFrame(() => {
        successLottieRef.current?.play(0, 145);
      });
    }
  }, [showSuccessContent]);

  useEffect(() => {
    if (checkoutSuccess) {
      setShowSuccessContent(false);
      setHideFooter(false);

      successContentAnim.setValue(0);
      footerPaddingAnim.setValue(footerHeight + 14);
      Animated.sequence([
        Animated.parallel([
          Animated.timing(contentAnim, {
            toValue: 0,
            duration: 420,
            useNativeDriver: true,
          }),
          Animated.timing(addressAnim, {
            toValue: 0,
            duration: 420,
            useNativeDriver: true,
          }),
          Animated.timing(paymentAnim, {
            toValue: 0,
            duration: 420,
            useNativeDriver: true,
          }),
          Animated.timing(footerAnim, {
            toValue: 0,
            duration: 250,
            useNativeDriver: true,
          }),
          Animated.timing(footerPaddingAnim, {
            toValue: 0,
            duration: 420,
            useNativeDriver: false,
          }),
          Animated.timing(successContentAnim, {
            toValue: 1,
            duration: 420,
            useNativeDriver: true,
          }),
        ]),
      ]).start(() => {
        setHideFooter(true);
        setShowSuccessContent(true);
        Animated.parallel([

          Animated.sequence([
            Animated.timing(successAnim, {
              toValue: 1.08,
              duration: 220,
              useNativeDriver: true,
            }),
            Animated.spring(successAnim, {
              toValue: 1,
              useNativeDriver: true,
              friction: 7,
              tension: 90,
            }),
          ]),
        ]).start();
        checkoutSheetRef.current?.snapToIndex(0);
      });
    } else {
      setShowSuccessContent(false);
      setHideFooter(false);
      contentAnim.setValue(1);
      footerAnim.setValue(1);
      addressAnim.setValue(1);
      paymentAnim.setValue(1);
      successAnim.setValue(0);
      successContentAnim.setValue(0);
      footerPaddingAnim.setValue(footerHeight + 14);
    }
  }, [checkoutSuccess, contentAnim, footerAnim, addressAnim, paymentAnim, successAnim, successContentAnim]);

  useFocusEffect(
    useCallback(() => {
      addressRefreshOnVisit.current = false;
      loadSettings();
      if (user && cartItemsLengthRef.current) {
        syncCartWithServerRef.current();
      }
      return () => {
        addressRefreshOnVisit.current = false;
        checkoutSheetRef.current?.dismiss();
      };
    }, [user])
  );

  const confirmRemove = (productId: string, variantId?: string) => {
    if (skipConfirm) {
      removeItem(productId, variantId);
      return;
    }
    setPendingRemove({ productId, variantId });
    sheetRef.current?.present();
  };

  // Forward stable row callbacks to the latest cart state and removal preference.
  const cartRowActions = useRef({ confirmRemove, setQuantity });
  useLayoutEffect(() => {
    cartRowActions.current = { confirmRemove, setQuantity };
  });
  const removeCartRow = useCallback((productId: string, variantId?: string) => {
    cartRowActions.current.confirmRemove(productId, variantId);
  }, []);
  const updateCartRow = useCallback((productId: string, quantity: number, variantId?: string) => {
    cartRowActions.current.setQuantity(productId, quantity, variantId);
  }, []);
  const renderCartItem = useCallback(({ item }: { item: CartItem }) => (
    <CartItemRow item={item} currency={selectedCurrency} onRemove={removeCartRow} onSetQuantity={updateCartRow} />
  ), [selectedCurrency, removeCartRow, updateCartRow]);

  const handleRemoveConfirmed = () => {
    if (pendingRemove) removeItem(pendingRemove.productId, pendingRemove.variantId);
    setPendingRemove(null);
    sheetRef.current?.dismiss();
  };

  const handleCancel = () => {
    setPendingRemove(null);
    sheetRef.current?.dismiss();
  };

  const toggleSkip = () => {
    const next = !skipConfirm;
    setSkipConfirm(next);
    AsyncStorage.setItem("cart-remove-skip", next ? "true" : "false").catch(() => { });
  };

  const confirmClear = () => {
    clearSheetRef.current?.present();
  };

  const handleClearConfirmed = () => {
    clear();
    clearSheetRef.current?.dismiss();
  };

  const openCheckout = async () => {
    if (!user) {
      router.push("/auth/login");
      return;
    }
    // if (!user.emailVerified) {
    //   router.push("/email-verification?returnTo=/(tabs)/cart" as any);
    //   return;
    // }
    if (!items.length || cartSyncLoading || checkoutBlocked) return;
    if (hasUnavailableItems) {
      Alert.alert(
        t("cartUpdated") ?? "Cart updated",
        t("removeUnavailableItemsBeforeCheckout") ?? "Remove or replace unavailable items before checkout."
      );
      return;
    }
    setPaymentMethod("WALLET");
    setShamCashPayment(null);
    setCheckoutSuccess(false);
    setShowSuccessContent(false);
    setHideFooter(false);
    setSuccessOrderId(null);
    setSuccessOrder(null);
    setCheckoutError(null);
    setShowAddresses(false);
    setShowPaymentOptions(false);
    setShowCouponOptions(false);
    setCheckoutOpen(true);
    setInputCouponCode("");
    setSelectedCoupons([]);
    setAvailableCoupons([]);
    setCouponsLoading(false);
    resetAutoApply();
    setCouponError("");
    setApplyingCoupon(false);
    contentAnim.setValue(1);
    footerAnim.setValue(1);
    addressAnim.setValue(1);
    paymentAnim.setValue(1);
    successAnim.setValue(0);
    successContentAnim.setValue(0);
    footerPaddingAnim.setValue(footerHeight + 14);
    AsyncStorage.setItem("last-payment-method", "WALLET").catch(() => { });
    loadSettings();
    loadBranch();
    if (!addressRefreshOnVisit.current) {
      loadAddresses();
      loadWallet();
      addressRefreshOnVisit.current = true;
    }
    checkoutSheetRef.current?.present();
  };

  useEffect(() => {
    if (checkoutRequest !== "coupon") {
      checkoutRequestHandled.current = false;
      return;
    }
    if (!isFocused || cartSyncLoading || checkoutBlocked || !items.length || checkoutRequestHandled.current) return;
    // Let the focus-triggered cart sync start before opening the sheet.
    const frame = requestAnimationFrame(() => {
      checkoutRequestHandled.current = true;
      pendingRewardCoupon.current = requestedCouponCode || "";
      router.setParams({ checkout: undefined, couponCode: undefined });
      void openCheckout();
      disableAutoApply();
    });
    return () => cancelAnimationFrame(frame);
  }, [checkoutRequest, requestedCouponCode, isFocused, cartSyncLoading, items.length, user, hasUnavailableItems, checkoutBlocked]);

  useEffect(() => {
    if (!checkoutOpen || !user || (!isPickup && !selectedAddress) || !selectedBranch) {
      setDeliveryEstimate(null);
      setDeliveryEstimateLoading(false);
      return;
    }

    let cancelled = false;
    setDeliveryEstimate(null);
    setDeliveryEstimateLoading(true);
    api
      .post("/orders/delivery-estimate", { fulfillmentType, ...(isPickup ? {} : { addressId: selectedAddress._id }) })
      .then((res) => {
        if (!cancelled) setDeliveryEstimate(res.data.data || null);
      })
      .catch(() => {
        if (!cancelled) setDeliveryEstimate(null);
      })
      .finally(() => {
        if (!cancelled) setDeliveryEstimateLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [checkoutOpen, user, selectedAddress?._id, selectedBranch?._id, fulfillmentType]);

  useEffect(() => {
    if (!checkoutOpen || !deliveryEstimate || deliveryEstimateLoading || !pendingRewardCoupon.current) return;
    const code = pendingRewardCoupon.current;
    pendingRewardCoupon.current = "";
    setApplyingCoupon(true);
    api.post("/coupons/validate", {
      code, subtotal, deliveryFee: deliveryEstimate.deliveryFee,
      currencyId: selectedCurrency?._id,
      items: items.filter(item => !item.unavailable).map(toCheckoutItem),
    }).then(res => {
      setSelectedCoupons([{ code, ...res.data.data }]);
    }).catch(error => {
      setCouponError(error?.response?.data?.message || t("invalidCoupon"));
      setShowCouponOptions(true);
    }).finally(() => setApplyingCoupon(false));
  }, [checkoutOpen, deliveryEstimate, deliveryEstimateLoading, selectedCurrency?._id]);

  const distanceKm = deliveryEstimate?.distanceKm ?? 0;
  const deliveryFee = isPickup ? 0 : deliveryEstimate?.deliveryFee ?? 0;
  const hasFreeDeliveryCoupon = selectedCoupons.some((c) => c.freeDelivery);
  const couponDiscountTotal = selectedCoupons.reduce((sum, coupon) =>
    roundAmount(sum + couponProductDiscount(coupon, Math.max(0, subtotal - sum))), 0);
  const effectiveDeliveryFee = hasFreeDeliveryCoupon ? 0 : deliveryFee;
  const orderTotal = roundAmount(Math.max(0, subtotal + effectiveDeliveryFee - couponDiscountTotal));
  const selectedCurrencyTotal = convertFromPrimary(orderTotal, selectedCurrency);
  const walletInsufficient = paymentMethod === "WALLET" && walletBalance < selectedCurrencyTotal;
  const formatSelectedWalletBalance = (amount: number) =>
    `${Number(amount || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${getCurrencySymbol(selectedCurrency)}`;
  const checkoutLoading = applyingCoupon || cartSyncLoading || (!isPickup && addressesLoading) || walletLoading || settingsLoading || branchLoading || deliveryEstimateLoading;
  const allowMultipleCoupons = settings?.allowMultipleCoupons ?? false;
  function couponProductDiscount(coupon: { freeDelivery?: boolean; discountType?: string; discountValue?: number; discount?: number }, remaining = subtotal) {
    if (coupon.freeDelivery) return 0;
    if (coupon.discountType === "FIXED" && coupon.discountValue !== undefined) {
      const rate = Number(selectedCurrency?.exchangeRate || 1);
      return roundAmount(coupon.discountValue * (rate > 0 ? rate : 1));
    }
    const discount = coupon.discount || 0;
    return coupon.discountType === "PERCENT" && subtotal > 0
      ? roundAmount(discount * remaining / subtotal)
      : roundAmount(discount);
  }
  const couponExceedsSubtotal = (coupon: any) => {
    if (coupon.disabled) return true;
    if (coupon.freeDelivery) return isPickup;
    const others = allowMultipleCoupons ? selectedCoupons
      .filter(item => item.code.toUpperCase() !== String(coupon.code).toUpperCase()) : [];
    const total = [...others, coupon].reduce((sum, item) =>
      roundAmount(sum + couponProductDiscount(item, Math.max(0, subtotal - sum))), 0);
    return Boolean(coupon.disabled) || total > roundAmount(subtotal);
  };

  useEffect(() => {
    setSelectedCoupons(previous => {
      let total = 0;
      return previous.flatMap(coupon => {
        const fresh = availableCoupons.find(item => item.code.toUpperCase() === coupon.code.toUpperCase());
        const next = fresh ? { ...coupon, ...fresh } : coupon;
        const amount = couponProductDiscount(next, Math.max(0, subtotal - total));
        if (fresh?.disabled || roundAmount(total + amount) > roundAmount(subtotal)) return [];
        total = roundAmount(total + amount);
        return [next];
      });
    });
  }, [subtotal, availableCoupons, selectedCurrency?.exchangeRate]);


  const fetchAvailableCoupons = useCallback(() => {
    const availableCartItems = items.filter((item) => !item.unavailable);
    if (!user || !availableCartItems.length) return;
    setCouponsLoading(true);
    api
      .post("/coupons/available", {
        items: availableCartItems.map(toCheckoutItem),
        subtotal,
        deliveryFee,
        currencyId: selectedCurrency?._id,
      })
      .then((res) => setAvailableCoupons((res.data.data || []).filter((coupon: any) => !isPickup || !coupon.freeDelivery)))
      .catch(() => setAvailableCoupons([]))
      .finally(() => setCouponsLoading(false));
  }, [user, items, subtotal, deliveryFee, selectedCurrency?._id, fulfillmentType]);

  useEffect(() => {
    if (!checkoutOpen) return;
    fetchAvailableCoupons();
  }, [checkoutOpen, fetchAvailableCoupons]);

  useEffect(() => {
    setSelectedCoupons([]);
    setAvailableCoupons([]);
    setCouponError("");
    setInputCouponCode("");
  }, [selectedCurrency?._id]);

  useEffect(() => {
    if (autoApplyDisabledRef.current || autoApplyDisabled || inputCouponCode.trim() || selectedCoupons.length > 0) return;
    if (!availableCoupons.length) return;
    const sorted = availableCoupons.filter(coupon => (!isPickup || !coupon.freeDelivery) && !couponExceedsSubtotal(coupon)).sort((a, b) => (b.discount || 0) - (a.discount || 0));
    const best = sorted[0];
    if (!best) return;
    setSelectedCoupons([{
      code: best.code || "",
      discount: best.discount || 0,
      freeDelivery: Boolean(best.freeDelivery),
      discountType: best.discountType,
      discountValue: best.discountValue,
    }]);
  }, [availableCoupons, autoApplyDisabled, inputCouponCode, selectedCoupons.length]);

  useEffect(() => {
    if (!pendingCouponScrollToEnd.current) return;
    if (!showCouponOptions) return;
    pendingCouponScrollToEnd.current = false;
    requestAnimationFrame(() => {
      couponScrollRef.current?.scrollToEnd?.({ animated: true });
    });
  }, [availableCoupons.length, showCouponOptions]);

  const renderCouponMetaDb = (coupon: { freeDelivery: boolean; discountType?: string; discountValue?: number; discount?: number }) => {
    if (coupon.freeDelivery) return `${(t("freeDelivery") ?? "Free delivery")}`;
    if (coupon.discountType === "PERCENT") return `${Number(coupon.discountValue || 0)}`;
    return `-${formatMoney(Number(coupon.discount || 0), selectedCurrency)}`;
  };

  const renderCouponMetaApplied = (coupon: { freeDelivery: boolean; discount?: number; discountType?: string; discountValue?: number }) => {
    if (coupon.freeDelivery) return `${(t("freeDelivery") ?? "Free delivery")}`;
    return coupon.discountType === "PERCENT" ? `-${coupon.discountValue || 0}%` : `-${formatMoney(coupon.discount || 0, selectedCurrency)}`;
  };

  const renderCouponUsesLeft = (coupon: {
    usageType?: string;
    maxUses?: number;
    maxUsesScope?: string;
    maxUsesPerUser?: number;
    maxUsesGlobal?: number;
    usedCount?: number;
    userUsedCount?: number;
  }) => {
    if (coupon.usageType === "SINGLE") return "1";
    const legacyScope = coupon.maxUsesScope || "PER_USER";
    const perUserLimit = coupon.maxUsesPerUser ?? (legacyScope === "PER_USER" ? coupon.maxUses : undefined);
    const globalLimit = coupon.maxUsesGlobal ?? (legacyScope === "GLOBAL" ? coupon.maxUses : undefined);
    const perUserRemaining = perUserLimit !== undefined
      ? Math.max(0, perUserLimit - (coupon.userUsedCount ?? 0))
      : undefined;
    const globalRemaining = globalLimit !== undefined
      ? Math.max(0, globalLimit - (coupon.usedCount ?? 0))
      : undefined;
    if (perUserRemaining === undefined && globalRemaining === undefined) return "N/A";
    if (perUserRemaining === undefined) return String(globalRemaining);
    if (globalRemaining === undefined) return String(perUserRemaining);
    return String(Math.min(perUserRemaining, globalRemaining));
  };

  const formatFixedParts = (value: number) => {
    const formatted = Number(value || 0).toLocaleString();
    const sign = formatted.startsWith("-") ? "-" : "";
    const unsigned = sign ? formatted.slice(1) : formatted;
    const match = unsigned.match(/^([^,.]+)(.*)$/);
    if (!match) return { main: formatted, tail: "" };
    return { main: `${sign}${match[1]}`, tail: match[2] || "" };
  };

  const isCouponSelected = useCallback((code: string) => {
    const normalized = String(code || "").trim().toUpperCase();
    if (!normalized) return false;
    return selectedCoupons.some((c) => c.code.toUpperCase() === normalized);
  }, [selectedCoupons]);

  const orderedAvailableCoupons = [...availableCoupons].sort((a, b) =>
    Number(!isCouponSelected(a.code) && couponExceedsSubtotal(a)) -
    Number(!isCouponSelected(b.code) && couponExceedsSubtotal(b)));

  const applyCoupon = async () => {
    if (!inputCouponCode.trim()) {
      setCouponError("");
      return;
    }
    const normalized = inputCouponCode.trim().toUpperCase();
    if (selectedCoupons.some((c) => c.code.toUpperCase() === normalized)) {
      setCouponError(t("confirmCouponSelection") ?? "Coupon already selected");
      return;
    }
    setApplyingCoupon(true);
    setCouponError("");
    try {
      const availableCartItems = items.filter((item) => !item.unavailable);
      const res = await api.post("/coupons/validate", {
        code: normalized,
        subtotal,
        deliveryFee,
        currencyId: selectedCurrency?._id,
        items: availableCartItems.map(toCheckoutItem),
      });
      const freeDelivery = Boolean(res.data.data?.freeDelivery);
      if (isPickup && freeDelivery) { setCouponError(t("pickupDeliveryCouponUnavailable")); return; }
      const discount = freeDelivery ? 0 : res.data.data?.discount || 0;
      const next = {
        code: normalized,
        discount,
        freeDelivery,
        discountType: res.data.data?.discountType,
        discountValue: res.data.data?.discountValue,
      };
      if (couponExceedsSubtotal(next)) {
        setCouponError(t("couponExceedsSubtotal"));
        return;
      }
      setAvailableCoupons((prev) => {
        const exists = prev.some((c) => String(c.code || "").toUpperCase() === normalized);
        if (exists) return prev;
        pendingCouponScrollToEnd.current = true;
        return [
          ...prev,
          {
            code: normalized,
            discount,
            freeDelivery,
            discountType: res.data.data?.discountType,
            discountValue: res.data.data?.discountValue,
            usageType: res.data.data?.usageType || "SINGLE",
            maxUses: res.data.data?.maxUses,
            maxUsesScope: res.data.data?.maxUsesScope,
            maxUsesPerUser: res.data.data?.maxUsesPerUser,
            maxUsesGlobal: res.data.data?.maxUsesGlobal,
            usedCount: res.data.data?.usedCount ?? 0,
            userUsedCount: res.data.data?.userUsedCount ?? 0,
          },
        ];
      });
      setSelectedCoupons((prev) => {
        const filtered = prev.filter((c) => c.code.toUpperCase() !== normalized);
        if (!allowMultipleCoupons) return [next];
        return [...filtered, next];
      });
      setInputCouponCode("");
      disableAutoApply();
    } catch (err: any) {
      const message = err?.response?.data?.message || t("invalidCoupon") || "Invalid coupon";
      setCouponError(message);
    } finally {
      setApplyingCoupon(false);
    }
  };

  const applyAvailableCoupon = (coupon: any) => {
    const nextCode = String(coupon.code || "").trim();
    if (!nextCode) return;
    const normalized = nextCode.toUpperCase();
    if (!isCouponSelected(nextCode) && couponExceedsSubtotal(coupon)) {
      setCouponError(t("couponExceedsSubtotal"));
      return;
    }
    setSelectedCoupons((prev) => {
      const exists = prev.some((c) => c.code.toUpperCase() === normalized);
      const filtered = prev.filter((c) => c.code.toUpperCase() !== normalized);
      if (exists) return filtered;
      const next = {
        code: nextCode,
        discount: coupon.discount || 0,
        freeDelivery: Boolean(coupon.freeDelivery),
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
      };
      if (!allowMultipleCoupons) return [next];
      return [...filtered, next];
    });
    setCouponError("");
    disableAutoApply();
  };

  const placeOrder = async (shamCashPaid = false) => {
    if (submissionInFlight.current) return;
    if (!user || (!isPickup && !selectedAddress) || !selectedBranch || !deliveryEstimate) return;
    if (checkoutBlocked) return;
    // if (!user.emailVerified) {
    //   checkoutSheetRef.current?.dismiss();
    //   router.push("/email-verification?returnTo=/(tabs)/cart" as any);
    //   return;
    // }
    if (hasUnavailableItems) {
      setCheckoutError(t("removeUnavailableItemsBeforeCheckout") ?? "Remove or replace unavailable items before checkout.");
      return;
    }
    submissionInFlight.current = true;
    setSubmitting(true);
    setCheckoutError(null);
    try {
      const payload = {
        fulfillmentType,
        ...(isPickup ? {} : { addressId: selectedAddress._id }),
        expectedDeliveryFee: deliveryFee,
        paymentMethod,
        currencyId: selectedCurrency?._id,
        acceptReplacements,
        couponCodes: selectedCoupons.length ? selectedCoupons.map((c) => c.code) : undefined,
        items: items.filter((i) => !i.unavailable).map(toCheckoutItem),
      };
      const payloadKey = JSON.stringify(payload);
      if (shamCashPaid && (!shamCashPayment || paymentMethod !== "SHAM_CASH" || shamCashPayment.payloadKey !== payloadKey ||
        shamCashPayment.amount !== orderTotal || shamCashPayment.currency?.exchangeRate !== selectedCurrency?.exchangeRate)) {
        setShamCashPayment(null);
        setCheckoutError(t("shamCashReviewChanged"));
        return;
      }
      const [settingsRes, estimateRes] = await Promise.all([
        api.get("/settings"),
        api.post("/orders/delivery-estimate", { fulfillmentType, ...(isPickup ? {} : { addressId: selectedAddress._id }) }),
      ]);
      const latestSettings = settingsRes.data.data || null;
      const latestEstimate = estimateRes.data.data || null;
      const latestDeliveryFee = Number(latestEstimate?.deliveryFee || 0);
      const deliveryChanged = latestDeliveryFee !== Number(deliveryFee || 0);
      const couponPolicyChanged =
        Boolean(latestSettings?.allowMultipleCoupons ?? false) !== allowMultipleCoupons && selectedCoupons.length > 1;
      setSettings(latestSettings);
      setDeliveryEstimate(latestEstimate);
      if (subtotal < roundAmount(Number(latestSettings?.minimumOrderAmount ?? 0))) {
        setShamCashPayment(null);
        setCheckoutError(t("minimumOrderAddMore"));
        return;
      }
      if (deliveryChanged || couponPolicyChanged) {
        setShamCashPayment(null);
        setSelectedCoupons([]);
        setAvailableCoupons([]);
        setCheckoutError(
          deliveryChanged
            ? (t("deliveryFeeUpdatedReviewTotal") ?? "Delivery fee changed. Please review the updated total before placing the order.")
            : (t("settingsUpdatedReviewTotal") ?? "Checkout settings changed. Please review the updated total before placing the order.")
        );
        return;
      }
      if (paymentMethod === "SHAM_CASH" && !shamCashPaid) {
        setShamCashPayment({ amount: orderTotal, currency: selectedCurrency, payloadKey });
        return;
      }
      const res = await api.post("/orders", payload);
      const created = res?.data?.data;
      setSuccessOrder(created);
      setSuccessOrderId(created?._id || created?.id || null);
      setShamCashPayment(null);
      setCheckoutSuccess(true);
      clear();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || "Could not place order";
      setCheckoutError(msg);
    } finally {
      submissionInFlight.current = false;
      setSubmitting(false);
    }
  };

  const debugResetAnimations = () => {
    setCheckoutSuccess(false);
    setShowSuccessContent(false);
    setHideFooter(false);
    contentAnim.setValue(1);
    footerAnim.setValue(1);
    addressAnim.setValue(1);
    paymentAnim.setValue(1);
    successAnim.setValue(0);
    successContentAnim.setValue(0);
    footerPaddingAnim.setValue(footerHeight + 14);
  };

  const customFooter = (props: any) => {
    if (hideFooter || shamCashPayment) return null;
    return (
      <BottomSheetFooter {...props}>
        <Animated.View
          onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}
          style={{
            paddingHorizontal: 16,
            paddingVertical: 12,
            backgroundColor: palette.surface,
            borderTopWidth: 1,
            borderColor: palette.border,
            gap: 10,
            opacity: footerAnim,
            // transform: [
            //   { translateX: footerAnim.interpolate({ inputRange: [0, 1], outputRange: [-200, 0] }) },
            // ],
          }}
        >
          <View style={{ gap: 5, position: 'relative' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[styles.sheetText, { fontWeight: '700', }]}>
                {t("subtotal")}
              </Text>

              <View style={[styles.subtotalPriceStack, { flexDirection: 'row', gap: 5, alignItems: 'baseline' }]}>
                {hasPromotionalSubtotal ? (
                  <Money style={[styles.sheetOldPrice, { marginBottom: 0 }]} amount={originalSubtotal} currency={selectedCurrency} />
                ) : null}
                {/* <Text weight="bold" style={[styles.sheetSubtotalValue]}>
                  {formatMoney(subtotal, selectedCurrency)}
                </Text> */}
                <Money style={[styles.sheetSubtotalValue, { fontWeight: 700 }]} amount={subtotal} currency={selectedCurrency} />
              </View>
            </View>

            {couponDiscountTotal > 0 && <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[styles.sheetText, { fontWeight: '700' }]}>
                {t("discount")}
              </Text>
              {/* <Text style={styles.sheetText}>
                {couponDiscountTotal > 0
                  ? `-${formatMoney(couponDiscountTotal, selectedCurrency)}`
                  : formatMoney(0, selectedCurrency)}
              </Text> */}

              {couponDiscountTotal > 0 && <Money style={[styles.sheetText]} amount={couponDiscountTotal} currency={selectedCurrency} negative />}
            </View>}

            {/* {walletInsufficient && (
                <Text style={[styles.sheetText, { color: "red" }]}>
                  {t("balance")}: {formatSelectedWalletBalance(walletBalance)}
                </Text>
              )} */}

            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[styles.sheetText, { fontWeight: '700' }]}>
                {t("deliveryFee")}
              </Text>
              {hasFreeDeliveryCoupon ? (
                <Text style={styles.sheetText}>
                  {t("freeDelivery") ?? "Free delivery"}
                </Text>
              ) : (
                <Money style={[styles.sheetText]} amount={effectiveDeliveryFee || 0} currency={selectedCurrency} />
              )}
            </View>

            {/* {!hasFreeDeliveryCoupon && <DeliveryPricingDetails pricing={deliveryEstimate?.deliveryPricing} currency={selectedCurrency} />} */}

            {checkoutError ? <Text style={styles.errorText}>{checkoutError}</Text> : null}
            {belowMinimumOrder ? <Text style={styles.errorText}>{t("minimumOrderAddMore")}</Text> : null}

          </View>
          <View>
            <StoreClosedNotice status={deliveryEstimate?.openingStatus} />
            <TouchableOpacity
              style={[styles.primaryBtn, ((!isPickup && !selectedAddress) || !selectedBranch || !deliveryEstimate || submitting || walletInsufficient || checkoutLoading || checkoutBlocked) && { opacity: 0.8 }]}
              onPress={() => void placeOrder()}
              disabled={(!isPickup && !selectedAddress) || !selectedBranch || !deliveryEstimate || submitting || walletInsufficient || checkoutLoading || checkoutBlocked}
            >
              <View style={{ width: '100%', flexDirection: "row", alignItems: 'center', justifyContent: 'center', gap: 10 }}>
                <Text style={[styles.primaryBtnText, { textAlign: 'center' }]}>
                  {submitting ? t("placingOrder") : t("placeOrder")}
                </Text>
                {!submitting && <>
                  <Text style={[styles.primaryBtnText, { textAlign: 'center' }]}>
                    •
                  </Text>
                  <Money style={[styles.primaryBtnText]} amount={orderTotal} currency={selectedCurrency} />
                </>
                }

                {/* {!submitting && selectedCurrency?.symbol.en != "USD" && <Text style={[styles.primaryBtnText, { fontSize: 14, textAlign: 'center', opacity: 0.6, textDecorationLine: "line-through", lineHeight: 14 }]}>
                {formatMoney(orderTotal * 100, selectedCurrency)}
              </Text>} */}

                {submitting && <ActivityIndicator color={'#fff'} size={'small'} style={{}} />}
              </View>

              {/* </View> */}
            </TouchableOpacity>
          </View>
        </Animated.View>
      </BottomSheetFooter>
    );
  };

  return (
    <>
      <Screen>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <Text weight="bold" style={styles.title}>{t("cart")}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
            {/* {user && <TouchableOpacity onPress={() => router.push("/points")} accessibilityRole="button" accessibilityLabel={t("myCoupons")}>
            <Ionicons name="ticket-outline" size={24} color={palette.accent} />
          </TouchableOpacity>} */}
            {items.length > 0 &&
              <TouchableOpacity onPress={confirmClear}>
                <Text style={{ color: palette.accent, fontWeight: 'bold' }}>{t("clearCart")}</Text>
              </TouchableOpacity>
            }
          </View>
        </View>

        {items.length === 0 ? (
          <View style={styles.emptyBox}>
            <View style={styles.successIcon}>
              <LottieView
                autoPlay
                loop
                style={{ width: 100, height: 100 }}
                source={require("../assets/cart_empty_recolored.json")}
                onAnimationFinish={() => {
                  return;
                }}
              />
            </View>
            <Text weight="bold" style={styles.emptyTitle}>{t("emptyCartTitle") ?? "Your cart is empty"}</Text>
            <Text style={styles.emptyText}>{t("emptyCartCopy") ?? "Add items to your cart to see them here."}</Text>

            <TouchableOpacity style={styles.browseBtn} onPress={() => { router.replace("/(tabs)/store") }}>
              <Text weight="bold" style={styles.browseBtnText}>{t("startBrowsing") ?? "Start browsing"}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={items}
            keyExtractor={cartItemKey}
            ItemSeparatorComponent={CartItemSeparator}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.accent} />}
            renderItem={renderCartItem}
          />
        )}

        {items.length > 0 && <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>{t("subtotal")}</Text>
          <View style={styles.subtotalPriceStack}>
            {hasPromotionalSubtotal ? (
              // <Text style={styles.totalOldValue}>{formatMoney(originalSubtotal, selectedCurrency)}</Text>
              <Money style={styles.totalOldValue} amount={originalSubtotal} currency={selectedCurrency} />
            ) : null}
            {/* <Text weight="bold" style={styles.totalValue}>{formatMoney(subtotal, selectedCurrency)}</Text> */}

            <Money style={styles.totalValue} amount={subtotal} currency={selectedCurrency} />
          </View>
        </View>}
        {items.length > 0 && <CartCouponTeaser active={isFocused && !checkoutOpen} refreshing={refreshing} />}
        {items.length > 0 && belowMinimumOrder ? (
          <MinimumOrderBanner subtotal={subtotal} minimum={minimumOrderAmount} />
        ) : null}
        {user && items.length > 0 && !settingsLoading && !settings ? (
          <Text style={styles.cartWarning}>{t("cartSettingsUnavailable")}</Text>
        ) : null}
        {hasUnavailableItems ? (
          <Text style={styles.cartWarning}>
            {t("removeUnavailableItemsBeforeCheckout") ?? "Remove or replace unavailable items before checkout."}
          </Text>
        ) : null}

        {items.length > 0 && <View style={{ paddingBottom: 16, flexDirection: 'row', gap: 5 }}>
          {/* <Button title={t("clearCart")} onPress={confirmClear} secondary /> */}
          {user ? (
            cartSyncLoading ? (
              <TouchableOpacity
                style={[styles.buttonCta, { flex: 1, opacity: 0.6 }]}
                disabled={true}
                onPress={openCheckout}
              >
                <Text style={styles.buttonCtaText}>
                  <ActivityIndicator size='small' color='#fff' />
                </Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[styles.buttonCta, { flex: 1 }, checkoutBlocked && { opacity: 0.6 }]}
                onPress={openCheckout} disabled={checkoutBlocked}
              >
                <Text style={styles.buttonCtaText}>{t("checkout")}</Text>
              </TouchableOpacity>
            )
          ) : (
            // <Button title={t("loginToCheckout") ?? "Login to checkout"} onPress={() => router.push("/auth/login")} />
            <TouchableOpacity
              style={[styles.buttonCta, { flex: 1 }, hasUnavailableItems && { opacity: 0.6 }]}
              onPress={() => router.push("/auth/login")} disabled={hasUnavailableItems}
            >
              <Text style={styles.buttonCtaText}>{t("loginToCheckout")}</Text>
            </TouchableOpacity>
          )}
        </View>}
      </Screen>

      <BottomSheetModal
        ref={sheetRef}
        snapPoints={["35%"]}
        enablePanDownToClose
        backdropComponent={renderBackdrop}
        onDismiss={() => setPendingRemove(null)}
        backgroundStyle={{ backgroundColor: palette.card, borderRadius: 20 }}
        handleIndicatorStyle={{ backgroundColor: palette.muted }}
      >
        <BottomSheetView style={styles.sheetContainer}>
          <Text weight="bold" style={styles.sheetTitle}>{t("confirmRemove") ?? "Remove item?"}</Text>
          <Text style={styles.sheetText}>{t("confirmRemoveCopy") ?? "Are you sure you want to remove this item from your cart?"}</Text>
          <TouchableOpacity style={styles.checkRow} onPress={toggleSkip}>
            <View style={[styles.checkbox, skipConfirm && styles.checkboxChecked]}>
              {skipConfirm ? <Text weight="bold" style={styles.checkboxMark}>✓</Text> : null}
            </View>
            <Text weight="bold" style={styles.checkLabel}>{t("dontAskAgain") ?? "Don't ask again"}</Text>
          </TouchableOpacity>
          <View style={styles.sheetActions}>
            <TouchableOpacity style={[styles.sheetButton, styles.sheetButtonSecondary]} onPress={handleCancel}>
              <Text weight="bold" style={styles.sheetButtonTextSecondary}>{t("no") ?? "No"}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.sheetButton, styles.sheetButtonPrimary]} onPress={handleRemoveConfirmed}>
              <Text weight="bold" style={styles.sheetButtonTextPrimary}>{t("yes") ?? "Yes"}</Text>
            </TouchableOpacity>
          </View>
        </BottomSheetView>
      </BottomSheetModal>

      <BottomSheetModal
        ref={clearSheetRef}
        snapPoints={["30%"]}
        enablePanDownToClose
        backdropComponent={renderBackdrop}
        backgroundStyle={{ backgroundColor: palette.card, borderRadius: 20 }}
        handleIndicatorStyle={{ backgroundColor: palette.muted }}
      >
        <BottomSheetView style={styles.sheetContainer}>
          <Text weight="bold" style={styles.sheetTitle}>{t("confirmClearCart") ?? "Clear cart?"}</Text>
          <Text style={[styles.sheetText, { marginBottom: 20 }]}>{t("confirmClearCartCopy") ?? "This will remove all items from your cart."}</Text>
          <View style={styles.sheetActions}>
            <TouchableOpacity style={[styles.sheetButton, styles.sheetButtonSecondary]} onPress={() => clearSheetRef.current?.dismiss()}>
              <Text weight="bold" style={styles.sheetButtonTextSecondary}>{t("no") ?? "No"}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.sheetButton, styles.sheetButtonPrimary]} onPress={handleClearConfirmed}>
              <Text weight="bold" style={styles.sheetButtonTextPrimary}>{t("yes") ?? "Yes"}</Text>
            </TouchableOpacity>
          </View>
        </BottomSheetView>
      </BottomSheetModal>

      <BottomSheetModal
        ref={checkoutSheetRef}
        // snapPoints={checkoutSnapPoints}
        enablePanDownToClose={!submitting}
        backdropComponent={renderCheckoutBackdrop}
        enableDynamicSizing
        maxDynamicContentSize={windowHeight * 0.82}
        footerComponent={customFooter}
        onDismiss={() => {
          setSubmitting(false);
          setShamCashPayment(null);
          setCheckoutSuccess(false);
          setShowSuccessContent(false);
          setHideFooter(false);
          setSuccessOrderId(null);
          setSuccessOrder(null);
          setCheckoutOpen(false);
          setShowCouponOptions(false);
          setInputCouponCode("");
          setSelectedCoupons([]);
          setAvailableCoupons([]);
          setCouponsLoading(false);
          resetAutoApply();
          setCouponError("");
          setApplyingCoupon(false);
        }}
        backgroundStyle={{ backgroundColor: palette.card, borderRadius: 20 }}
        handleIndicatorStyle={{ backgroundColor: palette.muted }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{ flex: 1 }}
        >
          <BottomSheetScrollView
            showsVerticalScrollIndicator={false}
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingBottom: 0 }}
          >
            <Animated.View style={{ paddingBottom: shamCashPayment ? 24 : footerPaddingAnim }}>
              {!showSuccessContent && shamCashPayment && (
                <ShamCashPaymentStep amount={shamCashPayment.amount} currency={shamCashPayment.currency}
                  busy={submitting} error={checkoutError}
                  onCancel={() => { if (!submissionInFlight.current) { setShamCashPayment(null); setCheckoutError(null); } }}
                  onPaid={() => void placeOrder(true)} />
              )}

              {showSuccessContent && (
                <Animated.View
                  style={[
                    styles.successWrap,
                    {
                      opacity: successContentAnim,
                      transform: [
                        { translateY: successContentAnim.interpolate({ inputRange: [0, 1], outputRange: [-20, 0] }) },
                      ],
                    },
                  ]}
                >
                  <Animated.View style={[
                    styles.successIcon,
                    {
                      transform: [{ scale: successAnim }],
                      opacity: successAnim,
                    },
                  ]}>
                    {!successOrder?.cancelledByCustomer ? (<LottieView
                      ref={successLottieRef}
                      loop={false}
                      style={{ width: 200, height: 200 }}
                      source={require("../assets/orderSuccess.json")}
                      onAnimationFinish={() => {
                        successLottieRef.current?.play(145, 145);
                      }}
                    />
                    ) : (
                      <LottieView
                        autoPlay
                        loop
                        style={{ width: 120, height: 120 }}
                        source={require("../assets/orderCancelled.json")}
                      />)}
                  </Animated.View>
                  <Text weight="bold" style={styles.successTitle}>{successOrder?.cancelledByCustomer ? (isRTL ? "\u062a\u0645 \u0625\u0644\u063a\u0627\u0621 \u0627\u0644\u0637\u0644\u0628" : "Order cancelled") : (t("orderPlaced") ?? "Order placed!")}</Text>
                  {!successOrder?.cancelledByCustomer && successOrder?.openingStatus?.isOpen !== false && <Text style={styles.successText}>{successOrder?.fulfillmentType === "PICKUP" ? t("pickupOrderPlaced") : t("orderPlacedCopy")}</Text>}
                  {successOrder && <View style={{ width: "100%" }}>
                    <OrderCancellation cartpage ordersPage={false} order={successOrder} onUpdate={setSuccessOrder} />
                  </View>}

                  <TouchableOpacity style={[styles.primaryBtn, { width: '100%' }]} onPress={() => {
                    checkoutSheetRef.current?.dismiss();
                    if (successOrderId) {
                      router.push(`/orders/${successOrderId}`);
                    } else {
                      router.replace("/(tabs)/orders");
                    }
                  }}>
                    <Text style={styles.primaryBtnText}>{t("trackOrder") ?? "Track order"}</Text>
                  </TouchableOpacity>

                </Animated.View>
              )}

              {!showSuccessContent && !shamCashPayment && (
                <Animated.View
                  onLayout={(event) => setContentHeight(event.nativeEvent.layout.height)}
                  style={{
                    opacity: contentAnim,
                    // transform: [
                    //   { translateX: contentAnim.interpolate({ inputRange: [0, 1], outputRange: [80, 0] }) },
                    // ],
                  }}
                >
                  <Animated.View
                    style={{
                      opacity: contentAnim,
                      // transform: [
                      //   { translateX: contentAnim.interpolate({ inputRange: [0, 1], outputRange: [-80, 0] }) },
                      // ],
                    }}
                  >
                    <Text weight="bold" style={[styles.sheetTitle, { paddingTop: 16, paddingHorizontal: 16 }]}>{t("checkout")}</Text>
                  </Animated.View>

                  <View style={{ paddingHorizontal: 16 }}>
                    <FulfillmentChoice value={fulfillmentType} branch={selectedBranch} loading={branchLoading} disabled={submitting || applyingCoupon} onChange={next => {
                      if (next === fulfillmentType) return;
                      setFulfillmentType(next); setDeliveryEstimate(null); setSelectedCoupons([]); setAvailableCoupons([]);
                      setCheckoutError(null); setShowAddresses(false); setShamCashPayment(null); setCouponError(""); resetAutoApply();
                    }} />
                  </View>
                  {!isPickup && <Animated.View
                    style={{
                      marginBottom: 14,
                      paddingHorizontal: 16,
                      opacity: addressAnim,
                      // transform: [
                      //   { translateX: addressAnim.interpolate({ inputRange: [0, 1], outputRange: [-80, 0] }) },
                      // ],
                    }}
                  >
                    <View style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      backgroundColor: palette.surface,
                      padding: 10,
                      borderTopLeftRadius: 20,
                      borderTopRightRadius: 20, marginBottom: -2
                    }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <Text weight="medium" style={styles.section}>
                          {t("address")}
                        </Text>
                        {addressesLoading && (
                          <ActivityIndicator size='small' color={palette.accent} />
                        )}
                      </View>

                      {!showAddresses ? (
                        <TouchableOpacity style={styles.addressBtn} onPress={() => { if (addresses.length == 0) { router.push("/addresses") } else { setShowAddresses(true) } }}>
                          <Text weight="bold" style={styles.addressBtnText}>{selectedAddress ? t("change") ?? "Change address" : t("Add") ?? "Add"}</Text>
                        </TouchableOpacity>
                      ) : (
                        <View style={{ flexDirection: 'row', gap: 10 }}>
                          <TouchableOpacity style={styles.addressBtn} onPress={() => { setShowAddresses(false) }}>
                            <Text weight="bold" style={styles.addressBtnText}>{t("cancel") ?? "Cancel"}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.addressBtn} onPress={() => { router.push("/addresses") }}>
                            <Text weight="bold" style={styles.addressBtnText}>{t("manageAddresses") ?? "Manage addresses"}</Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>

                    {!showAddresses && !selectedAddress &&
                      <View style={styles.addressBox}>
                        <View style={{
                          backgroundColor: palette.card,
                          padding: 10,
                          borderRadius: 20,
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          alignItems: 'center'
                        }}>
                          <View>
                            <Text style={styles.addressText}>{t("noAddresses") ?? "No saved addresses"}</Text>
                          </View>
                        </View>
                      </View>
                    }

                    {!showAddresses && selectedAddress &&
                      <View style={styles.addressBox}>
                        <View style={{
                          backgroundColor: palette.card,
                          padding: 10,
                          borderRadius: 20,
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          alignItems: 'center'
                        }}>
                          <View>
                            <Text weight="bold" style={styles.addressLabel}>{selectedAddress.label}</Text>
                            <Text style={styles.addressText}>{selectedAddress.address}</Text>
                          </View>
                          <View style={{ alignItems: 'center' }}>
                            <Text weight="bold" style={styles.distance}>{distanceKm.toLocaleString()} {t('km')}</Text>
                          </View>
                        </View>
                      </View>
                    }

                    {!addressesLoading && showAddresses && (
                      <View style={styles.addressBox}>
                        <View style={{
                          backgroundColor: palette.card,
                          padding: 10,
                          borderRadius: 20,
                          gap: 5
                        }}>
                          {addresses.map((addr) => (
                            <TouchableOpacity
                              key={addr._id}
                              style={[styles.pillRow, selectedAddress?._id === addr._id && [styles.pillRowActive, { paddingEnd: 30 }]]}
                              onPress={() => { setSelectedAddress(addr); setShowAddresses(false) }}
                            >
                              {selectedAddress?._id === addr._id && <FontAwesome name="check" size={20} color={palette.accent} style={[styles.selectedTick, { end: 5 }]} />}
                              <Text weight="bold" style={styles.addressLabel}>{addr.label}</Text>
                              <Text style={styles.addressText}>{addr.address}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      </View>
                    )}

                  </Animated.View>}

                  <Animated.View
                    style={{
                      paddingHorizontal: 16,
                      opacity: paymentAnim,
                      // transform: [
                      //   { translateX: paymentAnim.interpolate({ inputRange: [0, 1], outputRange: [-80, 0] }) },
                      // ],
                    }}
                  >
                    <View style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      backgroundColor: palette.surface,
                      padding: 10,
                      borderTopLeftRadius: 20,
                      borderTopRightRadius: 20,
                    }}>
                      <Text weight="medium" style={styles.section}>{t("paymentMethod") ?? "Payment"}</Text>
                      {!showPaymentOptions ? (
                        <TouchableOpacity style={styles.addressBtn} onPress={() => setShowPaymentOptions(true)}>
                          <Text weight="bold" style={styles.addressBtnText}>{t("change") ?? "Change"}</Text>
                        </TouchableOpacity>
                      ) :
                        <TouchableOpacity style={styles.addressBtn} onPress={() => setShowPaymentOptions(false)}>
                          <Text weight="bold" style={styles.addressBtnText}>{t("cancel") ?? "Cancel"}</Text>
                        </TouchableOpacity>
                      }
                    </View>

                    {!showPaymentOptions ? (
                      <View style={styles.addressBox}>
                        <View style={[{
                          backgroundColor: palette.card,
                          padding: 10,
                          borderRadius: 20
                        },
                        paymentMethod === "WALLET" && { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
                        ]}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                            {paymentMethod === 'WALLET' ?
                              <Entypo name="wallet" size={20} color={palette.accentSoft} />
                              : paymentMethod === 'SHAM_CASH' ?
                                <Image source={require("../assets/shamcash.png")} style={{ width: 25, height: 25, objectFit: 'contain' }} />
                                :
                                // <FontAwesome6 name="money-bill" size={20} color={palette.text} />
                                <Image source={require("../assets/bill.png")} style={{ width: 25, height: 25, objectFit: 'contain' }} />
                            }
                            <Text weight="bold" style={{ color: palette.text }}>
                              {paymentMethod === 'WALLET' ? t('wallet') : paymentMethod === 'SHAM_CASH' ? t('shamCash') : t(isPickup ? 'cashOnPickup' : 'cashOnDelivery')}
                            </Text>
                          </View>


                          {paymentMethod === "WALLET" && (
                            <View style={{ flexDirection: 'row', gap: 5, alignItems: 'baseline' }}>
                              {!walletLoading && walletInsufficient && <FontAwesome6 name="circle-exclamation" size={14} color="#ff5555" />}
                              {walletLoading ? (
                                <ActivityIndicator color={palette.accent} size="small" />
                              ) : (<>
                                <Text style={[{ fontWeight: '700' }, !walletLoading && walletInsufficient && { color: '#ff5555' }]}>
                                  {t("balance")}:
                                  {/* {formatSelectedWalletBalance(walletBalance)} */}
                                </Text>
                                <Money style={[{ fontWeight: '700' }, !walletLoading && walletInsufficient && { color: '#ff5555' }]} amount={walletBalance} currency={selectedCurrency} />
                              </>
                              )}
                            </View>
                          )}
                        </View>
                      </View>
                    ) : (
                      <View style={styles.addressBox}>
                        <View style={{
                          backgroundColor: palette.card,
                          padding: 10,
                          borderRadius: 20,
                          gap: 5
                        }}>
                          {paymentMethods.map((method) => (
                            <TouchableOpacity
                              key={method}
                              style={[styles.pillRow, { flexDirection: 'row', alignItems: 'center', gap: 10 }, paymentMethod === method && styles.pillRowActive]}
                              onPress={() => selectPaymentMethod(method)}
                            >
                              {paymentMethod === method &&
                                <FontAwesome name="check" size={20} color={palette.accent} style={[styles.selectedTick, { top: 10 }, { right: 5 }]} />
                              }
                              {method === 'WALLET' ?
                                <Entypo name="wallet" size={24} color={palette.accentSoft} />
                                : method === 'SHAM_CASH' ?
                                  <Image source={require("../assets/shamcash.png")} style={{ width: 25, height: 25, objectFit: 'contain' }} />
                                  :
                                  // <FontAwesome6 name="money-bill" size={20} color={palette.text} />
                                  <Image source={require("../assets/bill.png")} style={{ width: 25, height: 25, objectFit: 'contain' }} />
                              }

                              <Text weight="bold" style={[styles.pillText, paymentMethod === method && styles.pillTextActive]}>
                                {method === 'WALLET' ? t('wallet') : method === 'SHAM_CASH' ? t('shamCash') : t(isPickup ? 'cashOnPickup' : 'cashOnDelivery')}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      </View>
                    )}
                  </Animated.View>

                  <Animated.View
                    style={{
                      paddingHorizontal: 16,
                      opacity: paymentAnim,
                      // transform: [
                      //   { translateX: paymentAnim.interpolate({ inputRange: [0, 1], outputRange: [-80, 0] }) },
                      // ],
                    }}
                  >
                    <View style={{ marginTop: 12 }}>
                      <View style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        backgroundColor: palette.surface,
                        padding: 10,
                        borderTopLeftRadius: 20,
                        borderTopRightRadius: 20,
                      }}>
                        <Text weight="medium" style={styles.section}>{t("coupons") ?? "Coupons"}</Text>
                        {!showCouponOptions ? (
                          <TouchableOpacity style={styles.addressBtn} onPress={() => setShowCouponOptions(true)}>
                            <Text weight="bold" style={styles.addressBtnText}>{t("change") ?? "Change"}</Text>
                          </TouchableOpacity>
                        ) : (
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                            <TouchableOpacity style={styles.addressBtn} onPress={() => setShowCouponOptions(false)}>
                              <Text weight="bold" style={styles.addressBtnText}>{t("done") ?? "Done"}</Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </View>

                      {!showCouponOptions ? (
                        <View style={styles.addressBox}>
                          <View style={{
                            backgroundColor: palette.card,
                            padding: 10,
                            borderRadius: 20,
                            gap: 6
                          }}>
                            {selectedCoupons.length ? (
                              <View style={styles.couponList}>
                                {selectedCoupons.map((c) => (
                                  <View key={c.code} style={[styles.couponPill]}>
                                    <Text style={styles.couponPillText}>{c.code}</Text>
                                    <Text style={styles.couponPillMeta}>{renderCouponMetaApplied(c)}</Text>
                                  </View>
                                ))}
                              </View>
                            ) : couponsLoading ? (
                              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                                <ActivityIndicator size="small" color={palette.accent} />
                              </View>
                            ) : (
                              <Text style={styles.sheetText}>{t("couponNoneSelected")}</Text>
                            )}
                          </View>
                        </View>
                      ) : (
                        <View style={styles.addressBox}>
                          <View style={{
                            backgroundColor: palette.card,
                            borderRadius: 20,
                            gap: 8
                          }}>

                            <View style={[styles.couponPill, styles.couponInputPill, { paddingTop: 8, paddingLeft: 8 }]}>
                              {couponError &&
                                <FontAwesome6 name="circle-exclamation" size={16} color="#ff5555" />
                              }
                              <TextInput
                                style={[styles.couponInput, { flex: 1, }, couponError && { borderWidth: 1, borderColor: '#ff5555' }]}
                                placeholder={t("couponCode") ?? "Code"}
                                placeholderTextColor={palette.muted}
                                value={inputCouponCode}
                                onChangeText={(value) => {
                                  setInputCouponCode(value);
                                  setCouponError("");
                                  disableAutoApply();
                                }}
                                autoCapitalize="sentences"
                              />
                              <TouchableOpacity style={styles.couponApplyBtn} onPress={applyCoupon} disabled={applyingCoupon}>
                                {applyingCoupon ? (
                                  <ActivityIndicator size="small" color={palette.accent} />
                                ) : (
                                  <Text weight="bold" style={styles.addressBtnText}>{t("apply") ?? "Apply"}</Text>
                                )}
                              </TouchableOpacity>
                            </View>

                            <GestureScrollView
                              ref={couponScrollRef}
                              horizontal
                              style={styles.couponScroll}
                              showsHorizontalScrollIndicator={false}
                              contentContainerStyle={styles.couponSlider}
                              keyboardShouldPersistTaps="handled"
                              nestedScrollEnabled
                            >
                              {couponsLoading && (
                                <View style={[styles.couponPill, styles.couponLoadingPill, styles.couponSlide]}>
                                  <ActivityIndicator size="small" color={palette.accent} />
                                  <Text style={styles.sheetText}>{t("loading") ?? "Loading"}...</Text>
                                </View>
                              )}
                              {orderedAvailableCoupons.map((c) => (
                                // {isCouponSelected(c.code) &&}
                                <Pressable key={c._id || c.code}
                                  style={[styles.wrapper, styles.couponSlide]}
                                  disabled={!isCouponSelected(c.code) && couponExceedsSubtotal(c)}
                                  accessibilityRole="button"
                                  accessibilityState={{ disabled: !isCouponSelected(c.code) && couponExceedsSubtotal(c), selected: isCouponSelected(c.code) }}
                                  onPress={() => applyAvailableCoupon(c)}>
                                  <View style={styles.coupon}>
                                    <View style={{ flexDirection: 'row', alignItems: c.discountType === "FIXED" ? 'baseline' : 'center' }}>
                                      <Text style={styles.percent}>
                                        {c.freeDelivery
                                          ? renderCouponUsesLeft(c)
                                          : c.discountType === "FIXED"
                                            ? (() => {
                                              // Fixed coupon values are already denominated in the selected currency.
                                              const parts = formatFixedParts(Number(c.discountValue ?? convertFromPrimary(c.discount ?? 0, selectedCurrency)));
                                              return (
                                                <>
                                                  {parts.main}
                                                  {parts.tail ? <Text style={styles.percentMinor}>{parts.tail}</Text> : null}
                                                </>
                                              );
                                            })()
                                            : renderCouponMetaDb(c)}
                                      </Text>
                                      {!c.freeDelivery && c.discountType == "PERCENT" && <View style={{ gap: 0 }}>
                                        <Text style={styles.percentSign}>%</Text>
                                        <Text style={styles.off}>{t("off") ?? "OFF"}</Text>
                                      </View>}
                                      {!c.freeDelivery && c.discountType == "FIXED" && <View style={{ gap: 0 }}>
                                        <Text style={styles.percentSign}>{selectedCurrency ? formatMoney(1, selectedCurrency).replace(/[0-9.,\s]/g, "") : t('syp')}</Text>
                                      </View>}
                                    </View>

                                    <Text style={styles.subtitle} numberOfLines={1}>
                                      {c.freeDelivery ? (t("freeDelivery") ?? "Free delivery") : (t("discount") ?? "Discount")} {c.assignedProductName && ` - ${c.assignedProductName}`}
                                    </Text>

                                    {/* <Text style={styles.subtitle}>DISCOUNT COUPON</Text> */}

                                    {/* Side cuts */}
                                    <View style={[styles.cut, styles.leftCut]} />
                                    <View style={[styles.cut, styles.rightCut]} />
                                    {isCouponSelected(c.code) &&
                                      <View style={[styles.selectedTick, { top: -5 }, { right: -5 }, { width: 20, height: 20, borderRadius: 10, backgroundColor: palette.accent }]}>
                                        <FontAwesome name="check" size={18} color={'#fff'} />
                                      </View>
                                    }
                                  </View>

                                  <View style={styles.couponBottom}>
                                    <Text style={styles.buttonText}>
                                      {isCouponSelected(c.code) ? (t("used") ?? "Used") : couponExceedsSubtotal(c) ? t("couponUnavailable") : (t("use") ?? "Use")}
                                    </Text>
                                  </View>

                                  {(!isCouponSelected(c.code) && couponExceedsSubtotal(c)) && <View style={styles.disabledOverlay}></View>}
                                </Pressable>
                              ))}
                            </GestureScrollView>

                          </View>
                        </View>
                      )}
                    </View>
                  </Animated.View>

                  <Animated.View style={{
                    paddingHorizontal: 16,
                    opacity: paymentAnim,
                    marginTop: 12
                  }}>
                    <ReplacementPreference value={acceptReplacements} onValueChange={setAcceptReplacements} disabled={submitting} />
                  </Animated.View>
                </Animated.View>
              )}
            </Animated.View>
          </BottomSheetScrollView>
        </KeyboardAvoidingView>
      </BottomSheetModal>
    </>
  );
}

const createStyles = (palette: any, isRTL: boolean, isDark: boolean) =>
  StyleSheet.create({
    title: {
      color: palette.text,
      fontSize: 22,
      textAlign: isRTL ? "right" : "left",
      fontWeight: "900",
      lineHeight: 28
    },
    row: {
      backgroundColor: palette.card,
      borderRadius: 20,
      padding: 12,
      borderWidth: 1,
      borderColor: palette.border,
      flexDirection: "row",
      justifyContent: "space-between",
    },
    cartItem: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 12,
      paddingBottom: 10,
      borderBottomWidth: 1,
      borderBottomColor: '#dedede'
    },
    cartItemUnavailable: {
      // opacity: 0.72,
    },
    itemTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      flexWrap: "wrap",
    },
    itemRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      flexWrap: "wrap",
      justifyContent: 'space-between'
    },
    itemImageWrap: {
      width: 72,
      height: 72,
      borderRadius: 12,
      // borderWidth: 1,
      // borderColor: palette.border,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    },
    itemImage: {
      width: "100%",
      height: "100%",
      resizeMode: "cover",
    },
    cartItemBody: {
      // borderWidth: 1,
    },
    name: { color: palette.text, textAlign: isRTL ? "right" : "left" },
    muted: { color: palette.muted, textAlign: isRTL ? "right" : "left" },
    priceRow: {
      // flexDirection: "row",
      // alignItems: "baseline",
      // gap: 8,
      // flexWrap: "wrap",
      // borderWidth:1
    },
    oldItemPrice: {
      color: palette.muted,
      opacity: 0.8,
      fontSize: 14,
      textDecorationLine: "line-through",
      lineHeight: 14,
      marginBottom: 2
    },
    newItemPrice: {
      color: palette.text,
      fontSize: 14,
      lineHeight: 14,
    },
    unavailableBadge: {
      backgroundColor: isDark ? "#4a1f1f" : "#fee2e2",
      borderColor: isDark ? "#7f1d1d" : "#fecaca",
      borderWidth: 1,
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    unavailableBadgeText: {
      color: isDark ? "#fecaca" : "#991b1b",
      fontSize: 11,
    },
    unavailableText: {
      color: isDark ? "#fecaca" : "#991b1b",
      fontSize: 12,
      marginTop: 4,
      textAlign: isRTL ? "right" : "left",
    },
    cartWarning: {
      color: isDark ? "#fecaca" : "#991b1b",
      backgroundColor: isDark ? "#4a1f1f" : "#fee2e2",
      borderColor: isDark ? "#7f1d1d" : "#fecaca",
      borderWidth: 1,
      borderRadius: 10,
      padding: 10,
      marginBottom: 12,
      textAlign: isRTL ? "right" : "left",
    },
    link: { color: palette.accent },
    totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: 'center', marginVertical: 12 },
    totalLabel: { color: palette.text, fontWeight: '700', fontSize: 16, lineHeight: 16 },
    totalValue: { color: palette.text, fontSize: 16, lineHeight: 16 },
    totalOldValue: {
      color: palette.muted,
      fontSize: 12,
      textDecorationLine: "line-through",
      lineHeight: 12,
      marginBottom: 2
    },
    subtotalPriceStack: {
      alignItems: "flex-end",
      // gap: 2,
    },
    sheetOldPrice: {
      color: isDark ? palette.text : palette.muted,
      fontSize: 12,
      textDecorationLine: "line-through",
      lineHeight: 12,
    },
    sheetSubtotalValue: {
      color: palette.text,
    },
    itemActions: {
      alignItems: "center",
      gap: 10,
      flexDirection: 'row',
      borderWidth: 1,
      borderRadius: 30,
      borderColor: palette.border,
      paddingVertical: 4,
      paddingHorizontal: 10,
    },
    removeFromCartBtn: {
      // width: 36,
      // height: 36,
      // borderRadius: 10,
      // backgroundColor: palette.accent,
      // alignItems: "center",
      // justifyContent: "center",
    },
    replaceBtn: {
      minHeight: 36,
      borderRadius: 10,
      backgroundColor: palette.surface,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: palette.border,
      paddingHorizontal: 10,
    },
    replaceBtnText: {
      color: palette.text,
      fontSize: 12,
    },
    removeFromCartIcon: {
      width: 20,
      height: 20,
      objectFit: 'contain',
      tintColor: '#fff'
    },
    emptyBox: {
      alignItems: "center",
      gap: 8,
      flex: 1,
      justifyContent: 'center'
    },
    emptyTitle: { color: palette.text, fontSize: 18 },
    emptyText: { color: palette.muted, textAlign: "center" },
    browseBtn: {
      backgroundColor: palette.accent,
      paddingVertical: 10,
      paddingHorizontal: 16,
      borderRadius: 10,
      marginTop: 4,
    },
    browseBtnText: { color: "#fff" },
    sheetContainer: { padding: 16 },
    sheetTitle: { color: palette.text, fontSize: 18, marginBottom: 20, },
    section: {
      fontSize: 14,
      color: palette.text
    },
    buttonCta: {
      paddingVertical: 14,
      borderRadius: 14,
      alignItems: "center",
      backgroundColor: palette.accent,
      shadowColor: palette.accent,
      shadowOpacity: isDark ? 0.3 : 0.15,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 4 },
    },
    buttonCtaText: { color: "#fff", fontSize: 16, fontWeight: "900" },
    sheetText: { color: palette.text, fontWeight: "700" },
    sheetActions: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
    sheetButton: {
      flex: 1, paddingBottom: 12,
      paddingTop: 12, borderRadius: 12, alignItems: "center", borderWidth: 1, borderColor: palette.border
    },
    sheetButtonSecondary: { backgroundColor: palette.surface },
    sheetButtonPrimary: { backgroundColor: palette.accent, borderColor: palette.accent },
    sheetButtonTextPrimary: { color: "#fff" },
    sheetButtonTextSecondary: { color: palette.text },
    checkRow: { flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 20 },
    checkbox: {
      width: 22,
      height: 22,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: palette.border,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: palette.card,
    },
    checkboxChecked: { borderColor: palette.accent, backgroundColor: palette.accentSoft },
    checkboxMark: { color: palette.text },
    checkLabel: { color: palette.text, },
    addressBox: {
      gap: 4,
      borderBottomLeftRadius: 20,
      borderBottomRightRadius: 20,
      borderWidth: 4,
      borderColor: palette.surface,
      backgroundColor: palette.surface,
    },
    addressLabel: { color: palette.text, textAlign: isRTL ? "right" : "left" },
    distance: {
      fontSize: 14,
      color: palette.text
    },
    oldDistance: {
      fontSize: 12,
      color: palette.text,
      textDecorationLine: "line-through",
    },
    addressText: { color: palette.text, textAlign: isRTL ? "right" : "left" },
    addressBtn: {
      paddingVertical: 5,
      paddingHorizontal: 10,
      borderRadius: 10,
      // borderWidth: 1,
      borderColor: palette.border,
      alignItems: "center",
      backgroundColor: palette.card,
    },
    addressBtnText: { color: palette.accent },
    // Keep native scroll coordinates consistent, then mirror the track and restore each card.
    couponScroll: { direction: "ltr", transform: [{ scaleX: isRTL ? -1 : 1 }] },
    couponSlider: { direction: "ltr", flexDirection: "row", gap: COUPON_CARD_GAP, paddingHorizontal: 8 },
    couponSlide: { direction: isRTL ? "rtl" : "ltr", transform: [{ scaleX: isRTL ? -1 : 1 }], position: 'relative' },
    couponInput: {
      // width: 90,
      // height: 30,
      color: palette.text,
      padding: 10,
      borderRadius: 15,
      backgroundColor: palette.background
    },
    couponInputPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      padding: 0
    },
    couponLoadingPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    couponApplyBtn: {
      paddingVertical: 4,
      paddingHorizontal: 8,
      borderRadius: 8,
    },
    couponPill: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between'
    },
    couponPillActive: { backgroundColor: palette.accent, borderColor: palette.accent },
    couponPillText: { color: palette.text, fontWeight: "700" },
    couponPillMeta: { color: palette.text, fontWeight: "700" },
    couponList: { flexDirection: 'column', flexWrap: "wrap", gap: 8 },
    pillRow: {
      padding: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.border,
      // backgroundColor: palette.surface,
    },
    pillRowActive: { borderColor: palette.accent, position: 'relative', backgroundColor: isDark ? palette.surface : "rgba(249,115,22,0.10)", },
    selectedTick: { position: 'absolute', top: 5 },
    pillText: { color: palette.text, textAlign: isRTL ? "right" : "left" },
    pillTextActive: { color: palette.text },
    primaryBtn: {
      paddingVertical: 14,
      // paddingVertical: 5,
      paddingHorizontal: 10,
      borderRadius: 14,
      alignItems: "center",
      backgroundColor: palette.accent,
      shadowColor: palette.accent,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 4 },
      flexDirection: 'row',
      justifyContent: 'center',
      gap: 5
    },
    primaryBtnText: { color: "#fff", fontSize: 16, fontWeight: '900', lineHeight: 22 },
    errorText: { color: "#ef4444", fontWeight: "600" },
    successWrap: {
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 15,
      paddingVertical: 12,
      gap: 10,
    },
    successIcon: {
      width: 120,
      height: 120,
      alignItems: "center",
      justifyContent: "center",
      // borderRadius: 60,
      // backgroundColor: "#16a34a",
      marginBottom: 6,
      // shadowColor: "#16a34a",
      // shadowOpacity: 0.35,
      // shadowRadius: 12,
      // shadowOffset: { width: 0, height: 6 },
      // elevation: 6,
    },
    successRing: {
      position: "absolute",
      width: 136,
      height: 136,
      borderRadius: 68,
      borderWidth: 2,
      borderColor: "rgba(22,163,74,0.35)",
    },
    successCheck: {
      width: 44,
      height: 22,
      borderLeftWidth: 6,
      borderBottomWidth: 6,
      borderColor: "#fff",
      transform: [{ rotate: "-45deg" }],
      marginTop: 4,
    },
    successTitle: { color: palette.text, fontSize: 20, textAlign: "center", lineHeight: 30 },
    successText: { color: palette.muted, fontSize: 12, lineHeight: 18, textAlign: "center", fontWeight: '600' },
    debugRow: {
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 4,
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    debugBtn: {
      paddingVertical: 6,
      paddingHorizontal: 10,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    debugBtnText: { color: palette.muted, fontSize: 12 },



    wrapper: {
      marginTop: 10,
      marginBottom: 15,
      // overflow: "hidden",
      backgroundColor: palette.accent,
      maxWidth: COUPON_CARD_MAX_WIDTH,
      borderRadius: 10,
      // // iOS shadow
      // shadowColor: "#000",
      // shadowOffset: { width: 0, height: 6 },
      // shadowOpacity: 0.25,
      // shadowRadius: 10,

      // // Android shadow
      // elevation: 8,
    },

    coupon: {
      backgroundColor: palette.surface,
      padding: 15,
      alignItems: "center",
      position: "relative",
      borderRadius: 10,
    },

    disabledOverlay: {
      position: 'absolute',
      // borderWidth: 1,
      width: '100%',
      height: '100%',
      backgroundColor: '#fff',
      opacity: 0.4
    },

    percent: {
      fontSize: 48,
      fontWeight: "800",
      color: palette.accent,
      lineHeight: 52,
    },
    percentMinor: {
      fontSize: 20,
      fontWeight: "700",
      color: palette.accent,
      lineHeight: 24,
    },

    percentSign: {
      fontSize: 20,
      fontWeight: "700",
      color: palette.accent,
      lineHeight: 20
    },

    off: {
      fontSize: 16,
      fontWeight: "700",
      color: palette.accent,
      lineHeight: 16
    },

    subtitle: {
      fontSize: 10,
      opacity: 0.8,
      letterSpacing: 1,
      textTransform: 'uppercase',
      color: palette.text
    },
    couponProductName: {
      fontSize: 10,
      color: palette.text,
      opacity: 0.7,
      textAlign: "center",
    },

    cut: {
      width: 20,
      height: 10,
      borderRadius: 10,
      position: "absolute",
      left: '50%',
      marginLeft: 5,
    },

    check: {
      position: "absolute",
      right: 10,
      top: 10,
    },

    leftCut: {
      top: -5,
      backgroundColor: palette.card,
    },

    rightCut: {
      bottom: -5,
      backgroundColor: palette.accent,
    },

    couponBottom: {
      padding: 2,
      alignItems: "center",
      flexDirection: 'row',
      gap: 5,
      justifyContent: 'center',
      backgroundColor: palette.accent,
      borderBottomRightRadius: 10,
      borderBottomLeftRadius: 10,
    },
    buttonText: {
      color: '#fff',
      fontWeight: '700'
    }
  });


export default function CustomerCartScreen() {
  const { user, loading } = useAuth();
  const { palette } = useTheme();
  const { isRTL } = useI18n();
  const router = useRouter();
  if (loading) return null;
  if (!user) return <Screen><View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 16, padding: 24 }}>
    <Feather name="lock" size={28} color={palette.accent} />
    <Text style={{ color: palette.text, textAlign: "center", fontSize: 18, lineHeight: 26 }}>{isRTL ? "\u0623\u0646\u0634\u0626 \u062d\u0633\u0627\u0628\u0627\u064b \u0644\u0631\u0624\u064a\u0629 \u0627\u0644\u0623\u0633\u0639\u0627\u0631" : "Create an account to see prices"}</Text>
    <TouchableOpacity onPress={() => router.push("/auth/register")} style={{ backgroundColor: palette.accent, paddingHorizontal: 22, paddingVertical: 12, borderRadius: 14 }}><Text style={{ color: "#fff", fontWeight: "800" }}>{isRTL ? "\u0625\u0646\u0634\u0627\u0621 \u062d\u0633\u0627\u0628" : "Create an account"}</Text></TouchableOpacity>
  </View></Screen>;
  return <CartScreen />;
}
