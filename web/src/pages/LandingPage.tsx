import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { BenchmarkSnapshot } from "../lib/types";
import {
  ActivityIcon,
  ArrowRightIcon,
  BoltIcon,
  CheckIcon,
  ClockIcon,
  FileIcon,
  GitHubIcon,
  NetworkIcon,
  ShieldIcon,
  UploadIcon,
} from "../components/icons";
import { Brand, PublicHeader, ZENLINK_REPO_URL } from "../components/layout";
import { FuturisticFramePlayer } from "../components/FuturisticFramePlayer";
import { ReliabilityStory } from "../components/ReliabilityStory";

const FEATURES = [
  {
    title: "Reliable UDP transfer",
    text: "A purpose-built reliability layer keeps large transfers moving without handing reliability to the application.",
    icon: NetworkIcon,
    visual: "Session · ACK · FIN",
  },
  {
    title: "Automatic packet recovery",
    text: "Packet thresholds, time thresholds and RTO backoff recover missing data without restarting the file.",
    icon: BoltIcon,
    visual: "3 packet threshold · 9/8 RTT",
  },
  {
    title: "Resumable file transfers",
    text: "A durable sidecar records completed chunks for CLI resume where supported. Transfers continue from durable checkpoints.",
    icon: ClockIcon,
    visual: ".part + checksummed bitmap",
  },
  {
    title: "Congestion and flow control",
    text: "AIMD congestion control and a receiver-advertised window keep the sender matched to the path and device.",
    icon: ActivityIcon,
    visual: "cwnd · RTT · flow window",
  },
  {
    title: "Real-time transfer progress",
    text: "Live engine events expose progress, acknowledgement state, chunk maps and transport signals.",
    icon: UploadIcon,
    visual: "NDJSON events · SSE",
  },
  {
    title: "End-to-end SHA-256 verification",
    text: "Managed transfers only report completion when the received bytes match the source digest.",
    icon: ShieldIcon,
    visual: "source = received",
  },
];

