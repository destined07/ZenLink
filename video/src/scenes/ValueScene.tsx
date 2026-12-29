import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { C, clamp01, easeOut, tw } from "../theme";
import { LightStage } from "../components/Stage";
import { Eyebrow, MaskText, MaskWord } from "../components/Kinetic";
import { Grain } from "../components/Grain";

/** Scene 02 — core value proposition in kinetic typography. Light. */
export const ValueScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  void fps;

  const push = tw(frame, 0, 180, 1, 1.025, (t) => t);
  const exit = tw(frame, 164, 180, 0, 1, easeOut);
  const lineIn = tw(frame, 10, 46, 0, 1, easeOut);
  const capIn = tw(frame, 96, 128, 0, 1, easeOut);
  const streak = ((frame * 7) % 2100) - 90;

  return (
    <AbsoluteFill style={{ opacity: 1 - exit, transform: `translateY(${-exit * 30}px)` }}>
      <LightStage wash="rgba(34,211,238,0.16)" dots={0.55}>
        <AbsoluteFill style={{ transform: `scale(${push})` }}>
          {/* travelling packet line */}
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 300,
              height: 1,
              background: "linear-gradient(90deg, transparent, rgba(14,116,144,0.22), transparent)",
              opacity: lineIn,
            }}
          />
          <div
            style={{
              position: "absolute",
              left: streak,
              top: 294,
              width: 120,
              height: 13,
              borderRadius: 99,
              background: "linear-gradient(90deg, rgba(34,211,238,0), rgba(34,211,238,0.55), rgba(34,211,238,0))",
              filter: "blur(1px)",
            }}
          />

          <div
            style={{
              position: "absolute",
              left: 128,
              right: 128,
              top: 168,
            }}
          >
            <div style={{ opacity: clamp01(lineIn * 1.4), transform: `translateY(${(1 - lineIn) * 20}px)` }}>
              <Eyebrow>The promise</Eyebrow>
            </div>

            <div
              style={{
                marginTop: 40,
                fontFamily: '"Geist", sans-serif',
                fontWeight: 620,
                fontSize: 138,
                lineHeight: 1.02,
                letterSpacing: "-0.045em",
                color: C.ink,
              }}
            >
              <div>
                <MaskText text="Your files keep" delay={12} stagger={4} />
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 26 }}>
                <MaskWord delay={34} stagger={0}>
                  <span
                    style={{
                      fontFamily: '"Playfair Display", serif',
                      fontStyle: "italic",
                      fontWeight: 500,
                      color: C.accent,
                      letterSpacing: "-0.03em",
                      fontSize: 146,
                    }}
                  >
                    moving.
                  </span>
                </MaskWord>
              </div>
            </div>

            <div
              style={{
                marginTop: 30,
                fontFamily: '"Playfair Display", serif',
                fontStyle: "italic",
                fontWeight: 450,
                fontSize: 96,
                letterSpacing: "-0.03em",
                color: C.ink2,
                whiteSpace: "nowrap",
              }}
            >
              <MaskText text="Even when your network doesn't." delay={62} stagger={5} />
            </div>

            <div
              style={{
                marginTop: 62,
                display: "flex",
                alignItems: "center",
                gap: 22,
                opacity: capIn,
                transform: `translateY(${(1 - capIn) * 18}px)`,
              }}
            >
              <span style={{ width: 54, height: 3, background: C.cyan, borderRadius: 9 }} />
              <span
                style={{
                  fontFamily: '"Geist", sans-serif',
                  fontSize: 28,
                  color: C.ink2,
                  letterSpacing: "-0.01em",
                }}
              >
                Reliable file transfer with recovery, resume and verified integrity.
              </span>
            </div>
          </div>
        </AbsoluteFill>
        <Grain opacity={0.06} />
      </LightStage>
    </AbsoluteFill>
  );
};
