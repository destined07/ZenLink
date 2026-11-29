import { useEffect, useMemo, useState } from "react";
import { api, text } from "../lib/api";
import type { ProtocolData } from "../lib/types";
import { Badge, Empty, ErrorBanner, Field, Panel, SectionHeading, Stat } from "../components/ui";

const REGIONS = [
  { name: "Fixed header", size: 40, tone: "bg-ink", description: "Magic, version, type, flags, session and ACK metadata." },
  { name: "ACK ranges", size: 24, tone: "bg-accent", description: "Up to 16 descending, non-overlapping 12-byte ranges." },
  { name: "Payload", size: 96, tone: "bg-[#8d8b90]", description: "Packet-type-specific bytes, including data chunk offsets." },
  { name: "CRC32", size: 4, tone: "bg-[#b8b7bb]", description: "Corruption check computed over every preceding byte." },
];

export function ProtocolLab() {
  const [data, setData] = useState<ProtocolData | null>(null);
  const [error, setError] = useState("");
  const [packetType, setPacketType] = useState(3);
  const [ackRanges, setAckRanges] = useState(2);
  const [payloadBytes, setPayloadBytes] = useState(96);
  const [selected, setSelected] = useState(0);

  useEffect(() => {
    void api.protocol()
      .then(setData)
      .catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)));
  }, []);

  const total = 40 + Math.max(0, Math.min(16, ackRanges)) * 12 + Math.max(0, Math.min(900, payloadBytes)) + 4;
  const type = useMemo(
    () => data?.packet.packet_types.find((item) => item.value === packetType),
    [data, packetType],
  );

  return (
    <div>
      <SectionHeading eyebrow="Protocol Explorer · Reference" title="Packet anatomy">
        A interactive model of the ZenLink version 1 wire format. The region sizes and
        field meanings come from the protocol specification served by the API; this
        visualizer does not generate or claim to capture packets.
      </SectionHeading>
      <ErrorBanner message={error} />

      {!data ? (
        <Empty>Loading protocol reference…</Empty>
      ) : (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label="Protocol version" value={data.version} hint={data.magic} />
            <Stat label="Fixed header" value="40 bytes" hint="Explicit big-endian serialization" />
            <Stat label="Modeled datagram" value={`${total} B`} hint="Illustrative selection only" />
          </div>

          <Panel title="Build a packet model" subtitle="Change the controls to see how the envelope size scales.">
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="Packet type">
                <select className="input" value={packetType} onChange={(event) => setPacketType(Number(event.target.value))}>
                  {data.packet.packet_types.map((item) => (
                    <option key={item.value} value={item.value}>{item.value} · {item.name}</option>
                  ))}
                </select>
              </Field>
              <Field label={`ACK ranges (${Math.max(0, Math.min(16, ackRanges))})`}>
                <input className="input" type="range" min={0} max={16} value={ackRanges}
                  onChange={(event) => setAckRanges(Number(event.target.value))} />
              </Field>
              <Field label={`Payload bytes (${Math.max(0, Math.min(900, payloadBytes))})`}>
                <input className="input" type="range" min={0} max={900} value={payloadBytes}
                  onChange={(event) => setPayloadBytes(Number(event.target.value))} />
              </Field>
            </div>
            <div className="mt-6 rounded-xl border border-line bg-[#fbfbfc] p-4">
              <div className="mb-3 flex flex-wrap gap-2 text-xs text-muted">
                {REGIONS.map((region, index) => (
                  <button key={region.name} type="button" onClick={() => setSelected(index)}
                    aria-pressed={selected === index}
                    className={`rounded-full border px-3 py-1 ${selected === index ? "border-ink bg-ink text-white" : "border-line bg-white text-ink"}`}>
                    {region.name}
                  </button>
                ))}
              </div>
              <div className="flex h-12 w-full overflow-hidden rounded-lg border border-line" role="img"
                aria-label={`Packet model: ${total} bytes total`}>
                {REGIONS.map((region, index) => {
                  const size = index === 1 ? Math.max(0, Math.min(16, ackRanges)) * 12
                    : index === 2 ? Math.max(0, Math.min(900, payloadBytes)) : region.size;
                  return (
                    <div key={region.name} className={`${region.tone} flex items-center justify-center overflow-hidden whitespace-nowrap text-[10px] font-semibold text-white`}
                      style={{ width: `${Math.max(2, (size / total) * 100)}%` }} title={`${region.name}: ${size} bytes`}>
                      {size >= 36 ? `${size} B` : ""}
                    </div>
                  );
                })}
              </div>
              <p className="mt-3 text-sm">
                <strong>{REGIONS[selected].name}:</strong> {REGIONS[selected].description}
              </p>
              {type && <p className="mt-2 text-sm text-muted">Selected type payload: {type.payload}.</p>}
            </div>
          </Panel>

          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title="Fixed header fields">
              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="table">
                  <thead><tr><th>Offset</th><th>Size</th><th>Field</th><th>Meaning</th></tr></thead>
                  <tbody>
                    {data.packet.header_fields.map((field) => (
                      <tr key={field.offset}>
                        <td className="tabular-nums">{field.offset}</td>
                        <td className="tabular-nums">{field.size}</td>
                        <td className="font-mono text-xs">{field.name}</td>
                        <td>{field.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-muted">{data.packet.integrity}</p>
            </Panel>

            <Panel title="State machine">
              <ol className="space-y-2">
                {data.state_machine.map((step, index) => (
                  <li key={index} className="flex items-start gap-3 rounded-lg border border-line p-3 text-sm">
                    <Badge>{step.from}</Badge>
                    <span className="text-muted">→ {step.to}</span>
                    <span className="ml-auto text-right text-xs text-muted">{step.trigger}</span>
                  </li>
                ))}
              </ol>
            </Panel>
          </div>

          <Panel title="Mechanisms and limits">
            <div className="grid gap-4 md:grid-cols-2">
              {data.mechanisms.map((mechanism) => (
                <div key={mechanism.name} className="rounded-xl border border-line p-4">
                  <h3 className="font-semibold">{mechanism.name}</h3>
                  <p className="mt-1 text-sm">{mechanism.summary}</p>
                  <p className="mt-2 text-xs text-muted">{mechanism.detail}</p>
                </div>
              ))}
            </div>
            <div className="mt-5 rounded-xl border border-[#e3b341] bg-[#fff8e6] p-4">
              <h3 className="font-semibold">Documented limitations</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[#5c4600]">
                {data.limitations.map((item) => <li key={item}>{text(item)}</li>)}
              </ul>
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
