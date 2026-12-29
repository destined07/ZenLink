import { useEffect, useRef } from "react";
import type { BenchmarkSnapshot } from "../../lib/types";
import { findSummary } from "../../lib/benchmarks";
import { ArrowRightIcon } from "../icons";
import { OpenAppButton } from "../OpenApp";
import { HeroBackdrop } from "./HeroBackdrop";
import { Reveal } from "./Reveal";

/** Gentle scroll lag on the stage; skipped under reduced motion. */
function useStageLag(ref: React.RefObject<HTMLDivElement>) {
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let raf = 0;
    let ticking = false;
    const paint = () => {
      ticking = false;
      const y = Math.min(window.scrollY * 0.045, 36);
      node.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
    };
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      raf = window.requestAnimationFrame(paint);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    paint();
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.cancelAnimationFrame(raf);
    };
  }, [ref]);
}

const HEADLINE: Array<Array<{ text: string; accent?: boolean }>> = [
  [{ text: "Your " }, { text: "files " }, { text: "keep moving.", accent: true }],
  [{ text: "Even " }, { text: "when " }, { text: "the " }, { text: "network " }, { text: "doesn’t." }],
];

function ProofStrip({ snapshot }: { snapshot: BenchmarkSnapshot | null }) {
  const loopback = findSummary(snapshot, "zenlink", "loopback");
  const loss1 = findSummary(snapshot, "zenlink", "loss1");
  const verified = snapshot ? snapshot.meta.verifiedRows : null;
  const total = snapshot ? snapshot.meta.rows : null;

  const stats: Array<{ value: string; label: string; detail: string }> = [
    {
      value: loopback ? `${Math.round(loopback.senderMbps.mean)} Mbit/s` : "—",
      label: "Mean throughput over loopback",
      detail: "10 MiB file, 3 runs",
    },
    {
      value: loss1?.retransmissions?.mean != null ? `${Math.round(loss1.retransmissions.mean)} chunks` : "—",
      label: "Resent at 1% packet loss",
      detail: "Transfer still SHA-256 verified",
    },
    {
      value: verified !== null && total !== null ? `${verified} / ${total}` : "—",
      label: "Committed benchmark rows verified",
      detail: "From results/benchmark.csv",
    },
    {
      value: "$0",
      label: "No account, no billing",
      detail: "Runs entirely on your machine",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-9 lg:grid-cols-4">
      {stats.map((stat, i) => (
        <Reveal key={stat.label} delay={i * 70} className="border-l border-line pl-5">
          <div className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-muted">
            {String(i + 1).padStart(2, "0")}
          </div>
          <div className="mt-3 text-[1.9rem] font-semibold leading-none tracking-[-0.04em] text-ink sm:text-[2.25rem]">
            {stat.value}
          </div>
          <div className="mt-3 text-[13.5px] leading-snug text-ink">{stat.label}</div>
          <div className="mt-1 text-[12.5px] text-muted">{stat.detail}</div>
        </Reveal>
      ))}
    </div>
  );
}

export function HeroSection({ snapshot }: { snapshot: BenchmarkSnapshot | null }) {
  const frameRef = useRef<HTMLDivElement>(null);
  useStageLag(frameRef);

  return (
    <section className="relative overflow-x-clip pb-14 pt-[104px] sm:pb-20">
      <div className="page-shell relative">
        <div className="relative z-10 max-w-[980px]">
          <p className="hero-rise eyebrow" style={{ ["--d" as string]: "0.05s" }}>
            Local file transfer · free and open source
          </p>

          <h1 className="headline-serif mt-6 text-[clamp(2.6rem,4.6vw,4rem)] leading-[1.08] text-ink">
            <span className="sr-only">
              Your files keep moving. Even when the network doesn’t.
            </span>
            <span aria-hidden="true">
              {HEADLINE.map((line, li) => (
                <span key={li} className="block">
                  {line.map((word, wi) => {
                    const i = (li === 0 ? 0 : HEADLINE[0].length) + wi;
                    return (
                      <span key={word.text} className="hero-word" style={{ ["--i" as string]: i }}>
                        {word.accent ? <em className="text-accent">{word.text}</em> : word.text}
                      </span>
                    );
                  })}
                </span>
              ))}
            </span>
          </h1>

          <p
            className="hero-rise lede mt-7 max-w-[58ch]"
            style={{ ["--d" as string]: "0.34s" }}
          >
            Send a file over a connection that drops, stalls, or loses packets. ZenLink resends
            only the chunks that went missing, resumes from a durable checkpoint after a
            disconnect, and checks SHA-256 before it says the file arrived.
          </p>

          <div
            className="hero-rise mt-9 flex flex-wrap items-center gap-3"
            style={{ ["--d" as string]: "0.44s" }}
          >
            <OpenAppButton />
            <a href="#how-it-works" className="button-outline">
              See how it works <ArrowRightIcon className="h-4 w-4 rotate-90" />
            </a>
          </div>

          <p
            className="hero-rise mt-6 font-mono text-[10.5px] uppercase tracking-[0.2em] text-muted"
            style={{ ["--d" as string]: "0.52s" }}
          >
            One command to install · no account · nothing leaves your machine
          </p>
        </div>

        {/* Stage: warm glass sky rising behind the framed product shot. */}
        <div className="relative mt-14 isolate sm:mt-20">
          <div className="hg" aria-hidden="true">
            <div className="hg__glass">
              <HeroBackdrop />
            </div>
          </div>

          <div ref={frameRef} className="hero-sharpen relative z-10 will-change-transform">
            <div className="glass-frame">
              <div className="glass-frame-inner">
                <img
                  src="/shots/workspace-live.png"
                  alt="The ZenLink workspace after a real 6 MiB transfer: a completed job, packet and ACK counters, and an RTT reading from the engine."
                  width={2880}
                  height={1800}
                  loading="eager"
                  decoding="async"
                />
              </div>
            </div>
          </div>
          <p
            className="hero-rise relative z-10 mt-6 text-center font-mono text-[10.5px] uppercase tracking-[0.2em] text-muted"
            style={{ ["--d" as string]: "0.7s" }}
          >
            The workspace at 127.0.0.1:8000 — every number comes from the running C++ engine
          </p>
        </div>

        <div className="relative mt-20 sm:mt-28">
          <ProofStrip snapshot={snapshot} />
        </div>
      </div>
    </section>
  );
}
