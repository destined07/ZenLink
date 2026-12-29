import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { C } from "../theme";
import { Halftone } from "./Grain";

/** Light paper stage with a fine dotted texture and a cyan edge wash. */
export const LightStage: React.FC<{
  wash?: string;
  dots?: number;
  children?: React.ReactNode;
}> = ({ wash = "rgba(34,211,238,0.10)", dots = 0.5, children }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: C.paper, overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(1100px 760px at 82% 8%, ${wash} 0%, rgba(250,250,249,0) 70%),
            radial-gradient(900px 700px at 6% 96%, rgba(201,244,250,0.35) 0%, rgba(250,250,249,0) 72%)`,
        }}
      />
      <Halftone
        color="rgba(14,116,144,0.30)"
        size={22}
        opacity={dots}
        mask="linear-gradient(115deg, black 0%, transparent 34%, transparent 72%, black 100%)"
        style={{ backgroundPosition: `${frame * 0.2}px 0px` }}
      />
      {children}
      <AbsoluteFill
        style={{
          pointerEvents: "none",
          boxShadow: "inset 0 0 240px rgba(14,116,144,0.07)",
        }}
      />
    </AbsoluteFill>
  );
};

/** Deep cyan-black stage with a slow ambient glow. */
export const DarkStage: React.FC<{
  glow?: number;
  grid?: number;
  children?: React.ReactNode;
}> = ({ glow = 1, grid = 0.5, children }) => {
  const frame = useCurrentFrame();
  const drift = Math.sin(frame / 90) * 26;
  return (
    <AbsoluteFill style={{ background: C.dark, overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(1000px 720px at ${70 + drift / 20}% 18%, rgba(8,145,178,${0.34 * glow}) 0%, rgba(10,14,16,0) 68%),
            radial-gradient(820px 620px at 12% 92%, rgba(14,116,144,${0.26 * glow}) 0%, rgba(10,14,16,0) 70%)`,
        }}
      />
      <AbsoluteFill
        style={{
          opacity: grid,
          backgroundImage:
            "linear-gradient(rgba(125,223,240,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(125,223,240,0.06) 1px, transparent 1px)",
          backgroundSize: "80px 80px",
          backgroundPosition: `${(frame * 0.15) % 80}px ${(frame * 0.1) % 80}px`,
          WebkitMaskImage: "radial-gradient(circle at 50% 46%, black 0%, transparent 78%)",
          maskImage: "radial-gradient(circle at 50% 46%, black 0%, transparent 78%)",
        }}
      />
      <Halftone
        color="rgba(125,223,240,0.22)"
        size={20}
        opacity={0.35}
        mask="radial-gradient(circle at 86% 88%, black 0%, transparent 42%)"
        style={{ backgroundPosition: `${frame * 0.25}px 0px` }}
      />
      {children}
      <AbsoluteFill
        style={{
          pointerEvents: "none",
          boxShadow: "inset 0 0 260px rgba(0,0,0,0.65)",
        }}
      />
    </AbsoluteFill>
  );
};

/** Thin pill label used across scenes. */
export const Pill: React.FC<{
  children: React.ReactNode;
  tone?: "light" | "dark" | "cyan";
  style?: React.CSSProperties;
}> = ({ children, tone = "light", style }) => {
  const map = {
    light: { bg: "rgba(26,26,26,0.05)", fg: C.ink2, bd: "rgba(26,26,26,0.10)" },
    dark: { bg: "rgba(244,241,234,0.07)", fg: "rgba(244,241,234,0.86)", bd: "rgba(244,241,234,0.16)" },
    cyan: { bg: "rgba(34,211,238,0.14)", fg: C.accentBright, bd: "rgba(34,211,238,0.36)" },
  }[tone];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        padding: "7px 14px",
        borderRadius: 99,
        background: map.bg,
        border: `1px solid ${map.bd}`,
        color: map.fg,
        fontFamily: '"Geist Mono", monospace',
        fontSize: 14,
        fontWeight: 500,
        letterSpacing: "0.12em",
        textTransform: "uppercase",
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      {children}
    </span>
  );
};

/** Minimal line icons drawn as SVG strokes. */
export const Icon: React.FC<{
  name: string;
  size?: number;
  color?: string;
  stroke?: number;
  style?: React.CSSProperties;
}> = ({ name, size = 28, color = "currentColor", stroke = 1.7, style }) => {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: color,
    strokeWidth: stroke,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    style,
  };
  switch (name) {
    case "ack":
      return (
        <svg {...common}>
          <path d="M3 12h4l2.5-6 4 12 2.5-6H21" />
        </svg>
      );
    case "wave":
      return (
        <svg {...common}>
          <path d="M3 17c2.5 0 3.5-10 6-10s3.5 10 6 10 3.5-6 6-6" />
        </svg>
      );
    case "resume":
      return (
        <svg {...common}>
          <path d="M4 12a8 8 0 1 0 2.4-5.7" />
          <path d="M4 4v4.5h4.5" />
        </svg>
      );
    case "shield":
      return (
        <svg {...common}>
          <path d="M12 3l7 3v5.5c0 4.4-2.9 7.7-7 9.5-4.1-1.8-7-5.1-7-9.5V6l7-3z" />
          <path d="M9 12l2.2 2.2L15.4 10" />
        </svg>
      );
    case "grid":
      return (
        <svg {...common}>
          <rect x="4" y="4" width="6" height="6" rx="1.2" />
          <rect x="14" y="4" width="6" height="6" rx="1.2" />
          <rect x="4" y="14" width="6" height="6" rx="1.2" />
          <rect x="14" y="14" width="6" height="6" rx="1.2" />
        </svg>
      );
    case "trace":
      return (
        <svg {...common}>
          <path d="M5 6h14M5 12h9M5 18h12" />
          <circle cx="18.5" cy="12" r="1.2" fill={color} stroke="none" />
        </svg>
      );
    case "bolt":
      return (
        <svg {...common}>
          <path d="M13 3L5 14h6l-1 7 9-12h-6l1-6z" />
        </svg>
      );
    case "send":
      return (
        <svg {...common}>
          <path d="M21 3L10 14" />
          <path d="M21 3l-7 18-4-7-7-4 18-7z" />
        </svg>
      );
    case "lock":
      return (
        <svg {...common}>
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
      );
    default:
      return null;
  }
};
