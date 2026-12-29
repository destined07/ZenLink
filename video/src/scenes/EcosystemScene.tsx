import React from "react";
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, clamp01, easeInOut, easeOut, tw } from "../theme";
import { LightStage } from "../components/Stage";
import { Eyebrow, MaskText } from "../components/Kinetic";
import { Grain } from "../components/Grain";
import { LogoTile } from "../components/Logo";

const CX = 960;
const CY = 618;
const RINGS = [
  {
    r: 132,
    speed: 0.16,
    dir: 1,
    color: "rgba(14,116,144,0.42)",
    label: "C++17 UDP TRANSPORT ENGINE",
    note: "handshake · framed packets · CRC · selective ACK · New Reno",
    angle: 90,
    accent: C.accent,
    w: 590,
  },
  {
    r: 262,
    speed: -0.12,
    dir: -1,
    color: "rgba(8,145,178,0.30)",
    label: "FASTAPI CONTROL PLANE",
    note: "loopback only · fresh token per launch · real telemetry",
    angle: 210,
    accent: C.accentBright,
    w: 500,
  },
  {
    r: 392,
    speed: 0.08,
    dir: 1,
    color: "rgba(34,211,238,0.34)",
    label: "REACT + TYPESCRIPT UI",
    note: "workspace · benchmarks · trace explorer · protocol explorer",
    angle: -26,
    accent: C.accent,
    w: 540,
  },
];

