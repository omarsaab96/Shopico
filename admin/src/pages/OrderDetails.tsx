import OrderLockBadge from "../components/OrderLockBadge";
import { useAuth } from "../context/AuthContext";
import { isDriverAssignmentLocked } from "../utils/orderDriver";
import { confirmAction } from "../utils/confirmation";
import ModalSurface from "../components/ModalSurface";
import OrderItems from "../components/OrderItems";
import ShippingDriverModal from "../components/ShippingDriverModal";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Card from "../components/Card";
import StatusPill from "../components/StatusPill";
import api, { fetchCoupons, fetchCurrencies, fetchDrivers, fetchOrderById, updateOrderDetails, updateOrderStatus } from "../api/client";
import type { ApiUser, Coupon, Currency, Order } from "../types/api";
import { useI18n } from "../context/I18nContext";
import { usePermissions } from "../hooks/usePermissions";

const USER_ABOUT_VIEW_PERMISSIONS = ["users:about:view"] as const;
const USER_BRANCHES_VIEW_PERMISSIONS = ["users:branches:view"] as const;
const statuses = ["PENDING", "PROCESSING", "SHIPPING", "DELIVERED", "CANCELLED"] as const;

interface UserDetails {
  user: ApiUser;
  wallet?: { balance: number };
  walletTx: { amount: number; type: string; source: string; createdAt: string }[];
  pointTx: { points: number; type: string; createdAt: string }[];
  addresses: { _id: string; label: string; address: string; phone?: string }[];
}

const orderDateTimeFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
});

const formatDateTime = (value?: string) => {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "-";
  return orderDateTimeFormatter.format(parsed);
};

const getOrderAddressLabel = (order: Order) =>
  order.addressRef && typeof order.addressRef !== "string" ? order.addressRef.label : "";

type PickerType = "status" | "driver" | null;

