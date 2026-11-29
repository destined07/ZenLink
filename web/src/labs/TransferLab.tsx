import { useEffect, useMemo, useRef, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, number, streamEvents, text, type EventStreamHandle } from "../lib/api";
import { bytes, percent, rate, rangesToSet, timestamp } from "../lib/format";
import {
  DEFAULT_TRANSFER_OPTIONS,
  type Json,
  type TransferOptions,
  type TransferSummary,
} from "../lib/types";
import {
  Badge,
  Empty,
  ErrorBanner,
  Field,
  Meter,
  NumberField,
  Panel,
  SectionHeading,
  Stat,
} from "../components/ui";

const TERMINAL = new Set(["succeeded", "failed", "cancelled"]);
const terminalEvent = (event: Json) =>
  event.event === "job_result" || event.event === "cancelled" || event.event === "error";

function progressOf(events: Json[], stage: string): Json | undefined {
  return [...events]
    .reverse()
    .find((event) => event.event === "progress" && event.stage === stage);
}

export function TransferLab() {
  const [file, setFile] = useState<File | null>(null);
  const [options, setOptions] = useState<TransferOptions>(DEFAULT_TRANSFER_OPTIONS);
  const [job, setJob] = useState<TransferSummary | null>(null);
  const [events, setEvents] = useState<Json[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const stream = useRef<EventStreamHandle | null>(null);

  useEffect(() => () => stream.current?.close(), []);

  useEffect(() => {
    if (!job || TERMINAL.has(job.status)) return;
    const timer = window.setInterval(async () => {
      try {
        const jobs = await api.transfers();
        const fresh = jobs.find((item) => item.id === job.id);
        if (fresh) setJob(fresh);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    }, 600);
    return () => window.clearInterval(timer);
  }, [job?.id, job?.status]);

  const update = <K extends keyof TransferOptions>(key: K, value: TransferOptions[K]) =>
    setOptions((current) => ({ ...current, [key]: value }));

  async function start() {
    if (!file) {
      setError("Choose a file before starting a transfer.");
      return;
    }
    setError("");
    setBusy(true);
    setEvents([]);
    stream.current?.close();
    try {
      const upload = await api.uploads(file);
      const created = await api.createTransfer(text(upload.id), options);
      setJob(created);
      stream.current = streamEvents(
        api.transferEventsUrl(created.id),
        (event) => {
          setEvents((current) => [...current.slice(-1999), event]);
          if (terminalEvent(event)) {
            setJob((current) =>
              current
                ? {
                    ...current,
                    status: text(event.status, current.status),
                    error: text(event.error, current.error),
                    result: typeof event.verified === "boolean"
                      ? { ...(current.result ?? {}), verified: event.verified }
                      : current.result,
                  }
                : current,
            );
          }
        },
        (message) => setError(message),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!job) return;
    try {
      await api.cancelTransfer(job.id);
      setJob({ ...job, status: "cancelled" });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  const sender = useMemo(() => progressOf(events, "sender"), [events]);
  const receiver = useMemo(() => progressOf(events, "receiver"), [events]);
  const chunkmap = useMemo(
    () => [...events].reverse().find((event) => event.event === "chunkmap"),
    [events],
  );
  const latestSignal = useMemo(
    () => [...events].reverse().find((event) => event.event === "progress"),
    [events],
  );
  const chartData = useMemo(
    () =>
      events
        .filter((event) => event.event === "progress" && event.stage === "sender")
        .map((event) => ({
          elapsed: number(event.elapsed_ms) / 1000,
          bytes: number(event.bytes) + number(event.bytes_resumed),
          percent: number(event.progress_percent),
          throughput: number(event.throughput_mbps),
          cwnd: number(event.cwnd_bytes) / 1024,
        })),
    [events],
  );
  const verified = job?.result && typeof job.result === "object"
    ? (job.result as Json).verified
    : undefined;
  const active = job !== null && !TERMINAL.has(job.status);

  return (
    <div>
      <SectionHeading eyebrow="Legacy lab · Live transport" title="Transfer console">
        Upload a real file, run it through the C++ engine, and watch the exact NDJSON
        events emitted by the binaries. Nothing on this screen is simulated.
      </SectionHeading>

      <ErrorBanner message={error} />

      <div className="grid gap-5 xl:grid-cols-[380px_minmax(0,1fr)]">
        <div className="space-y-5">
          <Panel title="Configure a run" subtitle="Files are stored only in the local API runtime directory.">
            <div className="space-y-4">
              <Field label="File" hint={`Maximum upload ${bytes(64 * 1024 * 1024)}.`}>
                <input
                  className="input"
                  type="file"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                />
              </Field>
              <Field label="Protocol">
                <select
                  className="input"
                  value={options.protocol}
                  onChange={(event) =>
                    update("protocol", event.target.value as TransferOptions["protocol"])
                  }
                >
                  <option value="zenlink">ZenLink UDP</option>
                  <option value="tcp">TCP control</option>
                </select>
              </Field>
              {options.protocol === "zenlink" && (
                <div className="grid grid-cols-2 gap-3">
                  <NumberField label="Chunk size" value={options.chunk_size} min={1024} max={1048576} step={1024}
                    onChange={(value) => update("chunk_size", value)} />
                  <NumberField label="MTU" value={options.mtu} min={256} max={9000}
                    onChange={(value) => update("mtu", value)} />
                  <NumberField label="Flow window" value={options.flow_window} min={4096}
                    onChange={(value) => update("flow_window", value)} />
                  <NumberField label="Stats interval (ms)" value={options.stats_interval_ms} min={0} max={60000}
                    onChange={(value) => update("stats_interval_ms", value)} hint="0 disables periodic events." />
                </div>
              )}
              <label className="flex min-h-10 items-center gap-3 rounded-lg border border-line p-3">
                <input className="h-4 w-4 accent-[#2563eb]" type="checkbox" checked={options.trace}
                  onChange={(event) => update("trace", event.target.checked)} />
                <span className="text-sm">Write packet trace JSONL</span>
              </label>
              <div className="flex gap-3">
                <button className="button-accent flex-1" type="button" onClick={start} disabled={busy || !file}>
                  {busy ? "Starting…" : "Start transfer"}
                </button>
                <button className="button-secondary" type="button" onClick={cancel} disabled={!active}>
                  Cancel
                </button>
              </div>
              {options.protocol === "tcp" && (
                <p className="text-xs text-muted">
                  TCP control runs emit a final JSON result only; live NDJSON progress and
                  chunk maps are ZenLink-specific.
                </p>
              )}
            </div>
          </Panel>

          <Panel title="Run state">
            {job ? (
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-3"><dt className="text-muted">Job</dt><dd className="font-mono text-xs">{job.id}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted">Status</dt><dd><Badge tone={job.status === "succeeded" ? "accent" : job.status === "failed" ? "warn" : "neutral"}>{job.status}</Badge></dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted">Started</dt><dd>{timestamp(job.started_at)}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted">Events</dt><dd className="tabular-nums">{job.event_count}</dd></div>
                {job.error && <div className="text-[#8c1d18]">{job.error}</div>}
                {verified !== undefined && (
                  <div className="flex justify-between gap-3"><dt className="text-muted">SHA-256 match</dt><dd>{verified ? "yes" : "no"}</dd></div>
                )}
                <a className="button mt-3 w-full" href={api.downloadTransfer(job.id)} download={job.filename}>
                  Download received file
                </a>
              </dl>
            ) : (
              <Empty>No transfer has been started in this session.</Empty>
            )}
          </Panel>
        </div>

        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Sender progress" value={percent(number(sender?.progress_percent))}
              hint={`${bytes(number(sender?.bytes) + number(sender?.bytes_resumed))} delivered`} />
            <Stat label="Receiver progress" value={percent(number(receiver?.progress_percent))}
              hint={`${bytes(number(receiver?.bytes))} accepted`} />
            <Stat label="Throughput" value={rate(number(sender?.throughput_mbps))}
              hint="Measured from acknowledged bytes" />
            <Stat label="Congestion window" value={`${Math.round(number(sender?.cwnd_bytes) / 1024)} KiB`}
              hint={`RTT ${number(sender?.rtt_ms)} ms · retrans ${number(sender?.retransmissions)}`} />
          </div>

          <Panel title="Live transport signals" subtitle="Latest numeric sample from the active process stream.">
            {latestSignal ? (
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {[
                  ["Phase", text(latestSignal.phase, "—")],
                  ["Sent", String(number(latestSignal.packets_sent))],
                  ["ACKed", String(number(latestSignal.packets_acked))],
                  ["In flight", `${bytes(number(latestSignal.in_flight_bytes))}`],
                  ["RTO", `${number(latestSignal.rto_ms)} ms`],
                  ["CPU", `${number(latestSignal.cpu_user_ms)} / ${number(latestSignal.cpu_sys_ms)} ms`],
                ].map(([label, value]) => (
                  <div key={label} className="panel-quiet px-3 py-2">
                    <div className="label !mb-1">{label}</div>
                    <div className="font-mono text-sm font-semibold tabular-nums">{value}</div>
                  </div>
                ))}
              </div>
            ) : (
              <Empty>Start a transfer to see transport signals.</Empty>
            )}
          </Panel>

          <Panel title="Delivery progress" subtitle="Real sender progress samples from the active run.">
            {chartData.length > 1 ? (
              <div className="h-64 w-full" aria-label="Transfer throughput and delivery chart">
                <ResponsiveContainer>
                  <LineChart data={chartData} margin={{ top: 8, right: 12, bottom: 8, left: 0 }}>
                    <CartesianGrid stroke="#e7e6e9" vertical={false} />
                    <XAxis dataKey="elapsed" unit="s" tick={{ fill: "#4b4a4d", fontSize: 11 }} />
                    <YAxis yAxisId="left" tick={{ fill: "#4b4a4d", fontSize: 11 }} />
                    <YAxis yAxisId="right" orientation="right" tick={{ fill: "#4b4a4d", fontSize: 11 }} />
                    <Tooltip contentStyle={{ border: "1px solid #d9d8dc", borderRadius: 10 }} />
                    <Line yAxisId="left" type="monotone" dataKey="percent" name="delivered %" stroke="#141314" dot={false} strokeWidth={2} isAnimationActive={false} />
                    <Line yAxisId="right" type="monotone" dataKey="throughput" name="Mbit/s" stroke="#2563eb" dot={false} strokeWidth={2} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <Empty>Start a ZenLink transfer to see live telemetry.</Empty>
            )}
            <div className="mt-4">
              <Meter value={number(sender?.progress_percent)} label="Sender delivery percentage" />
            </div>
          </Panel>

          <Panel title="Chunk map" subtitle="Acknowledged chunks reported by the engine; ranges are capped at 256 by the CLI.">
            {chunkmap && number(chunkmap.total_chunks) > 0 ? (
              <div>
                <div className="mb-3 flex flex-wrap gap-2 text-xs text-muted">
                  <span>{number(chunkmap.completed_chunks)} complete of {number(chunkmap.total_chunks)}</span>
                  <span>· {number(chunkmap.resumed_chunks)} resumed</span>
                  {chunkmap.truncated === true && <Badge tone="warn">range list truncated</Badge>}
                </div>
                <ChunkGrid
                  ranges={chunkmap.complete}
                  total={number(chunkmap.total_chunks)}
                  resumed={rangesToSet(chunkmap.resumed)}
                />
              </div>
            ) : (
              <Empty>No chunk map emitted yet.</Empty>
            )}
          </Panel>

          <Panel title="Event stream" subtitle="Server-sent events proxied from the CLI process pipes.">
            {events.length ? (
              <div className="max-h-72 overflow-auto rounded-xl border border-line">
                <table className="table">
                  <thead><tr><th>Time</th><th>Stage</th><th>Event</th><th>Summary</th></tr></thead>
                  <tbody>
                    {events.slice(-40).reverse().map((event, index) => (
                      <tr key={`${text(event.ts, "")}-${index}`}>
                        <td className="whitespace-nowrap text-xs text-muted">{timestamp(text(event.ts))}</td>
                        <td>{text(event.stage, "—")}</td>
                        <td><Badge>{text(event.event, "—")}</Badge></td>
                        <td className="max-w-md truncate font-mono text-xs">{summarize(event)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>Waiting for events.</Empty>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

function summarize(event: Json): string {
  const keys = ["bytes", "progress_percent", "throughput_mbps", "status", "message", "returncode"];
  return keys
    .filter((key) => event[key] !== undefined)
    .map((key) => `${key}=${String(event[key])}`)
    .join(" · ") || JSON.stringify(event).slice(0, 180);
}

function ChunkGrid({ ranges, total, resumed }: { ranges: unknown; total: number; resumed: Set<number> }) {
  const complete = rangesToSet(ranges);
  const cells = Math.min(Math.max(total, 1), 240);
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(10px,1fr))] gap-1" role="img"
      aria-label={`${complete.size} of ${total} chunks complete`}>
      {Array.from({ length: cells }, (_, cell) => {
        const index = cells === total ? cell : Math.floor((cell * total) / cells);
        const done = complete.has(index);
        const wasResumed = resumed.has(index);
        return (
          <span key={cell} title={`chunk ${index}${done ? " complete" : " pending"}${wasResumed ? " (resumed)" : ""}`}
            className={`h-3 rounded-sm border ${done ? (wasResumed ? "border-accent bg-accent" : "border-ink bg-ink") : "border-line bg-[#f1f1f3]"}`} />
        );
      })}
    </div>
  );
}
