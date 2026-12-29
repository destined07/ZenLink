import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { ActivityIcon, BeakerIcon, ChevronIcon, FileIcon, GitHubIcon, MenuIcon, NetworkIcon, ShieldIcon } from "./icons";
import { OpenAppButton } from "./OpenApp";
import type { Route } from "../lib/router";
import type { Route as AppRoute } from "../lib/router";

export const ZENLINK_REPO_URL = "https://github.com/destined07/ZenLink";

export function Brand({ compact = false, light = false }: { compact?: boolean; light?: boolean }) {
  return (
    <a href="#/" aria-label="ZenLink home" className="group inline-flex items-center gap-2.5 rounded-lg text-left">
      <span className="relative inline-flex h-7 w-7 items-center justify-center" aria-hidden="true">
        <span
          className={`absolute inset-0 rounded-[9px] transition-transform duration-500 ease-hop group-hover:-rotate-6 group-hover:scale-105 ${
            light ? "bg-white text-ink" : "bg-ink text-white"
          }`}
        />
        <span className="relative flex h-[11px] w-[11px] items-center justify-center">
          <span className="absolute inset-0 rounded-full border-[1.5px] border-current opacity-60" />
          <span className="h-[3.5px] w-[3.5px] rounded-full bg-current" />
        </span>
      </span>
      <span className={compact ? "hidden sm:block" : ""}>
        <span
          className={`block text-[17px] font-semibold leading-none tracking-[-0.03em] ${
            light ? "text-white" : "text-ink"
          }`}
        >
          ZenLink
        </span>
      </span>
    </a>
  );
}

const PUBLIC_NAV = [
  { label: "Product", href: "#product" },
  { label: "How it works", href: "#how-it-works" },
  { label: "Under the hood", href: "#under-the-hood" },
  { label: "Setup", href: "#setup" },
];

/**
 * Landing header. Sits transparent over the hero, turns into a blurred paper
 * bar once the page moves, hides on scroll-down and returns on scroll-up.
 */
