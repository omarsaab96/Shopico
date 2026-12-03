import { useSyncExternalStore } from "react";

export const notificationTones = ["chime", "bell", "ping", "doorbell", "soft", "marimba", "sparkle", "doubleBeep", "urgent"] as const;
export type NotificationTone = typeof notificationTones[number];
const CHANGE_EVENT = "shopico:notification-sound";
const subscribe = (notify: () => void) => {
  window.addEventListener(CHANGE_EVENT, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(CHANGE_EVENT, notify);
    window.removeEventListener("storage", notify);
  };
};
export function getNotificationSound() {
  const tone = localStorage.getItem("notificationTone");
  const storedVolume = localStorage.getItem("notificationVolume");
  const volume = storedVolume === null ? 70 : Number(storedVolume);
  const duration = Number(localStorage.getItem("notificationDuration") ?? 3);
  return {
    enabled: localStorage.getItem("notificationSound") === "true",
    tone: (notificationTones.includes(tone as NotificationTone) ? tone : "chime") as NotificationTone,
    volume: Number.isFinite(volume) ? Math.max(0, Math.min(100, volume)) : 70,
    duration: [0, 1, 3, 5, 10].includes(duration) ? duration : 3,
  };
}
export function setNotificationSound(value: Partial<ReturnType<typeof getNotificationSound>>) {
  if (value.enabled !== undefined) localStorage.setItem("notificationSound", String(value.enabled));
  if (value.tone !== undefined) localStorage.setItem("notificationTone", value.tone);
  if (value.volume !== undefined) localStorage.setItem("notificationVolume", String(value.volume));
  if (value.duration !== undefined) localStorage.setItem("notificationDuration", String(value.duration));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}
export function useNotificationSound() {
  useSyncExternalStore(subscribe, () => JSON.stringify(getNotificationSound()));
  return getNotificationSound();
}
