import React from "react";
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, clamp01, easeInOut, easeOut, lerp, tw } from "../theme";
import { DarkStage, Icon } from "../components/Stage";
import { Eyebrow, MaskText } from "../components/Kinetic";
import { Grain } from "../components/Grain";
import { LogoTile } from "../components/Logo";

const W = 920;
const H = 716;
const SX = 34;
const RX = 760;
const NODE_W = 126;
const NODE_H = 128;
const LANE = [296, 358, 420];
const WIRE_X1 = SX + NODE_W;
const WIRE_X2 = RX;

const MECHS = [
  { n: "01", title: "Selective ACK", body: "Per-range acknowledgement. Only the missing chunks are resent." },
  { n: "02", title: "RTT estimation", body: "Round-trip time is measured every round, not assumed once." },
  { n: "03", title: "New Reno", body: "Congestion control driven by real loss detection." },
];

const Packet: React.FC<{
  x: number;
  y: number;
  w?: number;
  h?: number;
  color?: string;
  opacity?: number;
  rotate?: number;
  glow?: boolean;
}> = ({ x, y, w = 26, h = 14, color = C.cyan, opacity = 1, rotate = 0, glow = false }) => (
  <div
    style={{
      position: "absolute",
      left: x - w / 2,
      top: y - h / 2,
      width: w,
      height: h,
      borderRadius: 4,
      background: color,
      opacity,
      transform: `rotate(${rotate}deg)`,
      boxShadow: glow ? `0 0 22px 4px ${color}99` : `0 0 10px ${color}44`,
    }}
  />
);

