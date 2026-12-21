import FulfillmentChoice, { type FulfillmentType } from "../components/FulfillmentChoice";
import ReplacementPreference from "../components/ReplacementPreference";
import DeliveryPricingDetails from "../components/DeliveryPricingDetails";
import type { DeliveryPricing } from "../lib/deliveryPricing";
import StoreClosedNotice, { type OpeningStatus } from "../components/StoreClosedNotice";
import { TextInput } from "../components/TextInput";
import { roundAmount } from "../lib/productUnits";
import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { View, StyleSheet, TouchableOpacity, ActivityIndicator, ScrollView } from "react-native";
import Button from "../components/Button";
import Screen from "../components/Screen";
import Text from "../components/Text";
import { useCart } from "../lib/cart";
import { useAuth } from "../lib/auth";
import api, { getBranchId } from "../lib/api";
import { useTheme } from "../lib/theme";
import { useI18n } from "../lib/i18n";
import { useCurrency } from "../lib/currency";

type SavedAddress = { _id: string; address: string; lat: number; lng: number; label: string; updatedAt?: string; createdAt?: string };

export default function Checkout() {
  const { items, clear } = useCart();
  const router = useRouter();
  const { user } = useAuth();
  const [fulfillmentType, setFulfillmentType] = useState<FulfillmentType>("DELIVERY");
  const isPickup = fulfillmentType === "PICKUP";
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [selected, setSelected] = useState<SavedAddress | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"CASH_ON_DELIVERY" | "SHAM_CASH" | "BANK_TRANSFER" | "WALLET">("WALLET");
  const [settings, setSettings] = useState<any>();
  const [selectedBranch, setSelectedBranch] = useState<any | null>(null);
  const [couponCode, setCouponCode] = useState("");
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [couponFreeDelivery, setCouponFreeDelivery] = useState(false);
  const [availableCoupons, setAvailableCoupons] = useState<any[]>([]);
  const [autoApplyDisabled, setAutoApplyDisabled] = useState(false);
  const [couponError, setCouponError] = useState("");
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [deliveryLoading, setDeliveryLoading] = useState(false);
  const [deliveryAttempt, setDeliveryAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [acceptReplacements, setAcceptReplacements] = useState(true);
  const [orderError, setOrderError] = useState("");
  const [deliveryEstimate, setDeliveryEstimate] = useState<{ distanceKm: number; deliveryFee: number; deliveryPricing?: DeliveryPricing | null; openingStatus?: OpeningStatus } | null>(null);
  const { palette } = useTheme();
  const { t, isRTL } = useI18n();
  const { formatMoney, primaryCurrency, selectedCurrency } = useCurrency();
  const styles = useMemo(() => createStyles(palette, isRTL), [palette, isRTL]);

  useEffect(() => {
    api.get("/settings").then((res) => setSettings(res.data.data));
    (async () => {
      const branchId = await getBranchId();
      if (!branchId) {
        setSelectedBranch(null);
        return;
      }
      const res = await api.get("/branches/public");
      const list = res.data.data || [];
      const match = list.find((b: any) => b._id === branchId);
      setSelectedBranch(match || null);
    })().catch(() => setSelectedBranch(null));
  }, []);

  const loadAddresses = useCallback(() => {
    if (!user) return;
    api
      .get("/addresses")
      .then((res) => {
        const list: SavedAddress[] = res.data.data || [];
        const sorted = [...list].sort((a, b) => {
          const aTime = new Date(a.updatedAt || a.createdAt || 0).getTime();
          const bTime = new Date(b.updatedAt || b.createdAt || 0).getTime();
          return bTime - aTime;
        });
        setAddresses(sorted);
        setSelected((prev) => {
          if (prev) {
            const match = sorted.find((a) => a._id === prev._id);
            if (match) return match;
          }
          return sorted[0] || null;
        });
      })
      .catch(() => {
        setAddresses([]);
        setSelected(null);
      });
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      loadAddresses();
    }, [loadAddresses])
  );

  useEffect(() => {
    if (!user) {
      router.replace("/auth/login");
      return;
    }
    if (!user.emailVerified) {
      router.replace("/email-verification?returnTo=/checkout" as any);
    }
  }, [user, router]);

  const subtotal = roundAmount(items.reduce((sum, i) => sum + roundAmount(i.price * i.quantity), 0));
  useEffect(() => {
    if (!user || (!isPickup && !selected) || !selectedBranch) {
      setDeliveryEstimate(null);
      setDeliveryLoading(false);
      return;
    }
    let cancelled = false;
    setDeliveryEstimate(null);
    setDeliveryLoading(true);
    setOrderError("");
    api
      .post("/orders/delivery-estimate", { fulfillmentType, ...(isPickup ? {} : { addressId: selected!._id }) })
      .then((res) => {
        if (!cancelled) setDeliveryEstimate(res.data.data || null);
      })
      .catch(() => {
        if (!cancelled) { setDeliveryEstimate(null); setOrderError(t("deliveryEstimateFailed")); }
      }).finally(() => { if (!cancelled) setDeliveryLoading(false); });
    return () => {
      cancelled = true;
    };
  }, [user, selected?._id, selectedBranch?._id, deliveryAttempt, fulfillmentType]);
  const distanceKm = deliveryEstimate?.distanceKm ?? 0;
  const deliveryFee = isPickup ? 0 : deliveryEstimate?.deliveryFee ?? 0;
  const effectiveDeliveryFee = couponFreeDelivery ? 0 : deliveryFee;
  const total = roundAmount(Math.max(0, subtotal + effectiveDeliveryFee - couponDiscount));
  const toOld = (value: number) => value * 100;
  const toCheckoutItem = (item: typeof items[number]) => ({
    productId: item.productId,
    variantId: item.variantId,
    unit: item.unit || "piece",
    quantity: item.quantity,
  });

  const fetchAvailableCoupons = useCallback(() => {
    if (!user) return;
    api
      .post("/coupons/available", {
        items: items.map(toCheckoutItem),
        subtotal,
        deliveryFee,
        currencyId: selectedCurrency?._id,
      })
      .then((res) => setAvailableCoupons((res.data.data || []).filter((coupon: any) => !isPickup || !coupon.freeDelivery)))
      .catch(() => setAvailableCoupons([]));
  }, [user, items, subtotal, deliveryFee, selectedCurrency?._id, fulfillmentType]);

  useEffect(() => {
    fetchAvailableCoupons();
  }, [fetchAvailableCoupons]);

  useEffect(() => {
    setCouponCode("");
    setCouponDiscount(0);
    setCouponFreeDelivery(false);
    setCouponError("");
    setAvailableCoupons([]);
  }, [selectedCurrency?._id]);

  useEffect(() => {
    if (autoApplyDisabled || couponCode.trim()) return;
    if (!availableCoupons.length) return;
    const sorted = availableCoupons.filter(coupon => (!isPickup || !coupon.freeDelivery) && !coupon.disabled).sort((a, b) => (b.discount || 0) - (a.discount || 0));
    const best = sorted[0];
    if (!best) return;
    setCouponCode(best.code || "");
    setCouponDiscount(best.discount || 0);
    setCouponFreeDelivery(Boolean(best.freeDelivery));
  }, [availableCoupons, autoApplyDisabled, couponCode]);

  const applyCoupon = async () => {
    if (!couponCode.trim()) {
      setCouponDiscount(0);
      setCouponError("");
      setCouponFreeDelivery(false);
      return;
    }
    setApplyingCoupon(true);
    setCouponError("");
    try {
      const res = await api.post("/coupons/validate", {
        code: couponCode.trim(),
        subtotal,
        deliveryFee,
        currencyId: selectedCurrency?._id,
        items: items.map(toCheckoutItem),
      });
      const freeDelivery = Boolean(res.data.data?.freeDelivery);
      if (isPickup && freeDelivery) { setCouponError(t("pickupDeliveryCouponUnavailable")); return; }
      const discount = freeDelivery ? 0 : res.data.data?.discount || 0;
      setCouponDiscount(discount);
      setCouponFreeDelivery(freeDelivery);
      setAutoApplyDisabled(true);
    } catch (err: any) {
      const message = err?.response?.data?.message || t("invalidCoupon") || "Invalid coupon";
      setCouponDiscount(0);
      setCouponFreeDelivery(false);
      setCouponError(message);
    } finally {
      setApplyingCoupon(false);
    }
  };

  const applyAvailableCoupon = (coupon: any) => {
    if (isPickup && coupon.freeDelivery) { setCouponError(t("pickupDeliveryCouponUnavailable")); return; }
    setCouponCode(coupon.code || "");
    setCouponDiscount(coupon.discount || 0);
    setCouponFreeDelivery(Boolean(coupon.freeDelivery));
    setCouponError("");
    setAutoApplyDisabled(true);
  };

  const removeCoupon = () => {
    setCouponCode("");
    setCouponDiscount(0);
    setCouponFreeDelivery(false);
    setCouponError("");
    setAutoApplyDisabled(true);
  };

  const placeOrder = async () => {
    if (!user) {
      router.push("/auth/login");
      return;
    }
    if (!user.emailVerified) {
      router.push("/email-verification?returnTo=/checkout" as any);
      return;
    }
    if ((!isPickup && !selected) || !selectedBranch || !deliveryEstimate || deliveryLoading || submitting) return;
    setSubmitting(true);
    setOrderError("");
    try {
      const latest = (await api.post("/orders/delivery-estimate", { fulfillmentType, ...(isPickup ? {} : { addressId: selected!._id }) })).data.data;
      if (!latest || !Number.isFinite(latest.deliveryFee)) throw new Error(t("deliveryEstimateFailed"));
      setDeliveryEstimate(latest);
      if (latest.deliveryFee !== deliveryEstimate.deliveryFee) {
        setCouponDiscount(0); setCouponFreeDelivery(false);
        setOrderError(t("deliveryFeeUpdatedReviewTotal"));
        return;
      }
      const response = await api.post("/orders", {
        fulfillmentType,
        ...(isPickup ? {} : { addressId: selected!._id }),
        expectedDeliveryFee: latest.deliveryFee,
        paymentMethod,
        acceptReplacements,
        couponCode: couponDiscount > 0 || couponFreeDelivery ? couponCode.trim() : undefined,
        items: items.map(toCheckoutItem),
      });
      clear();
      router.replace(`/orders/${response.data.data._id}` as any);
    } catch (error: any) {
      setOrderError(error?.response?.data?.message || error?.message || t("deliveryEstimateFailed"));
    } finally { setSubmitting(false); }
  };

  if (!user) return <Redirect href="/auth/register" />;

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
      <Text style={styles.title}>{t("checkout")}</Text>
      <FulfillmentChoice value={fulfillmentType} branch={selectedBranch} disabled={submitting || applyingCoupon} onChange={next => {
        if (next === fulfillmentType) return;
        setFulfillmentType(next); setDeliveryEstimate(null); setCouponCode(""); setCouponDiscount(0); setCouponFreeDelivery(false); setAvailableCoupons([]); setOrderError(""); setCouponError("");
      }} />
      {!isPickup && <>
      <Text style={styles.section}>{t("address")}</Text>
      <View style={styles.card}>
        {selected ? (
          <View style={styles.addressBox}>
            <Text style={styles.addressLabel}>{selected.label}</Text>
            <Text style={styles.addressText}>{selected.address}</Text>
            {/* <Text style={styles.mutedSmall}>
              {t("latitude")}: {selected.lat} | {t("longitude")}: {selected.lng}
            </Text> */}
          </View>
        ) : (
          <Text style={styles.muted}>{t("noAddresses") ?? "No addresses saved yet."}</Text>
        )}
        <TouchableOpacity style={styles.secondaryBtn} onPress={() => router.push("/addresses")}>
          <Text style={styles.secondaryText}>{selected ? t("change") ?? "Change address" : t("addAddress") ?? "Add address"}</Text>
        </TouchableOpacity>
      </View>
      </>}
      <View style={styles.card}>
        <Text style={styles.section}>{t("paymentMethod") ?? "Payment"}</Text>
        <View style={styles.row}>
          {["CASH_ON_DELIVERY", "SHAM_CASH", "BANK_TRANSFER", "WALLET"].map((method) => (
            <Text
              key={method}
              style={[styles.pill, paymentMethod === method && styles.pillActive]}
              onPress={() => setPaymentMethod(method as any)}
            >
              {method === "CASH_ON_DELIVERY" && isPickup ? t("cashOnPickup") : method}
            </Text>
          ))}
        </View>
      </View>
      <View style={styles.card}>
        <Text style={styles.section}>{t("coupon") ?? "Coupon"}</Text>
        {availableCoupons.length > 0 && (
          <View style={styles.couponList}>
            {availableCoupons.map((c) => (
              <TouchableOpacity
                key={c._id || c.code}
                style={[
                  styles.couponPill,
                  c.disabled && { opacity: 0.4 },
                  couponCode.trim().toUpperCase() === String(c.code || "").toUpperCase() && styles.couponPillActive,
                ]}
                disabled={Boolean(c.disabled)}
                onPress={() => applyAvailableCoupon(c)}
              >
                <Text style={styles.couponPillText}>{c.code}</Text>
                {c.freeDelivery ? (
                  <Text style={styles.couponPillMeta}>{t("freeDelivery") ?? "Free delivery"}</Text>
                ) : (
                  <Text style={styles.couponPillMeta}>-{formatMoney(Number(c.discount || 0), primaryCurrency)}</Text>
                )}
              </TouchableOpacity>
            ))}
          </View>
        )}
        <View style={styles.rowBetween}>
          <TextInput
            style={[styles.input, styles.half]}
            placeholder={t("couponCode") ?? "Enter code"}
            placeholderTextColor={palette.muted}
            value={couponCode}
            onChangeText={(value) => {
              setCouponCode(value);
              setCouponDiscount(0);
              setCouponFreeDelivery(false);
              setCouponError("");
              setAutoApplyDisabled(true);
            }}
            autoCapitalize="characters"
          />
          <TouchableOpacity style={styles.secondaryBtn} onPress={applyCoupon} disabled={applyingCoupon}>
            {applyingCoupon ? (
              <ActivityIndicator size="small" color={palette.accent} />
            ) : (
              <Text style={styles.secondaryText}>{t("apply") ?? "Apply"}</Text>
            )}
          </TouchableOpacity>
        </View>
        {(couponDiscount > 0 || couponFreeDelivery) ? (
          <TouchableOpacity style={styles.removeCouponBtn} onPress={removeCoupon}>
            <Text style={styles.removeCouponText}>{t("remove") ?? "Remove"}</Text>
          </TouchableOpacity>
        ) : null}
        {couponError ? <Text style={styles.errorText}>{couponError}</Text> : null}
        {couponFreeDelivery ? (
          <Text style={styles.muted}>
            {t("freeDelivery") ?? "Free delivery"} âœ“
          </Text>
        ) : null}
        {couponDiscount > 0 ? (
          <Text style={styles.muted}>
            {t("discount") ?? "Discount"}: -{formatMoney(couponDiscount, primaryCurrency)}
          </Text>
        ) : null}
      </View>
      <ReplacementPreference value={acceptReplacements} onValueChange={setAcceptReplacements} disabled={submitting} />
      <View style={styles.card}>
        {!isPickup && <Text style={styles.muted}>
          {t("distance")}: {distanceKm.toLocaleString()} {t("km")}
        </Text>}
        <Text style={styles.muted}>
          {t("subtotal")}: {formatMoney(subtotal, primaryCurrency)}
        </Text>
        <Text style={styles.mutedSmall}>
          {t("oldPrice")}: {formatMoney(toOld(subtotal), primaryCurrency)}
        </Text>
        <Text style={styles.muted}>
          {t("deliveryFee")}: {effectiveDeliveryFee == 0 ? (t("freeDelivery") ?? "Free") : formatMoney(effectiveDeliveryFee, primaryCurrency)}
        </Text>
        <Text style={styles.mutedSmall}>
          {t("oldPrice")}: {formatMoney(toOld(effectiveDeliveryFee), primaryCurrency)}
        </Text>
        {!isPickup && !couponFreeDelivery && <DeliveryPricingDetails pricing={deliveryEstimate?.deliveryPricing} currency={primaryCurrency} />}
        {couponDiscount > 0 && (
          <>
            <Text style={styles.muted}>
              {t("discount")}: -{formatMoney(couponDiscount, primaryCurrency)}
            </Text>
            <Text style={styles.mutedSmall}>
              {t("oldPrice")}: -{formatMoney(toOld(couponDiscount), primaryCurrency)}
            </Text>
          </>
        )}
        <Text style={styles.muted}>
          {t("total")}: {formatMoney(total, primaryCurrency)}
        </Text>
        <Text style={styles.mutedSmall}>
          {t("oldPrice")}: {formatMoney(toOld(total), primaryCurrency)}
        </Text>
      </View>
      <StoreClosedNotice status={deliveryEstimate?.openingStatus} />
      {orderError ? <Text style={{ color: "#dc2626", marginBottom: 12 }}>{orderError}</Text> : null}
      {!deliveryEstimate && !deliveryLoading && (isPickup || selected) && <Button title={t("retryDeliveryPricing")} secondary onPress={() => setDeliveryAttempt(value => value + 1)} />}
      <Button title={t("placeOrder")} onPress={placeOrder} disabled={deliveryLoading || submitting || !deliveryEstimate} />
      </ScrollView>
    </Screen>
  );
}

