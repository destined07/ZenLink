/**
 * FlowDiagram — the "how a flaky transfer actually works" explainer, in the
 * spirit of trydrawr.com's flow map: fixed canvas coordinates, SVG wires with
 * travelling dots, and calm cards. Every number is illustrative of the real
 * protocol: 64 KiB chunks, selective ACK ranges, fresh packet numbers on
 * retransmit, a .part sidecar, and SHA-256 verification.
 *
 * Desktop: 1000×440 wire map. Mobile: the same six moments as a stacked list.
 * All motion is CSS/SMIL and disappears under prefers-reduced-motion.
 */
import { FileIcon, NetworkIcon, ShieldIcon, ActivityIcon } from "../icons";

interface Node {
  id: string;
  step: string;
  title: string;
  body: string;
  x: number;
  y: number;
  tone: "ink" | "wire" | "green";
  icon: typeof FileIcon;
}

const W = 1000;
const H = 460;
const CARD_W = 244;
const CARD_H = 88;
const Y_TOP = 52;
const Y_BOT = 300;

const NODES: Node[] = [
  {
    id: "file",
    step: "01 · sender",
    title: "Your file",
    body: "40 MB on disk, hashed once.",
    x: 0,
    y: Y_TOP,
    tone: "ink",
    icon: FileIcon,
  },
  {
    id: "chunks",
    step: "02 · packets",
    title: "64 KiB chunks",
    body: "640 numbered packets, 1,200 B MTU.",
    x: 378,
    y: Y_TOP,
    tone: "wire",
    icon: NetworkIcon,
  },
  {
    id: "receiver",
    step: "03 · receiver",
    title: ".part + bitmap",
    body: "Chunks land in order, on disk.",
    x: 756,
    y: Y_TOP,
    tone: "ink",
    icon: ActivityIcon,
  },
  {
    id: "sack",
    step: "04 · return path",
    title: "Selective ACK",
    body: "ACK 1–118, gap at 119.",
    x: 756,
    y: Y_BOT,
    tone: "green",
    icon: ActivityIcon,
  },
  {
    id: "resend",
    step: "05 · repair",
    title: "Only chunk 119",
    body: "Fresh packet number, rest untouched.",
    x: 378,
    y: Y_BOT,
    tone: "wire",
    icon: NetworkIcon,
  },
  {
    id: "verify",
    step: "06 · proof",
    title: "SHA-256 match",
    body: "Source digest equals received digest.",
    x: 0,
    y: Y_BOT,
    tone: "green",
    icon: ShieldIcon,
  },
];

const TONE_TEXT: Record<Node["tone"], string> = {
  ink: "text-ink",
  wire: "text-accent",
  green: "text-[#1f8a4c]",
};

const TONE_BG: Record<Node["tone"], string> = {
  ink: "bg-ink/5",
  wire: "bg-accent/10",
  green: "bg-[#2fb36b]/15",
};

// percent helpers anchored to the 1000×440 frame
const pctX = (x: number) => `${(x / W) * 100}%`;
const pctY = (y: number) => `${(y / H) * 100}%`;

interface Wire {
  id: string;
  d: string;
  dot: string;
  begin: string;
  dur: string;
  width?: number;
  lost?: boolean;
  dashed?: boolean;
}

const WIRES: Wire[] = [
  { id: "file-chunks", d: "M 244 96 H 378", dot: "#0e7490", begin: "0s", dur: "3.2s" },
  { id: "chunks-recv", d: "M 622 96 H 756", dot: "#2fb36b", begin: "-0.4s", dur: "3.2s" },
  { id: "lost", d: "M 622 118 H 704", dot: "#d9573f", begin: "0.4s", dur: "2.4s", lost: true },
  { id: "recv-sack", d: "M 878 140 V 300", dot: "#1f8a4c", begin: "-1.1s", dur: "3.0s" },
  { id: "sack-resend", d: "M 756 344 H 622", dot: "#0e7490", begin: "-0.5s", dur: "3.0s", dashed: true },
  { id: "resend-chunks", d: "M 500 300 V 140", dot: "#0e7490", begin: "-0.2s", dur: "2.8s" },
  { id: "proof", d: "M 878 388 V 428 H 122 V 388", dot: "#2fb36b", begin: "-0.8s", dur: "4.2s" },
];