export function PublicHeader() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let lastY = window.scrollY;
    let ticking = false;
    const update = () => {
      ticking = false;
      const y = window.scrollY;
      setScrolled(y > 24);
      if (open) {
        setHidden(false);
        lastY = y;
        return;
      }
      if (Math.abs(y - lastY) > 8) {
        setHidden(y > lastY && y > 200);
        lastY = y;
      }
    };
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(update);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    update();
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [open]);

  const solid = scrolled || open;

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-[transform,background-color,border-color,backdrop-filter] duration-500 ease-hop ${
        hidden ? "-translate-y-full" : "translate-y-0"
      } ${
        solid
          ? "border-b border-line/80 bg-[rgba(250,250,249,0.82)] backdrop-blur-xl backdrop-saturate-150"
          : "border-b border-transparent"
      }`}
    >
      <div className="page-shell flex h-[68px] items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-8">
          <Brand />
          <nav aria-label="Public" className="hidden items-center gap-6 lg:flex">
            {PUBLIC_NAV.map((item) => (
              <a
                key={item.label}
                href={item.href}
                className="text-[13.5px] font-medium text-ink/65 transition-colors duration-200 hover:text-ink"
              >
                {item.label}
              </a>
            ))}
            <a
              href="#/engineering"
              className="text-[13.5px] font-medium text-ink/65 transition-colors duration-200 hover:text-ink"
            >
              Labs
            </a>
          </nav>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={ZENLINK_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="ZenLink on GitHub (opens in a new tab)"
            className="hidden h-9 w-9 items-center justify-center rounded-lg text-ink/60 transition-colors duration-200 hover:bg-ink/5 hover:text-ink sm:inline-flex"
          >
            <GitHubIcon className="h-[18px] w-[18px]" />
          </a>
          <div className="hidden sm:block">
            <OpenAppButton variant="compact" />
          </div>
          <button
            type="button"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-ink/10 bg-white/70 text-ink backdrop-blur transition-colors hover:bg-white lg:hidden"
            aria-label={open ? "Close navigation" : "Open navigation"}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <MenuIcon className="h-5 w-5" />
          </button>
        </div>
      </div>
      {open && (
        <nav
          aria-label="Public mobile"
          className="mx-4 mb-4 rounded-2xl border border-line bg-canvas p-2 shadow-panel lg:hidden"
        >
          <div className="grid gap-0.5">
            {PUBLIC_NAV.map((item) => (
              <a
                key={item.label}
                href={item.href}
                onClick={() => setOpen(false)}
                className="rounded-xl px-4 py-2.5 text-[15px] text-ink transition-colors hover:bg-surface"
              >
                {item.label}
              </a>
            ))}
            <a
              href="#/engineering"
              onClick={() => setOpen(false)}
              className="rounded-xl px-4 py-2.5 text-[15px] text-ink transition-colors hover:bg-surface"
            >
              Labs
            </a>
            <a
              href="#/setup"
              onClick={() => setOpen(false)}
              className="rounded-xl px-4 py-2.5 text-[15px] text-ink transition-colors hover:bg-surface"
            >
              Setup guide
            </a>
            <a
              href={ZENLINK_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-xl px-4 py-2.5 text-[15px] text-ink transition-colors hover:bg-surface"
            >
              <GitHubIcon className="h-4 w-4" /> GitHub
            </a>
            <div className="mt-2" onClick={() => setOpen(false)}>
              <OpenAppButton className="w-full" />
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}

const ENGINEERING_NAV: Array<{ route: AppRoute; label: string; icon: typeof ActivityIcon }> = [
  { route: "/engineering/benchmarks", label: "Benchmark Lab", icon: ActivityIcon },
  { route: "/engineering/traces", label: "Trace Explorer", icon: FileIcon },
  { route: "/engineering/protocol", label: "Protocol Explorer", icon: NetworkIcon },
];

export function AppShell({
  route,
  title,
  children,
  hideTitle = false,
}: {
  route: Route;
  title: string;
  children: ReactNode;
  hideTitle?: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const current = ENGINEERING_NAV.find((item) => item.route === route)?.label ?? "Workspace";

  function mobileLink(item: { route: AppRoute; label: string }) {
    const active = route === item.route;
    return (
      <a
        key={item.route}
        href={`#${item.route}`}
        onClick={() => setMenuOpen(false)}
        aria-current={active ? "page" : undefined}
        className={`flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
          active ? "bg-ink text-white" : "text-secondary hover:bg-surface hover:text-ink"
        }`}
      >
        {item.label}
      </a>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8f8f7]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[70] focus:rounded-lg focus:bg-ink focus:px-4 focus:py-2 focus:text-white"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-40 border-b border-line/80 bg-[rgba(250,250,249,0.86)] backdrop-blur-xl backdrop-saturate-150">
        <div className="mx-auto flex h-[60px] w-full max-w-[1400px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-ink/10 bg-white text-ink lg:hidden"
              aria-label={menuOpen ? "Close application navigation" : "Open application navigation"}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(!menuOpen)}
            >
              <MenuIcon className="h-5 w-5" />
            </button>
            <Brand compact />
            <span className="hidden h-5 w-px bg-line md:block" aria-hidden="true" />
            <span className="hidden items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-muted md:inline-flex">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#2fb36b]" aria-hidden="true" />
              engineering lab
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <a
              href="#/"
              className="hidden rounded-lg px-3 py-2 text-[13px] font-medium text-secondary transition-colors hover:bg-ink/5 hover:text-ink sm:inline-flex"
            >
              Website
            </a>
            <a
              href="#/setup"
              className="hidden rounded-lg px-3 py-2 text-[13px] font-medium text-secondary transition-colors hover:bg-ink/5 hover:text-ink sm:inline-flex"
            >
              Setup
            </a>
            <a
              href={ZENLINK_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="ZenLink on GitHub (opens in a new tab)"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-ink/5 hover:text-ink"
            >
              <GitHubIcon className="h-4 w-4" />
            </a>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1400px] gap-6 px-4 py-6 sm:px-6 lg:gap-8 lg:py-8">
        <aside className="hidden w-[228px] shrink-0 lg:block" aria-label="Engineering navigation">
          <div className="sticky top-[84px] flex flex-col gap-6">
            <nav aria-label="Engineering" className="grid gap-0.5">
              <p className="mb-2 px-3 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-muted">
                Workspace
              </p>
              <a
                href="#/engineering"
                aria-current={route === "/engineering" ? "page" : undefined}
                className={`flex items-center justify-between rounded-xl px-3 py-2 text-[13.5px] font-medium transition-colors ${
                  route === "/engineering"
                    ? "bg-white text-ink shadow-[inset_0_0_0_1px_rgba(26,26,26,0.08),0_1px_2px_rgba(26,26,26,0.04)]"
                    : "text-secondary hover:bg-white/70 hover:text-ink"
                }`}
              >
                <span className="flex items-center gap-2">
                  <BeakerIcon className="h-4 w-4 text-accent" /> Overview
                </span>
                <ChevronIcon className="h-3.5 w-3.5 text-muted" />
              </a>
              <p className="mb-1 mt-4 px-3 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-muted">
                Labs
              </p>
              {ENGINEERING_NAV.map((item) => {
                const Icon = item.icon;
                const active = route === item.route;
                return (
                  <a
                    key={item.route}
                    href={`#${item.route}`}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13.5px] font-medium transition-colors ${
                      active
                        ? "bg-white text-ink shadow-[inset_0_0_0_1px_rgba(26,26,26,0.08),0_1px_2px_rgba(26,26,26,0.04)]"
                        : "text-secondary hover:bg-white/70 hover:text-ink"
                    }`}
                  >
                    <Icon className={`h-4 w-4 ${active ? "text-accent" : "text-muted"}`} />
                    {item.label}
                  </a>
                );
              })}
            </nav>

            <div className="rounded-2xl border border-line bg-white/70 p-3.5">
              <div className="flex items-center gap-2 text-[12px] font-medium text-ink">
                <ShieldIcon className="h-3.5 w-3.5 text-[#2fb36b]" />
                Local by default
              </div>
              <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
                ZenLink binds to 127.0.0.1 and issues a fresh token per launch. Benchmarks, traces
                and protocol data come from the C++ engine on this machine.
              </p>
            </div>
          </div>
        </aside>

        <main id="main" tabIndex={-1} className="min-w-0 flex-1">
          <div className="mb-5 flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted lg:hidden">
            <span>ZenLink</span>
            <ChevronIcon className="h-3 w-3" />
            <span>{current}</span>
          </div>
          {menuOpen && (
            <nav aria-label="Engineering mobile" className="mb-6 rounded-2xl border border-line bg-white p-2.5 lg:hidden">
              <p className="px-2 pb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-muted">Engineering lab</p>
              <div className="grid gap-0.5">
                <a
                  href="#/engineering"
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-10 items-center rounded-xl px-3 py-2 text-sm font-medium text-secondary hover:bg-surface"
                >
                  Overview
                </a>
                {ENGINEERING_NAV.map((item) => mobileLink(item))}
                <a
                  href="#/setup"
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-10 items-center rounded-xl px-3 py-2 text-sm font-medium text-secondary hover:bg-surface"
                >
                  Setup guide
                </a>
              </div>
            </nav>
          )}

          <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
            {!hideTitle && (
              <div>
                <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.2em] text-accent">
                  Engineering lab
                </p>
                <h1 className="mt-2 text-[clamp(1.65rem,3vw,2.1rem)] font-semibold leading-[1.1] tracking-[-0.035em] text-ink">
                  {title}
                </h1>
              </div>
            )}
            <a
              href="#/"
              className="hidden items-center gap-1.5 text-[13px] font-medium text-muted transition-colors hover:text-ink lg:inline-flex"
            >
              Back to zenlink.dev <ChevronIcon className="h-3.5 w-3.5" />
            </a>
          </div>

          {children}
        </main>
      </div>

      <footer className="mt-10 border-t border-line/80">
        <div className="mx-auto flex w-full max-w-[1400px] flex-wrap items-center justify-between gap-3 px-4 py-5 font-mono text-[10.5px] uppercase tracking-[0.16em] text-muted sm:px-6">
          <span>ZenLink · local-only file transfer</span>
          <span>Real engine telemetry · nothing simulated</span>
        </div>
      </footer>
    </div>
  );
}
