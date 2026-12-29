import React from "react";
import { staticFile } from "remotion";

const SRC = staticFile("zenlink-logo.png");

/** Raw transparent mark. Reads best on light grounds. */
export const LogoMark: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 64, style }) => (
  <img
    src={SRC}
    alt="ZenLink mark"
    width={size}
    height={size}
    style={{ objectFit: "contain", display: "block", ...style }}
  />
);

/**
 * The mark on its own tile. The logo carries black strokes, so on dark grounds
 * it sits on a pale glass chip instead of disappearing.
 */
export const LogoTile: React.FC<{
  size?: number;
  tone?: "light" | "dark";
  glow?: number;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}> = ({ size = 72, tone = "dark", glow = 0, style, children }) => {
  const pad = Math.round(size * 0.16);
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.26),
        padding: pad,
        boxSizing: "border-box",
        background:
          tone === "dark"
            ? "linear-gradient(145deg, #ffffff 0%, #e6f9fd 100%)"
            : "linear-gradient(145deg, #ffffff 0%, #eef1f0 100%)",
        border: tone === "dark" ? "1px solid rgba(255,255,255,0.65)" : "1px solid rgba(26,26,26,0.08)",
        boxShadow: `0 ${size * 0.18}px ${size * 0.42}px rgba(0,0,0,${tone === "dark" ? 0.45 : 0.12}), 0 0 ${
          glow ? size * 0.9 : 0
        }px rgba(34,211,238,${0.15 + glow * 0.45})`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        position: "relative",
        ...style,
      }}
    >
      <img
        src={SRC}
        alt="ZenLink"
        style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
      />
      {children}
    </div>
  );
};

export const Wordmark: React.FC<{
  size?: number;
  color?: string;
  weight?: number;
  style?: React.CSSProperties;
}> = ({ size = 40, color = "#1a1a1a", weight = 640, style }) => (
  <span
    style={{
      fontFamily: '"Geist", sans-serif',
      fontSize: size,
      fontWeight: weight,
      letterSpacing: "-0.035em",
      color,
      lineHeight: 1,
      ...style,
    }}
  >
    ZenLink
  </span>
);
