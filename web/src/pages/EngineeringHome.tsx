import { AppShell } from "../components/layout";
import { ActivityIcon, ArrowRightIcon, BeakerIcon, FileIcon, ShieldIcon } from "../components/icons";
import { EngineeringSetup } from "../components/EngineeringSetup";
import { LiveTransferWorkspace } from "../components/LiveTransferWorkspace";
import { QuickTransfer } from "../components/QuickTransfer";
import type { Route } from "../lib/router";

const TOOLS = [
  { href: "#/engineering/benchmarks", title: "Benchmark Lab", text: "Fixed live runs and the committed CSV snapshot, with errors and timeouts preserved.", icon: ActivityIcon },
  { href: "#/engineering/traces", title: "Trace Explorer", text: "Actual event timelines from the C++ logger with numeric mirrors and bounded reading.", icon: FileIcon },
  { href: "#/engineering/protocol", title: "Protocol Explorer", text: "Wire layout, packet types, state machine, mechanisms and documented limits.", icon: ShieldIcon },
];

export function EngineeringHome({ route }: { route: Route }) {
  return (
    <AppShell route={route} title="Engineering workspace">
      <div className="mb-8">
        <p className="max-w-2xl text-secondary">
          Your files keep moving. Even when your network doesn&apos;t. This workspace watches the same C++ engine doing the moving: live progress, acknowledgement state, recovery counters, chunk maps and integrity results from real events only.
        </p>
      </div>

      <div className="mt-8">
        <QuickTransfer />
      </div>

      <LiveTransferWorkspace />

      <section className="mt-12" aria-labelledby="engineering-tools-heading">
        <div className="mb-5">
          <div className="eyebrow text-accent">Inspection tools</div>
          <h2 id="engineering-tools-heading" className="mt-2 font-display text-2xl font-semibold tracking-tight">
            Measurement and protocol reference
          </h2>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {TOOLS.map((tool) => (
            <a key={tool.title} href={tool.href} className="group rounded-panel border border-line bg-white p-6 transition-colors hover:border-accent/40">
              <tool.icon className="h-6 w-6 text-accent" />
              <h3 className="mt-4 font-display text-lg font-semibold">{tool.title}</h3>
              <p className="mt-2 text-sm text-secondary">{tool.text}</p>
              <span className="mt-5 inline-flex items-center gap-1 text-sm text-accent">
                Open <ArrowRightIcon className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </span>
            </a>
          ))}
        </div>
      </section>

      <section className="mt-6 rounded-panel border border-line bg-surface p-6">
        <div className="flex items-center gap-2"><BeakerIcon className="h-5 w-5 text-accent" /><h2 className="font-display font-semibold">Truthfulness rules</h2></div>
        <p className="mt-3 text-sm leading-relaxed text-secondary">
          Live results are labelled separately from committed artifacts. Missing measurements, skipped macOS TCP-impaired rows and 120-second mixed-scenario timeouts remain visible as errors or absences; they are never converted into zeros. Transfer panels appear only when the engine reports the field they display.
        </p>
        <a href="#/" className="mt-5 inline-flex items-center gap-1 text-sm text-accent">Return to website <ArrowRightIcon className="h-4 w-4" /></a>
      </section>

      <EngineeringSetup />
    </AppShell>
  );
}
