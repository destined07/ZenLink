import { useEffect, useState } from "react";
import { GitHubIcon, TerminalIcon } from "./icons";
import { ZENLINK_REPO_URL } from "./layout";

const COMMANDS = [
  {
    id: "clone",
    title: "Clone",
    text: `git clone ${ZENLINK_REPO_URL}.git && cd ZenLink`,
  },
  {
    id: "engine",
    title: "Build the engine",
    text: "cmake -S . -B build -DCMAKE_BUILD_TYPE=RelWithDebInfo -DZENLINK_BUILD_TESTS=ON && cmake --build build -j4",
  },
  {
    id: "tests",
    title: "Verify the C++ tests",
    text: "ctest --test-dir build --output-on-failure",
  },
  {
    id: "api-deps",
    title: "Install API dependencies",
    text: "python3 -m venv .venv && .venv/bin/pip install -r api/requirements.txt",
  },
  {
    id: "frontend",
    title: "Build the frontend",
    text: "cd web && npm install && npm run build && cd ..",
  },
  {
    id: "start",
    title: "Start the local API",
    text: ".venv/bin/python scripts/run_api.py",
  },
];

const PREREQUISITES = [
  "macOS / POSIX toolchain (Windows is neither implemented nor tested)",
  "CMake 4.5.1, Apple clang 21.0.0, libsodium 1.0.22 via Homebrew",
  "Python 3.15.2 with FastAPI, Uvicorn, Pydantic, python-multipart, httpx and pytest",
  "Node v26.13.1 and npm 11.20.0",
];

const NOTES = [
  "The launcher binds only to loopback and prints a fresh API token on each start.",
  "The built page receives that token automatically; external clients send X-ZenLink-Token or ?token=.",
  "Managed transfers and receivers stay on 127.0.0.1. A remote destination is sender-only.",
  "Jobs and telemetry are held by the running API process and are not restored after a restart.",
];

function CopyButton({ id, command }: { id: string; command: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (state === "idle") return;
    const timer = window.setTimeout(() => setState("idle"), 1800);
    return () => window.clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(command);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={`Copy ${id} command`}
      className="button-secondary min-h-8 shrink-0 px-3 py-1 text-xs"
    >
      {state === "copied" ? "Copied" : state === "failed" ? "Copy failed" : "Copy"}
    </button>
  );
}

export function EngineeringSetup() {
  return (
    <details className="mt-6 rounded-panel border border-line bg-white p-5 sm:p-6">
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3">
        <span>
          <span className="eyebrow text-accent">Run it yourself</span>
          <span className="mt-2 block font-display text-lg font-semibold">Setup from source</span>
          <span className="mt-1 block text-sm text-secondary">
            Prerequisites, commands, configuration and the public repository.
          </span>
        </span>
        <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-xs text-muted">
          <TerminalIcon className="h-4 w-4" /> Expand
        </span>
      </summary>

      <div className="mt-7 grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="font-display font-semibold">Prerequisites</h3>
          <ul className="mt-3 grid gap-2 text-sm text-secondary">
            {PREREQUISITES.map((item) => (
              <li key={item} className="flex gap-2">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <a
            href={ZENLINK_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="ZenLink repository on GitHub (opens in a new tab)"
            className="mt-5 inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink transition-colors hover:border-accent/40"
          >
            <GitHubIcon className="h-4 w-4" /> {ZENLINK_REPO_URL.replace("https://", "")}
          </a>
        </div>

        <div>
          <h3 className="font-display font-semibold">Configuration</h3>
          <ul className="mt-3 grid gap-2 text-sm text-secondary">
            {NOTES.map((item) => (
              <li key={item} className="flex gap-2">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-7 grid gap-3">
        {COMMANDS.map((command) => (
          <div key={command.id} className="rounded-xl border border-line bg-[#fbfbfc] p-3">
            <div className="mb-2 flex items-center justify-between gap-3">
              <span className="label !mb-0">{command.title}</span>
              <CopyButton id={command.id} command={command.text} />
            </div>
            <pre className="overflow-x-auto whitespace-pre font-mono text-[11px] leading-relaxed text-ink">
              <code>{command.text}</code>
            </pre>
          </div>
        ))}
      </div>

      <p className="mt-5 text-xs leading-relaxed text-muted">
        Open <span className="font-mono">http://127.0.0.1:8000/</span> after the API starts. The repository&apos;s STARTUP.md contains the full command list and environment overrides.
      </p>
    </details>
  );
}
