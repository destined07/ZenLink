/**
 * HeroBackdrop — the fluted glass backdrop behind the hero, rendered on WebGL
 * from a 424×642 weights texture. Slanted glass strips catch cyan, pale
 * cyan and black rows; the whole sheet rises into place on mount and drifts
 * slowly afterwards. Pauses offscreen / in hidden tabs, draws one static frame
 * under prefers-reduced-motion, and degrades to the CSS glow already behind
 * it when WebGL is unavailable.
 */
import { useEffect, useRef } from "react";

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform vec2 uRes;
uniform float uTime;
uniform float uWaveTime;
uniform float uHueTime;
uniform float uDrift;
uniform float uWave;
uniform float uWaveScale;
uniform float uHue;
uniform float uHueOffset;
uniform vec3 uRows;
uniform vec4 uWindow;
uniform vec2 uRise;
uniform float uTilt;
uniform float uSwell;
uniform float uFlare;
uniform float uHold;
uniform float uStripScale;
uniform float uFlute;
uniform sampler2D uWeights;

const vec2 ACROSS = vec2(0.9659258, 0.2588190);
const vec2 ALONG = vec2(-0.2588190, 0.9659258);
const vec2 ORIGIN = vec2(-20.866455, -632.0);
const vec2 FRAME = vec2(1440.0, 1024.0);
const float PITCH = 63.0;
const float MARGIN = 128.0;
const vec2 TEX = vec2(424.0, 642.0);
const float ROWS = 320.0;
const vec3 GROUND = vec3(0.965, 0.97, 0.968);
const vec3 ORANGE_LIGHT = vec3(0.35, 0.93, 1.0);
const vec3 ORANGE = vec3(0.0, 0.72, 0.88);
const vec3 BLUE = vec3(0.015, 0.035, 0.05);

vec3 hue(vec3 c, float angle) {
  const vec3 k = vec3(0.57735);
  float co = cos(angle);
  return clamp(
    c * co + cross(k, c) * sin(angle) + k * dot(k, c) * (1.0 - co),
    0.0,
    1.0
  );
}

const vec3 ROW_C0 = vec3(1004.601, 1178.19, 1291.21);
const vec3 ROW_C1 = vec3(-788.121, -971.789, -1031.385);
const vec3 ROW_C2 = vec3(1462.781, 1637.102, 1326.045);
const vec3 ROW_C3 = vec3(-1464.748, -1439.505, -1016.889);
const vec3 ROW_C4 = vec3(364.895, 372.794, 353.727);
const float ROWS_BASE = 1400.0;