/** Scene 09 — abstract ecosystem: three concentric layers around the engine. */
export const EcosystemScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const exit = tw(frame, 162, 180, 0, 1, easeInOut);
  const expand = tw(frame, 0, 90, 0.78, 1, easeOut);
  const core = spring({ frame: frame - 4, fps, config: { damping: 15, mass: 0.8, stiffness: 120 } });

  return (
    <AbsoluteFill style={{ opacity: 1 - exit }}>
      <LightStage wash="rgba(34,211,238,0.14)" dots={0.4}>
        <AbsoluteFill style={{ transform: `translateY(${exit * -24}px)` }}>
          <div style={{ position: "absolute", left: 0, right: 0, top: 50, textAlign: "center" }}>
            <div style={{ display: "inline-block" }}>
              <Eyebrow>The ecosystem</Eyebrow>
            </div>
            <div
              style={{
                marginTop: 16,
                fontFamily: '"Geist", sans-serif',
                fontSize: 58,
                fontWeight: 610,
                letterSpacing: "-0.04em",
                lineHeight: 1.05,
                color: C.ink,
              }}
            >
              <MaskText text="One engine. Every layer visible." delay={2} stagger={3} />
            </div>
          </div>

          {/* rings */}
          <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
            <defs>
              <radialGradient id="ecoGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="rgba(34,211,238,0.20)" />
                <stop offset="100%" stopColor="rgba(34,211,238,0)" />
              </radialGradient>
            </defs>
            <circle cx={CX} cy={CY} r={430 * expand} fill="url(#ecoGlow)" opacity={0.9} />
            {RINGS.map((ring, i) => {
              const r = ring.r * expand;
              const dashOffset = frame * ring.speed * ring.dir * 4;
              const enter = clamp01((frame - i * 8) / 34);
              return (
                <g key={ring.label} opacity={enter}>
                  <circle cx={CX} cy={CY} r={r} fill="none" stroke={ring.color} strokeWidth={1.5} />
                  <circle
                    cx={CX}
                    cy={CY}
                    r={r}
                    fill="none"
                    stroke={ring.accent}
                    strokeWidth={2.5}
                    strokeDasharray="2 46"
                    strokeLinecap="round"
                    strokeDashoffset={dashOffset}
                    opacity={0.7}
                  />
                  <circle
                    cx={CX}
                    cy={CY}
                    r={r}
                    fill="none"
                    stroke="rgba(14,116,144,0.18)"
                    strokeWidth={1}
                    strokeDasharray="1 9"
                    strokeDashoffset={-dashOffset * 0.6}
                  />
                </g>
              );
            })}

            {/* orbiting satellites on each ring */}
            {RINGS.flatMap((ring, i) => {
              const r = ring.r * expand;
              return [0, 1, 2].map((k) => {
                const a = ((frame * ring.speed * ring.dir * 1.6 + k * 120 + i * 40) * Math.PI) / 180;
                const x = CX + Math.cos(a) * r;
                const y = CY + Math.sin(a) * r;
                const isMain = k === 0;
                return (
                  <g key={`${i}-${k}`}>
                    {isMain && <circle cx={x} cy={y} r={13} fill={ring.accent} opacity={0.16} />}
                    <circle cx={x} cy={y} r={isMain ? 6 : 3.2} fill={ring.accent} opacity={isMain ? 1 : 0.55} />
                  </g>
                );
              });
            })}
          </svg>

          {/* core */}
          <div
            style={{
              position: "absolute",
              left: CX - 76,
              top: CY - 76,
              width: 152,
              height: 152,
              borderRadius: 46,
              background: "linear-gradient(150deg, #ffffff 0%, #effcfe 100%)",
              border: "1px solid rgba(14,116,144,0.28)",
              boxShadow: "0 30px 80px rgba(8,145,178,0.30), inset 0 1px 0 rgba(255,255,255,0.95)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transform: `scale(${core})`,
              opacity: clamp01(core * 1.8),
            }}
          >
            <div style={{ position: "absolute", inset: -16, borderRadius: 60, border: "1px dashed rgba(14,116,144,0.28)" }} />
            <LogoTile size={96} tone="light" style={{ boxShadow: "none", background: "transparent", border: "none" }} />
          </div>

          {/* layer labels */}
          {RINGS.map((ring, i) => {
            const rad = (ring.angle * Math.PI) / 180;
            const x = CX + Math.cos(rad) * ring.r * expand;
            const y = CY + Math.sin(rad) * ring.r * expand;
            const p = spring({ frame: frame - 26 - i * 10, fps, config: { damping: 16, mass: 0.8, stiffness: 110 } });
            const W = ring.w;
            return (
              <div
                key={ring.label}
                style={{
                  position: "absolute",
                  left: x - W / 2,
                  top: y - 54,
                  width: W,
                  padding: "16px 22px",
                  boxSizing: "border-box",
                  borderRadius: 20,
                  background: "rgba(255,255,255,0.94)",
                  border: "1px solid rgba(14,116,144,0.22)",
                  boxShadow: "0 24px 56px rgba(13,44,54,0.14), inset 0 1px 0 rgba(255,255,255,0.9)",
                  textAlign: "center",
                  opacity: clamp01(p * 1.6),
                  transform: `translateY(${(1 - p) * 26}px) scale(${0.9 + p * 0.1})`,
                }}
              >
                <div style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 99, background: ring.accent, boxShadow: `0 0 0 4px ${ring.accent}22` }} />
                  <span style={{ fontFamily: '"Geist Mono", monospace', fontSize: 14, fontWeight: 600, letterSpacing: "0.17em", color: C.ink }}>
                    {ring.label}
                  </span>
                </div>
                <div style={{ marginTop: 6, fontFamily: '"Geist", sans-serif', fontSize: 17, color: C.ink2, letterSpacing: "-0.005em" }}>
                  {ring.note}
                </div>
              </div>
            );
          })}

          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 44,
              textAlign: "center",
              fontFamily: '"Geist Mono", monospace',
              fontSize: 13.5,
              letterSpacing: "0.22em",
              textTransform: "uppercase",
              color: C.muted,
              opacity: tw(frame, 70, 104, 0, 1, easeOut),
            }}
          >
            Engine → control plane → interface · nothing hidden under the hood
          </div>
        </AbsoluteFill>
        <Grain opacity={0.06} />
      </LightStage>
    </AbsoluteFill>
  );
};
