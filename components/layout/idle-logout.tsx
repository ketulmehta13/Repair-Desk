"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { idleLogout, keepSessionAlive } from "@/app/(auth)/actions";
import { IDLE_TIMEOUT_SECONDS, IDLE_WARNING_SECONDS, KEEPALIVE_INTERVAL_SECONDS } from "@/lib/session-policy";

const STORAGE_KEY = "rd:lastActivity";
const CHECK_EVERY_MS = 15_000;
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "scroll", "touchstart", "mousemove", "wheel"] as const;

/**
 * Signs staff out after 30 minutes of inactivity, with a 2-minute warning.
 *
 * The server enforces the same timeout on its own (the session cookie expires
 * 30 min after the last request); this component adds the UX:
 *  - clears an unattended screen instead of leaving customer data visible,
 *  - warns first, with "Stay signed in",
 *  - keeps the server session alive while someone is active but not making
 *    requests (e.g. reading a long page),
 *  - shares activity across tabs via localStorage, so working in one tab
 *    doesn't get you logged out of another.
 */
export function IdleLogout() {
  const lastActivity = useRef(0);
  const lastKeepAlive = useRef(0);
  const warningId = useRef<string | number | null>(null);
  const signingOut = useRef(false);

  useEffect(() => {
    lastKeepAlive.current = Date.now();

    const readShared = () => {
      try {
        return Number(window.localStorage.getItem(STORAGE_KEY)) || 0;
      } catch {
        return 0; // storage blocked (private mode etc.): fall back to this tab only
      }
    };

    const dismissWarning = () => {
      if (warningId.current !== null) {
        toast.dismiss(warningId.current);
        warningId.current = null;
      }
    };

    const markActive = () => {
      const now = Date.now();
      if (now - lastActivity.current < 1_000) return; // throttle high-frequency events
      lastActivity.current = now;
      try {
        window.localStorage.setItem(STORAGE_KEY, String(now));
      } catch {
        /* ignore */
      }
      dismissWarning();
    };

    const refreshServerSession = () => {
      lastKeepAlive.current = Date.now();
      keepSessionAlive().catch(() => {
        /* if the session is already gone, the next navigation goes to /login */
      });
    };

    const check = () => {
      if (signingOut.current) return;
      const now = Date.now();
      const idleMs = now - Math.max(lastActivity.current, readShared());

      if (idleMs >= IDLE_TIMEOUT_SECONDS * 1000) {
        signingOut.current = true;
        dismissWarning();
        void idleLogout();
        return;
      }

      if (idleMs >= (IDLE_TIMEOUT_SECONDS - IDLE_WARNING_SECONDS) * 1000) {
        warningId.current ??= toast.warning("You'll be signed out in 2 minutes because of inactivity.", {
          duration: Infinity,
          onDismiss: () => {
            warningId.current = null;
          },
          action: {
            label: "Stay signed in",
            onClick: () => {
              lastActivity.current = 0; // let markActive record immediately
              markActive();
              refreshServerSession();
            },
          },
        });
        return;
      }

      // Active recently but possibly without server requests: keep the session alive.
      if (
        idleMs < KEEPALIVE_INTERVAL_SECONDS * 1000 &&
        now - lastKeepAlive.current >= KEEPALIVE_INTERVAL_SECONDS * 1000
      ) {
        refreshServerSession();
      }
    };

    markActive();
    for (const event of ACTIVITY_EVENTS) window.addEventListener(event, markActive, { passive: true });
    // Re-check as soon as a backgrounded tab comes back (timers are throttled while hidden).
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(check, CHECK_EVERY_MS);

    return () => {
      for (const event of ACTIVITY_EVENTS) window.removeEventListener(event, markActive);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
      dismissWarning();
    };
  }, []);

  return null;
}
