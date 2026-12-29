import React from "react";
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, clamp01, easeInOut, easeOut, tw } from "../theme";
import { LightStage, Pill } from "../components/Stage";
import { Eyebrow, MaskText } from "../components/Kinetic";
import { Grain } from "../components/Grain";
import { Cursor } from "../components/Cursor";
import { LogoTile, Wordmark } from "../components/Logo";
import { NUMBERS as N } from "../data";

const CARD: React.CSSProperties = {
  background: "#ffffff",
  border: "1px solid #e9e8e4",
  borderRadius: 18,
  boxShadow: "0 1px 2px rgba(26,26,26,0.03), 0 12px 32px rgba(26,26,26,0.045)",
};

const NAV = [
  { label: "Overview", icon: "M12 4l8 7-8 9-8-9 8-7z", active: true },
  { label: "Benchmark Lab", icon: "M3 12h4l2.5-6 4 12 2.5-6H21", active: false },
  { label: "Trace Explorer", icon: "M6 4h9l3 3v13H6z M9 11h6 M9 15h6", active: false },
  { label: "Protocol Explorer", icon: "M12 3v18 M5 8l14 8 M19 8L5 16", active: false },
];

const Stat: React.FC<{ label: string; value: string; accent?: boolean }> = ({ label, value, accent }) => (
  <div
    style={{
      background: "#fafaf9",
      border: "1px solid #eceae6",
      borderRadius: 13,
      padding: "15px 18px",
    }}
  >
    <div style={{ fontFamily: '"Geist Mono", monospace', fontSize: 11.5, letterSpacing: "0.12em", color: C.muted }}>
      {label}
    </div>
    <div
      style={{
        marginTop: 6,
        fontFamily: '"Geist Mono", monospace',
        fontSize: 28,
        fontWeight: 600,
        letterSpacing: "-0.02em",
        color: accent ? C.accent : C.ink,
        fontVariantNumeric: "tabular-nums",
      }}
    >
      {value}
    </div>
  </div>
);

