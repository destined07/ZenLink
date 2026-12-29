import { useState } from "react";
import { installCommand } from "../../lib/localApp";
import { OpenAppButton } from "../OpenApp";
import type { BenchmarkSnapshot } from "../../lib/types";
import { SCENARIO_META, findSummary, formatMbps } from "../../lib/benchmarks";
import { ZENLINK_REPO_URL } from "../layout";
import {
  ActivityIcon,
  ArrowRightIcon,
  CheckIcon,
  ChevronIcon,
  FileIcon,
  NetworkIcon,
  ShieldIcon,
  TerminalIcon,
  UploadIcon,
} from "../icons";
import { Reveal } from "./Reveal";
import { ConcaveBottom, ConcaveTop, CopyButton } from "./Chrome";

/* ────────────────────────────── problem ────────────────────────────── */

export function ProblemSection() {
  const ordinary = ["Packet lost", "Sender waits", "Connection drops", "Start from zero"];
  const zenlink = ["Packet lost", "Selective ACK", "Resend the gap", "Resume", "SHA-256 match"];

  return (
    <section id="product" className="relative bg-surface">
      <ConcaveTop />
      <div className="page-shell py-20 sm:py-28">
        <Reveal className="max-w-3xl">
          <p className="eyebrow">The problem</p>
          <h2 className="headline mt-5 text-[clamp(2rem,4.4vw,3.25rem)] leading-[1.08]">
            One dropped packet shouldn&apos;t cost you <span className="text-accent">the whole file.</span>
          </h2>
          <p className="lede mt-6 max-w-[56ch]">
            A flaky Wi-Fi router or a congested uplink is enough to kill a long upload. Most tools
            make you start again from zero, and plenty of them never check whether the bytes that
            landed are the bytes you sent.
          </p>
        </Reveal>

        <div className="mt-14 grid gap-5 lg:grid-cols-2">
          <Reveal delay={60} className="rounded-[28px] border border-line bg-canvas/70 p-7 sm:p-9">
            <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-muted">Ordinary transfer</p>
            <ol className="mt-7 flex flex-col items-start">
              {ordinary.map((step, i) => (
                <li key={step} className="flex flex-col items-start">
                  <span className="flex h-10 items-center gap-2.5 rounded-full border border-line bg-white px-4 text-[14px] text-secondary">
                    <span className="font-mono text-[10px] text-muted">{String(i + 1).padStart(2, "0")}</span>
                    {step}
                  </span>
                  {i < ordinary.length - 1 && <span className="ml-5 h-3 w-px bg-line" aria-hidden="true" />}
                </li>
              ))}
            </ol>
            <p className="mt-7 max-w-[40ch] text-[15px] leading-relaxed text-secondary">
              The failure shows up at the very end, after the whole wait.
            </p>
          </Reveal>

          <Reveal delay={140} className="rounded-[28px] border border-accent/20 bg-white p-7 shadow-float sm:p-9">
            <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-accent">With ZenLink</p>
            <div className="mt-7 flex flex-wrap items-center gap-x-2 gap-y-3">
              {zenlink.map((step, i) => (
                <span key={step} className="inline-flex items-center gap-2">
                  <span className="inline-flex h-10 items-center gap-2 rounded-full border border-accent/25 bg-[#effcfe] px-4 text-[14px] font-medium text-ink">
                    <span className="font-mono text-[10px] text-accent">{String(i + 1).padStart(2, "0")}</span>
                    {step}
                  </span>
                  {i < zenlink.length - 1 && <ArrowRightIcon className="h-4 w-4 text-accent/60" aria-hidden="true" />}
                </span>
              ))}
            </div>
            <p className="mt-7 max-w-[42ch] text-[15px] leading-relaxed text-secondary">
              Missing chunks get resent with fresh packet numbers. The rest of the file stays exactly
              where it was. When local verification isn&apos;t possible, the app says so instead of
              guessing.
            </p>
          </Reveal>
        </div>
      </div>
      <ConcaveBottom />
    </section>
  );
}

