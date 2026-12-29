import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { C, FPS } from "../theme";

/** [startFrame, endFrame, tone] in composition frames. */
export const TIMELINE: Array<[string, number, number, "light" | "dark"]> = [
  ["intro", 0, 210, "dark"],
  ["value", 210, 390, "light"],
  ["problem", 390, 570, "dark"],
  ["workspace", 570, 810, "light"],
  ["cards", 810, 990, "light"],
  ["type", 990, 1170, "dark"],
  ["workflow", 1170, 1410, "light"],
  ["dark-showcase", 1410, 1590, "dark"],
  ["ecosystem", 1590, 1770, "light"],
  ["differentiator", 1770, 1875, "dark"],
  ["proof", 1875, 2040, "dark"],
  ["outro", 2040, 2160, "dark"],
];

export const TOTAL_FRAMES = 2160;

/** Persistent bottom progress rail + tiny wordmark. Colour flips with the scene. */
export const GlobalChrome: React.FC = () => {
  const frame = useCurrentFrame();
  const start = TIMELINE.findIndex(([, s, e]) => frame >= s && frame < e);
  const active = TIMELINE[start === -1 ? TIMELINE.length - 1 : start];
  const tone = active[3];
  const index = (start === -1 ? TIMELINE.length - 1 : start) + 1;
  const progress = Math.min(1, frame / (TOTAL_FRAMES - 1));
  const isCyanBlock = active[0] === "differentiator";
  const fg = tone === "light" ? "rgba(26,26,26,0.55)" : "rgba(244,241,234,0.55)";
  const track = tone === "light" ? "rgba(26,26,26,0.10)" : "rgba(244,241,234,0.12)";
  const barColor = isCyanBlock ? "#06171d" : tone === "light" ? C.accent : C.cyan;
  const fadeIn = Math.min(1, frame / 40);

  return (
    <AbsoluteFill style={{ pointerEvents: "none", opacity: fadeIn }}>
      <div
        style={{
          position: "absolute",
          left: 44,
          right: 44,
          bottom: 34,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontFamily: '"Geist Mono", monospace',
          fontSize: 12.5,
          letterSpacing: "0.24em",
          color: fg,
          textTransform: "uppercase",
        }}
      >
        <span>ZenLink · Reliable file transfer</span>
        <span style={{ fontVariantNumeric: "tabular-nums" }}>
          {String(index).padStart(2, "0")} / {TIMELINE.length}
        </span>
      </div>
      <div style={{ position: "absolute", left: 44, right: 44, bottom: 22, height: 2, borderRadius: 99, background: track, overflow: "hidden" }}>
        <div style={{ width: `${progress * 100}%`, height: "100%", background: barColor, borderRadius: 99 }} />
      </div>
    </AbsoluteFill>
  );
};
