interface PollingEnvironment {
  visible: () => boolean;
  schedule: (callback: () => void, delay: number) => number;
  cancel: (timer: number) => void;
  subscribe: (listener: () => void) => () => void;
}

// Only mounted while campaigns are active. Refreshes never overlap or run in hidden tabs.
export function pollCampaignHistory(refresh: () => Promise<void>, environment?: PollingEnvironment) {
  const env = environment || {
    visible: () => document.visibilityState === "visible",
    schedule: (callback: () => void, delay: number) => window.setTimeout(callback, delay),
    cancel: (timer: number) => window.clearTimeout(timer),
    subscribe: (listener: () => void) => {
      document.addEventListener("visibilitychange", listener);
      return () => document.removeEventListener("visibilitychange", listener);
    },
  };
  let stopped = false, running = false;
  let timer: number | undefined;
  const schedule = () => {
    if (!stopped && !running && timer === undefined && env.visible()) timer = env.schedule(() => { timer = undefined; void tick(); }, 10000);
  };
  const tick = async () => {
    if (stopped || running || !env.visible()) return;
    running = true;
    try { await refresh(); }
    catch { /* The history loader displays request failures. */ }
    finally { running = false; schedule(); }
  };
  const unsubscribe = env.subscribe(() => {
    if (timer !== undefined) { env.cancel(timer); timer = undefined; }
    if (env.visible()) void tick();
  });
  schedule();
  return () => { stopped = true; if (timer !== undefined) env.cancel(timer); unsubscribe(); };
}
