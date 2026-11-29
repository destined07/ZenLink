import { Children, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, streamEvents, text, type EventStreamHandle } from "../lib/api";
import { bytes, statusLabel } from "../lib/format";
import type { Json, ReceiverSummary, TransferSummary } from "../lib/types";
import { Badge, Empty, ErrorBanner, Meter, Panel, StatusBadge } from "./ui";
import { ActivityIcon, FileIcon, RadioIcon, ShieldIcon } from "./icons";

type SessionKind = "send" | "receiver";
type StreamState = "idle" | "connecting" | "live" | "disconnected";

interface WorkspaceSession {
  key: string;
  kind: SessionKind;
  id: string;
  status: string;
  filename: string;
  protocol: string;
  fileSize: number;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
  error: string;
  eventCount: number;
  summary: TransferSummary | ReceiverSummary;
}

const ACTIVE = new Set(["queued", "starting", "listening", "receiving", "running", "pending"]);
const TERMINAL = new Set(["succeeded", "completed", "failed", "cancelled", "stopped"]);
const integer = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function count(value: number): string {
  return integer.format(Math.round(value));
}

function milliseconds(value: number): string {
  return `${count(value)} ms`;
}

function throughput(value: unknown): string | null {
  const numeric = asNumber(value);
  if (numeric === null) return null;
  return `${numeric.toFixed(numeric >= 100 ? 0 : 1)} Mbit/s`;
}

function hasNumbers(values: unknown[]): boolean {
  return values.some((value) => asNumber(value) !== null);
}

function elapsedBetween(started: string | null, ended: string | null): string | null {
  if (!started || !ended) return null;
  const span = new Date(ended).getTime() - new Date(started).getTime();
  if (!Number.isFinite(span) || span < 0) return null;
  if (span < 1000) return `${count(span)} ms`;
  if (span < 60000) return `${(span / 1000).toFixed(1)} s`;
  return `${Math.floor(span / 60000)} m ${Math.round((span % 60000) / 1000)} s`;
}

function fromTransfer(summary: TransferSummary): WorkspaceSession {
  return {
    key: `send:${summary.id}`,
    kind: "send",
    id: summary.id,
    status: summary.status,
    filename: summary.filename,
    protocol: summary.protocol,
    fileSize: summary.file_size,
    createdAt: summary.created_at,
    startedAt: summary.started_at,
    endedAt: summary.ended_at,
    error: summary.error,
    eventCount: summary.event_count,
    summary,
  };
}

function fromReceiver(summary: ReceiverSummary): WorkspaceSession {
  return {
    key: `receiver:${summary.id}`,
    kind: "receiver",
    id: summary.id,
    status: summary.status,
    filename: summary.filename ?? `Receiver ${summary.requested_port}`,
    protocol: summary.protocol,
    fileSize: summary.file_size,
    createdAt: summary.created_at,
    startedAt: summary.started_at,
    endedAt: summary.ended_at,
    error: summary.error,
    eventCount: summary.event_count,
    summary,
  };
}

function latestMatching(events: Json[], predicate: (event: Json) => boolean): Json | null {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    if (predicate(events[index])) return events[index];
  }
  return null;
}

function splitKey(key: string): { kind: SessionKind; id: string } {
  const separator = key.indexOf(":");
  return {
    kind: key.slice(0, separator) as SessionKind,
    id: key.slice(separator + 1),
  };
}

function eventTime(event: Json): string {
  const stamp = text(event.ts);
  if (stamp) {
    const parsed = new Date(stamp);
    if (!Number.isNaN(parsed.getTime())) return parsed.toLocaleTimeString();
  }
  const micros = asNumber(event.ts_us);
  if (micros !== null) {
    const parsed = new Date(micros / 1000);
    if (!Number.isNaN(parsed.getTime())) return parsed.toLocaleTimeString();
  }
  return "";
}

function eventDetail(event: Json): string {
  const line = text(event.line);
  if (line) return line;
  const message = text(event.message);
  if (message) return message;
  const error = text(event.error);
  if (error) return error;
  const phase = text(event.phase);
  if (phase) return `phase ${phase}`;
  const returncode = asNumber(event.returncode);
  if (returncode !== null) return `returncode ${returncode}`;
  return "";
}

