import { AppShell } from "../components/layout";
import { ActivityIcon, ArrowRightIcon, BeakerIcon, FileIcon, ShieldIcon } from "../components/icons";
import { EngineeringSetup } from "../components/EngineeringSetup";
import { LiveTransferWorkspace } from "../components/LiveTransferWorkspace";
import { QuickTransfer } from "../components/QuickTransfer";
import { FlowDiagram } from "../components/marketing/FlowDiagram";
import { GlassPlaqueButton } from "../components/GlassPlaqueButton";
import { CrayonArrow } from "../components/CrayonArrow";
import { navigate, type Route } from "../lib/router";

const TOOLS = [
  { href: "#/engineering/benchmarks", title: "Benchmark Lab", text: "Fixed live runs and the committed CSV snapshot, with errors and timeouts preserved.", icon: ActivityIcon },
  { href: "#/engineering/traces", title: "Trace Explorer", text: "Actual event timelines from the C++ logger with numeric mirrors and bounded reading.", icon: FileIcon },
  { href: "#/engineering/protocol", title: "Protocol Explorer", text: "Wire layout, packet types, state machine, mechanisms and documented limits.", icon: ShieldIcon },
];

export function EngineeringHome({ route }: { route: Route }) {
  return (
    <AppShell route={route} title="Engineering workspace">
      <section className="relative overflow-hidden rounded-[26px] border border-line bg-white p-5 sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(50% 70% at 92% 0%, rgba(125,232,248,0.34), transparent 70%)," +
              "radial-gradient(40% 60% at 4% 100%, rgba(56,189,214,0.22), transparent 72%)",
          }}
        />
        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-[58ch]">
            <p className="eyebrow">The bench</p>
            <h2 className="mt-3 text-[clamp(1.55rem,3vw,2.05rem)] font-semibold leading-[1.12] tracking-[-0.035em] text-ink">
              Watch the C++ engine move a real file.
            </h2>
            <p className="mt-3 text-[14.5px] leading-relaxed text-secondary">
              Live progress, acknowledgement state, recovery counters, chunk maps and integrity
              results come straight from the running sender and receiver. Nothing on this page is
              simulated, and no number is filled in when the engine has not reported it.
            </p>
          </div>
          <div className="relative flex shrink-0 flex-col items-center pb-8 sm:self-center">
            <CrayonArrow direction="down" className="crayon-nudge h-20 w-28 sm:hidden" />
            <div className="relative flex items-center">
              <span className="pointer-events-none absolute right-full top-1/2 mr-1 hidden h-[70px] w-28 -translate-y-1/2 sm:block">
                <CrayonArrow className="crayon-nudge h-full w-full" />
              </span>
              <GlassPlaqueButton
                onClick={() => navigate("/setup")}
                firstLine="Set it locally"
                secondLine="Open setup guide"
                hintIdle="Hover for setup guide"
                hintHover="Click to open setup"
                ariaLabel="Set it locally — open the setup guide"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="mt-5 rounded-[26px] border border-line bg-white p-5 sm:p-8" aria-labelledby="drop-explainer-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">How a drop is repaired</p>
            <h2 id="drop-explainer-heading" className="mt-2 text-[clamp(1.25rem,2.4vw,1.6rem)] font-semibold tracking-[-0.03em] text-ink">
              One missing chunk, one resend.
            </h2>
          </div>
          <p className="max-w-[46ch] text-[13px] leading-relaxed text-secondary">
            The same six moments the transport runs through on every transfer, drawn as a flow map.
          </p>
        </div>
        <div className="mt-6">
          <FlowDiagram />
        </div>
      </section>

      <div className="mt-5">
        <QuickTransfer />
      </div>

      <LiveTransferWorkspace />

      <section className="mt-12" aria-labelledby="engineering-tools-heading">
        <div className="mb-5">
          <p className="eyebrow text-accent">Inspection tools</p>
          <h2 id="engineering-tools-heading" className="mt-2 text-[clamp(1.25rem,2.4vw,1.6rem)] font-semibold tracking-[-0.03em] text-ink">
            Measurement and protocol reference
          </h2>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {TOOLS.map((tool) => (
            <a
              key={tool.title}
              href={tool.href}
              className="group rounded-2xl border border-line bg-white p-5 transition-[border-color,transform,box-shadow] duration-300 ease-hop hover:-translate-y-0.5 hover:border-accent/30 hover:shadow-[0_20px_40px_-30px_rgba(14,116,144,.45)]"
            >
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-accent/8 text-accent">
                <tool.icon className="h-[18px] w-[18px]" />
              </span>
              <h3 className="mt-4 text-[16px] font-semibold tracking-[-0.02em] text-ink">{tool.title}</h3>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-secondary">{tool.text}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-[13.5px] font-medium text-accent">
                Open <ArrowRightIcon className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
              </span>
            </a>
          ))}
        </div>
      </section>

      <section className="mt-5 rounded-2xl border border-line bg-white p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <BeakerIcon className="h-4 w-4 text-accent" />
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">Truthfulness rules</h2>
        </div>
        <p className="mt-2.5 max-w-[86ch] text-[13.5px] leading-relaxed text-secondary">
          Live results are labelled separately from committed artifacts. Missing measurements,
          skipped macOS TCP-impaired rows and 120-second mixed-scenario timeouts remain visible
          as errors or absences; they are never converted into zeros. Transfer panels appear only
          when the engine reports the field they display.
        </p>
        <a href="#/" className="mt-4 inline-flex items-center gap-1 text-[13.5px] font-medium text-accent">
          Return to website <ArrowRightIcon className="h-4 w-3.5" />
        </a>
      </section>

      <EngineeringSetup />
    </AppShell>
  );
}
