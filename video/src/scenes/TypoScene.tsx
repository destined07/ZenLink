import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { C, clamp01, easeInOut, easeOut } from "../theme";
import { DarkStage } from "../components/Stage";
import { Grain } from "../components/Grain";

const WORDS = [
  { word: "SEND", caption: "A session handshake, then framed packets on the wire.", size: 430, color: C.cream, accent: false },
  { word: "LOSE", caption: "Packets drop. Loss detection notices first.", size: 430, color: C.cream, accent: true },
  { word: "RECOVER", caption: "Selective ACK resends the gap. Nothing else.", size: 330, color: C.cyan, accent: false },
  { word: "VERIFY", caption: "SHA-256 match, or it didn't happen.", size: 372, color: C.cream, accent: false },
];

const PER = 45;

/** Scene 06 — oversized kinetic type sequence. Dark. */
export const TypoScene: React.FC = () => {
  const frame = useCurrentFrame();
  const idx = Math.min(3, Math.floor(frame / PER));
  const local = frame - idx * PER;
  const w = WORDS[idx];

  const enter = easeOut(clamp01(local / 16));
  const exit = easeInOut(clamp01((local - (PER - 7)) / 7));
  const scale = 1.22 - enter * 0.22 + exit * 0.06;
  const captionIn = easeOut(clamp01((local - 8) / 14));
  const marquee = ((frame * 3.2) % 520) - 520;

  return (
    <AbsoluteFill>
      <DarkStage glow={1.15} grid={0.35}>
        {/* marquee strip */}
        <div
          style={{
            position: "absolute",
            top: 585,
            left: 0,
            right: 0,
            height: 56,
            display: "flex",
            alignItems: "center",
            overflow: "hidden",
            opacity: 0.42,
            transform: "rotate(-2.2deg) scale(1.04)",
          }}
        >
          <div
            style={{
              display: "flex",
              whiteSpace: "nowrap",
              transform: `translateX(${marquee}px)`,
              fontFamily: '"Geist Mono", monospace',
              fontSize: 22,
              letterSpacing: "0.34em",
              color: "rgba(125,223,240,0.28)",
            }}
          >
            {Array.from({ length: 12 }).map((_, i) => (
              <span key={i}>ZENLINK&nbsp;&nbsp;·&nbsp;&nbsp;RELIABLE FILE TRANSFER&nbsp;&nbsp;·&nbsp;&nbsp;BUILT FROM THE WIRE UP&nbsp;&nbsp;·&nbsp;&nbsp;</span>
            ))}
          </div>
        </div>

        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
          <div
            key={idx}
            style={{
              position: "absolute",
              top: 240,
              textAlign: "center",
              transform: `scale(${scale}) translateY(${(1 - enter) * 40 - exit * 50}px)`,
              opacity: (1 - exit) * clamp01(enter * 2.2),
              fontFamily: '"Geist", sans-serif',
              fontWeight: 700,
              fontSize: w.size,
              lineHeight: 1,
              letterSpacing: "-0.055em",
              color: w.accent ? "transparent" : w.color,
              WebkitTextStroke: w.accent ? `3px ${C.cream}` : undefined,
              whiteSpace: "nowrap",
            }}
          >
            {w.word}
            <span style={{ color: w.color === C.cyan ? C.cream : C.cyan, WebkitTextStroke: "0px transparent" }}>.</span>
            <div
              style={{
                position: "absolute",
                left: "50%",
                bottom: w.size * 0.08,
                width: w.word.length * w.size * 0.12,
                height: 3,
                marginLeft: -(w.word.length * w.size * 0.12) / 2,
                background: w.accent ? C.loss : C.cyan,
                borderRadius: 9,
                transform: `scaleX(${captionIn})`,
                transformOrigin: "0% 50%",
                opacity: 0.85,
                WebkitTextStroke: "0px transparent",
              }}
            />
          </div>
        </AbsoluteFill>

        {/* caption */}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 186,
            textAlign: "center",
            opacity: captionIn * (1 - exit),
            transform: `translateY(${(1 - captionIn) * 18}px)`,
          }}
        >
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 18,
              padding: "14px 26px",
              borderRadius: 99,
              background: "rgba(244,241,234,0.06)",
              border: "1px solid rgba(244,241,234,0.14)",
              backdropFilter: "blur(10px)",
            }}
          >
            <span style={{ fontFamily: '"Geist Mono", monospace', fontSize: 16, letterSpacing: "0.18em", color: C.cyan }}>
              0{idx + 1} / 04
            </span>
            <span style={{ width: 1, height: 18, background: "rgba(244,241,234,0.22)" }} />
            <span style={{ fontFamily: '"Geist", sans-serif', fontSize: 26, color: "rgba(244,241,234,0.9)", letterSpacing: "-0.01em" }}>
              {w.caption}
            </span>
          </div>
        </div>

        {/* progress pips */}
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 78, display: "flex", justifyContent: "center", gap: 10 }}>
          {WORDS.map((_, i) => (
            <div
              key={i}
              style={{
                width: i === idx ? 46 : 14,
                height: 4,
                borderRadius: 99,
                background: i === idx ? C.cyan : "rgba(244,241,234,0.22)",
              }}
            />
          ))}
        </div>
        <Grain opacity={0.08} />
      </DarkStage>
    </AbsoluteFill>
  );
};