function rangeList(value: unknown): Array<[number, number]> {
  if (!Array.isArray(value)) return [];
  const ranges: Array<[number, number]> = [];
  value.forEach((item) => {
    if (!Array.isArray(item) || item.length !== 2) return;
    const start = asNumber(item[0]);
    const end = asNumber(item[1]);
    if (start !== null && end !== null && end >= start) ranges.push([start, end]);
  });
  return ranges;
}

function deliveredBytes(event: Json | null): number | null {
  if (!event) return null;
  const current = asNumber(event.bytes);
  const resumed = asNumber(event.bytes_resumed);
  if (current === null && resumed === null) return null;
  return (current ?? 0) + (resumed ?? 0);
}

function NumericMetric({
  label,
  value,
  format,
}: {
  label: string;
  value: unknown;
  format: (value: number) => string;
}) {
  const numeric = asNumber(value);
  if (numeric === null) return null;
  return (
    <div className="rounded-xl border border-line bg-[#fbfbfc] p-4">
      <div className="label !mb-2">{label}</div>
      <div className="metric text-lg">{format(numeric)}</div>
    </div>
  );
}

function MetricGrid({ children }: { children: ReactNode }) {
  const items = Children.toArray(children).filter((item) => item !== null);
  if (items.length === 0) return null;
  return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{items}</div>;
}

function Detail({ label, value, mono = false }: { label: string; value: ReactNode; mono?: boolean }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div>
      <dt className="label !mb-1">{label}</dt>
      <dd className={`text-sm text-ink ${mono ? "break-all font-mono text-xs" : ""}`}>{value}</dd>
    </div>
  );
}

function RangeBar({
  label,
  ranges,
  total,
  tone,
}: {
  label: string;
  ranges: Array<[number, number]>;
  total: number;
  tone: string;
}) {
  if (ranges.length === 0 || total <= 0) return null;
  return (
    <div>
      <div className="mb-2 flex items-center justify-between text-xs text-muted">
        <span>{label}</span>
        <span className="font-mono">{count(ranges.length)} observed ranges</span>
      </div>
      <div
        role="img"
        aria-label={`${label}: ${ranges.length} ranges from the engine chunk map`}
        className="relative h-3 overflow-hidden rounded-full bg-[#ecebed]"
      >
        {ranges.map(([start, end], index) => {
          const begin = Math.max(0, start);
          const finish = Math.min(total - 1, end);
          if (finish < begin) return null;
          const left = (begin / total) * 100;
          const width = ((finish - begin + 1) / total) * 100;
          return (
            <span
              key={`${label}-${index}`}
              className={`absolute inset-y-0 rounded-full ${tone}`}
              style={{ left: `${left}%`, width: `${width}%` }}
              title={`${begin}-${finish}`}
            />
          );
        })}
      </div>
      <p className="mt-2 break-all font-mono text-[11px] text-muted">
        {ranges.slice(0, 10).map(([start, end]) => `${start}-${end}`).join(" · ")}
        {ranges.length > 10 ? ` · +${count(ranges.length - 10)} more` : ""}
      </p>
    </div>
  );
}

function EventRow({ event, index }: { event: Json; index: number }) {
  const name = text(event.event);
  if (!name) return null;
  const role = text(event.role) || text(event.stage);
  const clock = eventTime(event);
  const detail = eventDetail(event);
  const tone = ["error", "failed", "cancelled"].includes(name)
    ? "warn"
    : name === "result" || name === "receiver_complete"
      ? "accent"
      : "neutral";
  return (
    <details key={`${clock}-${index}`} className="rounded-lg border border-line bg-[#fbfbfc] p-3">
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm">
        <Badge tone={tone}>{name}</Badge>
        {role && <span className="font-mono text-[11px] text-muted">{role}</span>}
        {clock && <span className="ml-auto font-mono text-[11px] text-muted">{clock}</span>}
      </summary>
      {detail && <p className="mt-3 text-sm text-secondary">{detail}</p>}
      <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed">
        {JSON.stringify(event, null, 2)}
      </pre>
    </details>
  );
}

