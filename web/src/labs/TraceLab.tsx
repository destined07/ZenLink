import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, text } from "../lib/api";
import { bytes, timestamp } from "../lib/format";
import type { Json, TraceSummary } from "../lib/types";
import { Badge, Empty, ErrorBanner, Panel, SectionHeading, Stat } from "../components/ui";

export function TraceLab() {
  const [traces, setTraces] = useState<TraceSummary[]>([]);
  const [selected, setSelected] = useState("");
  const [events, setEvents] = useState<Json[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [filter, setFilter] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    void api.traces()
      .then((items) => {
        setTraces(items);
        setSelected(items[items.length - 1]?.name ?? "");
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)));
  }, []);

  useEffect(() => {
    if (!selected) return;
    void api.trace(selected, 500)
      .then((result) => {
        setEvents(result.events);
        setTruncated(result.truncated);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)));
  }, [selected]);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    events.forEach((event) => {
      const name = text(event.event, "unknown");
      map.set(name, (map.get(name) ?? 0) + 1);
    });
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([name, count]) => ({ name, count }));
  }, [events]);

  const visible = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return events;
    return events.filter((event) => JSON.stringify(event).toLowerCase().includes(needle));
  }, [events, filter]);

  const numericMirrors = useMemo(
    () => events.reduce((count, event) => count + Object.keys(event).filter((key) => key.endsWith("_num")).length, 0),
    [events],
  );

  return (
    <div>
      <SectionHeading eyebrow="Traces · Observability" title="Trace explorer">
        Inspect packet and transport events written by the C++ logger. Legacy string
        fields remain intact; numeric <code className="font-mono text-sm">*_num</code> mirrors
        make analysis unambiguous.
      </SectionHeading>
      <ErrorBanner message={error} />

      <div className="grid gap-5 xl:grid-cols-[320px_minmax(0,1fr)]">
        <Panel title="Available traces" subtitle="Files produced by transfer jobs in this API process.">
          {traces.length ? (
            <ul className="space-y-2">
              {traces.map((trace) => (
                <li key={trace.name}>
                  <button
                    type="button"
                    aria-current={selected === trace.name ? "true" : undefined}
                    onClick={() => setSelected(trace.name)}
                    className={`w-full rounded-lg border p-3 text-left transition-colors ${selected === trace.name ? "border-accent bg-[#eff4ff]" : "border-line hover:bg-[#f6f6f8]"}`}
                  >
                    <div className="break-all font-mono text-xs">{trace.name}</div>
                    <div className="mt-1 text-xs text-muted">{bytes(trace.size_bytes)} · {timestamp(trace.modified_at)}</div>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No traces yet. Run a transfer with tracing enabled.</Empty>
          )}
          <p className="mt-4 text-xs text-muted">
            The writer caps a trace file at 200,000 events and flushes every 256 events.
          </p>
        </Panel>

        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label="Events loaded" value={events.length} hint="Latest 500 from file" />
            <Stat label="Numeric mirrors" value={numericMirrors} hint="Fields ending in _num" />
            <Stat label="Read status" value={truncated ? "tail only" : "complete"} hint="Reader uses bounded tail" />
          </div>

          <Panel title="Event distribution">
            {counts.length ? (
              <div className="h-64 w-full" aria-label="Trace event counts">
                <ResponsiveContainer>
                  <BarChart data={counts} margin={{ top: 8, right: 12, bottom: 8, left: 0 }}>
                    <CartesianGrid stroke="#e7e6e9" vertical={false} />
                    <XAxis dataKey="name" tick={{ fill: "#4b4a4d", fontSize: 11 }} />
                    <YAxis tick={{ fill: "#4b4a4d", fontSize: 11 }} />
                    <Tooltip contentStyle={{ border: "1px solid #d9d8dc", borderRadius: 10 }} />
                    <Bar dataKey="count" name="events" fill="#141314" isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <Empty>Select a trace with events.</Empty>
            )}
          </Panel>

          <Panel title="Raw events" actions={
            <input className="input max-w-56" type="search" value={filter}
              onChange={(event) => setFilter(event.target.value)} placeholder="Filter JSON…" aria-label="Filter trace events" />
          }>
            {visible.length ? (
              <div className="max-h-[32rem] space-y-2 overflow-auto">
                {visible.slice(-120).reverse().map((event, index) => (
                  <details key={index} className="rounded-lg border border-line bg-[#fbfbfc] p-3">
                    <summary className="cursor-pointer text-sm">
                      <Badge>{text(event.event, "unknown")}</Badge>{" "}
                      <span className="ml-2 font-mono text-xs text-muted">{text(event.packet_number_num) || text(event.packet_number, "")}</span>
                    </summary>
                    <pre className="mt-3 overflow-x-auto text-xs leading-relaxed">{JSON.stringify(event, null, 2)}</pre>
                  </details>
                ))}
              </div>
            ) : (
              <Empty>No events match this filter.</Empty>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
