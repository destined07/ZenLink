/**
 * ReliabilityStory — scroll-driven cinematic storytelling section.
 *
 * Architecture
 * ───────────────────────────────────────────────────────────────────────────
 * • A tall outer div (600 vh) creates the scroll space for 6 scenes.
 * • A sticky inner div pins to the viewport for the full scroll range.
 * • A single requestAnimationFrame loop reads scroll position, computes a
 *   continuous progress value [0, SCENE_COUNT], and:
 *     - draws the scene canvas with the Canvas 2D API (no React reconciliation)
 *     - writes progress bar width / scene counter directly to DOM refs
 *     - fires a single React setState only when the integer scene index changes
 *       (at most 6 times total — negligible cost)
 * • The scene text is in React JSX and transitions via CSS (opacity/transform)
 *   triggered by the integer scene state.
 *
 * Accessibility
 * ───────────────────────────────────────────────────────────────────────────
 * • Respects `prefers-reduced-motion` — renders a static grid of scene cards.
 * • Canvas is aria-hidden; meaningful text is in readable DOM nodes.
 * • ARIA label on the section provides context.
 *
 * Labels
 * ───────────────────────────────────────────────────────────────────────────
 * Every visible state carries "Protocol illustration · not a live packet
 * capture" so the sequence is never confused with real network telemetry.
 */

import { useEffect, useRef, useState, useCallback } from "react";

// ─── constants ────────────────────────────────────────────────────────────────
const SCENE_COUNT = 6;
const SCROLL_VH = 600;         // total pinned scroll space in vh units

// ─── scene metadata ───────────────────────────────────────────────────────────
const SCENES = [
  {
    eyebrow: "Scene 1 · Initiation",
    headline: "Every transfer starts with a file.",
    sub: "A transfer session opens. The file is indexed, chunked, and queued for delivery.",
    tag: "SESSION_OPEN",
    color: "#0e7490",
  },
  {
    eyebrow: "Scene 2 · Transmission",
    headline: "Your data travels one packet at a time.",
    sub: "Each datagram carries a packet number so the receiver can order and acknowledge arrivals.",
    tag: "DATA_PKT",
    color: "#0e7490",
  },
  {
    eyebrow: "Scene 3 · Disruption",
    headline: "But networks aren't always reliable.",
    sub: "Packet loss, reordering, and delay are real. Some datagrams never reach the receiver.",
    tag: "PKT_LOST",
    color: "#b91c1c",
  },
  {
    eyebrow: "Scene 4 · Recovery",
    headline: "ZenLink finds what's missing. And sends it again.",
    sub: "Selective ACK ranges expose gaps. Missing chunks are retransmitted with fresh packet numbers.",
    tag: "RETRANSMIT",
    color: "#0e7490",
  },
  {
    eyebrow: "Scene 5 · Continuation",
    headline: "No unnecessary restarts. Just reliable recovery.",
    sub: "The receiver's bitmap fills in. Progress continues from verified checkpoints — not from zero.",
    tag: "RESUME",
    color: "#15803d",
  },
  {
    eyebrow: "Scene 6 · Verification",
    headline: "Delivered. Verified. Complete.",
    sub: "SHA-256 of the received file is compared against the source digest. Only then does ZenLink report success.",
    tag: "SHA256_OK",
    color: "#15803d",
  },
] as const;

// ─── pure maths ───────────────────────────────────────────────────────────────
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const norm = (x: number, a: number, b: number) => clamp((x - a) / (b - a), 0, 1);
const easeOut = (t: number) => 1 - (1 - t) * (1 - t);
const easeInOut = (t: number) => t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;

// Alpha of a scene given total progress p ∈ [0, SCENE_COUNT]
function sceneAlpha(si: number, p: number): number {
  const loc = p - si;
  if (loc < 0 || loc > 1) return 0;
  if (loc < 0.12) return easeOut(loc / 0.12);
  if (loc > 0.88) return easeOut((1 - loc) / 0.12);
  return 1;
}

// Local 0→1 progress within a scene
const sceneLocal = (si: number, p: number) => clamp(p - si, 0, 1);