function IntegrityPanel({ session }: { session: WorkspaceSession }) {
  const result = session.summary.result;
  if (session.kind === "send") {
    const transfer = session.summary as TransferSummary;
    const verified = result?.verified;
    if (typeof verified === "boolean") {
      const sourceHash = text(result?.source_sha256);
      const receivedHash = text(result?.received_sha256);
      return (
        <Panel title="Integrity" subtitle="SHA-256 comparison performed by the API for a managed loopback transfer.">
          <div className="flex items-center gap-2">
            <ShieldIcon className="h-5 w-5 text-accent" />
            <Badge tone={verified ? "accent" : "warn"}>{verified ? "Digest match" : "Digest mismatch"}</Badge>
          </div>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <Detail label="Source digest" value={sourceHash || null} mono />
            <Detail label="Received digest" value={receivedHash || null} mono />
          </dl>
        </Panel>
      );
    }
    if (transfer.verification === "unavailable") {
      const note = text(result?.note);
      return (
        <Panel title="Integrity" subtitle="The API cannot compare a digest it never observed.">
          <p className="text-sm text-secondary">
            Not checked locally. This job does not produce a received file inside the API runtime.
          </p>
          {note && <p className="mt-2 text-xs text-muted">{note}</p>}
        </Panel>
      );
    }
    return null;
  }

  const engineStatus = text(result?.status);
  if (engineStatus !== "ok" && engineStatus !== "error") return null;
  const error = text(result?.error);
  return (
    <Panel title="Integrity" subtitle="Terminal result reported by the receiver engine.">
      <div className="flex items-center gap-2">
        <ShieldIcon className="h-5 w-5 text-accent" />
        <Badge tone={engineStatus === "ok" ? "accent" : "warn"}>
          {engineStatus === "ok" ? "Receiver engine result: ok" : "Receiver engine result: error"}
        </Badge>
      </div>
      {error && <p className="mt-3 text-sm text-secondary">{error}</p>}
    </Panel>
  );
}

