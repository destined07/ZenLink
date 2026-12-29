import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { C, clamp01, easeInOut, easeOut, tw } from "../theme";
import { DarkStage, Pill } from "../components/Stage";
import { Eyebrow, MaskText } from "../components/Kinetic";
import { Grain } from "../components/Grain";

const CELLS = 26;
const LOSS_AT = 16;

const ChunkBar: React.FC<{
  filled: number; // 0..1
  lost: number; // 0..1 highlight at the lost chunk
  resend: number; // 0..1 cyan flash on the lost chunk
  tone: "ordinary" | "zenlink";
  dropToZero?: boolean;
  verify?: number;
}> = ({ filled, lost, resend, tone, dropToZero = false, verify = 0 }) => {
  const filledCount = Math.round(filled * CELLS);
  const accent = tone === "zenlink" ? C.cyan : C.loss;
  return (
    <div style={{ display: "flex", gap: 6 }}>
      {Array.from({ length: CELLS }).map((_, i) => {
        const isLost = i === LOSS_AT;
        const on = i < filledCount;
        let bg: string = "rgba(244,241,234,0.07)";
        let border = "1px solid rgba(244,241,234,0.08)";
        let transform = "scale(1)";
        let glow = "none";
        if (on && !isLost) {
          bg = tone === "zenlink" ? "rgba(34,211,238,0.85)" : "rgba(244,241,234,0.55)";
          if (tone === "ordinary" && dropToZero) bg = accent;
        }
        if (isLost) {
          if (resend > 0 && tone === "zenlink") {
            bg = `rgba(34,211,238,${0.35 + resend * 0.65})`;
            border = `1px solid ${C.cyan}`;
            transform = `scale(${1 + Math.sin(resend * Math.PI) * 0.55})`;
            glow = `0 0 ${12 + resend * 20}px rgba(34,211,238,${0.4 + resend * 0.4})`;
          } else if (lost > 0) {
            bg = `rgba(217,87,63,${0.35 + lost * 0.55})`;
            border = `1px solid rgba(217,87,63,${0.5 + lost * 0.5})`;
            transform = `scale(${1 + lost * 0.25})`;
            glow = `0 0 18px rgba(217,87,63,${0.35 * lost})`;
          }
        }
        return (
          <div
            key={i}
            style={{
              width: 22,
              height: 44,
              borderRadius: 5,
              background: bg,
              border,
              transform,
              boxShadow: glow,
            }}
          />
        );
      })}
    </div>
  );
};