float rowSource(vec2 q) {
  float t = clamp(q.x / FRAME.x, 0.0, 1.0);
  vec3 e = ROW_C0 + t * (ROW_C1 + t * (ROW_C2 + t * (ROW_C3 + t * ROW_C4)));
  e.z = min(e.z, ROWS_BASE - 1.0);
  e.y = min(e.y, e.z - 1.0);
  e.x = min(e.x, e.y - 1.0);
  vec3 rows = uRows * (1.0 + uFlare * smoothstep(0.45, 1.0, t));
  float d2 = ROWS_BASE - (ROWS_BASE - e.z) * rows.z;
  float d1 = d2 - (e.z - e.y) * rows.y;
  float d0 = d1 - (e.y - e.x) * rows.x;
  if (q.y >= ROWS_BASE) return q.y;
  if (q.y >= d2) return e.z + (q.y - d2) / rows.z;
  if (q.y >= d1) return e.y + (q.y - d1) / rows.y;
  if (q.y >= d0) return e.x + (q.y - d0) / rows.x;
  return e.x - (d0 - q.y);
}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  vec2 visible = uWindow.zw;
  vec2 f = uWindow.xy + vUv * visible;

  vec2 drift = vec2(sin(uTime * 0.07), cos(uTime * 0.05) * 0.57) * uDrift;
  vec2 w = f * uWaveScale;
  drift += vec2(
    sin(w.y * 0.0042 + uWaveTime * 0.8) + 0.6 * sin(w.x * 0.0031 - uWaveTime * 0.6),
    sin(w.x * 0.0037 + uWaveTime * 0.7) + 0.6 * sin(w.y * 0.0029 + uWaveTime * 0.5)
  ) * uWave;
  float shift = uHueOffset + uHue * sin(uHueTime * 0.35 + f.x * 0.0012 - f.y * 0.0008);
  vec3 orangeLight = hue(ORANGE_LIGHT, shift);
  vec3 orange = hue(ORANGE, shift);
  vec3 blue = hue(BLUE, shift);

  float footprint = visible.y / uRes.y;
  vec3 color = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 g = f + ACROSS * (float(i) - 1.5) * 0.25 * footprint;
    float across = mod(dot(g * uStripScale - ORIGIN, ACROSS), PITCH);
    float bin = across * 4.0 / TEX.x;
    vec4 profile = texture2D(uWeights, vec2(bin, (2.0 * ROWS + 0.5) / TEX.y));
    float lift = texture2D(uWeights, vec2(bin, (2.0 * ROWS + 1.5) / TEX.y)).r;
    vec2 offset = (profile.rg - 0.5) * 128.0 * uFlute;
    vec2 q = g + ACROSS * offset.x + ALONG * offset.y + drift - uRise;
    q.y += uTilt * clamp(q.x / FRAME.x, 0.0, 1.0);
    q.y += uSwell * sin(q.x * 0.0057 + 0.45 * sin(uWaveTime * 0.25));
    q.y = rowSource(q);
    q.x = mix(q.x, min(q.x, FRAME.x - 160.0), uHold);
    vec2 t = (q + MARGIN) / 4.0 / TEX;
    t.y = clamp(t.y, 0.5 / TEX.y, (ROWS - 0.5) / TEX.y);
    vec3 abc = texture2D(uWeights, t).rgb;
    float white = texture2D(uWeights, t + vec2(0.0, ROWS / TEX.y)).r;
    float ground = max(0.0, 1.0 - abc.r - abc.g - abc.b - white);
    vec3 backdrop = GROUND * ground + white * vec3(0.97, 0.995, 1.0) + orangeLight * abc.r + orange * abc.g + blue * abc.b;
    color += mix(backdrop, profile.b * backdrop + lift, uFlute) * 0.25;
  }

  color += (hash(floor(vUv * uRes)) - 0.5) / 255.0;
  gl_FragColor = vec4(color, 1.0);
}
`;

// Home hero parameter set: panel view, slow rise on mount, warm flare right.
const FRAME_W = 1440;
const FRAME_H = 1024;
const SPAN = 0.7428571428571429;
const STRIP = 56;
const STRIP_PITCH = 63;
const TILT = 420;
const SWELL = 150;
const FLARE = 0.3;
const RISE_X = -0.258819;
const RISE_Y = 0.9659258;
const DRIFT = 18;
const WAVE = 20;
const WAVE_SCALE = 1;
const SPEED = 1.6;
const HUE_DEG = 9;
const HUE_SPEED = 0.95;

type GL = WebGLRenderingContext;

function compile(gl: GL, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("shader allocation failed");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) ?? "shader compile failed");
  }
  return shader;
}

function riseOffset(ms: number): number {
  return 640 * Math.pow(1 - Math.min(1, ms / 2200), 3);
}

export function HeroBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { antialias: false, premultipliedAlpha: false });
    if (!gl) return;

    let program: WebGLProgram | null = null;
    let raf = 0;
    let disposed = false;
    let running = false;
    let ready = false;
    let offscreen = false;
    let elapsed = 0;
    let riseMs = 0;
    let last = performance.now();
    let time = 0;
    let waveTime = 0;
    let hueTime = 0;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let resizeObserver: ResizeObserver | null = null;
    let intersectionObserver: IntersectionObserver | null = null;

    const uniforms: Record<string, WebGLUniformLocation | null> = {};

    const frame = (now: number) => {
      raf = 0;
      if (!running || disposed || !program) return;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      if (!reduced.matches) {
        time += dt * SPEED;
        waveTime += dt * SPEED;
        hueTime += dt * SPEED * HUE_SPEED;
        riseMs += dt * 1000;
      }
      draw(now);
      raf = window.requestAnimationFrame(frame);
    };

    const draw = (_now: number) => {
      if (!program) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      if (!cw || !ch) return;
      const width = Math.round(cw * dpr);
      const height = Math.round(ch * dpr);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.useProgram(program);

      // panel projection: the frame's right side spans SPAN of the canvas width
      const scale = FRAME_W / (cw * SPAN);
      const windowW = cw * scale;
      const windowH = ch * scale;

      const rise = reduced.matches ? 0 : riseOffset(riseMs);
      gl.uniform2f(uniforms.uRes, width, height);
      gl.uniform1f(uniforms.uTime, time);
      gl.uniform1f(uniforms.uWaveTime, waveTime);
      gl.uniform1f(uniforms.uHueTime, hueTime);
      gl.uniform1f(uniforms.uDrift, DRIFT);
      gl.uniform1f(uniforms.uWave, WAVE);
      gl.uniform1f(uniforms.uWaveScale, WAVE_SCALE);
      gl.uniform1f(uniforms.uHue, (HUE_DEG * Math.PI) / 180);
      gl.uniform1f(uniforms.uHueOffset, 0);
      gl.uniform1f(uniforms.uFlute, 1);
      gl.uniform4f(uniforms.uWindow, 0, 0, windowW, windowH);
      gl.uniform3f(uniforms.uRows, 1, 1, 1);
      gl.uniform2f(uniforms.uRise, RISE_X * rise, RISE_Y * rise);
      gl.uniform1f(uniforms.uTilt, TILT);
      gl.uniform1f(uniforms.uSwell, SWELL);
      gl.uniform1f(uniforms.uFlare, FLARE);
      gl.uniform1f(uniforms.uHold, 1);
      const stripScale = windowW / cw;
      gl.uniform1f(uniforms.uStripScale, STRIP > 0 ? STRIP_PITCH / (STRIP * stripScale) : 1);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      canvas.setAttribute("data-drawn", "");
    };

    const sync = () => {
      const shouldRun = ready && !offscreen && !document.hidden && !reduced.matches;
      if (shouldRun && !running) {
        running = true;
        last = performance.now();
        raf = window.requestAnimationFrame(frame);
      } else if (!shouldRun && running) {
        running = false;
        if (raf) window.cancelAnimationFrame(raf);
        raf = 0;
        if (ready) draw(performance.now());
      }
    };

    const onResize = () => {
      if (ready) draw(performance.now());
      sync();
    };

    const init = () => {
      if (disposed) return;
      try {
        const vertex = compile(gl, gl.VERTEX_SHADER, VERT);
        const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAG);
        const prog = gl.createProgram();
        if (!prog) throw new Error("program allocation failed");
        gl.attachShader(prog, vertex);
        gl.attachShader(prog, fragment);
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
          throw new Error(gl.getProgramInfoLog(prog) ?? "program link failed");
        }
        program = prog;
        gl.useProgram(prog);

        const buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const pos = gl.getAttribLocation(prog, "aPos");
        gl.enableVertexAttribArray(pos);
        gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);

        for (const name of [
          "uRes", "uTime", "uWaveTime", "uHueTime", "uDrift", "uWave", "uWaveScale",
          "uHue", "uHueOffset", "uRows", "uWindow", "uRise", "uTilt", "uSwell",
          "uFlare", "uHold", "uStripScale", "uFlute",
        ]) {
          uniforms[name] = gl.getUniformLocation(prog, name);
        }
        gl.uniform1i(gl.getUniformLocation(prog, "uWeights"), 0);

        const texture = gl.createTexture();
        const image = new Image();
        image.onload = () => {
          if (disposed) return;
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, texture);
          gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          ready = true;
          last = performance.now();
          draw(last);
          canvas.setAttribute("data-ready", "");
          resizeObserver?.observe(canvas);
          sync();
        };
        image.onerror = () => {
          canvas.setAttribute("data-failed", "");
        };
        image.src = "/glass-weights.png";
      } catch {
        canvas.setAttribute("data-failed", "");
      }
    };

    const onVisibility = () => sync();
    const onReduced = () => sync();

    const onContextLost = (event: Event) => {
      event.preventDefault();
      running = false;
      if (raf) window.cancelAnimationFrame(raf);
      raf = 0;
      ready = false;
    };
    const onContextRestored = () => {
      ready = false;
      init();
    };

    canvas.addEventListener("webglcontextlost", onContextLost);
    canvas.addEventListener("webglcontextrestored", onContextRestored);
    reduced.addEventListener("change", onReduced);
    document.addEventListener("visibilitychange", onVisibility);

    if (typeof IntersectionObserver === "function") {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          offscreen = !(entries[0]?.isIntersecting ?? true);
          sync();
        },
        { rootMargin: "120px 0px" },
      );
      intersectionObserver.observe(canvas);
    }
    if (typeof ResizeObserver === "function") {
      resizeObserver = new ResizeObserver(onResize);
    }

    init();

    return () => {
      disposed = true;
      running = false;
      if (raf) window.cancelAnimationFrame(raf);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      reduced.removeEventListener("change", onReduced);
      document.removeEventListener("visibilitychange", onVisibility);
      const ext = gl.getExtension("WEBGL_lose_context");
      ext?.loseContext();
    };
  }, []);

  return <canvas ref={canvasRef} className="ob-glass" aria-hidden="true" />;
}
