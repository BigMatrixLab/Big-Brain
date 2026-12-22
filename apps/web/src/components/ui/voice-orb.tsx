"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, type CSSProperties } from "react";

/**
 * Voice Orb
 * Ported to React from the original Custom Element by aqualang89 / Ship Notes
 * (https://x.com/shipnotesai, https://github.com/aqualang89/shipnotes-components).
 * Local audio analysis, no dependencies. MIT licensed, see the original repo's LICENSE.
 *
 * Shader math, particle layout and audio analysis follow the original `voice-orb.js`; the lifecycle is translated
 * to React hooks and the Shadow DOM markup is two stacked canvases.
 *
 * Big Brain changes: the colour comes from one CSS colour (`color`, the theme accent by default) instead of the fixed
 * per-state palette, and follows the theme when it changes; `level` feeds a microphone level (0 to 100) when no
 * audio node is connected.
 */

export type VoiceOrbStateName = "idle" | "listening" | "thinking" | "speaking";

export interface VoiceOrbHandle {
  /** Attach a MediaStream, HTMLMediaElement or AudioNode for live analysis. */
  connect(source: MediaStream | HTMLMediaElement | AudioNode): Promise<VoiceOrbHandle>;
  /** Detach the current audio tap. */
  disconnect(): void;
  /** Render one deterministic frame for video export. */
  renderAt(time: number, options?: { weights?: number[]; bands?: number[]; onset?: number }): void;
  readonly bands: number[];
  readonly audioContext: AudioContext | null;
  readonly renderer: "webgl" | "canvas2d";
}

export interface VoiceOrbProps {
  /** idle | listening | thinking | speaking. Default "idle". */
  state?: VoiceOrbStateName;
  /** Any CSS colour, CSS variables included. Default "var(--accent)": the orb follows the theme's primary colour. */
  color?: string;
  /** A level from 0 to 100, read every frame, used when no audio source is connected (for example a mic meter). */
  level?: () => number;
  /**
   * An audio node to analyse (loudness by band, and pitch), checked twice a second so a new microphone is picked up.
   * Returning null disconnects. Used before `level`.
   */
  source?: () => AudioNode | null;
  /** Fixed particle count (200-20000). Omit for automatic quality (12000 desktop / 6000 coarse pointer, canvas2d-capped). */
  particles?: number;
  /** Freezes the live animation loop; use with renderAt() for deterministic frames. */
  recording?: boolean;
  /** Fills the sphere with an opaque, deep shade of the colour, so nothing behind the orb shows through it. */
  solid?: boolean;
  className?: string;
  style?: CSSProperties;
}

type AudioRig = {
  context: AudioContext;
  node: AudioNode;
  analyser: AnalyserNode;
  mute: GainNode;
  owned: boolean;
  data: Float32Array<ArrayBuffer>;
  wave: Float32Array<ArrayBuffer>;
};

/**
 * The voice's pitch (fundamental frequency) in Hz by autocorrelation over the speaking range (70 to 400 Hz), or 0 when
 * the signal is too quiet or has no clear period.
 */
function detectPitch(wave: Float32Array, sampleRate: number): number {
  const n = Math.min(wave.length, 1024);
  let energy = 0;
  for (let k = 0; k < n; k++) energy += wave[k]! * wave[k]!;
  if (Math.sqrt(energy / n) < 0.01) return 0;
  const minLag = Math.floor(sampleRate / 400);
  const maxLag = Math.min(Math.floor(sampleRate / 70), wave.length - n);
  let best = 0;
  let bestLag = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    for (let k = 0; k < n; k++) sum += wave[k]! * wave[k + lag]!;
    if (sum > best) {
      best = sum;
      bestLag = lag;
    }
  }
  return bestLag && best / energy > 0.45 ? sampleRate / bestLag : 0;
}

/** 85 Hz (a low voice) to 320 Hz (a high one) as 0 to 1, on a musical (log) scale. */
const pitchToUnit = (hz: number) => clamp(Math.log2(hz / 85) / Math.log2(320 / 85));

type Snapshot = { time: number; weights: number[]; bands: number[]; onset: number };

const STATES: VoiceOrbStateName[] = ["idle", "listening", "thinking", "speaking"];