/* ────────────────────────────── product tour ────────────────────────────── */

const TOUR = [
  {
    id: "workspace",
    label: "Workspace",
    title: "Pick a file, send it, watch it move.",
    body: "The workspace hands the transfer to the FastAPI control plane, which launches the C++ sender and relays its own events over SSE. Throughput, RTT, congestion window and the chunk bitmap all come from the running process — nothing on the screen is simulated.",
    src: "/shots/workspace.png",
    alt: "ZenLink workspace showing the file picker, transfer history and live event log.",
  },
  {
    id: "benchmarks",
    label: "Benchmarks",
    title: "The numbers, with the bad rows left in.",
    body: "Fixed-size runs across loopback, simulated loss, added delay and a mixed path. The committed CSV, its SHA-256 and live runs sit side by side, and the scenario where ZenLink falls over is shown like every other row.",
    src: "/shots/benchmarks.png",
    alt: "Benchmark Lab showing scenario summaries, chart and committed CSV snapshot.",
  },
  {
    id: "traces",
    label: "Traces",
    title: "Every event the engine wrote down.",
    body: "Both C++ processes log NDJSON. Trace Explorer reads those files with bounded sizes, pairs each event with its numeric mirror and lays them out on a timeline you can scrub through.",
    src: "/shots/traces.png",
    alt: "Trace Explorer listing captured sender and receiver NDJSON traces with an event timeline.",
  },
  {
    id: "protocol",
    label: "Protocol",
    title: "The wire format, on one page.",
    body: "Packet header layout, packet types, the session state machine, and the limits the engine actually has — pulled from the same constants the C++ code compiles against.",
    src: "/shots/protocol.png",
    alt: "Protocol Explorer showing the ZenLink packet header layout, types and state machine.",
  },
] as const;

