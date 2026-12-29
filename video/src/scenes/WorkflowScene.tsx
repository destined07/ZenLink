import React from "react";
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, clamp01, easeInOut, easeOut, tw } from "../theme";
import { LightStage, Icon, Pill } from "../components/Stage";
import { Eyebrow, MaskText } from "../components/Kinetic";
import { Grain } from "../components/Grain";
import { Cursor } from "../components/Cursor";
import { LogoTile } from "../components/Logo";
import { NUMBERS as N } from "../data";

const CELLS = 64;
const CARD: React.CSSProperties = {
  background: "#ffffff",
  border: "1px solid #e9e8e4",
  borderRadius: 22,
  boxShadow: "0 20px 50px rgba(13,44,54,0.08), 0 2px 6px rgba(13,44,54,0.04)",
};

const STEPS = [
  { n: "01", label: "Pick a file" },
  { n: "02", label: "Send it" },
  { n: "03", label: "Watch it move" },
  { n: "04", label: "Verified" },
];

/** Scene 07 — the workflow as an interactive-looking transfer. Light. */
export const WorkflowScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const panelIn = spring({ frame: frame - 6, fps, config: { damping: 20, mass: 0.9, stiffness: 95 } });
  const exit = tw(frame, 222, 240, 0, 1, easeInOut);

  // click Send at frame 58
  const move = tw(frame, 22, 52, 0, 1, easeInOut);
  const curX = 1490 + (500 - 1490) * move;
  const curY = 1010 + (742 - 1010) * move;
  const click = frame >= 56 && frame < 74 ? (frame - 56) / 18 : 0;
  const cursorOut = tw(frame, 78, 104, 0, 1, easeOut);
  const cursorOpacity = tw(frame, 14, 28, 0, 1, easeOut) * (1 - cursorOut);

  const started = frame >= 60;
  const progress = tw(frame, 62, 168, 0, 1, (t) => t);
  const eased = frame >= 168 ? 1 : progress;
  const packets = Math.round(eased * N.packets);
  const elapsed = (eased * 2.4).toFixed(1);
  const verified = frame >= 174;
  const verifyIn = tw(frame, 174, 196, 0, 1, easeOut);
  const doneIn = tw(frame, 180, 204, 0, 1, easeOut);

  // active step index by phase
  const step = frame < 60 ? 0 : frame < 74 ? 1 : frame < 174 ? 2 : 3;

  return (
    <AbsoluteFill style={{ opacity: 1 - exit }}>
      <LightStage wash="rgba(34,211,238,0.16)" dots={0.45}>
        <AbsoluteFill style={{ transform: `translateY(${exit * -24}px)` }}>
          <div style={{ position: "absolute", left: 140, top: 58, display: "flex", justifyContent: "space-between", width: 1640, alignItems: "flex-end" }}>
            <div>
              <Eyebrow>How it works</Eyebrow>
              <div
                style={{
                  marginTop: 16,
                  fontFamily: '"Geist", sans-serif',
                  fontSize: 60,
                  fontWeight: 610,
                  letterSpacing: "-0.04em",
                  color: C.ink,
                  lineHeight: 1.04,
                }}
              >
                <MaskText text="Send a file. Watch every packet land." delay={2} stagger={3} />
              </div>
            </div>
            <div style={{ paddingBottom: 8, opacity: tw(frame, 14, 40, 0, 1, easeOut) }}>
              <Pill tone="cyan">
                <span style={{ width: 8, height: 8, borderRadius: 99, background: C.cyan, opacity: 0.55 + 0.45 * Math.sin(frame / 7) }} />
                {verified ? "Verified" : started ? "Transferring" : "Ready"}
              </Pill>
            </div>
          </div>

          {/* transfer panel */}
          <div
            style={{
              position: "absolute",
              left: 140,
              top: 214,
              width: 1640,
              height: 690,
              borderRadius: 30,
              background: C.paper,
              border: "1px solid #e2e0da",
              boxShadow: "0 50px 120px rgba(13,44,54,0.16), 0 8px 24px rgba(13,44,54,0.06)",
              padding: "34px 38px",
              boxSizing: "border-box",
              transform: `translateY(${(1 - panelIn) * 70}px) scale(${0.96 + panelIn * 0.04})`,
              opacity: clamp01(panelIn * 2),
            }}
          >
            <div style={{ display: "grid", gridTemplateColumns: "360px 1fr 360px", gap: 30, height: 622 }}>
              {/* sender */}
              <div style={{ ...CARD, padding: "26px 26px", display: "flex", flexDirection: "column" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span style={{ fontFamily: '"Geist Mono", monospace', fontSize: 12.5, letterSpacing: "0.2em", color: C.muted }}>SENDER</span>
                  <Pill tone="cyan" style={{ fontSize: 11.5, padding: "5px 10px" }}>zenlink send</Pill>
                </div>
                <div style={{ marginTop: 26, display: "flex", gap: 14, alignItems: "center" }}>
                  <div
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: 14,
                      background: "#eceae6",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={C.ink} strokeWidth="1.7" strokeLinejoin="round">
                      <path d="M6 3h8l4 4v14H6z" />
                      <path d="M14 3v4h4" />
                    </svg>
                  </div>
                  <div>
                    <div style={{ fontFamily: '"Geist", sans-serif', fontSize: 20, fontWeight: 600, letterSpacing: "-0.025em", color: C.ink }}>
                      {N.file}
                    </div>
                    <div style={{ marginTop: 2, fontFamily: '"Geist Mono", monospace', fontSize: 14, color: C.ink2 }}>{N.fileSize}</div>
                  </div>
                </div>

                <div style={{ marginTop: 26, padding: "16px 18px", borderRadius: 14, background: "#fafaf9", border: "1px solid #eceae6" }}>
                  <div style={{ fontFamily: '"Geist Mono", monospace', fontSize: 11.5, letterSpacing: "0.14em", color: C.muted }}>TARGET</div>
                  <div style={{ marginTop: 5, fontFamily: '"Geist Mono", monospace', fontSize: 17, color: C.ink }}>{N.endpoint}</div>
                </div>

                <div style={{ marginTop: 14, display: "flex", justifyContent: "space-between", padding: "0 2px" }}>
                  <span style={{ fontFamily: '"Geist Mono", monospace', fontSize: 12, letterSpacing: "0.12em", color: C.muted }}>CHUNK / MTU</span>
                  <span style={{ fontFamily: '"Geist Mono", monospace', fontSize: 14, color: C.ink }}>{N.chunk} / {N.mtu}</span>
                </div>
                <div style={{ marginTop: 10, display: "flex", justifyContent: "space-between", padding: "0 2px" }}>
                  <span style={{ fontFamily: '"Geist Mono", monospace', fontSize: 12, letterSpacing: "0.12em", color: C.muted }}>VERIFY</span>
                  <span style={{ fontFamily: '"Geist Mono", monospace', fontSize: 14, color: C.ink }}>SHA-256</span>
                </div>

                <div style={{ flex: 1 }} />

                <div
                  style={{
                    height: 58,
                    borderRadius: 15,
                    background: started ? "#0b5f77" : C.accent,
                    color: "#ffffff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 10,
                    fontFamily: '"Geist", sans-serif',
                    fontSize: 20,
                    fontWeight: 560,
                    letterSpacing: "-0.01em",
                    boxShadow: `0 12px 26px rgba(8,145,178,${started ? 0.22 : 0.42}), inset 0 1px 0 rgba(255,255,255,0.2)`,
                    transform: `scale(${frame >= 56 && frame < 66 ? 1.03 : 1})`,
                  }}
                >
                  <Icon name={started ? "grid" : "send"} size={20} color="#ffffff" />
                  {verified ? "Sent & verified" : started ? "Sending…" : "Send file"}
                </div>
              </div>

              {/* middle: chunk map + telemetry */}
              <div style={{ ...CARD, padding: "26px 28px", display: "flex", flexDirection: "column" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontFamily: '"Geist Mono", monospace', fontSize: 12.5, letterSpacing: "0.2em", color: C.muted }}>CHUNK MAP · 64 KiB CHUNKS</span>
                  <span style={{ fontFamily: '"Geist Mono", monospace', fontSize: 15, color: C.accent, fontVariantNumeric: "tabular-nums" }}>
                    {Math.round(eased * 100)}%
                  </span>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(16, 1fr)", gap: 8, marginTop: 20 }}>
                  {Array.from({ length: CELLS }).map((_, i) => {
                    const filled = i / CELLS < eased - 0.001;
                    const isHead = i === Math.min(CELLS - 1, Math.floor(eased * CELLS)) && started && !verified;
                    return (
                      <div
                        key={i}
                        style={{
                          height: 30,
                          borderRadius: 5,
                          background: filled ? (verified ? "rgba(47,179,107,0.82)" : "rgba(34,211,238,0.85)") : "#efeeea",
                          border: filled ? "1px solid transparent" : "1px solid #e4e2dd",
                          boxShadow: isHead ? "0 0 14px rgba(34,211,238,0.8)" : "none",
                          transform: isHead ? "scale(1.12)" : "scale(1)",
                        }}
                      />
                    );
                  })}
                </div>

                <div style={{ marginTop: 22, height: 8, borderRadius: 99, background: "#efeeea", overflow: "hidden" }}>
                  <div
                    style={{
                      height: "100%",
                      width: `${eased * 100}%`,
                      borderRadius: 99,
                      background: verified ? C.ok : `linear-gradient(90deg, ${C.accent}, ${C.cyan})`,
                    }}
                  />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginTop: 24 }}>
                  {[
                    ["PACKETS SENT", packets.toLocaleString("en-US")],
                    ["PACKETS ACKED", packets.toLocaleString("en-US")],
                    ["RETRANSMISSIONS", String(N.retransmissions)],
                    ["ELAPSED", `${elapsed} s`],
                  ].map(([k, v]) => (
                    <div key={k} style={{ padding: "13px 14px", borderRadius: 13, background: "#fafaf9", border: "1px solid #eceae6" }}>
                      <div style={{ fontFamily: '"Geist Mono", monospace', fontSize: 10.5, letterSpacing: "0.11em", color: C.muted }}>{k}</div>
                      <div style={{ marginTop: 5, fontFamily: '"Geist Mono", monospace', fontSize: 23, fontWeight: 600, color: C.ink, fontVariantNumeric: "tabular-nums" }}>
                        {v}
                      </div>
                    </div>
                  ))}
                </div>

                <div style={{ flex: 1 }} />
                <div style={{ marginBottom: 16, padding: "14px 18px", borderRadius: 14, background: "#fafaf9", border: "1px solid #eceae6", fontFamily: '"Geist Mono", monospace', fontSize: 13.5, lineHeight: 1.9, color: C.ink2 }}>
                  {[
                    { at: 60, t: "listening", body: `127.0.0.1:64,399 · receiver bound` },
                    { at: 66, t: "progress", body: `${N.packets.toLocaleString("en-US")} packets · chunkmap streamed` },
                    { at: 174, t: "result", body: `completed · 2.4 s · SHA-256 verified` },
                  ].map((ev) => {
                    const on = frame >= ev.at;
                    return (
                      <div key={ev.t} style={{ display: "flex", gap: 14, opacity: on ? 1 : 0.28, transform: `translateX(${on ? 0 : -8}px)` }}>
                        <span style={{ color: on ? C.accent : C.muted, width: 76 }}>{ev.t}</span>
                        <span>{ev.body}</span>
                      </div>
                    );
                  })}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ width: 9, height: 9, borderRadius: 99, background: verified ? C.ok : started ? C.cyan : "#cfcdc7", boxShadow: started ? `0 0 0 ${verified ? 4 : 4 + 3 * Math.sin(frame / 8)}px ${verified ? "rgba(47,179,107,0.18)" : "rgba(34,211,238,0.2)"}` : "none" }} />
                  <span style={{ fontFamily: '"Geist", sans-serif', fontSize: 16, color: C.ink2 }}>
                    {verified ? "SHA-256 match — delivered byte-for-byte." : started ? "Engine writing progress events as chunks are acknowledged." : "Waiting for sender."}
                  </span>
                </div>
              </div>

              {/* receiver */}
              <div
                style={{
                  ...CARD,
                  padding: "26px 26px",
                  display: "flex",
                  flexDirection: "column",
                  border: verified ? "1.5px solid rgba(47,179,107,0.6)" : "1px solid #e9e8e4",
                  boxShadow: verified
                    ? `0 24px 60px rgba(47,179,107,${0.12 + verifyIn * 0.12}), 0 2px 6px rgba(13,44,54,0.04)`
                    : CARD.boxShadow,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span style={{ fontFamily: '"Geist Mono", monospace', fontSize: 12.5, letterSpacing: "0.2em", color: C.muted }}>RECEIVER</span>
                  <Pill tone={verified ? "cyan" : "light"} style={{ fontSize: 11.5, padding: "5px 10px" }}>
                    zenlink receive
                  </Pill>
                </div>

                <div style={{ marginTop: 30, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
                  <div
                    style={{
                      width: 86,
                      height: 86,
                      borderRadius: 28,
                      background: verified ? "linear-gradient(150deg, #e9f8ee, #cdf0d8)" : "#effcfe",
                      border: `1px solid ${verified ? "rgba(47,179,107,0.45)" : "rgba(34,211,238,0.45)"}`,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      transform: `scale(${1 + (frame >= 190 && frame < 204 ? 0.08 : 0)})`,
                      boxShadow: verified ? "0 16px 36px rgba(47,179,107,0.22)" : "0 16px 36px rgba(8,145,178,0.16)",
                    }}
                  >
                    <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke={verified ? C.ok : C.accent} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      {verified ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <path d="M12 3l7 3v5.5c0 4.4-2.9 7.7-7 9.5-4.1-1.8-7-5.1-7-9.5V6l7-3z" />}
                    </svg>
                  </div>
                  <div style={{ marginTop: 20, fontFamily: '"Geist", sans-serif', fontSize: 24, fontWeight: 610, letterSpacing: "-0.03em", color: C.ink }}>
                    {verified ? "Delivered" : started ? "Receiving…" : "Listening"}
                  </div>
                  <div style={{ marginTop: 6, fontFamily: '"Geist", sans-serif', fontSize: 15.5, color: C.ink2, lineHeight: 1.45 }}>
                    {verified ? "All chunks reassembled and the hash matches the sender." : "Bound to loopback. Reports its port before data moves."}
                  </div>
                </div>

                <div style={{ flex: 1 }} />

                <div
                  style={{
                    padding: "15px 16px",
                    borderRadius: 14,
                    background: verified ? "#eefaf2" : "#fafaf9",
                    border: `1px solid ${verified ? "#c9ecd4" : "#eceae6"}`,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    opacity: 0.55 + verifyIn * 0.45,
                  }}
                >
                  <span style={{ fontFamily: '"Geist Mono", monospace', fontSize: 12, letterSpacing: "0.14em", color: verified ? "#237a46" : C.muted }}>
                    SHA-256
                  </span>
                  <span style={{ fontFamily: '"Geist Mono", monospace', fontSize: 15, fontWeight: 600, color: verified ? "#237a46" : C.muted }}>
                    {verified ? "MATCH" : "PENDING"}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* step rail */}
          <div style={{ position: "absolute", left: 140, top: 944, width: 1640, display: "flex", gap: 14, opacity: tw(frame, 12, 40, 0, 1, easeOut) }}>
            {STEPS.map((s, i) => {
              const on = i === step;
              const done = i < step;
              return (
                <div
                  key={s.n}
                  style={{
                    flex: 1,
                    display: "flex",
                    alignItems: "center",
                    gap: 14,
                    padding: "15px 20px",
                    borderRadius: 16,
                    background: on ? "#ffffff" : "rgba(255,255,255,0.45)",
                    border: `1px solid ${on ? "rgba(14,116,144,0.45)" : "rgba(26,26,26,0.08)"}`,
                    boxShadow: on ? "0 14px 32px rgba(8,145,178,0.16)" : "none",
                    transform: `translateY(${on ? -4 : 0}px)`,
                  }}
                >
                  <span
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 10,
                      background: on || done ? C.accent : "#eceae6",
                      color: on || done ? "#ffffff" : C.ink2,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontFamily: '"Geist Mono", monospace',
                      fontSize: 13,
                      fontWeight: 600,
                    }}
                  >
                    {done ? "✓" : s.n}
                  </span>
                  <span style={{ fontFamily: '"Geist", sans-serif', fontSize: 18, fontWeight: on ? 600 : 480, color: on ? C.ink : C.ink2, letterSpacing: "-0.015em" }}>
                    {s.label}
                  </span>
                </div>
              );
            })}
          </div>

          <Cursor x={curX} y={curY} opacity={cursorOpacity} click={click} />
        </AbsoluteFill>
        <Grain opacity={0.06} />
      </LightStage>
    </AbsoluteFill>
  );
};