const mediaSources = new WeakMap<HTMLMediaElement, { context: AudioContext; node: MediaElementAudioSourceNode }>();

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, Number.isFinite(+v) ? +v : lo));
const weightsFor = (state: string) => STATES.map((s) => +(s === state));
const normalize = (w?: number[]) => {
  const a = Array.from({ length: 4 }, (_, idx) => clamp(w?.[idx] as number));
  const sum = a.reduce((s, v) => s + v, 0);
  return sum ? a.map((v) => v / sum) : [1, 0, 0, 0];
};

const seeded = (idx: number) => {
  const s = Math.sin(idx * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

const sphere = (count: number) => {
  const data = new Float32Array(count * 4);
  const jitter = 0.55 / Math.sqrt(count);
  for (let i = 0; i < count; i++) {
    const y = clamp(1 - (2 * (i + 0.5)) / count + (seeded(i + 7) - 0.5) * jitter, -0.99999, 0.99999);
    const a = i * 2.399963229728653 + (seeded(i + 19) - 0.5) * jitter * 5;
    const r = Math.sqrt(1 - y * y);
    data.set([r * Math.cos(a), y, r * Math.sin(a), seeded(i + 31)], i * 4);
  }
  return data;
};

/** A CSS colour (variables included, resolved where the orb sits) as 0 to 1 RGB. Falls back to a soft violet. */
function resolveColor(host: HTMLElement, color: string): [number, number, number] {
  const probe = document.createElement("span");
  probe.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";
  probe.style.color = color;
  host.appendChild(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();
  // Paint it once: the canvas turns any colour syntax (oklch, color-mix...) into sRGB bytes.
  const c = document.createElement("canvas");
  c.width = c.height = 1;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx || !computed) return [0.62, 0.6, 0.87];
  ctx.fillStyle = "#9e99de";
  ctx.fillStyle = computed;
  ctx.fillRect(0, 0, 1, 1);
  const [r = 158, g = 153, b = 222] = ctx.getImageData(0, 0, 1, 1).data;
  return [r / 255, g / 255, b / 255];
}

const VS = `
  precision highp float;
  attribute vec4 seed;
  uniform float time, pixels, density, onset, reduced, pitch, minPoint;
  uniform vec4 weights;
  uniform vec3 bands;
  uniform vec3 accent;
  varying vec3 tint;
  varying float strength, spark, cover;
  float hash(vec3 p) { return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }
  float noise(vec3 p) {
    vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
    float a=mix(hash(i),hash(i+vec3(1,0,0)),f.x);
    float b=mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x);
    float c=mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x);
    float d=mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x);
    return mix(mix(a,b,f.y),mix(c,d,f.y),f.z)*2.0-1.0;
  }
  vec3 turn(vec3 p,float a) { float c=cos(a),s=sin(a);return vec3(c*p.x+s*p.z,p.y,c*p.z-s*p.x); }
  void main() {
    float t=time;
    vec3 n=seed.xyz;
    float angle=acos(clamp(n.z,-1.0,1.0));
    float drift=noise(n*2.7+vec3(t*.19,-t*.11,t*.08));
    float bass=noise(n*1.8+vec3(t*.32,0,-t*.2));
    float grain=noise(n*17.0+vec3(-t*1.8,t*.7,t));
    float low=bands.x, mid=bands.y, high=bands.z;
    float idleR=1.0+.018*drift+.008*sin(t*.85);
    float inward=sin(angle*13.0+t*5.4+drift*1.6);
    float outward=sin(angle*12.0-t*6.2+drift*1.6);
    float listenR=1.0-.045*low+.10*low*bass+(.018+.12*mid)*inward+.032*high*grain;
    // Speaking: the sphere keeps its shape while its surface ripples into jagged ridges, and loose particles lift off
    // the edge. Loudness sets how far; pitch sets the texture: a low voice rolls in broad waves, a high one in fine,
    // fast ripples.
    float pf=mix(2.6,7.5,pitch);
    float ridge=noise(n*pf+vec3(t*.9,-t*.6,t*.7));
    float fine=noise(n*pf*3.4+vec3(-t*2.1,t*1.6,t*1.2));
    float amp=.65*low+.45*mid;
    float speakR=1.0+amp*(.12*ridge+.085*fine)+.03*high*grain;
    speakR+=(.006+.03*mid)*sin(angle*mix(9.0,18.0,pitch)-t*6.2+drift*1.6);
    speakR+=amp*step(.72,seed.w)*(.06+.2*max(0.0,fine))*(.55+.45*sin(t*3.0+seed.w*40.0));
    speakR+=onset*.035;
    float twist=t*.55+n.y*1.45+drift*.12;
    vec3 thought=turn(n,twist)*(1.0+.035*drift);
    thought.y*=.92;
    // One slow rotation shared by every state: changing state reshapes the surface but never jolts the spin.
    vec3 pos=turn(n*(idleR*weights.x+listenR*weights.y+speakR*weights.w)+thought*weights.z,t*.08);
    float active=weights.y+weights.w;
    float rim=pow(max(0.0,1.0-abs(n.z)),2.2);
    float pop=pow(max(0.0,sin(t*8.0+seed.w*149.0)),18.0)*step(.90,seed.w);
    pos*=1.0+weights.y*high*pop*.17;
    vec3 q=turn(n,t*.33);
    float b1=exp(-pow((dot(q,normalize(vec3(.24,.83,.50)))-.13)*23.0,2.0));
    float b2=exp(-pow((dot(q,normalize(vec3(-.71,.48,.39)))+.16)*23.0,2.0));
    float b3=exp(-pow((dot(q,normalize(vec3(.69,.58,-.41)))-.06)*23.0,2.0));
    float belts=min(1.5,b1+b2+b3)*(.6+.4*sin(atan(n.y,n.x)*2.0-t*2.3));
    // Time is never multiplied by a changing value (a state weight, the pitch): after minutes that would jump the
    // pattern across the sphere at every change, which reads as a sudden spin.
    float flow=pow(.5+.5*sin(angle*13.0-t*1.2+drift*2.0),7.0);
    float depth=clamp((pos.z+1.35)/2.7,0.0,1.0);
    float perspective=3.8/(3.8-pos.z*.60);
    gl_Position=vec4(pos.xy*perspective*.61,0,1);
    float point=(2.0+1.8*depth+.85*rim)*density;
    point+=active*high*pop*1.8;
    // Never smaller than about two screen pixels (minPoint, in canvas pixels): a dot that small lands on whole pixels
    // and the surface looks grainy and crawls as it turns, on any screen that is not high density. A dot drawn bigger
    // than its natural size is dimmed by the area it gained, so the orb keeps its brightness and only gets smoother.
    float natural=point*pixels/720.0;
    gl_PointSize=max(minPoint,natural);
    // (A little less than the full area: overlapping soft dots add up less than hard ones, and the rim kept its glow.)
    cover=pow(natural/gl_PointSize,1.3);
    // One colour from the theme: a deeper and a lighter shade of it, varied across the sphere.
    float cool=.5+.5*sin(n.y*2.1+n.x*1.6+drift*.65);
    // A higher voice lightens the ridges a little.
    tint=mix(accent*.5,mix(accent,vec3(1.0),.32+.28*pitch*weights.w),cool);
    strength=(.22+.45*depth+.70*rim)*(.65+.35*seed.w);
    strength+=active*(mid*flow*.95+onset*rim*.9)+weights.z*belts*2.0;
    // Ridge crests catch the light while speaking, drawing the ripples across the face of the sphere.
    strength+=weights.w*amp*max(0.0,ridge+.6*fine)*1.3;
    strength*=mix(1.0,.78,weights.z);
    spark=active*(high*pop*.8+onset*rim*.22)+weights.z*belts*.13;
  }`;

const FS = `
  precision mediump float;
  varying vec3 tint;
  varying float strength, spark, cover;
  void main() {
    float r=length(gl_PointCoord-.5)*2.0;
    if(r>1.0)discard;
    // A soft round dot (a Gaussian, eased to zero at the edge): neighbouring dots melt into one smooth surface
    // instead of a field of hard pixels. 1.75 keeps the brightness of the old hard-edged dot.
    float core=exp(-r*r*3.0)*(1.0-smoothstep(.8,1.0,r))*1.75*cover;
    float a=core*strength;
    vec3 color=tint*a+vec3(1.0,.92,.86)*spark*core;
    gl_FragColor=vec4(color,min(1.0,a+spark*core));
  }`;

const VoiceOrb = forwardRef<VoiceOrbHandle, VoiceOrbProps>(function VoiceOrb(
  { state = "idle", color = "var(--accent)", level, source, particles, recording = false, solid = false, className, style },
  ref,
) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const haloRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const i = useRef({
    weights: [1, 0, 0, 0] as number[],
    bands: [0, 0, 0] as number[],
    time: 0,
    last: 0,
    onset: 0,
    bassHistory: 0,
    slow: 0,
    frame: 0,
    gl: null as WebGLRenderingContext | null,
    ctx: null as CanvasRenderingContext2D | null,
    hctx: null as CanvasRenderingContext2D | null,
    program: null as WebGLProgram | null,
    buffer: null as WebGLBuffer | null,
    uniforms: {} as Record<string, WebGLUniformLocation | null>,
    auto: 12000,
    count: 0,
    seeds: null as Float32Array | null,
    audio: null as AudioRig | null,
    lost: false,
    snapshot: null as Snapshot | null,
    motion: null as MediaQueryList | null,
    observer: null as ResizeObserver | null,
    lossHandler: null as ((e: Event) => void) | null,
    restoreHandler: null as (() => void) | null,
    fixedParticles: particles as number | undefined,
    recording,
    state,
    color,
    level,
    source,
    solid,
    sourceNode: null as AudioNode | null,
    sourceCheck: 0,
    pitch: 0.4,
    superSample: 2,
    rgb: [0.62, 0.6, 0.87] as [number, number, number],
  }).current;
  i.fixedParticles = particles;
  i.recording = recording;
  i.state = state;
  i.color = color;
  i.level = level;
  i.source = source;
  i.solid = solid;

  const getParticleCount = () => {
    const fixed = i.fixedParticles;
    const count = fixed !== undefined && Number.isFinite(fixed) ? Math.round(clamp(fixed, 200, 20000)) : i.auto;
    return i.gl ? count || 12000 : Math.min(count || 1000, 1500);
  };

  const label = () => {
    hostRef.current?.setAttribute("aria-label", `Voice orb: ${i.state}`);
  };

  const paint2D = (t: number, w: number[], b: number[], onset: number, rgb: number[], size: number) => {
    const ctx = i.ctx;
    if (!ctx || !i.seeds) return;
    ctx.clearRect(0, 0, size, size);
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = `rgb(${rgb})`;
    for (let idx = 0; idx < i.count; idx++) {
      const o = idx * 4;
      const n = i.seeds;
      const x = n[o]!,
        y = n[o + 1]!,
        z = n[o + 2]!,
        s = n[o + 3]!;
      const a = t * (0.08 + 0.47 * w[2]!) + y * 1.45 * w[2]!;
      const c = Math.cos(a),
        sn = Math.sin(a),
        angle = Math.acos(z);
      const drift = Math.sin(x * 3 + t * 0.3) * Math.cos(y * 3 - t * 0.2) * Math.sin(z * 3 + t * 0.1);
      const wave = Math.sin(angle * 13 - t * 1.2 + drift * 1.6);
      const active = w[1]! + w[3]!;
      let r = 1 + 0.018 * drift + active * (b[0]! * (0.08 * drift + 0.03) + b[1]! * wave * 0.15 + b[2]! * Math.sin(y * 25 - t * 5) * 0.035);
      r += w[3]! * onset * (0.08 + 0.18 * Math.max(0, wave)) * (0.4 + 0.6 * s);
      const px = (x * c + z * sn) * r,
        pz = (z * c - x * sn) * r,
        py = y * r * (1 - 0.08 * w[2]!);
      const perspective = 3.8 / (3.8 - pz * 0.6),
        rim = Math.pow(1 - Math.abs(z), 2);
      const belts = Math.pow(Math.max(0, 1 - Math.abs(Math.sin(y * 8 + x * 3 + t))), 14);
      const dot = (size / 720) * (0.7 + 0.3 * (z + 1) + rim * 0.6);
      ctx.globalAlpha = clamp(0.2 + 0.24 * (z + 1) + rim * 0.3 + w[2]! * belts * 0.5);
      ctx.beginPath();
      ctx.arc(size * (0.5 + px * perspective * 0.305), size * (0.5 - py * perspective * 0.305), dot, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  };

  const paint = (time: number, weights: number[], bands: number[], onset: number) => {
    if (i.lost) return;
    const canvasEl = canvasRef.current;
    if (!canvasEl || !i.hctx) return;
    const size = canvasEl.width;
    const count = getParticleCount();
    if (count !== i.count) {
      i.count = count;
      i.seeds = sphere(count);
      if (i.gl && i.buffer) {
        i.gl.bindBuffer(i.gl.ARRAY_BUFFER, i.buffer);
        i.gl.bufferData(i.gl.ARRAY_BUFFER, i.seeds, i.gl.STATIC_DRAW);
      }
    }
    const rgb = i.rgb.map((v) => Math.round(v * 255));
    const h = i.hctx;
    h.clearRect(0, 0, size, size);
    const glow = h.createRadialGradient(size * 0.5, size * 0.5, size * 0.1, size * 0.5, size * 0.5, size * 0.48);
    const energy = (weights[1]! + weights[3]!) * (bands[0]! * 0.025 + onset * 0.035);
    glow.addColorStop(0, `rgba(${rgb},.012)`);
    glow.addColorStop(0.58, `rgba(${rgb},${0.028 + energy})`);
    glow.addColorStop(1, `rgba(${rgb},0)`);
    h.fillStyle = glow;
    h.fillRect(0, 0, size, size);
    if (i.solid) {
      // The sphere's face (the particles sit on a radius of 0.305 of the canvas): opaque, deep in the middle and a
      // little lighter towards a top-left highlight, so the orb reads as a body rather than a see-through shell.
      const c = size * 0.5;
      const r = size * 0.302;
      const shade = (k: number, lift: number) => `rgb(${rgb.map((v) => Math.round(v * k + lift))})`;
      const body = h.createRadialGradient(c - r * 0.3, c - r * 0.35, r * 0.05, c, c, r);
      body.addColorStop(0, shade(0.3, 14));
      body.addColorStop(0.65, shade(0.14, 8));
      body.addColorStop(1, shade(0.2, 6));
      h.beginPath();
      h.arc(c, c, r, 0, Math.PI * 2);
      h.fillStyle = body;
      h.fill();
    }
    if (i.gl) {
      const gl = i.gl;
      const u = i.uniforms;
      gl.viewport(0, 0, size, size);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(i.program);
      gl.uniform1f(u.time ?? null, time);
      gl.uniform1f(u.pixels ?? null, size);
      gl.uniform1f(u.density ?? null, Math.pow(12000 / count, 0.32));
      gl.uniform4fv(u.weights ?? null, weights);
      gl.uniform3fv(u.bands ?? null, bands);
      gl.uniform3fv(u.accent ?? null, i.rgb);
      gl.uniform1f(u.onset ?? null, onset);
      gl.uniform1f(u.pitch ?? null, i.pitch);
      gl.uniform1f(u.minPoint ?? null, 2 * i.superSample);
      gl.drawArrays(gl.POINTS, 0, count);
    } else {
      paint2D(time, weights, bands, onset, rgb, size);
    }
  };

  /** Reads the colour again (the theme or the prop changed) and repaints a still frame when not animating. */
  const refreshColor = () => {
    const host = hostRef.current;
    if (!host) return;
    i.rgb = resolveColor(host, i.color);
    if (!i.frame && i.hctx) {
      if (i.recording && i.snapshot) paint(i.snapshot.time, i.snapshot.weights, i.snapshot.bands, i.snapshot.onset);
      else paint(i.motion?.matches ? 0 : i.time, i.weights, i.motion?.matches ? [0, 0, 0] : i.bands, i.onset);
    }
  };

  const setupRenderer = () => {
    const canvasEl = canvasRef.current;
    if (!canvasEl) return;
    const gl = canvasEl.getContext("webgl", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    try {
      if (!gl) throw new Error("WebGL unavailable");
      const shaders = [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].map((type, idx) => {
        const shader = gl.createShader(type) as WebGLShader;
        gl.shaderSource(shader, idx ? FS : VS);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || "shader compile error");
        return shader;
      });
      const program = gl.createProgram() as WebGLProgram;
      shaders.forEach((s) => gl.attachShader(program, s));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || "program link error");
      shaders.forEach((s) => gl.deleteShader(s));
      gl.useProgram(program);
      i.buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, i.buffer);
      const attr = gl.getAttribLocation(program, "seed");
      gl.enableVertexAttribArray(attr);
      gl.vertexAttribPointer(attr, 4, gl.FLOAT, false, 0, 0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.disable(gl.DEPTH_TEST);
      i.gl = gl;
      i.program = program;
      i.uniforms = {};
      for (const n of ["time", "pixels", "density", "weights", "bands", "accent", "onset", "pitch", "minPoint"]) i.uniforms[n] = gl.getUniformLocation(program, n);
      i.auto = window.matchMedia("(pointer: coarse)").matches ? 6000 : 12000;
      if (!i.lossHandler) {
        i.lossHandler = (e: Event) => {
          e.preventDefault();
          i.lost = true;
          sync();
        };
        i.restoreHandler = () => {
          i.lost = false;
          i.count = 0;
          setupRenderer();
          resize();
          sync();
        };
        canvasEl.addEventListener("webglcontextlost", i.lossHandler);
        canvasEl.addEventListener("webglcontextrestored", i.restoreHandler);
      }
    } catch {
      i.gl = null;
      i.auto = 1000;
      // A canvas cannot switch context types after WebGL initialization.
      const replacement = document.createElement("canvas");
      replacement.setAttribute("aria-hidden", "true");
      replacement.style.cssText = canvasEl.style.cssText;
      canvasEl.replaceWith(replacement);
      canvasRef.current = replacement;
      i.ctx = replacement.getContext("2d");
    }
    i.count = 0;
  };

  const resize = () => {
    const canvasEl = canvasRef.current;
    const haloEl = haloRef.current;
    const host = hostRef.current;
    if (!canvasEl || !haloEl || !host) return;
    // Rendered at twice the screen's pixel density (up to 4x) and scaled down, so small orbs stay crisp.
    const dpr = Math.max(window.devicePixelRatio || 1, 1);
    const size = Math.max(1, Math.round(host.clientWidth * Math.min(dpr * 2, 4)));
    // Canvas pixels per screen pixel, for the smallest dot that still draws smoothly.
    i.superSample = size / Math.max(1, host.clientWidth * dpr);
    if (canvasEl.width !== size || canvasEl.height !== size) {
      canvasEl.width = canvasEl.height = haloEl.width = haloEl.height = size;
    }
    if (i.recording && i.snapshot) {
      const f = i.snapshot;
      paint(f.time, f.weights, f.bands, f.onset);
    } else {
      paint(i.motion?.matches ? 0 : i.time, i.weights, i.motion?.matches ? [0, 0, 0] : i.bands, i.onset);
    }
  };

  const sync = () => {
    cancelAnimationFrame(i.frame);
    i.frame = 0;
    i.last = 0;
    if (!hostRef.current?.isConnected || i.recording || document.hidden || i.lost) return;
    if (i.motion?.matches) {
      i.weights = weightsFor(i.state);
      paint(0, i.weights, [0, 0, 0], 0);
      return;
    }
    i.frame = requestAnimationFrame(tick);
  };

  const readAudio = (dt: number) => {
    const raw = [0, 0, 0];
    const a = i.audio;
    if (a?.context.state === "running") {
      a.analyser.getFloatFrequencyData(a.data);
      const limits = [
        [45, 250],
        [250, 2400],
        [2400, 12000],
      ] as const;
      const step = a.context.sampleRate / a.analyser.fftSize;
      for (let k = 0; k < 3; k++) {
        const lo = Math.max(1, Math.ceil(limits[k]![0] / step));
        const hi = Math.min(a.data.length - 1, Math.floor(limits[k]![1] / step));
        let power = 0;
        for (let j = lo; j <= hi; j++) power += Math.pow(10, a.data[j]! / 10);
        const amplitude = Math.sqrt(power);
        raw[k] = clamp((Math.sqrt(amplitude) * [2.0, 2.15, 2.5][k]! - 0.025) / 0.975);
      }
      // Pitch glides (about a third of a second, so the texture morphs instead of twitching) and holds between words.
      a.analyser.getFloatTimeDomainData(a.wave);
      const hz = detectPitch(a.wave, a.context.sampleRate);
      if (hz) i.pitch += (pitchToUnit(hz) - i.pitch) * (1 - Math.exp(-dt / 0.3));
    } else if (i.level) {
      // No audio tap: a 0 to 100 level drives all three bands, a little less in the highs; the pitch drifts gently.
      const v = clamp(i.level() / 100);
      raw[0] = v;
      raw[1] = v * 0.85;
      raw[2] = v * 0.6;
      i.pitch = 0.45 + 0.25 * Math.sin(i.time * 0.9);
    }
    const flux = Math.max(0, raw[0]! - i.bassHistory - 0.04) * 6;
    i.bassHistory += (raw[0]! - i.bassHistory) * (1 - Math.exp(-dt / 0.06));
    i.onset = Math.max(clamp(flux), i.onset * Math.exp(-dt / 0.18));
    const attack = [0.012, 0.028, 0.006];
    const release = [0.2, 0.15, 0.085];
    for (let k = 0; k < 3; k++) i.bands[k]! += (raw[k]! - i.bands[k]!) * (1 - Math.exp(-dt / (raw[k]! > i.bands[k]! ? attack[k]! : release[k]!)));
  };

  const tick = (now: number) => {
    const elapsed = i.last ? (now - i.last) / 1000 : 1 / 60;
    const dt = Math.min(0.08, elapsed);
    i.last = now;
    i.time += dt;
    if (i.fixedParticles === undefined) {
      i.slow = elapsed > 0.026 ? i.slow + 1 : Math.max(0, i.slow - 1);
      if (i.slow >= 45 && i.auto > 800) {
        i.auto = Math.max(800, Math.round(i.auto * 0.7));
        i.slow = 0;
      }
    }
    const k = 1 - Math.exp(-dt / 0.24);
    const target = weightsFor(i.state);
    for (let n = 0; n < 4; n++) i.weights[n]! += (target[n]! - i.weights[n]!) * k;
    i.sourceCheck -= dt;
    if (i.sourceCheck <= 0) {
      i.sourceCheck = 0.5;
      const next = i.source?.() ?? null;
      if (next !== i.sourceNode) {
        i.sourceNode = next;
        if (next) connect(next).catch(() => (i.sourceNode = null));
        else if (i.audio) disconnect();
      }
    }
    readAudio(dt);
    paint(i.time, i.weights, i.bands, i.onset);
    i.frame = requestAnimationFrame(tick);
  };

  const disconnect = () => {
    const a = i.audio;
    i.audio = null;
    if (a) {
      try {
        a.node.disconnect(a.analyser);
      } catch {
        /* already disconnected */
      }
      a.analyser.disconnect();
      a.mute.disconnect();
      if (a.owned && a.context.state !== "closed") a.context.close().catch(() => {});
    }
    i.bands = [0, 0, 0];
    i.onset = 0;
    i.bassHistory = 0;
  };

  const connect = async (source: MediaStream | HTMLMediaElement | AudioNode): Promise<VoiceOrbHandle> => {
    const isStream = typeof MediaStream !== "undefined" && source instanceof MediaStream;
    const isMedia = typeof HTMLMediaElement !== "undefined" && source instanceof HTMLMediaElement;
    const node_ = source as AudioNode;
    const isNode = !!source && typeof node_.connect === "function" && !!node_.context && typeof node_.context.createAnalyser === "function";
    if (!isStream && !isMedia && !isNode) throw new TypeError("connect() needs a MediaStream, HTMLMediaElement or AudioNode.");
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) throw new Error("Web Audio is unavailable in this browser.");
    disconnect();
    let context: AudioContext;
    let node: AudioNode;
    let owned = false;
    if (isNode) {
      context = node_.context as AudioContext;
      node = node_;
    } else if (isMedia) {
      const mediaEl = source as HTMLMediaElement;
      let entry = mediaSources.get(mediaEl);
      if (!entry) {
        const freshContext = new AC();
        let mediaNode: MediaElementAudioSourceNode;
        try {
          mediaNode = freshContext.createMediaElementSource(mediaEl);
        } catch (e) {
          await freshContext.close();
          throw e;
        }
        mediaNode.connect(freshContext.destination);
        entry = { context: freshContext, node: mediaNode };
        mediaSources.set(mediaEl, entry);
      }
      context = entry.context;
      node = entry.node;
    } else {
      context = new AC();
      owned = true;
      node = context.createMediaStreamSource(source as MediaStream);
    }
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0;
    analyser.minDecibels = -85;
    analyser.maxDecibels = -10;
    const mute = context.createGain();
    mute.gain.value = 0;
    analyser.connect(mute);
    mute.connect(context.destination);
    node.connect(analyser);
    const audio: AudioRig = { context, node, analyser, mute, owned, data: new Float32Array(analyser.frequencyBinCount), wave: new Float32Array(analyser.fftSize) };
    i.audio = audio;
    try {
      if (context.state !== "running") await context.resume();
    } catch (e) {
      if (i.audio === audio) disconnect();
      throw e;
    }
    return api;
  };

  const renderAt: VoiceOrbHandle["renderAt"] = (time, options = {}) => {
    const { weights = weightsFor(i.state), bands = [0, 0, 0], onset = 0 } = options;
    const frame: Snapshot = {
      time: Number.isFinite(+time) ? +time : 0,
      weights: normalize(weights),
      bands: [0, 1, 2].map((idx) => clamp(bands[idx]!)),
      onset: clamp(onset),
    };
    i.snapshot = frame;
    if (i.hctx) {
      paint(frame.time, frame.weights, frame.bands, frame.onset);
      i.gl?.flush();
    }
  };

  const api: VoiceOrbHandle = {
    connect,
    disconnect,
    renderAt,
    get bands() {
      return i.bands.slice();
    },
    get audioContext() {
      return i.audio?.context ?? null;
    },
    get renderer() {
      return i.gl ? "webgl" : "canvas2d";
    },
  };

  useImperativeHandle(ref, () => api);

  useEffect(() => {
    i.hctx = haloRef.current?.getContext("2d") ?? null;
    if (hostRef.current) i.rgb = resolveColor(hostRef.current, i.color);
    setupRenderer();
    if (hostRef.current && !hostRef.current.getAttribute("role")) hostRef.current.setAttribute("role", "img");
    i.motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    i.weights = weightsFor(i.state);
    i.motion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    i.observer = new ResizeObserver(() => resize());
    if (hostRef.current) i.observer.observe(hostRef.current);
    // The theme lives on <html> (data-theme, data-mode, data-accent, class) and in the system light or dark setting.
    const themeWatch = new MutationObserver(() => refreshColor());
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme", "data-mode", "data-accent"] });
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    scheme.addEventListener("change", refreshColor);
    resize();
    sync();
    label();
    return () => {
      cancelAnimationFrame(i.frame);
      i.frame = 0;
      i.last = 0;
      i.observer?.disconnect();
      themeWatch.disconnect();
      scheme.removeEventListener("change", refreshColor);
      i.motion?.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
      disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (i.hctx) refreshColor();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [color]);

  useEffect(() => {
    if (!i.hctx) return;
    label();
    if (i.motion?.matches && !i.recording) {
      i.weights = weightsFor(i.state);
      paint(0, i.weights, [0, 0, 0], 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  useEffect(() => {
    if (!i.hctx) return;
    i.count = 0;
    if (i.motion?.matches && !i.recording) {
      i.weights = weightsFor(i.state);
      paint(0, i.weights, [0, 0, 0], 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [particles]);

  useEffect(() => {
    if (!i.hctx) return;
    sync();
    if (i.motion?.matches && !i.recording) {
      i.weights = weightsFor(i.state);
      paint(0, i.weights, [0, 0, 0], 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording]);

  const layer: CSSProperties = { display: "block", position: "absolute", inset: 0, width: "100%", height: "100%" };
  return (
    <div ref={hostRef} className={className} style={{ display: "block", position: "relative", width: "100%", aspectRatio: "1", contain: "layout paint", ...style }}>
      <canvas ref={haloRef} aria-hidden="true" style={layer} />
      <canvas ref={canvasRef} aria-hidden="true" style={layer} />
    </div>
  );
});

VoiceOrb.displayName = "VoiceOrb";

export default VoiceOrb;
