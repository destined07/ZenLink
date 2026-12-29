import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";

const GRAIN_SVG = encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.86" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter><rect width="240" height="240" filter="url(#n)"/></svg>`,
);

/**
 * Animated film grain. The tile shifts every frame on a deterministic loop so
 * the texture shimmers without looking like TV static.
 */
export const Grain: React.FC<{ opacity?: number }> = ({ opacity = 0.07 }) => {
  const frame = useCurrentFrame();
  const dx = (frame * 37) % 240;
  const dy = (frame * 91) % 240;
  return (
    <AbsoluteFill
      style={{
        pointerEvents: "none",
        opacity,
        mixBlendMode: "overlay",
        backgroundImage: `url("data:image/svg+xml,${GRAIN_SVG}")`,
        backgroundPosition: `${dx}px ${dy}px`,
        backgroundSize: "240px 240px",
      }}
    />
  );
};

/** Dot-matrix halftone wash used as a quiet texture on light scenes. */
export const Halftone: React.FC<{
  color?: string;
  size?: number;
  opacity?: number;
  mask?: string;
  style?: React.CSSProperties;
}> = ({ color = "rgba(14,116,144,0.28)", size = 18, opacity = 0.7, mask, style }) => (
  <AbsoluteFill
    style={{
      pointerEvents: "none",
      opacity,
      backgroundImage: `radial-gradient(circle, ${color} 1.3px, transparent 1.6px)`,
      backgroundSize: `${size}px ${size}px`,
      WebkitMaskImage: mask,
      maskImage: mask,
      ...style,
    }}
  />
);