const createStyles = (palette: any, isRTL: boolean) =>
  StyleSheet.create({
    title: { color: palette.text, fontSize: 22, fontWeight: "800", marginBottom: 12, textAlign: isRTL ? "right" : "left" },
    card: {
      backgroundColor: palette.card,
      borderRadius: 12,
      padding: 14,
      borderWidth: 1,
      borderColor: palette.border,
      gap: 10,
      marginBottom: 12,
    },
    input: {
      backgroundColor: palette.surface,
      color: palette.text,
      borderRadius: 12,
      padding: 12,
      borderWidth: 1,
      borderColor: palette.border,
    },
    row: { flexDirection: "row", gap: 8 },
    rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    half: { flex: 1 },
    pill: { paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, color: palette.text, borderWidth: 1, borderColor: palette.border },
    pillActive: { backgroundColor: palette.accent, color: "#0f172a", borderColor: palette.accent },
    muted: { color: palette.muted },
    mutedSmall: { color: palette.muted, fontSize: 12 },
    couponList: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    couponPill: {
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 10,
      paddingVertical: 8,
      paddingHorizontal: 10,
      backgroundColor: palette.surface,
      gap: 2,
    },
    couponPillActive: { backgroundColor: palette.accent, borderColor: palette.accent },
    couponPillText: { color: palette.text, fontWeight: "700" },
    couponPillMeta: { color: palette.muted, fontSize: 12 },
    removeCouponBtn: {
      marginTop: 8,
      alignSelf: "flex-start",
      paddingVertical: 6,
      paddingHorizontal: 10,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    removeCouponText: { color: palette.muted, fontWeight: "700" },
    section: { color: palette.text, fontWeight: "800" },
    addressBox: { gap: 4, marginBottom: 8 },
    addressLabel: { color: palette.text, fontWeight: "700" },
    addressText: { color: palette.text },
    secondaryBtn: {
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      alignItems: "center",
    },
    secondaryText: { color: palette.accent, fontWeight: "700" },
    errorText: { color: "#ef4444", fontWeight: "600" },
  });