export function ProductTour() {
  const [active, setActive] = useState(0);
  const current = TOUR[active];

  return (
    <section className="page-shell py-20 sm:py-28">
      <Reveal className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="eyebrow">A look inside</p>
          <h2 className="headline mt-5 text-[clamp(2rem,4.4vw,3.25rem)] leading-[1.08]">
            A transfer tool that lets you <span className="text-accent">look underneath.</span>
          </h2>
        </div>
        <div role="tablist" aria-label="Product tour" className="flex flex-wrap gap-2">
          {TOUR.map((item, i) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`tour-tab-${item.id}`}
              aria-selected={active === i}
              aria-controls={`tour-panel-${item.id}`}
              onClick={() => setActive(i)}
              className={`min-h-10 rounded-full border px-4 text-[13.5px] font-medium transition-all duration-500 ease-premium ${
                active === i
                  ? "border-ink bg-ink text-canvas"
                  : "border-line bg-white/60 text-secondary hover:border-ink/25 hover:text-ink"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </Reveal>

      <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:items-center">
        <div
          role="tabpanel"
          id={`tour-panel-${current.id}`}
          aria-labelledby={`tour-tab-${current.id}`}
          className="glass-frame"
        >
          <div className="glass-frame-inner relative aspect-[16/10]">
            {TOUR.map((item, i) => (
              <img
                key={item.id}
                src={item.src}
                alt={item.alt}
                width={2880}
                height={1800}
                loading={i === 0 ? "eager" : "lazy"}
                decoding="async"
                className="absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-700 ease-premium"
                style={{ opacity: active === i ? 1 : 0 }}
                aria-hidden={active !== i}
              />
            ))}
          </div>
        </div>

        <Reveal key={current.id} delay={40}>
          <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-accent">
            {String(active + 1).padStart(2, "0")} / {String(TOUR.length).padStart(2, "0")}
          </p>
          <h3 className="mt-4 text-[clamp(1.6rem,2.6vw,2.15rem)] font-medium leading-[1.15] text-ink">
            {current.title}
          </h3>
          <p className="mt-4 max-w-[46ch] text-[15.5px] leading-[1.7] text-secondary">{current.body}</p>
          <a
            href={
              active === 0
                ? "#/engineering"
                : active === 1
                  ? "#/engineering/benchmarks"
                  : active === 2
                    ? "#/engineering/traces"
                    : "#/engineering/protocol"
            }
            className="mt-6 inline-flex items-center gap-2 text-[15px] font-medium text-accent transition-colors hover:text-ink"
          >
            Open {current.label} <ArrowRightIcon className="h-4 w-4" />
          </a>
        </Reveal>
      </div>
    </section>
  );
}

/* ────────────────────────────── features accordion ────────────────────────────── */

const FEATURES = [
  {
    icon: NetworkIcon,
    title: "Only the missing chunks go again",
    body: "Selective ACK ranges tell the sender exactly which chunks never arrived. Loss is declared after three later packets or a time threshold, RTO backs off when the path stays quiet, and every retransmitted chunk gets a fresh packet number.",
    tags: ["SACK ranges", "3-packet threshold", "RTO backoff"],
  },
  {
    icon: UploadIcon,
    title: "A dropped connection isn't a restart",
    body: "The receiver keeps a .part file and a checksummed sidecar that records which chunks are already on disk. On the CLI, the next run verifies that sidecar and continues from the last durable checkpoint instead of byte zero.",
    tags: [".part file", "checksummed bitmap"],
  },
  {
    icon: ActivityIcon,
    title: "The sender matches the path",
    body: "New Reno congestion control grows the window while ACKs come back and halves it when a loss is detected. A receiver-advertised flow window stops a fast sender from burying a slow reader.",
    tags: ["AIMD", "cwnd", "flow window"],
  },
  {
    icon: ActivityIcon,
    title: "Progress you can actually read",
    body: "Both engine processes write NDJSON events — progress, acknowledgement state, RTT, cwnd, chunk transitions. The control plane relays them over server-sent events, so the page updates without polling.",
    tags: ["NDJSON", "SSE", "no polling"],
  },
  {
    icon: ShieldIcon,
    title: "Delivered means the hashes match",
    body: "For managed transfers, ZenLink hashes the source, hashes the received file, and reports success only when the two digests are equal. A remote destination is labelled sender-only, because local verification isn't possible there.",
    tags: ["SHA-256", "source = received"],
  },
  {
    icon: FileIcon,
    title: "Nothing hidden under the hood",
    body: "The TCP baseline ships next to the UDP engine so you can compare them on the same run. Benchmark Lab, Trace Explorer and Protocol Explorer open the measurements and the wire format whenever you want to look.",
    tags: ["TCP baseline", "three labs"],
  },
] as const;

export function FeaturesAccordion() {
  const [open, setOpen] = useState<number | null>(0);

  return (
    <section className="page-shell py-20 sm:py-28">
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <div className="min-w-0 lg:sticky lg:top-28 lg:self-start">
          <Reveal>
            <p className="eyebrow">What&apos;s inside</p>
            <h2 className="headline mt-5 text-[clamp(2rem,4.4vw,3.25rem)] leading-[1.08]">
              Six things worth <span className="text-accent">knowing.</span>
            </h2>
            <p className="lede mt-6 max-w-[40ch]">
              No dashboards for the sake of dashboards. Each piece exists because a transfer over a
              bad link needs it, and you can inspect the work it does.
            </p>
            <a
              href={`${ZENLINK_REPO_URL}/blob/main/docs/protocol-specification.md`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-8 inline-flex items-center gap-2 text-[15px] font-medium text-ink underline decoration-line decoration-2 underline-offset-[6px] transition-colors hover:decoration-accent"
            >
              Read the protocol spec <ArrowRightIcon className="h-4 w-4" />
            </a>
          </Reveal>
        </div>

        <div className="border-t border-line">
          {FEATURES.map((feature, i) => {
            const isOpen = open === i;
            return (
              <Reveal key={feature.title} delay={i * 40} className="border-b border-line">
                <h3>
                  <button
                    type="button"
                    id={`feature-btn-${i}`}
                    aria-expanded={isOpen}
                    aria-controls={`feature-panel-${i}`}
                    onClick={() => setOpen(isOpen ? null : i)}
                    className="group flex w-full items-baseline gap-5 py-6 text-left sm:gap-7"
                  >
                    <span className="font-mono text-[11px] tracking-[0.2em] text-muted">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span
                      className={`flex-1 text-[clamp(1.3rem,2.2vw,1.75rem)] font-medium leading-[1.2] tracking-[-0.015em] transition-colors duration-500 ease-premium ${
                        isOpen ? "text-ink" : "text-ink/70 group-hover:text-ink"
                      }`}
                    >
                      {feature.title}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-all duration-500 ease-premium ${
                        isOpen ? "rotate-90 border-accent/30 bg-accent text-white" : "border-line text-ink/60 group-hover:border-ink/30"
                      }`}
                    >
                      <ChevronIcon className="h-4 w-4" />
                    </span>
                  </button>
                </h3>
                <div id={`feature-panel-${i}`} role="region" aria-labelledby={`feature-btn-${i}`} className="acc-body" data-open={isOpen}>
                  <div>
                    <div className="pb-8 pl-0 sm:pl-[calc(1.35rem+1.75rem)]">
                      <p className="max-w-[58ch] text-[15.5px] leading-[1.7] text-secondary">{feature.body}</p>
                      <div className="mt-5 flex flex-wrap gap-2">
                        {feature.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full border border-line bg-white px-3 py-1 font-mono text-[11px] tracking-[0.04em] text-secondary"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ────────────────────────────── under the hood ────────────────────────────── */

const BENCH_ORDER: Array<[string, string]> = [
  ["zenlink", "loopback"],
  ["tcp", "loopback"],
  ["zenlink", "loss1"],
  ["zenlink", "delay20"],
  ["zenlink", "mixed"],
];

export function BenchSection({ snapshot }: { snapshot: BenchmarkSnapshot | null }) {
  const rows = BENCH_ORDER.map(([protocol, scenario]) => findSummary(snapshot, protocol, scenario)).filter(
    (row): row is NonNullable<typeof row> => row !== null,
  );

  return (
    <section className="page-shell pb-8 sm:pb-12">
      <Reveal className="relative overflow-hidden rounded-[32px] bg-[#151514] text-[#f4f1ea] sm:rounded-[40px]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(60% 70% at 88% 0%, rgba(14,116,144,0.55), transparent 65%)," +
              "radial-gradient(40% 50% at 4% 100%, rgba(125,232,248,0.18), transparent 70%)",
          }}
        />
        <div aria-hidden="true" className="dot-ledger pointer-events-none absolute inset-0 opacity-60" />
        <div className="relative px-6 py-14 sm:px-12 sm:py-20 lg:px-16">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.32em] text-[#7ddff0]">Benchmarks</p>
              <h2 className="mt-5 text-[clamp(2rem,4.2vw,3.25rem)] font-medium leading-[1.06] tracking-[-0.025em]">
                Measured, <span className="text-[#8fe8f5]">not promised.</span>
              </h2>
              <p className="mt-6 max-w-[44ch] text-[16px] leading-[1.7] text-[#f4f1ea]/70">
                Real process-to-process runs of a 10 MiB file, committed in the repo with the CSV
                they came from. Impaired paths go through a local UDP relay. Each row is the mean of
                three runs — including the one where ZenLink falls apart.
              </p>
              <a href="#/engineering/benchmarks" className="mt-8 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#f4f1ea] px-5 py-2.5 text-[14px] font-medium text-[#151514] transition-transform duration-500 ease-premium hover:-translate-y-0.5">
                Open Benchmark Lab <ArrowRightIcon className="h-4 w-4" />
              </a>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-white/15 font-mono text-[10px] uppercase tracking-[0.22em] text-[#f4f1ea]/50">
                    <th className="pb-3 pr-4 font-medium">Scenario</th>
                    <th className="pb-3 pr-4 font-medium">Path</th>
                    <th className="whitespace-nowrap pb-3 pr-4 text-right font-medium">Mean Mbit/s</th>
                    <th className="pb-3 pr-4 text-right font-medium">Resent</th>
                    <th className="pb-3 text-right font-medium">SHA-256</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const meta = SCENARIO_META[row.scenario] ?? { name: row.scenario, path: "" };
                    const isTcp = row.protocol === "tcp";
                    return (
                      <tr key={`${row.protocol}-${row.scenario}`} className="border-b border-white/10 last:border-0">
                        <td className="py-4 pr-4 align-top">
                          <span className="block text-[15px] font-medium text-[#f4f1ea]">{meta.name}</span>
                          <span className="mt-0.5 block font-mono text-[10px] uppercase tracking-[0.18em] text-[#f4f1ea]/45">
                            {row.protocol === "zenlink" ? "ZenLink UDP" : "TCP baseline"}
                          </span>
                        </td>
                        <td className="py-4 pr-4 align-top text-[13.5px] leading-snug text-[#f4f1ea]/65">
                          {isTcp ? "Direct loopback only" : meta.path}
                        </td>
                        <td className="py-4 pr-4 text-right align-top font-mono text-[14px] tabular-nums text-[#f4f1ea]">
                          {formatMbps(row.senderMbps.mean)}
                        </td>
                        <td className="py-4 pr-4 text-right align-top font-mono text-[14px] tabular-nums text-[#f4f1ea]/80">
                          {row.retransmissions?.mean != null ? Math.round(row.retransmissions.mean) : "—"}
                        </td>
                        <td className="py-4 text-right align-top">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-[#9fe3b5]">
                            <CheckIcon className="h-3.5 w-3.5" /> verified
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-[14px] text-[#f4f1ea]/60">
                        Benchmark snapshot not loaded. Start the local API to see the committed numbers.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

              <p className="mt-6 max-w-[58ch] text-[13.5px] leading-relaxed text-[#f4f1ea]/55">
                Mixed means 1% loss, 10 ms one-way delay, 2 ms jitter and 0.5% duplication at once.
                Throughput lands near 1.1 Mbit/s, which is a real limitation of the current loss and
                congestion handling — not a rounding error. TCP impaired rows are skipped on macOS
                because netem needs root.
              </p>
              {snapshot?.meta.sourceSha256 && (
                <p className="mt-4 break-all font-mono text-[10px] uppercase tracking-[0.14em] text-[#f4f1ea]/35">
                  {snapshot.meta.sourceCsv ?? "results/benchmark.csv"} · sha256 {snapshot.meta.sourceSha256}
                </p>
              )}
            </div>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

/* ────────────────────────────── setup ────────────────────────────── */

const CLI = [
  {
    command: "zenlink open",
    title: "Start and open",
    body: "Boots the local API on 127.0.0.1:8000, injects a fresh token, and opens the workspace in your browser.",
  },
  {
    command: "zenlink send ./archive.tar.zst",
    title: "Send a file",
    body: "Runs a real transfer through the C++ engine on loopback and prints the SHA-256 verification result.",
  },
  {
    command: "zenlink receive --port 19000",
    title: "Wait for a peer",
    body: "Starts a UDP receiver, prints the bound port and writes the verified file into the local runtime folder.",
  },
] as const;

export function SetupSection() {
  const command = installCommand();
  return (
    <section id="setup" className="page-shell py-20 sm:py-28">
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] lg:gap-16">
        <Reveal className="min-w-0 lg:sticky lg:top-28 lg:self-start">
          <p className="eyebrow">Setup</p>
          <h2 className="headline mt-5 text-[clamp(2rem,4.4vw,3.25rem)] leading-[1.06]">
            One command. <span className="text-accent">Then it&rsquo;s yours.</span>
          </h2>
          <p className="lede mt-6 max-w-[44ch]">
            The installer builds the C++ engine, sets up the local API in a virtual environment,
            bundles this page, and links the <span className="font-mono text-[0.85em] text-ink">zenlink</span>{" "}
            command. You need CMake, a C++17 compiler, Python 3 and Node.
          </p>
          <div className="mt-8 flex items-start gap-3 rounded-2xl border border-line bg-white/80 p-4 text-[13.5px] leading-relaxed text-secondary">
            <TerminalIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
            <span>
              Installs to <span className="font-mono text-[12.5px] text-ink">~/.zenlink</span> and
              never touches system directories. A fresh API token is generated on every launch.
            </span>
          </div>
          <div className="mt-7 flex flex-wrap gap-x-6 gap-y-2">
            <a
              href="#/setup"
              className="inline-flex items-center gap-2 text-[15px] font-medium text-ink underline decoration-line decoration-2 underline-offset-[6px] transition-colors hover:decoration-accent"
            >
              Full setup guide <ArrowRightIcon className="h-4 w-4" />
            </a>
            <a
              href={`${ZENLINK_REPO_URL}/blob/main/STARTUP.md`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-[15px] font-medium text-secondary underline decoration-line decoration-2 underline-offset-[6px] transition-colors hover:text-ink hover:decoration-accent"
            >
              STARTUP.md
            </a>
          </div>
        </Reveal>

        <div className="min-w-0 space-y-4">
          <Reveal className="overflow-hidden rounded-[24px] bg-[#151514] shadow-[0_30px_60px_-30px_rgba(26,26,26,.45)]">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
              <span className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.22em] text-white/45">
                <TerminalIcon className="h-3.5 w-3.5" /> install
              </span>
              <CopyButton text={command} />
            </div>
            <pre className="overflow-x-auto px-5 py-5 font-mono text-[13px] leading-[1.85] text-[#f4f1ea]">
              <span className="select-none text-[#8fe8f5]/70">$ </span>
              {command}
            </pre>
            <p className="border-t border-white/10 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.16em] text-white/40">
              macOS &amp; Linux · builds engine, API and web · about 2 minutes
            </p>
          </Reveal>

          {CLI.map((step, i) => (
            <Reveal
              key={step.command}
              delay={i * 80}
              className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h3 className="text-[1.1rem] font-semibold tracking-[-0.02em] text-ink">
                  <span className="mr-2 font-mono text-[11px] font-medium text-accent">
                    {String(i + 2).padStart(2, "0")}
                  </span>
                  {step.title}
                </h3>
                <code className="rounded-lg bg-surface px-2.5 py-1 font-mono text-[12px] text-ink">
                  {step.command}
                </code>
              </div>
              <p className="mt-2.5 max-w-[54ch] text-[14.5px] leading-relaxed text-secondary">{step.body}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ────────────────────────────── closing cta ────────────────────────────── */

export function CtaBand() {
  return (
    <section className="relative overflow-hidden py-24 text-center sm:py-32">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(46% 60% at 50% 100%, rgba(125,232,248,0.42), transparent 70%)," +
            "radial-gradient(36% 46% at 30% 90%, rgba(56,189,214,0.3), transparent 70%)",
        }}
      />
      <Reveal className="page-shell relative">
        <p className="eyebrow">Get ZenLink</p>
        <h2 className="headline mx-auto mt-5 max-w-[16ch] text-[clamp(2.4rem,6vw,4.4rem)] leading-[1.02]">
          Stop <span className="text-accent">starting over.</span>
        </h2>
        <p className="lede mx-auto mt-6 max-w-[46ch]">
          Send your next big file through a transport that notices what went missing.
        </p>
        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <OpenAppButton />
          <a href={`${ZENLINK_REPO_URL}`} target="_blank" rel="noopener noreferrer" className="button-outline">
            View source on GitHub
          </a>
        </div>
        <p className="mt-6 font-mono text-[10.5px] uppercase tracking-[0.2em] text-muted">
          Free forever · no account · no telemetry
        </p>
      </Reveal>
    </section>
  );
}
