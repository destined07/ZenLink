import { useState } from "react";
import { PublicHeader, ZENLINK_REPO_URL } from "../components/layout";
import { MarketingFooter } from "../components/marketing/MarketingFooter";
import { CopyButton } from "../components/marketing/Chrome";
import { Reveal } from "../components/marketing/Reveal";
import { OpenAppButton } from "../components/OpenApp";
import { ArrowRightIcon, CheckIcon, TerminalIcon } from "../components/icons";
import { installCommand, useLocalApp } from "../lib/localApp";

const MANUAL = [
  {
    title: "Build the C++ engine",
    body: "Compiles the UDP sender and receiver plus the TCP baseline with CMake and a C++17 compiler.",
    commands: [
      "git clone https://github.com/destined07/ZenLink.git zenlink && cd zenlink",
      "cmake -S . -B build -DCMAKE_BUILD_TYPE=RelWithDebInfo -DZENLINK_BUILD_TESTS=ON && cmake --build build -j4",
      "ctest --test-dir build --output-on-failure",
    ],
  },
  {
    title: "Set up the local API",
    body: "A virtual environment with FastAPI, Uvicorn and python-multipart. The API binds to 127.0.0.1 only.",
    commands: [
      "python3 -m venv .venv && .venv/bin/pip install -r api/requirements.txt",
    ],
  },
  {
    title: "Build the web app",
    body: "Vite bundles the React interface. The API injects the per-launch token into index.html when it serves this build.",
    commands: ["cd web && npm install && npm run build && cd .."],
  },
  {
    title: "Launch",
    body: "The launcher prints a fresh token and opens the workspace at http://127.0.0.1:8000.",
    commands: [".venv/bin/python scripts/run_api.py", "# or, once installed:  zenlink open"],
  },
] as const;

const CLI_REF = [
  { command: "zenlink open", note: "Start the local node if needed, then open the app in your browser." },
  { command: "zenlink serve", note: "Start the API in the foreground with a fresh token on 127.0.0.1:8000." },
  { command: "zenlink send <file>", note: "Send one file through the C++ engine on loopback and verify SHA-256." },
  { command: "zenlink send <file> --to host:port", note: "Send to an external ZenLink receiver instead of a managed loopback one." },
  { command: "zenlink receive --port 19000", note: "Listen as a ZenLink receiver and write the verified file into the runtime folder." },
  { command: "zenlink status", note: "Check whether the local node is up and print its URL and runtime directory." },
  { command: "zenlink stop", note: "Stop the local node started by zenlink serve / open." },
] as const;

