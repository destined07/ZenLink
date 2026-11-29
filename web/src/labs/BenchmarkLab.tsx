import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, number, streamEvents, text, type EventStreamHandle } from "../lib/api";
import { bytes, rate, timestamp } from "../lib/format";
import { DEFAULT_BENCHMARK_OPTIONS, type BenchmarkSnapshot, type JobSummary, type Json } from "../lib/types";
import { Badge, Empty, ErrorBanner, Panel, SectionHeading, Stat } from "../components/ui";

const TERMINAL = new Set(["succeeded", "failed", "cancelled"]);
const option = DEFAULT_BENCHMARK_OPTIONS;

function rowFailure(row: Json): string {
  const error = text(row.error);
  if (error) return error;
  if (text(row.sender_ok) !== "yes" || text(row.receiver_ok) !== "yes") {
    return "transfer reported incomplete";
  }
  return "";
}

export function BenchmarkLab() {
  const [snapshot, setSnapshot] = useState<BenchmarkSnapshot | null>(null);
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  const [active, setActive] = useState<JobSummary | null>(null);
  const [events, setEvents] = useState<Json[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const stream = useRef<EventStreamHandle | null>(null);

  useEffect(() => {
    void refresh();
    return () => stream.current?.close();
  }, []);

  async function refresh() {
    try {
      const [data, existing] = await Promise.all([
        api.benchmarkData().catch(() => null),
        api.benchmarks(),
      ]);
      if (data) setSnapshot(data);
      setJobs(existing);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  useEffect(() => {
    if (!active || TERMINAL.has(active.status)) return;
    const timer = window.setInterval(async () => {
      try {
        const fresh = (await api.benchmarks()).find((job) => job.id === active.id);
        if (fresh) setActive(fresh);
      } catch {
        // The stream reports connectivity errors separately.
      }
    }, 800);
    return () => window.clearInterval(timer);
  }, [active?.id, active?.status]);

  async function start() {
    setError("");
    setBusy(true);
    setEvents([]);
    stream.current?.close();
    try {
      const created = await api.createBenchmark(option);
      setActive(created);
      stream.current = streamEvents(
        api.benchmarkEventsUrl(created.id),
        (event) => {
          setEvents((current) => [...current.slice(-999), event]);
          if (event.event === "benchmark_result" || event.event === "cancelled" || event.event === "error") {
            setActive((current) =>
              current ? { ...current, status: text(event.status, current.status), error: text(event.error, current.error) } : current,
            );
            void refresh();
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
    if (!active) return;
    try {
      await api.cancelBenchmark(active.id);
      setActive({ ...active, status: "cancelled" });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  const liveRows = useMemo(() => {
    if (!active?.result || typeof active.result !== "object") return [];
    const rows = (active.result as Json).rows;
    return Array.isArray(rows) ? (rows as Json[]) : [];
  }, [active]);
  const chartRows = useMemo(() => {
    const source = snapshot?.summary ?? (active?.result as Json | null)?.summary;
    if (!Array.isArray(source)) return [];
    return source
      .filter((item) => typeof item === "object" && item !== null)
      .map((item) => {
        const row = item as Json;
        const sender = row.sender_mbps ?? row.senderMbps;
        const receiver = row.receiver_mbps ?? row.receiverMbps;
        return {
          scenario: `${text(row.protocol)} · ${text(row.scenario)}`,
          sender: typeof sender === "number" ? sender : number((sender as Json)?.mean),
          receiver: typeof receiver === "number" ? receiver : number((receiver as Json)?.mean),
        };
      });
  }, [snapshot, active]);

  const failures = liveRows.filter((row) => rowFailure(row));
  const snapshotFailures = (snapshot?.rows ?? []).filter((row) => rowFailure(row));

  return (
    <div>
      <SectionHeading eyebrow="Benchmarks · Measurement" title="Benchmark workbench">
        Live runs call the benchmark script with its fixed comparison configuration.
        Committed data is shown with its own metadata and source hash, never relabeled.
      </SectionHeading>
      <ErrorBanner message={error} />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <Panel title="Fixed run configuration" subtitle="All live runs use exactly these values.">
            <div className="mb-5 flex flex-wrap gap-2">
              <Badge>{bytes(option.size_bytes)}</Badge>
              <Badge>{option.runs} runs</Badge>
              <Badge>{option.timeout_seconds}s timeout</Badge>
              <Badge>seed {option.seed}</Badge>
            </div>
            <dl className="space-y-2 text-sm">
              <Row label="Payload" value={bytes(option.size_bytes)} />
              <Row label="Runs" value={String(option.runs)} />
              <Row label="Chunk / MTU" value={`${bytes(option.chunk_size_bytes)} / ${option.mtu_bytes} B`} />
              <Row label="Timeout" value={`${option.timeout_seconds} s per run`} />
              <Row label="Seed" value={String(option.seed)} />
              <Row label="Scenarios" value={option.scenarios} />
              <Row label="Protocols" value={option.protocols} />
            </dl>
            <div className="mt-5 flex gap-3">
              <button className="button-accent flex-1" type="button" onClick={start} disabled={busy || Boolean(active && !TERMINAL.has(active.status))}>
                {busy ? "Queuing…" : "Run live benchmark"}
              </button>
              <button className="button-secondary" type="button" onClick={cancel} disabled={!active || TERMINAL.has(active.status)}>
                Cancel
              </button>
            </div>
            <p className="mt-3 text-xs text-muted">
              Mixed-scenario timeouts are surfaced as errors, not converted to zero throughput.
              Impaired TCP rows unavailable on macOS remain absent rather than fabricated.
            </p>
          </Panel>

          <Panel title="Run status">
            {active ? (
              <dl className="space-y-2 text-sm">
                <Row label="Job" value={<span className="font-mono text-xs">{active.id}</span>} />
                <Row label="Status" value={<Badge tone={active.status === "succeeded" ? "accent" : active.status === "failed" ? "warn" : "neutral"}>{active.status}</Badge>} />
                <Row label="Started" value={timestamp(active.started_at)} />
                {active.error && <Row label="Error" value={<span className="text-[#8c1d18]">{active.error}</span>} />}
                {text((active.result as Json | null)?.csv_path) && (
                  <Row label="CSV" value={<span className="break-all font-mono text-xs">{text((active.result as Json | null)?.csv_path)}</span>} />
                )}
              </dl>
            ) : (
              <Empty>No live benchmark launched yet.</Empty>
            )}
          </Panel>

          {jobs.length > 0 && (
            <Panel title="Recent live jobs">
              <ul className="space-y-2 text-sm">
                {jobs.slice(-6).reverse().map((job) => (
                  <li key={job.id} className="flex justify-between gap-3 rounded-lg border border-line p-2">
                    <span className="font-mono text-xs">{job.id}</span>
                    <span>{job.status}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>

        <div className="min-w-0 space-y-5">
          {snapshot && (
            <div className="grid gap-4 sm:grid-cols-3">
              <Stat
                label="Committed rows"
                value={snapshot.rows.length}
                hint={typeof snapshot.meta.sourceCsv === "string" ? snapshot.meta.sourceCsv : undefined}
              />
              {typeof snapshot.meta.verifiedRows === "number" && (
                <Stat label="Verified rows" value={snapshot.meta.verifiedRows} hint="From snapshot metadata" />
              )}
              <Stat label="Reported failures" value={snapshotFailures.length + failures.length} hint="Timeouts remain visible" />
            </div>
          )}

          <Panel title="Mean throughput" subtitle="Chart shows source-reported means only.">
            {chartRows.length ? (
              <div className="h-80 w-full" aria-label="Benchmark throughput chart">
                <ResponsiveContainer>
                  <BarChart data={chartRows} margin={{ top: 8, right: 12, bottom: 48, left: 0 }}>
                    <CartesianGrid stroke="#e7e6e9" vertical={false} />
                    <XAxis dataKey="scenario" angle={-20} textAnchor="end" height={56} tick={{ fill: "#4b4a4d", fontSize: 11 }} />
                    <YAxis tick={{ fill: "#4b4a4d", fontSize: 11 }} unit=" Mbit/s" />
                    <Tooltip formatter={(value) => rate(number(value))} contentStyle={{ border: "1px solid #d9d8dc", borderRadius: 10 }} />
                    <Legend />
                    <Bar dataKey="sender" name="Sender" fill="#141314" isAnimationActive={false} />
                    <Bar dataKey="receiver" name="Receiver" fill="#2563eb" isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <Empty>No benchmark summary available.</Empty>
            )}
            {snapshot?.meta.sourceSha256 && (
              <p className="mt-3 break-all text-xs text-muted">
                Committed CSV SHA-256: <span className="font-mono">{snapshot.meta.sourceSha256}</span>
              </p>
            )}
            {snapshot && (
              <p className="mt-2 text-xs text-muted">
                Committed snapshot: {bytes(number(snapshot.meta.fileSize))} payload,
                {" "}{number(snapshot.meta.rows)} rows
                {text(snapshot.meta.generatedAt) && `, generated ${text(snapshot.meta.generatedAt)}`}.
                {" "}This is diagnostic data if its metadata says so; live runs use the fixed configuration above.
              </p>
            )}
          </Panel>

          <Panel title="Committed rows" subtitle="Values are shown exactly as recorded, including errors and dropped packets.">
            {snapshot?.rows.length ? (
              <div className="max-h-96 overflow-auto rounded-xl border border-line">
                <table className="table">
                  <thead><tr><th>Protocol</th><th>Scenario</th><th>Run</th><th>Sender</th><th>Receiver</th><th>Dropped</th><th>Timeouts</th><th>Status</th></tr></thead>
                  <tbody>
                    {snapshot.rows.map((row, index) => {
                      const failure = rowFailure(row);
                      return (
                        <tr key={index}>
                          <td>{text(row.protocol)}</td>
                          <td>{text(row.scenario)}</td>
                          <td className="tabular-nums">{number(row.run)}</td>
                          <td className="tabular-nums">{row.sender_mbps === "" ? null : rate(number(row.sender_mbps))}</td>
                          <td className="tabular-nums">{row.receiver_mbps === "" ? null : rate(number(row.receiver_mbps))}</td>
                          <td className="tabular-nums">{row.proxy_dropped === "" ? null : number(row.proxy_dropped)}</td>
                          <td className="tabular-nums">{row.timeouts === "" ? null : number(row.timeouts)}</td>
                          <td>{failure ? <Badge tone="warn">{failure}</Badge> : <Badge>{text(row.verified) || "recorded"}</Badge>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>No committed benchmark data returned by the API.</Empty>
            )}
          </Panel>

          {liveRows.length > 0 && (
            <Panel title="Live run rows" subtitle="Produced by the benchmark job during this session.">
              <div className="max-h-96 overflow-auto rounded-xl border border-line">
                <table className="table">
                  <thead><tr><th>Protocol</th><th>Scenario</th><th>Run</th><th>Sender</th><th>Verified</th><th>Error</th></tr></thead>
                  <tbody>
                    {liveRows.map((row, index) => (
                      <tr key={index}>
                        <td>{text(row.protocol)}</td><td>{text(row.scenario)}</td>
                        <td className="tabular-nums">{number(row.run)}</td>
                        <td className="tabular-nums">{rate(number(row.sender_mbps))}</td>
                        <td>{text(row.verified)}</td>
                        <td className="text-xs">{rowFailure(row) || null}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right">{value}</dd>
    </div>
  );
}
