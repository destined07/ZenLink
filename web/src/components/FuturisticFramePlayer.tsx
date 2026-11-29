/**
 * FuturisticFramePlayer — 3D Futuristic Frame Animation Section.
 *
 * Renders 159 sequentially generated 3D frames (ezgif-frame-001.png to ezgif-frame-159.png)
 * driven by the user's scroll position.
 *
 * Architecture:
 * - 350vh outer container provides smooth, granular scroll travel.
 * - Sticky full-screen inner container pins during scroll.
 * - Double-pass preloading: keyframes load first to eliminate initial stutter,
 *   followed by full background preloading.
 * - Canvas 2D renderer scales to devicePixelRatio, maintaining 16:9 aspect ratio.
 * - Nearest-frame fallback ensures zero blank frames or flickering during fast scrubs.
 * - Synchronized subtle ZenLink narrative overlays complement the product film.
 * - Bidirectional: scrolls smoothly forward and backward.
 * - Accessible: respects prefers-reduced-motion.
 */

import { useEffect, useRef, useState, useCallback } from "react";

const TOTAL_FRAMES = 159;
const SCROLL_CONTAINER_VH = 350;

// Narrative phases mapped to scroll progression [0, 1]
const PHASES = [
  {
    range: [0, 0.25],
    phase: "01",
    eyebrow: "Spatial Architecture",
    headline: "Engineered for hostile network topologies.",
    sub: "A kinetic visualization of ZenLink's transport pipeline moving datagrams through simulated high-latency channels.",
    tag: "3D_KINETIC_FLOW",
  },
  {
    range: [0.25, 0.55],
    phase: "02",
    eyebrow: "Datagram Assembly",
    headline: "Uninterrupted transfer at wire rate.",
    sub: "Every chunk is addressed with persistent offsets and dynamic sequence markers, preserving pipeline velocity.",
    tag: "STREAM_DISPATCH",
  },
  {
    range: [0.55, 0.8],
    phase: "03",
    eyebrow: "Autonomous Recovery",
    headline: "Adaptive recovery without restarting.",
    sub: "Selective acknowledgement ranges expose missing packets instantly. Only damaged chunks are retransmitted.",
    tag: "ZERO_RESTART",
  },
  {
    range: [0.8, 1.0],
    phase: "04",
    eyebrow: "Cryptographic Convergence",
    headline: "Deterministic SHA-256 verification.",
    sub: "The receiver confirms complete assembly against source digests before releasing the file to storage.",
    tag: "SHA256_VERIFIED",
  },
];

function getFrameUrl(index: number): string {
  const num = String(index + 1).padStart(3, "0");
  return `/frames/ezgif-frame-${num}.png`;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function FuturisticFramePlayer() {
  const [prefersReduced, setPrefersReduced] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const media = window.matchMedia("(prefers-reduced-motion: reduce)");
      setPrefersReduced(media.matches);
      const listener = (e: MediaQueryListEvent) => setPrefersReduced(e.matches);
      media.addEventListener("change", listener);
      return () => media.removeEventListener("change", listener);
    }
  }, []);

  if (prefersReduced) {
    return <ReducedMotionView />;
  }

  return <ScrollDrivenPlayer />;
}