export function SetupPage() {
  const { status, recheck } = useLocalApp(true);
  const command = installCommand();
  const [tab, setTab] = useState<"one-line" | "manual">("one-line");

  return (
    <div className="min-h-screen bg-canvas">
      <PublicHeader />
      <main id="main" className="pt-[68px]">
        <section className="relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[520px]"
            style={{
              background:
                "radial-gradient(44% 60% at 22% 18%, rgba(125,232,248,0.45), transparent 70%)," +
                "radial-gradient(40% 55% at 82% 22%, rgba(56,189,214,0.35), transparent 72%)",
            }}
          />
          <div className="page-shell relative py-16 sm:py-24">
            <div className="max-w-[760px]">
              <p className="hero-rise eyebrow" style={{ ["--d" as string]: "0.04s" }}>
                Setup guide
              </p>
              <h1
                className="hero-rise mt-5 text-[clamp(2.4rem,5.6vw,4rem)] font-semibold leading-[1.03] tracking-[-0.045em] text-ink"
                style={{ ["--d" as string]: "0.1s" }}
              >
                Everything runs on{" "}
                <span className="text-accent">your machine.</span>
              </h1>
              <p className="hero-rise lede mt-6 max-w-[56ch]" style={{ ["--d" as string]: "0.2s" }}>
                ZenLink is free and open source. One command installs the engine, the local API
                and this interface. There is no hosted account and no telemetry — the storefront
                you are reading is a static page; the real app is a local node at{" "}
                <span className="font-mono text-[0.86em] text-ink">127.0.0.1:8000</span>.
              </p>
              <div className="hero-rise mt-8 flex flex-wrap items-center gap-3" style={{ ["--d" as string]: "0.3s" }}>
                <OpenAppButton label="Open local ZenLink" />
                <a href={ZENLINK_REPO_URL} target="_blank" rel="noopener noreferrer" className="button-outline">
                  View source
                </a>
              </div>
            </div>
          </div>
        </section>

        <section className="page-shell pb-16 sm:pb-24">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
            {/* install panel */}
            <Reveal className="min-w-0 rounded-[26px] border border-line bg-white p-5 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex rounded-xl border border-line bg-surface p-1">
                  {(
                    [
                      ["one-line", "One-command install"],
                      ["manual", "Manual build"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTab(id)}
                      aria-pressed={tab === id}
                      className={`rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors duration-200 ${
                        tab === id ? "bg-white text-ink shadow-[0_1px_2px_rgba(26,26,26,.08)]" : "text-secondary hover:text-ink"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted">
                  macOS · Linux
                </span>
              </div>

              {tab === "one-line" ? (
                <div className="mt-6 space-y-5">
                  <p className="text-[15px] leading-relaxed text-secondary">
                    Paste this in Terminal. It downloads a verified copy of the repository into{" "}
                    <span className="font-mono text-[13px] text-ink">~/.zenlink</span>, builds the
                    C++ binaries, creates the Python environment, bundles the web app, and links
                    the <span className="font-mono text-[13px] text-ink">zenlink</span> command
                    into <span className="font-mono text-[13px] text-ink">~/.local/bin</span>.
                  </p>
                  <div className="overflow-hidden rounded-2xl bg-[#151514]">
                    <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                      <span className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">
                        <TerminalIcon className="h-3.5 w-3.5" /> terminal
                      </span>
                      <CopyButton text={command} />
                    </div>
                    <pre className="overflow-x-auto px-4 py-4 font-mono text-[12.5px] leading-[1.85] text-[#f4f1ea]">
                      <span className="select-none text-[#8fe8f5]/70">$ </span>
                      {command}
                    </pre>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    {[
                      ["1", "Install", "Builds everything and links zenlink."],
                      ["2", "Open", "Run zenlink open — launches the local node and browser."],
                      ["3", "Send", "Pick a file in the workspace, or use zenlink send."],
                    ].map(([n, title, body]) => (
                      <div key={n} className="rounded-2xl border border-line bg-[#fcfcfb] p-4">
                        <span className="font-mono text-[11px] text-accent">{n.padStart(2, "0")}</span>
                        <p className="mt-2 text-[14.5px] font-semibold text-ink">{title}</p>
                        <p className="mt-1 text-[13px] leading-snug text-secondary">{body}</p>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-2xl border border-line bg-surface/70 p-4 text-[13px] leading-relaxed text-secondary">
                    <strong className="font-semibold text-ink">If ~/.local/bin isn&rsquo;t on your PATH</strong>{" "}
                    add <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[12px] text-ink">export PATH="$HOME/.local/bin:$PATH"</code>{" "}
                    to your shell profile, or run{" "}
                    <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[12px] text-ink">~/.zenlink/bin/zenlink open</code>.
                  </div>
                </div>
              ) : (
                <div className="mt-6 space-y-4">
                  {MANUAL.map((step, i) => (
                    <div key={step.title} className="rounded-2xl border border-line bg-[#fcfcfb] p-4 sm:p-5">
                      <div className="flex items-baseline gap-3">
                        <span className="font-mono text-[11px] text-accent">{String(i + 1).padStart(2, "0")}</span>
                        <h2 className="text-[16px] font-semibold tracking-[-0.02em] text-ink">{step.title}</h2>
                      </div>
                      <p className="mt-2 pl-7 text-[13.5px] leading-relaxed text-secondary">{step.body}</p>
                      <div className="mt-3 overflow-hidden rounded-xl bg-[#151514]">
                        <div className="flex items-center justify-end px-3 pt-2">
                          <CopyButton text={step.commands.join("\n")} />
                        </div>
                        <pre className="overflow-x-auto px-4 pb-4 pt-2 font-mono text-[12px] leading-[1.85] text-[#f4f1ea]">
                          {step.commands.map((c) => (
                            <div key={c} className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                              <span className="select-none text-[#8fe8f5]/70">$ </span>
                              {c}
                            </div>
                          ))}
                        </pre>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Reveal>

            {/* live status + requirements */}
            <div className="min-w-0 space-y-5">
              <Reveal className="rounded-[26px] border border-line bg-white p-5 sm:p-6">
                <p className="eyebrow">Local node</p>
                <div className="mt-3 flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                      status === "up" ? "bg-[#2fb36b]" : status === "checking" ? "bg-[#b9b6b0]" : "bg-[#d99a4e]"
                    }`}
                  >
                    {status === "down" && (
                      <span className="absolute inset-0 animate-ping rounded-full bg-[#d99a4e] opacity-60" />
                    )}
                  </span>
                  <p className="text-[15px] font-semibold tracking-[-0.01em] text-ink" aria-live="polite">
                    {status === "checking"
                      ? "Checking 127.0.0.1:8000…"
                      : status === "up"
                        ? "Running at 127.0.0.1:8000"
                        : "Not running yet"}
                  </p>
                </div>
                <p className="mt-2 text-[13.5px] leading-relaxed text-secondary">
                  {status === "up"
                    ? "The local API answered its health check. Open the workspace — the token was injected at launch."
                    : "Start it with zenlink open. This page checks every two seconds and unlocks the button when the node answers."}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {status === "up" ? (
                    <OpenAppButton variant="primary" label="Open workspace" className="min-h-10 px-4 py-2 text-[13.5px]" />
                  ) : (
                    <button type="button" onClick={recheck} className="button-secondary min-h-10 px-4 py-2 text-[13.5px]">
                      Check now
                    </button>
                  )}
                </div>
              </Reveal>

              <Reveal delay={80} className="rounded-[26px] border border-line bg-white p-5 sm:p-6">
                <p className="eyebrow">What gets installed</p>
                <ul className="mt-4 space-y-3 text-[13.5px] leading-snug text-secondary">
                  {[
                    ["bin/zenlink", "the launcher CLI"],
                    ["build/zenlink-*", "C++ sender, receiver, TCP baseline"],
                    [".venv/", "FastAPI control plane"],
                    ["web/dist/", "this interface, served locally"],
                    ["api/runtime/", "uploads, received files, traces, benchmarks"],
                  ].map(([path, note]) => (
                    <li key={path} className="flex items-start gap-2.5">
                      <CheckIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2fb36b]" />
                      <span>
                        <code className="font-mono text-[12px] text-ink">{path}</code>{" "}
                        <span className="text-muted">— {note}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </Reveal>

              <Reveal delay={140} className="rounded-[26px] border border-line bg-white p-5 sm:p-6">
                <p className="eyebrow">Toolchain tested</p>
                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
                  {[
                    ["OS", "macOS 15"],
                    ["Compiler", "Apple clang 21"],
                    ["CMake", "4.5.1"],
                    ["Python", "3.15"],
                    ["Node", "26"],
                    ["Engine", "C++17 · POSIX sockets"],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">{k}</dt>
                      <dd className="mt-0.5 font-medium text-ink">{v}</dd>
                    </div>
                  ))}
                </dl>
              </Reveal>
            </div>
          </div>

          {/* CLI reference */}
          <Reveal className="mt-8 rounded-[26px] border border-line bg-white p-5 sm:p-7">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="eyebrow">Launcher</p>
                <h2 className="mt-2 text-[clamp(1.4rem,2.6vw,1.85rem)] font-semibold tracking-[-0.03em] text-ink">
                  The zenlink command
                </h2>
              </div>
              <p className="max-w-[46ch] text-[13.5px] leading-relaxed text-secondary">
                Every command is a thin layer over the local API — the same code path the
                workspace uses, nothing hidden.
              </p>
            </div>
            <div className="mt-6 overflow-x-auto rounded-2xl border border-line">
              <table className="table min-w-[560px]">
                <thead>
                  <tr>
                    <th>Command</th>
                    <th>What it does</th>
                  </tr>
                </thead>
                <tbody>
                  {CLI_REF.map((row) => (
                    <tr key={row.command}>
                      <td className="whitespace-nowrap py-3 font-mono text-[12.5px] text-ink">{row.command}</td>
                      <td className="py-3 text-[13.5px] text-secondary">{row.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13.5px]">
              <a
                href={`${ZENLINK_REPO_URL}/blob/main/STARTUP.md`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-ink underline decoration-line decoration-2 underline-offset-4 hover:decoration-accent"
              >
                STARTUP.md <ArrowRightIcon className="h-3.5 w-3.5" />
              </a>
              <a
                href={`${ZENLINK_REPO_URL}/blob/main/DEPLOYMENT.md`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-secondary underline decoration-line decoration-2 underline-offset-4 hover:text-ink hover:decoration-accent"
              >
                DEPLOYMENT.md <ArrowRightIcon className="h-3.5 w-3.5" />
              </a>
              <a
                href="#/engineering"
                className="inline-flex items-center gap-1.5 font-medium text-secondary underline decoration-line decoration-2 underline-offset-4 hover:text-ink hover:decoration-accent"
              >
                Open the engineering lab <ArrowRightIcon className="h-3.5 w-3.5" />
              </a>
            </div>
          </Reveal>
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
