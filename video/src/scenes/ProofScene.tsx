import React from "react";
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, clamp01, easeInOut, easeOut, tw } from "../theme";
import { DarkStage } from "../components/Stage";
import { Eyebrow, MaskText } from "../components/Kinetic";
import { Grain } from "../components/Grain";

const STATS = [
  { value: "15 / 15", label: "VERIFIED ROWS", note: "Committed benchmark snapshot" },
  { value: "0", label: "REPORTED FAILURES", note: "Timeouts stay visible, never hidden" },
  { value: "0", label: "RETRANSMISSIONS", note: "5,568 packets sent · 5,568 acked" },
  { value: "2.4 s", label: "6.0 MiB DELIVERED", note: "SHA-256 verified byte-for-byte" },
];

/** Scene 11 — reliability, performance and value in real numbers. Dark. */
export const ProofScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const exit = tw(frame, 148, 165, 0, 1, easeInOut);
  const barFill = tw(frame, 40, 130, 0, 1, easeOut);
  const footIn = tw(frame, 84, 116, 0, 1, easeOut);

  return (
    <AbsoluteFill style={{ opacity: 1 - exit }}>
      <DarkStage glow={1.0} grid={0.4}>
        <AbsoluteFill style={{ padding: "104px 106px 0", transform: `translateY(${exit * -26}px)` }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
            <div>
              <Eyebrow color="rgba(201,244,250,0.82)" dot={C.cyan}>
                Proof, not promises
              </Eyebrow>
              <div
                style={{
                  marginTop: 22,
                  fontFamily: '"Geist", sans-serif',
                  fontSize: 74,
                  fontWeight: 620,
                  letterSpacing: "-0.045em",
                  lineHeight: 1.03,
                  color: C.cream,
                }}
              >
                <MaskText text="Reliability you can" delay={2} stagger={3} />{" "}
                <span style={{ display: "inline-block", overflow: "hidden", paddingBottom: 12, marginBottom: -12, verticalAlign: "bottom" }}>
                  <span
                    style={{
                      display: "inline-block",
                      transform: `translateY(${(1 - tw(frame, 14, 42, 0, 1, easeOut)) * 110}%)`,
                      fontFamily: '"Playfair Display", serif',
                      fontStyle: "italic",
                      fontWeight: 500,
                      color: C.cyan,
                    }}
                  >
                    read in the data.
                  </span>
                </span>
              </div>
            </div>
            <div style={{ textAlign: "right", paddingBottom: 8, opacity: tw(frame, 20, 50, 0, 1, easeOut) }}>
              <div style={{ fontFamily: '"Geist Mono", monospace', fontSize: 13, letterSpacing: "0.2em", color: "rgba(244,241,234,0.5)" }}>
                COMMITTED CSV SHA-256
              </div>
              <div style={{ marginTop: 8, fontFamily: '"Geist Mono", monospace', fontSize: 17, color: C.cyan, letterSpacing: "0.04em" }}>
                c7b38212ca10…92ff0f6
              </div>
            </div>
          </div>

          {/* stat cards */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 24, marginTop: 70 }}>
            {STATS.map((s, i) => {
              const p = spring({ frame: frame - 16 - i * 9, fps, config: { damping: 18, mass: 0.8, stiffness: 115 } });
              const big = i < 2;
              return (
                <div
                  key={s.label}
                  style={{
                    position: "relative",
                    padding: "40px 32px 36px",
                    borderRadius: 26,
                    background: i === 0 ? "linear-gradient(160deg, rgba(34,211,238,0.16) 0%, rgba(34,211,238,0.04) 70%)" : "rgba(244,241,234,0.045)",
                    border: `1px solid ${i === 0 ? "rgba(34,211,238,0.42)" : "rgba(244,241,234,0.12)"}`,
                    boxShadow: i === 0 ? "0 30px 80px rgba(8,145,178,0.22)" : "none",
                    overflow: "hidden",
                    opacity: clamp01(p * 1.5),
                    transform: `translateY(${(1 - p) * 44}px) scale(${0.94 + p * 0.06})`,
                  }}
                >
                  <div style={{ position: "absolute", left: 0, top: 0, height: 3, width: `${tw(frame, 22 + i * 8, 70 + i * 8, 0, 1, easeOut) * 100}%`, background: i === 0 ? C.cyan : "rgba(125,223,240,0.45)" }} />
                  <div
                    style={{
                      fontFamily: '"Geist", sans-serif',
                      fontSize: big ? 118 : 104,
                      fontWeight: 660,
                      letterSpacing: "-0.055em",
                      lineHeight: 1,
                      color: i === 0 ? C.cyan : C.cream,
                      fontVariantNumeric: "tabular-nums",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {s.value}
                  </div>
                  <div style={{ marginTop: 22, fontFamily: '"Geist Mono", monospace', fontSize: 14, letterSpacing: "0.17em", color: i === 0 ? C.ice : "rgba(244,241,234,0.82)" }}>
                    {s.label}
                  </div>
                  <div style={{ marginTop: 8, fontFamily: '"Geist", sans-serif', fontSize: 18, lineHeight: 1.35, color: "rgba(244,241,234,0.56)" }}>
                    {s.note}
                  </div>
                </div>
              );
            })}
          </div>

          {/* delivery bar */}
          <div style={{ marginTop: 62, opacity: tw(frame, 34, 60, 0, 1, easeOut) }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <span style={{ fontFamily: '"Geist Mono", monospace', fontSize: 14, letterSpacing: "0.18em", color: "rgba(244,241,234,0.56)" }}>
                PACKETS ACKED · LIVE SAMPLE TRANSFER
              </span>
              <span style={{ fontFamily: '"Geist Mono", monospace', fontSize: 20, color: C.cyan, fontVariantNumeric: "tabular-nums" }}>
                {Math.round(barFill * 5568).toLocaleString("en-US")} / 5,568
              </span>
            </div>
            <div style={{ marginTop: 14, height: 18, borderRadius: 99, background: "rgba(244,241,234,0.08)", overflow: "hidden", position: "relative" }}>
              <div
                style={{
                  height: "100%",
                  width: `${barFill * 100}%`,
                  borderRadius: 99,
                  background: `linear-gradient(90deg, ${C.accent} 0%, ${C.cyan} 100%)`,
                  boxShadow: "0 0 26px rgba(34,211,238,0.55)",
                }}
              />
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  backgroundImage: "repeating-linear-gradient(90deg, rgba(10,14,16,0.55) 0 2px, transparent 2px 46px)",
                }}
              />
            </div>
            <div style={{ display: "flex", gap: 12, marginTop: 16, flexWrap: "wrap" }}>
              {["50.0 MiB payload", "3 runs", "64 KiB chunks", "1200 B MTU", "seed 20261129", "15 rows · 15 verified", "0 failures"].map((chip) => (
                <span
                  key={chip}
                  style={{
                    padding: "8px 15px",
                    borderRadius: 99,
                    background: "rgba(244,241,234,0.05)",
                    border: "1px solid rgba(244,241,234,0.12)",
                    fontFamily: '"Geist Mono", monospace',
                    fontSize: 15,
                    color: "rgba(244,241,234,0.76)",
                  }}
                >
                  {chip}
                </span>
              ))}
            </div>
          </div>

          <div
            style={{
              marginTop: 54,
              display: "flex",
              alignItems: "center",
              gap: 14,
              opacity: footIn,
              transform: `translateY(${(1 - footIn) * 14}px)`,
            }}
          >
            <span style={{ width: 9, height: 9, borderRadius: 99, background: C.ok, boxShadow: "0 0 14px rgba(47,179,107,0.8)" }} />
            <span style={{ fontFamily: '"Geist", sans-serif', fontSize: 22, color: "rgba(244,241,234,0.72)" }}>
              Free, local-first and honest by construction — no accounts, no billing, no invented metrics.
            </span>
          </div>
        </AbsoluteFill>
        <Grain opacity={0.08} />
      </DarkStage>
    </AbsoluteFill>
  );
};