// ─── brand tokens ─────────────────────────────────────────────────────────────
const B = {
  accent:    "#0e7490",
  success:   "#15803d",
  danger:    "#b91c1c",
  muted:     "#85817a",
  line:      "#e6e2d9",
  surface:   "#f4f1ea",
  ink:       "#171717",
  canvas:    "#fcfbf9",
  successBg: "#effaf1",
  dangerBg:  "#fdf1ee",
} as const;

// ─── canvas 2D drawing helpers ────────────────────────────────────────────────
function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

function drawPacket(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, alpha: number, r = 5) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha * 0.14;
  ctx.beginPath(); ctx.arc(x, y, r + 5, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
  ctx.globalAlpha = alpha;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
  ctx.restore();
}

function drawNode(
  ctx: CanvasRenderingContext2D,
  cx: number, cy: number,
  label: string,
  strokeColor: string,
  alpha: number,
  strokeAlpha = 1,
) {
  if (alpha <= 0) return;
  const W = 90, H = 62, r = 10;
  ctx.save();
  ctx.globalAlpha = alpha;
  const g = ctx.createLinearGradient(cx - W/2, cy - H/2, cx - W/2, cy + H/2);
  g.addColorStop(0, "#ffffff"); g.addColorStop(1, "#F4F3F4");
  rrect(ctx, cx - W/2, cy - H/2, W, H, r);
  ctx.fillStyle = g; ctx.fill();
  ctx.globalAlpha = alpha * strokeAlpha;
  ctx.strokeStyle = strokeColor; ctx.lineWidth = 1.5; ctx.setLineDash([]); ctx.stroke();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = strokeColor;
  ctx.font = `600 8.5px 'JetBrains Mono Variable', monospace`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(label, cx, cy - 12);
  ctx.restore();
}

function drawFile(ctx: CanvasRenderingContext2D, cx: number, cy: number, color: string, alpha: number) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  const w = 22, h = 18;
  rrect(ctx, cx - w/2, cy + 2, w, h, 3);
  ctx.fillStyle = color; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - w/2, cy + 7); ctx.lineTo(cx - w/2 + 7, cy + 2); ctx.lineTo(cx - w/2 + 7, cy + 7);
  ctx.closePath();
  ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.fill();
  ctx.restore();
}

function mono(
  ctx: CanvasRenderingContext2D,
  text: string, x: number, y: number,
  color: string, alpha: number,
  size = 7.5, align: CanvasTextAlign = "center",
) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.font = `${size}px 'JetBrains Mono Variable', monospace`;
  ctx.textAlign = align; ctx.textBaseline = "middle";
  ctx.fillText(text, x, y);
  ctx.restore();
}

function dashedLine(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, color: string, alpha: number, dash = [5,4], w = 1.5) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = w; ctx.setLineDash(dash);
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.restore();
}

function solidLine(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, color: string, alpha: number, w = 2) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = w; ctx.setLineDash([]);
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.restore();
}

// ─── main draw function ───────────────────────────────────────────────────────
/**
 * @param canvas  the HTMLCanvasElement to draw into
 * @param p       continuous progress [0, SCENE_COUNT]
 * @param t       time in seconds (for looping animations)
 */
