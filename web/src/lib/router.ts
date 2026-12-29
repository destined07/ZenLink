import { useEffect, useState } from "react";

export const ROUTES = [
  "/",
  "/setup",
  "/engineering",
  "/engineering/benchmarks",
  "/engineering/traces",
  "/engineering/protocol",
] as const;

export type Route = (typeof ROUTES)[number];

export function currentRoute(): Route {
  const raw = window.location.hash.replace(/^#/, "") || "/";
  const path = raw.startsWith("/") ? raw : `/${raw}`;
  return (ROUTES as readonly string[]).includes(path) ? (path as Route) : "/";
}

export function navigate(route: Route): void {
  window.location.hash = route === "/" ? "/" : route;
  window.dispatchEvent(new HashChangeEvent("hashchange"));
  window.scrollTo({ top: 0, behavior: "auto" });
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(currentRoute);
  useEffect(() => {
    const onChange = () => setRoute(currentRoute());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

export function routeTitle(route: Route): string {
  const titles: Record<Route, string> = {
    "/": "ZenLink — Reliable file transfer",
    "/setup": "Setup · ZenLink",
    "/engineering": "Engineering lab · ZenLink",
    "/engineering/benchmarks": "Benchmarks · ZenLink",
    "/engineering/traces": "Traces · ZenLink",
    "/engineering/protocol": "Protocol explorer · ZenLink",
  };
  return titles[route] ?? "ZenLink";
}
