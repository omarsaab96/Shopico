import OrderReplacementBalance from "../../components/OrderReplacementBalance";
import StoreClosedNotice from "../../components/StoreClosedNotice";
import { formatQuantity } from "../../lib/productUnits";
import OrderCancellation from "../../components/OrderCancellation";
import { DeviceEventEmitter } from "react-native";
import { useLocalSearchParams, useRouter, useFocusEffect } from "expo-router";
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import {
  View,
  StyleSheet,
  TouchableOpacity,
  AppState,
  Animated,
  useWindowDimensions,
  Image,
  Alert,
  Platform
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MapView, { Marker, Polyline } from "react-native-maps";
import MapViewDirections from "react-native-maps-directions";
import Constants from "expo-constants";
import Text from "../../components/Text";
import api from "../../lib/api";
import { useTheme } from "../../lib/theme";
import { useI18n } from "../../lib/i18n";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import Feather from '@expo/vector-icons/Feather';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import Entypo from "@expo/vector-icons/Entypo";
import EvilIcons from '@expo/vector-icons/EvilIcons';
import SimpleLineIcons from '@expo/vector-icons/SimpleLineIcons';
import Octicons from '@expo/vector-icons/Octicons';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import Ionicons from '@expo/vector-icons/Ionicons';
import Fontisto from '@expo/vector-icons/Fontisto';
import BottomSheet, { BottomSheetBackdrop, BottomSheetScrollView } from "@gorhom/bottom-sheet";
import LottieView from "lottie-react-native";
import { useCurrency } from "../../lib/currency";
import Money from "../../components/Money";

const MAP_FALLBACK = { latitude: 0, longitude: 0 };
const MAP_EDGE_PADDING = { top: 120, right: 50, bottom: 120, left: 50 };
const MAP_STYLE = [
  { elementType: "geometry", stylers: [{ color: "#f1f1f1" }] },
  { elementType: "labels.icon", stylers: [{ visibility: "off" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#7a7a7a" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#f1f1f1" }] },
  { featureType: "administrative", elementType: "geometry", stylers: [{ color: "#d6d6d6" }] },
  { featureType: "poi", elementType: "geometry", stylers: [{ color: "#e9e9e9" }] },
  { featureType: "poi", elementType: "labels.text.fill", stylers: [{ color: "#7a7a7a" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#ffffff" }] },
  { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#d7d7d7" }] },
  { featureType: "road", elementType: "labels.text.fill", stylers: [{ color: "#8a8a8a" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#dcdcdc" }] },
];

const appJson = require("../../app.json");
const expoCfg: any = Constants.expoConfig || (Constants as any).manifest || {};
const GOOGLE_MAPS_KEY =
  expoCfg?.android?.config?.googleMaps?.apiKey ||
  expoCfg?.ios?.config?.googleMapsApiKey ||
  appJson?.expo?.android?.config?.googleMaps?.apiKey ||
  appJson?.expo?.ios?.config?.googleMapsApiKey ||
  "";

export default function OrderDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();
  const mapRef = useRef<MapView>(null);
  const scrollY = useRef(new Animated.Value(0)).current;
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const { palette, isDark } = useTheme();
  const { t, isRTL, lang } = useI18n();
  const { formatMoney, getCurrencySymbol } = useCurrency();
  const styles = useMemo(() => createStyles(palette, isRTL, insets), [palette, isRTL, insets]);
  const fallbackLogo = isDark ? require("../../assets/shopico_logo.png") : require("../../assets/shopico_logo-black.png");

  // const mapHeight = useMemo(
  //   () =>
  //     scrollY.interpolate({
  //       inputRange: [0, 220],
  //       outputRange: [windowHeight * 0.7, windowHeight * 0.4],
  //       extrapolate: "clamp",
  //     }),
  //   [scrollY, windowHeight]
  // );
  const MAP_HEIGHT = windowHeight * 0.55;

  // const mapTranslateY = useMemo(
  //   () =>
  //     scrollY.interpolate({
  //       inputRange: [0, 220],
  //       outputRange: [0, -80],
  //       extrapolate: "clamp",
  //     }),
  //   [scrollY]
  // );

  // const mapScale = useMemo(
  //   () =>
  //     scrollY.interpolate({
  //       inputRange: [0, 220],
  //       outputRange: [1, 0.96],
  //       extrapolate: "clamp",
  //     }),
  //   [scrollY]
  // );

  const sheetRef = useRef<BottomSheet>(null);
  const snapPoints = useMemo(() => ["50%", "88%"], []);
  const renderBackdrop = useCallback(
    (props: any) => <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} />,
    []
  );
  const [order, setOrder] = useState<any>(null);
  const [branch, setBranch] = useState<any>(null);
  const [routeError, setRouteError] = useState(false);
  const [routeErrorMessage, setRouteErrorMessage] = useState<string | null>(null);
  const [routeDistance, setRouteDistance] = useState<number | null>(null);
  const [routeDuration, setRouteDuration] = useState<number | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const appStateRef = useRef(AppState.currentState);
  const addressLabel =
    order?.addressRef && typeof order.addressRef === "object" ? order.addressRef.label : "";
  const orderBranch =
    order?.branchId && typeof order.branchId === "object" ? order.branchId : branch;
  const branchName = orderBranch?.name || (t("branch") ?? "Branch");
  const driverName =
    order?.driverId && typeof order.driverId === "object"
      ? order.driverId.name || order.driverId.email || null
      : null;
  const driverRatingAverage =
    order?.driverId && typeof order.driverId === "object" ? Number(order.driverId.ratingAverage || 0) : 0;
  const driverRatingCount =
    order?.driverId && typeof order.driverId === "object" ? Number(order.driverId.ratingCount || 0) : 0;
  const hasRatedDriver = typeof order?.driverRating === "number";
  const [submittingRating, setSubmittingRating] = useState(false);

  const getOrderItemKey = useCallback((item: any, index: number) => {
    const productId =
      typeof item?.product === "string"
        ? item.product
        : item?.product?._id ?? item?.product?.id;

    if (productId) return `${productId}-${index}`;
    if (item?._id) return `${item._id}-${index}`;

    return `${item?.product?.name ?? "item"}-${item?.price ?? 0}-${item?.quantity ?? 0}-${index}`;
  }, []);

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener("shopico:notification", () => {
      if (orderId) void api.get(`/orders/${orderId}`).then(res => setOrder(res.data.data || {})).catch(() => { });
    });
    return () => sub.remove();
  }, [orderId]);

  useEffect(() => {
    if (!orderId) return;
    api.get(`/orders/${orderId}`).then((res) => {
      const payload = res.data.data || {};
      setOrder(payload);
      const branchId =
        typeof payload?.branchId === "string"
          ? payload.branchId
          : payload?.branchId?._id;
      const populatedBranch =
        payload?.branchId && typeof payload.branchId === "object" ? payload.branchId : null;

      if (populatedBranch) {
        setBranch(populatedBranch);
        return;
      }

      if (branchId) {
        api
          .get("/branches/public")
          .then((branchRes) => {
            const list = branchRes.data.data || [];
            const match = list.find((b: any) => b._id === branchId);
            if (match) setBranch(match);
          })
          .catch(() => setBranch(null));
      }
    });
  }, [orderId]);

  const toCoordinate = (lat?: number | string, lng?: number | string) => {
    const latNum = typeof lat === "string" ? Number(lat) : lat;
    const lngNum = typeof lng === "string" ? Number(lng) : lng;
    return Number.isFinite(latNum) && Number.isFinite(lngNum)
      ? { latitude: latNum as number, longitude: lngNum as number }
      : null;
  };

  const driverLocation = order?.driverLocation;
  const driverOrigin = toCoordinate(driverLocation?.lat, driverLocation?.lng);
  const branchOrigin = toCoordinate(orderBranch?.lat, orderBranch?.lng);
  const destination = order?.fulfillmentType === "PICKUP" ? null : toCoordinate(order?.lat, order?.lng);

  const effectiveOrigin =
    order?.status === "SHIPPING" && driverOrigin ? driverOrigin : branchOrigin;
  const showDriver = order?.status === "SHIPPING" && driverOrigin;

  const canUseDirections = Boolean(effectiveOrigin && destination && GOOGLE_MAPS_KEY && !routeError);
  const shouldDrawFallbackLine = Boolean(effectiveOrigin && destination && (!GOOGLE_MAPS_KEY || routeError));
  const routeOrigin = canUseDirections && effectiveOrigin ? effectiveOrigin : undefined;
  const routeDestination = canUseDirections && destination ? destination : undefined;
  const fallbackLineCoordinates = shouldDrawFallbackLine && effectiveOrigin && destination
    ? [effectiveOrigin, destination]
    : undefined;

  useEffect(() => {
    if (!effectiveOrigin || !destination) return;
    mapRef.current?.fitToCoordinates([effectiveOrigin, destination], {
      edgePadding: MAP_EDGE_PADDING,
      animated: true,
    });
  }, [effectiveOrigin?.latitude, effectiveOrigin?.longitude, destination?.latitude, destination?.longitude]);

  useEffect(() => {
    setRouteError(false);
    setRouteErrorMessage(null);
    setRouteDistance(null);
    setRouteDuration(null);
  }, [effectiveOrigin?.latitude, effectiveOrigin?.longitude, destination?.latitude, destination?.longitude]);

  const startPolling = useCallback(() => {
    if (pollRef.current) return;
    pollRef.current = setInterval(() => {
      if (!orderId) return;
      api.get(`/orders/${orderId}`).then((res) => {
        setOrder(res.data.data || {});
      });
    }, 5000);
  }, [orderId]);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const submitDriverRating = useCallback(async (rating: number) => {
    if (!orderId || rating < 1 || submittingRating) return;
    setSubmittingRating(true);
    try {
      const res = await api.post(`/orders/${orderId}/driver-rating`, { rating });
      setOrder(res.data.data || {});
    } catch (error: any) {
      const message = error?.response?.data?.message || error?.message || "Failed to submit rating";
      Alert.alert(t("networkError") ?? "Unable to reach the server", message);
    } finally {
      setSubmittingRating(false);
    }
  }, [orderId, submittingRating, t]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      appStateRef.current = nextState;
      if (nextState !== "active") {
        stopPolling();
        return;
      }
      if (order && ["PENDING", "PROCESSING", "SHIPPING"].includes(order.status)) {
        startPolling();
      }
    });
    return () => {
      sub.remove();
    };
  }, [order, startPolling, stopPolling]);

  useFocusEffect(
    useCallback(() => {
      if (order && ["PENDING", "PROCESSING", "SHIPPING"].includes(order.status)) {
        startPolling();
      }
      return () => stopPolling();
    }, [order, startPolling, stopPolling])
  );

  if (!order) return null;
  const orderCurrency = typeof order.currency === "object" ? order.currency : undefined;
  const orderItems = Array.isArray(order.items) ? order.items : [];
  const totalDiscount = Math.max(0, Number(order.discount || 0));
  const deliveryDiscount = Math.min(totalDiscount, Math.max(0, Number(order.deliveryDiscount || 0)));
  const productDiscount = Math.max(0, totalDiscount - deliveryDiscount);
  const orderNumber = String(order._id || orderId || "").slice(-6);
  const orderStatus = String(order.status || "");
  const orderAddress = order.address || "-";
  const deliveryDistanceKm = Number(order.deliveryDistanceKm || 0);

  const canRateDriver =
    orderStatus === "DELIVERED" &&
    Boolean(order.driverId);

  const formatOrderDate = (value?: string) => {
    if (!value) return "";

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";

    return date.toLocaleString(lang === "ar" ? "ar" : "en-US", {
      weekday: "long",
      month: "short",
      day: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  }

  return (
    <View style={styles.safe}>
      <View style={styles.root}>
        {/* <Animated.View style={[styles.mapWrap, { height: mapHeight }]}> */}
        <View
          style={[
            styles.mapWrap,
            {
              height: MAP_HEIGHT,
              // transform: [{ translateY: mapTranslateY }, { scale: mapScale }],
            },
          ]}
        >
          {orderStatus != 'CANCELLED' && orderStatus != 'DELIVERED' && <MapView
            ref={mapRef}
            style={styles.mapFull}
            customMapStyle={MAP_STYLE}
            initialRegion={{
              latitude: effectiveOrigin?.latitude ?? destination?.latitude ?? MAP_FALLBACK.latitude,
              longitude: effectiveOrigin?.longitude ?? destination?.longitude ?? MAP_FALLBACK.longitude,
              latitudeDelta: 0.08,
              longitudeDelta: 0.08,
            }}
          >
            {showDriver ? (
              <Marker coordinate={driverOrigin} title={t("driver") ?? "Driver"} anchor={{ x: 0.5, y: 1 }}>
                <View style={[styles.pin, styles.pinDriver]}>
                  <MaterialIcons name="delivery-dining" size={20} color="#000" />
                </View>
              </Marker>
            ) : null}
            {branchOrigin ? (
              <></>
              // <Marker coordinate={branchOrigin} title={t("branch") ?? "Branch"} anchor={{ x: 0.5, y: 1 }}>
              //   <View style={[styles.pin, styles.pinBranch]}>
              //     <Feather name="home" size={16} color="#fff" />
              //   </View>
              // </Marker>
            ) : null}
            {destination ? (
              <Marker coordinate={destination} title={t("destination") ?? "Destination"} anchor={{ x: 0.5, y: 1 }}>
                <View style={[styles.pin, styles.pinDestination]}>
                  <Feather name="home" size={16} color={palette.text} />
                </View>
              </Marker>
            ) : null}
            {routeOrigin && routeDestination ? (
              <MapViewDirections
                key={`${routeOrigin.latitude},${routeOrigin.longitude}-${routeDestination.latitude},${routeDestination.longitude}`}
                origin={routeOrigin}
                destination={routeDestination}
                apikey={GOOGLE_MAPS_KEY}
                strokeWidth={5}
                strokeColor={palette.accent}
                onReady={(result) => {
                  setRouteDistance(result.distance);
                  setRouteDuration(result.duration);
                  mapRef.current?.fitToCoordinates(result.coordinates, {
                    edgePadding: MAP_EDGE_PADDING,
                    animated: true,
                  });
                }}
                onError={(errorMessage) => {
                  setRouteError(true);
                  setRouteErrorMessage(String(errorMessage || "Directions error"));
                  console.warn("MapViewDirections error:", errorMessage);
                }}
              />
            ) : null}
            {fallbackLineCoordinates ? (
              <Polyline
                coordinates={fallbackLineCoordinates}
                strokeWidth={5}
                strokeColor={palette.accent}
              />
            ) : null}
          </MapView>}

          {orderStatus == 'CANCELLED' && <View style={[styles.mapFull, { justifyContent: 'center', alignItems: 'center' }]}>
            <LottieView
              autoPlay
              loop
              style={{ width: 120, height: 120 }}
              source={require("../../assets/orderCancelled.json")}
            />
            <Text>{isRTL ? "\u062a\u0645 \u0625\u0644\u063a\u0627\u0621 \u0637\u0644\u0628\u0643" : "Your order is cancelled..."}</Text>
          </View>}

          {orderStatus == 'DELIVERED' && <View style={[styles.mapFull, { justifyContent: 'center', alignItems: 'center' }]}>
            <LottieView
              autoPlay
              loop
              style={{ width: 120, height: 120 }}
              source={require("../../assets/orderDelivered.json")}
            />
            <Text>{order.fulfillmentType === "PICKUP" ? t("pickupCollected") : isRTL ? "\u062a\u0645 \u062a\u0648\u0635\u064a\u0644 \u0637\u0644\u0628\u0643" : "Your order has been delivered..."}</Text>
          </View>}

          <TouchableOpacity
            onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)/orders")}
            accessibilityRole="button"
            accessibilityLabel={isRTL ? "\u0631\u062c\u0648\u0639" : "Back"}
            style={styles.backBtn}
          >
            <Feather name={isRTL ? "arrow-right" : "arrow-left"} size={21} color={palette.text} />
          </TouchableOpacity>
        </View>

        <BottomSheet
          ref={sheetRef}
          index={0}
          snapPoints={snapPoints}
          enableDynamicSizing={false}
          enablePanDownToClose={false}
          // backdropComponent={renderBackdrop}
          backgroundStyle={styles.bottomSheetBg}
          handleIndicatorStyle={styles.bottomSheetHandle}
        >
          <BottomSheetScrollView
            contentContainerStyle={styles.sheetScroll}
            scrollEventThrottle={16}
            onScroll={Animated.event(
              [{ nativeEvent: { contentOffset: { y: scrollY } } }],
              { useNativeDriver: false }
            )}
          >
            {order.status === "PENDING" && <StoreClosedNotice status={order.openingStatus} />}
            <OrderCancellation cartpage={false} ordersPage order={order} onUpdate={setOrder} />
            {routeErrorMessage ? (
              <View style={styles.routeWarning}>
                <Text style={styles.routeWarningText}>
                  {t("routeUnavailable") ?? "Route unavailable"} · {routeErrorMessage}
                </Text>
              </View>
            ) : null}

            {orderStatus === "SHIPPING" ? (
              <View style={styles.etaCard}>
                <View style={styles.etaItem}>
                  <Text style={styles.etaLabel}>{t("eta")}</Text>
                  <Text style={styles.etaValue}>
                    {routeDuration !== null ? `${Math.round(routeDuration)} ${t("minutesShort")}` : "-"}
                  </Text>
                </View>
                <View style={styles.etaDivider} />
                <View style={styles.etaItem}>
                  <Text style={styles.etaLabel}>{t("distance") ?? "Distance"}</Text>
                  <Text style={styles.etaValue}>
                    {routeDistance !== null ? `${routeDistance.toFixed(1)} ${t("km")}` : `${deliveryDistanceKm} ${t("km")}`}
                  </Text>
                </View>
              </View>
            ) : null}

            <View style={styles.sheetHeader}>
              <View>
                <Text style={styles.title}>{t("order")} {"\u2066"}#{orderNumber}{"\u2069"}</Text>
                <Text style={styles.subtle}>{formatOrderDate(order.createdAt)}</Text>
              </View>

              <View style={[{
                borderWidth: 2,
                borderRadius: 20,
                alignItems: 'center',
                justifyContent: 'center',
                borderColor: palette.border,
                paddingHorizontal: 10,
                paddingVertical: 5,
                flexDirection: 'row',
                gap: 5,
              },
              orderStatus === "PENDING" && { borderColor: '#ff7a1f', backgroundColor: 'rgba(255, 122, 31, 0.1)' },
              orderStatus === "PROCESSING" && { borderColor: '#2563eb', backgroundColor: 'rgba(37, 99, 235, 0.1)' },
              orderStatus === "SHIPPING" && { borderColor: '#4f46e5', backgroundColor: 'rgba(79, 70, 229, 0.1)' },
              orderStatus === "DELIVERED" && { borderColor: '#16a34a', backgroundColor: 'rgba(22, 163, 74, 0.1)' },
              orderStatus === "CANCELLED" && { borderColor: '#ef4444', backgroundColor: 'rgba(239, 68, 68, 0.1)' },
              ]}>
                {orderStatus === "PENDING" && <Entypo name="dots-three-horizontal" size={16} color="#ff7a1f" />}
                {orderStatus === "PROCESSING" && <Feather name="loader" size={20} color="#2563eb" />}
                {orderStatus === "SHIPPING" && <MaterialIcons name="delivery-dining" size={20} color="#4f46e5" />}
                {orderStatus === "DELIVERED" && <MaterialIcons name="done-all" size={20} color="#16a34a" />}
                {orderStatus === "CANCELLED" && <MaterialCommunityIcons name="cancel" size={20} color="#ef4444" />}
                <Text numberOfLines={1} style={[{
                  fontSize: 12,
                  fontWeight: '600',
                },
                orderStatus === "PENDING" && { color: '#ff7a1f' },
                orderStatus === "PROCESSING" && { color: '#2563eb' },
                orderStatus === "SHIPPING" && { color: '#4f46e5' },
                orderStatus === "DELIVERED" && { color: '#16a34a' },
                orderStatus === "CANCELLED" && { color: '#ef4444' },
                ]}>
                  {order.fulfillmentType === "PICKUP" && orderStatus === "DELIVERED" ? t("pickupCollected") : orderStatus ? t(orderStatus) : "-"}
                </Text>
              </View>
            </View>

            <View style={styles.detailsSection}>
              <View style={{ marginBottom: 10, borderBottomWidth: 1, borderBottomColor: palette.border, paddingBottom: 10 }}>
                <View style={{ flexDirection: 'row', gap: 20, alignItems: 'center' }}>
                  <Ionicons name="storefront-outline" size={24} color={palette.muted} />

                  <View style={{ gap: 5 }}>
                    <Text style={styles.addressLabel}>{order.fulfillmentType === "PICKUP" ? `${t("pickupInStore")} · ${branchName}` : branchName}</Text>
                  </View>
                </View>
              </View>

              <View style={{ marginBottom: 10, borderBottomWidth: 1, borderBottomColor: palette.border, paddingBottom: 10 }}>
                <View style={{ flexDirection: 'row', gap: 20, alignItems: 'center' }}>
                  <Octicons name="location" size={24} color={palette.muted} />

                  <View style={{ gap: 2 }}>
                    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                      {order.fulfillmentType === "PICKUP" ? <Text style={styles.addressLabel}>{t("pickupLocation")}</Text> : addressLabel ?
                        <Text style={styles.addressLabel}>{addressLabel}</Text>
                        :
                        <Text style={styles.addressLabel}>-</Text>
                      }
                      {/* <Text style={styles.deliveryDistanceKm}>
                        {deliveryDistanceKm > 1 ? Math.ceil(deliveryDistanceKm - 1) : deliveryDistanceKm} {t('km')}
                      </Text> */}
                    </View>
                    <Text style={styles.addressText}>{orderAddress}</Text>
                  </View>
                </View>
              </View>

              {order.fulfillmentType !== "PICKUP" && <View>
                <View style={{ flexDirection: 'row', gap: 20, alignItems: 'center' }}>
                  <MaterialIcons name="delivery-dining" size={24} color={palette.muted} />

                  <View style={{ flexDirection: 'row', gap: 20, alignItems: 'center', justifyContent: 'space-between', flex: 1 }}>
                    <View style={{ gap: 2 }}>
                      <Text style={styles.addressLabel}>
                        {driverName ? driverName : t("noAssignedDriverYet") ?? "No driver assigned yet"}
                      </Text>

                      {(driverName) &&
                        <View>
                          {driverRatingCount > 0 ? (
                            <View style={{ flexDirection: 'row', gap: 4, alignItems: 'baseline' }}>
                              <Fontisto name="star" size={12} color={palette.text} style={{ opacity: 0.4 }} />
                              <Text style={styles.addressText}>{driverRatingAverage.toFixed(1)} ({driverRatingCount})</Text>
                            </View>
                          ) : (
                            <Text style={styles.addressText}>{t("noRatingsYet") ?? "No ratings yet"}</Text>
                          )}
                        </View>
                      }
                    </View>

                    <View style={{ gap: 2 }}>
                      {canRateDriver ? (
                        <View style={styles.ratingBox}>
                          {/* <Text style={styles.ratingHint}>{t("tapToRate") ?? "Tap a star to rate"}</Text> */}
                          <View style={styles.ratingRow}>
                            {[1, 2, 3, 4, 5].map((value) => (
                              <TouchableOpacity
                                key={value}
                                onPress={() => submitDriverRating(value)}
                                hitSlop={8}
                                disabled={submittingRating}
                              >
                                <Fontisto name="star"
                                  size={16}
                                  color={value <= Number(order.driverRating || 0) ? "#f59e0b" : palette.muted}
                                  style={value > Number(order.driverRating || 0) && { opacity: 0.4 }}
                                />
                              </TouchableOpacity>
                            ))}
                          </View>
                        </View>
                      ) : null}
                    </View>
                  </View>
                </View>
              </View>}
            </View>

            <View style={styles.detailsSection}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 5 }}>
                <Text style={styles.sectionTitle}>{t("items") ?? "Items"}</Text>
                <Text style={[styles.sectionTitle, { color: palette.accent }]}>{orderItems.length}</Text>
              </View>
              {orderItems.map((item: any, index: number) => {
                const variant = item?.variantId && Array.isArray(item?.product?.variants)
                  ? item.product.variants.find((option: any) => option._id === item.variantId)
                  : undefined;
                const imageUrl = variant?.images?.[0]?.url
                  || item?.images?.[0]?.url
                  || item?.product?.images?.[0]?.url;
                return (
                  <View key={getOrderItemKey(item, index)} style={[styles.itemRow, index === orderItems.length - 1 && { borderBottomWidth: 0 }]}>
                    <View style={styles.itemInfo}>
                      <View style={styles.prodImgBox}>
                        <Image
                          source={imageUrl ? { uri: imageUrl } : fallbackLogo}
                          style={[
                            styles.productImg,
                            !imageUrl && { tintColor: '#dedede' },
                          ]}
                        />
                      </View>
                      <View>
                        <Text style={styles.itemName}>
                          {item?.product?.name || item?.product || t("product") || "Product"}
                        </Text>
                        <Text style={styles.itemQty}>{formatQuantity(Math.max(0, (item?.quantity || 0) - (item?.refundedQuantity || 0)), item, isRTL)}</Text>
                        {!!item?.refundedQuantity && <Text style={styles.itemQty}>{t("refundedQuantity")}: {formatQuantity(item.refundedQuantity, item, isRTL)}</Text>}
                      </View>
                    </View>
                    <Money style={styles.itemPrice} amount={(item?.price || 0) * Math.max(0, (item?.quantity || 0) - (item?.refundedQuantity || 0))} currency={orderCurrency} />
                  </View>
                );
              })}
            </View>

            <View style={styles.detailsSection}>
              <View style={styles.row}>
                <Text style={styles.label}>{t('subtotal')}</Text>
                <Money style={styles.value} amount={order.subtotal || 0} currency={orderCurrency} />
              </View>
              <View style={styles.row}>
                <Text style={styles.label}>{t('deliveryFee')}</Text>
                <Money style={styles.value} amount={order.deliveryFee || 0} currency={orderCurrency} />
              </View>
              {productDiscount > 0 && (
                <View style={styles.row}>
                  <Text style={styles.label}>{t("discount")}</Text>
                  <Money style={[styles.value, { color: palette.accent }]} amount={productDiscount} currency={orderCurrency} negative />
                </View>
              )}
              {deliveryDiscount > 0 && (
                <View style={styles.row}>
                  <Text style={styles.label}>{t("deliveryFeeDiscount")}</Text>
                  <Money style={[styles.value, { color: palette.accent }]} amount={deliveryDiscount} currency={orderCurrency} negative />
                </View>
              )}
              <View style={styles.heroTotal}>
                <Text style={styles.totalText}>{t('total')}</Text>
                <Money style={styles.totalText} amount={order.total || 0} currency={orderCurrency} />
              </View>
              <OrderReplacementBalance order={order} currency={orderCurrency} />
              <View style={[styles.row, { marginBottom: 0, }]}>
                <Text style={styles.label}>{t('paymentMethod')}</Text>
                {order.paymentMethod == 'CASH_ON_DELIVERY' && <View style={styles.valueWithIcon}>
                  <Text style={styles.value}>{t(order.fulfillmentType === "PICKUP" ? "cashOnPickup" : "cash")}</Text>
                  <Image source={require('../../assets/bill.png')} style={styles.methodIcon} />
                </View>}
                {order.paymentMethod == 'WALLET' && <View style={styles.valueWithIcon}>
                  <Text style={styles.value}>{t('wallet')}</Text>
                  <Entypo name="wallet" size={22} color={palette.accentSoft} />
                  {/* <Image source={require('../../assets/bill.png')} style={styles.methodIcon} /> */}
                </View>}
                {order.paymentMethod == 'SHAM_CASH' && <View style={styles.valueWithIcon}>
                  <Text style={styles.value}>{t('shamCash')}</Text>
                  {/* <Entypo name="wallet" size={22} color={palette.accentSoft} /> */}
                  <Image source={require("../../assets/shamcash.png")} style={styles.methodIcon} />
                </View>}
              </View>
            </View>
          </BottomSheetScrollView>
        </BottomSheet>

      </View>
    </View>
  );
}

const createStyles = (palette: any, isRTL: boolean, insets: any) =>
  StyleSheet.create({
    detailsSection: {
      backgroundColor: palette.card,
      borderRadius: 15,
      padding: 10,
      borderWidth: 1,
      borderColor: palette.border,
    },
    safe: {
      flex: 1,
      backgroundColor: palette.background,
      direction: isRTL ? "rtl" : "ltr",
      paddingBottom: insets.bottom
    },
    root: {
      flex: 1,
      direction: isRTL ? "rtl" : "ltr",
    },
    mapWrap: {
      width: "100%",
    },
    mapFull: {
      width: "100%",
      height: "100%",
    },
    pin: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 3,
      borderColor: palette.accent,
    },
    pinBranch: {
      backgroundColor: palette.accent,
    },
    pinDestination: {
      backgroundColor: palette.card,
    },
    pinDriver: {
      borderColor: palette.card,
      backgroundColor: palette.accent,
    },
    backBtn: {
      position: "absolute",
      top: insets.top + 10,
      start: 16,
      alignItems: "center",
      justifyContent: "center",
      width: 42,
      height: 42,
      borderRadius: 14,
      backgroundColor: palette.card,
      borderWidth: 1,
      borderColor: palette.border,
    },
    sheetScroll: {
      paddingHorizontal: 10,
      paddingTop: 10,
      paddingBottom: insets.bottom + 12,
      gap: 12,
      flexGrow: 1,
    },
    routeWarning: {
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 12,
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
    },
    routeWarningText: {
      color: palette.muted,
      fontSize: 12,
      fontWeight: "600",
      textAlign: isRTL ? "right" : "left",
      writingDirection: isRTL ? "rtl" : "ltr",
    },
    etaCard: {
      backgroundColor: palette.card,
      borderRadius: 15,
      padding: 12,
      borderWidth: 1,
      borderColor: palette.border,
      flexDirection: "row",
      alignItems: "center",
    },
    etaItem: {
      flex: 1,
      gap: 4,
    },
    etaLabel: {
      color: palette.muted,
      fontSize: 11,
      fontWeight: "900",
      textTransform: "uppercase",
    },
    etaValue: {
      color: palette.text,
      fontSize: 18,
      fontWeight: "900",
    },
    etaDivider: {
      width: 1,
      alignSelf: "stretch",
      backgroundColor: palette.border,
      marginHorizontal: 12,
    },
    sheetHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    title: {
      color: palette.text,
      fontSize: 22,
      fontWeight: "900",
      lineHeight: 28,
      marginBottom: 5
    },
    subtle: {
      color: palette.muted,
      fontSize: 12,
      lineHeight: 14,
      fontWeight: "600",
      opacity: 0.6
    },
    heroTotal: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: "center",
      borderTopWidth: 1,
      borderBottomWidth: 1,
      borderColor: palette.border,
      borderStyle: 'dashed',
      marginBottom: 5,
      paddingTop: (Platform.OS == "ios" && isRTL) ? 8 : 0,
      paddingBottom: (Platform.OS == "ios" && isRTL) ? 2 : 0,
    },
    row: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: "center",
      marginBottom: 10
    },
    totalText: {
      color: palette.text,
      fontSize: 22,
      fontWeight: "700",
      textAlign: isRTL ? "right" : "left",
      paddingBottom: 5,
      writingDirection: isRTL ? "rtl" : "ltr",
    },
    totalCurrency: {
      color: palette.text,
      fontSize: 14,
      fontWeight: "600",
      textAlign: isRTL ? "right" : "left",
      writingDirection: isRTL ? "rtl" : "ltr",
    },
    label: {
      color: palette.text,
      fontSize: 14,
      fontWeight: "600",
      textAlign: isRTL ? "right" : "left",
      writingDirection: isRTL ? "rtl" : "ltr",
    },
    value: {
      color: palette.text,
      opacity: 0.4,
      fontSize: 14,
      fontWeight: "600",
      textAlign: isRTL ? "right" : "left",
      writingDirection: isRTL ? "rtl" : "ltr",
    },
    valueWithIcon: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    ratingBox: {
      gap: 2,
      paddingHorizontal: 10
    },
    ratingHint: {
      color: palette.muted,
      fontSize: 12,
      fontWeight: "600",
      borderWidth: 1,
      lineHeight: 14
    },
    ratingRow: {
      flexDirection: "row",
      gap: 10,
      alignItems: "center",
    },
    methodIcon: {
      width: 30,
      height: 30,
      resizeMode: 'contain'
    },
    statusPill: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
    },
    statusPillText: {
      color: palette.accent,
      fontWeight: "800",
      fontSize: 12,
      textTransform: "uppercase",
    },
    card: {
      backgroundColor: palette.card,
      padding: 16,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: palette.border,
      gap: 10,
    },
    sectionHead: {
      flexDirection: "row",
      justifyContent: "flex-start",
      alignItems: "center",
    },
    sectionTitle: {
      color: palette.text,
      fontSize: 16,
      fontWeight: "800",
    },
    sectionMeta: {
      color: palette.muted,
      fontSize: 12,
      fontWeight: "600",
    },
    addressText: {
      color: palette.text,
      fontWeight: "500",
      fontSize: 13,
      lineHeight: 16,
      opacity: 0.4,
    },
    addressLabel: {
      color: palette.text,
      fontWeight: "600",
      fontSize: 14,
      lineHeight: 18,
    },
    itemRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
      paddingVertical: 6,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
      gap: 10,
    },
    itemInfo: {
      flex: 1,
      gap: 10,
      flexDirection: "row",
      alignItems: "center",

    },
    productImg: { height: '100%', aspectRatio: 4 / 3, resizeMode: "contain" },
    prodImgBox: {
      width: 40,
      height: 40,
      borderRadius: 10,
      backgroundColor: '#f0f0f0',
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
    },
    itemName: {
      color: palette.text,
      fontWeight: "600",
      fontSize: 14,
      lineHeight: 18
    },
    itemQty: {
      color: palette.accent,
      fontWeight: "700",
      fontSize: 14,
      lineHeight: 18
    },
    itemPrice: {
      color: palette.text,
      fontWeight: "600",
      opacity: 0.4
    },

    deliveryDistanceKm: {
      fontSize: 12,
      color: palette.text,
      fontWeight: "600",
      textAlign: isRTL ? "right" : "left",
      writingDirection: isRTL ? "rtl" : "ltr",
      paddingHorizontal: 5,
      paddingVertical: 3,
      borderRadius: 10,
      backgroundColor: palette.surface,
      lineHeight: 14,
    },
    oldDistance: {
      fontSize: 12,
      color: palette.text,
      textDecorationLine: "line-through",
    },
    bottomSheetBg: {
      backgroundColor: palette.card,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
    },
    bottomSheetHandle: {
      backgroundColor: palette.border,
    },
  });
