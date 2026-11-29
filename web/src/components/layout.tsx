import { useState } from "react";
import type { ReactNode } from "react";
import { BeakerIcon, ChevronIcon, GitHubIcon, MenuIcon } from "./icons";
import type { Route } from "../lib/router";
import type { Route as AppRoute } from "../lib/router";

export const ZENLINK_REPO_URL = "https://github.com/destined07/ZenLink";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <a href="#/" className="inline-flex items-center gap-3 rounded-lg text-left">
      <span className="grid h-9 w-9 place-items-center rounded-[11px] bg-primary font-display text-sm font-semibold text-canvas">ZL</span>
      <span className={compact ? "hidden sm:block" : ""}>
        <span className="block font-display text-base font-semibold leading-tight">ZenLink</span>
        <span className="block text-[11px] text-muted">Reliable file transfer</span>
      </span>
    </a>
  );
}

const PUBLIC_NAV = [
  { label: "Product", href: "#product" },
  { label: "How It Works", href: "#how-it-works" },
  { label: "Technology", href: "#technology" },
  { label: "Documentation", href: "#documentation" },
  { label: "Get ZenLink", href: "#get-zenlink" },
];

export function PublicHeader() {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 border-b border-line/80 bg-canvas/95 backdrop-blur">
      <div className="page-shell flex h-[72px] items-center justify-between gap-4">
        <Brand />
        <nav aria-label="Public" className="hidden items-center gap-7 lg:flex">
          {PUBLIC_NAV.map((item) => (
            <a key={item.label} href={item.href} className="text-sm text-secondary transition-colors hover:text-ink">
              {item.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <a
            href={ZENLINK_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="ZenLink on GitHub (opens in a new tab)"
            className="hidden items-center gap-2 rounded-lg px-3 py-2 text-sm text-secondary transition-colors hover:bg-surface hover:text-ink lg:inline-flex"
          >
            <GitHubIcon className="h-4 w-4" /> GitHub
          </a>
          <a href="#/engineering" className="button-primary hidden sm:inline-flex">Engineering Lab</a>
          <button
            type="button"
            className="button-secondary h-10 w-10 px-0 lg:hidden"
            aria-label={open ? "Close navigation" : "Open navigation"}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <MenuIcon className="h-5 w-5" />
          </button>
        </div>
      </div>
      {open && (
        <nav aria-label="Public mobile" className="border-t border-line bg-white lg:hidden">
          <div className="page-shell grid gap-1 py-3">
            {PUBLIC_NAV.map((item) => (
              <a key={item.label} href={item.href} onClick={() => setOpen(false)} className="rounded-lg px-3 py-2 text-sm hover:bg-surface">
                {item.label}
              </a>
            ))}
            <a
              href={ZENLINK_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-surface"
            >
              <GitHubIcon className="h-4 w-4" /> GitHub
            </a>
            <a href="#/engineering" onClick={() => setOpen(false)} className="button-primary mt-2">Engineering Lab</a>
          </div>
        </nav>
      )}
    </header>
  );
}

const ENGINEERING_NAV: Array<{ route: AppRoute; label: string }> = [
  { route: "/engineering/benchmarks", label: "Benchmarks" },
  { route: "/engineering/traces", label: "Traces" },
  { route: "/engineering/protocol", label: "Protocol Explorer" },
];

function isEngineeringActive(route: Route, target: AppRoute): boolean {
  return route === target;
}

export function AppShell({ route, title, children, hideTitle = false }: { route: Route; title: string; children: ReactNode; hideTitle?: boolean }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const current = ENGINEERING_NAV.find((item) => item.route === route)?.label ?? "Engineering";

  function link(item: { route: AppRoute; label: string }, onNavigate?: () => void) {
    const active = isEngineeringActive(route, item.route);
    return (
      <a
        key={item.route}
        href={`#${item.route}`}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={`flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${active ? "bg-primary text-canvas" : "text-secondary hover:bg-surface hover:text-ink"}`}
      >
        {item.label}
      </a>
    );
  }

  return (
    <div className="min-h-screen bg-canvas">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-canvas">
        Skip to main content
      </a>
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/95 backdrop-blur">
        <div className="page-shell flex h-[68px] items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              className="button-secondary h-10 w-10 px-0 lg:hidden"
              aria-label={menuOpen ? "Close application navigation" : "Open application navigation"}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(!menuOpen)}
            >
              <MenuIcon className="h-5 w-5" />
            </button>
            <Brand compact />
          </div>
          <div className="hidden items-center gap-2 rounded-full border border-line bg-white px-3 py-1.5 text-xs text-muted sm:flex">
            <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
            Engineering telemetry & verification workspace
          </div>
          <div className="flex items-center gap-4">
            <a href="#/" className="hidden text-sm text-secondary hover:text-ink sm:inline">ZenLink website</a>
            <a
              href={ZENLINK_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="ZenLink on GitHub (opens in a new tab)"
              className="inline-flex items-center gap-2 rounded-lg px-2 py-2 text-sm text-secondary transition-colors hover:bg-surface hover:text-ink"
            >
              <GitHubIcon className="h-4 w-4" /> GitHub
            </a>
          </div>
        </div>
      </header>

      <div className="page-shell flex gap-8 py-8 lg:py-10">
        <aside className="hidden w-56 shrink-0 lg:block" aria-label="Engineering navigation">
          <div className="sticky top-24">
            <nav aria-label="Engineering">
              <a
                href="#/engineering"
                aria-current={route === "/engineering" ? "page" : undefined}
                className={`flex items-center justify-between rounded-xl px-3 py-2 text-sm font-medium ${route === "/engineering" ? "bg-surface text-ink font-semibold" : "text-secondary hover:bg-surface"}`}
              >
                <span className="flex items-center gap-2"><BeakerIcon className="h-4 w-4" /> Engineering</span>
                <ChevronIcon className="h-4 w-4" />
              </a>
              <div className="mt-1 grid gap-1 pl-3">
                {ENGINEERING_NAV.map((item) => (
                  <a
                    key={item.route}
                    href={`#${item.route}`}
                    aria-current={route === item.route ? "page" : undefined}
                    className={`rounded-lg px-3 py-1.5 text-sm ${route === item.route ? "font-semibold text-accent bg-accent/5" : "text-muted hover:text-ink"}`}
                  >
                    {item.label}
                  </a>
                ))}
              </div>
            </nav>
            <div className="mt-8 rounded-panel border border-line bg-surface p-4 text-xs leading-relaxed text-muted">
              ZenLink runs locally. Benchmarks, traces, and protocol specifications are generated by the C++ transport engine.
            </div>
          </div>
        </aside>

        <main id="main" tabIndex={-1} className="min-w-0 flex-1">
          <div className="mb-7 flex items-center gap-2 text-xs text-muted lg:hidden">
            <span>ZenLink</span><ChevronIcon className="h-3 w-3" /><span>{current}</span>
          </div>
          {menuOpen && (
            <nav aria-label="Engineering mobile" className="mb-7 rounded-panel border border-line bg-white p-3 lg:hidden">
              <div className="eyebrow mb-2 px-2">Engineering Workspace</div>
              <div className="grid gap-1">
                <a href="#/engineering" onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-2 text-sm hover:bg-surface">Overview</a>
                {ENGINEERING_NAV.map((item) => link(item, () => setMenuOpen(false)))}
              </div>
              <div className="hairline my-3" />
              <a href="#/" onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-2 text-sm text-secondary hover:bg-surface">Back to website</a>
              <a
                href={ZENLINK_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-secondary hover:bg-surface"
              >
                <GitHubIcon className="h-4 w-4" /> GitHub
              </a>
            </nav>
          )}
          {!hideTitle && (
            <div className="mb-8">
              <div className="eyebrow text-accent">Engineering workspace</div>
              <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
            </div>
          )}
          {children}
        </main>
      </div>

      <footer className="border-t border-line">
        <div className="page-shell flex flex-wrap items-center justify-between gap-3 py-6 text-xs text-muted">
          <span>ZenLink · local-only file transfer</span>
          <span>Real engine telemetry · no simulated activity</span>
        </div>
      </footer>
    </div>
  );
}
