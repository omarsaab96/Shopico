import DeliveryRangeSlider from "../components/DeliveryRangeSlider";
import NotificationSoundSettings from "../components/NotificationSoundSettings";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Card from "../components/Card";
import ImageEditorModal from "../components/ImageEditorModal";
import { confirmDelete } from "../utils/confirm";
import type { Currency, Settings } from "../types/api";
import { fetchCurrencies, fetchSettings, updateSettings, getImageKitAuth } from "../api/client";
import { useI18n } from "../context/I18nContext";
import { usePermissions } from "../hooks/usePermissions";
import { useBranch } from "../context/BranchContext";

const SettingsPage = () => {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [currencies, setCurrencies] = useState<Currency[]>([]);
  const [saving, setSaving] = useState(false);
  const [qrUploading, setQrUploading] = useState(false);
  const [qrUploadError, setQrUploadError] = useState("");
  const [qrEditorFile, setQrEditorFile] = useState<File | null>(null);
  const uploadRequest = useRef(0);
  const [saveError, setSaveError] = useState("");
  const [loading, setLoading] = useState(true);
  const { t, lang } = useI18n();
  const { can } = usePermissions();
  const { selectedBranchId } = useBranch();
  const canManage = can("settings:manage");

  useEffect(() => {
    uploadRequest.current += 1;
    setQrUploading(false);
    setQrUploadError("");
    setQrEditorFile(null);
    if (!selectedBranchId) return;
    setLoading(true);
    Promise.all([fetchSettings(), fetchCurrencies()])
      .then(([settingsData, currencyData]) => {
        setSettings({
          ...settingsData, deliveryRanges: settingsData.deliveryRanges?.length ? settingsData.deliveryRanges : [
            { upToKm: settingsData.deliveryFreeKm > 0 ? settingsData.deliveryFreeKm : 1, price: 0 },
            { upToKm: Math.max((settingsData.deliveryFreeKm || 1) + 1, settingsData.deliveryRangeEndKm ?? 3), price: settingsData.deliveryRangeFee ?? 15 },
            { upToKm: null, price: settingsData.deliveryAdditionalRatePerKm ?? 5 },
          ]
        });
        setCurrencies(currencyData.filter((currency) => currency.isActive));
      })
      .finally(() => setLoading(false));
  }, [selectedBranchId]);

  if (loading || !settings) {
    return (
      <>
        <Card title={t("settings.operational")} subTitle="">
          <div className="form">
            {Array.from({ length: 6 }).map((_, idx) => (
              <label key={`skeleton-${idx}`}>
                <span className="skeleton-line w-140" />
                <span className="skeleton-line w-180" />
              </label>
            ))}
          </div>
        </Card>
        <Card title={t("settings.membership")} subTitle="">
          <div className="form">
            {Array.from({ length: 6 }).map((_, idx) => (
              <label key={`skeleton-m-${idx}`}>
                <span className="skeleton-line w-140" />
                <span className="skeleton-line w-180" />
              </label>
            ))}
          </div>
        </Card>
      </>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    if (saving || qrUploading || qrEditorFile) return;
    const ranges = settings.deliveryRanges || [];
    if (!ranges.length || ranges.some((range, index) => !Number.isFinite(range.price) || range.price < 0 ||
      (index === ranges.length - 1 ? range.upToKm !== null : range.upToKm === null || !Number.isFinite(range.upToKm) || range.upToKm > 300 || range.upToKm <= (index ? ranges[index - 1].upToKm! : 0)))) {
      setSaveError(t("delivery.invalidRanges"));
      return;
    }
    setSaving(true);
    setSaveError("");
    try {
      const res = await updateSettings(settings);
      if (!res.deliveryRanges?.length) {
        setSaveError(t("delivery.saveFailed"));
        return;
      }
      setSettings(res);
    } catch (error: any) {
      setSaveError(error?.response?.data?.message || t("settingsSaveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const uploadQr = async (file: File) => {
    if (!canManage || saving || qrUploading) return;
    if (!file.type.startsWith("image/")) {
      setQrUploadError(t("shamCashQrInvalid"));
      return;
    }
    const request = ++uploadRequest.current;
    setQrUploading(true);
    setQrUploadError("");
    try {
      const auth = await getImageKitAuth();
      const form = new FormData();
      form.append("file", file);
      form.append("fileName", file.name);
      form.append("token", auth.token);
      form.append("signature", auth.signature);
      form.append("expire", String(auth.expire));
      form.append("publicKey", auth.publicKey || import.meta.env.VITE_IMAGEKIT_PUBLIC_KEY);
      form.append("folder", "/shopico");
      const response = await fetch(import.meta.env.VITE_IMAGEKIT_UPLOAD_URL, { method: "POST", body: form });
      const data = await response.json() as { url?: string };
      if (!response.ok || !data.url) throw new Error("Upload failed");
      if (request === uploadRequest.current) {
        setSettings(current => current ? { ...current, shamCashQrUrl: data.url } : current);
      }
    } catch {
      if (request === uploadRequest.current) setQrUploadError(t("shamCashQrUploadFailed"));
    } finally {
      if (request === uploadRequest.current) setQrUploading(false);
    }
  };

  const updateField = (key: keyof Settings, value: number) => setSettings({ ...settings, [key]: value });
  const updateToggle = (key: keyof Settings, value: boolean) => setSettings({ ...settings, [key]: value });
  const getCurrencySymbol = (currency: Currency) => {
    const localized = currency.symbol?.[lang] || currency.symbol?.en || currency.symbol?.ar || "";
    if (lang === "ar" && localized.toLowerCase?.() === currency.symbol?.en?.toLowerCase?.()) {
      const translated = t(`currencySymbol.${currency.symbol.en.toUpperCase()}`);
      if (translated !== `currencySymbol.${currency.symbol.en.toUpperCase()}`) return translated;
    }
    return localized;
  };
  const getCurrencyThresholds = (currency: Currency) => {
    const match = settings.membershipThresholdsByCurrency?.find((entry) => {
      const entryCurrency = entry.currency;
      const entryCurrencyId = typeof entryCurrency === "string" ? entryCurrency : entryCurrency?._id;
      return entryCurrencyId === currency._id;
    });
    if (match?.thresholds) return match.thresholds;
    if (currency.isPrimary) return settings.membershipThresholds;
    const rate = Number(currency.exchangeRate || 1);
    return {
      silver: Math.round(settings.membershipThresholds.silver / rate),
      gold: Math.round(settings.membershipThresholds.gold / rate),
      platinum: Math.round(settings.membershipThresholds.platinum / rate),
      diamond: Math.round(settings.membershipThresholds.diamond / rate),
    };
  };
  const updateCurrencyThreshold = (currency: Currency, level: "silver" | "gold" | "platinum" | "diamond", value: number) => {
    const existing = settings.membershipThresholdsByCurrency || [];
    const current = getCurrencyThresholds(currency);
    const nextEntry = { currency: currency._id, thresholds: { ...current, [level]: value } };
    const next = existing.some((entry) => {
      const entryCurrency = entry.currency;
      const entryCurrencyId = typeof entryCurrency === "string" ? entryCurrency : entryCurrency?._id;
      return entryCurrencyId === currency._id;
    })
      ? existing.map((entry) => {
        const entryCurrency = entry.currency;
        const entryCurrencyId = typeof entryCurrency === "string" ? entryCurrency : entryCurrency?._id;
        return entryCurrencyId === currency._id ? nextEntry : entry;
      })
      : [...existing, nextEntry];
    const nextSettings = { ...settings, membershipThresholdsByCurrency: next };
    if (currency.isPrimary) {
      nextSettings.membershipThresholds = { ...settings.membershipThresholds, [level]: value };
    }
    setSettings(nextSettings);
  };

  return (
    <>

      <form className="form" onSubmit={submit}>
        <Card title={t("settings.operational")} subTitle="">
          <div className="settingsFieldRow">
            <label htmlFor="shamCashWalletAddressField">
              {t("shamCashWalletAddress")}
            </label>
            <input
              dir="ltr"
              style={{ textAlign: lang === "ar" ? "right" : "left" }}
              value={settings.shamCashWalletAddress || ""}
              required
              maxLength={200}
              onChange={e => setSettings({ ...settings, shamCashWalletAddress: e.target.value })}
              disabled={!canManage}
              id="shamCashWalletAddressField"
            />
          </div>

          <div className="settingsFieldRow">
            <label htmlFor="shamCashQrUpload">{t("shamCashQrUrl")}</label>
            <span className="muted">{t("shamCashQrHint")}</span>
            <div className="thumb-row prodImgCell" style={{ marginBottom: 20 }}>
              {settings.shamCashQrUrl && (
                <div className="thumb">
                  <div className="listImage" style={{ width: 120, height: 120 }}>
                    <img src={settings.shamCashQrUrl} alt={t("shamCashQrUrl")} style={{ borderRadius: 0, objectFit: "contain", background: "white" }} />
                    {canManage && <button type="button" className="removeImageBtn" aria-label={t("delete")}
                      disabled={saving || qrUploading}
                      onClick={async () => {
                        if (await confirmDelete(t)) setSettings(current => current ? { ...current, shamCashQrUrl: "" } : current);
                      }}>
                      <img src="deleteIcon.png" alt="" />
                    </button>}
                  </div>
                </div>
              )}
              <div className="uploadDiv">
                <label htmlFor="shamCashQrUpload" className="uploadBtn" aria-label={t("shamCashQrUrl")}
                  style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 60, height: 60 }}>
                  <img src={qrUploading ? "loading.gif" : "plusIcon.png"} alt="" style={{ width: 30, height: 30 }} />
                </label>
                <input id="shamCashQrUpload" className="uploadForm" type="file" accept="image/*"
                  disabled={!canManage || saving || qrUploading}
                  onChange={e => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    if (!file.type.startsWith("image/")) { setQrUploadError(t("shamCashQrInvalid")); return; }
                    setQrUploadError("");
                    setQrEditorFile(file);
                  }} />
              </div>
            </div>
            {qrUploading && <div role="status">{t("shamCashQrUploading")}</div>}
            {qrUploadError && <div className="error" role="alert">{qrUploadError}</div>}
          </div>

          <div className="settingsFieldRow">
            <label htmlFor="supportPhoneField">
              {t("supportPhone")}
            </label>
            <input
              type="tel"
              dir="ltr"
              style={{ textAlign: lang === "ar" ? "right" : "left" }}
              value={settings.supportPhone || ""}
              onChange={(e) => setSettings({ ...settings, supportPhone: e.target.value })}
              pattern={String.raw`[+0-9 \(\)\-]*`}
              maxLength={40}
              placeholder="+963 ..."
              disabled={!canManage}
              id="supportPhoneField"
            />
          </div>

          {/* <div className="settingsFieldRow">
            <label>{t("delivery.ranges")}</label>
            <span className="muted">{t("delivery.rangesHint")}</span>
            <DeliveryRangeSlider key={selectedBranchId} ranges={settings.deliveryRanges || []} disabled={!canManage || saving}
              currency={currencies.find(currency => currency.isPrimary) ? getCurrencySymbol(currencies.find(currency => currency.isPrimary)!) : t("currencySymbol.SYP")}
              onChange={deliveryRanges => setSettings({ ...settings, deliveryRanges })} />
          </div> */}

          <div className="settingsFieldRow">
            <label htmlFor="minimumOrderAmountField">
              {t("minimumOrderAmount")}
            </label>
            <span className="muted">{t("minimumOrderAmountHint")}</span>
            {/* <span className="muted">{t("minimumOrderAmountHint")}</span> */}
            <input
              id="minimumOrderAmountField"
              type="number"
              min="0"
              step="0.01"
              value={settings.minimumOrderAmount ?? 0}
              onChange={(e) => updateField("minimumOrderAmount", Number(e.target.value))}
              disabled={!canManage}
            />
          </div>

          <div className="settingsFieldRow">
            <label htmlFor="orderCancellationWindowField">
              {t("orderCancellationWindowSeconds")}
            </label>
            <span className="muted">{t("orderCancellationWindowHint")}</span>
            <input
              id="orderCancellationWindowField"
              type="number"
              min="0"
              step="1"
              required
              value={settings.orderCancellationWindowSeconds ?? 120}
              onChange={(e) => updateField("orderCancellationWindowSeconds", Number(e.target.value))}
              disabled={!canManage}
            />
          </div>

          <div className="settingsFieldRow">
            <div className="checkboxContainer">
              <input
                id="allowMultipleCoupons"
                type="checkbox"
                checked={settings.allowMultipleCoupons}
                onChange={(e) => updateToggle("allowMultipleCoupons", e.target.checked)}
                disabled={!canManage}
              />
              <label htmlFor="allowMultipleCoupons">{t("allowMultipleCoupons")}</label>
            </div>
          </div>

          <div className="settingsFieldRow">
            <label htmlFor="membershipGraceDaysField">
              {t("membershipGraceDays")}
            </label>
            <input
              type="number"
              value={settings.membershipGraceDays}
              onChange={(e) => updateField("membershipGraceDays", Number(e.target.value))}
              disabled={!canManage}
              id="membershipGraceDaysField"
            />
          </div>
        </Card>

        <Card title={t("settings.membershipLevels")} subTitle="">
          <div className="thresholds">
            {/* <label>{t("levelsLabel")}</label> */}

            {currencies.map((currency) => {
              const thresholds = getCurrencyThresholds(currency);
              return (
                <div className="currencyGroup" key={currency._id}>
                  <div className="form-title">
                    <label style={{ marginBottom: 5 }}>{getCurrencySymbol(currency)} {currency.isPrimary ? `(${t("primary") || "Primary"})` : ""}</label>
                  </div>

                  <div className="grid row">
                    {(["silver", "gold", "platinum", "diamond"] as const).map((level) => (
                      <label key={`${currency._id}-${level}`}>
                        <span className="subLabel">{t(`level.${level}`)}</span>
                        <input
                          type="number"
                          value={thresholds[level]}
                          onChange={(e) => updateCurrencyThreshold(currency, level, Number(e.target.value))}
                          disabled={!canManage}
                          style={{ backgroundColor: '#fff' }}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card title={t("settings.membership")} subTitle="">
          <div className="settingsFieldRow">
            <label htmlFor="pointsPerAmountField">
              {t("pointsPerAmount")}
            </label>
            <input
              type="number"
              value={settings.pointsPerAmount}
              onChange={(e) => updateField("pointsPerAmount", Number(e.target.value))}
              disabled={!canManage}
              id="pointsPerAmountField"
            />
          </div>

          <div className="settingsFieldRow">
            <label htmlFor="rewardThresholdPointsField">
              {t("rewardThresholdPoints")}
            </label>
            <input
              type="number"
              value={settings.rewardThresholdPoints}
              onChange={(e) => updateField("rewardThresholdPoints", Number(e.target.value))}
              disabled={!canManage}
              id="rewardThresholdPointsField"
            />
          </div>

          <div className="settingsFieldRow">
            <label htmlFor="rewardValueField">
              {t("rewardValue")}
            </label>
            <input
              type="number"
              value={settings.rewardValue}
              onChange={(e) => updateField("rewardValue", Number(e.target.value))}
              disabled={!canManage}
              id="rewardValueField"
            />
          </div>
        </Card>

        <Card title={t("delivery.ranges")} subTitle="">
          <div className="settingsFieldRow">
            {/* <label>{t("delivery.ranges")}</label> */}
            {/* <span className="muted">{t("delivery.rangesHint")}</span> */}
            <DeliveryRangeSlider key={selectedBranchId} ranges={settings.deliveryRanges || []} disabled={!canManage || saving}
              currency={currencies.find(currency => currency.isPrimary) ? getCurrencySymbol(currencies.find(currency => currency.isPrimary)!) : t("currencySymbol.SYP")}
              onChange={deliveryRanges => setSettings({ ...settings, deliveryRanges })} />
          </div>
        </Card>

        <NotificationSoundSettings />

        {saveError && <div className="error" role="alert">{saveError}</div>}
        {canManage && (
          <button className="primary" disabled={saving || qrUploading || Boolean(qrEditorFile)}>
            {saving ? (t("saving") || "Saving...") : t("saveSettings")}
          </button>
        )}
      </form>


      {qrEditorFile && <ImageEditorModal file={qrEditorFile}
        onApply={file => { setQrEditorFile(null); void uploadQr(file); }}
        onCancel={() => setQrEditorFile(null)} />}
    </>
  );
};

export default SettingsPage;
