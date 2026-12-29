import * as THREE from 'three';
import type { Stufe } from '@pruefung/core';
import type { DragonRig3D } from './dragonModel3D';
import type { DragonFlightState } from './types';

/**
 * High-Fidelity Articulated Multi-View 3D Flying Dragon powered by a 3-view
 * turnaround sheet (FRONT | SIDE | BACK).
 *
 * Unlike a flat wobbling billboard, this separates each view cleanly into:
 *   - Core Body + Head + Hoodie + Arms + Legs + Tail (with traveling tail wave,
 *     dynamic leg slipstream sway, breathing, and weighted downstroke lift!)
 *   - Independently Articulated LEFT Wing Pivot (rotates around real shoulder
 *     socket behind the torso with full 3D figure-8 stroke + tip lag!)
 *   - Independently Articulated RIGHT Wing Pivot (mirrored real 3D stroke!)
 *   - Independently Articulated SIDE Wing Pivot (huge ±48° vertical sweep!)
 *
 * Plus:
 *   - Asymmetric weighted wingbeat (fast powerful downstroke, tucked upstroke)
 *   - Expanding translucent air-draft gust rings beneath dragon on downstrokes
 *   - True 3D wingtip trails tracking the REAL flapping wingtip sockets!
 */

interface TurnaroundTextures {
  front: THREE.CanvasTexture;
  side: THREE.CanvasTexture;
  back: THREE.CanvasTexture;
  aspect: number;
}

const turnaroundCache = new Map<string, TurnaroundTextures>();
const turnaroundPending = new Map<string, Promise<TurnaroundTextures | null>>();

function isBgCandidate(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return min > 218 && max - min < 26;
}

function removeOuterWhiteBackground(
  data: Uint8ClampedArray,
  w: number,
  h: number,
): Uint8Array {
  const visited = new Uint8Array(w * h);
  const isOuterBg = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let sp = 0;

  const pushIfBg = (x: number, y: number) => {
    const idx = y * w + x;
    if (visited[idx]) return;
    const p = idx * 4;
    if (isBgCandidate(data[p]!, data[p + 1]!, data[p + 2]!)) {
      visited[idx] = 1;
      isOuterBg[idx] = 1;
      stack[sp++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    pushIfBg(x, 0);
    pushIfBg(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    pushIfBg(0, y);
    pushIfBg(w - 1, y);
  }

  while (sp > 0) {
    const idx = stack[--sp]!;
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) pushIfBg(x - 1, y);
    if (x + 1 < w) pushIfBg(x + 1, y);
    if (y > 0) pushIfBg(x, y - 1);
    if (y + 1 < h) pushIfBg(x, y + 1);
  }

  for (let i = 0; i < w * h; i++) {
    if (isOuterBg[i]) data[i * 4 + 3] = 0;
  }

  // Soft 1-pixel fringe cleanup so zero white halo appears against the sky
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (isOuterBg[idx]) continue;
      const hasBgNeighbor =
        isOuterBg[idx - 1] ||
        isOuterBg[idx + 1] ||
        isOuterBg[idx - w] ||
        isOuterBg[idx + w];
      if (!hasBgNeighbor) continue;
      const p = idx * 4;
      const r = data[p]!;
      const g = data[p + 1]!;
      const b = data[p + 2]!;
      const lum = (r + g + b) / 3;
      const spread = Math.max(r, g, b) - Math.min(r, g, b);
      if (lum > 188 && spread < 28) {
        data[p + 3] = Math.round(data[p + 3]! * 0.24);
      } else if (lum > 145 && spread < 22) {
        data[p + 3] = Math.round(data[p + 3]! * 0.68);
      }
    }
  }

  return isOuterBg;
}

interface BBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