function drawFrame(canvas: HTMLCanvasElement, p: number, t: number) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const dpr = window.devicePixelRatio || 1;
  const W = canvas.width / dpr;
  const H = canvas.height / dpr;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.scale(dpr, dpr);

  // ── background ────────────────────────────────────────────────────────
  rrect(ctx, 0, 0, W, H, 16);
  ctx.fillStyle = B.canvas; ctx.fill();

  // subtle grid
  ctx.save();
  ctx.strokeStyle = "#EAEAEC"; ctx.lineWidth = 0.5;
  const gs = 24;
  for (let gx = 0; gx <= W; gx += gs) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke(); }
  for (let gy = 0; gy <= H; gy += gs) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }
  ctx.restore();

  // ── layout ────────────────────────────────────────────────────────────
  const midY = H / 2;
  const sx = W * 0.18;    // sender centre X
  const rx = W * 0.82;    // receiver centre X
  const pathY = midY - 6;
  const ackY = midY + 22;
  const pathL = sx + 46;
  const pathR = rx - 46;
  const pathMid = (pathL + pathR) / 2;
  const pktX = (frac: number) => lerp(pathL, pathR, frac);

  // ══════════════════════════════════════════════════════════════════════
  // SCENE 1 — The file / SESSION_OPEN
  // ══════════════════════════════════════════════════════════════════════
  {
    const a = sceneAlpha(0, p);
    const loc = sceneLocal(0, p);
    if (a > 0) {
      // sender (active)
      drawNode(ctx, sx, midY, "SENDER", B.accent, a, easeOut(loc) * 0.75);
      // file icon building up
      drawFile(ctx, sx, midY, B.accent, a * easeOut(loc));
      // progress arc
      ctx.save();
      ctx.globalAlpha = a * 0.45;
      ctx.strokeStyle = B.accent; ctx.lineWidth = 1.5; ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(sx, midY, 38, -Math.PI/2, -Math.PI/2 + Math.PI * 2 * easeOut(loc));
      ctx.stroke();
      ctx.restore();
      // SESSION_OPEN tag under sender
      mono(ctx, "SESSION_OPEN", sx, midY + 44, B.accent, a * easeOut(loc) * 0.85, 7);
      // receiver ghost
      drawNode(ctx, rx, midY, "RECEIVER", B.line, a * 0.4, 0.4);
      // dashed link
      dashedLine(ctx, pathL, pathY, pathR, pathY, B.line, a * 0.4, [6, 4], 1);
    }
  }

  // ══════════════════════════════════════════════════════════════════════
  // SCENE 2 — Packets in flight / DATA_PKT
  // ══════════════════════════════════════════════════════════════════════
  {
    const a = sceneAlpha(1, p);
    const loc = sceneLocal(1, p);
    if (a > 0) {
      drawNode(ctx, sx, midY, "SENDER", B.accent, a, 0.7);
      drawNode(ctx, rx, midY, "RECEIVER", B.muted, a, 0.35);
      drawFile(ctx, sx, midY, B.accent, a * 0.9);
      // path
      ctx.save();
      ctx.globalAlpha = a * 0.55;
      const pg = ctx.createLinearGradient(pathL, 0, pathR, 0);
      pg.addColorStop(0, B.accent + "20"); pg.addColorStop(0.5, B.accent + "88"); pg.addColorStop(1, B.accent + "20");
      ctx.strokeStyle = pg; ctx.lineWidth = 2; ctx.setLineDash([]); 
      ctx.beginPath(); ctx.moveTo(pathL, pathY); ctx.lineTo(pathR, pathY); ctx.stroke();
      ctx.restore();
      // 6 animated packets
      const speed = 0.65;
      for (let i = 0; i < 6; i++) {
        const off = i / 6;
        const frac = ((t * speed - off) % 1 + 1) % 1;
        const alpha = a * (frac > 0.93 ? clamp((1 - frac) / 0.07, 0, 1) : 1);
        const yOff = i % 2 === 0 ? -9 : 9;
        drawPacket(ctx, pktX(frac), pathY + yOff, B.accent, alpha, 4.5);
      }
      // ACK back-arrow
      const ackA = a * easeOut(norm(loc, 0.2, 0.6));
      dashedLine(ctx, pathR, ackY, pathL, ackY, B.accent, ackA * 0.45, [4, 3], 1);
      mono(ctx, "ACK ←", pathMid, ackY + 11, B.accent, ackA * 0.75, 7);
    }
  }

  // ══════════════════════════════════════════════════════════════════════
  // SCENE 3 — Disruption / PKT_LOST
  // ══════════════════════════════════════════════════════════════════════
  {
    const a = sceneAlpha(2, p);
    const loc = sceneLocal(2, p);
    if (a > 0) {
      drawNode(ctx, sx, midY, "SENDER", B.muted, a, 0.3);
      drawNode(ctx, rx, midY, "RECEIVER", B.muted, a, 0.3);
      drawFile(ctx, sx, midY, B.muted, a * 0.45);
      // broken path segments
      solidLine(ctx, pathL, pathY, lerp(pathL, pathR, 0.37), pathY, B.line, a, 1.5);
      solidLine(ctx, lerp(pathL, pathR, 0.63), pathY, pathR, pathY, B.line, a, 1.5);
      // disruption zone
      const dza = a * easeOut(norm(loc, 0.08, 0.5));
      const dzRx = 32 * easeOut(norm(loc, 0.08, 0.5));
      const dzRy = 22 * easeOut(norm(loc, 0.08, 0.5));
      ctx.save();
      ctx.globalAlpha = dza;
      ctx.fillStyle = B.dangerBg;
      ctx.strokeStyle = "#fca5a5"; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.ellipse(pathMid, pathY, dzRx, dzRy, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.restore();
      mono(ctx, "PKT_LOST", pathMid, pathY + 1, B.danger, dza, 7.5);
      // stalled packets — 2 lost (red), 2 arrived partial (blue)
      ([
        [0.14, -11, false],
        [0.26,  11, false],
        [0.72, -11, true],
        [0.88,  11, true],
      ] as [number, number, boolean][]).forEach(([pos, yOff, arrived], i) => {
        const col = arrived ? B.accent : "#fca5a5";
        const pa = a * easeOut(norm(loc, arrived ? 0.3 : 0.14, arrived ? 0.65 : 0.5));
        drawPacket(ctx, pktX(pos), pathY + yOff, col, pa, 4.5);
      });
    }
  }

  // ══════════════════════════════════════════════════════════════════════
  // SCENE 4 — Recovery / RETRANSMIT
  // ══════════════════════════════════════════════════════════════════════
  {
    const a = sceneAlpha(3, p);
    const loc = sceneLocal(3, p);
    if (a > 0) {
      drawNode(ctx, sx, midY, "SENDER", B.accent, a, 0.8);
      drawNode(ctx, rx, midY, "RECEIVER", B.muted, a, 0.4);
      // path restoring
      const pathA = a * easeOut(norm(loc, 0, 0.4));
      ctx.save();
      ctx.globalAlpha = pathA * 0.55;
      const pg2 = ctx.createLinearGradient(pathL, 0, pathR, 0);
      pg2.addColorStop(0, B.accent + "20"); pg2.addColorStop(0.5, B.accent + "88"); pg2.addColorStop(1, B.accent + "20");
      ctx.strokeStyle = pg2; ctx.lineWidth = 2; ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(pathL, pathY); ctx.lineTo(pathR, pathY); ctx.stroke();
      ctx.restore();
      // SACK NACK back
      const nackA = a * easeOut(norm(loc, 0.0, 0.35));
      dashedLine(ctx, pathR, ackY, pathL, ackY, B.danger, nackA * 0.55, [4, 3], 1);
      mono(ctx, "SACK_NACK ←", pathMid, ackY + 11, B.danger, nackA * 0.75, 7);
      // retransmit packet with RTX label
      const rtxFrac = easeInOut(norm(loc, 0.28, 0.9));
      const rtxA = a * easeOut(norm(loc, 0.28, 0.52));
      drawPacket(ctx, pktX(rtxFrac), pathY - 17, B.accent, rtxA, 5);
      mono(ctx, "RTX", pktX(rtxFrac), pathY - 29, B.accent, rtxA * 0.9, 7.5);
    }
  }

  // ══════════════════════════════════════════════════════════════════════
  // SCENE 5 — Continuation / RESUME (bitmap fill)
  // ══════════════════════════════════════════════════════════════════════
  {
    const a = sceneAlpha(4, p);
    const loc = sceneLocal(4, p);
    if (a > 0) {
      drawNode(ctx, sx, midY, "SENDER", B.muted, a, 0.3);
      const rcvA = easeOut(norm(loc, 0, 0.5));
      drawNode(ctx, rx, midY, "RECEIVER", B.success, a, rcvA * 0.8);
      drawFile(ctx, rx, midY, B.success, a * rcvA);
      // progress bar track
      solidLine(ctx, pathL, pathY, pathR, pathY, B.line, a * 0.3, 6);
      // progress bar fill
      const filled = (pathR - pathL) * easeInOut(loc);
      if (filled > 0) {
        ctx.save();
        ctx.globalAlpha = a;
        const bg = ctx.createLinearGradient(pathL, 0, pathL + filled, 0);
        bg.addColorStop(0, B.accent + "80"); bg.addColorStop(1, B.accent);
        rrect(ctx, pathL, pathY - 3, filled, 6, 3);
        ctx.fillStyle = bg; ctx.fill();
        ctx.restore();
      }
      mono(ctx, `${Math.round(easeInOut(loc) * 100)}%`, pathMid, pathY - 15, B.accent, a * 0.9, 9);
      // chunk bitmap — 20 cells
      const cols = 10, cW = 7, cH = 6;
      const bW = cols * (cW + 1);
      const bX = rx - bW / 2;
      const bY = midY + 10;
      for (let bi = 0; bi < 20; bi++) {
        const col = bi % cols;
        const row = Math.floor(bi / cols);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.fillStyle = bi / 20 < easeInOut(loc) ? B.success : B.line;
        rrect(ctx, bX + col * (cW + 1), bY + row * (cH + 2), cW, cH, 1);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // ══════════════════════════════════════════════════════════════════════
  // SCENE 6 — Verification / SHA256_OK
  // ══════════════════════════════════════════════════════════════════════
  {
    const a = sceneAlpha(5, p);
    const loc = sceneLocal(5, p);
    if (a > 0) {
      drawNode(ctx, sx, midY, "SENDER", B.success, a, 0.5);
      drawNode(ctx, rx, midY, "RECEIVER", B.success, a, easeOut(loc) * 0.9);
      drawFile(ctx, sx, midY, B.success, a * 0.65);
      drawFile(ctx, rx, midY, B.success, a * easeOut(norm(loc, 0.1, 0.5)));
      // SHA-256 verification box
      const boxA = a * easeOut(norm(loc, 0, 0.4));
      const bw = 110, bh = 46;
      const bx = pathMid - bw / 2;
      const by = pathY - bh / 2;
      ctx.save();
      ctx.globalAlpha = boxA;
      rrect(ctx, bx, by, bw, bh, 8);
      ctx.fillStyle = B.successBg; ctx.fill();
      ctx.strokeStyle = B.success; ctx.lineWidth = 1.5; ctx.setLineDash([]); ctx.stroke();
      ctx.restore();
      mono(ctx, "SHA-256", pathMid, pathY - 8, B.success, boxA, 9);
      mono(ctx, "source = received ✓", pathMid, pathY + 10, B.success, a * easeOut(norm(loc, 0.35, 0.65)), 7);
      // expanding glow rings
      const rp = norm(loc, 0.5, 1.0);
      for (let ri = 0; ri < 3; ri++) {
        const rr = (38 + ri * 26) * easeOut(rp);
        ctx.save();
        ctx.globalAlpha = a * (1 - rp) * 0.07;
        ctx.strokeStyle = B.success; ctx.lineWidth = 1; ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(pathMid, pathY, rr, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      // success baseline
      solidLine(ctx, pathL, midY + 32, pathR, midY + 32, B.success, a * easeOut(loc) * 0.3, 2);
    }
  }

  ctx.restore();
}

// ─── Reduced-motion fallback ──────────────────────────────────────────────────
function ReducedMotionFallback() {
  return (
    <section
      aria-label="Reliability in motion — protocol illustration"
      className="border-y border-line bg-surface/60"
    >
      <div className="page-shell py-20">
        <div className="eyebrow text-accent">Protocol illustration · not a live capture</div>
        <h2 className="text-3xl font-semibold sm:text-4xl mt-3 max-w-2xl">
          Reliability in motion.
        </h2>
        <p className="mt-4 max-w-2xl text-secondary">
          ZenLink transfers files reliably over unstable networks by breaking
          data into numbered packets, tracking acknowledgements with selective
          ACK ranges, retransmitting only what's missing, and verifying the
          completed file with SHA-256.
        </p>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SCENES.map((scene, i) => (
            <div key={i} className="rounded-panel border border-line bg-white p-5">
              <div className="eyebrow">{scene.eyebrow}</div>
              <div className="mt-2 font-semibold text-sm leading-snug">
                {scene.headline}
              </div>
              <p className="mt-2 text-xs text-secondary leading-relaxed">{scene.sub}</p>
              <div className="mt-3 rounded-md border border-line bg-surface px-2 py-1 font-mono text-[10px] text-muted">
                {scene.tag}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ─── Main exported component ──────────────────────────────────────────────────
export function ReliabilityStory() {
  if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return <ReducedMotionFallback />;
  }
  return <ReliabilityStoryInner />;
}

// ─── Inner (animated) component ──────────────────────────────────────────────
function ReliabilityStoryInner() {
  // Integer scene index → triggers text transition (at most 6 state changes total)
  const [sceneIndex, setSceneIndex] = useState(0);

  const outerRef        = useRef<HTMLDivElement>(null);
  const canvasRef       = useRef<HTMLCanvasElement>(null);
  const progressBarRef  = useRef<HTMLDivElement>(null);
  const sceneNumRef     = useRef<HTMLSpanElement>(null);
  const rafRef          = useRef<number | null>(null);
  const timeStartRef    = useRef<number | null>(null);
  const lastPRef        = useRef(-1);
  const lastSceneRef    = useRef(-1);

  // Dot span refs — written to directly (not via React state)
  const dotRefs = useRef<(HTMLSpanElement | null)[]>([]);

  const updateDots = useCallback((idx: number) => {
    dotRefs.current.forEach((el, i) => {
      if (!el) return;
      el.style.backgroundColor = i === idx ? "#0e7490" : "#e6e2d9";
      el.style.transform = i === idx ? "scale(1.5)" : "scale(1)";
    });
  }, []);

  // ── RAF loop ────────────────────────────────────────────────────────────
  const tick = useCallback((ts: number) => {
    rafRef.current = null;
    if (timeStartRef.current === null) timeStartRef.current = ts;
    const t = (ts - timeStartRef.current) / 1000;

    const outer = outerRef.current;
    const canvas = canvasRef.current;
    if (!outer || !canvas) return;

    // Compute scroll progress
    const rect = outer.getBoundingClientRect();
    const viewH = window.innerHeight;
    const scrollable = rect.height - viewH;
    const rawP = scrollable > 0 ? clamp(-rect.top / scrollable, 0, 1) : 0;
    const p = rawP * SCENE_COUNT;   // continuous [0, SCENE_COUNT]

    const si = clamp(Math.floor(p), 0, SCENE_COUNT - 1);
    const isScene2 = si === 1;
    const pChanged = Math.abs(p - lastPRef.current) > 0.003;

    if (pChanged || isScene2) {
      lastPRef.current = p;

      // Resize canvas to match CSS display size (DPR-aware)
      const cr = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const cw = Math.round(cr.width * dpr);
      const ch = Math.round(cr.height * dpr);
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }

      drawFrame(canvas, p, t);

      // DOM writes (no React)
      if (progressBarRef.current) progressBarRef.current.style.width = `${rawP * 100}%`;
      if (sceneNumRef.current) sceneNumRef.current.textContent = `${si + 1} / ${SCENE_COUNT}`;

      if (si !== lastSceneRef.current) {
        lastSceneRef.current = si;
        setSceneIndex(si);
        updateDots(si);
      }
    }

    rafRef.current = requestAnimationFrame(tick);
  }, [updateDots]);

  useEffect(() => {
    // Kick off initial dots state
    updateDots(0);
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [tick, updateDots]);

  const scene = SCENES[sceneIndex];

  return (
    <section
      aria-label="Reliability in motion — protocol illustration"
      className="relative"
      style={{ height: `${SCROLL_VH}vh` }}
      ref={outerRef}
    >
      {/* ── sticky viewport ───────────────────────────────────────────────── */}
      <div
        className="sticky top-0 h-screen overflow-hidden bg-canvas flex flex-col"
        style={{ willChange: "contents" }}
      >
        {/* ── top bar ───────────────────────────────────────────────────── */}
        <div className="shrink-0 flex items-center justify-between px-5 sm:px-8 pt-3 pb-2.5 border-b border-line/60">
          <span className="font-mono text-[9px] sm:text-[10px] uppercase tracking-widest text-muted select-none">
            Protocol illustration · not a live packet capture
          </span>
          <span ref={sceneNumRef} className="font-mono text-[10px] text-muted tabular-nums" />
        </div>

        {/* ── progress rail ─────────────────────────────────────────────── */}
        <div className="shrink-0 h-[2px] bg-line/40 w-full overflow-hidden">
          <div
            ref={progressBarRef}
            className="h-full bg-accent"
            style={{ width: "0%", transition: "width 0.06s linear" }}
          />
        </div>

        {/* ── main content split ────────────────────────────────────────── */}
        {/*
            Mobile:  canvas on top, text below (stacked)
            Desktop: text on left, canvas on right (side-by-side)
        */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row">

          {/* ── text panel ─────────────────────────────────────────────── */}
          <div className="flex flex-col justify-center px-6 sm:px-10 lg:px-14 xl:px-16 py-5 lg:py-8 order-2 lg:order-1 lg:w-[440px] xl:w-[480px] shrink-0 border-t border-line/40 lg:border-t-0 lg:border-r lg:border-line/40">
            <div
              className="eyebrow transition-all duration-300"
              style={{ color: scene.color }}
            >
              {scene.eyebrow}
            </div>
            <h2 className="mt-3 text-xl sm:text-2xl lg:text-3xl font-semibold leading-tight tracking-tight max-w-xs sm:max-w-sm transition-all duration-300">
              {scene.headline}
            </h2>
            <p className="mt-3 text-secondary text-sm leading-relaxed max-w-xs sm:max-w-sm transition-all duration-300">
              {scene.sub}
            </p>
            <div className="mt-5">
              <code
                className="inline-block rounded-md border border-line bg-surface px-3 py-1.5 font-mono text-[11px] text-muted transition-all duration-300"
                style={{ borderColor: scene.color + "30" }}
              >
                {scene.tag}
              </code>
            </div>
            {/* scene progress dots */}
            <div className="mt-6 flex gap-2 items-center" aria-hidden="true">
              {SCENES.map((_, i) => (
                <span
                  key={i}
                  ref={(el) => { dotRefs.current[i] = el; }}
                  className="h-1.5 w-1.5 rounded-full"
                  style={{
                    backgroundColor: "#e6e2d9",
                    transition: "background-color 0.3s cubic-bezier(0.22,1,0.36,1), transform 0.3s cubic-bezier(0.22,1,0.36,1)",
                  }}
                />
              ))}
            </div>
          </div>

          {/* ── canvas panel ───────────────────────────────────────────── */}
          <div className="flex-1 min-h-0 flex items-center justify-center p-4 sm:p-6 order-1 lg:order-2 bg-surface/25">
            <canvas
              ref={canvasRef}
              className="rounded-2xl"
              style={{
                display: "block",
                width: "100%",
                height: "100%",
                maxWidth: "820px",
                maxHeight: "440px",
                objectFit: "contain",
              }}
              aria-hidden="true"
            />
          </div>
        </div>

        {/* ── scroll hint ───────────────────────────────────────────────── */}
        <div
          className="shrink-0 flex items-center justify-center gap-2 py-2 select-none"
          aria-hidden="true"
        >
          <svg
            width="10" height="14" viewBox="0 0 10 14"
            className="text-muted opacity-60"
            style={{ animation: "rs-bounce 1.5s ease-in-out infinite" }}
          >
            <rect x="3.5" y="2" width="3" height="6" rx="1.5" fill="currentColor" opacity="0.5" />
            <rect x="1" y="0" width="8" height="12" rx="4" fill="none" stroke="currentColor" strokeWidth="1.2" />
            <path d="M5 10 L3 13 L5 12 L7 13 Z" fill="currentColor" opacity="0.4" />
          </svg>
          <span className="font-mono text-[9px] uppercase tracking-widest text-muted opacity-60">
            Scroll to advance
          </span>
        </div>
      </div>

      {/* Inline keyframe for the bounce SVG (Tailwind animate-bounce uses translate which clips) */}
      <style>{`
        @keyframes rs-bounce {
          0%, 100% { transform: translateY(0); }
          50%       { transform: translateY(3px); }
        }
      `}</style>
    </section>
  );
}