function HeroPreview() {
  return (
    <div className="relative">
      <div className="absolute inset-0 -z-10 rounded-[36px] bg-gradient-to-b from-[#eef3ff] to-transparent blur-2xl" aria-hidden="true" />
      <div className="overflow-hidden rounded-[20px] border border-line bg-white shadow-float">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-[#e5e4e7]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#e5e4e7]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#e5e4e7]" />
          </div>
          <span className="font-mono text-[10px] uppercase tracking-widest text-muted">
            ZenLink Transport Core · Visual Architecture
          </span>
        </div>
        <div className="relative bg-[#0c0d10] p-1.5 sm:p-2">
          <img
            src="/ZenLink_Hero.png"
            alt="ZenLink Core Transport Architecture"
            className="w-full h-auto rounded-[14px] object-cover shadow-inner"
            loading="eager"
          />
        </div>
      </div>
    </div>
  );
}

export function LandingPage() {
  const [snapshot, setSnapshot] = useState<BenchmarkSnapshot | null>(null);

  useEffect(() => {
    let active = true;
    api.benchmarkData().then((data) => { if (active) setSnapshot(data); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const hash = snapshot?.meta.sourceSha256;

  return (
    <div className="min-h-screen bg-canvas">
      <PublicHeader />

      <main id="main">
        {/* ── Hero Section ─────────────────────────────────────────────────── */}
        <section className="page-shell grid items-center gap-12 py-16 lg:grid-cols-[1.02fr_.98fr] lg:py-24">
          <div className="animate-rise">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-line bg-white px-3 py-1.5 text-xs text-secondary">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" />
              Reliable transfers for unpredictable networks
            </div>
            <h1 className="max-w-3xl font-display text-[2.7rem] font-semibold leading-[1.04] tracking-[-0.04em] sm:text-[4rem]">
              Your files keep moving. Even when your network doesn&apos;t.
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-secondary">
              Meet ZenLink — reliable file transfer built for unpredictable networks. Send large files with automatic recovery, protocol-level resume checkpoints, and SHA-256 verification for managed transfers.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#how-it-works" className="button-primary">
                Explore how it works <ArrowRightIcon className="h-4 w-4" />
              </a>
              <a href="#/engineering" className="button-outline">
                Engineering Lab
              </a>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
              <span className="inline-flex items-center gap-2">
                <CheckIcon className="h-4 w-4 text-accent" /> Local-only by design
              </span>
              <span className="inline-flex items-center gap-2">
                <CheckIcon className="h-4 w-4 text-accent" /> Real engine telemetry
              </span>
            </div>
          </div>
          <div className="animate-rise">
            <HeroPreview />
          </div>
        </section>

        {/* ── 3D Futuristic Frame Animation (Replacing Workspace) ─────────── */}
        <FuturisticFramePlayer />

        {/* ── The Problem Section ─────────────────────────────────────────── */}
        <section id="product" className="border-y border-line bg-surface/60">
          <div className="page-shell py-20">
            <div className="eyebrow text-accent">The problem</div>
            <h2 className="mt-3 max-w-3xl font-display text-3xl font-semibold sm:text-4xl">
              Network interruptions shouldn&apos;t mean starting over.
            </h2>
            <p className="mt-4 max-w-2xl text-secondary">
              Unstable connections, packet loss and high latency turn ordinary transfers into repeated restarts. Lost progress wastes time, and file integrity is often only assumed.
            </p>
            <div className="mt-10 grid gap-5 lg:grid-cols-2">
              <div className="rounded-panel border border-line bg-white p-6">
                <div className="eyebrow">Traditional transfer</div>
                <div className="mt-5 flex flex-wrap items-center gap-2 text-sm">
                  {["Connection drops", "Transfer fails", "Start again"].map((item, i) => (
                    <span key={item} className="inline-flex items-center gap-2">
                      <span className="rounded-lg border border-line bg-surface px-3 py-2">{item}</span>
                      {i < 2 && <ArrowRightIcon className="h-4 w-4 text-muted" />}
                    </span>
                  ))}
                </div>
                <p className="mt-5 text-sm text-muted">Progress is lost unless the application has its own recovery design.</p>
              </div>
              <div className="rounded-panel border border-accent/25 bg-[#f7faff] p-6">
                <div className="eyebrow text-accent">With ZenLink</div>
                <div className="mt-5 flex flex-wrap items-center gap-2 text-sm">
                  {["Connection drops", "Recover", "CLI resume", "Verify", "Complete"].map((item, i) => (
                    <span key={item} className="inline-flex items-center gap-2">
                      <span className="rounded-lg border border-accent/25 bg-white px-3 py-2">{item}</span>
                      {i < 4 && <ArrowRightIcon className="h-4 w-4 text-accent" />}
                    </span>
                  ))}
                </div>
                <p className="mt-5 text-sm text-secondary">
                  Transfers continue from durable checkpoints; recovery is reported honestly when it cannot complete.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ── How It Works (Original Scroll Animation) ────────────────────── */}
        <section id="how-it-works">
          <div className="page-shell pt-20 pb-8">
            <div className="eyebrow text-accent">How it works</div>
            <h2 className="mt-3 font-display text-3xl font-semibold sm:text-4xl">
              Reliability, built into every transfer.
            </h2>
            <p className="mt-4 max-w-2xl text-secondary">
              ZenLink makes reliability decisions visible: sessions, acknowledgements, recovery, adaptation, checkpoints and verification.
            </p>
          </div>
          {/* Preserved original 6-scene scroll-driven protocol animation */}
          <ReliabilityStory />
        </section>

        {/* ── Product Features ────────────────────────────────────────────── */}
        <section className="border-y border-line bg-surface/60">
          <div className="page-shell py-20">
            <div className="eyebrow text-accent">Product features</div>
            <h2 className="mt-3 font-display text-3xl font-semibold sm:text-4xl">
              Everything a difficult transfer needs.
            </h2>
            <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {FEATURES.map((feature) => (
                <article key={feature.title} className="rounded-panel border border-line bg-white p-6">
                  <feature.icon className="h-6 w-6 text-accent" />
                  <h3 className="mt-4 font-display text-lg font-semibold">{feature.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-secondary">{feature.text}</p>
                  <div className="mt-5 rounded-lg border border-line bg-surface px-3 py-2 font-mono text-[11px] text-muted">
                    {feature.visual}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ── Technology ──────────────────────────────────────────────────── */}
        <section id="technology" className="page-shell py-20">
          <div className="eyebrow text-accent">Technology</div>
          <h2 className="mt-3 font-display text-3xl font-semibold sm:text-4xl">
            A custom reliability layer, built to be inspected.
          </h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["C++17", "Networking engine, wire format, retransmission and integrity logic."],
              ["UDP", "Datagram transport with a ZenLink reliability layer above it."],
              ["FastAPI", "Local process supervision, uploads, downloads and server-sent events."],
              ["React + TypeScript", "Accessible application and engineering workspaces."],
              ["Python tooling", "Benchmark execution and real artifact export."],
              ["Linux / POSIX", "Current implementation target; macOS is verified, Windows is not."],
            ].map(([name, detail]) => (
              <div key={name} className="rounded-panel border border-line bg-white p-5">
                <div className="font-display font-semibold">{name}</div>
                <p className="mt-2 text-sm text-secondary">{detail}</p>
              </div>
            ))}
          </div>
          <div className="mt-8 rounded-panel border border-line bg-surface/50 p-5 text-sm leading-relaxed text-secondary">
            ZenLink is an experimental custom transport implementation. It is not a replacement for mature production TCP or QUIC stacks, and it does not provide encryption or authentication.
          </div>
        </section>

        {/* ── Engineering Transparency ────────────────────────────────────── */}
        <section className="border-y border-line bg-surface/60">
          <div className="page-shell py-20">
            <div className="eyebrow text-accent">Engineering transparency</div>
            <h2 className="mt-3 font-display text-3xl font-semibold sm:text-4xl">
              Measurable, inspectable, and honest about limits.
            </h2>
            <p className="mt-4 max-w-2xl text-secondary">
              The engineering workspace exposes real benchmark artifacts, trace files and the protocol model. Timeouts and skipped rows stay visible; no result is invented.
            </p>
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              <a href="#/engineering/benchmarks" className="rounded-panel border border-line bg-white p-5 transition-colors hover:border-accent/40">
                <ActivityIcon className="h-5 w-5 text-accent" />
                <div className="mt-3 font-display font-semibold">Benchmark Lab</div>
                <p className="mt-2 text-sm text-secondary">Committed snapshot and fixed live runs.</p>
                <div className="mt-4 break-all font-mono text-[10px] text-muted">{hash ?? "Snapshot not loaded"}</div>
              </a>
              <a href="#/engineering/traces" className="rounded-panel border border-line bg-white p-5 transition-colors hover:border-accent/40">
                <FileIcon className="h-5 w-5 text-accent" />
                <div className="mt-3 font-display font-semibold">Trace Explorer</div>
                <p className="mt-2 text-sm text-secondary">Real transport events from C++ loggers.</p>
              </a>
              <a href="#/engineering/protocol" className="rounded-panel border border-line bg-white p-5 transition-colors hover:border-accent/40">
                <ShieldIcon className="h-5 w-5 text-accent" />
                <div className="mt-3 font-display font-semibold">Protocol Explorer</div>
                <p className="mt-2 text-sm text-secondary">Wire format, state machine and mechanisms.</p>
              </a>
            </div>
          </div>
        </section>

        {/* ── Documentation ───────────────────────────────────────────────── */}
        <section id="documentation" className="page-shell grid gap-8 py-20 lg:grid-cols-[.9fr_1.1fr]">
          <div>
            <div className="eyebrow text-accent">Documentation</div>
            <h2 className="mt-3 font-display text-3xl font-semibold">Start in three steps.</h2>
            <p className="mt-4 text-secondary">Everything runs locally from the repository. No cloud service or account is required.</p>
          </div>
          <ol className="grid gap-3">
            {[
              "Build the C++ engine with CMake, then build the React application with npm.",
              "Install the API requirements and start scripts/run_api.py.",
              "Inspect telemetry and trace logs in the Engineering Lab.",
            ].map((step, index) => (
              <li key={step} className="flex gap-4 rounded-panel border border-line bg-white p-4">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary font-mono text-xs text-canvas">{index + 1}</span>
                <span className="text-sm leading-relaxed text-secondary">{step}</span>
              </li>
            ))}
          </ol>
        </section>

        {/* ── Get ZenLink / CTA ───────────────────────────────────────────── */}
        <section id="get-zenlink" className="border-t border-line bg-surface/40 py-20 text-center">
          <div className="page-shell">
            <div className="eyebrow text-accent">Get ZenLink</div>
            <h2 className="mx-auto mt-4 max-w-3xl font-display text-4xl font-semibold tracking-tight sm:text-5xl">
              Stop restarting. Start transferring.
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-lg text-secondary">
              Experience a deterministic, verified approach to reliable transport over unpredictable networks.
            </p>
            <div className="mt-8 flex justify-center gap-4">
              <a href="#/engineering" className="button-primary">
                Open Engineering Lab <ArrowRightIcon className="h-4 w-4" />
              </a>
              <a href="#documentation" className="button-outline">
                Read Documentation
              </a>
            </div>
            <p className="mx-auto mt-6 max-w-xl text-sm leading-relaxed text-muted">
              Source and copy-paste setup instructions are on{" "}
              <a
                href={ZENLINK_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="ZenLink repository on GitHub (opens in a new tab)"
                className="text-secondary underline decoration-line underline-offset-4 transition-colors hover:text-ink"
              >
                GitHub
              </a>
              . The repository&apos;s STARTUP.md and the site&apos;s Engineering Lab → Setup from source contain every command.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="page-shell grid gap-8 py-12 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Brand />
            <p className="mt-4 max-w-xs text-sm text-muted">Reliable file transfer built for unpredictable networks.</p>
            <a
              href={ZENLINK_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="ZenLink repository on GitHub (opens in a new tab)"
              className="mt-4 inline-flex items-center gap-2 text-sm text-secondary transition-colors hover:text-ink"
            >
              <GitHubIcon className="h-4 w-4" /> GitHub repository
            </a>
          </div>
          <div>
            <div className="eyebrow">Product</div>
            <div className="mt-3 grid gap-2 text-sm text-secondary">
              <a href="#how-it-works" className="hover:text-ink">How It Works</a>
              <a href="#technology" className="hover:text-ink">Technology</a>
              <a href="#product" className="hover:text-ink">Reliability Model</a>
              <a href="#/engineering" className="hover:text-ink">Engineering Lab</a>
            </div>
          </div>
          <div>
            <div className="eyebrow">Documentation</div>
            <div className="mt-3 grid gap-2 text-sm text-secondary">
              <a href="#documentation" className="hover:text-ink">Startup guide</a>
              <a href="#/engineering/protocol" className="hover:text-ink">Protocol reference</a>
              <a href="#how-it-works" className="hover:text-ink">Reliability flow</a>
            </div>
          </div>
          <div>
            <div className="eyebrow">Engineering</div>
            <div className="mt-3 grid gap-2 text-sm text-secondary">
              <a href="#/engineering/benchmarks" className="hover:text-ink">Benchmarks</a>
              <a href="#/engineering/traces" className="hover:text-ink">Traces</a>
              <a href="#/engineering/protocol" className="hover:text-ink">Protocol Explorer</a>
            </div>
          </div>
        </div>
        <div className="border-t border-line">
          <div className="page-shell flex flex-wrap items-center justify-between gap-2 py-5 text-xs text-muted">
            <span>ZenLink · experimental local file transfer</span>
            <span>No external services · local transport engine</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
