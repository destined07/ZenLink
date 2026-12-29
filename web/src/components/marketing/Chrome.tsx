import { useEffect, useState } from "react";
import { CheckIcon } from "../icons";

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (state === "idle") return;
    const timer = window.setTimeout(() => setState("idle"), 1800);
    return () => window.clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(area);
        if (!ok) throw new Error("copy command rejected");
      }
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={state === "copied" ? `${label}: copied` : `${label} command`}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-white/70 transition-colors duration-300 hover:border-white/30 hover:text-white"
    >
      {state === "copied" ? (
        <>
          <CheckIcon className="h-3 w-3" /> copied
        </>
      ) : state === "failed" ? (
        "select all"
      ) : (
        label
      )}
    </button>
  );
}

/** Concave wave that closes a tinted section into the cream canvas below. */
export function ConcaveBottom({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1440 64"
      preserveAspectRatio="none"
      className={`block h-[44px] w-full text-canvas sm:h-[64px] ${className}`}
    >
      <path d="M0 64V22C300-20 1140-20 1440 22V64Z" fill="currentColor" />
    </svg>
  );
}

/** Mirror of ConcaveBottom for the opening edge of a tinted section. */
export function ConcaveTop({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1440 64"
      preserveAspectRatio="none"
      className={`block h-[44px] w-full rotate-180 text-canvas sm:h-[64px] ${className}`}
    >
      <path d="M0 64V22C300-20 1140-20 1440 22V64Z" fill="currentColor" />
    </svg>
  );
}