/** Scene 08 — dark, high-contrast feature showcase of selective recovery. */
export const DarkShowcaseScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const panel = spring({ frame: frame - 4, fps, config: { damping: 20, mass: 0.9, stiffness: 95 } });
  const exit = tw(frame, 164, 180, 0, 1, easeInOut);

  // story beats in local frames
  const storyLaunch = 22; // packet leaves the sender
  const storyDrop = 52; // packet dies mid-wire
  const sackIn = 80; // ack returns to sender
  const resend = 112; // retransmit leaves
  const arrive = 146; // retransmit lands

  const storyX = frame < storyDrop ? lerp(WIRE_X1, 470, clamp01((frame - storyLaunch) / (storyDrop - storyLaunch))) : 470;
  const dropT = clamp01((frame - storyDrop) / 22);
  const storyY = frame < storyDrop ? LANE[1] : LANE[1] + dropT * 140;
  const storyColor = frame < storyDrop ? C.cyan : dropT < 0.5 ? C.loss : C.loss;
  const storyOpacity = frame < storyDrop ? 1 : Math.max(0, 1 - dropT);

  const sack = clamp01((frame - sackIn) / 32);
  const sackX = lerp(WIRE_X2, WIRE_X1, easeInOut(sack));
  const sackOn = frame >= sackIn && frame < sackIn + 36;

  const resendT = clamp01((frame - resend) / (arrive - resend));
  const resendX = lerp(WIRE_X1, WIRE_X2, easeInOut(resendT));
  const resendOn = frame >= resend;
  const verified = frame >= arrive;
  const verifiedIn = tw(frame, arrive, arrive + 16, 0, 1, easeOut);
  const gapPulse = frame >= storyDrop ? 0.5 + 0.5 * Math.sin((frame - storyDrop) / 6) : 0;

  // background stream on outer lanes
  const stream = (laneIdx: number, phase: number, speed: number) => {
    const t = (((frame * speed + phase) % 1) + 1) % 1;
    return lerp(WIRE_X1 + 20, WIRE_X2 - 20, t);
  };

  const elapsed = (() => {
    if (frame < storyLaunch) return "0.0 s";
    if (frame < arrive) return `${(0.1 + ((frame - storyLaunch) / (arrive - storyLaunch)) * 2.1).toFixed(1)} s`;
    return "2.4 s";
  })();

  return (
    <AbsoluteFill style={{ opacity: 1 - exit }}>
      <DarkStage glow={1.1} grid={0.45}>
        <AbsoluteFill style={{ transform: `translateY(${exit * -26}px)` }}>
          {/* left copy */}
          <div style={{ position: "absolute", left: 104, top: 96, width: 740 }}>
            <Eyebrow color="rgba(201,244,250,0.82)" dot={C.cyan}>
              Recovery, at the wire level
            </Eyebrow>
            <div
              style={{
                marginTop: 28,
                fontFamily: '"Geist", sans-serif',
                fontSize: 96,
                fontWeight: 630,
                lineHeight: 0.98,
                letterSpacing: "-0.05em",
                color: C.cream,
              }}
            >
              <div>
                <MaskText text="Packet lost." delay={4} stagger={4} />
              </div>
              <div>
                <MaskText text="Only" delay={16} stagger={4} />{" "}
                <span style={{ display: "inline-block", overflow: "hidden", paddingBottom: 14, marginBottom: -14, verticalAlign: "bottom" }}>
                  <span
                    style={{
                      display: "inline-block",
                      transform: `translateY(${(1 - tw(frame, 22, 48, 0, 1, easeOut)) * 112}%)`,
                      fontFamily: '"Playfair Display", serif',
                      fontStyle: "italic",
                      fontWeight: 500,
                      color: C.cyan,
                    }}
                  >
                    the gap
                  </span>
                </span>
              </div>
              <div>
                <MaskText text="goes again." delay={30} stagger={4} />
              </div>
            </div>

            <div style={{ marginTop: 52, display: "flex", flexDirection: "column", gap: 0 }}>
              {MECHS.map((m, i) => {
                const p = spring({ frame: frame - 44 - i * 12, fps, config: { damping: 20, mass: 0.7, stiffness: 110 } });
                return (
                  <div
                    key={m.n}
                    style={{
                      display: "flex",
                      gap: 22,
                      padding: "20px 0",
                      borderTop: "1px solid rgba(244,241,234,0.12)",
                      opacity: clamp01(p * 1.5),
                      transform: `translateX(${(1 - p) * -28}px)`,
                    }}
                  >
                    <span style={{ fontFamily: '"Geist Mono", monospace', fontSize: 15, color: C.cyan, paddingTop: 5, width: 30 }}>{m.n}</span>
                    <div>
                      <div style={{ fontFamily: '"Geist", sans-serif', fontSize: 26, fontWeight: 580, letterSpacing: "-0.025em", color: C.cream }}>
                        {m.title}
                      </div>
                      <div style={{ marginTop: 3, fontFamily: '"Geist", sans-serif', fontSize: 19, lineHeight: 1.4, color: "rgba(244,241,234,0.6)" }}>
                        {m.body}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* right visual panel */}
          <div
            style={{
              position: "absolute",
              left: 900,
              top: 158,
              width: W,
              height: H,
              borderRadius: 34,
              background: "linear-gradient(165deg, rgba(20,31,36,0.96) 0%, rgba(10,16,19,0.98) 100%)",
              border: "1px solid rgba(125,223,240,0.20)",
              boxShadow: `0 50px 120px rgba(0,0,0,0.55), 0 0 80px rgba(8,145,178,${0.12 + verifiedIn * 0.14}), inset 0 1px 0 rgba(255,255,255,0.06)`,
              overflow: "hidden",
              transform: `translateY(${(1 - panel) * 80}px) scale(${0.95 + panel * 0.05})`,
              opacity: clamp01(panel * 2),
            }}
          >
            {/* panel header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "24px 28px 0" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ width: 8, height: 8, borderRadius: 99, background: verified ? C.ok : frame >= storyDrop && frame < arrive ? C.loss : C.cyan, boxShadow: `0 0 14px ${verified ? C.ok : C.loss}` }} />
                <span style={{ fontFamily: '"Geist Mono", monospace', fontSize: 13, letterSpacing: "0.2em", color: "rgba(244,241,234,0.72)" }}>
                  ONE DROPPED PACKET · LIVE TRACE
                </span>
              </div>
              <span style={{ fontFamily: '"Geist Mono", monospace', fontSize: 14, color: "rgba(201,244,250,0.8)", fontVariantNumeric: "tabular-nums" }}>
                t {elapsed}
              </span>
            </div>

            {/* lanes */}
            <div style={{ position: "absolute", left: 0, top: 78, width: W, height: 470 }}>
              {LANE.map((y, i) => (
                <div
                  key={y}
                  style={{
                    position: "absolute",
                    left: WIRE_X1,
                    width: WIRE_X2 - WIRE_X1,
                    top: y,
                    height: 1,
                    background:
                      i === 1
                        ? "linear-gradient(90deg, rgba(125,223,240,0.35), rgba(125,223,240,0.14))"
                        : "rgba(125,223,240,0.14)",
                  }}
                />
              ))}

              {/* ambient packets on lanes 0 and 2 */}
              {[0, 2].flatMap((lane) =>
                [0, 1, 2].map((k) => {
                  const x = stream(lane, k / 3 + lane * 0.17, lane === 0 ? 0.0085 : 0.0072);
                  const fade = Math.min(1, Math.min(x - WIRE_X1, WIRE_X2 - x) / 58);
                  return <Packet key={`${lane}-${k}`} x={x} y={LANE[lane]} opacity={0.32 * fade} color={lane === 0 ? C.cyanSoft : "rgba(244,241,234,0.6)"} w={20} h={10} />;
                }),
              )}

              {/* the lost packet */}
              {frame >= storyLaunch && frame < storyDrop + 24 && (
                <Packet x={storyX} y={storyY} color={storyColor} opacity={storyOpacity} rotate={dropT * 120} glow />
              )}
              {frame >= storyDrop && frame < arrive && (
                <>
                  <div
                    style={{
                      position: "absolute",
                      left: 470 - 22,
                      top: LANE[1] - 22,
                      width: 44,
                      height: 44,
                      borderRadius: 99,
                      border: `1.5px dashed rgba(217,87,63,${0.35 + gapPulse * 0.5})`,
                      opacity: 1 - sack * 0.4,
                    }}
                  />
                  <div
                    style={{
                      position: "absolute",
                      left: 470 - 84,
                      top: LANE[1] + 34,
                      width: 148,
                      textAlign: "center",
                      fontFamily: '"Geist Mono", monospace',
                      fontSize: 12.5,
                      letterSpacing: "0.12em",
                      color: "#ff9a86",
                      opacity: tw(frame, storyDrop + 2, storyDrop + 14, 0, 1, easeOut),
                    }}
                  >
                    PACKET 0x1F LOST
                  </div>
                </>
              )}

              {/* selective ACK returning along lane 2 */}
              {sackOn && (
                <>
                  <Packet x={sackX} y={LANE[2]} w={34} h={16} color={C.cream} glow />
                  <div
                    style={{
                      position: "absolute",
                      left: Math.min(WIRE_X1, sackX),
                      top: LANE[2] + 22,
                      fontFamily: '"Geist Mono", monospace',
                      fontSize: 12.5,
                      letterSpacing: "0.1em",
                      color: "rgba(244,241,234,0.78)",
                      opacity: Math.sin(sack * Math.PI),
                      whiteSpace: "nowrap",
                    }}
                  >
                    ← SELECTIVE ACK · GAP 0x1F
                  </div>
                </>
              )}

              {/* retransmitted packet */}
              {resendOn && (
                <Packet
                  x={resendX}
                  y={LANE[1]}
                  w={30}
                  h={16}
                  color={verified ? C.ok : C.cyan}
                  glow
                  opacity={1}
                />
              )}

              {/* sender + receiver nodes */}
              <div
                style={{
                  position: "absolute",
                  left: SX,
                  top: LANE[1] - NODE_H / 2,
                  width: NODE_W,
                  height: NODE_H,
                  borderRadius: 24,
                  background: "rgba(244,241,234,0.05)",
                  border: "1px solid rgba(125,223,240,0.28)",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                }}
              >
                <LogoTile size={46} tone="dark" />
                <span style={{ fontFamily: '"Geist Mono", monospace', fontSize: 11.5, letterSpacing: "0.14em", color: "rgba(201,244,250,0.82)" }}>SENDER</span>
              </div>
              <div
                style={{
                  position: "absolute",
                  left: RX,
                  top: LANE[1] - NODE_H / 2,
                  width: NODE_W,
                  height: NODE_H,
                  borderRadius: 24,
                  background: verified ? "rgba(47,179,107,0.14)" : "rgba(244,241,234,0.05)",
                  border: `1px solid ${verified ? "rgba(47,179,107,0.6)" : "rgba(125,223,240,0.28)"}`,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  boxShadow: verified ? "0 0 40px rgba(47,179,107,0.25)" : "none",
                }}
              >
                <div
                  style={{
                    width: 46,
                    height: 46,
                    borderRadius: 14,
                    background: verified ? "rgba(47,179,107,0.9)" : "rgba(125,223,240,0.12)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {verified ? (
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={C.dark} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  ) : (
                    <Icon name="shield" size={24} color={C.cyanSoft} />
                  )}
                </div>
                <span style={{ fontFamily: '"Geist Mono", monospace', fontSize: 11.5, letterSpacing: "0.14em", color: verified ? "#8fe8b5" : "rgba(201,244,250,0.82)" }}>
                  {verified ? "VERIFIED" : "RECEIVER"}
                </span>
              </div>

              {/* phase caption */}
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: 500,
                  textAlign: "center",
                  fontFamily: '"Geist Mono", monospace',
                  fontSize: 15,
                  letterSpacing: "0.14em",
                  color: "rgba(244,241,234,0.6)",
                }}
              >
                {frame < storyDrop
                  ? "STREAMING FRAMES · CRC CHECKED"
                  : frame < sackIn
                    ? "LOSS DETECTED AT RECEIVER"
                    : frame < resend
                      ? "SACK RETURNED TO SENDER"
                      : frame < arrive
                        ? "RESENDING ONLY THE MISSING CHUNK"
                        : "GAP FILLED · STREAM COMPLETE"}
              </div>
            </div>

            {/* bottom counters */}
            <div
              style={{
                position: "absolute",
                left: 28,
                right: 28,
                bottom: 26,
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                gap: 12,
              }}
            >
              {[
                ["LOSS EVENTS", frame >= storyDrop ? "1" : "0", frame >= storyDrop && frame < arrive],
                ["RETRANSMISSIONS", frame >= resend ? "1" : "0", false],
                ["PACKETS ACKED", verified ? "5,568 / 5,568" : frame >= storyLaunch ? "5,568 / 5,569" : "5,568 / 5,568", false],
              ].map(([k, v, hot]) => (
                <div key={k as string} style={{ padding: "14px 16px", borderRadius: 14, background: "rgba(244,241,234,0.04)", border: "1px solid rgba(244,241,234,0.09)" }}>
                  <div style={{ fontFamily: '"Geist Mono", monospace', fontSize: 11, letterSpacing: "0.13em", color: "rgba(244,241,234,0.48)" }}>{k}</div>
                  <div style={{ marginTop: 5, fontFamily: '"Geist Mono", monospace', fontSize: 20, fontWeight: 600, color: hot ? "#ff9a86" : "rgba(244,241,234,0.92)" }}>{v}</div>
                </div>
              ))}
            </div>
          </div>
        </AbsoluteFill>
        <Grain opacity={0.08} />
      </DarkStage>
    </AbsoluteFill>
  );
};