function segmentTurnaroundViews(
  data: Uint8ClampedArray,
  w: number,
  h: number,
): BBox[] {
  const colCounts = new Int32Array(w);
  for (let x = 0; x < w; x++) {
    let cnt = 0;
    for (let y = 0; y < h; y++) {
      if (data[(y * w + x) * 4 + 3]! > 40) cnt++;
    }
    colCounts[x] = cnt;
  }

  const spans: Array<[number, number]> = [];
  let inSpan = false;
  let start = 0;
  for (let x = 0; x < w; x++) {
    const active = colCounts[x]! > 4;
    if (active && !inSpan) {
      inSpan = true;
      start = x;
    } else if (!active && inSpan) {
      inSpan = false;
      if (x - start > 30) spans.push([start, x - 1]);
    }
  }
  if (inSpan && w - start > 30) spans.push([start, w - 1]);

  const finalSpans: Array<[number, number]> =
    spans.length >= 3
      ? spans.slice(0, 3)
      : [
          [0, Math.floor(w / 3) - 1],
          [Math.floor(w / 3), Math.floor((w * 2) / 3) - 1],
          [Math.floor((w * 2) / 3), w - 1],
        ];

  return finalSpans.map(([sx, ex]) => {
    let y0 = h;
    let y1 = 0;
    for (let y = 0; y < h; y++) {
      for (let x = sx; x <= ex; x++) {
        if (data[(y * w + x) * 4 + 3]! > 40) {
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (y0 >= y1) {
      y0 = 0;
      y1 = h - 1;
    }
    return { x0: sx, x1: ex, y0, y1 };
  });
}

function makeUnifiedViewTexture(
  srcCanvas: HTMLCanvasElement,
  box: BBox,
  targetW: number,
  targetH: number,
  maxAniso: number,
): THREE.CanvasTexture {
  const bw = Math.max(1, box.x1 - box.x0 + 1);
  const bh = Math.max(1, box.y1 - box.y0 + 1);

  const out = document.createElement('canvas');
  out.width = targetW;
  out.height = targetH;
  const ctx = out.getContext('2d')!;
  ctx.clearRect(0, 0, targetW, targetH);

  // Generous horizontal/top padding keeps rotated articulated wingtips unclipped
  const padY = Math.round(targetH * 0.05);
  const availH = targetH - padY * 2;
  const availW = targetW * 0.92;
  const scale = Math.min(availW / bw, availH / bh);

  const dw = bw * scale;
  const dh = bh * scale;
  const dx = (targetW - dw) * 0.5;
  const dy = targetH - padY - dh;

  ctx.drawImage(srcCanvas, box.x0, box.y0, bw, bh, dx, dy, dw, dh);

  const tex = new THREE.CanvasTexture(out);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function loadTurnaroundTextures(
  url: string,
  maxAniso: number,
): Promise<TurnaroundTextures | null> {
  const cached = turnaroundCache.get(url);
  if (cached) return Promise.resolve(cached);
  const inflight = turnaroundPending.get(url);
  if (inflight) return inflight;

  const promise = new Promise<TurnaroundTextures | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        const tmp = document.createElement('canvas');
        tmp.width = w;
        tmp.height = h;
        const tctx = tmp.getContext('2d')!;
        tctx.drawImage(img, 0, 0);

        const imgData = tctx.getImageData(0, 0, w, h);
        removeOuterWhiteBackground(imgData.data, w, h);
        tctx.putImageData(imgData, 0, 0);

        const boxes = segmentTurnaroundViews(imgData.data, w, h);
        const targetW = 640;
        const targetH = 640;

        const front = makeUnifiedViewTexture(tmp, boxes[0]!, targetW, targetH, maxAniso);
        const side = makeUnifiedViewTexture(tmp, boxes[1]!, targetW, targetH, maxAniso);
        const back = makeUnifiedViewTexture(tmp, boxes[2]!, targetW, targetH, maxAniso);

        const result: TurnaroundTextures = { front, side, back, aspect: 1 };
        turnaroundCache.set(url, result);
        resolve(result);
      } catch {
        resolve(null);
      } finally {
        turnaroundPending.delete(url);
      }
    };
    img.onerror = () => {
      turnaroundPending.delete(url);
      resolve(null);
    };
    img.src = url;
  });

  turnaroundPending.set(url, promise);
  return promise;
}

// --- GLSL Shared Wing-Boundary Classifier ---
// Separates the lime-green wings cleanly from the emerald hoodie sleeves & tail!
const PART_MASK_GLSL = /* glsl */ `
  // Returns 0 = body, 1 = left wing, 2 = right wing (in canonical unflipped view UVs!)
  int classifyPart(vec2 rawUv, float viewMode, vec3 rgb) {
    // Lime/chartreuse wing highlight helper (brighter yellow-green than dark emerald hoodie!)
    bool isBrightWing = (rgb.r > 0.34 && rgb.g > 0.56 && rgb.r > rgb.b * 1.45);

    if (viewMode > 0.5 && viewMode < 1.5) {
      // SIDE view (unflipped faces RIGHT): wing is cleanly behind back (x < 0.44, y > 0.32 && y < 0.72)
      if (rawUv.x < 0.42 && rawUv.y > 0.33 && rawUv.y < 0.72) {
        if (rawUv.x < 0.34 || isBrightWing) return 1;
      }
      return 0;
    }

    // FRONT (0) or BACK (2) view: symmetric left & right dragon wings!
    // Outer wingtips droop near y=0.27 while arms stay inside x=[0.24..0.76]
    float leftCutX = mix(0.22, 0.36, smoothstep(0.32, 0.56, rawUv.y));
    bool leftOuterTip = (rawUv.x < 0.20 && rawUv.y > 0.26 && rawUv.y <= 0.36);
    if (leftOuterTip || (rawUv.x < leftCutX && rawUv.y > 0.32 && rawUv.y < 0.75)) {
      if (leftOuterTip || rawUv.x < leftCutX - 0.04 || isBrightWing || rawUv.y > 0.54) return 1;
    }
    float rightCutX = mix(0.78, 0.64, smoothstep(0.32, 0.56, rawUv.y));
    bool rightOuterTip = (rawUv.x > 0.80 && rawUv.y > 0.26 && rawUv.y <= 0.36);
    if (rightOuterTip || (rawUv.x > rightCutX && rawUv.y > 0.32 && rawUv.y < 0.75)) {
      if (rightOuterTip || rawUv.x > rightCutX + 0.04 || isBrightWing || rawUv.y > 0.54) return 2;
    }
    return 0;
  }
`;

