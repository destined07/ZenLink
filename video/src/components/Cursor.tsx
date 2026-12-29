import React from "react";
import { C } from "../theme";

/**
 * Pointer arrow with an optional click ripple. Position is in stage pixels,
 * with the arrow tip at (x, y).
 */
export const Cursor: React.FC<{
  x: number;
  y: number;
  opacity?: number;
  click?: number; // 0..1 ripple progress, 0 = idle
  scale?: number;
  tone?: "dark" | "light";
}> = ({ x, y, opacity = 1, click = 0, scale = 1, tone = "light" }) => {
  const ripple = click > 0 && click < 1 ? click : 0;
  const fill = tone === "light" ? "#111417" : C.paper;
  const edge = tone === "light" ? "rgba(255,255,255,0.9)" : "rgba(10,14,16,0.9)";
  return (
    <>
      {ripple > 0 && (
        <div
          style={{
            position: "absolute",
            left: x - 26,
            top: y - 26,
            width: 52,
            height: 52,
            borderRadius: 99,
            border: `2px solid ${C.cyan}`,
            transform: `scale(${0.3 + ripple * 1.6})`,
            opacity: (1 - ripple) * 0.9,
          }}
        />
      )}
      <svg
        width={34}
        height={40}
        viewBox="0 0 34 40"
        style={{
          position: "absolute",
          left: x - 4,
          top: y - 4,
          transform: `scale(${scale * (ripple > 0 ? 0.9 + 0.1 * Math.sin(ripple * Math.PI) : 1)})`,
          transformOrigin: "4px 4px",
          opacity,
          filter: "drop-shadow(0 4px 8px rgba(0,0,0,0.28))",
        }}
      >
        <path
          d="M3 2 L3 31 L10.5 24.2 L15.6 35.5 L20.4 33.4 L15.3 22.2 L25.2 22.2 Z"
          fill={fill}
          stroke={edge}
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
      </svg>
    </>
  );
};
