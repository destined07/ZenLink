import { useEffect, useState } from "react";
import { ArrowRightIcon, CheckIcon, CloseIcon, TerminalIcon } from "./icons";
import { installCommand, openLocalApp, useLocalApp } from "../lib/localApp";

type Variant = "primary" | "outline" | "compact";

function CopyInstall({ command }: { command: string }) {
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (copied === "idle") return;
    const timer = window.setTimeout(() => setCopied("idle"), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-white/70 transition-colors duration-300 hover:border-white/35 hover:text-white"
    >
      {copied === "copied" ? (
        <>
          <CheckIcon className="h-3 w-3" /> copied
        </>
      ) : copied === "failed" ? (
        "select all"
      ) : (
        "copy"
      )}
    </button>
  );
}

function InstallPanel({ onClose }: { onClose: () => void }) {
  const { status, recheck } = useLocalApp(true);
  const command = installCommand();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  const up = status === "up";

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-ink/35 p-4 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-panel-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="hero-rise relative w-full max-w-[580px] overflow-hidden rounded-[24px] border border-white/70 bg-[#fbfaf8] shadow-[0_40px_100px_-30px_rgba(26,26,26,.45)]"
        style={{ ["--d" as string]: "0.02s" }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-44"
          style={{
            background:
              "radial-gradient(70% 100% at 50% 0%, rgba(125,232,248,0.42), transparent 72%)",
          }}
        />
        <div className="relative p-6 sm:p-8">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className="absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-ink/5 hover:text-ink"
          >
            <CloseIcon className="h-4 w-4" />
          </button>

          <p className="eyebrow">One command</p>
          <h2 id="install-panel-title" className="mt-3 text-[1.7rem] font-semibold leading-[1.12] tracking-[-0.035em] text-ink">
            Run ZenLink on your machine
          </h2>
          <p className="mt-3 max-w-[46ch] text-[14.5px] leading-relaxed text-secondary">
            Installs the C++ transport engine, the local API and this app. Everything stays on
            your computer — no account, no billing.
          </p>

          <div className="mt-6 overflow-hidden rounded-2xl bg-[#151514]">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5">
              <span className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">
                <TerminalIcon className="h-3.5 w-3.5" /> terminal
              </span>
              <CopyInstall command={command} />
            </div>
            <pre className="overflow-x-auto px-4 py-4 font-mono text-[12.5px] leading-[1.8] text-[#f4f1ea]">
              <span className="select-none text-[#8fe8f5]/70">$ </span>
              {command}
            </pre>
          </div>

          <ol className="mt-5 grid gap-2 text-[13.5px] text-secondary">
            {[
              "Installs ZenLink to ~/.zenlink and links the zenlink command.",
              "Run zenlink open — it starts the local node and opens http://127.0.0.1:8000.",
            ].map((line, i) => (
              <li key={line} className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-line bg-white font-mono text-[10px] text-muted">
                  {i + 1}
                </span>
                <span className="leading-snug">{line}</span>
              </li>
            ))}
          </ol>

          <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-line bg-white/70 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5 text-[13px] text-secondary" aria-live="polite">
              <span
                aria-hidden="true"
                className={`relative inline-flex h-2 w-2 rounded-full ${up ? "bg-[#2fb36b]" : "bg-[#d99a4e]"}`}
              >
                {!up && status !== "checking" && (
                  <span className="absolute inset-0 animate-ping rounded-full bg-[#d99a4e] opacity-60" />
                )}
              </span>
              {status === "checking"
                ? "Checking for a local node…"
                : up
                  ? "Local node found at 127.0.0.1:8000"
                  : "Waiting for 127.0.0.1:8000 to answer…"}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!up && (
                <button type="button" className="button-secondary min-h-10 px-4 py-2 text-[13.5px]" onClick={recheck}>
                  Check again
                </button>
              )}
              {/* Always available: the lab opens in one click even if the health probe was blocked. */}
              <button type="button" className="button-primary min-h-10 px-4 py-2 text-[13.5px]" onClick={openLocalApp}>
                Open ZenLink <ArrowRightIcon className="h-4 w-4" />
              </button>
            </div>
          </div>

          <p className="mt-4 text-[12.5px] text-muted">
            Prefer the long way?{" "}
            <a href="#/setup" onClick={onClose} className="font-medium text-ink underline decoration-line decoration-2 underline-offset-4 hover:decoration-accent">
              Read the setup guide
            </a>
            .
          </p>
        </div>
      </div>
    </div>
  );
}

export function OpenAppButton({
  variant = "primary",
  label = "Open the app",
  className = "",
}: {
  variant?: Variant;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const { status } = useLocalApp(open);

  function click() {
    if (status === "up") {
      openLocalApp();
      return;
    }
    setOpen(true);
  }

  const styles: Record<Variant, string> = {
    primary: "button-primary",
    outline: "button-outline",
    compact: "button-primary min-h-9 rounded-lg px-4 py-1.5 text-[13.5px]",
  };

  return (
    <>
      <button type="button" onClick={click} className={`${styles[variant]} ${className}`}>
        {label}
        <ArrowRightIcon className="h-4 w-4" />
      </button>
      {open && <InstallPanel onClose={() => setOpen(false)} />}
    </>
  );
}
