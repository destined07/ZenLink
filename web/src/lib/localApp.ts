import { useCallback, useEffect, useState } from "react";
import { navigate } from "./router";

/** Default local node started by `zenlink serve` / `scripts/run_api.py`. */
export const LOCAL_APP_ORIGIN = "http://127.0.0.1:8000";
export const LOCAL_HEALTH_URL = `${LOCAL_APP_ORIGIN}/api/health`;
/** Canonical public script URL — works from any machine, never a loopback IP. */
export const INSTALL_SCRIPT_URL =
  "https://raw.githubusercontent.com/destined07/ZenLink/main/install.sh";
export const INSTALL_COMMAND = `curl -fsSL ${INSTALL_SCRIPT_URL} | sh`;

export type LocalStatus = "checking" | "up" | "down";

/** The hosted page and the local node are the same origin when served by the API itself. */
export function isServedLocally(): boolean {
  if (typeof window === "undefined") return false;
  const { protocol, hostname, port } = window.location;
  return protocol === "http:" && (hostname === "127.0.0.1" || hostname === "localhost") && port === "8000";
}

async function probe(signal?: AbortSignal): Promise<boolean> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 1500);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort);
  try {
    const response = await fetch(LOCAL_HEALTH_URL, {
      method: "GET",
      mode: "cors",
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) return false;
    const body = (await response.json()) as { status?: string; protocol?: string };
    return body.status === "ok" && body.protocol === "zenlink";
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

/**
 * Poll the local node's health endpoint. Fast probes (2s) while the install
 * panel is open, slower background checks (10s) otherwise. Stops when the tab
 * is hidden so a background storefront costs nothing.
 */
export function useLocalApp(active: boolean): { status: LocalStatus; recheck: () => void } {
  const [status, setStatus] = useState<LocalStatus>(isServedLocally() ? "up" : "checking");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (isServedLocally()) {
      setStatus("up");
      return;
    }
    let cancelled = false;
    let timer = 0;
    const ac = new AbortController();

    const check = async () => {
      const ok = await probe(ac.signal);
      if (cancelled) return;
      setStatus(ok ? "up" : "down");
      timer = window.setTimeout(check, active ? 2000 : 10000);
    };
    const onVisibility = () => {
      if (document.hidden) {
        window.clearTimeout(timer);
      } else {
        window.clearTimeout(timer);
        void check();
      }
    };

    void check();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      ac.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [active, tick]);

  const recheck = useCallback(() => setTick((n) => n + 1), []);
  return { status, recheck };
}

/** Deep link to the engineering lab on the local node. */
export const LOCAL_LAB_URL = `${LOCAL_APP_ORIGIN}/#/engineering`;

/**
 * Open the engineering lab on the running local node. On the same origin this
 * is an in-app route change; from a hosted page it is a single top-level
 * navigation straight into /#/engineering (one click, no stop at the landing page).
 */
export function openLocalApp(): void {
  if (isServedLocally()) {
    navigate("/engineering");
    return;
  }
  window.location.href = LOCAL_LAB_URL;
}

/**
 * Absolute URL for the install script. Hosted pages serve it from their own
 * origin; when the page is being viewed from a loopback host (the local node
 * or a dev server), fall back to the public GitHub URL so the command never
 * points at 127.0.0.1.
 */
export function installCommand(): string {
  if (typeof window === "undefined") return INSTALL_COMMAND;
  const { protocol, hostname } = window.location;
  const loopback = hostname === "127.0.0.1" || hostname === "localhost" || hostname === "::1";
  if (protocol === "http:" && loopback) {
    return INSTALL_COMMAND;
  }
  return `curl -fsSL ${window.location.origin}/install.sh | sh`;
}