export function LiveTransferWorkspace() {
  const [sessions, setSessions] = useState<WorkspaceSession[]>([]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [events, setEvents] = useState<Json[]>([]);
  const [streamState, setStreamState] = useState<StreamState>("idle");
  const [loadError, setLoadError] = useState("");
  const [filter, setFilter] = useState("");

  async function refresh() {
    try {
      const [transfers, receivers] = await Promise.all([api.transfers(), api.receivers()]);
      const combined = [
        ...transfers.map(fromTransfer),
        ...receivers.map(fromReceiver),
      ].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
      setSessions(combined);
      setLoadError("");
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 3000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (sessions.length === 0) {
      setSelectedKey(null);
      return;
    }
    setSelectedKey((current) => {
      if (current && sessions.some((session) => session.key === current)) return current;
      const running = sessions.find((session) => ACTIVE.has(session.status));
      return (running ?? sessions[0]).key;
    });
  }, [sessions]);

  useEffect(() => {
    if (!selectedKey) {
      setEvents([]);
      setStreamState("idle");
      return;
    }
    setEvents([]);
    setStreamState("connecting");
    const { kind, id } = splitKey(selectedKey);
    const url = kind === "send" ? api.transferEventsUrl(id) : api.receiverEventsUrl(id);
    let handle: EventStreamHandle;
    handle = streamEvents(
      url,
      (event) => {
        setStreamState("live");
        if (event.event === "connected") return;
        setEvents((current) => [...current.slice(-1999), event]);
      },
      () => setStreamState("disconnected"),
    );
    return () => handle.close();
  }, [selectedKey]);

  const selected = useMemo(
    () => sessions.find((session) => session.key === selectedKey) ?? null,
    [sessions, selectedKey],
  );

  const senderProgress = useMemo(
    () => latestMatching(events, (event) => event.event === "progress" && (event.role === "sender" || event.stage === "sender")),
    [events],
  );
  const receiverProgress = useMemo(
    () => latestMatching(events, (event) => event.event === "progress" && (event.role === "receiver" || event.stage === "receiver")),
    [events],
  );
  const senderResult = useMemo(
    () => latestMatching(events, (event) => event.event === "result" && (event.role === "sender" || event.stage === "sender")),
    [events],
  );
  const receiverResult = useMemo(
    () => latestMatching(events, (event) => event.event === "result" && (event.role === "receiver" || event.stage === "receiver")),
    [events],
  );
  const chunkmap = useMemo(
    () => latestMatching(events, (event) => event.event === "chunkmap"),
    [events],
  );
  const listening = useMemo(
    () => latestMatching(events, (event) => event.event === "listening" && asNumber(event.bound_port) !== null),
    [events],
  );

  const terminal = selected ? TERMINAL.has(selected.status) : false;
  const senderMetrics = terminal && senderResult ? senderResult : senderProgress ?? senderResult;
  const receiverMetrics = terminal && receiverResult ? receiverResult : receiverProgress ?? receiverResult;
  const progressSource = senderMetrics?.progress_percent !== undefined ? senderMetrics : receiverMetrics;
  const progressPercent = asNumber(progressSource?.progress_percent);
  const delivered = deliveredBytes(progressSource);
  const phase = text(progressSource?.phase);

  const flowMetrics = [
    <NumericMetric key="packets-sent" label="Packets sent" value={senderMetrics?.packets_sent} format={count} />,
    <NumericMetric key="packets-acked" label="Packets acked" value={senderMetrics?.packets_acked} format={count} />,
    <NumericMetric key="in-flight" label="In flight" value={senderMetrics?.in_flight_bytes} format={bytes} />,
    <NumericMetric key="retransmissions" label="Retransmissions" value={senderMetrics?.retransmissions} format={count} />,
    <NumericMetric key="loss-events" label="Loss events" value={senderMetrics?.loss_events} format={count} />,
    <NumericMetric key="timeouts" label="Timeouts" value={senderMetrics?.timeouts} format={count} />,
    <NumericMetric key="rtt" label="RTT" value={senderMetrics?.rtt_ms} format={milliseconds} />,
    <NumericMetric key="cwnd" label="cwnd" value={senderMetrics?.cwnd_bytes} format={bytes} />,
    <NumericMetric key="packets-received" label="Packets received" value={receiverMetrics?.packets_received} format={count} />,
    <NumericMetric key="duplicates" label="Duplicates" value={receiverMetrics?.duplicates} format={count} />,
    <NumericMetric key="acks-sent" label="ACKs sent" value={receiverMetrics?.acks_sent} format={count} />,
    <NumericMetric key="buffered" label="Buffered" value={receiverMetrics?.buffered_bytes} format={bytes} />,
    <NumericMetric key="flow-window" label="Flow window" value={receiverMetrics?.flow_window_bytes} format={bytes} />,
  ];
  const hasFlowMetrics = hasNumbers([
    senderMetrics?.packets_sent,
    senderMetrics?.packets_acked,
    senderMetrics?.in_flight_bytes,
    senderMetrics?.retransmissions,
    senderMetrics?.loss_events,
    senderMetrics?.timeouts,
    senderMetrics?.rtt_ms,
    senderMetrics?.cwnd_bytes,
    receiverMetrics?.packets_received,
    receiverMetrics?.duplicates,
    receiverMetrics?.acks_sent,
    receiverMetrics?.buffered_bytes,
    receiverMetrics?.flow_window_bytes,
  ]);

  const timeline = useMemo(() => events.filter((event) => event.event !== "connected"), [events]);
  const visibleTimeline = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return timeline;
    return timeline.filter((event) => JSON.stringify(event).toLowerCase().includes(needle));
  }, [timeline, filter]);

  const streamLabel: Record<StreamState, string> = {
    idle: "No stream",
    connecting: "Connecting to stream",
    live: "Stream live",
    disconnected: "Stream disconnected · retrying",
  };
  const streamTone = streamState === "live" ? "accent" : streamState === "disconnected" ? "warn" : "neutral";

  return (
    <section className="mt-12" aria-labelledby="live-transfer-heading">
      <div className="mb-6">
        <div className="eyebrow text-accent">Live transfer telemetry</div>
        <h2 id="live-transfer-heading" className="mt-2 font-display text-2xl font-semibold tracking-tight">
          Transfer workspace
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-secondary">
          Select a job from this API process. Every value below comes from an NDJSON engine event or the API summary derived from it; panels stay hidden until the engine reports the underlying field.
        </p>
      </div>

      <ErrorBanner message={loadError} />

      <div className="grid min-w-0 gap-5 xl:grid-cols-[340px_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <Panel
            title="Jobs in this API process"
            subtitle="History is process-local and is not restored after an API restart."
            actions={
              <button type="button" className="button-secondary min-h-8 px-3 text-xs" onClick={() => void refresh()}>
                Refresh
              </button>
            }
          >
            {sessions.length ? (
              <ul className="space-y-2">
                {sessions.slice(0, 12).map((session) => {
                  const active = session.key === selectedKey;
                  return (
                    <li key={session.key}>
                      <button
                        type="button"
                        aria-current={active ? "true" : undefined}
                        onClick={() => {
                          setSelectedKey(session.key);
                          setFilter("");
                        }}
                        className={`flex w-full min-w-0 flex-col rounded-lg border p-3 text-left transition-colors ${active ? "border-accent bg-[#eff4ff]" : "border-line hover:bg-[#f6f6f8]"}`}
                      >
                        <span className="flex min-w-0 items-start justify-between gap-3">
                          <span className="flex min-w-0 items-center gap-2">
                            {session.kind === "send" ? (
                              <FileIcon className="h-4 w-4 shrink-0 text-muted" />
                            ) : (
                              <RadioIcon className="h-4 w-4 shrink-0 text-muted" />
                            )}
                            <span className="truncate text-sm font-medium">{session.filename}</span>
                          </span>
                          <StatusBadge status={session.status} />
                        </span>
                        <span className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                          <span className="font-mono">{session.kind === "send" ? "send" : "receive"}</span>
                          <span>{session.protocol}</span>
                          <span className="font-mono">{session.id}</span>
                          {session.eventCount > 0 && <span>{count(session.eventCount)} events</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Empty>
                No transfers or receivers have been started in this API process. Run a transfer or a local receiver and its telemetry will appear here.
              </Empty>
            )}
          </Panel>

          <div className="rounded-panel border border-line bg-surface p-4 text-xs leading-relaxed text-muted">
            Metrics appear only when their field is present in an observed event. A zero is shown only when the engine reported zero.
          </div>
        </div>

        <div className="min-w-0 space-y-5">
          {selected ? (
            <>
              <Panel
                title={selected.filename}
                subtitle={`${selected.kind === "send" ? "Send job" : "Receiver job"} · ${selected.protocol} · ${statusLabel(selected.status)}`}
                actions={
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <Badge tone={streamTone}>{streamLabel[streamState]}</Badge>
                    <StatusBadge status={selected.status} />
                  </div>
                }
              >
                <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <Detail label="Job ID" value={selected.id} mono />
                  <Detail label="File size" value={bytes(selected.fileSize)} />
                  <Detail label="Started" value={selected.startedAt ? new Date(selected.startedAt).toLocaleString() : null} />
                  <Detail label="Duration" value={elapsedBetween(selected.startedAt, selected.endedAt)} />
                </dl>
                {selected.error && (
                  <p role="status" className="mt-4 rounded-lg border border-[#e3b341] bg-[#fff8e6] p-3 text-sm text-[#6b4e00]">
                    {selected.error}
                  </p>
                )}

                {progressPercent !== null && (
                  <div className="mt-5 rounded-xl border border-line bg-white p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium">
                        {progressPercent.toFixed(1)}% delivered
                      </span>
                      {phase && <span className="font-mono text-[11px] text-muted">phase: {phase}</span>}
                    </div>
                    <Meter value={progressPercent} label={`Transfer progress for ${selected.filename}`} />
                    <dl className="mt-4 grid gap-3 sm:grid-cols-3">
                      <Detail
                        label="Bytes delivered"
                        value={delivered !== null ? `${bytes(delivered)} of ${bytes(selected.fileSize)}` : null}
                      />
                      <Detail label="Throughput" value={throughput(progressSource?.throughput_mbps)} />
                      <Detail label="Elapsed" value={asNumber(progressSource?.elapsed_ms) !== null ? milliseconds(asNumber(progressSource?.elapsed_ms) ?? 0) : null} />
                    </dl>
                  </div>
                )}
              </Panel>

              {listening && (
                <Panel title="Connection state" subtitle="Bound port announced by the receiver before data moved.">
                  <dl className="grid gap-3 sm:grid-cols-2">
                    <Detail
                      label="Receiver endpoint"
                      value={
                        asNumber(listening.bound_port) !== null
                          ? `${text(listening.bind) ? `${text(listening.bind)}:` : ""}${count(asNumber(listening.bound_port) ?? 0)}`
                          : null
                      }
                      mono
                    />
                    <Detail label="Role" value={text(listening.role) || text(listening.stage) || null} />
                  </dl>
                </Panel>
              )}

              <Panel title="Packet and ACK flow" subtitle="Engine counters from observed progress events or the terminal result.">
                {hasFlowMetrics ? (
                  <MetricGrid>{flowMetrics}</MetricGrid>
                ) : (
                  <Empty>No packet counters have been reported for this job yet.</Empty>
                )}
              </Panel>

              {chunkmap && asNumber(chunkmap.total_chunks) !== null && (
                <Panel
                  title="Chunk map"
                  subtitle="Bounded ranges published by the engine, drawn at their actual offsets."
                  actions={chunkmap.truncated === true ? <Badge tone="warn">Range list truncated</Badge> : undefined}
                >
                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-2">
                      {asNumber(chunkmap.completed_chunks) !== null && (
                        <Badge>{count(asNumber(chunkmap.completed_chunks) ?? 0)} / {count(asNumber(chunkmap.total_chunks) ?? 0)} chunks complete</Badge>
                      )}
                      {asNumber(chunkmap.chunk_size) !== null && (
                        <Badge>{bytes(asNumber(chunkmap.chunk_size) ?? 0)} per chunk</Badge>
                      )}
                    </div>
                    <RangeBar
                      label="Complete"
                      ranges={rangeList(chunkmap.complete)}
                      total={asNumber(chunkmap.total_chunks) ?? 0}
                      tone="bg-ink"
                    />
                    <RangeBar
                      label="Resumed"
                      ranges={rangeList(chunkmap.resumed)}
                      total={asNumber(chunkmap.total_chunks) ?? 0}
                      tone="bg-accent"
                    />
                    <RangeBar
                      label="Partial"
                      ranges={rangeList(chunkmap.partial)}
                      total={asNumber(chunkmap.total_chunks) ?? 0}
                      tone="bg-[#d97706]"
                    />
                  </div>
                </Panel>
              )}

              <IntegrityPanel session={selected} />

              {timeline.length > 0 && (
                <Panel
                  title="Event timeline"
                  subtitle="Replayed from the API's bounded event history. The stream-ready marker is excluded."
                  actions={
                    <input
                      className="input max-w-56"
                      type="search"
                      value={filter}
                      onChange={(event) => setFilter(event.target.value)}
                      placeholder="Filter events…"
                      aria-label="Filter transfer events"
                    />
                  }
                >
                  {visibleTimeline.length ? (
                    <div className="max-h-[32rem] space-y-2 overflow-auto">
                      {visibleTimeline.slice(-120).reverse().map((event, index) => (
                        <EventRow key={`${eventTime(event)}-${index}`} event={event} index={index} />
                      ))}
                    </div>
                  ) : (
                    <Empty>No observed events match this filter.</Empty>
                  )}
                </Panel>
              )}
            </>
          ) : (
            <Panel title="No selected job">
              <Empty>
                {loadError
                  ? "The API could not be reached, so no transfer history is available."
                  : "No transfer telemetry is available yet. Start a job through the API and select it here."}
              </Empty>
            </Panel>
          )}
        </div>
      </div>
    </section>
  );
}
