import type { NotificationTone } from "./notificationSound";

const tonePatterns: Record<NotificationTone, { notes: number[][]; duration: number; wave?: OscillatorType }> = {
  chime: { notes: [[0, 880], [0.18, 1174]], duration: 0.3 },
  bell: { notes: [[0, 659], [0.16, 988], [0.32, 1318]], duration: 0.3 },
  ping: { notes: [[0, 1047]], duration: 0.3 },
  doorbell: { notes: [[0, 784], [0.35, 622]], duration: 0.55 },
  soft: { notes: [[0, 392], [0.25, 523]], duration: 0.5 },
  marimba: { notes: [[0, 523], [0.13, 659], [0.26, 784]], duration: 0.18, wave: "triangle" },
  sparkle: { notes: [[0, 1047], [0.12, 1319], [0.24, 1568], [0.36, 2093]], duration: 0.28 },
  doubleBeep: { notes: [[0, 880], [0.22, 880]], duration: 0.12, wave: "triangle" },
  urgent: { notes: [[0, 880], [0.16, 1174], [0.4, 880], [0.56, 1174]], duration: 0.12, wave: "triangle" },
};

interface AlertItem {
  _id: string;
  title: { en: string; ar: string };
  body: { en: string; ar: string };
}

export class NotificationAlerts {
  private audio: AudioContext | null = null;
  private desktop = new Set<Notification>();
  private playing = new Set<OscillatorNode>();

  stop() {
    for (const oscillator of this.playing) { try { oscillator.stop(); } catch { /* Already ended. */ } }
    this.playing.clear();
  }

  async unlock() {
    if (!this.audio || this.audio.state === "closed") this.audio = new AudioContext();
    if (this.audio.state === "suspended") await this.audio.resume();
  }

  async play(tone: NotificationTone = "chime", volume = 70, durationSeconds = 0) {
    await this.unlock();
    const audio = this.audio!;
    if (audio.state !== "running") throw new Error("Audio playback is blocked");
    this.stop();
    const level = Math.max(0, Math.min(100, volume)) / 100;
    if (!level) return;
    const pattern = tonePatterns[tone] || tonePatterns.chime;
    const patternLength = Math.max(...pattern.notes.map(([offset]) => offset)) + pattern.duration + 0.02;
    const duration = Number.isFinite(durationSeconds) && durationSeconds > 0 ? Math.min(10, durationSeconds) : patternLength;
    const baseTime = audio.currentTime;
    for (let repeat = 0; repeat < duration; repeat += patternLength + 0.15) {
    for (const [offset, frequency] of pattern.notes) {
      const remaining = duration - repeat - offset;
      if (remaining < 0.06) continue;
      const noteDuration = Math.min(pattern.duration, remaining - 0.02);
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      const start = baseTime + repeat + offset;
      oscillator.frequency.value = frequency;
      oscillator.type = pattern.wave || "sine";
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.2 * level, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + noteDuration);
      oscillator.connect(gain);
      gain.connect(audio.destination);
      this.playing.add(oscillator);
      oscillator.onended = () => { this.playing.delete(oscillator); oscillator.disconnect(); gain.disconnect(); };
      oscillator.start(start);
      oscillator.stop(start + noteDuration + 0.02);
    }
    }
  }

  show(item: AlertItem, lang: "en" | "ar", onClick: () => void) {
    if (!("Notification" in window) || Notification.permission !== "granted" ||
      (document.visibilityState === "visible" && document.hasFocus())) return;
    try {
      const notification = new Notification(item.title[lang], {
        body: item.body[lang], icon: "/shopico_logo.png", tag: item._id,
        // The app chime follows the speaker setting; avoid a second OS sound.
        silent: true,
      });
      this.desktop.add(notification);
      notification.onclick = () => { window.focus(); notification.close(); onClick(); };
      notification.onclose = () => this.desktop.delete(notification);
    } catch { /* Unsupported browser/OS settings must not interrupt the event stream. */ }
  }

  clearDesktop() {
    for (const notification of this.desktop) notification.close();
    this.desktop.clear();
  }

  dispose() {
    this.stop();
    this.clearDesktop();
    const audio = this.audio;
    this.audio = null;
    if (audio && audio.state !== "closed") void audio.close().catch(() => {});
  }
}