function ScrollDrivenPlayer() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const frameCounterRef = useRef<HTMLSpanElement>(null);

  // Overlay text refs for zero-re-render DOM updates
  const phaseNumRef = useRef<HTMLSpanElement>(null);
  const eyebrowRef = useRef<HTMLDivElement>(null);
  const headlineRef = useRef<HTMLHeadingElement>(null);
  const subRef = useRef<HTMLParagraphElement>(null);
  const tagRef = useRef<HTMLElement>(null);

  const [loadPercent, setLoadPercent] = useState(0);
  const [isLoaded, setIsLoaded] = useState(false);

  // Image cache
  const framesRef = useRef<(HTMLImageElement | null)[]>(new Array(TOTAL_FRAMES).fill(null));
  const currentRenderedIndex = useRef(-1);
  const lastPhaseIndex = useRef(-1);
  const rafRef = useRef<number | null>(null);

  // Draw a frame onto the canvas, fitting 16:9 nicely
  const drawFrame = useCallback((frameIdx: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    // Find requested frame or closest loaded frame
    let img = framesRef.current[frameIdx];
    if (!img || !img.complete || img.naturalWidth === 0) {
      // Find nearest loaded frame
      let closestDist = Infinity;
      let closestIdx = -1;
      for (let i = 0; i < TOTAL_FRAMES; i++) {
        const candidate = framesRef.current[i];
        if (candidate && candidate.complete && candidate.naturalWidth > 0) {
          const dist = Math.abs(i - frameIdx);
          if (dist < closestDist) {
            closestDist = dist;
            closestIdx = i;
          }
        }
      }
      if (closestIdx !== -1) {
        img = framesRef.current[closestIdx];
      }
    }

    if (!img || !img.complete || img.naturalWidth === 0) return;

    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.round((canvas.clientWidth || 1280) * dpr);
    const targetH = Math.round((canvas.clientHeight || 720) * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const cw = canvas.width;
    const ch = canvas.height;

    const imgW = img.naturalWidth;
    const imgH = img.naturalHeight;

    // Calculate "contain" aspect ratio
    const scale = Math.min(cw / imgW, ch / imgH);
    const renderW = imgW * scale;
    const renderH = imgH * scale;
    const offsetX = (cw - renderW) / 2;
    const offsetY = (ch - renderH) / 2;

    // Clear background
    ctx.fillStyle = "#0c0d10";
    ctx.fillRect(0, 0, cw, ch);

    // Draw scaled frame
    ctx.drawImage(img, offsetX, offsetY, renderW, renderH);
    currentRenderedIndex.current = frameIdx;
  }, []);

  // Update text overlays based on progress
  const updateOverlay = useCallback((progress: number) => {
    let phaseIdx = PHASES.findIndex((p) => progress >= p.range[0] && progress <= p.range[1]);
    if (phaseIdx === -1) phaseIdx = progress > 0.5 ? PHASES.length - 1 : 0;

    if (phaseIdx !== lastPhaseIndex.current) {
      lastPhaseIndex.current = phaseIdx;
      const data = PHASES[phaseIdx];
      if (phaseNumRef.current) phaseNumRef.current.textContent = data.phase;
      if (eyebrowRef.current) eyebrowRef.current.textContent = data.eyebrow;
      if (headlineRef.current) headlineRef.current.textContent = data.headline;
      if (subRef.current) subRef.current.textContent = data.sub;
      if (tagRef.current) tagRef.current.textContent = data.tag;
    }
  }, []);

  // Preload frames: keyframes first, then remaining
  useEffect(() => {
    let mounted = true;
    let loadedCount = 0;

    const handleFrameLoad = () => {
      if (!mounted) return;
      loadedCount++;
      const pct = Math.round((loadedCount / TOTAL_FRAMES) * 100);
      setLoadPercent(pct);

      if (loadedCount >= TOTAL_FRAMES) {
        setIsLoaded(true);
      }
    };

    // 1. Immediately load frame 0 for instant display
    const firstImg = new Image();
    firstImg.src = getFrameUrl(0);
    firstImg.onload = () => {
      if (!mounted) return;
      framesRef.current[0] = firstImg;
      drawFrame(0);
      handleFrameLoad();
    };

    // 2. Load keyframes (every 8th frame)
    const keyframes: number[] = [];
    for (let i = 1; i < TOTAL_FRAMES; i += 8) {
      keyframes.push(i);
    }

    // 3. Remaining frames
    const remaining: number[] = [];
    for (let i = 1; i < TOTAL_FRAMES; i++) {
      if (i % 8 !== 0) remaining.push(i);
    }

    // Load keyframes first
    keyframes.forEach((idx) => {
      const img = new Image();
      img.src = getFrameUrl(idx);
      img.onload = () => {
        if (!mounted) return;
        framesRef.current[idx] = img;
        handleFrameLoad();
      };
      img.onerror = handleFrameLoad;
    });

    // Load remaining frames with small stagger to avoid thread choke
    const timeoutId = setTimeout(() => {
      if (!mounted) return;
      remaining.forEach((idx) => {
        const img = new Image();
        img.src = getFrameUrl(idx);
        img.onload = () => {
          if (!mounted) return;
          framesRef.current[idx] = img;
          handleFrameLoad();
        };
        img.onerror = handleFrameLoad;
      });
    }, 150);

    return () => {
      mounted = false;
      clearTimeout(timeoutId);
    };
  }, [drawFrame]);

  const lastProgressRef = useRef(-1);

  // Continuous RAF loop matching ReliabilityStory pattern
  const tick = useCallback(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (container && canvas) {
      const rect = container.getBoundingClientRect();
      const vh = window.innerHeight;
      const scrollableHeight = rect.height - vh;
      const rawProgress = scrollableHeight > 0 ? clamp(-rect.top / scrollableHeight, 0, 1) : 0;

      if (Math.abs(rawProgress - lastProgressRef.current) > 0.001 || lastProgressRef.current === -1) {
        lastProgressRef.current = rawProgress;

        const targetFrame = Math.min(TOTAL_FRAMES - 1, Math.floor(rawProgress * TOTAL_FRAMES));

        drawFrame(targetFrame);
        updateOverlay(rawProgress);

        if (progressBarRef.current) {
          progressBarRef.current.style.width = `${rawProgress * 100}%`;
        }
        if (frameCounterRef.current) {
          frameCounterRef.current.textContent = `FRAME ${String(targetFrame + 1).padStart(3, "0")} / ${TOTAL_FRAMES}`;
        }
      }
    }

    rafRef.current = requestAnimationFrame(tick);
  }, [drawFrame, updateOverlay]);

  useEffect(() => {
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [tick]);

  return (
    <section
      ref={containerRef}
      className="relative w-full bg-[#0c0d10] text-[#fcfcfd]"
      style={{ height: `${SCROLL_CONTAINER_VH}vh` }}
      aria-label="3D Futuristic protocol simulation"
    >
      {/* Sticky full-screen viewport */}
      <div className="sticky top-0 h-screen w-full overflow-hidden flex flex-col justify-between">
        {/* Top Header Bar */}
        <div className="z-20 flex items-center justify-between border-b border-white/10 bg-[#0c0d10]/80 px-6 py-3 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <span className="h-2 w-2 rounded-full bg-[#2563EB] animate-pulse" />
            <span className="font-mono text-[10px] uppercase tracking-widest text-white/70">
              3D Protocol Engine · Kinetic Simulation
            </span>
          </div>

          <div className="flex items-center gap-4">
            {!isLoaded && (
              <span className="font-mono text-[10px] text-white/50">
                Buffering frames: {loadPercent}%
              </span>
            )}
            <span
              ref={frameCounterRef}
              className="rounded border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[11px] tabular-nums text-white/80"
            >
              FRAME 001 / {TOTAL_FRAMES}
            </span>
          </div>
        </div>

        {/* Progress indicator rail */}
        <div className="z-20 h-[2px] w-full bg-white/10">
          <div
            ref={progressBarRef}
            className="h-full bg-[#2563EB] transition-none"
            style={{ width: "0%" }}
          />
        </div>

        {/* Center Canvas Stage with subtle narrative overlay */}
        <div className="relative flex-1 flex items-center justify-center p-4 sm:p-8 overflow-hidden">
          {/* Main 3D Canvas */}
          <canvas
            ref={canvasRef}
            className="h-full w-full max-w-6xl max-h-[75vh] rounded-2xl border border-white/10 shadow-2xl object-contain bg-black"
            aria-label="3D animated visualization of packet transport"
          />

          {/* Floating HUD narrative card (bottom-left desktop, bottom mobile) */}
          <div className="pointer-events-none absolute bottom-8 left-8 right-8 sm:right-auto sm:max-w-md z-10">
            <div className="rounded-xl border border-white/15 bg-[#0c0d10]/85 p-5 sm:p-6 backdrop-blur-xl shadow-2xl">
              <div className="flex items-center justify-between gap-2">
                <div
                  ref={eyebrowRef}
                  className="font-mono text-[11px] font-semibold uppercase tracking-widest text-[#60a5fa]"
                >
                  {PHASES[0].eyebrow}
                </div>
                <span
                  ref={phaseNumRef}
                  className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/60"
                >
                  {PHASES[0].phase}
                </span>
              </div>

              <h3
                ref={headlineRef}
                className="mt-2 font-display text-lg sm:text-xl font-semibold leading-snug tracking-tight text-white"
              >
                {PHASES[0].headline}
              </h3>

              <p
                ref={subRef}
                className="mt-2 text-xs sm:text-sm text-white/70 leading-relaxed"
              >
                {PHASES[0].sub}
              </p>

              <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
                <code
                  ref={tagRef}
                  className="font-mono text-[10px] text-white/50"
                >
                  {PHASES[0].tag}
                </code>
                <span className="font-mono text-[9px] uppercase tracking-wider text-[#2563EB]">
                  Scroll-Linked Sync
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom hint bar */}
        <div className="z-20 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0c0d10]/90 px-6 py-3 text-sm text-white/60">
          <span className="min-w-0 font-mono text-[13px] leading-relaxed tracking-wide text-white/75 sm:text-sm">
            Scroll down to advance simulation · Scroll up to reverse
          </span>
          <div className="flex items-center gap-2">
            <span className="inline-block animate-bounce text-[#60a5fa]">↓</span>
            <span className="font-mono text-[10px] uppercase tracking-widest text-white/70">
              Interactive 3D Reel
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

function ReducedMotionView() {
  const [activeFrame, setActiveFrame] = useState(0);

  return (
    <section className="bg-[#0c0d10] py-20 px-6 text-[#fcfcfd]">
      <div className="mx-auto max-w-5xl">
        <div className="eyebrow text-[#60a5fa] mb-2">3D Protocol Engine · Kinetic Simulation</div>
        <h2 className="font-display text-3xl font-semibold sm:text-4xl text-white">
          A three-dimensional look at wire reliability.
        </h2>
        <p className="mt-4 max-w-2xl text-white/70">
          This 3D sequence visualizes how ZenLink handles continuous datagram dispatch, packet recovery, and SHA-256 integrity verification across unstable connections.
        </p>

        <div className="mt-10 overflow-hidden rounded-2xl border border-white/15 bg-black shadow-2xl">
          <img
            src={getFrameUrl(activeFrame)}
            alt={`Frame ${activeFrame + 1}`}
            className="w-full h-auto aspect-video object-contain"
          />
        </div>

        <div className="mt-6 flex items-center justify-between gap-4">
          <span className="font-mono text-xs text-white/60">
            Frame {activeFrame + 1} of {TOTAL_FRAMES}
          </span>
          <input
            type="range"
            min={0}
            max={TOTAL_FRAMES - 1}
            value={activeFrame}
            onChange={(e) => setActiveFrame(Number(e.target.value))}
            className="w-64 accent-[#2563EB]"
            aria-label="Frame scrubber"
          />
        </div>
      </div>
    </section>
  );
}
