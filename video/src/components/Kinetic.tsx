import React from "react";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";

type SpringCfg = { damping?: number; mass?: number; stiffness?: number };

export function usePop(delay = 0, config: SpringCfg = { damping: 20, mass: 0.75, stiffness: 120 }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config });
}

/**
 * One word inside an overflow-hidden mask. The word slides up from below the
 * baseline with a spring; `delay` is in local frames.
 */
export const MaskWord: React.FC<{
  children: React.ReactNode;
  delay?: number;
  stagger?: number;
  style?: React.CSSProperties;
  innerStyle?: React.CSSProperties;
  config?: SpringCfg;
}> = ({ children, delay = 0, stagger = 0, style, innerStyle, config }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({
    frame: frame - delay - stagger,
    fps,
    config: config ?? { damping: 22, mass: 0.8, stiffness: 130 },
  });
  return (
    <span
      style={{
        display: "inline-block",
        overflow: "hidden",
        verticalAlign: "bottom",
        paddingBottom: "0.14em",
        marginBottom: "-0.14em",
        paddingRight: "0.02em",
        ...style,
      }}
    >
      <span
        style={{
          display: "inline-block",
          transform: `translate3d(0, ${(1 - p) * 112}%, 0)`,
          opacity: p <= 0.001 ? 0 : 1,
          ...innerStyle,
        }}
      >
        {children}
      </span>
    </span>
  );
};

/** Splits text into masked words with a per-word stagger. */
export const MaskText: React.FC<{
  text: string;
  delay?: number;
  stagger?: number;
  style?: React.CSSProperties;
  wordStyle?: (word: string, index: number) => React.CSSProperties | undefined;
  wordWrapStyle?: (word: string, index: number) => React.CSSProperties | undefined;
  config?: SpringCfg;
}> = ({ text, delay = 0, stagger = 4, style, wordStyle, wordWrapStyle, config }) => {
  const words = text.split(" ");
  return (
    <span style={{ display: "inline", ...style }}>
      {words.map((word, i) => (
        <MaskWord
          key={`${word}-${i}`}
          delay={delay}
          stagger={i * stagger}
          config={config}
          style={wordWrapStyle?.(word, i)}
          innerStyle={wordStyle?.(word, i)}
        >
          {word}
          {i < words.length - 1 ? "\u00A0" : ""}
        </MaskWord>
      ))}
    </span>
  );
};

/** Eyebrow tag: mono caps with a pulsing dot. */
export const Eyebrow: React.FC<{
  children: React.ReactNode;
  color?: string;
  dot?: string;
  style?: React.CSSProperties;
}> = ({ children, color = "#0e7490", dot = "#22d3ee", style }) => {
  const frame = useCurrentFrame();
  const pulse = 0.55 + 0.45 * Math.sin(frame / 9);
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 14,
        fontFamily: '"Geist Mono", monospace',
        fontSize: 17,
        fontWeight: 500,
        letterSpacing: "0.24em",
        textTransform: "uppercase",
        color,
        ...style,
      }}
    >
      <span
        style={{
          width: 9,
          height: 9,
          borderRadius: 99,
          background: dot,
          boxShadow: `0 0 0 ${4 + pulse * 5}px ${dot}22`,
          opacity: 0.55 + pulse * 0.45,
        }}
      />
      {children}
    </div>
  );
};

/** Comet-like gradient dot that travels a straight line with a trailing glow. */
export const PulseDot: React.FC<{
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  progress: number;
  color?: string;
  size?: number;
}> = ({ x1, y1, x2, y2, progress, color = "#22d3ee", size = 10 }) => {
  const x = x1 + (x2 - x1) * progress;
  const y = y1 + (y2 - y1) * progress;
  return (
    <div
      style={{
        position: "absolute",
        left: x - size / 2,
        top: y - size / 2,
        width: size,
        height: size,
        borderRadius: 99,
        background: color,
        boxShadow: `0 0 18px 4px ${color}88`,
        opacity: progress > 0 ? 1 : 0,
      }}
    />
  );
};
