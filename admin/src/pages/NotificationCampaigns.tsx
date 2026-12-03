import { pollCampaignHistory } from "../utils/campaignHistoryPolling";
import ItemPicker from "../components/ItemPicker";
import { useEffect, useRef, useState, type FormEvent } from "react";
import api from "../api/client";
import Card from "../components/Card";
import NoAccess from "../components/NoAccess";
import { useAuth } from "../context/AuthContext";
import { useBranch } from "../context/BranchContext";
import { useI18n } from "../context/I18nContext";
import { confirmAction } from "../utils/confirmation";

type ActionKind = "PAGE" | "CATEGORY" | "PRODUCT";
type Destination = { _id: string; name: string };
const pages = ["notifications", "home", "store", "cart", "categories", "orders", "wallet", "points", "membership", "profile", "addresses"];
type Kind = "ALL" | "USER" | "MEMBERSHIP" | "CART" | "USERS" | "LEVELS";
type Customer = { _id: string; name: string; email: string; phone?: string };
type Campaign = { action?: { kind: ActionKind; page?: string; id?: string }; _id: string; title: { en: string; ar: string }; audience: { kind: Kind; level?: string; userIds?: string[]; levels?: string[] }; recipientCount: number; processedCount: number; status: string; createdAt: string };
const levels = ["None", "Silver", "Gold", "Platinum", "Diamond"];