const OrderDetailsPage = ({ orderId, embedded = false, onDeleted }: { orderId?: string; embedded?: boolean; onDeleted?: () => void }) => {
  const { id: routeId = "" } = useParams();
  const id = orderId || routeId;
  const navigate = useNavigate();
  const { t, tStatus, lang } = useI18n();
  const { user } = useAuth();
  const [deleteSaving, setDeleteSaving] = useState(false);
  const [lockSaving, setLockSaving] = useState(false);
  const { can, canAny } = usePermissions();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [userDetailsLoading, setUserDetailsLoading] = useState("");
  const [selectedUser, setSelectedUser] = useState<UserDetails | null>(null);
  const [driverUser, setDriverUser] = useState<ApiUser | null>(null);
  const [drivers, setDrivers] = useState<ApiUser[]>([]);
  const [currencies, setCurrencies] = useState<Currency[]>([]);
  const [driverDraft, setDriverDraft] = useState("");
  const [statusDraft, setStatusDraft] = useState("");
  const [driverSaving, setDriverSaving] = useState(false);
  const [statusSaving, setStatusSaving] = useState(false);
  const [driverRequiredStatus, setDriverRequiredStatus] = useState<"PROCESSING" | "SHIPPING" | null>(null);
  useEffect(() => { setDriverRequiredStatus(null); }, [id]);
  const [detailsError, setDetailsError] = useState("");
  const [detailsSuccess, setDetailsSuccess] = useState("");
  const [activePicker, setActivePicker] = useState<PickerType>(null);
  const [selectedCoupon, setSelectedCoupon] = useState<Coupon | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState("");
  const canViewOrders = can("orders:view");
  const canUpdateOrders = canViewOrders && can("orders:update") && !order?.isLocked && !lockSaving && !deleteSaving;
  const canViewCoupons = can("coupons:view");
  const canViewUsersPage = can("users:view");
  const canViewUserAbout = canAny(...USER_ABOUT_VIEW_PERMISSIONS);
  const canViewUserLedger = can("users:ledger:view");
  const canViewUserBranches = canAny(...USER_BRANCHES_VIEW_PERMISSIONS);
  const canOpenUserDetails =
    canViewUsersPage && (canViewUserAbout || canViewUserLedger || canViewUserBranches);
  useEffect(() => {
    const refresh = (event: Event) => {
      if ((event as CustomEvent).detail?.data?.orderId === id) void fetchOrderById(id).then(setOrder).catch(() => { });
    };
    window.addEventListener("shopico:notification", refresh);
    return () => window.removeEventListener("shopico:notification", refresh);
  }, [id]);
  const resolveCurrency = (currency?: Currency | string) => {
    const currencyId = typeof currency === "string" ? currency : currency?._id;
    const fromList = currencyId ? currencies.find((item) => item._id === currencyId) : undefined;
    return fromList || (typeof currency === "string" ? undefined : currency);
  };
  const getCurrencySymbol = (currency?: Currency | string) => {
    const resolved = resolveCurrency(currency);
    if (!resolved) return t("syp").toUpperCase();
    const localized = resolved.symbol?.[lang] || resolved.symbol?.en || resolved.symbol?.ar || "";
    if (lang === "ar" && localized.toLowerCase?.() === resolved.symbol?.en?.toLowerCase?.()) {
      const translated = t(`currencySymbol.${resolved.symbol.en.toUpperCase()}`);
      if (translated !== `currencySymbol.${resolved.symbol.en.toUpperCase()}`) return translated;
    }
    return localized;
  };
  const formatOrderMoney = (value?: number, currency = order?.currency) => {
    const amount = typeof value === "number" ? value : 0;
    const resolved = resolveCurrency(currency);
    if (!resolved) return `${amount.toLocaleString()} ${t("syp").toUpperCase()}`;
    const rate = Number(resolved.exchangeRate || 1);
    const converted = resolved.isPrimary ? amount : amount / (rate > 0 ? rate : 1);
    return `${converted.toLocaleString(undefined, { maximumFractionDigits: 8 })} ${getCurrencySymbol(resolved)}`;
  };

  useEffect(() => {
    if (!id) {
      setError("Order not found");
      setLoading(false);
      return;
    }

    const loadOrder = async () => {
      setLoading(true);
      setError("");
      try {
        const data = await fetchOrderById(id);
        setOrder(data);
      } catch (err: any) {
        const message = err?.response?.data?.message || err?.message || "Failed to load order";
        setError(message);
      } finally {
        setLoading(false);
      }
    };

    loadOrder();
  }, [id]);

  useEffect(() => {
    if (!canViewUsersPage) {
      setDrivers([]);
      return;
    }
    fetchDrivers().then(setDrivers).catch(() => setDrivers([]));
  }, [canViewUsersPage]);

  useEffect(() => {
    fetchCurrencies()
      .then((data) => setCurrencies(data.filter((currency) => currency.isActive)))
      .catch(() => setCurrencies([]));
  }, []);

  useEffect(() => {
    const driverId = typeof order?.driverId === "string" ? order.driverId : "";
    if (!driverId) {
      setDriverUser(typeof order?.driverId === "string" ? null : order?.driverId || null);
      return;
    }
    if (!canViewUsersPage) {
      setDriverUser(null);
      return;
    }

    let cancelled = false;
    const loadDriver = async () => {
      try {
        const res = await api.get<{ data: UserDetails }>(`/users/${driverId}`);
        if (!cancelled) {
          setDriverUser(res.data.data.user);
        }
      } catch {
        if (!cancelled) {
          setDriverUser(null);
        }
      }
    };

    loadDriver();
    return () => {
      cancelled = true;
    };
  }, [order?.driverId, canViewUsersPage]);

  const customer = useMemo(() => (typeof order?.user === "string" ? null : order?.user || null), [order]);
  const driver = useMemo(
    () => (order?.driverId && typeof order.driverId !== "string" ? order.driverId : driverUser),
    [order, driverUser]
  );
  const customerId = typeof order?.user === "string" ? order.user : order?.user?._id || "";
  const driverId = typeof order?.driverId === "string" ? order.driverId : order?.driverId?._id || "";

  useEffect(() => {
    setDriverDraft(driverId);
    setStatusDraft(order?.status || "");
    setDetailsError("");
    setDetailsSuccess("");
    setDriverSaving(false);
    setStatusSaving(false);
  }, [order?._id, order?.status, driverId]);

  const loadUserDetails = async (userId: string) => {
    if (!canOpenUserDetails || !userId) return;
    setUserDetailsLoading(userId);
    try {
      const res = await api.get<{ data: UserDetails }>(`/users/${userId}`);
      setSelectedUser(res.data.data);
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || "Failed to load user details";
      (await confirmAction({ title: t("errorTitle"), message, confirmLabel: t("close") }));
    } finally {
      setUserDetailsLoading("");
    }
  };

  const closeUserDetails = () => {
    setSelectedUser(null);
  };

  const closePicker = () => {
    if (driverSaving || statusSaving) return;
    setActivePicker(null);
  };

  const closeCoupon = () => {
    setSelectedCoupon(null);
    setCouponError("");
    setCouponLoading(false);
  };

  const openCouponDetails = async (code: string) => {
    if (!canViewCoupons || !code) return;
    setCouponLoading(true);
    setCouponError("");
    setSelectedCoupon(null);
    try {
      const coupons = await fetchCoupons({ q: code });
      const match = coupons.find((coupon) => coupon.code?.toUpperCase() === code.toUpperCase()) || null;
      if (!match) {
        setCouponError("Coupon not found");
        return;
      }
      setSelectedCoupon(match);
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || "Failed to load coupon";
      setCouponError(message);
    } finally {
      setCouponLoading(false);
    }
  };

  const refreshOrder = async (orderId: string) => {
    const refreshed = await fetchOrderById(orderId);
    setOrder(refreshed);
  };

  const saveDriver = async (nextDriverId: string) => {
    if (!order || !canUpdateOrders || isDriverAssignmentLocked(order)) return;
    if (!nextDriverId && ["PROCESSING", "SHIPPING"].includes(order.status)) {
      setDetailsError(t("orders.driverRequired"));
      setDriverDraft(driverId);
      return;
    }
    setDriverSaving(true);
    setDetailsError("");
    setDetailsSuccess("");
    try {
      await updateOrderDetails(order._id, {
        driverId: nextDriverId || null,
      });
      await refreshOrder(order._id);
      setDetailsSuccess(t("save") || "Saved");
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || "Failed to update order";
      setDetailsError(message);
      setDriverDraft(driverId);
    } finally {
      setDriverSaving(false);
    }
  };

  const saveStatus = async (nextStatus: string, selectedDriverId?: string): Promise<boolean> => {
    if (!order || !canUpdateOrders) return false;
    if (order.fulfillmentType !== "PICKUP" && (nextStatus === "PROCESSING" || nextStatus === "SHIPPING") && !driverId && !selectedDriverId) {
      setStatusDraft(order.status);
      setActivePicker(null);
      setDriverRequiredStatus(nextStatus);
      return false;
    }
    setStatusSaving(true);
    setDetailsError("");
    setDetailsSuccess("");
    try {
      let paymentStatus = order.paymentStatus;
      if (order.fulfillmentType === "PICKUP" && nextStatus === "DELIVERED" && order.paymentMethod === "CASH_ON_DELIVERY" && paymentStatus !== "CONFIRMED") {
        const received = await confirmAction({ title: t("pickupConfirmCash"), message: t("pickupConfirmCashMessage").replace("{amount}", formatOrderMoney(order.total, order.currency)), confirmLabel: t("pickupCashReceived"), cancelLabel: t("cancel") });
        if (!received) { setStatusDraft(order.status); return false; }
        paymentStatus = "CONFIRMED";
      }
      if (order.paymentMethod === "SHAM_CASH" && nextStatus !== "PENDING" && paymentStatus !== "CONFIRMED") {
        const confirmed = await confirmAction({
          title: t("orders.confirmShamCashTitle"),
          message: t("orders.confirmShamCashMessage").replace("{order}", order._id.slice(-6))
            .replace("{amount}", formatOrderMoney(order.total, order.currency)).replace("{status}", tStatus(nextStatus)),
          confirmLabel: t("orders.confirmShamCashAction"), cancelLabel: t("cancel"),
        });
        if (!confirmed) { setStatusDraft(order.status); return false; }
        paymentStatus = "CONFIRMED";
      }
      await updateOrderStatus(order._id, nextStatus, paymentStatus, selectedDriverId);
      await refreshOrder(order._id);
      setDetailsSuccess(t("save") || "Saved");
      return true;
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || "Failed to update order";
      setDetailsError(message);
      setStatusDraft(order.status);
      return false;
    } finally {
      setStatusSaving(false);
    }
  };

  const backToOrders = !embedded && (
    <button className="ghost-btn" type="button" onClick={() => navigate("/orders")}
      style={{
        padding: 4, border: 'none', borderRadius: 4
      }}>
      {t("orders.backToOrders")}
    </button>
  );

  if (loading) {
    return (
      <>
        {backToOrders}
        <div className="loader">
          <div className="spinner"></div>
          <div className="loaderText">{t("loading")}</div>
        </div>
      </>
    );
  }

  if (error || !order) {
    return (
      <Card
        title={t("orders.orderDetails")}
        subTitle=""
        actions={backToOrders}
      >
        <div className="error">{error || "Order not found"}</div>
      </Card>
    );
  }

  return (
    <div className="grid">
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        {order.isLocked && <strong className="order-id-with-lock" role="status"><OrderLockBadge />{t("orders.locked")}</strong>}
        {user?.role === "admin" && <button type="button" className="ghost-btn" disabled={lockSaving || deleteSaving || driverSaving || statusSaving} onClick={async () => {
          setLockSaving(true);
          setDetailsError("");
          setActivePicker(null);
          setDriverRequiredStatus(null);
          try {
            await api.put(`/orders/${order._id}/lock`, { isLocked: !order.isLocked });
            await refreshOrder(order._id);
          } catch (err: any) {
            setDetailsError(err?.response?.data?.message || err.message);
          } finally { setLockSaving(false); }
        }}>{t(order.isLocked ? "orders.unlock" : "orders.lock")}</button>}
        {user?.role === "admin" && <button type="button" className="ghost-btn danger"
          disabled={deleteSaving || lockSaving || driverSaving || statusSaving || order.isLocked}
          title={order.isLocked ? t("orders.unlockBeforeDelete") : undefined}
          onClick={async () => {
            setDeleteSaving(true);
            setDetailsError("");
            setActivePicker(null);
            setDriverRequiredStatus(null);
            try {
              const confirmed = await confirmAction({
                danger: true, title: t("orders.delete"),
                message: t("orders.deleteConfirm").replace("{order}", order._id.slice(-6)),
                confirmLabel: t("delete"), cancelLabel: t("cancel"),
              });
              if (!confirmed) return;
              await api.delete(`/orders/${order._id}`);
              if (onDeleted) onDeleted();
              else navigate("/orders", { replace: true });
            } catch (err: any) {
              setDetailsError(err?.response?.data?.message || err.message);
            } finally { setDeleteSaving(false); }
          }}>{t(deleteSaving ? "loading" : "orders.delete")}</button>}

      </div>
      {!embedded && <div className="page-header"
        style={{
          flexDirection: 'column',
          alignItems: "flex-start",
          margin: 0
        }}>
        {backToOrders}
        <h3 style={{ margin: 0 }}>{t("orders.orderDetails")} #{order._id.slice(-6)}</h3>
      </div>}
      {
        driverRequiredStatus && <ShippingDriverModal targetStatus={driverRequiredStatus} onCancel={() => { setDriverRequiredStatus(null); setStatusDraft(order.status); }} onConfirm={async selectedDriverId => {
          const saved = await saveStatus(driverRequiredStatus, selectedDriverId);
          if (saved) setDriverRequiredStatus(null);
          return saved;
        }} />
      }

      {/* <Card
        title={t("orders.orderDetails")}
        subTitle={`#${order._id.slice(-6)}`}
        actions={embedded ? undefined : (
          <button className="ghost-btn" type="button" onClick={() => navigate("/orders")}>
            {t("back")}
          </button>
        )}
      > */}
      
      <div className="detail-grid order-overview">
        <div className="stat">
          <div className="stat-label">{t("status")}</div>
          <div className="stat-value">
            {canUpdateOrders ? (
              <button
                className="onHoverEdit"
                style={{ "backgroundColor": "transparent", "border": "none", "padding": 0 }}
                type="button"
                onClick={() => setActivePicker("status")}
                disabled={statusSaving}
              >
                {statusSaving ? <div className="spinner small"></div> : <StatusPill fulfillmentType={order.fulfillmentType} value={statusDraft || order.status} size="big" />}
              </button>
            ) : (
              <StatusPill fulfillmentType={order.fulfillmentType} value={order.status} size="big" />
            )}
          </div>
        </div>

        <div className="stat">
          <div className="stat-label">{t("payment")}</div>
          <div className="stat-value">
            <StatusPill value={order.paymentStatus} size="big" />
          </div>
        </div>

        <div className="stat">
          <div className="stat-label">{t("total")}</div>
          <div className="stat-value" style={{ fontSize: 20 }}>
            {formatOrderMoney(order.total)}
          </div>
        </div>

        <div className="stat order-overview-date">
          <div className="stat-label">{t("orders.dateTime")}</div>
          <div className="stat-value">
            {formatDateTime(order.createdAt)}
          </div>
        </div>
      </div>

      <div className="two-col">
        <div className="ledger-group">
          <h4>{t("orders.summary")}</h4>
          <div className="detailsTable">
            <div className="detailsRow">
              <div className="detailsLabel">{t("customer")}</div>
              <div className="detailsValue">
                {canOpenUserDetails && customerId ? (
                  <button
                    className="link-btn"
                    type="button"
                    onClick={() => loadUserDetails(customerId)}
                    disabled={userDetailsLoading === customerId}
                  >
                    {userDetailsLoading === customerId ? <div className="spinner small"></div> : customer?.name || customer?.email || (typeof order.user === "string" ? order.user : t("unknownUser"))}
                  </button>
                ) : (
                  customer?.name || customer?.email || (typeof order.user === "string" ? order.user : t("unknownUser"))
                )}
              </div>
            </div>
            <div className="detailsRow">
              <div className="detailsLabel">{t("email")}</div>
              <div className="detailsValue">{customer?.email || "-"}</div>
            </div>
            <div className="detailsRow">
              <div className="detailsLabel">{t("phone")}</div>
              <div className="detailsValue">{customer?.phone || t("noPhone")}</div>
            </div>
            <div className="detailsRow">
              <div className="detailsLabel">{t("driver")}</div>
              <div className="detailsValue">
                {canUpdateOrders && !isDriverAssignmentLocked(order) ? (
                  <button
                    className="link-btn onHoverEdit"
                    type="button"
                    onClick={() => setActivePicker("driver")}
                    disabled={driverSaving}
                  >
                    {driverSaving ? <div className="spinner small"></div> : driver?.name || driver?.email || (t("selectDriver") ?? "Select driver")}
                  </button>
                ) : canOpenUserDetails && driverId ? (
                  <button className="link-btn" type="button" onClick={() => loadUserDetails(driverId)} disabled={userDetailsLoading === driverId}>
                    {userDetailsLoading === driverId ? <div className="spinner small"></div> : driver?.name || driver?.email || driverId}
                  </button>
                ) : (
                  order.fulfillmentType === "PICKUP" ? t("pickupNoDriver") : driver?.name || driver?.email || driverId || "-"
                )}
              </div>
            </div>
            <div className="detailsRow">
              <div className="detailsLabel">{t("method")}</div>
              <div className="detailsValue">{order.fulfillmentType === "PICKUP" && order.paymentMethod === "CASH_ON_DELIVERY" ? t("cashOnPickup") : order.paymentMethod}</div>
            </div>
            <div className="detailsRow">
              <div className="detailsLabel">{t("fulfillmentMethod")}</div>
              <div className="detailsValue">{order.fulfillmentType === "PICKUP" ? t("pickupInStore") : getOrderAddressLabel(order) || t("homeDelivery")}</div>
            </div>
            <div className="detailsRow">
              <div className="detailsLabel">{t(order.fulfillmentType === "PICKUP" ? "pickupLocation" : "deliveryAddress")}</div>
              <div className="detailsValue">{order.address}</div>
            </div>            
            <div className="detailsRow">
              <div className="detailsLabel">{t("orders.acceptReplacements")}</div>
              <div className="detailsValue">{typeof order.acceptReplacements === "boolean" ? (order.acceptReplacements ? t("yes") : t("no")) : t("orders.replacementsUnspecified")}</div>
            </div>
            <div className="detailsRow">
              <div className="detailsLabel">{t("note")}</div>
              <div className="detailsValue">{order.notes || "-"}</div>
            </div>
            {detailsError && <div className="error">{detailsError}</div>}
            {detailsSuccess && <div className="success">{detailsSuccess}</div>}
          </div>
        </div>

        <div className="ledger-group">
          <h4>{t("orders.charges")}</h4>
          <div className="detailsTable">
            <div className="detailsRow">
              <div className="detailsLabel">{t("orders.subtotal")}</div>
              <div className="detailsValue">{formatOrderMoney(order.subtotal)}</div>
            </div>
            <div className="detailsRow">
              <div className="detailsLabel">{t("orders.deliveryFee")}</div>
              <div className="detailsValue">{formatOrderMoney(order.deliveryFee)}</div>
            </div>
            <div className="detailsRow">
              <div className="detailsLabel">{t("discount")}</div>
              <div className="detailsValue">{formatOrderMoney(order.discount)}</div>
            </div>
            <div className="detailsRow">
              <div className="detailsLabel">{t("orders.couponCodes")}</div>
              <div className="detailsValue">
                {order.couponCodes?.length ? (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {order.couponCodes.map((code) =>
                      canViewCoupons ? (
                        <button key={code} className="link-btn" type="button" onClick={() => openCouponDetails(code)}>
                          {code}
                        </button>
                      ) : (
                        <span key={code}>{code}</span>
                      )
                    )}
                  </div>
                ) : order.couponCode ? (
                  canViewCoupons ? (
                    <button className="link-btn" type="button" onClick={() => openCouponDetails(order.couponCode || "")}>
                      {order.couponCode}
                    </button>
                  ) : (
                    order.couponCode
                  )
                ) : (
                  "-"
                )}
              </div>
            </div>
            <div className="detailsRow">
              <div className="detailsLabel">{t("orders.distance")}</div>
              <div className="detailsValue">{typeof order.deliveryDistanceKm === "number" ? order.deliveryDistanceKm.toFixed(2) : "-"} {t("orders.km")}</div>
            </div>
            <div className="detailsRow">
              <div className="detailsLabel">{t("orders.rewardApplied")}</div>
              <div className="detailsValue">{order.rewardApplied ? t("yes") : t("no")}</div>
            </div>
            <div className="detailsRow">
              <div className="detailsLabel">{t("total")}</div>
              <div className="detailsValue"><strong>{formatOrderMoney(order.total)}</strong></div>
            </div>
            {!!order.replacements?.length && <>
              <div className="detailsRow"><div className="detailsLabel">{t("orders.replacementBalanceDue")}</div><div className="detailsValue"><strong>{formatOrderMoney(order.replacementBalanceDue || 0)}</strong></div></div>
              <div className="detailsRow"><div className="detailsLabel">{t("orders.replacementWalletCredit")}</div><div className="detailsValue">{formatOrderMoney(order.replacementWalletCredit || 0)}</div></div>
              <div className="detailsRow"><div className="detailsLabel">{t(order.fulfillmentType === "PICKUP" ? "cashOnPickup" : "orders.cashDueOnDelivery")}</div><div className="detailsValue"><strong>{formatOrderMoney(order.status === "CANCELLED" ? 0 : order.paymentStatus === "CONFIRMED" ? order.replacementBalanceDue || 0 : order.total)}</strong></div></div>
            </>}
            {!!order.refundTotal && <div className="detailsRow">
              <div className="detailsLabel">{t("orders.refundTotal")}</div>
              <div className="detailsValue">{formatOrderMoney(order.refundTotal)}</div>
            </div>}
          </div>
        </div>
      </div>
      {/* </Card> */}

      <OrderItems order={order} canRefund={canUpdateOrders} onChange={setOrder} formatMoney={formatOrderMoney} currencySymbol={getCurrencySymbol} />

      <Card title={t("orders.timeline")} subTitle={`(${order.statusHistory?.length || 0})`}>
        {order.statusHistory?.length ? (
          <div className="list">
            {order.statusHistory.map((entry, index) => (
              <div key={`${entry.status}-${entry.at}-${index}`} className="list-row">
                <div>
                  <strong>{order.fulfillmentType === "PICKUP" && entry.status === "DELIVERED" ? t("pickupCollected") : tStatus(entry.status)}</strong>
                  <div className="muted">{formatDateTime(entry.at)}</div>
                  <div className="muted">{typeof entry.actor === "string" ? entry.actor : entry.actor?.name || entry.actor?.email || t("unknownUser")}</div>
                </div>
                <StatusPill fulfillmentType={order.fulfillmentType} value={entry.status} />
              </div>
            ))}
          </div>
        ) : (
          <div className="muted">{t("noOrders")}</div>
        )}
      </Card>
      {
        selectedUser && (
          <div className="modal-backdrop" onClick={closeUserDetails}>
            <ModalSurface className="modal user-details-modal" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <div className="modal-title">
                  {t("titles.userDetail")}
                  {/* <span className="muted" style={{ fontWeight: "normal", fontSize: "12px" }}>{selectedUser.user._id}</span> */}
                </div>
                <button className="ghost-btn" type="button" onClick={closeUserDetails}>
                  {t("close")}
                </button>
              </div>

              <div className="user-details-tab-panel">
                {canViewUserAbout && (
                  <div className="detailsTable">
                    <div className="detailsRow">
                      <div className="detailsLabel">{t("id")}</div>
                      <div className="detailsValue">
                        <span className="muted">
                          {selectedUser.user._id}
                        </span>
                      </div>
                    </div>
                    <div className="detailsRow">
                      <div className="detailsLabel">{t("name")}</div>
                      <div className="detailsValue">{selectedUser.user.name || "-"}</div>
                    </div>
                    <div className="detailsRow">
                      <div className="detailsLabel">{t("email")}</div>
                      <div className="detailsValue">{selectedUser.user.email || "-"}</div>
                    </div>
                    <div className="detailsRow">
                      <div className="detailsLabel">{t("phone")}</div>
                      <div className="detailsValue">{selectedUser.user.phone ? `${selectedUser.user.phoneCountryCode || ""}${selectedUser.user.phone}` : t("noPhone")}</div>
                    </div>
                    <div className="detailsRow">
                      <div className="detailsLabel">{t("role")}</div>
                      <div className="detailsValue">{t(`role.${selectedUser.user.role}`) || selectedUser.user.role}</div>
                    </div>
                    <div className="detailsRow">
                      <div className="detailsLabel">{t("membership")}</div>
                      <div className="detailsValue">{selectedUser.user.membershipLevel || "-"}</div>
                    </div>
                    <div className="detailsRow">
                      <div className="detailsLabel">{t("addresses")} ({selectedUser.addresses?.length || 0})</div>
                      <div className="detailsValue">
                        {selectedUser.addresses?.length ? (
                          <ul className="addressList">
                            {selectedUser.addresses.map((addr) => (
                              <li key={addr._id}>
                                {addr.label}: {addr.address}
                                {addr.phone ? ` (${addr.phone})` : ""}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <div className="muted">{t("noAddresses")}</div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </ModalSurface>
          </div>
        )
      }
      {
        activePicker && (
          <div className="modal-backdrop" onClick={closePicker}>
            <ModalSurface className="modal" style={{ width: "min(420px, 100%)" }} onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <div className="modal-title">
                  {activePicker === "status" ? t("status") : t("driver")}
                </div>
                <button className="ghost-btn" type="button" onClick={closePicker} disabled={driverSaving || statusSaving}>
                  {t("close")}
                </button>
              </div>

              <div className="form">
                <div className={activePicker === 'status' ? 'list-row' : 'list'} style={activePicker === 'status' ? { "gap": "10px" } : {}}>
                  {activePicker === "status" ? (
                    statuses.filter(status => order.fulfillmentType !== "PICKUP" || status !== "SHIPPING").map((status) => (
                      <button
                        key={status}
                        className="driver-picker-option"
                        style={activePicker === 'status' ? { "textAlign": 'center' } : {}}
                        type="button"
                        onClick={async () => {
                          if (status === statusDraft) {
                            closePicker();
                            return;
                          }
                          setStatusDraft(status);
                          await saveStatus(status);
                          setActivePicker(null);
                        }}
                        disabled={statusSaving}
                      >
                        {/* <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}> */}
                        <StatusPill fulfillmentType={order.fulfillmentType} value={status} />
                        {/* </div> */}
                      </button>
                    ))
                  ) : (
                    <>
                      <button
                        className={`driver-picker-option${driverDraft === "" ? " active" : ""}`}
                        type="button"
                        onClick={async () => {
                          if (driverDraft === "") {
                            closePicker();
                            return;
                          }
                          setDriverDraft("");
                          await saveDriver("");
                          setActivePicker(null);
                        }}
                        disabled={driverSaving}
                      >
                        <strong className="unassignLabel">{t("unassign") ?? "Unassign driver"}</strong>
                      </button>
                      {drivers.map((item) => (
                        <button
                          key={item._id}
                          className={`driver-picker-option${driverDraft === item._id ? " active" : ""}`}
                          type="button"
                          onClick={async () => {
                            if (driverDraft === item._id) {
                              closePicker();
                              return;
                            }
                            setDriverDraft(item._id);
                            await saveDriver(item._id);
                            setActivePicker(null);
                          }}
                          disabled={driverSaving}
                        >
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                            <strong>{item.name}</strong>
                            <span className={item.driverStatus === "BUSY" ? "driver-picker-status busy" : "driver-picker-status available"}>
                              {item.driverStatus === "BUSY" ? t("driverStatus.busy") : t("driverStatus.available")}
                            </span>
                          </div>
                          <span className="rtlFix" style={{ opacity: 0.6 }}>{item.email}</span>
                        </button>
                      ))}
                    </>
                  )}
                </div>
              </div>
            </ModalSurface>
          </div>
        )
      }
      {
        (couponLoading || selectedCoupon || couponError) && (
          <div className="modal-backdrop" onClick={closeCoupon}>
            <ModalSurface className="modal" style={{ width: "min(560px, 100%)" }} onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <div className="modal-title">{t("discountCoupon")}</div>
                <button className="ghost-btn" type="button" onClick={closeCoupon}>
                  {t("close")}
                </button>
              </div>
              {couponLoading ? (
                <div className="loader" style={{ height: 120, width: "100%" }}>
                  <div className="spinner"></div>
                  <div className="loaderText">{t("loading")}</div>
                </div>
              ) : couponError ? (
                <div className="error">{couponError}</div>
              ) : selectedCoupon ? (
                <div className="detailsTable">
                  <div className="detailsRow">
                    <div className="detailsLabel">{t("code")}</div>
                    <div className="detailsValue">{selectedCoupon.code}</div>
                  </div>
                  <div className="detailsRow">
                    <div className="detailsLabel">{t("title")}</div>
                    <div className="detailsValue">{selectedCoupon.title || "-"}</div>
                  </div>
                  <div className="detailsRow">
                    <div className="detailsLabel">{t("description")}</div>
                    <div className="detailsValue">{selectedCoupon.description || "-"}</div>
                  </div>
                  <div className="detailsRow">
                    <div className="detailsLabel">{t("discount")}</div>
                    <div className="detailsValue">
                      {selectedCoupon.freeDelivery
                        ? t("freeDelivery")
                        : `${selectedCoupon.discountValue}${selectedCoupon.discountType === "PERCENT" ? "%" : ` ${getCurrencySymbol(selectedCoupon.currency)}`}`}
                    </div>
                  </div>
                  <div className="detailsRow">
                    <div className="detailsLabel">{t("usage")}</div>
                    <div className="detailsValue">{selectedCoupon.usageType}</div>
                  </div>
                  <div className="detailsRow">
                    <div className="detailsLabel">{t("used")}</div>
                    <div className="detailsValue">{selectedCoupon.usedCount ?? 0}</div>
                  </div>
                  <div className="detailsRow">
                    <div className="detailsLabel">{t("expires")}</div>
                    <div className="detailsValue">{selectedCoupon.expiresAt ? formatDateTime(selectedCoupon.expiresAt) : "-"}</div>
                  </div>
                  <div className="detailsRow">
                    <div className="detailsLabel">{t("status")}</div>
                    <div className="detailsValue">{selectedCoupon.isActive ? t("active") : t("inactive")}</div>
                  </div>
                </div>
              ) : null}
            </ModalSurface>
          </div>
        )
      }
    </div >
  );
};

export default OrderDetailsPage;
