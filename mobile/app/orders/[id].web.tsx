import OrderReplacementBalance from "../../components/OrderReplacementBalance";
import { formatQuantity } from "../../lib/productUnits";
import OrderCancellation from "../../components/OrderCancellation";
import { DeviceEventEmitter } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Feather from "@expo/vector-icons/Feather";
import Text from "../../components/Text";
import api from "../../lib/api";
import { useTheme } from "../../lib/theme";
import { useI18n } from "../../lib/i18n";
import { useCurrency } from "../../lib/currency";

export default function OrderDetailWeb() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();
  const { palette } = useTheme();
  const { t, isRTL } = useI18n();
  const { formatMoney } = useCurrency();
  const styles = useMemo(() => createStyles(palette, isRTL), [palette, isRTL]);
  const [order, setOrder] = useState<any>(null);
  const addressLabel =
    order?.addressRef && typeof order.addressRef === "object" ? order.addressRef.label : "";

  const getOrderItemKey = (item: any, index: number) => {
    const productId =
      typeof item?.product === "string"
        ? item.product
        : item?.product?._id ?? item?.product?.id;

    if (productId) return `${productId}-${index}`;
    if (item?._id) return `${item._id}-${index}`;

    return `${item?.product?.name ?? "item"}-${item?.price ?? 0}-${item?.quantity ?? 0}-${index}`;
  };

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener("shopico:notification", () => {
      if (orderId) void api.get(`/orders/${orderId}`).then(res => setOrder(res.data.data || {})).catch(() => {});
    });
    return () => sub.remove();
  }, [orderId]);

  useEffect(() => {
    if (!orderId) return;
    api.get(`/orders/${orderId}`).then((res) => setOrder(res.data.data || {}));
  }, [orderId]);

  if (!order) return null;
  const orderCurrency = typeof order.currency === "object" ? order.currency : undefined;
  const orderItems = Array.isArray(order.items) ? order.items : [];
  const totalDiscount = Math.max(0, Number(order.discount || 0));
  const deliveryDiscount = Math.min(totalDiscount, Math.max(0, Number(order.deliveryDiscount || 0)));
  const productDiscount = Math.max(0, totalDiscount - deliveryDiscount);
  const orderNumber = String(order._id || orderId || "").slice(-6);
  const orderStatus = String(order.status || "");
  const orderAddress = order.address || "-";

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)/orders")} style={styles.backBtn}
          accessibilityRole="button" accessibilityLabel={isRTL ? "\u0631\u062c\u0648\u0639" : "Back"}>
          <Feather name={isRTL ? "arrow-right" : "arrow-left"} size={21} color={palette.text} />
        </TouchableOpacity>
        <Text style={styles.title}>{t("order")} {"\u2066"}#{orderNumber}{"\u2069"}</Text>
      </View>

      <View style={styles.notice}>
        <Text style={styles.noticeText}>
          {t("mapNotSupported") ?? "Map preview is not available on web."}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <OrderCancellation cartpage={false} ordersPage order={order} onUpdate={setOrder} />
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t("status") ?? "Status"}</Text>
          <Text style={styles.sectionValue}>{order.fulfillmentType === "PICKUP" && orderStatus === "DELIVERED" ? t("pickupCollected") : orderStatus ? t(orderStatus) : "-"}</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t(order.fulfillmentType === "PICKUP" ? "pickupLocation" : "delivery")}</Text>
          {addressLabel ? <Text style={styles.sectionLabel}>{addressLabel}</Text> : null}
          <Text style={styles.sectionValue}>{orderAddress}</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t("items") ?? "Items"}</Text>
          {orderItems.map((item: any, index: number) => (
            <View key={getOrderItemKey(item, index)} style={styles.itemRow}>
              <Text style={styles.itemName}>
                {formatQuantity(Math.max(0, (item?.quantity || 0) - (item?.refundedQuantity || 0)), item, isRTL)} x {item?.product?.name || item?.product || t("product") || "Product"}
                {!!item?.refundedQuantity && ` (${t("refundedQuantity")}: ${formatQuantity(item.refundedQuantity, item, isRTL)})`}
              </Text>
              <Text style={styles.itemPrice}>{formatMoney((item?.price || 0) * Math.max(0, (item?.quantity || 0) - (item?.refundedQuantity || 0)), orderCurrency)}</Text>
            </View>
          ))}
        </View>
        <View style={styles.card}>
          <View style={styles.itemRow}>
            <Text style={styles.sectionLabel}>{t("subtotal")}</Text>
            <Text style={styles.sectionValue}>{formatMoney(order.subtotal || 0, orderCurrency)}</Text>
          </View>
          <View style={styles.itemRow}>
            <Text style={styles.sectionLabel}>{t("deliveryFee")}</Text>
            <Text style={styles.sectionValue}>{formatMoney(order.deliveryFee || 0, orderCurrency)}</Text>
          </View>
          {productDiscount > 0 && <View style={styles.itemRow}>
            <Text style={styles.sectionLabel}>{t("discount")}</Text>
            <Text style={[styles.sectionValue, { color: palette.accent }]}>−{formatMoney(productDiscount, orderCurrency)}</Text>
          </View>}
          {deliveryDiscount > 0 && <View style={styles.itemRow}>
            <Text style={styles.sectionLabel}>{t("deliveryFeeDiscount")}</Text>
            <Text style={[styles.sectionValue, { color: palette.accent }]}>−{formatMoney(deliveryDiscount, orderCurrency)}</Text>
          </View>}
              <OrderReplacementBalance order={order} currency={orderCurrency} />
          <Text style={styles.sectionTitle}>{t("total") ?? "Total"}</Text>
          <Text style={styles.sectionValue}>{formatMoney(order.total || 0, orderCurrency)}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (palette: any, isRTL: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: palette.background },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 16,
      paddingTop: 10,
    },
    backBtn: {
      width: 42,
      height: 42,
      borderRadius: 14,
      backgroundColor: palette.card,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: palette.border,
    },
    title: { color: palette.text, fontSize: 18, fontWeight: "800" },
    notice: {
      margin: 16,
      padding: 12,
      borderRadius: 12,
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
    },
    noticeText: { color: palette.muted, fontSize: 12, fontWeight: "600" },
    content: { paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
    card: {
      backgroundColor: palette.card,
      borderRadius: 16,
      padding: 14,
      borderWidth: 1,
      borderColor: palette.border,
      gap: 8,
    },
    sectionTitle: { color: palette.muted, fontSize: 12, fontWeight: "700" },
    sectionLabel: { color: palette.text, fontSize: 14, fontWeight: "800" },
    sectionValue: { color: palette.text, fontSize: 14, fontWeight: "700" },
    itemRow: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
    itemName: { color: palette.text, fontWeight: "700" },
    itemPrice: { color: palette.text, fontWeight: "800" },
  });
