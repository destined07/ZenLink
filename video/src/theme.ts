export const FPS = 60;
export const W = 1920;
export const H = 1080;

export const C = {
  paper: "#fafaf9",
  surface: "#f3f2ef",
  sunken: "#eceae6",
  line: "#e6e4df",
  ink: "#1a1a1a",
  ink2: "#5c5b57",
  muted: "#8a8883",
  accent: "#0e7490",
  accentDeep: "#0b5f77",
  accentBright: "#0891b2",
  cyan: "#22d3ee",
  cyanSoft: "#7ddff0",
  ice: "#c9f4fa",
  pale: "#effcfe",
  dark: "#0a0e10",
  dark2: "#10181c",
  dark3: "#141f24",
  cream: "#f4f1ea",
  loss: "#d9573f",
  ok: "#2fb36b",
};

export const FONT = {
  sans: '"Geist", ui-sans-serif, system-ui, sans-serif',
  mono: '"Geist Mono", ui-monospace, monospace',
  serif: '"Playfair Display", Georgia, serif',
};

export const easeOut = (t: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
export const easeInOut = (t: number) => {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
export const easeIn = (t: number) => Math.pow(Math.max(0, Math.min(1, t)), 3);
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Clamped tween of frame across [from, to] to [a, b] with optional easing. */
export function tw(
  frame: number,
  from: number,
  to: number,
  a: number,
  b: number,
  ease: (t: number) => number = easeOut,
): number {
  const span = to - from;
  const t = span === 0 ? (frame >= to ? 1 : 0) : (frame - from) / span;
  return lerp(a, b, ease(t));
}

export const OUT = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
