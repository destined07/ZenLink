import React from "react";
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, clamp01, easeInOut, easeOut, tw } from "../theme";
import { LightStage, Icon } from "../components/Stage";
import { Eyebrow, MaskText } from "../components/Kinetic";
import { Grain } from "../components/Grain";
import { LogoTile } from "../components/Logo";
import { FEATURES } from "../data";

const CX = 960;
const CY = 590;
const RX = 660;
const RY = 318;

/** Scene 05 — radial feature constellation. Light surface, floating cards. */
export const CardsScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const exit = tw(frame, 162, 180, 0, 1, easeInOut);
  const hub = spring({ frame: frame - 6, fps, config: { damping: 15, mass: 0.8, stiffness: 120 } });
  const ringIn = tw(frame, 4, 60, 0, 1, easeOut);
  const spin = frame * 0.22;

  // positions rotate very slowly so the constellation feels alive
  const nodes = FEATURES.map((f, i) => {
    const angle = ((-90 + i * 60 + spin) * Math.PI) / 180;
    return {
      ...f,
      x: CX + Math.cos(angle) * RX,
      y: CY + Math.sin(angle) * RY,
      angle,
    };
  });

  return (
    <AbsoluteFill style={{ opacity: 1 - exit }}>
      <LightStage wash="rgba(34,211,238,0.13)" dots={0.4}>
        <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(243,242,239,0.0) 0%, rgba(236,234,230,0.65) 100%)" }} />
        <AbsoluteFill style={{ transform: `translateY(${exit * -26}px)` }}>
          <div style={{ position: "absolute", left: 0, right: 0, top: 54, textAlign: "center" }}>
            <div style={{ display: "inline-block" }}>
              <Eyebrow>What&apos;s inside</Eyebrow>
            </div>
            <div
              style={{
                marginTop: 16,
                fontFamily: '"Geist", sans-serif',
                fontSize: 56,
                fontWeight: 610,
                letterSpacing: "-0.04em",
                color: C.ink,
                lineHeight: 1.05,
              }}
            >
              <MaskText text="Six mechanisms. One job: get the bytes there." delay={2} stagger={3} />
            </div>
          </div>

          {/* constellation ring */}
          <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
            <ellipse
              cx={CX}
              cy={CY}
              rx={RX}
              ry={RY}
              fill="none"
              stroke="rgba(14,116,144,0.23)"
              strokeWidth={1.5}
              strokeDasharray="6 10"
              opacity={ringIn}
            />
            <ellipse
              cx={CX}
              cy={CY}
              rx={RX - 90}
              ry={RY - 46}
              fill="none"
              stroke="rgba(34,211,238,0.20)"
              strokeWidth={1}
              opacity={ringIn * 0.8}
            />
            {nodes.map((n, i) => {
              const p = spring({ frame: frame - 20 - i * 9, fps, config: { damping: 16, mass: 0.7, stiffness: 130 } });
              const draw = clamp01(p * 1.1);
              return (
                <g key={n.title}>
                  <line
                    x1={CX}
                    y1={CY}
                    x2={CX + (n.x - CX) * draw}
                    y2={CY + (n.y - CY) * draw}
                    stroke="rgba(14,116,144,0.26)"
                    strokeWidth={1.5}
                  />
                  {/* travelling pulse on each spoke */}
                  {p > 0.8 &&
                    [0, 0.5].map((off) => {
                      const t = ((frame * 0.012 + off + i * 0.17) % 1 + 1) % 1;
                      return (
                        <circle
                          key={off}
                          cx={CX + (n.x - CX) * t}
                          cy={CY + (n.y - CY) * t}
                          r={4}
                          fill={C.cyan}
                          opacity={0.5 + 0.5 * Math.sin(t * Math.PI)}
                        />
                      );
                    })}
                </g>
              );
            })}
          </svg>

          {/* hub */}
          <div
            style={{
              position: "absolute",
              left: CX - 74,
              top: CY - 74,
              width: 148,
              height: 148,
              borderRadius: 42,
              background: "linear-gradient(150deg, #ffffff 0%, #effcfe 100%)",
              border: "1px solid rgba(14,116,144,0.26)",
              boxShadow: "0 30px 80px rgba(8,145,178,0.28), inset 0 1px 0 rgba(255,255,255,0.9)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transform: `scale(${hub}) rotate(${(1 - hub) * -10}deg)`,
              opacity: clamp01(hub * 1.8),
            }}
          >
            <div style={{ position: "absolute", inset: -14, borderRadius: 54, border: "1px solid rgba(34,211,238,0.28)", opacity: 0.7 }} />
            <LogoTile size={92} tone="light" style={{ boxShadow: "none", background: "transparent", border: "none" }} />
          </div>

          {/* feature cards */}
          {nodes.map((n, i) => {
            const p = spring({ frame: frame - 18 - i * 9, fps, config: { damping: 15, mass: 0.8, stiffness: 115 } });
            const bob = Math.sin(frame / 24 + i * 1.1) * 6;
            const W = 336;
            return (
              <div
                key={n.title}
                style={{
                  position: "absolute",
                  left: n.x - W / 2,
                  top: n.y - 62 + bob,
                  width: W,
                  padding: "18px 20px 18px 18px",
                  boxSizing: "border-box",
                  display: "flex",
                  gap: 14,
                  alignItems: "flex-start",
                  background: "rgba(255,255,255,0.92)",
                  border: "1px solid rgba(26,26,26,0.07)",
                  borderRadius: 20,
                  boxShadow: "0 22px 48px rgba(13,44,54,0.13), 0 3px 8px rgba(13,44,54,0.05), inset 0 1px 0 rgba(255,255,255,0.9)",
                  transform: `translateY(${(1 - p) * 46}px) scale(${0.82 + p * 0.18}) rotate(${(1 - p) * (i % 2 ? 5 : -5)}deg)`,
                  opacity: clamp01(p * 1.7),
                }}
              >
                <div
                  style={{
                    width: 46,
                    height: 46,
                    flexShrink: 0,
                    borderRadius: 14,
                    background: "linear-gradient(150deg, #0e7490 0%, #0891b2 100%)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: "0 8px 18px rgba(8,145,178,0.35)",
                  }}
                >
                  <Icon name={n.icon} size={24} color="#effcfe" stroke={1.9} />
                </div>
                <div>
                  <div style={{ fontFamily: '"Geist", sans-serif', fontSize: 21, fontWeight: 610, letterSpacing: "-0.025em", color: C.ink }}>
                    {n.title}
                  </div>
                  <div style={{ marginTop: 3, fontFamily: '"Geist", sans-serif', fontSize: 15.5, lineHeight: 1.35, color: C.ink2 }}>
                    {n.body}
                  </div>
                </div>
              </div>
            );
          })}

          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 58,
              textAlign: "center",
              fontFamily: '"Geist Mono", monospace',
              fontSize: 14,
              letterSpacing: "0.2em",
              textTransform: "uppercase",
              color: C.muted,
              opacity: tw(frame, 110, 140, 0, 1, easeOut),
            }}
          >
            C++17 transport engine · loopback FastAPI control plane · React telemetry UI
          </div>
        </AbsoluteFill>
        <Grain opacity={0.06} />
      </LightStage>
    </AbsoluteFill>
  );
};
