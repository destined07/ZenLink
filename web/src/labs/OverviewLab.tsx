import { useEffect, useState } from "react";
import { api, text } from "../lib/api";
import type { Json } from "../lib/types";
import { Empty, Panel, SectionHeading, Stat } from "../components/ui";

const LABS = [
  { title: "Transfer console", description: "Real uploads, C++ processes, live NDJSON progress, chunk maps, cancellation and SHA-256 verification." },
  { title: "Benchmark workbench", description: "Fixed live runs plus the committed CSV snapshot with source hash, errors and timeouts left visible." },
  { title: "Trace explorer", description: "Packet and transport events with dual string/numeric fields and bounded reader." },
  { title: "Packet anatomy", description: "Protocol-derived visual model of headers, ACK ranges, payload and CRC32." },
];

export function OverviewLab() {
  const [health, setHealth] = useState<Json | null>(null);
  const [error, setError] = useState("");
  const [counts, setCounts] = useState({ transfers: 0, benchmarks: 0, traces: 0 });

  useEffect(() => {
    Promise.all([api.health(), api.transfers(), api.benchmarks(), api.traces()])
      .then(([status, transfers, benchmarks, traces]) => {
        setHealth(status);
        setCounts({ transfers: transfers.length, benchmarks: benchmarks.length, traces: traces.length });
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)));
  }, []);

  return (
    <div>
      <SectionHeading eyebrow="Systems engineering" title="Legacy overview lab">
        A local, evidence-first interface over the real C++ transport engine. Every
        chart, table and status below comes from the API or the generated artifacts;
        there is no demo data source.
      </SectionHeading>

      {error && (
        <div role="alert" className="mb-5 rounded-lg border border-[#d93025] bg-[#fff5f4] p-3 text-sm text-[#8c1d18]">
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="API" value={text(health?.status, "unavailable")} hint={api.hasToken() ? "Token injected locally" : "Token missing from page"} />
        <Stat label="Transfers" value={counts.transfers} hint="This API process" />
        <Stat label="Benchmark jobs" value={counts.benchmarks} hint="This API process" />
        <Stat label="Trace files" value={counts.traces} hint="Local runtime directory" />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Panel title="Engineering labs" subtitle="Choose a lab from the navigation to inspect live behavior.">
          <div className="space-y-3">
            {LABS.map((lab, index) => (
              <div key={lab.title} className="flex gap-4 rounded-xl border border-line p-4">
                <div className="font-display text-2xl font-semibold text-muted">0{index + 1}</div>
                <div>
                  <h3 className="font-semibold">{lab.title}</h3>
                  <p className="mt-1 text-sm text-muted">{lab.description}</p>
                </div>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Architecture" subtitle="The browser never reimplements the transport.">
          <ol className="space-y-3 text-sm">
            <li className="rounded-xl border border-line p-4"><strong>React · TypeScript</strong><div className="text-muted">Accessible labs, charts and event views.</div></li>
            <li className="rounded-xl border border-line p-4"><strong>FastAPI · SSE</strong><div className="text-muted">Local process supervision, uploads, tokens and event proxy.</div></li>
            <li className="rounded-xl border border-line p-4"><strong>C++17 engine</strong><div className="text-muted">UDP transport, selective ACK, congestion control, resume, trace and NDJSON telemetry.</div></li>
          </ol>
          {!api.hasToken() && (
            <div className="mt-4"><Empty>Serve the built app from the API so the launch token is injected automatically.</Empty></div>
          )}
        </Panel>
      </div>
    </div>
  );
}