// --- Body Shader (living tail wave, leg slipstream sway, subtle head bob & squash) ---
const BODY_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uWingPhase;
  uniform float uWingAmp;
  uniform float uTailWave;
  uniform float uSpeed;
  uniform float uViewMode;
  uniform float uFlipX;
  uniform float uDepthOffset;

  varying vec2 vUv;
  varying vec2 vRawUv;

  void main() {
    vec2 rawUv = vec2(uFlipX < 0.0 ? (1.0 - uv.x) : uv.x, uv.y);
    vUv = rawUv;
    vRawUv = rawUv;
    vec3 p = position;

    float sinBeat = sin(uWingPhase);

    // Subtle organic breathing & head anticipation opposite wingbeat
    float headMask = smoothstep(0.58, 0.76, uv.y);
    p.y += (-sinBeat * 0.08 * uWingAmp + sin(uTime * 2.8) * 0.04) * headMask;

    // Traveling sine-wave tail animation!
    if (uViewMode > 0.5 && uViewMode < 1.5) {
      // SIDE view: curved tail trails left (rawUv.x < 0.48, y < 0.38)
      float tMask = smoothstep(0.50, 0.12, rawUv.x) * smoothstep(0.39, 0.14, rawUv.y);
      float tDist = clamp((0.50 - rawUv.x) / 0.46, 0.0, 1.0);
      p.y += sin(uTime * 5.8 - tDist * 4.5) * (0.28 + uTailWave * 0.48) * tDist * tMask;
      p.z += cos(uTime * 4.4 - tDist * 3.8) * 0.18 * tDist * tMask;

      // Legs trail backward slightly in slipstream
      float legMask = smoothstep(0.34, 0.06, uv.y) * smoothstep(0.36, 0.52, rawUv.x);
      float lDist = clamp((0.34 - uv.y) / 0.30, 0.0, 1.0);
      float dir = uFlipX < 0.0 ? 1.0 : -1.0;
      p.x += dir * (0.48 + uSpeed * 0.55) * lDist * legMask;
      p.y += sin(uTime * 6.0 + uv.x * 12.0) * 0.07 * lDist * legMask;
    } else {
      // BACK (2) / FRONT (0): curved tail sweeps side-to-side & ripples!
      float tMask = smoothstep(0.42, 0.76, rawUv.x) * smoothstep(0.36, 0.12, rawUv.y);
      float tDist = clamp((rawUv.x - 0.42) / 0.45, 0.0, 1.0);
      p.x += sin(uTime * 5.4 - tDist * 3.8) * (0.22 + uTailWave * 0.42) * tDist * tMask;
      p.y += cos(uTime * 4.8 - tDist * 3.5) * (0.14 + uTailWave * 0.24) * tDist * tMask;

      // Subtle playful foot kick & wind flutter under shorts during flight
      float legMask = smoothstep(0.28, 0.05, uv.y) * (1.0 - tMask * 0.6);
      float lDist = clamp((0.28 - uv.y) / 0.24, 0.0, 1.0);
      p.y += sin(uWingPhase * 1.0 + (uv.x < 0.5 ? 0.0 : 3.14)) * 0.12 * lDist * legMask * (0.35 + uSpeed * 0.65);
      p.x *= 1.0 - uSpeed * 0.08 * lDist * legMask;
    }

    // Subtle speed stretch on body edges during fast/boost flight
    float edgeMask = smoothstep(0.18, 0.48, abs(uv.x - 0.5));
    p.z += sin(uTime * 16.0 + uv.y * 10.0) * uSpeed * 0.06 * edgeMask;

    p.z += uDepthOffset;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const BODY_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTexReady;
  uniform float uViewMode;
  uniform float uShade;
  uniform float uCelebrate;
  uniform float uAlphaCutoff;
  uniform float uIsBackSlice;

  varying vec2 vUv;
  varying vec2 vRawUv;

  ${PART_MASK_GLSL}

  void main() {
    if (uTexReady < 0.5) discard;
    vec4 tex = texture2D(uMap, vUv);
    if (tex.a < uAlphaCutoff) discard;

    // Exclude separated wing pixels so body NEVER shows frozen duplicate wings!
    int part = classifyPart(vRawUv, uViewMode, tex.rgb);
    if (part != 0) discard;

    vec3 col = tex.rgb * uShade;
    if (uIsBackSlice > 0.5) {
      col *= vec3(0.45, 0.58, 0.42);
    } else {
      col = mix(col, col + vec3(0.95, 0.84, 0.36), uCelebrate * 0.34);
    }
    gl_FragColor = vec4(col, tex.a);
  }
`;

// --- Articulated Wing Shader (renders ONLY part 1 or 2 with feather-tip lag!) ---
const WING_VERT = /* glsl */ `
  uniform float uWingPhase;
  uniform float uWingAmp;
  uniform float uTime;
  uniform float uSpeed;
  uniform float uPartId; // 1.0 = left / side wing, 2.0 = right wing
  uniform float uViewMode;
  uniform float uFlipX;

  varying vec2 vUv;
  varying vec2 vRawUv;
  varying float vTipGlow;

  void main() {
    vec2 rawUv = vec2(uFlipX < 0.0 ? (1.0 - uv.x) : uv.x, uv.y);
    vUv = rawUv;
    vRawUv = rawUv;
    vec3 p = position;

    // Flexible wingtip curvature lagging behind the rigid shoulder rotation!
    float tipDist = 0.0;
    if (uViewMode > 0.5 && uViewMode < 1.5) {
      tipDist = clamp((0.44 - rawUv.x) / 0.40, 0.0, 1.0);
    } else if (uPartId < 1.5) {
      tipDist = clamp((0.36 - rawUv.x) / 0.34, 0.0, 1.0);
    } else {
      tipDist = clamp((rawUv.x - 0.64) / 0.34, 0.0, 1.0);
    }

    float lagBend = sin(uWingPhase - 0.95) * uWingAmp * 0.55;
    p.z += lagBend * tipDist * tipDist;
    p.y += sin(uWingPhase - 0.7) * uWingAmp * 0.35 * tipDist;
    p.z += sin(uTime * 19.0 + uv.y * 12.0) * uSpeed * 0.09 * tipDist;
    vTipGlow = tipDist;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const WING_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTexReady;
  uniform float uViewMode;
  uniform float uPartId;
  uniform float uCelebrate;
  uniform float uSpeed;

  varying vec2 vUv;
  varying vec2 vRawUv;
  varying float vTipGlow;

  ${PART_MASK_GLSL}

  void main() {
    if (uTexReady < 0.5) discard;
    vec4 tex = texture2D(uMap, vUv);
    if (tex.a < 0.12) discard;

    int part = classifyPart(vRawUv, uViewMode, tex.rgb);
    if (abs(float(part) - uPartId) > 0.1) discard;

    vec3 col = tex.rgb * 1.04;
    // Crisp bright lime sunlight shimmer along outer flapping wingtips!
    col += vec3(0.45, 0.85, 0.25) * vTipGlow * (0.08 + uSpeed * 0.14);
    col = mix(col, col + vec3(0.95, 0.85, 0.36), uCelebrate * 0.34);

    gl_FragColor = vec4(col, tex.a);
  }
`;

function createAuraSprite(colorHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, colorHex);
  g.addColorStop(0.4, `${colorHex}55`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Asymmetric weighted wingbeat curve:
 * - Fast powerful DOWNSTROKE (creates visible aerodynamic lift!)
 * - Smooth tucked UPSTROKE recovery (looks genuinely alive & flying!)
 */
function sampleWeightedWingbeat(phase: number): {
  angle: number;
  fold: number;
  liftSurge: number;
} {
  // Skew phase so downstroke occupies ~38% of cycle, upstroke ~62%
  const t = ((phase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const norm = t / (Math.PI * 2); // 0..1
  let angle: number;
  let fold: number;
  let liftSurge: number;
  if (norm < 0.38) {
    // Fast powerful downstroke from high (+1) down to low (-1)
    const k = norm / 0.38;
    const ease = k * k * (3 - 2 * k);
    angle = THREE.MathUtils.lerp(1.0, -0.95, ease);
    fold = 0.0; // spread wide to catch air!
    liftSurge = Math.sin(k * Math.PI); // peaks mid-downstroke -> dragon surges UP!
  } else {
    // Smooth tucked upstroke recovery (-1 -> +1)
    const k = (norm - 0.38) / 0.62;
    const ease = 0.5 - 0.5 * Math.cos(k * Math.PI);
    angle = THREE.MathUtils.lerp(-0.95, 1.0, ease);
    fold = Math.sin(k * Math.PI) * 0.32; // fold slightly inward as wing lifts
    liftSurge = -Math.sin(k * Math.PI) * 0.42; // subtle dip before next beat
  }
  return { angle, fold, liftSurge };
}

const _worldPos = new THREE.Vector3();
const _toCam = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();

export function createTurnaroundDragon3D(
  stufe: Stufe,
  sheetUrl: string,
  maxAniso = 4,
): DragonRig3D {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // billboardGroup strictly handles camera facing; tiltGroup handles pitch/bank/lift!
  const billboardGroup = new THREE.Group();
  bodyPivot.add(billboardGroup);
  const tiltGroup = new THREE.Group();
  billboardGroup.add(tiltGroup);

  const size = 6.8;
  // Shared high-density geometry centered at (0,0)
  const bodyGeo = new THREE.PlaneGeometry(size, size, 28, 28);

  // Helper: create a wing plane shifted so its local origin sits RIGHT at the shoulder socket!
  const makeWingGeo = (pivotUvX: number, pivotUvY: number): THREE.PlaneGeometry => {
    const g = new THREE.PlaneGeometry(size, size, 16, 16);
    const ox = (pivotUvX - 0.5) * size;
    const oy = (pivotUvY - 0.5) * size;
    g.translate(-ox, -oy, 0);
    return g;
  };

  // Exact shoulder socket positions inside the unified 640x640 turnaround cell!
  const leftShoulder = { u: 0.34, v: 0.56 };
  const rightShoulder = { u: 0.66, v: 0.56 };
  const sideShoulder = { u: 0.41, v: 0.55 };

  const wingLGeo = makeWingGeo(leftShoulder.u, leftShoulder.v);
  const wingRGeo = makeWingGeo(rightShoulder.u, rightShoulder.v);
  const wingSideGeoRight = makeWingGeo(sideShoulder.u, sideShoulder.v);
  const wingSideGeoLeft = makeWingGeo(1.0 - sideShoulder.u, sideShoulder.v);

  const sharedUniforms = {
    uMap: { value: null as THREE.Texture | null },
    uTexReady: { value: 0.0 },
    uWingPhase: { value: 0.0 },
    uWingAmp: { value: 0.72 },
    uTailWave: { value: 0.48 },
    uTime: { value: 0.0 },
    uSpeed: { value: 0.25 },
    uCelebrate: { value: 0.0 },
    uViewMode: { value: 2.0 }, // 0=front, 1=side, 2=back
    uFlipX: { value: 1.0 },
  };

  const trackedMats: THREE.ShaderMaterial[] = [];

  // Core Body (multi-layer micro extrusion so dragon has real sculpted thickness!)
  const sliceDepths = [-0.28, -0.18, -0.09, 0.0];
  for (let i = 0; i < sliceDepths.length; i++) {
    const isFront = i === sliceDepths.length - 1;
    const mat = new THREE.ShaderMaterial({
      vertexShader: BODY_VERT,
      fragmentShader: BODY_FRAG,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: isFront,
      uniforms: {
        ...sharedUniforms,
        uDepthOffset: { value: sliceDepths[i] },
        uShade: { value: isFront ? 1.03 : 0.66 },
        uAlphaCutoff: { value: isFront ? 0.14 : 0.45 },
        uIsBackSlice: { value: isFront ? 0.0 : 1.0 },
      },
    });
    trackedMats.push(mat);
    const m = new THREE.Mesh(bodyGeo, mat);
    m.renderOrder = 3 + i;
    tiltGroup.add(m);
  }

  // --- Articulated LEFT Wing Pivot (BACK/FRONT view left wing!) ---
  const wingLPivot = new THREE.Group();
  wingLPivot.position.set(
    (leftShoulder.u - 0.5) * size,
    (leftShoulder.v - 0.5) * size,
    -0.05,
  );
  const wingLMat = new THREE.ShaderMaterial({
    vertexShader: WING_VERT,
    fragmentShader: WING_FRAG,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: { ...sharedUniforms, uPartId: { value: 1.0 } },
  });
  trackedMats.push(wingLMat);
  const wingLMesh = new THREE.Mesh(wingLGeo, wingLMat);
  wingLMesh.renderOrder = 2;
  wingLPivot.add(wingLMesh);
  tiltGroup.add(wingLPivot);

  // --- Articulated RIGHT Wing Pivot (BACK/FRONT view right wing!) ---
  const wingRPivot = new THREE.Group();
  wingRPivot.position.set(
    (rightShoulder.u - 0.5) * size,
    (rightShoulder.v - 0.5) * size,
    -0.05,
  );
  const wingRMat = new THREE.ShaderMaterial({
    vertexShader: WING_VERT,
    fragmentShader: WING_FRAG,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: { ...sharedUniforms, uPartId: { value: 2.0 } },
  });
  trackedMats.push(wingRMat);
  const wingRMesh = new THREE.Mesh(wingRGeo, wingRMat);
  wingRMesh.renderOrder = 2;
  wingRPivot.add(wingRMesh);
  tiltGroup.add(wingRPivot);

  // --- Articulated SIDE Wing Pivot (huge ±48° vertical wing stroke in SIDE profile!) ---
  const wingSidePivot = new THREE.Group();
  wingSidePivot.visible = false;
  wingSidePivot.position.set(
    (sideShoulder.u - 0.5) * size,
    (sideShoulder.v - 0.5) * size,
    -0.06,
  );
  const wingSideMat = new THREE.ShaderMaterial({
    vertexShader: WING_VERT,
    fragmentShader: WING_FRAG,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: { ...sharedUniforms, uPartId: { value: 1.0 } },
  });
  trackedMats.push(wingSideMat);
  const wingSideMesh = new THREE.Mesh(wingSideGeoRight, wingSideMat);
  wingSideMesh.renderOrder = 2;
  wingSidePivot.add(wingSideMesh);
  tiltGroup.add(wingSidePivot);

  // Real 3D Wingtip Trail Sockets attached directly to the articulating wing pivots!
  const wingTipL = new THREE.Object3D();
  wingTipL.position.set(-size * 0.28, 0.72, -0.05);
  wingLPivot.add(wingTipL);

  const wingTipR = new THREE.Object3D();
  wingTipR.position.set(size * 0.28, 0.72, -0.05);
  wingRPivot.add(wingTipR);

  // Soft green elemental aura halo behind dragon
  const auraTex = createAuraSprite('#52f26b');
  const auraGeo = new THREE.PlaneGeometry(size * 1.25, size * 1.12);
  const auraMat = new THREE.MeshBasicMaterial({
    map: auraTex,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const auraMesh = new THREE.Mesh(auraGeo, auraMat);
  auraMesh.position.set(0, 0.2, -0.45);
  auraMesh.renderOrder = 1;
  tiltGroup.add(auraMesh);

  // Downstroke expanding air-draft gust ring (makes every wingbeat feel powerful & real!)
  const gustRings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; life: number }> = [];
  const gustGeo = new THREE.RingGeometry(0.95, 1.32, 28);
  gustGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 2; i++) {
    const gMat = new THREE.MeshBasicMaterial({
      color: 0xe6ffd6,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const gMesh = new THREE.Mesh(gustGeo, gMat);
    gMesh.renderOrder = 1;
    root.add(gMesh);
    gustRings.push({ mesh: gMesh, mat: gMat, life: 0 });
  }
  let nextGustIdx = 0;

  const breathLight = new THREE.PointLight(0x52f26b, 3.0, 20, 1.5);
  breathLight.position.set(0, 0.4, 0.6);
  tiltGroup.add(breathLight);

  let textures: TurnaroundTextures | null = null;
  let disposed = false;
  let currentMode: 'front' | 'side' | 'back' = 'back';

  loadTurnaroundTextures(sheetUrl, maxAniso).then((loaded) => {
    if (disposed || !loaded) return;
    textures = loaded;
    sharedUniforms.uMap.value =
      currentMode === 'front' ? loaded.front : currentMode === 'side' ? loaded.side : loaded.back;
    sharedUniforms.uTexReady.value = 1.0;
  });

  let uprightMode = false;
  let celebrateTimer = 0;

  const rig: DragonRig3D = {
    root,
    bodyPivot,
    wingTipL,
    wingTipR,
    breathLight,
    stufe,
    wingPhase: 0,
    lastFlapSign: 1,
    animWeights: {
      flapAmp: 0.72,
      flapFreq: 5.8,
      glideFold: 0,
      tailWave: 0.48,
      bodyLean: -0.34,
      hoverBob: 0.34,
    },
    setUpright(upright: boolean) {
      uprightMode = upright;
    },
    triggerCelebrate() {
      celebrateTimer = 1.15;
    },
    setCameraPosition(camPos: THREE.Vector3) {
      if (!textures) return;
      root.getWorldPosition(_worldPos);
      _toCam.subVectors(camPos, _worldPos);
      _toCam.y = 0;
      if (_toCam.lengthSq() < 0.0001) return;
      _toCam.normalize();

      billboardGroup.lookAt(camPos.x, _worldPos.y + bodyPivot.position.y, camPos.z);

      _forward.set(0, 0, -1).applyQuaternion(root.quaternion);
      _forward.y = 0;
      if (_forward.lengthSq() > 0.0001) _forward.normalize();

      _right.set(1, 0, 0).applyQuaternion(root.quaternion);
      _right.y = 0;
      if (_right.lengthSq() > 0.0001) _right.normalize();

      const dotFront = _toCam.dot(_forward);
      const dotRight = _toCam.dot(_right);

      let mode: 'front' | 'side' | 'back';
      let flipX = 1.0;

      if (uprightMode && dotFront > 0.12) {
        mode = 'front';
      } else if (dotFront < -0.52) {
        mode = 'back';
      } else if (dotFront > 0.52) {
        mode = 'front';
      } else {
        mode = 'side';
        flipX = dotRight > 0 ? -1.0 : 1.0;
      }

      currentMode = mode;
      const isSide = mode === 'side';
      wingLPivot.visible = !isSide;
      wingRPivot.visible = !isSide;
      wingSidePivot.visible = isSide;

      // Mirror side wing shoulder & geometry cleanly when dragon faces left vs right!
      if (isSide) {
        const sx = flipX < 0 ? 1.0 - sideShoulder.u : sideShoulder.u;
        wingSideMesh.geometry = flipX < 0 ? wingSideGeoLeft : wingSideGeoRight;
        wingSidePivot.position.set(
          (sx - 0.5) * size,
          (sideShoulder.v - 0.5) * size,
          -0.06,
        );
      }

      sharedUniforms.uViewMode.value = mode === 'front' ? 0.0 : isSide ? 1.0 : 2.0;
      sharedUniforms.uFlipX.value = flipX;
      sharedUniforms.uMap.value =
        mode === 'front' ? textures.front : isSide ? textures.side : textures.back;
    },
    update(dt, elapsed, state, speedRatio, bankRad, turnInput, pitchRad, onFlap) {
      const safeDt = Math.min(0.05, Math.max(0.001, dt));
      const w = rig.animWeights;

      // Expressive state-tuned wingbeat strength & speed
      let tAmp = 0.72; // strong, unmissable real wing stroke!
      let tFreq = 6.0;
      let tFold = 0.0;
      let tTail = 0.52;
      let tLean = uprightMode ? 0.0 : -0.34 - speedRatio * 0.14;
      let tBob = 0.36;

      switch (state) {
        case 'idle':
          tAmp = 0.24;
          tFreq = 2.4;
          tTail = 0.26;
          tBob = 0.18;
          break;
        case 'takeoff_prep':
          tAmp = 0.62;
          tFreq = 6.8;
          break;
        case 'takeoff':
        case 'climb':
          tAmp = 0.92;
          tFreq = 7.4;
          tLean = uprightMode ? -0.04 : -0.24;
          tBob = 0.48;
          break;
        case 'fast':
          tAmp = 0.68;
          tFreq = 7.2;
          tFold = 0.22;
          tTail = 0.72;
          break;
        case 'boost':
          tAmp = 0.56;
          tFreq = 9.0;
          tFold = 0.44;
          tTail = 0.96;
          tLean = -0.46;
          break;
        case 'dive':
          tAmp = 0.18;
          tFreq = 2.6;
          tFold = 0.62;
          tLean = -0.5;
          break;
        case 'bank_left':
        case 'bank_right':
          tAmp = 0.66;
          tFreq = 6.2;
          tFold = 0.14;
          tTail = 0.66;
          break;
        case 'landing_approach':
        case 'landing':
          tAmp = 0.82;
          tFreq = 6.8;
          tLean = -0.14;
          break;
        case 'hover':
          tAmp = 0.68;
          tFreq = 5.8;
          tLean = 0.0;
          tBob = 0.34;
          break;
        case 'victory':
          tAmp = 0.88;
          tFreq = 7.6;
          tTail = 0.85;
          tBob = 0.44;
          break;
        default:
          break;
      }

      if (celebrateTimer > 0) {
        celebrateTimer = Math.max(0, celebrateTimer - safeDt);
        const k = Math.sin((celebrateTimer / 1.15) * Math.PI);
        sharedUniforms.uCelebrate.value = k;
        auraMat.opacity = 0.2 + k * 0.38;
        breathLight.intensity = 3.0 + k * 4.5;
      } else {
        sharedUniforms.uCelebrate.value = 0;
        auraMat.opacity = 0.2;
        breathLight.intensity = 3.0;
      }

      w.flapAmp = THREE.MathUtils.damp(w.flapAmp, tAmp, 5.5, safeDt);
      w.flapFreq = THREE.MathUtils.damp(w.flapFreq, tFreq, 5.5, safeDt);
      w.glideFold = THREE.MathUtils.damp(w.glideFold, tFold, 5.5, safeDt);
      w.tailWave = THREE.MathUtils.damp(w.tailWave, tTail, 4.8, safeDt);
      w.bodyLean = THREE.MathUtils.damp(w.bodyLean, tLean, 4.8, safeDt);
      w.hoverBob = THREE.MathUtils.damp(w.hoverBob, tBob, 4.5, safeDt);

      // Advance phase and sample asymmetric weighted wingbeat!
      rig.wingPhase += safeDt * w.flapFreq;
      const beat = sampleWeightedWingbeat(rig.wingPhase);
      const sign = beat.angle >= 0 ? 1 : -1;

      // On every powerful downstroke transition: play wind SFX + spawn air-draft gust ring!
      if (sign < 0 && rig.lastFlapSign > 0 && w.flapAmp > 0.36) {
        onFlap?.(THREE.MathUtils.clamp(w.flapAmp, 0.3, 1.0));
        if (!uprightMode) {
          const g = gustRings[nextGustIdx]!;
          nextGustIdx = (nextGustIdx + 1) % gustRings.length;
          g.life = 0.48;
          g.mesh.position.set(0, -1.65, 0.1);
          g.mesh.scale.setScalar(0.55);
        }
      }
      rig.lastFlapSign = sign;

      // Update expanding air-draft gust rings beneath flapping wings
      for (const g of gustRings) {
        if (g.life > 0) {
          g.life = Math.max(0, g.life - safeDt);
          const prog = 1 - g.life / 0.48;
          g.mesh.scale.setScalar(0.55 + prog * 2.15);
          g.mesh.position.y = -1.65 - prog * 1.4;
          g.mat.opacity = (1 - prog) * 0.38;
        } else {
          g.mat.opacity = 0;
        }
      }

      sharedUniforms.uWingPhase.value = rig.wingPhase;
      sharedUniforms.uWingAmp.value = w.flapAmp;
      sharedUniforms.uTailWave.value = w.tailWave;
      sharedUniforms.uTime.value = elapsed;
      sharedUniforms.uSpeed.value = speedRatio;

      // --- REAL Articulated Dual-Wing Rotation! ---
      // Sweeps wings WIDE UP above the head (+42°) & DOWN past the shorts (-38°),
      // with authentic inward tuck on upstroke recovery AND 3D depth sweep!
      const flapRad = beat.angle * w.flapAmp * 0.68; // huge dramatic ~±40° arc!
      const foldRad = (beat.fold + w.glideFold * 0.6) * 0.48;
      const tuckScaleX = 1.0 - (beat.fold * 0.22 + w.glideFold * 0.25);

      // Left wing (+X points right, so negative Z raises left wing UP? Wait — check!)
      // Around +Z (out of screen toward viewer):
      //   Vector (-1, 0, 0) rotated by +rz -> (-cos, -sin) -> DOWN (-Y)!
      //   Vector (-1, 0, 0) rotated by -rz -> (-cos, +sin) -> UP (+Y)!
      wingLPivot.rotation.set(0.08, -foldRad - 0.14 * beat.angle, -flapRad);
      wingLPivot.scale.set(tuckScaleX, 1.0 + Math.abs(beat.angle) * 0.08, 1.0);

      // Right wing: (+1, 0, 0) rotated by +rz -> (+cos, +sin) -> UP (+Y)!
      wingRPivot.rotation.set(0.08, foldRad + 0.14 * beat.angle, flapRad);
      wingRPivot.scale.set(tuckScaleX, 1.0 + Math.abs(beat.angle) * 0.08, 1.0);

      // Side view wing behind back: HUGE ±48° vertical sweep!
      const dirSign = sharedUniforms.uFlipX.value > 0 ? 1 : -1;
      wingSidePivot.rotation.set(
        0,
        0,
        (-beat.angle * w.flapAmp * 0.78 + w.glideFold * 0.45) * dirSign,
      );
      wingSidePivot.scale.set(1.0 - w.glideFold * 0.22, 1.0, 1.0);

      // --- Weighted Body Lift Bounce (surges UP when wings drive DOWN!) ---
      const liftY = beat.liftSurge * w.hoverBob * (0.55 + w.flapAmp * 0.65);
      bodyPivot.position.y = liftY + Math.sin(elapsed * 2.2) * 0.1;

      // Aerodynamic pitch/bank tilt (never fights lookAt because applied on tiltGroup!)
      if (currentMode === 'side') {
        tiltGroup.rotation.x = THREE.MathUtils.damp(tiltGroup.rotation.x, 0, 6.0, safeDt);
        tiltGroup.rotation.z = THREE.MathUtils.damp(
          tiltGroup.rotation.z,
          uprightMode ? 0 : (w.bodyLean * 0.78 + pitchRad * 0.28) * dirSign,
          5.5,
          safeDt,
        );
      } else {
        tiltGroup.rotation.x = THREE.MathUtils.damp(
          tiltGroup.rotation.x,
          uprightMode
            ? 0
            : (currentMode === 'back' ? w.bodyLean * 0.92 : -w.bodyLean * 0.25) +
                beat.liftSurge * -0.06,
          5.5,
          safeDt,
        );
        tiltGroup.rotation.z = THREE.MathUtils.damp(
          tiltGroup.rotation.z,
          uprightMode ? 0 : bankRad * 0.3 + turnInput * -0.08,
          5.5,
          safeDt,
        );
      }

      // Subtle aerodynamic squash-and-stretch on strong wingbeats!
      const stretch = 1.0 + beat.liftSurge * 0.045;
      tiltGroup.scale.set(1.0 / Math.sqrt(stretch), stretch, 1.0);
    },
    dispose() {
      disposed = true;
      bodyGeo.dispose();
      wingLGeo.dispose();
      wingRGeo.dispose();
      wingSideGeoRight.dispose();
      wingSideGeoLeft.dispose();
      auraGeo.dispose();
      auraMat.dispose();
      auraTex.dispose();
      gustGeo.dispose();
      gustRings.forEach((g) => g.mat.dispose());
      trackedMats.forEach((m) => m.dispose());
    },
  };

  return rig;
}