/** Scene 03 — the problem, shown as two transfer bars. Dark. */
export const ProblemScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  void fps;

  const exit = tw(frame, 166, 180, 0, 1, easeOut);

  // ordinary transfer: fills, hits the loss, drains back to zero
  const ordFill = frame < 68 ? tw(frame, 34, 68, 0, 0.62, easeOut) : tw(frame, 74, 104, 0.62, 0, easeInOut);
  const ordLost = frame >= 66 && frame < 76 ? Math.sin(((frame - 66) / 10) * Math.PI) : 0;
  const ordDrain = frame >= 74 && frame < 104;
  const ordReset = clamp01((frame - 98) / 14);
  const ordProgress = Math.round(ordFill * 100);

  // zenlink: same fill, loss flagged, selective resend of only the gap
  const zlFill = frame < 68 ? tw(frame, 44, 68, 0, 0.62, easeOut) : 0.62;
  const zlLost = frame >= 68 ? clamp01((frame - 68) / 10) : 0;
  const zlResend = frame >= 98 && frame < 122 ? (frame - 98) / 24 : 0;
  const zlComplete = frame >= 118 ? tw(frame, 118, 150, 0.62, 1, easeOut) : 0.62;
  const zlFinal = frame >= 110 ? zlComplete : zlFill;
  const verifyIn = tw(frame, 140, 164, 0, 1, easeOut);

  const panelIn = tw(frame, 16, 50, 0, 1, easeOut);

  return (
    <AbsoluteFill style={{ opacity: 1 - exit }}>
      <DarkStage glow={0.9} grid={0.4}>
        <AbsoluteFill style={{ padding: "92px 110px 0" }}>
          <div style={{ opacity: tw(frame, 0, 20, 0, 1, easeOut) }}>
            <Eyebrow color="rgba(201,244,250,0.82)" dot={C.cyan}>
              The problem
            </Eyebrow>
          </div>
          <div
            style={{
              marginTop: 26,
              fontFamily: '"Geist", sans-serif',
              fontSize: 82,
              fontWeight: 600,
              letterSpacing: "-0.04em",
              lineHeight: 1.06,
              color: C.cream,
            }}
          >
            <div>
              <MaskText text="One dropped packet shouldn't cost you" delay={4} stagger={3} />
            </div>
            <div style={{ display: "flex", gap: 20, alignItems: "baseline" }}>
              <MaskText text="the" delay={26} stagger={3} />
              <span style={{ display: "inline-block", overflow: "hidden", paddingBottom: 12, marginBottom: -12 }}>
                <span
                  style={{
                    display: "inline-block",
                    transform: `translateY(${(1 - tw(frame, 30, 58, 0, 1, easeOut)) * 110}%)`,
                  }}
                >
                  <span
                    style={{
                      fontFamily: '"Playfair Display", serif',
                      fontStyle: "italic",
                      fontWeight: 500,
                      color: C.cyan,
                    }}
                  >
                    whole file.
                  </span>
                </span>
              </span>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 36,
              marginTop: 60,
              opacity: panelIn,
              transform: `translateY(${(1 - panelIn) * 34}px)`,
            }}
          >
            {/* ordinary transfer */}
            <div
              style={{
                borderRadius: 28,
                padding: "38px 40px 34px",
                background: "rgba(244,241,234,0.035)",
                border: "1px solid rgba(244,241,234,0.10)",
                position: "relative",
                overflow: "hidden",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span
                  style={{
                    fontFamily: '"Geist Mono", monospace',
                    fontSize: 16,
                    letterSpacing: "0.2em",
                    textTransform: "uppercase",
                    color: "rgba(244,241,234,0.55)",
                  }}
                >
                  Ordinary transfer
                </span>
                <span
                  style={{
                    fontFamily: '"Geist Mono", monospace',
                    fontSize: 16,
                    color: ordDrain ? C.loss : "rgba(244,241,234,0.55)",
                  }}
                >
                  {ordDrain ? "restarting…" : ordProgress === 0 ? "idle" : `${ordProgress}%`}
                </span>
              </div>
              <div style={{ marginTop: 34 }}>
                <ChunkBar filled={ordFill} lost={ordLost} resend={0} tone="ordinary" dropToZero={ordDrain} />
              </div>
              <div style={{ marginTop: 30, height: 42, position: "relative" }}>
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    fontFamily: '"Geist", sans-serif',
                    fontSize: 26,
                    letterSpacing: "-0.01em",
                    color: "rgba(244,241,234,0.82)",
                    opacity: clamp01(tw(frame, 66, 80, 0, 1, easeOut)) * (1 - ordReset * 0.999),
                    transform: `translateY(${tw(frame, 66, 84, 14, 0, easeOut)}px)`,
                  }}
                >
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 99,
                      background: C.loss,
                      boxShadow: "0 0 16px rgba(217,87,63,0.8)",
                    }}
                  />
                  Packet lost — upload broke at 62%
                </div>
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    fontFamily: '"Geist", sans-serif',
                    fontSize: 26,
                    letterSpacing: "-0.01em",
                    color: C.loss,
                    opacity: ordReset,
                    transform: `translateY(${(1 - ordReset) * 12}px)`,
                  }}
                >
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={C.loss} strokeWidth="2" strokeLinecap="round">
                    <path d="M4 12a8 8 0 1 0 2.4-5.7" />
                    <path d="M4 4v4.5h4.5" />
                  </svg>
                  Start over from zero. Every time.
                </div>
              </div>
              <div
                style={{
                  marginTop: 8,
                  fontFamily: '"Geist Mono", monospace',
                  fontSize: 15,
                  color: "rgba(244,241,234,0.42)",
                }}
              >
                62% → 0% · no resume · no hash check
              </div>
            </div>

            {/* zenlink */}
            <div
              style={{
                borderRadius: 28,
                padding: "38px 40px 34px",
                background: "linear-gradient(160deg, rgba(34,211,238,0.13) 0%, rgba(34,211,238,0.03) 60%)",
                border: "1px solid rgba(34,211,238,0.42)",
                boxShadow: `0 30px 90px rgba(8,145,178,${0.22 + verifyIn * 0.18})`,
                position: "relative",
                overflow: "hidden",
              }}
            >
              <div style={{ position: "absolute", top: 0, right: 0, padding: "34px 40px 0" }}>
                <Pill tone="cyan" style={{ fontSize: 15 }}>
                  ZenLink
                </Pill>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span
                  style={{
                    fontFamily: '"Geist Mono", monospace',
                    fontSize: 16,
                    letterSpacing: "0.2em",
                    textTransform: "uppercase",
                    color: "rgba(201,244,250,0.78)",
                  }}
                >
                  Selective ACK
                </span>
              </div>
              <div style={{ marginTop: 34 }}>
                <ChunkBar filled={zlFinal} lost={zlLost} resend={zlResend} tone="zenlink" verify={verifyIn} />
              </div>
              <div style={{ marginTop: 30, height: 42, position: "relative" }}>
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    fontFamily: '"Geist", sans-serif',
                    fontSize: 26,
                    letterSpacing: "-0.01em",
                    color: C.ice,
                    opacity: clamp01(tw(frame, 68, 82, 0, 1, easeOut)) * (1 - verifyIn),
                    transform: `translateY(${tw(frame, 68, 86, 14, 0, easeOut) - verifyIn * 10}px)`,
                  }}
                >
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 99,
                      background: C.cyan,
                      boxShadow: "0 0 16px rgba(34,211,238,0.9)",
                    }}
                  />
                  {frame < 98
                    ? "Gap detected — nothing else is lost"
                    : "Resending only the missing chunk"}
                </div>
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    fontFamily: '"Geist", sans-serif',
                    fontSize: 26,
                    fontWeight: 550,
                    letterSpacing: "-0.01em",
                    color: C.paper,
                    opacity: verifyIn,
                    transform: `translateY(${(1 - verifyIn) * 12}px)`,
                  }}
                >
                  <span
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 99,
                      background: C.cyan,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={C.dark} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  </span>
                  Complete. SHA-256 match.
                </div>
              </div>
              <div
                style={{
                  marginTop: 8,
                  fontFamily: '"Geist Mono", monospace',
                  fontSize: 15,
                  color: "rgba(201,244,250,0.55)",
                }}
              >
                62% → 62% + one chunk → 100% · verified
              </div>
            </div>
          </div>

          <div
            style={{
              marginTop: 40,
              textAlign: "center",
              fontFamily: '"Geist", sans-serif',
              fontSize: 24,
              color: "rgba(244,241,234,0.62)",
              opacity: tw(frame, 120, 150, 0, 1, easeOut),
            }}
          >
            Selective ACK resends the gap. Resumable <span style={{ fontFamily: '"Geist Mono", monospace', color: C.cyan }}>.part</span> checkpoints keep the rest.
          </div>
        </AbsoluteFill>
        <Grain opacity={0.08} />
      </DarkStage>
    </AbsoluteFill>
  );
};