function Composer({ branchId }: { branchId: string }) {
  const { t, lang } = useI18n();
  const [actionKind, setActionKind] = useState<ActionKind>("PAGE");
  const [page, setPage] = useState("notifications");
  const [destination, setDestination] = useState<Destination | null>(null);
  const [destinationSearch, setDestinationSearch] = useState("");
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [destinationsLoading, setDestinationsLoading] = useState(false);
  const [kind, setKind] = useState<Kind>("ALL");
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const [selectedLevels, setSelectedLevels] = useState<string[]>([]);
  const [levelSearch, setLevelSearch] = useState("");
  const [customersLoading, setCustomersLoading] = useState(false);
  const [customerCursor, setCustomerCursor] = useState<string | null>(null);
  const customerCache = useRef(new Map<string, Customer>());
  const [search, setSearch] = useState("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [title, setTitle] = useState({ en: "", ar: "" });
  const [body, setBody] = useState({ en: "", ar: "" });
  const [preview, setPreview] = useState<{ key: string; count: number } | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [history, setHistory] = useState<Campaign[]>([]);
  const [historyError, setHistoryError] = useState("");
  const [historyLoading, setHistoryLoading] = useState(false);
  const historyInFlight = useRef<Promise<void> | null>(null);
  const alive = useRef(true);
  const sendingRef = useRef(false);
  const request = useRef<{ key: string; id: string } | null>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const audience = kind === "USERS" ? { kind, userIds: [...selectedUsers].sort() } : kind === "LEVELS" ? { kind, levels: [...selectedLevels].sort() } : { kind };
  const action = actionKind === "PAGE" ? { kind: "PAGE", page } : { kind: actionKind, id: destination?._id };
  const validAction = actionKind === "PAGE" || Boolean(destination);
  const customerScope = useRef("");
  customerScope.current = `${branchId}:${kind}:${search}`;
  const audienceKey = JSON.stringify(audience);
  const currentCount = preview?.key === audienceKey ? preview.count : null;
  const validAudience = kind === "USERS" ? selectedUsers.length > 0 : kind === "LEVELS" ? selectedLevels.length > 0 : kind === "ALL" || kind === "CART";
  const reload = async (afterCurrent = false): Promise<void> => {
    if (historyInFlight.current) {
      await historyInFlight.current;
      if (afterCurrent && alive.current) await reload();
      return;
    }
    if (!alive.current) return;
    setHistoryLoading(true);
    const operation = (async () => {
      try {
        const res = await api.get("/notification-campaigns");
        if (alive.current) { setHistory(res.data.data); setHistoryError(""); }
      } catch { if (alive.current) setHistoryError(t("campaign.historyError")); }
    })();
    historyInFlight.current = operation;
    try { await operation; }
    finally {
      if (historyInFlight.current === operation) historyInFlight.current = null;
      if (alive.current) setHistoryLoading(false);
    }
  };
  useEffect(() => { void reload(); }, [branchId]);
  const hasActiveCampaigns = history.some(campaign => campaign.status === "QUEUED" || campaign.status === "SENDING");
  useEffect(() => {
    if (hasActiveCampaigns) return pollCampaignHistory(() => reload());
  }, [branchId, hasActiveCampaigns]);
  useEffect(() => {
    if (kind !== "USERS") return;
    let cancelled = false;
    setCustomersLoading(true);
    setCustomers([]); setCustomerCursor(null);
    const timer = window.setTimeout(() => {
      void api.get("/notification-campaigns/customers", { params: { q: search, paged: true } }).then(res => {
        if (!cancelled) {
          const items: Customer[] = res.data.data.items;
          items.forEach(customer => customerCache.current.set(customer._id, customer));
          setCustomers(items); setCustomerCursor(res.data.data.nextCursor);
        }
      }).catch(() => { if (!cancelled) setError(t("campaign.customerError")); })
        .finally(() => { if (!cancelled) setCustomersLoading(false); });
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [kind, search, branchId]);
  const loadMoreCustomers = async () => {
    if (!customerCursor || customersLoading) return;
    setCustomersLoading(true);
    const query = search;
    const scope = customerScope.current;
    try {
      const res = await api.get("/notification-campaigns/customers", { params: { q: query, paged: true, cursor: customerCursor } });
      if (!alive.current || customerScope.current !== scope) return;
      const items: Customer[] = res.data.data.items;
      items.forEach(customer => customerCache.current.set(customer._id, customer));
      setCustomers(current => [...current, ...items.filter(item => !current.some(existing => existing._id === item._id))]);
      setCustomerCursor(res.data.data.nextCursor);
    } catch { if (alive.current) setError(t("campaign.customerError")); }
    finally { if (alive.current && customerScope.current === scope) setCustomersLoading(false); }
  };
  useEffect(() => {
    if (actionKind === "PAGE") return;
    let cancelled = false;
    setDestinationsLoading(true);
    const timer = window.setTimeout(() => {
      void api.get("/notification-campaigns/destinations", { params: { kind: actionKind, q: destinationSearch } }).then(res => {
        if (!cancelled) setDestinations(res.data.data);
      }).catch(() => { if (!cancelled) setError(t("campaign.destinationError")); })
        .finally(() => { if (!cancelled) setDestinationsLoading(false); });
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [actionKind, destinationSearch, branchId]);
  const previewAudience = async () => {
    setPreviewing(true); setError(""); setNotice("");
    try {
      const res = await api.post("/notification-campaigns/preview", { audience });
      if (alive.current) setPreview({ key: audienceKey, count: res.data.data.count });
    } catch (err: any) { if (alive.current) setError(err?.response?.data?.message || t("campaign.previewError")); }
    finally { if (alive.current) setPreviewing(false); }
  };
  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (sendingRef.current || !currentCount || !validAudience || !validAction) return;
    sendingRef.current = true; setSending(true); setError(""); setNotice("");
    try {
      const message = { audience, title, body, action };
      const key = JSON.stringify(message);
      if (!request.current || request.current.key !== key) request.current = { key, id: crypto.randomUUID() };
      const confirmed = await confirmAction({ title: t("campaign.confirmTitle"),
        message: t("campaign.confirmMessage").replace("{count}", String(currentCount)), confirmLabel: t("campaign.send"), cancelLabel: t("cancel") });
      if (!confirmed || !alive.current) return;
      await api.post("/notification-campaigns", { ...message, requestId: request.current.id, expectedCount: currentCount });
      if (!alive.current) return;
      setNotice(t("campaign.queued")); setPreview(null); request.current = null;
      await reload(true);
    } catch (err: any) { if (alive.current) { setError(err?.response?.data?.message || t("campaign.sendError")); setPreview(null); } }
    finally { sendingRef.current = false; if (alive.current) setSending(false); }
  };
  const label = (campaignKind: Kind) => t(`campaign.audience.${campaignKind}`);
  return <div className="grid">
    <Card title={t("nav.notificationCampaigns")} subTitle="">
      <p className="muted">{t("campaign.hint")}</p>
      <form className="form" onSubmit={send}>
        <fieldset disabled={sending} className="campaign-fields">
          <div>
            <label id="campaign-audience-label">{t("campaign.audience")}</label>
            <div className="tab-row" role="group" aria-labelledby="campaign-audience-label">
              {(["ALL", "USERS", "LEVELS", "CART"] as Kind[]).map(value => <button key={value} type="button"
                className={`tab-btn ${kind === value ? "active" : ""}`} aria-pressed={kind === value} onClick={() => setKind(value)}>{label(value)}</button>)}
            </div>
          </div>
          {kind === "USERS" && <div>
            <ItemPicker items={[...customers, ...selectedUsers.filter(id => !customers.some(customer => customer._id === id)).flatMap(id => {
              const customer = customerCache.current.get(id); return customer ? [customer] : [];
            })].map(customer => ({ _id: customer._id, name: `${customer.name} (${customer.email})`, description: customer.phone }))}
              selectedIds={selectedUsers} onChange={setSelectedUsers} search={search} onSearchChange={setSearch}
              searchPlaceholder={t("campaign.searchCustomer")} loading={customersLoading} />
            {customerCursor && <button type="button" className="ghost-btn" disabled={customersLoading} onClick={() => void loadMoreCustomers()}>{t("campaign.loadMoreCustomers")}</button>}
            <p className="muted">{t("campaign.customerSelectionHint")}</p>
          </div>}
          {kind === "LEVELS" && <ItemPicker items={levels.map(value => ({ _id: value, name: t(`level.${value.toLowerCase()}`) }))}
            selectedIds={selectedLevels} onChange={setSelectedLevels} search={levelSearch} onSearchChange={setLevelSearch}
            searchPlaceholder={t("campaign.searchLevels")} />}
          {kind === "ALL" && <p className="muted">{t("campaign.allHint")}</p>}
          {kind === "CART" && <p className="muted">{t("campaign.cartHint")}</p>}
          <label htmlFor="notification-tap-action">{t("campaign.tapAction")}
            <select id="notification-tap-action" value={actionKind} onChange={event => {
              setActionKind(event.target.value as ActionKind); setDestination(null); setDestinationSearch(""); setDestinations([]);
            }}>{(["PAGE", "CATEGORY", "PRODUCT"] as ActionKind[]).map(value => <option key={value} value={value}>{t(`campaign.action.${value}`)}</option>)}</select>
          </label>
          {actionKind === "PAGE" ? <label htmlFor="notification-tap-page">{t("campaign.choosePage")}
            <select id="notification-tap-page" value={page} onChange={event => setPage(event.target.value)}>
              {pages.map(value => <option key={value} value={value}>{t(`campaign.page.${value}`)}</option>)}
            </select>
          </label> : <>
            <label>{t("campaign.searchDestination")}<input type="search" value={destinationSearch} onChange={event => setDestinationSearch(event.target.value)} /></label>
            <label htmlFor="notification-tap-destination">{t(`campaign.action.${actionKind}`)}
              <select id="notification-tap-destination" required value={destination?._id || ""} onChange={event => setDestination(destinations.find(item => item._id === event.target.value) || null)}>
                <option value="">{t(destinationsLoading ? "loading" : "campaign.chooseDestination")}</option>
                {destination && !destinations.some(item => item._id === destination._id) && <option value={destination._id}>{destination.name}</option>}
                {destinations.map(item => <option key={item._id} value={item._id}>{item.name}</option>)}
              </select>
            </label>
          </>}
          <div className="campaign-languages">
            {(["en", "ar"] as const).map(language => <div key={language}>
              <label>{t(`campaign.title.${language}`)}<input dir={language === "ar" ? "rtl" : "ltr"} maxLength={100} value={title[language]} onChange={event => setTitle({ ...title, [language]: event.target.value })} /></label>
              <label>{t(`campaign.body.${language}`)}<textarea dir={language === "ar" ? "rtl" : "ltr"} rows={4} maxLength={500} value={body[language]} onChange={event => setBody({ ...body, [language]: event.target.value })} /></label>
            </div>)}
          </div>
          <p className="muted">{t("campaign.languageHint")}</p>
          <div className="campaign-actions">
            <button type="button" className="ghost-btn" disabled={previewing || !validAudience} onClick={() => void previewAudience()}>{t(previewing ? "loading" : "campaign.previewAudience")}</button>
            {currentCount !== null && <span role="status">{t("campaign.recipientCount").replace("{count}", String(currentCount))}</span>}
            <button type="submit" className="primary" disabled={sending || previewing || !validAction || !currentCount || !(title.en.trim() || title.ar.trim()) || !(body.en.trim() || body.ar.trim())}>{t(sending ? "loading" : "campaign.send")}</button>
          </div>
        </fieldset>
        {error && <div className="error" role="alert">{error}</div>}
        {notice && <p role="status">{notice}</p>}
      </form>
    </Card>
    <Card title={t("campaign.history")} subTitle="" actions={<button type="button" className="ghost-btn" disabled={historyLoading} onClick={() => void reload()}>{t("campaign.refreshHistory")}</button>}>
      {historyError && <p className="error">{historyError}</p>}
      <div className="campaign-history"><table className="table"><thead><tr><th>{t("campaign.message")}</th><th>{t("campaign.audience")}</th><th>{t("campaign.tapAction")}</th><th>{t("status")}</th><th>{t("campaign.progress")}</th><th>{t("campaign.created")}</th></tr></thead>
        <tbody>{history.map(item => <tr key={item._id}><td>{item.title[lang] || item.title.en}</td><td>{label(item.audience.kind)}{item.audience.level ? ` (${t(`level.${item.audience.level.toLowerCase()}`)})` : item.audience.levels?.length ? ` (${item.audience.levels.map(value => t(`level.${value.toLowerCase()}`)).join(", ")})` : item.audience.userIds?.length ? ` (${item.audience.userIds.length})` : ""}</td><td>{item.action?.kind === "PAGE" ? t(`campaign.page.${item.action.page}`) : item.action ? t(`campaign.action.${item.action.kind}`) : t("campaign.page.notifications")}</td><td>{t(`campaign.status.${item.status}`)}</td><td><bdi>{item.processedCount} / {item.recipientCount}</bdi></td><td>{new Date(item.createdAt).toLocaleString(lang)}</td></tr>)}</tbody></table></div>
      {!history.length && <p className="muted">{t("campaign.emptyHistory")}</p>}
    </Card>
  </div>;
}
export default function NotificationCampaignsPage() {
  const { user } = useAuth();
  const { selectedBranchId } = useBranch();
  if (user?.role !== "admin" && !(["manager", "staff"].includes(user?.role || "") && user?.permissions?.includes("notifications:send"))) return <NoAccess />;
  return selectedBranchId ? <Composer key={selectedBranchId} branchId={selectedBranchId} /> : null;
}
