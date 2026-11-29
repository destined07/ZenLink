import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { bytes, statusLabel } from "../lib/format";
import {
  DEFAULT_TRANSFER_OPTIONS,
  type ClientConfig,
  type TransferSummary,
} from "../lib/types";
import { ArrowRightIcon, DownloadIcon, GitHubIcon, UploadIcon } from "./icons";
import { ZENLINK_REPO_URL } from "./layout";
import { ErrorBanner, Field, Meter, StatusBadge } from "./ui";

const ACTIVE = new Set(["queued", "starting", "running", "pending", "listening", "receiving"]);

export function QuickTransfer() {
  const [config, setConfig] = useState<ClientConfig | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [protocol, setProtocol] = useState<"zenlink" | "tcp">("zenlink");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [job, setJob] = useState<TransferSummary | null>(null);

  useEffect(() => {
    api
      .config()
      .then(setConfig)
      .catch((cause: unknown) =>
        setError(cause instanceof Error ? cause.message : String(cause)),
      );
  }, []);

  useEffect(() => {
    if (!job || !ACTIVE.has(job.status)) return;
    let cancelled = false;
    let timer = 0;
    const poll = async () => {
      try {
        const next = await api.transfer(job.id);
        if (cancelled) return;
        setJob(next);
        if (ACTIVE.has(next.status)) timer = window.setTimeout(() => void poll(), 1500);
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : String(cause));
      }
    };
    timer = window.setTimeout(() => void poll(), 1500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [job?.id, job?.status]);

  async function send() {
    if (!file) {
      setError("Choose a file first.");
      return;
    }
    if (config && file.size > config.max_upload_bytes) {
      setError(`That file is larger than the ${bytes(config.max_upload_bytes)} upload limit.`);
      return;
    }
    setBusy(true);
    setError("");
    setProgress(0);
    setJob(null);
    setMessage("Uploading the file to the API…");
    try {
      const upload = await api.uploadWithProgress(file, setProgress);
      const uploadId = String(upload.id ?? "");
      if (!uploadId) throw new Error("The upload response did not include an id.");
      setMessage("Upload complete. Starting the C++ engine transfer…");
      const created = await api.createTransfer(
        uploadId,
        { ...DEFAULT_TRANSFER_OPTIONS, protocol },
        file.name,
      );
      setJob(created);
      setMessage(
        `Transfer ${created.id} started. Its live telemetry appears in the workspace below.`,
      );
    } catch (cause) {
      setMessage("");
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!job) return;
    setBusy(true);
    try {
      await api.cancelTransfer(job.id);
      const stopped = await api.transfer(job.id);
      setJob(stopped);
      setMessage(`Transfer ${job.id} cancelled. Partial files remain resumable on the server.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  const terminal = job !== null && !ACTIVE.has(job.status);

  return (
    <section className="rounded-panel border border-line bg-white p-5 sm:p-6" aria-labelledby="quick-transfer-heading">
      <div className="eyebrow text-accent">Try a real transfer</div>
      <h2 id="quick-transfer-heading" className="mt-2 font-display text-2xl font-semibold tracking-tight">
        Send a file from this page
      </h2>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-secondary">
        This launches the same C++ engine the workspace watches. Choose a small file,
        send it, then select the job below to inspect its real events. Managed
        loopback receiving is used automatically, so no other setup is needed here.
      </p>

      <ErrorBanner message={error} />

      <div className="mt-5 grid gap-4 md:grid-cols-[minmax(0,1fr)_200px_auto] md:items-end">
        <Field
          label="File to transfer"
          hint={config ? `Maximum ${bytes(config.max_upload_bytes)} per file.` : "Reading API limits…"}
        >
          <input
            className="input"
            type="file"
            aria-label="File to transfer"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </Field>
        <Field label="Protocol" hint="TCP is the comparison baseline.">
          <select
            className="input"
            aria-label="Transfer protocol"
            value={protocol}
            onChange={(event) => setProtocol(event.target.value as "zenlink" | "tcp")}
          >
            <option value="zenlink">ZenLink UDP</option>
            <option value="tcp">TCP baseline</option>
          </select>
        </Field>
        <button
          type="button"
          className="button-primary inline-flex min-h-[44px] items-center justify-center gap-2 px-5"
          onClick={() => void send()}
          disabled={busy || !file}
          aria-label="Send file"
        >
          <UploadIcon className="h-4 w-4" /> {busy && progress > 0 && progress < 100 ? "Sending…" : "Send file"}
        </button>
      </div>

      {busy && progress > 0 && progress < 100 && (
        <div className="mt-4">
          <Meter value={progress * 100} label="Upload progress" />
        </div>
      )}

      {file && <p className="mt-3 text-xs text-muted">Selected: {file.name} · {bytes(file.size)}</p>}
      {message && <p className="mt-3 text-sm text-secondary" role="status">{message}</p>}

      {job && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-[#fbfbfc] p-3">
          <StatusBadge status={job.status} />
          <span className="font-mono text-xs text-muted">{job.id}</span>
          {job.status === "verified" || job.status === "succeeded" ? (
            <span className="text-xs text-secondary">SHA-256 verified by the receiver engine.</span>
          ) : null}
          {ACTIVE.has(job.status) && (
            <button
              type="button"
              className="button-secondary min-h-8 px-3 text-xs"
              onClick={() => void cancel()}
              disabled={busy}
              aria-label="Cancel this transfer"
            >
              Cancel
            </button>
          )}
          {terminal && (
            <a
              href={api.downloadTransfer(job.id)}
              className="inline-flex items-center gap-1 text-xs text-accent"
              aria-label="Download the verified result"
            >
              <DownloadIcon className="h-4 w-4" /> Download result
            </a>
          )}
        </div>
      )}

      {terminal && (
        <p className="mt-3 text-xs text-muted">
          Job finished with status <span className="font-mono">{statusLabel(job.status)}</span>. The
          full event timeline is in the workspace below.
        </p>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-4 text-sm">
        <a
          href={ZENLINK_REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="ZenLink repository on GitHub (opens in a new tab)"
          className="inline-flex items-center gap-2 text-accent"
        >
          <GitHubIcon className="h-4 w-4" /> Get the source on GitHub
        </a>
        <a
          href={`${ZENLINK_REPO_URL}/blob/main/STARTUP.md`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="ZenLink local setup guide on GitHub (opens in a new tab)"
          className="inline-flex items-center gap-1 text-muted"
        >
          Full local setup guide <ArrowRightIcon className="h-3 w-3" />
        </a>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-muted">
        To run ZenLink on your own machine, clone the GitHub repo and follow STARTUP.md.
        Expand the setup panel at the bottom of this page for copyable commands.
      </p>
    </section>
  );
}
