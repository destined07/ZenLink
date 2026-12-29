import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, OUT, clamp01, easeOut, tw } from "../theme";
import { DarkStage, Icon, Pill } from "../components/Stage";
import { LogoTile } from "../components/Logo";
import { Grain } from "../components/Grain";

const LETTERS = "ZenLink".split("");
const PILLS = [
  { label: "C++17 engine", icon: "bolt" },
  { label: "UDP transport", icon: "send" },
  { label: "SHA-256 verified", icon: "shield" },
  { label: "Local-first", icon: "lock" },
];

/** Scene 01 — animated product introduction. Dark, logo-led. */
export const IntroScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const logoPop = spring({ frame: frame - 8, fps, config: { damping: 14, mass: 0.9, stiffness: 110 } });
  const ringSpin = frame * 0.7;
  const ringDraw = tw(frame, 6, 60, 0, 1, easeOut);
  const ruleW = tw(frame, 66, 104, 0, 520, easeOut);
  const subIn = tw(frame, 78, 112, 0, 1, easeOut);
  const drift = tw(frame, 0, 210, 1.055, 1, easeOut);
  const exit = tw(frame, 190, 210, 0, 1);
  const glowPulse = 0.6 + 0.4 * Math.sin(frame / 16);

  return (
    <AbsoluteFill style={{ opacity: 1 - exit }}>
      <DarkStage glow={0.85 + glowPulse * 0.25}>
        <AbsoluteFill
          style={{
            alignItems: "center",
            justifyContent: "center",
            transform: `scale(${drift}) translateY(${exit * -40}px)`,
          }}
        >
          {/* rotating orbital rings behind the mark */}
          <div
            style={{
              position: "absolute",
              width: 560,
              height: 560,
              borderRadius: "50%",
              border: "1px solid rgba(34,211,238,0.16)",
              transform: `rotate(${ringSpin}deg) scale(${0.7 + ringDraw * 0.3})`,
              opacity: ringDraw,
            }}
          >
            <div
              style={{
                position: "absolute",
                width: 16,
                height: 16,
                borderRadius: 99,
                background: C.cyan,
                boxShadow: `0 0 24px 6px rgba(34,211,238,${0.4 + glowPulse * 0.3})`,
                left: "50%",
                top: -8,
                marginLeft: -8,
              }}
            />
          </div>
          <div
            style={{
              position: "absolute",
              width: 760,
              height: 760,
              borderRadius: "50%",
              border: "1px dashed rgba(125,223,240,0.14)",
              transform: `rotate(${-ringSpin * 0.5}deg) scale(${0.75 + ringDraw * 0.25})`,
              opacity: ringDraw * 0.9,
            }}
          >
            <div
              style={{
                position: "absolute",
                width: 10,
                height: 10,
                borderRadius: 99,
                background: C.cyanSoft,
                left: "50%",
                top: -5,
                marginLeft: -5,
                boxShadow: "0 0 18px 4px rgba(125,223,240,0.55)",
              }}
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
            <div
              style={{
                transform: `scale(${0.45 + logoPop * 0.55}) rotate(${(1 - logoPop) * -16}deg)`,
                opacity: clamp01(logoPop * 1.8),
                marginBottom: 44,
              }}
            >
              <LogoTile size={132} tone="dark" glow={glowPulse} />
            </div>

            <div style={{ display: "flex", overflow: "hidden", paddingBottom: 16, marginBottom: -8 }}>
              {LETTERS.map((ch, i) => {
                const p = spring({
                  frame: frame - 22 - i * 4,
                  fps,
                  config: { damping: 22, mass: 0.8, stiffness: 130 },
                });
                return (
                  <span
                    key={i}
                    style={{
                      display: "inline-block",
                      transform: `translate3d(0, ${(1 - p) * 118}%, 0)`,
                      fontFamily: '"Geist", sans-serif',
                      fontSize: 196,
                      fontWeight: 640,
                      letterSpacing: "-0.045em",
                      lineHeight: 1,
                      color: C.cream,
                    }}
                  >
                    {ch}
                  </span>
                );
              })}
            </div>

            <div
              style={{
                width: ruleW,
                height: 2,
                background: `linear-gradient(90deg, rgba(34,211,238,0), ${C.cyan}, rgba(34,211,238,0))`,
                marginTop: 18,
                marginBottom: 26,
              }}
            />

            <div
              style={{
                fontFamily: '"Geist Mono", monospace',
                fontSize: 19,
                letterSpacing: `${0.42 - subIn * 0.14}em`,
                textTransform: "uppercase",
                color: "rgba(201,244,250,0.86)",
                opacity: subIn,
                transform: `translateY(${(1 - subIn) * 16}px)`,
                whiteSpace: "nowrap",
              }}
            >
              Reliable file transfer, built from the wire up
            </div>

            <div style={{ display: "flex", gap: 14, marginTop: 52 }}>
              {PILLS.map((p, i) => {
                const pin = spring({
                  frame: frame - 112 - i * 7,
                  fps,
                  config: { damping: 16, mass: 0.7, stiffness: 150 },
                });
                return (
                  <div
                    key={p.label}
                    style={{
                      opacity: clamp01(pin * 1.4),
                      transform: `translateY(${(1 - pin) * 26}px) scale(${0.9 + pin * 0.1})`,
                    }}
                  >
                    <Pill tone="dark" style={{ fontSize: 15, padding: "10px 18px", gap: 10 }}>
                      <Icon name={p.icon} size={17} color={C.cyan} />
                      {p.label}
                    </Pill>
                  </div>
                );
              })}
            </div>
          </div>
        </AbsoluteFill>
        <Grain opacity={0.08} />
      </DarkStage>
    </AbsoluteFill>
  );
};
