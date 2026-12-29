import React from "react";
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, clamp01, easeOut, tw } from "../theme";
import { DarkStage } from "../components/Stage";
import { Grain } from "../components/Grain";
import { LogoTile } from "../components/Logo";
import { COPY } from "../data";

const LETTERS = "ZenLink".split("");

/** Scene 12 — logo reveal and closing tagline. Dark. */
export const OutroScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const logo = spring({ frame: frame - 2, fps, config: { damping: 15, mass: 0.9, stiffness: 105 } });
  const rule = tw(frame, 34, 62, 0, 1, easeOut);
  const tagA = tw(frame, 44, 70, 0, 1, easeOut);
  const tagB = tw(frame, 56, 82, 0, 1, easeOut);
  const url = tw(frame, 70, 96, 0, 1, easeOut);
  const glow = 0.55 + 0.45 * Math.sin(frame / 14);
  const push = tw(frame, 0, 120, 1, 1.035, (t) => t);

  return (
    <AbsoluteFill>
      <DarkStage glow={1.15 + glow * 0.15} grid={0.3}>
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", transform: `scale(${push})` }}>
          {/* halo */}
          <div
            style={{
              position: "absolute",
              width: 760,
              height: 760,
              borderRadius: "50%",
              background: `radial-gradient(circle, rgba(34,211,238,${0.16 + glow * 0.08}) 0%, rgba(10,14,16,0) 66%)`,
            }}
          />
          <div
            style={{
              position: "absolute",
              width: 560,
              height: 560,
              borderRadius: "50%",
              border: "1px solid rgba(34,211,238,0.16)",
              transform: `scale(${tw(frame, 0, 70, 0.8, 1, easeOut)}) rotate(${frame * 0.4}deg)`,
            }}
          >
            <span style={{ position: "absolute", left: "50%", top: -5, width: 10, height: 10, marginLeft: -5, borderRadius: 99, background: C.cyan, boxShadow: `0 0 20px 4px rgba(34,211,238,0.6)` }} />
          </div>

          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", position: "relative" }}>
            <div style={{ transform: `scale(${0.5 + logo * 0.5}) rotate(${(1 - logo) * -14}deg)`, opacity: clamp01(logo * 1.8), marginBottom: 34 }}>
              <LogoTile size={118} tone="dark" glow={glow} />
            </div>

            <div style={{ display: "flex", overflow: "hidden", paddingBottom: 14 }}>
              {LETTERS.map((ch, i) => {
                const p = spring({ frame: frame - 10 - i * 3, fps, config: { damping: 22, mass: 0.8, stiffness: 135 } });
                return (
                  <span
                    key={i}
                    style={{
                      display: "inline-block",
                      transform: `translateY(${(1 - p) * 116}%)`,
                      fontFamily: '"Geist", sans-serif',
                      fontSize: 158,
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
                width: 380 * rule,
                height: 2,
                marginTop: 10,
                marginBottom: 28,
                background: `linear-gradient(90deg, rgba(34,211,238,0), ${C.cyan}, rgba(34,211,238,0))`,
              }}
            />

            <div
              style={{
                fontFamily: '"Playfair Display", serif',
                fontStyle: "italic",
                fontWeight: 500,
                fontSize: 76,
                letterSpacing: "-0.03em",
                color: C.cyan,
                opacity: tagA,
                transform: `translateY(${(1 - tagA) * 22}px)`,
                lineHeight: 1.1,
              }}
            >
              {COPY.taglineA}
            </div>
            <div
              style={{
                marginTop: 10,
                fontFamily: '"Geist", sans-serif',
                fontSize: 34,
                letterSpacing: "-0.02em",
                color: "rgba(244,241,234,0.78)",
                opacity: tagB,
                transform: `translateY(${(1 - tagB) * 16}px)`,
              }}
            >
              Even when your network doesn&apos;t.
            </div>

            <div
              style={{
                marginTop: 42,
                display: "flex",
                alignItems: "center",
                gap: 16,
                opacity: url,
                transform: `translateY(${(1 - url) * 12}px)`,
              }}
            >
              <span style={{ width: 34, height: 1, background: "rgba(125,223,240,0.5)" }} />
              <span style={{ fontFamily: '"Geist Mono", monospace', fontSize: 20, letterSpacing: "0.08em", color: "rgba(201,244,250,0.86)" }}>
                {COPY.repo}
              </span>
              <span style={{ width: 34, height: 1, background: "rgba(125,223,240,0.5)" }} />
            </div>
          </div>
        </AbsoluteFill>
        <Grain opacity={0.08} />
      </DarkStage>
    </AbsoluteFill>
  );
};