function Card({ node, compact = false }: { node: Node; compact?: boolean }) {
  const Icon = node.icon;
  if (compact) {
    return (
      <li className="flow-card relative rounded-2xl border border-line bg-white p-4 shadow-[0_10px_24px_-22px_rgba(26,26,26,.35)]">
        <div className="flex items-start gap-3">
          <span className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${TONE_BG[node.tone]} ${TONE_TEXT[node.tone]}`}>
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-muted">{node.step}</p>
            <p className="mt-1 text-[14.5px] font-semibold leading-tight tracking-[-0.02em] text-ink">{node.title}</p>
            <p className="mt-1 text-[12.5px] leading-snug text-secondary">{node.body}</p>
          </div>
        </div>
      </li>
    );
  }
  return (
    <div
      className="flow-card absolute z-10 flex flex-col justify-center rounded-[18px] border border-line/90 bg-white/92 p-3.5 backdrop-blur-sm"
      style={{
        left: pctX(node.x),
        top: pctY(node.y),
        width: `${(CARD_W / W) * 100}%`,
        height: `${(CARD_H / H) * 100}%`,
        boxShadow: "0 16px 34px -26px rgba(26,26,26,.45), inset 0 1px 0 #fff",
      }}
    >
      <div className="flex items-center gap-2">
        <span className={`inline-flex h-6 w-6 items-center justify-center rounded-md ${TONE_BG[node.tone]} ${TONE_TEXT[node.tone]}`}>
          <Icon className="h-3.5 w-3.5" />
        </span>
        <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted">{node.step}</p>
      </div>
      <p className="mt-2 text-[14.5px] font-semibold leading-tight tracking-[-0.025em] text-ink">{node.title}</p>
      <p className="mt-0.5 text-[11.5px] leading-snug text-secondary">{node.body}</p>
    </div>
  );
}

export function FlowDiagram() {
  return (
    <figure className="not-prose m-0">
      {/* Desktop wire map */}
      <div className="hidden lg:block">
        <div
          className="relative mx-auto w-full max-w-[1000px]"
          style={{ aspectRatio: `${W} / ${H}` }}
        >
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="absolute inset-0 h-full w-full overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <marker id="flow-arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 1 1 L 8 5 L 1 9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </marker>
            </defs>

            {WIRES.map((wire) => (
              <g key={wire.id} className={wire.lost ? "text-[#d9573f]" : "text-line"}>
                <path
                  d={wire.d}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={wire.lost ? 1.4 : 1.5}
                  strokeDasharray={wire.lost ? "3 6" : wire.dashed ? "4 7" : undefined}
                  strokeLinecap="round"
                  markerEnd={wire.lost ? undefined : "url(#flow-arrow)"}
                />
                {!wire.lost && (
                  <path
                    d={wire.d}
                    className="flow-wire-live"
                    style={{ animationDelay: wire.begin, strokeWidth: wire.dashed ? 1.8 : 1.4, opacity: 0.5 }}
                  />
                )}
                <circle
                  r={wire.lost ? 4 : 4.5}
                  fill={wire.dot}
                  className={wire.lost ? "" : "flow-dot"}
                >
                  <animateMotion
                    dur={wire.dur}
                    begin={wire.begin}
                    repeatCount="indefinite"
                    path={wire.d}
                    calcMode="spline"
                    keyTimes="0;1"
                    keySplines=".45 .05 .55 .95"
                  />
                  {wire.lost && (
                    <animate
                      attributeName="opacity"
                      values="0;1;1;0;0"
                      keyTimes="0;0.15;0.7;0.9;1"
                      dur={wire.dur}
                      begin={wire.begin}
                      repeatCount="indefinite"
                    />
                  )}
                </circle>
              </g>
            ))}

            {/* the lost packet drop point */}
            <g aria-hidden="true">
              <circle cx={708} cy={118} r={9} fill="none" stroke="#d9573f" strokeWidth="1.2" opacity="0.35">
                <animate attributeName="r" values="5;15;5" dur="2.4s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.5;0;0.5" dur="2.4s" repeatCount="indefinite" />
              </circle>
              <circle cx={708} cy={118} r={3} fill="#d9573f" />
            </g>

            {/* small inline captions on the map */}
            <text x={499} y={32} textAnchor="middle" className="fill-[#8a8883] font-mono" style={{ fontSize: 9.5, letterSpacing: "0.16em" }}>
              FORWARD PATH
            </text>
            <text x={689} y={286} textAnchor="middle" className="fill-[#8a8883] font-mono" style={{ fontSize: 9, letterSpacing: "0.14em" }}>
              REPAIR PATH
            </text>
            <text x={689} y={160} textAnchor="middle" className="fill-[#b54a35] font-mono" style={{ fontSize: 9.5, letterSpacing: "0.06em" }}>
              chunk 119 lost
            </text>
            <text x={499} y={448} textAnchor="middle" className="fill-[#8a8883] font-mono" style={{ fontSize: 9, letterSpacing: "0.14em" }}>
              SHA-256 PROOF · SOURCE DIGEST MATCHES RECEIVED DIGEST
            </text>
          </svg>

          {NODES.map((node) => (
            <Card key={node.id} node={node} />
          ))}
        </div>
      </div>

      {/* Mobile / tablet stack */}
      <ol className="relative grid gap-3 pl-5 lg:hidden">
        <span
          aria-hidden="true"
          className="absolute bottom-4 left-[7px] top-4 w-px bg-gradient-to-b from-accent/40 via-line to-[#2fb36b]/50"
        />
        {NODES.map((node) => (
          <div key={node.id} className="relative">
            <span
              aria-hidden="true"
              className={`absolute -left-5 top-6 h-[9px] w-[9px] rounded-full ring-4 ring-[#fafaf8] ${
                node.tone === "green" ? "bg-[#2fb36b]" : node.tone === "wire" ? "bg-accent" : "bg-ink"
              }`}
            />
            <Card node={node} compact />
          </div>
        ))}
      </ol>

      <figcaption className="sr-only">
        How ZenLink moves a 40 megabyte file across a lossy link: the file is split into 64 KiB
        chunks, sent as packets, stored in a .part file with a chunk bitmap, acknowledged with
        selective ACK ranges, only the missing chunk is retransmitted with a fresh packet number,
        and the finished file is verified with SHA-256.
      </figcaption>
    </figure>
  );
}
