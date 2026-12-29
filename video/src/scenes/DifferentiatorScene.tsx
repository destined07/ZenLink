import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { C, clamp01, easeInOut, easeOut, tw } from "../theme";
import { Grain } from "../components/Grain";

const SEAL = "REAL DATA ONLY · ZENLINK · NO MOCK METRICS · ";

/** Scene 10 — the differentiator, on a full-bleed cyan block. */
export const DifferentiatorScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  void fps;

  const enter = easeOut(clamp01(frame / 18));
  const exit = tw(frame, 94, 105, 0, 1, easeInOut);
  const subIn = tw(frame, 22, 44, 0, 1, easeOut);
  const sealIn = tw(frame, 10, 40, 0, 1, easeOut);
  const lineW = tw(frame, 12, 46, 0, 1, easeOut);

  return (
    <AbsoluteFill style={{ opacity: 1 - exit }}>
      <AbsoluteFill style={{ background: C.accent, overflow: "hidden" }}>
        {/* texture + gradient */}
        <AbsoluteFill
          style={{
            background: `radial-gradient(1000px 700px at 88% 12%, rgba(125,223,240,0.42) 0%, rgba(14,116,144,0) 68%),
              radial-gradient(900px 700px at 4% 100%, rgba(8,51,68,0.55) 0%, rgba(14,116,144,0) 70%)`,
          }}
        />
        <AbsoluteFill
          style={{
            opacity: 0.45,
            backgroundImage: "radial-gradient(circle, rgba(8,51,68,0.5) 1.6px, transparent 1.9px)",
            backgroundSize: "26px 26px",
            WebkitMaskImage: "linear-gradient(115deg, black 0%, transparent 45%, transparent 70%, black 100%)",
            maskImage: "linear-gradient(115deg, black 0%, transparent 45%, transparent 70%, black 100%)",
            backgroundPosition: `${-frame * 0.4}px ${frame * 0.2}px`,
          }}
        />

        <AbsoluteFill
          style={{
            transform: `scale(${1.06 - enter * 0.06}) translateY(${exit * -30}px)`,
            padding: "0 108px",
            boxSizing: "border-box",
          }}
        >
          <div style={{ position: "absolute", left: 108, top: 112 }}>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 12,
                padding: "10px 20px",
                borderRadius: 99,
                background: "rgba(7,20,24,0.92)",
                fontFamily: '"Geist Mono", monospace',
                fontSize: 16,
                letterSpacing: "0.22em",
                color: C.cyan,
                opacity: enter,
              }}
            >
              <span style={{ width: 8, height: 8, borderRadius: 99, background: C.cyan, boxShadow: `0 0 12px ${C.cyan}` }} />
              THE DIFFERENTIATOR
            </div>
          </div>

          <div style={{ position: "absolute", left: 108, top: 240 }}>
            <div
              style={{
                fontFamily: '"Geist", sans-serif',
                fontSize: 204,
                fontWeight: 700,
                letterSpacing: "-0.06em",
                lineHeight: 0.92,
                color: "#06171d",
                transform: `translateY(${(1 - enter) * 60}px)`,
                opacity: enter,
                whiteSpace: "nowrap",
              }}
            >
              Real numbers.
            </div>
            <div
              style={{
                marginTop: 14,
                fontFamily: '"Playfair Display", serif',
                fontStyle: "italic",
                fontWeight: 500,
                fontSize: 196,
                letterSpacing: "-0.045em",
                lineHeight: 1,
                color: "#f3fdff",
                whiteSpace: "nowrap",
                display: "inline-block",
                overflow: "hidden",
                paddingBottom: 26,
                marginBottom: -26,
                transform: `translateY(${(1 - enter) * 70}px)`,
                opacity: enter,
              }}
            >
              never a mock.
            </div>

            <div style={{ marginTop: 46, display: "flex", alignItems: "flex-start", gap: 22, opacity: subIn, transform: `translateY(${(1 - subIn) * 20}px)` }}>
              <span style={{ width: 64, height: 4, background: "#06171d", borderRadius: 9, marginTop: 18, transform: `scaleX(${lineW})`, transformOrigin: "0% 50%" }} />
              <span style={{ fontFamily: '"Geist", sans-serif', fontSize: 30, lineHeight: 1.4, color: "rgba(6,23,29,0.88)", maxWidth: 900, letterSpacing: "-0.015em" }}>
                Every transfer, benchmark and trace number comes from a running process or a committed artifact on this machine.
              </span>
            </div>
          </div>

          {/* rotating seal */}
          <div
            style={{
              position: "absolute",
              right: 118,
              top: 604,
              width: 250,
              height: 250,
              opacity: sealIn,
              transform: `scale(${0.7 + sealIn * 0.3})`,
            }}
          >
            <svg width="250" height="250" viewBox="0 0 250 250" style={{ transform: `rotate(${frame * 0.9}deg)` }}>
              <defs>
                <path id="sealPath" d="M125,125 m-96,0 a96,96 0 1,1 192,0 a96,96 0 1,1 -192,0" />
              </defs>
              <circle cx="125" cy="125" r="121" fill="rgba(6,23,29,0.94)" />
              <circle cx="125" cy="125" r="88" fill="none" stroke="rgba(125,223,240,0.4)" strokeWidth="1.5" strokeDasharray="3 7" />
              <text fill={C.cyan} style={{ fontFamily: '"Geist Mono", monospace', fontSize: 14.5, fontWeight: 600, letterSpacing: "0.2em" }}>
                <textPath href="#sealPath">{SEAL}</textPath>
              </text>
            </svg>
            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: '"Geist Mono", monospace',
                fontSize: 26,
                fontWeight: 700,
                letterSpacing: "0.06em",
                color: C.cyan,
              }}
            >
              ✓ REAL
            </div>
          </div>
        </AbsoluteFill>
        <Grain opacity={0.09} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