/** Scene 04 — the real workspace UI, rebuilt live in DOM. Light. */
export const WorkspaceScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const winIn = spring({ frame: frame - 8, fps, config: { damping: 20, mass: 0.9, stiffness: 90 } });
  const exit = tw(frame, 222, 240, 0, 1, easeInOut);
  const push = tw(frame, 0, 240, 1, 1.035, (t) => t);

  // cursor path: enters, clicks the job, then moves to the packet counters
  const move1 = tw(frame, 48, 92, 0, 1, easeInOut);
  const pos1x = 1610 + (560 - 1610) * move1;
  const pos1y = 1090 + (575 - 1090) * move1;
  const click1 = frame >= 92 && frame < 108 ? (frame - 92) / 16 : 0;
  const move2 = tw(frame, 124, 166, 0, 1, easeInOut);
  const curX = pos1x + (1050 - 560) * move2;
  const curY = pos1y + (905 - 575) * move2;
  const click2 = frame >= 166 && frame < 182 ? (frame - 166) / 16 : 0;
  const cursorOpacity = tw(frame, 40, 56, 0, 1, easeOut) * (1 - tw(frame, 210, 224, 0, 1, easeOut));

  const active = frame >= 92;
  const count = Math.round(tw(frame, 100, 196, 0, N.packets, easeOut));
  const livePulse = 0.55 + 0.45 * Math.sin(frame / 7);
  const jobGlow = 1 - clamp01(tw(frame, 92, 118, 0, 1, easeOut));

  return (
    <AbsoluteFill style={{ opacity: 1 - exit }}>
      <LightStage wash="rgba(34,211,238,0.17)" dots={0.45}>
        <AbsoluteFill
          style={{
            transform: `scale(${push}) translateY(${exit * -26}px)`,
            transformOrigin: "50% 40%",
          }}
        >
          <div style={{ position: "absolute", left: 104, right: 104, top: 54, display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
            <div>
              <Eyebrow>Live workspace</Eyebrow>
              <div
                style={{
                  marginTop: 18,
                  fontFamily: '"Geist", sans-serif',
                  fontSize: 62,
                  fontWeight: 610,
                  letterSpacing: "-0.04em",
                  lineHeight: 1.04,
                  color: C.ink,
                }}
              >
                <MaskText text="Pick a file, send it, watch it move." delay={2} stagger={3} />
              </div>
            </div>
            <div style={{ display: "flex", gap: 10, paddingBottom: 8, opacity: tw(frame, 16, 44, 0, 1, easeOut) }}>
              <Pill tone="cyan">
                <span style={{ width: 8, height: 8, borderRadius: 99, background: C.cyan, opacity: livePulse }} />
                Live telemetry
              </Pill>
              <Pill tone="light">Real process data</Pill>
            </div>
          </div>

          {/* Browser window */}
          <div
            style={{
              position: "absolute",
              left: 96,
              top: 194,
              width: 1728,
              height: 812,
              borderRadius: 24,
              overflow: "hidden",
              background: C.paper,
              border: "1px solid #e2e0da",
              boxShadow: "0 50px 120px rgba(13,44,54,0.20), 0 8px 24px rgba(13,44,54,0.08)",
              transform: `translateY(${(1 - winIn) * 90}px) scale(${0.955 + winIn * 0.045})`,
              opacity: clamp01(winIn * 2),
            }}
          >
            {/* app header */}
            <div
              style={{
                height: 68,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "0 26px",
                background: "#ffffff",
                borderBottom: "1px solid #eceae6",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <LogoTile size={34} tone="light" style={{ boxShadow: "none" }} />
                <Wordmark size={22} color={C.ink} weight={640} />
                <span style={{ width: 1, height: 22, background: C.line, margin: "0 6px" }} />
                <span style={{ width: 8, height: 8, borderRadius: 99, background: C.ok, opacity: livePulse }} />
                <span style={{ fontFamily: '"Geist Mono", monospace', fontSize: 13, letterSpacing: "0.2em", color: C.ink2 }}>
                  ENGINEERING LAB
                </span>
              </div>
              <div style={{ display: "flex", gap: 30, fontFamily: '"Geist", sans-serif', fontSize: 16, color: C.ink2 }}>
                <span>Website</span>
                <span>Setup</span>
                <span style={{ width: 18, height: 18, borderRadius: 99, border: `1.6px solid ${C.ink2}` }} />
              </div>
            </div>

            <div style={{ display: "flex", height: 762 }}>
              {/* sidebar */}
              <div style={{ width: 258, borderRight: "1px solid #eceae6", padding: "26px 18px", boxSizing: "border-box" }}>
                <div style={{ fontFamily: '"Geist Mono", monospace', fontSize: 11.5, letterSpacing: "0.18em", color: C.muted, padding: "0 12px" }}>
                  WORKSPACE
                </div>
                <div style={{ marginTop: 12 }}>
                  {NAV.slice(0, 1).map((n) => (
                    <div
                      key={n.label}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "11px 14px",
                        borderRadius: 12,
                        background: "#ffffff",
                        border: "1px solid #e6e4df",
                        boxShadow: "0 2px 6px rgba(26,26,26,0.04)",
                        fontFamily: '"Geist", sans-serif',
                        fontSize: 16.5,
                        fontWeight: 520,
                        color: C.ink,
                      }}
                    >
                      <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={C.accent} strokeWidth="1.7" strokeLinejoin="round">
                          <path d={n.icon} />
                        </svg>
                        {n.label}
                      </span>
                      <span style={{ color: C.muted, fontSize: 14 }}>›</span>
                    </div>
                  ))}
                </div>
                <div style={{ marginTop: 26, fontFamily: '"Geist Mono", monospace', fontSize: 11.5, letterSpacing: "0.18em", color: C.muted, padding: "0 12px" }}>
                  LABS
                </div>
                <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 4 }}>
                  {NAV.slice(1).map((n) => (
                    <div
                      key={n.label}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 11,
                        padding: "10px 14px",
                        fontFamily: '"Geist", sans-serif',
                        fontSize: 16,
                        color: C.ink2,
                      }}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={C.muted} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d={n.icon} />
                      </svg>
                      {n.label}
                    </div>
                  ))}
                </div>
                <div
                  style={{
                    marginTop: 34,
                    padding: "18px 18px",
                    borderRadius: 16,
                    border: "1px solid #e6e4df",
                    background: "#ffffff",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: '"Geist", sans-serif', fontSize: 15, fontWeight: 600, color: C.ink }}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={C.ok} strokeWidth="1.8">
                      <path d="M12 3l7 3v5.5c0 4.4-2.9 7.7-7 9.5-4.1-1.8-7-5.1-7-9.5V6l7-3z" />
                    </svg>
                    Local by default
                  </div>
                  <div style={{ marginTop: 8, fontFamily: '"Geist", sans-serif', fontSize: 13.5, lineHeight: 1.5, color: C.ink2 }}>
                    Binds to 127.0.0.1 and issues a fresh token per launch.
                  </div>
                </div>
              </div>

              {/* main */}
              <div style={{ flex: 1, padding: "24px 30px", boxSizing: "border-box" }}>
                <div style={{ fontFamily: '"Geist Mono", monospace', fontSize: 12, letterSpacing: "0.2em", color: C.accent }}>
                  LIVE TRANSFER TELEMETRY
                </div>
                <div style={{ marginTop: 6, fontFamily: '"Geist", sans-serif', fontSize: 34, fontWeight: 620, letterSpacing: "-0.035em", color: C.ink }}>
                  Transfer workspace
                </div>
                <div style={{ marginTop: 6, fontFamily: '"Geist", sans-serif', fontSize: 15.5, color: C.ink2, lineHeight: 1.45 }}>
                  Every value below comes from an NDJSON engine event or the API summary derived from it.
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "340px 1fr", gap: 20, marginTop: 20 }}>
                  {/* jobs column */}
                  <div>
                    <div style={{ ...CARD, padding: "20px 20px 22px" }}>
                      <div style={{ fontFamily: '"Geist", sans-serif', fontSize: 19, fontWeight: 600, color: C.ink, letterSpacing: "-0.02em" }}>
                        Jobs in this API process
                      </div>
                      <div style={{ marginTop: 6, fontFamily: '"Geist", sans-serif', fontSize: 13.5, color: C.ink2, lineHeight: 1.45 }}>
                        History is process-local and is not restored after a restart.
                      </div>
                      <div
                        style={{
                          display: "inline-block",
                          marginTop: 12,
                          padding: "6px 14px",
                          borderRadius: 10,
                          border: "1px solid #e2e0da",
                          fontFamily: '"Geist", sans-serif',
                          fontSize: 14,
                          fontWeight: 500,
                          color: C.ink,
                        }}
                      >
                        Refresh
                      </div>

                      <div
                        style={{
                          marginTop: 16,
                          padding: "14px 14px",
                          borderRadius: 14,
                          background: active ? "#effcfe" : "#fafaf9",
                          border: `1.5px solid ${active ? C.accentBright : "#e6e4df"}`,
                          boxShadow: active ? `0 0 ${jobGlow * 26}px rgba(34,211,238,${0.2 + jobGlow * 0.45})` : "none",
                          transform: `scale(${1 + jobGlow * 0.025})`,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: '"Geist Mono", monospace', fontSize: 13.5, fontWeight: 600, color: C.ink }}>
                            <span style={{ width: 13, height: 16, border: `1.5px solid ${C.ink2}`, borderRadius: 2.5, display: "inline-block" }} />
                            {N.file.slice(0, 17)}…
                          </span>
                          <span
                            style={{
                              padding: "4px 11px",
                              borderRadius: 99,
                              background: "#e9f8ee",
                              border: "1px solid #c6ead2",
                              fontFamily: '"Geist", sans-serif',
                              fontSize: 12.5,
                              fontWeight: 500,
                              color: "#237a46",
                            }}
                          >
                            Completed
                          </span>
                        </div>
                        <div style={{ marginTop: 12, fontFamily: '"Geist Mono", monospace', fontSize: 11.5, color: C.muted, letterSpacing: "0.02em" }}>
                          send&nbsp;&nbsp;zenlink&nbsp;&nbsp;{N.jobId}&nbsp;&nbsp;{N.events} events
                        </div>
                      </div>
                    </div>

                    <div
                      style={{
                        marginTop: 18,
                        padding: "17px 20px",
                        borderRadius: 16,
                        background: "#f3f2ef",
                        border: "1px solid #e9e7e2",
                        fontFamily: '"Geist", sans-serif',
                        fontSize: 13.5,
                        lineHeight: 1.55,
                        color: C.ink2,
                      }}
                    >
                      Metrics appear only when their field is present in an observed event. A zero is shown only when the engine reported zero.
                    </div>
                  </div>

                  {/* right column */}
                  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                    <div style={{ ...CARD, padding: "22px 26px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <div style={{ fontFamily: '"Geist", sans-serif', fontSize: 24, fontWeight: 600, letterSpacing: "-0.03em", color: C.ink }}>
                          {N.file}
                        </div>
                        <div style={{ display: "flex", gap: 8 }}>
                          <span style={{ padding: "5px 13px", borderRadius: 99, background: "#e9f8ee", border: "1px solid #c6ead2", fontFamily: '"Geist", sans-serif', fontSize: 13.5, fontWeight: 500, color: "#237a46" }}>
                            Stream live
                          </span>
                          <span style={{ padding: "5px 13px", borderRadius: 99, background: "#e9f8ee", border: "1px solid #c6ead2", fontFamily: '"Geist", sans-serif', fontSize: 13.5, fontWeight: 500, color: "#237a46" }}>
                            Completed
                          </span>
                        </div>
                      </div>
                      <div style={{ marginTop: 4, fontFamily: '"Geist", sans-serif', fontSize: 15, color: C.ink2 }}>
                        Send job · zenlink · Completed
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1.2fr 0.8fr", marginTop: 20, gap: 10 }}>
                        {[
                          ["JOB ID", N.jobId],
                          ["FILE SIZE", N.fileSize],
                          ["STARTED", "29/12/2026, 16:53:25"],
                          ["DURATION", N.duration],
                        ].map(([k, v]) => (
                          <div key={k}>
                            <div style={{ fontFamily: '"Geist Mono", monospace', fontSize: 11, letterSpacing: "0.14em", color: C.muted }}>{k}</div>
                            <div style={{ marginTop: 5, fontFamily: '"Geist Mono", monospace', fontSize: 16, fontWeight: 500, color: C.ink, fontVariantNumeric: "tabular-nums" }}>{v}</div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div style={{ ...CARD, padding: "18px 26px", display: "flex", alignItems: "center", gap: 60 }}>
                      <div>
                        <div style={{ fontFamily: '"Geist", sans-serif', fontSize: 19, fontWeight: 600, letterSpacing: "-0.02em", color: C.ink }}>
                          Connection state
                        </div>
                        <div style={{ marginTop: 3, fontFamily: '"Geist", sans-serif', fontSize: 13.5, color: C.ink2 }}>
                          Bound port announced by the receiver before data moved.
                        </div>
                      </div>
                      <div>
                        <div style={{ fontFamily: '"Geist Mono", monospace', fontSize: 11, letterSpacing: "0.14em", color: C.muted }}>RECEIVER ENDPOINT</div>
                        <div style={{ marginTop: 4, fontFamily: '"Geist Mono", monospace', fontSize: 16, color: C.ink }}>{N.endpoint}</div>
                      </div>
                      <div>
                        <div style={{ fontFamily: '"Geist Mono", monospace', fontSize: 11, letterSpacing: "0.14em", color: C.muted }}>ROLE</div>
                        <div style={{ marginTop: 4, fontFamily: '"Geist Mono", monospace', fontSize: 16, color: C.ink }}>receiver</div>
                      </div>
                    </div>

                    <div style={{ ...CARD, padding: "20px 26px 22px" }}>
                      <div style={{ fontFamily: '"Geist", sans-serif', fontSize: 21, fontWeight: 600, letterSpacing: "-0.025em", color: C.ink }}>
                        Packet and ACK flow
                      </div>
                      <div style={{ marginTop: 3, fontFamily: '"Geist", sans-serif', fontSize: 13.5, color: C.ink2 }}>
                        Engine counters from observed progress events or the terminal result.
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginTop: 16 }}>
                        <Stat label="PACKETS SENT" value={count.toLocaleString("en-US")} />
                        <Stat label="PACKETS ACKED" value={count.toLocaleString("en-US")} />
                        <Stat label="RETRANSMISSIONS" value={String(N.retransmissions)} accent />
                        <Stat label="LOSS EVENTS" value={String(N.lossEvents)} />
                        <Stat label="TIMEOUTS" value={String(N.timeouts)} />
                        <Stat label="RTT" value={N.rtt} />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <Cursor x={curX} y={curY} opacity={cursorOpacity} click={click1 || click2} />
        </AbsoluteFill>
        <Grain opacity={0.06} />
      </LightStage>
    </AbsoluteFill>
  );
};
