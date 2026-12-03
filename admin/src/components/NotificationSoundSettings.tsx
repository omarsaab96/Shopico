import { useEffect, useRef, useState } from "react";
import Card from "./Card";
import { useI18n } from "../context/I18nContext";
import { NotificationAlerts } from "../utils/notificationAlerts";
import { notificationTones, setNotificationSound, useNotificationSound, type NotificationTone } from "../utils/notificationSound";

export default function NotificationSoundSettings() {
  const { t } = useI18n();
  const preferences = useNotificationSound();
  const alerts = useRef<NotificationAlerts | null>(null);
  const [error, setError] = useState("");
  const [showPermissionHelp, setShowPermissionHelp] = useState(false);
  const [permission, setPermission] = useState(() => "Notification" in window ? Notification.permission : "unsupported");
  useEffect(() => {
    const refresh = () => setPermission("Notification" in window ? Notification.permission : "unsupported");
    window.addEventListener("focus", refresh);
    return () => { window.removeEventListener("focus", refresh); alerts.current?.dispose(); };
  }, []);
  const test = async () => {
    setError("");
    if (!alerts.current) alerts.current = new NotificationAlerts();
    try { await alerts.current.play(preferences.tone, preferences.volume, preferences.duration); }
    catch { setError(t("notificationSound.playError")); }
  };
  return <Card title={t("notificationSound.title")} subTitle="">
    <div className="notification-sound-settings">
      <div className="settingsFieldRow">
        <label id="notification-sound-label" htmlFor="notification-sound-enabled">{t("notificationSound.enable")}</label>
        <button type="button" role="switch" aria-checked={preferences.enabled} aria-labelledby="notification-sound-label"
          id="notification-sound-enabled" className="notification-sound-switch" onClick={() => setNotificationSound({ enabled: !preferences.enabled })}>
          <span aria-hidden="true" />
        </button>
      </div>
      <div className="settingsFieldRow">
        <label htmlFor="notification-sound-tone">{t("notificationSound.tone")}</label>
        <select id="notification-sound-tone" value={preferences.tone} onChange={event => setNotificationSound({ tone: event.target.value as NotificationTone })}>
          {notificationTones.map(tone => <option key={tone} value={tone}>{t(`notificationSound.${tone}`)}</option>)}
        </select>
      </div>
      <div className="settingsFieldRow">
        <label htmlFor="notification-sound-duration">{t("notificationSound.duration")}</label>
        <select id="notification-sound-duration" value={preferences.duration} onChange={event => setNotificationSound({ duration: Number(event.target.value) })}>
          <option value={0}>{t("notificationSound.once")}</option>
          {[1, 3, 5, 10].map(seconds => <option key={seconds} value={seconds}>{seconds} {t("notificationSound.seconds")}</option>)}
        </select>
      </div>
      <div className="settingsFieldRow">
        <label htmlFor="notification-sound-volume">{t("notificationSound.volume")}: {preferences.volume}%</label>
        <input id="notification-sound-volume" type="range" min="0" max="100" step="1" value={preferences.volume} aria-valuetext={`${preferences.volume}%`} onChange={event => setNotificationSound({ volume: Number(event.target.value) })} />
      </div>
      <div className="notification-sound-preview">
        <button type="button" className="ghost-btn notification-sound-test" onClick={() => void test()}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m11 5-6 4H2v6h3l6 4z" /><path d="M15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14" /></svg>
          {t("notificationSound.test")}
        </button>
        <button type="button" className="ghost-btn" onClick={() => alerts.current?.stop()}>{t("notificationSound.stop")}</button>
        <p className="muted">{t("notificationSound.previewHint")}</p>
      </div>
      <div className="notification-sound-permission">
        <div className="notification-sound-permission-row">
          <span className="muted">{permission === "granted" ? t("notificationSound.browserEnabled") : permission === "denied" ? t("notificationSound.browserBlocked") : permission === "default" && window.isSecureContext ? t("notificationSound.browserAsk") : t("notificationSound.browserUnavailable")}</span>
          {(permission === "default" || permission === "denied") && window.isSecureContext && <button type="button" className="ghost-btn" onClick={() => {
            setError("");
            if (Notification.permission === "denied") {
              setPermission("denied");
              setShowPermissionHelp(true);
              return;
            }
            void Notification.requestPermission().then(value => {
              setPermission(value);
              setShowPermissionHelp(value === "denied");
            }).catch(() => setError(t("notificationSound.permissionError")));
          }}>{t("notificationSound.allowBrowser")}</button>}
        </div>
        {showPermissionHelp && permission !== "granted" && <div className="notification-sound-permission-help" role="status">
          <ol>
            <li>{t("notificationSound.allowStepOne")}</li>
            <li>{t("notificationSound.allowStepTwo")}</li>
            <li>{t("notificationSound.allowStepThree")}</li>
          </ol>
          <button type="button" className="ghost-btn" onClick={() => {
            const value = Notification.permission;
            setPermission(value);
            setShowPermissionHelp(value !== "granted");
          }}>{t("notificationSound.checkPermission")}</button>
        </div>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  </Card>;
}
