import * as THREE from 'three';
import type { Stufe } from '@pruefung/core';
import { KINGDOMS } from '../lib/kingdoms';
import { createWorldTextures, type WorldTextureSet } from './proceduralTextures';
import type { FlightRing, KingdomPalette3D, ShrineAnchor, WorldSizeConfig } from './types';

/**
 * High-detail atmospheric 3D dragon kingdoms featuring:
 * - Physically-inspired GLSL Sky Dome (Rayleigh/Mie scattering, silver-lined volumetric fBm clouds, zenith stars)
 * - Sculpted GLSL Terrain Shader with analytic finite-difference bump normals, rock strata, wet shorelines & AO
 * - Animated GLSL Water (A1), Cracked Glacier Ice (A2), and Flowing Molten Magma (B2)
 * - Weathered 512px PBR stone/bark/timber/conifer-needle materials with bump maps
 * - Composite multi-part cottages, bridges, ruins, castles, floating temples, billowing smoke plumes & bird flocks
 * - Clear unmissable flight corridor with Shrine #1 straight ahead (~46m)
 */

export const KINGDOM_PALETTES_3D: Record<Stufe, KingdomPalette3D> = {
  A1: {
    stufe: 'A1',
    skyZenith: 0x16385c,
    skyMid: 0x3b6c88,
    skyHorizon: 0xb6a482, // Rich warm golden-hour horizon without blowing out!
    sunColor: 0xffd28c,
    sunDir: [0.62, 0.32, -0.72],
    sunIntensity: 1.95,
    hemiSky: 0x6ea0a8,
    hemiGround: 0x1a2816,
    hemiIntensity: 0.62,
    rimColor: 0xaad090,
    rimIntensity: 0.58,
    fogColor: 0x76856e,
    fogDensity: 0.0016,
    exposure: 0.84,
    accentHex: '#5ee882',
    accentColor: 0x5ee882,
    waterColor: 0x185260,
    ambientKind: 'leaves',
    shrineTitle: 'Waldbibliothek',
    portalLabel: 'Waldportal',
  },
  A2: {
    stufe: 'A2',
    skyZenith: 0x09162c,
    skyMid: 0x1e3c5e,
    skyHorizon: 0x6f8ca8, // Deep Nordic twilight blue prevents white-on-white snow glare
    sunColor: 0xffe4c6,   // Low-angle alpine golden sun carves crisp 3D snow shadows
    sunDir: [-0.64, 0.28, -0.72],
    sunIntensity: 1.45,
    hemiSky: 0x5c82a8,
    hemiGround: 0x172538,
    hemiIntensity: 0.46,
    rimColor: 0x5cc4f5,
    rimIntensity: 0.52,
    fogColor: 0x5c7996,
    fogDensity: 0.00175,
    exposure: 0.72,
    accentHex: '#5cc4ff',
    accentColor: 0x5cc4ff,
    waterColor: 0x38749e,
    ambientKind: 'snow',
    shrineTitle: 'Kristalltempel',
    portalLabel: 'Eistor',
  },
  B1: {
    stufe: 'B1',
    skyZenith: 0x071d46,
    skyMid: 0x184880,
    skyHorizon: 0x628eb8, // Crisp golden-azure alpine horizon — zero white washout
    sunColor: 0xffd28e,
    sunDir: [0.64, 0.28, -0.71],
    sunIntensity: 1.72,
    hemiSky: 0x5c8dc4,
    hemiGround: 0x172434,
    hemiIntensity: 0.46,
    rimColor: 0x6ec6ff,
    rimIntensity: 0.62,
    fogColor: 0x3b628c,
    fogDensity: 0.0012,
    exposure: 0.76,
    accentHex: '#58bfff',
    accentColor: 0x58bfff,
    waterColor: 0x2270a0,
    ambientKind: 'clouds',
    shrineTitle: 'Himmelsarchiv',
    portalLabel: 'Wolkenpforte',
  },
  B2: {
    stufe: 'B2',
    skyZenith: 0x16203a,
    skyMid: 0x3b3450,
    skyHorizon: 0xd4834a,
    sunColor: 0xffc67c,
    sunDir: [0.54, 0.30, -0.78],
    sunIntensity: 1.88,
    hemiSky: 0x768cb2,
    hemiGround: 0x282226,
    hemiIntensity: 0.56,
    rimColor: 0xffb066,
    rimIntensity: 0.58,
    fogColor: 0x5c4a52,
    fogDensity: 0.0012,
    exposure: 0.84,
    accentHex: '#ff9e42',
    accentColor: 0xff9e42,
    waterColor: 0xd96b18,
    ambientKind: 'embers',
    shrineTitle: 'Kammer des Wissens',
    portalLabel: 'Vulkantor',
  },
};

export const WORLD_CONFIG: WorldSizeConfig = {
  radius: 470,
  playableRadius: 295,
  minAltitude: 6,
  maxAltitude: 142,
};

function seededRandom(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 0x100000000;
  };
}

/** Deterministic organic sculpted terrain height for each kingdom (Y-up). */
export function getKingdomTerrainHeight(stufe: Stufe, x: number, z: number): number {
  const dist = Math.hypot(x, z);
  const rim = THREE.MathUtils.smoothstep(dist, 210, 425);

  if (stufe === 'A1') {
    const rolling =
      Math.sin(x * 0.014) * Math.cos(z * 0.014) * 10.5 +
      Math.sin(x * 0.033 + 1.1) * Math.sin(z * 0.029 - 0.5) * 4.8 +
      Math.cos(x * 0.064 - z * 0.052) * 1.9;
    const riverX = Math.sin(z * 0.014) * 52;
    const riverDist = Math.abs(x - riverX);
    const carve = Math.exp(-(riverDist * riverDist) / 560) * 12.0;
    return Math.max(-3.0, 5.4 + rolling - carve) + rim * 84;
  }

  if (stufe === 'A2') {
    const lakeDist = Math.hypot(x - 16, z + 24);
    const lakeCarve = Math.exp(-(lakeDist * lakeDist) / 4800) * 11.4;
    const ridges =
      Math.abs(Math.sin(x * 0.019 + z * 0.011)) * 27 +
      Math.sin(z * 0.031 - x * 0.015) * 8.8 +
      Math.abs(Math.cos(x * 0.052 + z * 0.044)) * 4.2;
    return Math.max(0.0, 4.8 + ridges * 0.72 - lakeCarve) + rim * 108;
  }

  if (stufe === 'B1') {
    return -38 + Math.sin(x * 0.012) * Math.cos(z * 0.012) * 3;
  }

  // B2 Volcanic caldera with winding molten lava canyon
  const lavaX = Math.cos(z * 0.015) * 48;
  const lavaDist = Math.abs(x - lavaX);
  const canyon = Math.exp(-(lavaDist * lavaDist) / 720) * 13.4;
  const crags =
    Math.pow(Math.abs(Math.sin(x * 0.021 - z * 0.016)), 1.34) * 29 +
    Math.sin(x * 0.045) * Math.cos(z * 0.045) * 5.6;
  return Math.max(-0.2, 5.2 + crags * 0.74 - canyon) + rim * 110;
}

/** Sculpt a low-poly sphere/dodecahedron into a natural jagged rock/boulder silhouette. */
function sculptRockGeometry(radius: number, detail: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(radius, detail);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      0.84 +
      0.16 * Math.sin(x * 2.1 + seed) * Math.cos(z * 2.3 - seed * 0.7) +
      0.1 * Math.sin(y * 3.4 + x * 1.9);
    pos.setXYZ(i, x * n * 1.15, y * n * 0.78, z * n);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Sculpt an organic scalloped conifer branch-bough tier with drooping wavy tips (no smooth cartoon cones!). */
function sculptBoughTier(
  radius: number,
  height: number,
  yOffset: number,
  lobes: number,
  seed: number,
): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(radius, height, 14, 3);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.05) {
      const ang = Math.atan2(z, x);
      const t = 1 - (y + height * 0.5) / height; // 1 near bottom skirt, 0 near tip
      const scallop = 1 + Math.sin(ang * lobes + seed) * 0.18 * t + Math.cos(ang * (lobes + 2) - seed) * 0.09 * t;
      const flare = 1 + t * t * 0.14;
      const droop = -Math.pow(t, 1.8) * (0.45 + 0.55 * (Math.sin(ang * lobes + seed) * 0.5 + 0.5)) * (height * 0.14);
      pos.setXYZ(i, x * scallop * flare, y + droop + yOffset, z * scallop * flare);
    } else {
      pos.setY(i, y + yOffset);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/** Sculpt a craggy organic underside cliff base with layered basalt ribs & stalactite taper for floating islands. */
function sculptIslandBaseGeometry(
  radius: number,
  depth: number,
  seed: number,
): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(radius, depth, 20, 7);
  geo.rotateX(Math.PI);
  geo.translate(0, -depth * 0.5, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const t = Math.min(1, Math.max(0, -y / depth)); // 0 at top rim, 1 at bottom tip
    if (r > 0.05) {
      const ang = Math.atan2(z, x);
      const ridge =
        1 +
        Math.sin(ang * 5 + seed) * 0.14 * (1 - t * 0.35) +
        Math.cos(ang * 9 - seed * 1.4 + t * 4.2) * 0.09 +
        Math.sin(y * 0.38 + seed) * 0.07;
      // Stepped cliff shelf overhang just below the grass cap
      const shelf = t < 0.25 ? 1.04 : 1.0 - t * 0.12;
      pos.setXYZ(i, x * ridge * shelf, y, z * ridge * shelf);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/** Sculpt a natural scalloped mossy meadow crown for floating sky islands (no flat plastic disks!). */
function sculptIslandCrownGeometry(radius: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(radius * 1.02, radius * 0.96, 4.4, 22, 3);
  geo.translate(0, -0.35, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.1) {
      const ang = Math.atan2(z, x);
      const radNoise = 1 + Math.sin(ang * 5 + seed) * 0.08 + Math.cos(ang * 8 - seed) * 0.05;
      const topBump = y > 0 ? Math.sin(x * 0.18 + seed) * Math.cos(z * 0.18 - seed) * 0.95 : 0;
      pos.setXYZ(i, x * radNoise, y + topBump, z * radNoise);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

// --- Shared GLSL Noise Helpers (Seamless C2 2D Simplex Noise — zero grid/patch seams!) ---
const GLSL_NOISE = /* glsl */ `
  vec3 _mod289v3(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec2 _mod289v2(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec3 _permute3(vec3 x) { return _mod289v3(((x * 34.0) + 1.0) * x); }

  // Safe bounded hash (used only for tiny discrete sparkles, never interpolated)
  float hash21(vec2 p) {
    p = _mod289v2(p);
    p = fract(p * vec2(0.1031, 0.1030));
    p += dot(p, p.yx + 33.33);
    return fract((p.x + p.y) * p.x);
  }

  // True 2D Simplex Noise (Gustavson) — isotropic, C2-smooth, zero rectangular/diagonal grid artifacts
  float snoise(vec2 v) {
    const vec4 C = vec4(
      0.211324865405187,  // (3.0 - sqrt(3.0)) / 6.0
      0.366025403784439,  // 0.5 * (sqrt(3.0) - 1.0)
     -0.577350269189626,  // -1.0 + 2.0 * C.x
      0.024390243902439   // 1.0 / 41.0
    );
    vec2 i  = floor(v + dot(v, C.yy));
    vec2 x0 = v - i + dot(i, C.xx);
    vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    vec4 x12 = x0.xyxy + C.xxzz;
    x12.xy -= i1;
    i = _mod289v2(i);
    vec3 p = _permute3(_permute3(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
    vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
    m = m * m;
    m = m * m;
    vec3 x = 2.0 * fract(p * C.www) - 1.0;
    vec3 h = abs(x) - 0.5;
    vec3 ox = floor(x + 0.5);
    vec3 a0 = x - ox;
    m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
    vec3 g;
    g.x  = a0.x * x0.x + h.x * x0.y;
    g.yz = a0.yz * x12.xz + h.yz * x12.yw;
    return 130.0 * dot(m, g);
  }

  // Normalized 0..1 smooth noise drop-in replacement
  float vnoise(vec2 p) {
    return clamp(snoise(p * 0.55) * 0.5 + 0.5, 0.0, 1.0);
  }

  // Seamless 4-octave fractal Brownian motion (0..1)
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    float norm = 0.0;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * (snoise(p * 0.52) * 0.5 + 0.5);
      norm += a;
      p = rot * p * 2.03 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return clamp(v / norm, 0.0, 1.0);
  }

  // Richer 5-octave fBM for sky cumulus & cirrus detail (0..1)
  float fbm5(vec2 p) {
    float v = 0.0;
    float a = 0.52;
    float norm = 0.0;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 5; i++) {
      v += a * (snoise(p * 0.48) * 0.5 + 0.5);
      norm += a;
      p = rot * p * 2.06 + vec2(13.3, 29.1);
      a *= 0.48;
    }
    return clamp(v / norm, 0.0, 1.0);
  }
`;

export interface ShrineVisual {
  anchor: ShrineAnchor;
  group: THREE.Group;
  artifact: THREE.Group;
  beaconBeam: THREE.Mesh;
  beaconMat: THREE.MeshBasicMaterial;
  haloRing: THREE.Mesh;
  haloMat: THREE.MeshBasicMaterial;
  glowLight: THREE.PointLight;
}

export interface RingVisual {
  ring: FlightRing;
  mesh: THREE.Mesh;
  swirl: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
}

interface BirdAgent {
  group: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  centerX: number;
  centerZ: number;
  radius: number;
  alt: number;
  speed: number;
  phase: number;
}

interface SmokeOrigin {
  x: number;
  y: number;
  z: number;
  scale: number;
}

export interface BuiltKingdomWorld {
  stufe: Stufe;
  palette: KingdomPalette3D;
  root: THREE.Group;
  shrines: ShrineVisual[];
  rings: RingVisual[];
  waterMesh: THREE.Mesh | null;
  skyMat: THREE.ShaderMaterial;
  auroraMesh: THREE.Mesh | null;
  cloudsGroup: THREE.Group | null;
  weatherPoints: THREE.Points;
  textures: WorldTextureSet;
  update: (dt: number, elapsed: number, playerPos: THREE.Vector3) => void;
  setActiveShrine: (index: number) => void;
  markShrineCompleted: (index: number) => void;
  markRingCollected: (id: number) => void;
  dispose: () => void;
}

export function generateFlightRoute(
  stufe: Stufe,
  labels: string[],
): { shrines: ShrineAnchor[]; rings: FlightRing[]; startPos: THREE.Vector3; startYaw: number } {
  const count = Math.max(1, labels.length);
  const shrines: ShrineAnchor[] = [];
  const rings: FlightRing[] = [];
  const rnd = seededRandom(stufe === 'A1' ? 11 : stufe === 'A2' ? 22 : stufe === 'B1' ? 33 : 44);

  // Spawn clearly ABOVE forest canopies & volcanic rock pillars for a commanding aerial view!
  const baseAlt = stufe === 'B1' ? 38 : stufe === 'A1' ? 40 : stufe === 'B2' ? 44 : 34;
  const startPos = new THREE.Vector3(0, baseAlt + 4, 156);
  const startYaw = 0;

  // Evenly-spaced scenic grand loop across the valley:
  // - Checkpoint #1 sits cleanly straight ahead (~48m from spawn).
  // - Every checkpoint lies on a smooth closed/nearly-closed oval with uniform
  //   spacing (~80-92m apart), minimum separation >= 74m, and generous margin inside minimap bounds.
  const routePoints: THREE.Vector3[] = [];
  const radiusX = count <= 4 ? 86 : 114;
  const radiusZ = count <= 4 ? 88 : 114;
  const arcCenterZ = -6;
  const startAngle = 0; // cos(0) -> z = arcCenterZ + radiusZ ≈ +108 (straight ahead of spawn!)
  const totalSweep =
    count <= 2
      ? Math.PI * 0.72
      : Math.PI * 2 * ((count - 0.15) / count);

  for (let i = 0; i < count; i++) {
    const t = count <= 1 ? 0 : i / Math.max(1, count - 1);
    const ang = startAngle - t * totalSweep;
    const radialWobble = i === 0 ? 0 : Math.sin(i * 2.15) * 9;
    let x = Math.sin(ang) * (radiusX + radialWobble);
    let z = arcCenterZ + Math.cos(ang) * (radiusZ + radialWobble * 0.7);

    // Gentle push-apart safety so no two checkpoints ever overlap or bunch up
    for (let pass = 0; pass < 5; pass++) {
      for (let j = 0; j < routePoints.length; j++) {
        const other = routePoints[j]!;
        const dx = x - other.x;
        const dz = z - other.z;
        const d = Math.hypot(dx, dz);
        const minSep = 74;
        if (d < minSep && d > 0.001) {
          const push = (minSep - d) * 0.65;
          x += (dx / d) * push;
          z += (dz / d) * push;
        }
      }
      const distC = Math.hypot(x, z);
      const maxRouteR = Math.min(148, WORLD_CONFIG.playableRadius - 85);
      if (distC > maxRouteR) {
        const sc = maxRouteR / distC;
        x *= sc;
        z *= sc;
      }
    }

    const groundY = getKingdomTerrainHeight(stufe, x, z);
    // Keep EVERY checkpoint floating majestically ABOVE the tallest trees & basalt pillars!
    const clearance = stufe === 'A1' ? 35 : stufe === 'B2' ? 40 : stufe === 'A2' ? 28 : 30;
    const y =
      stufe === 'B1'
        ? baseAlt + 6 + Math.sin(i * 1.2) * 7
        : Math.max(groundY + clearance, baseAlt + (i % 3) * 4.0);
    routePoints.push(new THREE.Vector3(x, y, z));
  }

  for (let i = 0; i < count; i++) {
    const p = routePoints[i]!;
    const prev = i === 0 ? startPos : routePoints[i - 1]!;
    const dx = p.x - prev.x;
    const dz = p.z - prev.z;
    const approachHeading = Math.atan2(-dx, -dz);

    shrines.push({
      id: i,
      x: p.x,
      y: p.y,
      z: p.z,
      radius: 23.5,
      approachHeading,
      label: labels[i] ?? `Station ${i + 1}`,
      completed: false,
      active: i === 0,
    });

    // Place each Golden Speed Ring cleanly along the approach lane (42% along the leg)
    // so flying through it smoothly slingshots the dragon right into the nearest station!
    const rx = THREE.MathUtils.lerp(prev.x, p.x, 0.42);
    const ry = THREE.MathUtils.lerp(prev.y, p.y, 0.42) + 1.8;
    const rz = THREE.MathUtils.lerp(prev.z, p.z, 0.42);
    const rClear = stufe === 'A1' ? 32 : stufe === 'B2' ? 34 : 25;
    rings.push({
      id: rings.length,
      x: rx + (i === 0 ? 0 : (rnd() - 0.5) * 2),
      y: Math.max(getKingdomTerrainHeight(stufe, rx, rz) + rClear, ry),
      z: rz,
      radius: 11.4,
      yaw: approachHeading,
      collected: false,
    });
  }

  return { shrines, rings, startPos, startYaw };
}

export function buildKingdomWorld3D(
  stufe: Stufe,
  shrineAnchors: ShrineAnchor[],
  flightRings: FlightRing[],
  maxAniso = 4,
  options?: { isMobile?: boolean; isLowEnd?: boolean },
): BuiltKingdomWorld {
  const isMobile = Boolean(options?.isMobile);
  const isLowEnd = Boolean(options?.isLowEnd);
  const palette = KINGDOM_PALETTES_3D[stufe];
  const textures = createWorldTextures(stufe, maxAniso, isLowEnd);
  const root = new THREE.Group();
  const rnd = seededRandom(stufe === 'A1' ? 701 : stufe === 'A2' ? 702 : stufe === 'B1' ? 703 : 704);
  let mobileFrameParity = 0;

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const extraTextures: THREE.Texture[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Subtle harmony tint from the kingdom map (kept very gentle so terrain looks genuinely photorealistic!)
  const realMapTex = new THREE.TextureLoader().load(KINGDOMS[stufe].mapImage);
  realMapTex.colorSpace = THREE.SRGBColorSpace;
  realMapTex.anisotropy = Math.max(1, maxAniso);
  realMapTex.wrapS = THREE.ClampToEdgeWrapping;
  realMapTex.wrapT = THREE.ClampToEdgeWrapping;
  extraTextures.push(realMapTex);

  const smokeOrigins: SmokeOrigin[] = [];
  const birds: BirdAgent[] = [];
  const floatingSpinners: {
    obj: THREE.Object3D;
    baseY: number;
    amp: number;
    speed: number;
    spinY: number;
    spinZ?: number;
    phase: number;
  }[] = [];
  let skyLanterns: {
    mesh: THREE.InstancedMesh;
    coords: { x: number; y: number; z: number; spd: number; ph: number; s: number }[];
  } | null = null;
  let auroraMesh2: THREE.Mesh | null = null;

  // --- 1. Seamless Atmospheric GLSL Sky Dome (Rayleigh/Mie, Dual-Layer Self-Shadowed Clouds, Cirrus, Stars) ---
  const sunVec = new THREE.Vector3(...palette.sunDir).normalize();
  const skyGeo = trackGeo(
    new THREE.SphereGeometry(560, isLowEnd ? 32 : 64, isLowEnd ? 24 : 48),
  );
  const skyMat = trackMat(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uZenith: { value: new THREE.Color(palette.skyZenith) },
        uMid: { value: new THREE.Color(palette.skyMid) },
        uHorizon: { value: new THREE.Color(palette.skyHorizon) },
        uSunColor: { value: new THREE.Color(palette.sunColor) },
        uSunDir: { value: sunVec },
        uCloudTint: {
          value: new THREE.Color(
            stufe === 'B2'
              ? 0xf4cfb2
              : stufe === 'A2'
                ? 0xdcebf8
                : stufe === 'B1'
                  ? 0xefe4d2
                  : 0xfff8ec,
          ),
        },
        uCloudShadow: {
          value: new THREE.Color(
            stufe === 'B2'
              ? 0x454a64
              : stufe === 'A2'
                ? 0x5c7696
                : stufe === 'B1'
                  ? 0x324d73
                  : 0x5d7a96,
          ),
        },
        uCloudDensity: {
          value: stufe === 'B2' ? 0.44 : stufe === 'B1' ? 0.42 : 0.46,
        },
        uStarAmt: { value: stufe === 'A2' ? 0.78 : stufe === 'B2' ? 0.30 : 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uZenith;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform vec3 uCloudTint;
        uniform vec3 uCloudShadow;
        uniform float uCloudDensity;
        uniform float uStarAmt;
        varying vec3 vWorldDir;
        ${GLSL_NOISE}

        // Seamless domain-warped cumulus density field
        float cloudShape(vec2 p, float t) {
          vec2 warp = vec2(
            snoise(p * 0.42 + vec2(t * 0.008, 0.0)),
            snoise(p * 0.42 + vec2(5.2, -t * 0.006))
          ) * 0.55;
          float base = fbm5(p * 0.92 + warp * 0.65);
          float puff = fbm(p * 2.15 - vec2(t * 0.012, -t * 0.005));
          return base * 0.74 + puff * 0.26;
        }

        void main() {
          vec3 d = normalize(vWorldDir);
          vec3 sunDir = normalize(uSunDir);
          float h = clamp(d.y, 0.0, 1.0);

          // Rich Rayleigh vertical sky gradient
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.26, h));
          col = mix(col, uZenith, smoothstep(0.20, 0.85, h));

          // Soft atmospheric horizon scattering glow (gentle warm band near horizon)
          float horizonBand = exp(-abs(d.y) * 8.2);
          col = mix(col, uHorizon * 1.06 + uSunColor * 0.16, horizonBand * 0.48);

          // Subtle azimuthal warm sunlight wash toward the sun side of the sky
          float sunDot = max(dot(d, sunDir), 0.0001);
          float sunHorizon = pow(sunDot, 3.0) * exp(-max(d.y, 0.0) * 3.8);
          col += uSunColor * sunHorizon * 0.22;

          // Volumetric crepuscular solar god-rays + Mie solar corona + crisp sun disc
          float rayAngle = atan(d.y - sunDir.y, d.x - sunDir.x);
          float rays = pow(sunDot, 5.0) * (
            0.55 +
            0.45 * sin(rayAngle * 9.0 + uTime * 0.18) * cos(rayAngle * 5.0 - uTime * 0.12)
          ) * smoothstep(-0.04, 0.36, d.y);
          col += uSunColor * pow(sunDot, 10.0) * 0.18;
          col += uSunColor * rays * 0.20;
          col += uSunColor * pow(sunDot, 72.0) * 0.34;
          col += mix(uSunColor, vec3(1.0), 0.45) * smoothstep(0.9972, 0.9993, sunDot) * 1.18;

          // Soft Milky Way dust band + crisp smooth twinkling stars (A2 & B2)
          if (uStarAmt > 0.01 && d.y > 0.08) {
            float mw = smoothstep(0.45, 0.85, fbm(d.xz / (d.y + 0.32) * 1.35 + vec2(3.1, -1.7)));
            float bm = d.x * 1.15 + d.z * 0.62 - 0.18;
            float bandMask = exp(-(bm * bm) * 6.5);
            col += mix(vec3(0.14, 0.22, 0.42), vec3(0.32, 0.28, 0.46), mw) * mw * bandMask * uStarAmt * 0.42 * smoothstep(0.08, 0.42, d.y);

            // Smooth spherical star dots (no blocky squares!)
            vec2 sCoord = d.xz / (d.y + 0.16) * 85.0;
            vec2 sCell = floor(sCoord);
            vec2 sF = fract(sCoord) - 0.5;
            float rnd = hash21(sCell);
            if (rnd > 0.978) {
              vec2 jitter = (vec2(hash21(sCell + 1.3), hash21(sCell + 7.1)) - 0.5) * 0.52;
              float starDist = length(sF - jitter);
              float starSize = mix(0.08, 0.17, hash21(sCell + 19.7));
              float spark = smoothstep(starSize, 0.0, starDist);
              float twinkle = 0.65 + 0.35 * sin(uTime * 2.6 + rnd * 120.0);
              vec3 starTint = mix(vec3(0.84, 0.92, 1.0), vec3(1.0, 0.94, 0.82), hash21(sCell + 4.9));
              col += starTint * spark * twinkle * uStarAmt * smoothstep(0.10, 0.45, d.y);
            }
          }

          // Two-layer seamless volumetric parallax clouds
          if (d.y > 0.015) {
            // Smooth perspective projection (clamped denominator avoids extreme stretching near horizon)
            float projY = d.y + 0.24;
            float horizonFade = smoothstep(0.015, 0.18, d.y);
            vec2 baseUv = d.xz / projY;

            // Layer 1: High-altitude wispy silky cirrus streaks
            vec2 cirrusUv = baseUv * vec2(0.85, 2.35) + vec2(uTime * 0.0045, uTime * 0.002);
            float ciWarp = snoise(cirrusUv * 0.7) * 0.45;
            float cirrus = fbm(cirrusUv * 1.45 + vec2(ciWarp, ciWarp * 0.4));
            float cirrusMask = smoothstep(0.56, 0.84, cirrus) * smoothstep(0.04, 0.26, d.y) * 0.34;
            vec3 cirrusCol = mix(uCloudTint * 0.94, uSunColor * 1.05, pow(sunDot, 2.0) * 0.42);
            col = mix(col, cirrusCol, cirrusMask);

            // Layer 2: Soft self-shadowed volumetric cumulus banks
            vec2 cuv = baseUv * 1.42 + vec2(uTime * 0.010, uTime * 0.005);
            float density = cloudShape(cuv, uTime);
            float thresh = 0.56 - uCloudDensity * 0.16;
            float cloudAlpha = smoothstep(thresh, thresh + 0.26, density);

            if (cloudAlpha > 0.002) {
              // Directional sunlight shadow sampling toward the sun
              vec2 sunStep = normalize(sunDir.xz + vec2(0.0001)) * 0.18;
              float occ1 = cloudShape(cuv + sunStep, uTime);
              float occ2 = cloudShape(cuv + sunStep * 2.4, uTime);
              float lightVal = clamp(1.0 - (occ1 - density) * 2.4 - (occ2 - density) * 1.15, 0.0, 1.0);
              float sunScatter = pow(sunDot, 4.0) * (1.0 - smoothstep(0.52, 0.86, density)) * 0.55;
              float silverRim = smoothstep(thresh, thresh + 0.12, density) * (1.0 - smoothstep(thresh + 0.12, thresh + 0.30, density));

              // Blend cool shaded underside toward warm sunlit ivory crest
              float litFactor = clamp(lightVal * 0.68 + smoothstep(0.05, 0.45, d.y) * 0.18 + 0.14, 0.0, 1.0);
              vec3 litCol = uCloudTint * 1.06 + uSunColor * (0.14 + sunScatter + silverRim * 0.28);
              vec3 cloudCol = mix(uCloudShadow, litCol, litFactor);

              // Aerial perspective melts distant horizon clouds smoothly into the horizon haze
              cloudCol = mix(uHorizon, cloudCol, smoothstep(0.02, 0.26, d.y));
              col = mix(col, cloudCol, cloudAlpha * horizonFade * 0.86);
            }
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }),
  );
  root.add(new THREE.Mesh(skyGeo, skyMat));

  // Aurora Borealis for A2 Crystal Ice Kingdom
  let auroraMesh: THREE.Mesh | null = null;
  if (stufe === 'A2') {
    const auroraGeo = trackGeo(new THREE.PlaneGeometry(600, 108, 60, 8));
    const positions = auroraGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < positions.count; i++) {
      const px = positions.getX(i);
      positions.setZ(i, Math.sin(px * 0.018) * 46);
    }
    auroraGeo.computeVertexNormals();
    const auroraMat = trackMat(
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 } },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          uniform float uTime;
          void main() {
            vUv = uv;
            vec3 p = position;
            p.z += sin(p.x * 0.022 + uTime * 0.45) * 16.0;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec2 vUv;
          uniform float uTime;
          void main() {
            float wave = sin(vUv.x * 18.0 + uTime * 0.55) * 0.5 + 0.5;
            float rays = sin(vUv.x * 64.0 - uTime * 0.95) * 0.5 + 0.5;
            float fade = sin(vUv.x * 3.14159) * smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.14, vUv.y);
            vec3 col = mix(vec3(0.14, 0.94, 0.7), vec3(0.4, 0.56, 1.0), wave);
            gl_FragColor = vec4(col, fade * (0.26 + 0.34 * rays));
          }
        `,
      }),
    );
    auroraMesh = new THREE.Mesh(auroraGeo, auroraMat);
    auroraMesh.position.set(0, 158, -245);
    auroraMesh.rotation.x = 0.22;
    root.add(auroraMesh);

    // Secondary sweeping violet-emerald high aurora ribbon for layered depth
    const auroraMat2 = trackMat(
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 } },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          uniform float uTime;
          void main() {
            vUv = uv;
            vec3 p = position;
            p.z += cos(p.x * 0.018 - uTime * 0.38) * 20.0;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec2 vUv;
          uniform float uTime;
          void main() {
            float wave = sin(vUv.x * 14.0 - uTime * 0.48) * 0.5 + 0.5;
            float rays = sin(vUv.x * 54.0 + uTime * 0.85) * 0.5 + 0.5;
            float fade = sin(vUv.x * 3.14159) * smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.16, vUv.y);
            vec3 col = mix(vec3(0.45, 0.48, 1.0), vec3(0.18, 0.96, 0.78), wave);
            gl_FragColor = vec4(col, fade * (0.18 + 0.26 * rays));
          }
        `,
      }),
    );
    auroraMesh2 = new THREE.Mesh(auroraGeo, auroraMat2);
    auroraMesh2.position.set(42, 182, -210);
    auroraMesh2.rotation.set(0.28, -0.32, 0.05);
    root.add(auroraMesh2);
  }

  // --- 2. Photorealistic Sculpted GLSL Terrain & Animated Liquid Shaders ---
  let waterMesh: THREE.Mesh | null = null;
  let waterShaderMat: THREE.ShaderMaterial | null = null;
  let terrainShaderMat: THREE.ShaderMaterial | null = null;
  let waterfallShaderMat: THREE.ShaderMaterial | null = null;
  let cloudsGroup: THREE.Group | null = null;

  if (stufe !== 'B1') {
    const segs = isLowEnd ? 72 : isMobile ? 116 : 148;
    const size = WORLD_CONFIG.radius * 2;
    const tGeo = trackGeo(new THREE.PlaneGeometry(size, size, segs, segs));
    tGeo.rotateX(-Math.PI / 2);
    const pos = tGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, getKingdomTerrainHeight(stufe, pos.getX(i), pos.getZ(i)));
    }
    tGeo.computeVertexNormals();

    terrainShaderMat = trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          uRealMap: { value: realMapTex },
          uSunDir: { value: sunVec },
          uSunColor: { value: new THREE.Color(palette.sunColor) },
          uHemiSky: { value: new THREE.Color(palette.hemiSky) },
          uHemiGround: { value: new THREE.Color(palette.hemiGround) },
          uFogColor: { value: new THREE.Color(palette.fogColor) },
          uFogDensity: { value: palette.fogDensity },
          uBiome: { value: stufe === 'A1' ? 0 : stufe === 'A2' ? 1 : 3 },
          uTime: { value: 0 },
        },
        vertexShader: /* glsl */ `
          varying vec3 vWorldPos;
          varying vec3 vNormalW;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vNormalW = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D uRealMap;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform vec3 uHemiSky;
          uniform vec3 uHemiGround;
          uniform vec3 uFogColor;
          uniform float uFogDensity;
          uniform float uBiome;
          uniform float uTime;
          varying vec3 vWorldPos;
          varying vec3 vNormalW;
          ${GLSL_NOISE}

          float detailHeight(vec2 xz) {
            float baseFbm = fbm(xz * 0.11) * 0.68 + vnoise(xz * 0.48) * 0.22;
            if (uBiome > 0.5 && uBiome < 1.5) {
              // Wind-carved sastrugi snowdrifts & crisp alpine ridges
              float drift = fbm(xz * vec2(0.075, 0.24) + vec2(fbm(xz * 0.04) * 1.6, 0.0));
              return baseFbm * 0.72 + drift * 0.28;
            }
            return baseFbm + vnoise(xz * 0.45) * 0.08;
          }

          void main() {
            vec3 nBase = normalize(vNormalW);
            float h = vWorldPos.y;
            vec2 xz = vWorldPos.xz;

            // Analytic finite-difference micro-bump normal so ground & cliffs feel sculpted!
            float eps = 0.5;
            float hC = detailHeight(xz);
            float hX = detailHeight(xz + vec2(eps, 0.0));
            float hZ = detailHeight(xz + vec2(0.0, eps));
            float bumpScale = uBiome > 2.5 ? 2.85 : uBiome > 0.5 ? 2.25 : 2.1;
            vec3 n = normalize(nBase + vec3((hC - hX) * bumpScale, 0.0, (hC - hZ) * bumpScale));

            float slope = 1.0 - clamp(nBase.y, 0.0, 1.0);
            float fine = vnoise(xz * 0.62);
            float strata = sin(h * 1.15 + hC * 4.2) * 0.5 + 0.5;
            float cavityAO = clamp(0.74 + hC * 0.36 - slope * 0.24, 0.5, 1.06);

            vec3 flatCol;
            vec3 rockCol;
            vec3 peakCol;
            vec3 shoreCol;

            if (uBiome < 0.5) {
              // A1 Rich emerald forest floor, mossy granite ridges & pebble riverbanks (zero washed-out olive!)
              shoreCol = mix(vec3(0.22, 0.19, 0.14), vec3(0.34, 0.30, 0.22), fine);
              flatCol = mix(vec3(0.08, 0.20, 0.06), vec3(0.18, 0.28, 0.10), hC);
              rockCol = mix(vec3(0.18, 0.19, 0.17), vec3(0.32, 0.33, 0.29), strata * 0.65 + fine * 0.35);
              peakCol = vec3(0.38, 0.40, 0.36);
            } else if (uBiome < 1.5) {
              // A2 Balanced 4K Nordic snowdrifts, cool slate shadows & exposed dark alpine granite cliffs
              shoreCol = mix(vec3(0.14, 0.26, 0.38), vec3(0.26, 0.40, 0.52), fine);
              flatCol = mix(vec3(0.45, 0.56, 0.70), vec3(0.74, 0.81, 0.89), hC);
              rockCol = mix(vec3(0.11, 0.14, 0.19), vec3(0.24, 0.29, 0.37), strata * 0.65 + fine * 0.35);
              peakCol = mix(vec3(0.68, 0.76, 0.85), vec3(0.80, 0.86, 0.92), fine);
            } else {
              // B2 Scenic Golden-Sunset Highland Cliffs — mossy heather slopes & cool weathered granite peaks
              shoreCol = mix(vec3(0.16, 0.11, 0.08), vec3(0.24, 0.16, 0.11), fine);
              flatCol = mix(vec3(0.10, 0.12, 0.09), vec3(0.19, 0.17, 0.12), hC);
              rockCol = mix(vec3(0.15, 0.16, 0.19), vec3(0.28, 0.29, 0.33), strata * 0.70 + fine * 0.30);
              peakCol = mix(vec3(0.32, 0.32, 0.35), vec3(0.46, 0.44, 0.42), fine);
            }

            // Very subtle color-harmony kiss from the kingdom artwork (zero cartoon smearing)
            vec2 mapUv = clamp(xz / 440.0 + 0.5, 0.0, 1.0);
            vec3 painted = texture2D(uRealMap, vec2(mapUv.x, 1.0 - mapUv.y)).rgb;
            float inValley = 1.0 - smoothstep(140.0, 290.0, length(xz));

            float slopeMin = (uBiome > 0.5 && uBiome < 1.5) ? 0.12 : 0.15;
            float slopeMax = (uBiome > 0.5 && uBiome < 1.5) ? 0.35 : 0.42;
            vec3 albedo = mix(flatCol, rockCol, smoothstep(slopeMin, slopeMax, slope));
            albedo = mix(albedo, shoreCol, 1.0 - smoothstep(0.4, 3.0, h));
            albedo = mix(albedo, peakCol, smoothstep(32.0, 72.0, h) * (1.0 - smoothstep(0.32, 0.58, slope)));
            albedo = mix(albedo, mix(albedo, painted, 0.14), inValley * 0.55);
            albedo *= cavityAO;

            // Subtle amber magma veins confined strictly to the lower gorge canyon rim
            float lavaGlow = 0.0;
            if (uBiome > 2.5) {
              float crack = smoothstep(0.84, 0.95, fbm(xz * 0.085 + vec2(0.0, uTime * 0.025)));
              lavaGlow = crack * (1.0 - smoothstep(1.2, 4.2, h)) * 0.65;
            }

            // Physically-based lighting: warm sun diffuse + cool ambient + crisp grazing specular
            vec3 lDir = normalize(uSunDir);
            vec3 vDir = normalize(cameraPosition - vWorldPos);
            float ndl = max(dot(n, lDir), 0.0);
            float hemi = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
            vec3 ambient = mix(uHemiGround, uHemiSky, hemi) * (uBiome > 2.5 ? 0.58 : uBiome > 0.5 ? 0.52 : 0.56);
            vec3 halfVec = normalize(lDir + vDir);
            float wetness = (1.0 - smoothstep(1.0, 3.6, h)) * (uBiome < 0.5 ? 0.5 : 0.15);
            float specPow = uBiome > 0.5 && uBiome < 1.5 ? 48.0 : uBiome > 2.5 ? 32.0 : 28.0;
            float specStrength = (uBiome > 0.5 && uBiome < 1.5 ? 0.22 : 0.14) + wetness;
            float spec = pow(max(dot(n, halfVec), 0.0), specPow) * specStrength;

            // Smooth sub-pixel circular diamond-dust snow glints (zero blocky squares!)
            float glint = 0.0;
            if (uBiome > 0.5 && uBiome < 1.5) {
              vec2 spUv = xz * 3.2;
              vec2 spCell = floor(spUv);
              vec2 spF = fract(spUv) - 0.5;
              float spChance = hash21(spCell);
              if (spChance > 0.93) {
                vec2 spJ = (vec2(hash21(spCell + 2.1), hash21(spCell + 7.7)) - 0.5) * 0.62;
                float spDot = smoothstep(0.14, 0.0, length(spF - spJ));
                glint = spDot * ndl * pow(max(dot(n, halfVec), 0.0), 6.0) * 0.72;
              }
            }

            vec3 col = albedo * (ambient + uSunColor * ndl * (uBiome > 0.5 && uBiome < 1.5 ? 0.84 : 0.96));
            col += uSunColor * (spec * ndl + glint);
            col += vec3(1.0, 0.52, 0.12) * lavaGlow;

            // Exponential aerial perspective fog blending seamlessly to golden horizon
            float camDist = length(cameraPosition - vWorldPos);
            float fogAmt = 1.0 - exp(-pow(camDist * uFogDensity, 1.75));
            col = mix(col, uFogColor, clamp(fogAmt, 0.0, 0.96));

            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );
    const terrain = new THREE.Mesh(tGeo, terrainShaderMat);
    root.add(terrain);

    // Animated Water / Cracked Glacier Ice / Flowing Molten Lava Shader
    const wGeo = trackGeo(new THREE.PlaneGeometry(size, size, 1, 1));
    wGeo.rotateX(-Math.PI / 2);
    waterShaderMat = trackMat(
      new THREE.ShaderMaterial({
        transparent: stufe !== 'B2',
        uniforms: {
          uTime: { value: 0 },
          uSunDir: { value: sunVec },
          uSunColor: { value: new THREE.Color(palette.sunColor) },
          uSkyCol: { value: new THREE.Color(palette.skyHorizon) },
          uFogColor: { value: new THREE.Color(palette.fogColor) },
          uFogDensity: { value: palette.fogDensity },
          uBiome: { value: stufe === 'A1' ? 0 : stufe === 'A2' ? 1 : 3 },
        },
        vertexShader: /* glsl */ `
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform vec3 uSkyCol;
          uniform vec3 uFogColor;
          uniform float uFogDensity;
          uniform float uBiome;
          varying vec3 vWorldPos;
          ${GLSL_NOISE}

          void main() {
            vec3 vDir = normalize(cameraPosition - vWorldPos);
            vec3 lDir = normalize(uSunDir);
            vec3 col;
            float alpha = 1.0;

            if (uBiome < 0.5) {
              vec2 p = vWorldPos.xz * 0.16;
              float w1 = fbm(p + vec2(uTime * 0.22, uTime * 0.44));
              float w2 = fbm(p * 2.1 - vec2(uTime * 0.16, -uTime * 0.36));
              float rippleX = (w1 - 0.5) * 0.42 + (w2 - 0.5) * 0.28;
              float rippleZ = (w2 - 0.5) * 0.45 - (w1 - 0.5) * 0.22;
              vec3 n = normalize(vec3(rippleX, 1.0, rippleZ));
              float fresnel = pow(1.0 - max(dot(vDir, n), 0.0), 3.6);
              vec3 deep = vec3(0.05, 0.22, 0.3);
              vec3 shallow = vec3(0.14, 0.46, 0.52);
              col = mix(deep, shallow, w1 * 0.72 + w2 * 0.28);
              col = mix(col, uSkyCol, fresnel * 0.72);
              float spec = pow(max(dot(reflect(-lDir, n), vDir), 0.0), 128.0);
              col += uSunColor * spec * 2.2;
              float foam = smoothstep(0.75, 0.88, w1 * 0.65 + w2 * 0.55);
              col = mix(col, vec3(0.92, 0.96, 0.98), foam * 0.38);
              alpha = 0.88;
            } else if (uBiome < 1.5) {
              vec2 p = vWorldPos.xz * 0.068;
              float iceN = fbm(p);
              float crackLine = abs(fbm(p * 2.2 + vec2(2.3, -1.7)) - 0.5);
              float crack = 1.0 - smoothstep(0.0, 0.024, crackLine);
              vec3 n = normalize(vec3((iceN - 0.5) * 0.24, 1.0, (fbm(p * 1.4) - 0.5) * 0.24));
              float fresnel = pow(1.0 - max(dot(vDir, n), 0.0), 3.4);
              col = mix(vec3(0.10, 0.28, 0.46), vec3(0.42, 0.64, 0.80), iceN * 0.6 + fresnel * 0.4);
              col = mix(col, vec3(0.38, 0.84, 0.96), crack * 0.95);
              float spec = pow(max(dot(reflect(-lDir, n), vDir), 0.0), 96.0);
              col += vec3(0.88, 0.95, 1.0) * spec * 0.72;
              alpha = 0.92;
            } else {
              vec2 flow = vec2(uTime * 0.12, uTime * 0.32);
              vec2 p = vWorldPos.xz * 0.085;
              float m1 = fbm(p + flow);
              float m2 = fbm(p * 2.3 - flow * 0.52);
              float heat = smoothstep(0.28, 0.78, m1 * 0.62 + m2 * 0.52);
              vec3 crust = vec3(0.14, 0.11, 0.10);
              vec3 magma = vec3(0.88, 0.38, 0.06);
              vec3 goldGlow = vec3(1.0, 0.80, 0.32);
              col = mix(crust, magma, heat);
              col = mix(col, goldGlow, smoothstep(0.72, 0.95, heat) * (0.82 + 0.14 * sin(uTime * 3.2 + vWorldPos.x * 0.12)));
            }

            float camDist = length(cameraPosition - vWorldPos);
            float fogAmt = 1.0 - exp(-pow(camDist * uFogDensity, 1.75));
            col = mix(col, uFogColor, clamp(fogAmt, 0.0, 0.96));
            gl_FragColor = vec4(col, alpha);
          }
        `,
      }),
    );
    waterMesh = new THREE.Mesh(wGeo, waterShaderMat);
    waterMesh.position.y = stufe === 'A1' ? 1.2 : stufe === 'A2' ? 1.7 : 1.9;
    root.add(waterMesh);
  } else {
    // B1 Sky Kingdom — Expansive Deep-Valley GLSL Cloud Sea, Distant Alpine Peaks & Soft Low Mist
    // 1. Volumetric GLSL Cloud-Sea Valley Floor (replaces flat opaque white oval blobs!)
    const cloudSeaGeo = trackGeo(new THREE.PlaneGeometry(1120, 1120, 1, 1));
    cloudSeaGeo.rotateX(-Math.PI / 2);
    waterShaderMat = trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uSunDir: { value: sunVec },
          uSunColor: { value: new THREE.Color(palette.sunColor) },
          uFogColor: { value: new THREE.Color(palette.fogColor) },
          uFogDensity: { value: palette.fogDensity },
        },
        vertexShader: /* glsl */ `
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform vec3 uFogColor;
          uniform float uFogDensity;
          varying vec3 vWorldPos;
          ${GLSL_NOISE}

          void main() {
            vec2 p = vWorldPos.xz * 0.0085;
            vec2 drift = vec2(uTime * 0.011, uTime * 0.006);
            float billow1 = fbm5(p + drift);
            float billow2 = fbm(p * 2.4 - drift * 1.35 + vec2(billow1 * 0.45));
            float height = billow1 * 0.72 + billow2 * 0.28;

            // Directional sunlight self-shadowing across cloud swells
            vec2 sOff = normalize(uSunDir.xz + vec2(0.001)) * 0.08;
            float occ = fbm5(p + drift + sOff);
            float lit = clamp(0.46 + (height - occ) * 2.6 + smoothstep(0.45, 0.85, height) * 0.42, 0.0, 1.0);

            vec3 deepValley = vec3(0.09, 0.17, 0.30);
            vec3 cloudBody = vec3(0.24, 0.38, 0.56);
            vec3 sunlitCrest = mix(vec3(0.60, 0.70, 0.82), uSunColor * 0.92, 0.32);

            vec3 col = mix(deepValley, cloudBody, smoothstep(0.22, 0.58, height));
            col = mix(col, sunlitCrest, smoothstep(0.42, 0.86, lit));

            float camDist = length(cameraPosition - vWorldPos);
            float fogAmt = 1.0 - exp(-pow(camDist * uFogDensity, 1.65));
            col = mix(col, uFogColor, clamp(fogAmt, 0.0, 0.97));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );
    const cloudSea = new THREE.Mesh(cloudSeaGeo, waterShaderMat);
    cloudSea.position.y = -48;
    root.add(cloudSea);

    // 2. Sculpted Distant Alpine Mountain Spires Rising Through the Cloud Valley Below
    const peakMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.barkOrRockMap,
        bumpMap: textures.barkBump,
        bumpScale: 0.65,
        color: 0x3b4d63,
        roughness: 0.9,
        metalness: 0.06,
      }),
    );
    const peakGeo = trackGeo(sculptRockGeometry(16, 1, 3.7).scale(1.1, 3.2, 1.05));
    const peakCount = 34;
    const peaks = new THREE.InstancedMesh(peakGeo, peakMat, peakCount);
    const peakDummy = new THREE.Object3D();
    for (let i = 0; i < peakCount; i++) {
      const ang = (i / peakCount) * Math.PI * 2 + (rnd() - 0.5) * 0.14;
      const rad = i < 20 ? 185 + rnd() * 145 : 72 + rnd() * 110;
      const px = Math.cos(ang) * rad;
      const pz = Math.sin(ang) * rad;
      const sc = i < 20 ? 1.15 + rnd() * 1.35 : 0.75 + rnd() * 0.85;
      peakDummy.position.set(px, -44 + sc * 8, pz);
      peakDummy.rotation.set((rnd() - 0.5) * 0.18, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.18);
      peakDummy.scale.set(sc * (0.9 + rnd() * 0.4), sc * (1.05 + rnd() * 0.65), sc * (0.9 + rnd() * 0.4));
      peakDummy.updateMatrix();
      peaks.setMatrixAt(i, peakDummy.matrix);
    }
    peaks.instanceMatrix.needsUpdate = true;
    peaks.computeBoundingSphere();
    root.add(peaks);

    // 3. Soft Translucent Low-Altitude Mist Billows (strictly below y=-12, zero eye-level white blobs!)
    cloudsGroup = new THREE.Group();
    const mistCount = 90;
    const mistPos = new Float32Array(mistCount * 3);
    for (let i = 0; i < mistCount; i++) {
      const ang = rnd() * Math.PI * 2;
      const rad = 28 + rnd() * 340;
      mistPos[i * 3] = Math.cos(ang) * rad;
      mistPos[i * 3 + 1] = -36 + rnd() * 20;
      mistPos[i * 3 + 2] = Math.sin(ang) * rad;
    }
    const mistGeo = trackGeo(new THREE.BufferGeometry());
    mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPos, 3));
    const mistMat = trackMat(
      new THREE.PointsMaterial({
        map: textures.smokeSprite,
        color: 0x8fb0d4,
        size: 56,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }),
    );
    const mistPts = new THREE.Points(mistGeo, mistMat);
    mistPts.frustumCulled = false;
    cloudsGroup.add(mistPts);
    root.add(cloudsGroup);
  }

  // Animated Waterfall Shader
  waterfallShaderMat = trackMat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uColorTop: {
          value: new THREE.Color(stufe === 'B2' ? 0xd8ebff : stufe === 'A2' ? 0xe0f8ff : 0xc0f4ff),
        },
        uColorBot: {
          value: new THREE.Color(stufe === 'B2' ? 0x4c789c : stufe === 'A2' ? 0x56b0e0 : 0x2c8ca8),
        },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColorTop;
        uniform vec3 uColorBot;
        varying vec2 vUv;
        ${GLSL_NOISE}
        void main() {
          float flow = fbm(vec2(vUv.x * 10.0, vUv.y * 6.0 + uTime * 2.5));
          float streak = smoothstep(0.3, 0.78, flow);
          float edgeFade = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
          vec3 col = mix(uColorBot, uColorTop, streak * 0.88 + vUv.y * 0.25);
          gl_FragColor = vec4(col, edgeFade * (0.58 + streak * 0.36));
        }
      `,
    }),
  );

  // Common Weathered PBR Materials (with bump maps!)
  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.stoneMap,
      bumpMap: textures.stoneBump,
      bumpScale: 0.45,
      roughness: stufe === 'A2' ? 0.36 : 0.84,
      metalness: stufe === 'A2' ? 0.14 : 0.08,
    }),
  );
  const barkMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.barkOrRockMap,
      bumpMap: textures.barkBump,
      bumpScale: 0.52,
      roughness: stufe === 'A2' ? 0.52 : 0.92,
      metalness: 0.04,
    }),
  );
  const rockBoulderMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.barkOrRockMap,
      bumpMap: textures.barkBump,
      bumpScale: 0.6,
      color: stufe === 'A1' ? 0x868a80 : stufe === 'A2' ? 0x7e94a8 : stufe === 'B1' ? 0x8a847c : 0x5a5f69,
      roughness: 0.88,
      metalness: stufe === 'B2' ? 0.08 : 0.04,
    }),
  );
  const goldTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: stufe === 'A2' ? 0xc2e6ff : 0xe4b852,
      roughness: 0.24,
      metalness: 0.88,
    }),
  );
  const pineMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.pineMap,
      roughness: 0.86,
      metalness: 0.0,
    }),
  );
  const snowMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xaec4d8, roughness: 0.88, metalness: 0.0 }),
  );
  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.woodPlankMap,
      roughness: 0.88,
      metalness: 0.02,
    }),
  );

  const dummy = new THREE.Object3D();
  const instColor = new THREE.Color();

  // --- Helper: Soaring Distant Bird Flock ---
  const birdMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: stufe === 'B2' ? 0x222630 : stufe === 'A2' ? 0x22384c : 0x1d2620,
      side: THREE.DoubleSide,
    }),
  );
  const birdWingGeo = trackGeo(new THREE.PlaneGeometry(1.9, 0.55));
  const birdCount = stufe === 'A1' ? 14 : stufe === 'B1' ? 16 : 8;
  for (let b = 0; b < birdCount; b++) {
    const bg = new THREE.Group();
    const wl = new THREE.Mesh(birdWingGeo, birdMat);
    wl.position.x = -0.9;
    const wr = new THREE.Mesh(birdWingGeo, birdMat);
    wr.position.x = 0.9;
    bg.add(wl, wr);
    bg.scale.setScalar(0.85 + rnd() * 0.55);
    root.add(bg);
    birds.push({
      group: bg,
      wingL: wl,
      wingR: wr,
      centerX: (rnd() - 0.5) * 160,
      centerZ: -10 - rnd() * 140,
      radius: 26 + rnd() * 58,
      alt: 46 + rnd() * 34,
      speed: 0.25 + rnd() * 0.28,
      phase: rnd() * Math.PI * 2,
    });
  }

  // --- 3. Kingdom-Specific Realistic Landmarks & Ecology ---
  if (stufe === 'A1') {
    // Fixed obstacle exclusions so NO tree ever clips into cottages, bridge, checkpoints, rings, or each other!
    const cottageCoords: [number, number][] = [
      [-54, 82], [-66, 62], [-44, 52], [58, 50], [72, 26], [-80, -32], [74, -58],
    ];
    const bz = 58;
    const brX = Math.sin(bz * 0.014) * 52;

    // Realistic 5-tier sculpted scalloped pine & spruce forest with root flares & zero clipping
    const treeCount = 195;
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.42, 1.55, 13, 8).translate(0, 6.5, 0));
    const b1Geo = trackGeo(sculptBoughTier(5.8, 7.6, 8.8, 6, 0.3));
    const b2Geo = trackGeo(sculptBoughTier(4.9, 6.8, 12.6, 6, 1.4));
    const b3Geo = trackGeo(sculptBoughTier(3.9, 6.0, 16.0, 5, 2.7));
    const b4Geo = trackGeo(sculptBoughTier(2.8, 5.2, 19.0, 5, 0.8));
    const b5Geo = trackGeo(sculptBoughTier(1.7, 4.4, 21.6, 4, 2.1));

    const trunks = new THREE.InstancedMesh(trunkGeo, barkMat, treeCount);
    const boughs1 = new THREE.InstancedMesh(b1Geo, pineMat, treeCount);
    const boughs2 = new THREE.InstancedMesh(b2Geo, pineMat, treeCount);
    const boughs3 = new THREE.InstancedMesh(b3Geo, pineMat, treeCount);
    const boughs4 = new THREE.InstancedMesh(b4Geo, pineMat, treeCount);
    const boughs5 = new THREE.InstancedMesh(b5Geo, pineMat, treeCount);

    const placedTrees: { x: number; z: number; r: number }[] = [];
    let idx = 0;
    for (let attempt = 0; attempt < 2600 && idx < treeCount; attempt++) {
      const x = (rnd() - 0.5) * 435;
      const z = (rnd() - 0.5) * 435;
      const riverX = Math.sin(z * 0.014) * 52;
      if (Math.abs(x - riverX) < 20) continue; // River corridor clear
      if (Math.abs(x) < 22 && z > 84 && z < 168) continue; // Spawn corridor clear
      if (Math.hypot(x - 0, z - 128) < 22) continue; // Archway clear
      if (Math.hypot(x - brX, z - bz) < 26) continue; // Bridge clear
      if (cottageCoords.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < 18)) continue; // Cottages clear
      if (shrineAnchors.some((s) => Math.hypot(x - s.x, z - s.z) < 32)) continue; // Checkpoints clear!
      if (flightRings.some((r) => Math.hypot(x - r.x, z - r.z) < 18)) continue; // Speed rings clear!

      const y = getKingdomTerrainHeight('A1', x, z);
      if (y < 2.2) continue;
      const s = 0.72 + rnd() * 0.62;
      const canopyR = 6.2 * s;
      // Strict tree-to-tree clearance — ZERO interpenetrating canopies!
      if (placedTrees.some((t) => Math.hypot(x - t.x, z - t.z) < canopyR + t.r + 1.8)) continue;
      placedTrees.push({ x, z, r: canopyR });

      dummy.position.set(x, y - 0.9, z);
      dummy.rotation.set((rnd() - 0.5) * 0.04, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.04);
      dummy.scale.set(s, s * (0.86 + rnd() * 0.24), s);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);
      boughs1.setMatrixAt(idx, dummy.matrix);
      boughs2.setMatrixAt(idx, dummy.matrix);
      boughs3.setMatrixAt(idx, dummy.matrix);
      boughs4.setMatrixAt(idx, dummy.matrix);
      boughs5.setMatrixAt(idx, dummy.matrix);

      instColor.setHSL(0.25 + rnd() * 0.07, 0.36 + rnd() * 0.16, 0.26 + rnd() * 0.14);
      boughs1.setColorAt(idx, instColor);
      boughs2.setColorAt(idx, instColor.clone().offsetHSL(0.01, 0, 0.04));
      boughs3.setColorAt(idx, instColor.clone().offsetHSL(0.015, 0, 0.08));
      boughs4.setColorAt(idx, instColor.clone().offsetHSL(0.018, 0, 0.11));
      boughs5.setColorAt(idx, instColor.clone().offsetHSL(0.022, 0, 0.15));
      idx++;
    }
    trunks.count = boughs1.count = boughs2.count = boughs3.count = boughs4.count = boughs5.count = idx;
    for (const m of [trunks, boughs1, boughs2, boughs3, boughs4, boughs5]) {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    }
    root.add(trunks, boughs1, boughs2, boughs3, boughs4, boughs5);

    // Low woodland shrubs & fern clusters tucked softly around forest clearings
    const shrubGeo = trackGeo(sculptRockGeometry(1.75, 1, 4.1));
    const shrubCount = 120;
    const shrubs = new THREE.InstancedMesh(shrubGeo, pineMat, shrubCount);
    let sIdx = 0;
    for (let i = 0; i < 420 && sIdx < shrubCount; i++) {
      const x = (rnd() - 0.5) * 390;
      const z = (rnd() - 0.5) * 390;
      const riverX = Math.sin(z * 0.014) * 52;
      if (Math.abs(x - riverX) < 13) continue;
      if (Math.abs(x) < 15 && z > 88 && z < 164) continue;
      if (cottageCoords.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < 10)) continue;
      const y = getKingdomTerrainHeight('A1', x, z);
      if (y < 2.0) continue;
      const sc = 0.75 + rnd() * 0.9;
      dummy.position.set(x, y - 0.25, z);
      dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
      dummy.scale.set(sc * 1.2, sc * 0.68, sc);
      dummy.updateMatrix();
      shrubs.setMatrixAt(sIdx, dummy.matrix);
      instColor.setHSL(0.24 + rnd() * 0.08, 0.38, 0.24 + rnd() * 0.14);
      shrubs.setColorAt(sIdx, instColor);
      sIdx++;
    }
    shrubs.count = sIdx;
    shrubs.instanceMatrix.needsUpdate = true;
    shrubs.computeBoundingSphere();
    root.add(shrubs);

    // Sculpted mossy granite boulders scattered along riverbanks & slopes
    const rockGeo = trackGeo(sculptRockGeometry(3.2, 1, 1.7));
    const rockCount = 96;
    const rocks = new THREE.InstancedMesh(rockGeo, rockBoulderMat, rockCount);
    for (let i = 0; i < rockCount; i++) {
      const x = (rnd() - 0.5) * 410;
      const z = (rnd() - 0.5) * 410;
      if (Math.abs(x) < 16 && z > 90 && z < 162) {
        dummy.position.set(0, -100, 0);
      } else {
        const y = getKingdomTerrainHeight('A1', x, z);
        const s = 0.65 + rnd() * 2.2;
        dummy.position.set(x, y - s * 0.4, z);
        dummy.rotation.set(rnd() * 0.6, rnd() * Math.PI * 2, rnd() * 0.6);
        dummy.scale.set(s * (0.9 + rnd() * 0.6), s * (0.65 + rnd() * 0.45), s);
      }
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
    }
    rocks.instanceMatrix.needsUpdate = true;
    rocks.computeBoundingSphere();
    root.add(rocks);

    // Composite medieval timber-framed cottages w/ stone bases, chimneys, smoke & warm glowing windows
    const roofMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4c2d1c, roughness: 0.88 }));
    const winMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffc864 }));
    const baseGeo = trackGeo(new THREE.BoxGeometry(8.6, 2.2, 7.6).translate(0, 1.1, 0));
    const wallGeo = trackGeo(new THREE.BoxGeometry(7.8, 4.8, 6.8).translate(0, 4.4, 0));
    const roofGeo = trackGeo(new THREE.ConeGeometry(6.8, 5.2, 4).rotateY(Math.PI / 4).translate(0, 9.2, 0));
    const chimGeo = trackGeo(new THREE.BoxGeometry(1.4, 4.8, 1.4).translate(2.4, 9.6, -1.6));
    const winGeo = trackGeo(new THREE.PlaneGeometry(1.5, 1.7));
    for (const [vx, vz] of cottageCoords) {
      const vy = getKingdomTerrainHeight('A1', vx, vz);
      const house = new THREE.Group();
      house.position.set(vx, vy - 0.5, vz);
      house.rotation.y = rnd() * Math.PI * 2;
      const bMesh = new THREE.Mesh(baseGeo, stoneMat);
      const wMesh = new THREE.Mesh(wallGeo, woodMat);
      const rMesh = new THREE.Mesh(roofGeo, roofMat);
      const cMesh = new THREE.Mesh(chimGeo, stoneMat);
      const win1 = new THREE.Mesh(winGeo, winMat);
      win1.position.set(-1.6, 4.6, 3.44);
      const win2 = new THREE.Mesh(winGeo, winMat);
      win2.position.set(1.6, 4.6, 3.44);
      house.add(bMesh, wMesh, rMesh, cMesh, win1, win2);
      root.add(house);
      smokeOrigins.push({ x: vx + Math.cos(house.rotation.y) * 2.4, y: vy + 12.2, z: vz - Math.sin(house.rotation.y) * 2.4, scale: 1.0 });
    }

    // Arched stone-and-timber bridge with piers & side railings
    const bridge = new THREE.Group();
    bridge.position.set(brX, 8.2, bz);
    for (const px of [-13, 13]) {
      const pier = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 14, 7.2)), stoneMat);
      pier.position.set(px, -4.5, 0);
      bridge.add(pier);
    }
    const postGeo = trackGeo(new THREE.BoxGeometry(0.45, 2.2, 0.45));
    for (let p = -12; p <= 12; p++) {
      const py = Math.cos((p / 12) * Math.PI * 0.5) * 2.6;
      const plank = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.18, 0.44, 6.2)), woodMat);
      plank.position.set(p * 1.48, py, 0);
      bridge.add(plank);
      if (p % 4 === 0) {
        for (const side of [-2.85, 2.85]) {
          const post = new THREE.Mesh(postGeo, woodMat);
          post.position.set(p * 1.48, py + 1.2, side);
          bridge.add(post);
        }
      }
    }
    root.add(bridge);

    // Tall Animated Waterfall + Mist Origin
    const wf = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(26, 66)), waterfallShaderMat);
    wf.position.set(42, 29, -182);
    root.add(wf);
    smokeOrigins.push({ x: 42, y: 2.5, z: -178, scale: 2.6 });

    // Weathered Stone Archway framing Shrine #1 with glowing hanging lanterns
    const archGrp = new THREE.Group();
    archGrp.position.set(0, getKingdomTerrainHeight('A1', 0, 128) + 8, 128);
    const arch = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(14.5, 2.1, 10, 28, Math.PI)), stoneMat);
    archGrp.add(arch);
    const lanMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffd072 }));
    const lanGeo = trackGeo(new THREE.OctahedronGeometry(0.85, 0));
    for (const lx of [-10.5, 10.5]) {
      const lan = new THREE.Mesh(lanGeo, lanMat);
      lan.position.set(lx, 7.6, 0);
      archGrp.add(lan);
    }
    root.add(archGrp);

    // 115 Vivid Wildflower Clusters dotting forest clearings & riverbanks
    const flowerGeo = trackGeo(new THREE.DodecahedronGeometry(0.45, 0).scale(1.15, 0.55, 1.15));
    const flowerMat = trackMat(new THREE.MeshStandardMaterial({ roughness: 0.65, emissive: 0x2a1c08, emissiveIntensity: 0.18 }));
    const flowerCount = 115;
    const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount);
    const flowerColors = [0xffd84d, 0xd47cff, 0xff6e6e, 0x72f2c8];
    let fIdx = 0;
    for (let i = 0; i < 480 && fIdx < flowerCount; i++) {
      const x = (rnd() - 0.5) * 340;
      const z = (rnd() - 0.5) * 340;
      const riverX = Math.sin(z * 0.014) * 52;
      if (Math.abs(x - riverX) < 12) continue;
      const y = getKingdomTerrainHeight('A1', x, z);
      if (y < 2.1 || y > 24) continue;
      const sc = 0.7 + rnd() * 0.9;
      dummy.position.set(x, y + 0.18, z);
      dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      flowers.setMatrixAt(fIdx, dummy.matrix);
      instColor.setHex(flowerColors[fIdx % flowerColors.length]!);
      flowers.setColorAt(fIdx, instColor);
      fIdx++;
    }
    flowers.count = fIdx;
    flowers.instanceMatrix.needsUpdate = true;
    flowers.computeBoundingSphere();
    root.add(flowers);

    // Grand Ancient Elder World-Tree Sanctuary overlooking the western forest ridge
    const wtX = -96;
    const wtZ = -104;
    const wtY = getKingdomTerrainHeight('A1', wtX, wtZ);
    const worldTree = new THREE.Group();
    worldTree.position.set(wtX, wtY - 2, wtZ);
    const wtTrunk = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(2.6, 5.8, 34, 10).translate(0, 17, 0)),
      barkMat,
    );
    worldTree.add(wtTrunk);
    const wtCanopyMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.pineMap,
        color: 0x3ba858,
        emissive: 0x164a28,
        emissiveIntensity: 0.42,
        roughness: 0.75,
      }),
    );
    for (const [cy, cr, ch] of [[24, 19, 13], [33, 15, 11], [41, 10.5, 9], [48, 6.2, 7.5]] as [number, number, number][]) {
      const bough = new THREE.Mesh(trackGeo(sculptBoughTier(cr, ch, cy, 7, cy * 0.3)), wtCanopyMat);
      worldTree.add(bough);
    }
    for (let li = 0; li < 6; li++) {
      const ang = (li / 6) * Math.PI * 2;
      const orb = new THREE.Mesh(lanGeo, lanMat);
      orb.position.set(Math.cos(ang) * 14.5, 22 + (li % 2) * 3, Math.sin(ang) * 14.5);
      worldTree.add(orb);
    }
    const wtGlow = new THREE.PointLight(0x66ff9c, 4.5, 68, 1.4);
    wtGlow.position.set(0, 26, 0);
    worldTree.add(wtGlow);
    root.add(worldTree);

    // Glowing Emerald-Gold Forest Spirit Wisps floating gracefully over clearings
    const wispMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xb8ff90 }));
    const wispGeo = trackGeo(new THREE.OctahedronGeometry(0.68, 0));
    for (let wi = 0; wi < 18; wi++) {
      const wx = (rnd() - 0.5) * 260;
      const wz = (rnd() - 0.5) * 260;
      const wy = getKingdomTerrainHeight('A1', wx, wz) + 6 + rnd() * 14;
      const wMesh = new THREE.Mesh(wispGeo, wispMat);
      wMesh.position.set(wx, wy, wz);
      root.add(wMesh);
      floatingSpinners.push({
        obj: wMesh,
        baseY: wy,
        amp: 1.8 + rnd() * 1.4,
        speed: 1.2 + rnd() * 1.1,
        spinY: 1.5,
        phase: rnd() * Math.PI * 2,
      });
    }
  } else if (stufe === 'A2') {
    const crystalMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x4fb4eb,
        emissive: 0x0b3a5e,
        emissiveIntensity: 0.35,
        roughness: 0.14,
        metalness: 0.22,
        clearcoat: 0.9,
        transparent: true,
        opacity: 0.86,
      }),
    );
    const crysGeo = trackGeo(new THREE.OctahedronGeometry(1, 0).scale(0.65, 2.7, 0.65).translate(0, 2.0, 0));
    const crysCount = 128;
    const crystals = new THREE.InstancedMesh(crysGeo, crystalMat, crysCount);
    for (let i = 0; i < crysCount; i++) {
      const x = (rnd() - 0.5) * 400;
      const z = (rnd() - 0.5) * 400;
      if ((Math.abs(x) < 18 && z > 88 && z < 165) || shrineAnchors.some((s) => Math.hypot(x - s.x, z - s.z) < 24)) {
        dummy.position.set(0, -100, 0);
      } else {
        const y = getKingdomTerrainHeight('A2', x, z);
        const s = 2.6 + rnd() * 6.2;
        dummy.position.set(x, y - 1.4, z);
        dummy.rotation.set((rnd() - 0.5) * 0.45, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.45);
        dummy.scale.set(s * 0.68, s, s * 0.68);
      }
      dummy.updateMatrix();
      crystals.setMatrixAt(i, dummy.matrix);
    }
    crystals.instanceMatrix.needsUpdate = true;
    crystals.computeBoundingSphere();
    root.add(crystals);

    // Tall craggy alpine granite rock spires breaking up snowy ridges
    const cragGeo = trackGeo(sculptRockGeometry(4.8, 1, 5.2).scale(1.0, 2.2, 0.95));
    const cragCount = 46;
    const crags = new THREE.InstancedMesh(cragGeo, rockBoulderMat, cragCount);
    for (let i = 0; i < cragCount; i++) {
      const x = (rnd() - 0.5) * 420;
      const z = (rnd() - 0.5) * 420;
      const y = getKingdomTerrainHeight('A2', x, z);
      if (y < 14 || (Math.abs(x) < 24 && z > 86 && z < 165) || shrineAnchors.some((s) => Math.hypot(x - s.x, z - s.z) < 26)) {
        dummy.position.set(0, -100, 0);
      } else {
        const s = 1.2 + rnd() * 2.2;
        dummy.position.set(x, y - s * 1.1, z);
        dummy.rotation.set((rnd() - 0.5) * 0.25, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.25);
        dummy.scale.set(s * (0.9 + rnd() * 0.5), s * (1.2 + rnd() * 0.8), s);
      }
      dummy.updateMatrix();
      crags.setMatrixAt(i, dummy.matrix);
    }
    crags.instanceMatrix.needsUpdate = true;
    crags.computeBoundingSphere();
    root.add(crags);

    // Sculpted glacial slate boulders scattered along lake & valley trails
    const gRock = new THREE.InstancedMesh(trackGeo(sculptRockGeometry(3.4, 1, 2.9)), rockBoulderMat, 88);
    for (let i = 0; i < 88; i++) {
      const x = (rnd() - 0.5) * 390;
      const z = (rnd() - 0.5) * 390;
      if (Math.abs(x) < 16 && z > 88 && z < 165) dummy.position.set(0, -100, 0);
      else {
        const y = getKingdomTerrainHeight('A2', x, z);
        const s = 0.8 + rnd() * 2.1;
        dummy.position.set(x, y - s * 0.4, z);
        dummy.rotation.set(rnd() * 0.5, rnd() * Math.PI * 2, rnd() * 0.5);
        dummy.scale.setScalar(s);
      }
      dummy.updateMatrix();
      gRock.setMatrixAt(i, dummy.matrix);
    }
    gRock.instanceMatrix.needsUpdate = true;
    gRock.computeBoundingSphere();
    root.add(gRock);

    // Rich 4-tier dark Nordic alpine spruces with delicate snow dusting (no glowing white cones!)
    const pineCount = 165;
    const pTrunk = new THREE.InstancedMesh(trackGeo(new THREE.CylinderGeometry(0.42, 1.35, 10.5, 8).translate(0, 5.2, 0)), barkMat, pineCount);
    const pC1 = new THREE.InstancedMesh(trackGeo(sculptBoughTier(5.2, 7.8, 8.2, 6, 0.5)), pineMat, pineCount);
    const pC2 = new THREE.InstancedMesh(trackGeo(sculptBoughTier(4.2, 7.0, 12.0, 5, 1.8)), pineMat, pineCount);
    const pC3 = new THREE.InstancedMesh(trackGeo(sculptBoughTier(3.0, 5.8, 15.6, 5, 2.9)), pineMat, pineCount);
    const pSnow = new THREE.InstancedMesh(trackGeo(sculptBoughTier(1.9, 3.6, 17.8, 5, 1.8)), snowMat, pineCount);
    const placedPines: { x: number; z: number; r: number }[] = [];
    const lodgeCoords: [number, number][] = [
      [-48, 72], [54, 46], [-72, -26], [68, -42], [-34, -92], [38, 92],
    ];
    let pidx = 0;
    for (let i = 0; i < 2000 && pidx < pineCount; i++) {
      const x = (rnd() - 0.5) * 425;
      const z = (rnd() - 0.5) * 425;
      if (Math.hypot(x - 16, z + 24) < 58) continue;
      if (Math.abs(x) < 22 && z > 86 && z < 168) continue;
      if (lodgeCoords.some(([lx, lz]) => Math.hypot(x - lx, z - lz) < 18)) continue;
      if (shrineAnchors.some((s) => Math.hypot(x - s.x, z - s.z) < 30)) continue;
      if (flightRings.some((r) => Math.hypot(x - r.x, z - r.z) < 18)) continue;
      const y = getKingdomTerrainHeight('A2', x, z);
      const s = 0.78 + rnd() * 0.68;
      const r = 5.6 * s;
      if (placedPines.some((t) => Math.hypot(x - t.x, z - t.z) < r + t.r + 1.8)) continue;
      placedPines.push({ x, z, r });
      dummy.position.set(x, y - 0.9, z);
      dummy.rotation.set((rnd() - 0.5) * 0.04, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.04);
      dummy.scale.set(s, s * (0.88 + rnd() * 0.24), s);
      dummy.updateMatrix();
      pTrunk.setMatrixAt(pidx, dummy.matrix);
      pC1.setMatrixAt(pidx, dummy.matrix);
      pC2.setMatrixAt(pidx, dummy.matrix);
      pC3.setMatrixAt(pidx, dummy.matrix);
      pSnow.setMatrixAt(pidx, dummy.matrix);

      instColor.setHSL(0.47 + rnd() * 0.06, 0.34 + rnd() * 0.14, 0.16 + rnd() * 0.1);
      pC1.setColorAt(pidx, instColor);
      pC2.setColorAt(pidx, instColor.clone().offsetHSL(0.01, 0, 0.04));
      pC3.setColorAt(pidx, instColor.clone().offsetHSL(0.015, 0, 0.08));
      pidx++;
    }
    pTrunk.count = pC1.count = pC2.count = pC3.count = pSnow.count = pidx;
    for (const m of [pTrunk, pC1, pC2, pC3, pSnow]) {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    }
    root.add(pTrunk, pC1, pC2, pC3, pSnow);

    // Cozy Snow-Trimmed Nordic Alpine Lodges with glowing amber windows & chimney smoke
    const alpineRoofMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2e3b4a, roughness: 0.85 }));
    const alpineWinMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffc864 }));
    const aBaseGeo = trackGeo(new THREE.BoxGeometry(8.8, 2.2, 7.8).translate(0, 1.1, 0));
    const aWallGeo = trackGeo(new THREE.BoxGeometry(7.8, 4.8, 6.8).translate(0, 4.4, 0));
    const aRoofGeo = trackGeo(new THREE.ConeGeometry(6.9, 5.4, 4).rotateY(Math.PI / 4).translate(0, 9.3, 0));
    const aSnowEaveGeo = trackGeo(new THREE.ConeGeometry(6.4, 2.6, 4).rotateY(Math.PI / 4).translate(0, 10.6, 0));
    const aChimGeo = trackGeo(new THREE.BoxGeometry(1.4, 4.8, 1.4).translate(2.4, 9.6, -1.6));
    const aWinGeo = trackGeo(new THREE.PlaneGeometry(1.5, 1.7));
    for (const [vx, vz] of lodgeCoords) {
      const vy = getKingdomTerrainHeight('A2', vx, vz);
      const house = new THREE.Group();
      house.position.set(vx, vy - 0.5, vz);
      house.rotation.y = rnd() * Math.PI * 2;
      const bMesh = new THREE.Mesh(aBaseGeo, stoneMat);
      const wMesh = new THREE.Mesh(aWallGeo, woodMat);
      const rMesh = new THREE.Mesh(aRoofGeo, alpineRoofMat);
      const sMesh = new THREE.Mesh(aSnowEaveGeo, snowMat);
      const cMesh = new THREE.Mesh(aChimGeo, stoneMat);
      const win1 = new THREE.Mesh(aWinGeo, alpineWinMat);
      win1.position.set(-1.6, 4.6, 3.44);
      const win2 = new THREE.Mesh(aWinGeo, alpineWinMat);
      win2.position.set(1.6, 4.6, 3.44);
      house.add(bMesh, wMesh, rMesh, sMesh, cMesh, win1, win2);
      root.add(house);
      smokeOrigins.push({ x: vx + Math.cos(house.rotation.y) * 2.4, y: vy + 12.4, z: vz - Math.sin(house.rotation.y) * 2.4, scale: 1.0 });
    }

    // Glowing Alpine Trail Lantern Pillars around the frozen glacier lake
    const pillarGeo = trackGeo(new THREE.BoxGeometry(1.2, 6.2, 1.2).translate(0, 3.1, 0));
    const lanternOrbGeo = trackGeo(new THREE.OctahedronGeometry(0.95, 0));
    for (let li = 0; li < 8; li++) {
      const la = (li / 8) * Math.PI * 2;
      const lx = 16 + Math.cos(la) * 66;
      const lz = -24 + Math.sin(la) * 66;
      const ly = getKingdomTerrainHeight('A2', lx, lz);
      const post = new THREE.Mesh(pillarGeo, stoneMat);
      post.position.set(lx, ly - 0.4, lz);
      const orb = new THREE.Mesh(lanternOrbGeo, alpineWinMat);
      orb.position.set(lx, ly + 6.4, lz);
      root.add(post, orb);
    }

    // Grand Nordic Ice Castle Citadel with warm lit window slits
    const castle = new THREE.Group();
    const cx = -72;
    const cz = -148;
    castle.position.set(cx, getKingdomTerrainHeight('A2', cx, cz) - 1, cz);
    const keep = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(32, 40, 28).translate(0, 20, 0)), stoneMat);
    castle.add(keep);
    const slitMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffd888 }));
    const slitGeo = trackGeo(new THREE.PlaneGeometry(2.2, 4.4));
    for (const wx of [-8, 0, 8]) {
      const sl = new THREE.Mesh(slitGeo, slitMat);
      sl.position.set(wx, 24, 14.2);
      castle.add(sl);
    }
    for (const [tx, tz, th] of [[-16, -14, 54], [16, -14, 62], [-16, 14, 46], [16, 14, 50]]) {
      const tower = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(4.2, 4.9, th, 8).translate(0, th * 0.5, 0)), stoneMat);
      tower.position.set(tx, 0, tz);
      const spire = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(5.6, 19, 8).translate(0, th + 9.5, 0)), crystalMat);
      spire.position.set(tx, 0, tz);
      castle.add(tower, spire);
    }
    root.add(castle);

    const iceWf = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(24, 58)), waterfallShaderMat);
    iceWf.position.set(62, 26, -162);
    root.add(iceWf);
    smokeOrigins.push({ x: 62, y: 2.5, z: -158, scale: 2.4 });

    const iceArch = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(15, 2.0, 6, 20, Math.PI)), crystalMat);
    iceArch.position.set(0, getKingdomTerrainHeight('A2', 0, 128) + 8, 128);
    root.add(iceArch);

    // 5 Monumental Glowing Crystal Cathedrals & Hovering Sky-Crystal Monoliths
    const prismCoreMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x8ae2ff,
        emissive: 0x3ec8ff,
        emissiveIntensity: 1.45,
        roughness: 0.14,
      }),
    );
    const cathCoords: [number, number][] = [
      [48, 22],
      [-58, -68],
      [78, -86],
      [-86, 38],
      [24, -142],
    ];
    for (const [cx, cz] of cathCoords) {
      const cy = getKingdomTerrainHeight('A2', cx, cz);
      const cath = new THREE.Group();
      cath.position.set(cx, cy - 1.5, cz);
      for (let si = 0; si < 5; si++) {
        const ang = (si / 5) * Math.PI * 2;
        const h = si === 0 ? 22 : 11 + rnd() * 7;
        const r = si === 0 ? 3.2 : 1.9 + rnd() * 0.9;
        const dist = si === 0 ? 0 : 4.2 + rnd() * 1.8;
        const shard = new THREE.Mesh(
          trackGeo(new THREE.OctahedronGeometry(r, 0).scale(0.65, h / (r * 2), 0.65).translate(0, h * 0.45, 0)),
          si === 0 ? prismCoreMat : crystalMat,
        );
        shard.position.set(Math.cos(ang) * dist, 0, Math.sin(ang) * dist);
        shard.rotation.set((rnd() - 0.5) * 0.35, ang, (rnd() - 0.5) * 0.35);
        cath.add(shard);
      }
      const orbitCrystal = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(2.1, 0).scale(0.65, 1.8, 0.65)), prismCoreMat);
      orbitCrystal.position.set(0, 26, 0);
      cath.add(orbitCrystal);
      floatingSpinners.push({
        obj: orbitCrystal,
        baseY: 26,
        amp: 1.6,
        speed: 1.7,
        spinY: 1.8,
        phase: cx * 0.1,
      });
      const cathLight = new THREE.PointLight(0x5ee0ff, 4.5, 58, 1.4);
      cathLight.position.set(0, 14, 0);
      cath.add(cathLight);
      root.add(cath);
    }

    // 8 Levitating Sky-Crystal Monoliths drifting above snow peaks
    for (let mi = 0; mi < 8; mi++) {
      const ang = (mi / 8) * Math.PI * 2 + 0.4;
      const rad = 75 + rnd() * 95;
      const mx = Math.cos(ang) * rad;
      const mz = Math.sin(ang) * rad;
      const my = getKingdomTerrainHeight('A2', mx, mz) + 28 + rnd() * 16;
      const mono = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(2.4, 0).scale(0.7, 2.3, 0.7)), prismCoreMat);
      mono.position.set(mx, my, mz);
      root.add(mono);
      floatingSpinners.push({
        obj: mono,
        baseY: my,
        amp: 2.2,
        speed: 1.15 + rnd() * 0.5,
        spinY: 1.1,
        phase: rnd() * Math.PI * 2,
      });
    }
  } else if (stufe === 'B1') {
    const rockMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.barkOrRockMap,
        bumpMap: textures.barkBump,
        bumpScale: 0.62,
        color: 0x949eaa,
        roughness: 0.86,
        metalness: 0.05,
      }),
    );
    const grassTopMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.terrainMap,
        bumpMap: textures.terrainBump,
        bumpScale: 0.42,
        color: 0x98c28a,
        roughness: 0.84,
      }),
    );
    const slateRoofMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x223b5e, roughness: 0.72, metalness: 0.14 }),
    );
    const warmWinMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffcc66 }));
    const runeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x58c4ff,
        emissive: 0x2498e8,
        emissiveIntensity: 1.15,
        roughness: 0.18,
        metalness: 0.28,
      }),
    );
    const vineMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2a572f, roughness: 0.88 }),
    );

    interface SkyIslandSpec {
      x: number;
      y: number;
      z: number;
      r: number;
      temple?: boolean;
      citadel?: boolean;
      lodge?: boolean;
      waterfall?: boolean;
      trees?: number;
      ruinPillars?: boolean;
      shrine?: boolean;
    }

    const islandSpecs: SkyIslandSpec[] = [
      { x: 0, y: 18, z: 148, r: 24, lodge: true, trees: 4, ruinPillars: true },
      { x: -64, y: 24, z: 54, r: 32, waterfall: true, lodge: true, trees: 6 },
      { x: 70, y: 31, z: 14, r: 34, temple: true, waterfall: true, trees: 5 },
      { x: -96, y: 29, z: -18, r: 26, trees: 5, ruinPillars: true },
      { x: 96, y: 35, z: -56, r: 28, lodge: true, waterfall: true, trees: 4 },
      { x: -48, y: 38, z: -74, r: 30, temple: true, waterfall: true, trees: 5 },
      { x: 56, y: 44, z: -120, r: 36, lodge: true, temple: true, trees: 7 },
      { x: 0, y: 52, z: -192, r: 46, citadel: true, temple: true, waterfall: true, trees: 8 },
      { x: -128, y: 42, z: -118, r: 27, trees: 5, waterfall: true },
      { x: 132, y: 26, z: 74, r: 24, trees: 4, ruinPillars: true },
      ...shrineAnchors.map((s) => ({
        x: s.x,
        y: s.y - 6.8,
        z: s.z,
        r: 20,
        shrine: true,
        trees: 2,
      })),
    ];

    // Shared mini-pine & boulder geometries for rich greenery on sky islands
    const iTrunkGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.72, 4.8, 7).translate(0, 2.4, 0));
    const iBough1Geo = trackGeo(sculptBoughTier(3.0, 4.5, 4.2, 5, 0.4));
    const iBough2Geo = trackGeo(sculptBoughTier(2.3, 3.8, 6.6, 5, 1.7));
    const iBough3Geo = trackGeo(sculptBoughTier(1.5, 3.2, 8.7, 4, 2.9));
    const iBoulderGeo = trackGeo(sculptRockGeometry(1.9, 1, 2.1));
    const cottageBaseGeo = trackGeo(new THREE.BoxGeometry(7.2, 1.8, 6.4).translate(0, 0.9, 0));
    const cottageWallGeo = trackGeo(new THREE.BoxGeometry(6.4, 4.0, 5.6).translate(0, 3.6, 0));
    const cottageRoofGeo = trackGeo(new THREE.ConeGeometry(5.6, 4.6, 4).rotateY(Math.PI / 4).translate(0, 7.8, 0));
    const cottageChimGeo = trackGeo(new THREE.BoxGeometry(1.2, 3.8, 1.2).translate(2.0, 8.0, -1.2));
    const cottageWinGeo = trackGeo(new THREE.PlaneGeometry(1.2, 1.4));
    const lanOrbGeo = trackGeo(new THREE.OctahedronGeometry(0.9, 0));

    islandSpecs.forEach((isl, idx) => {
      const grp = new THREE.Group();
      grp.position.set(isl.x, isl.y, isl.z);

      // Sculpted irregular cliff cone + organic undulating grass crown (zero plain geometric cones/disks!)
      const under = new THREE.Mesh(
        trackGeo(sculptIslandBaseGeometry(isl.r, isl.r * 1.45, idx * 1.37 + 0.4)),
        rockMat,
      );
      const cap = new THREE.Mesh(
        trackGeo(sculptIslandCrownGeometry(isl.r, idx * 1.9 + 0.8)),
        grassTopMat,
      );
      grp.add(under, cap);

      // Sculpted rocky rim boulders perched along the island edge
      const bCount = isl.shrine ? 3 : 5;
      for (let bi = 0; bi < bCount; bi++) {
        const ba = (bi / bCount) * Math.PI * 2 + rnd() * 0.5;
        const br = isl.r * (0.68 + rnd() * 0.22);
        const bldr = new THREE.Mesh(iBoulderGeo, rockBoulderMat);
        const bs = 0.65 + rnd() * 1.05;
        bldr.position.set(Math.cos(ba) * br, 1.3, Math.sin(ba) * br);
        bldr.rotation.set(rnd() * 0.4, rnd() * Math.PI * 2, rnd() * 0.4);
        bldr.scale.set(bs, bs * 0.72, bs);
        grp.add(bldr);
      }

      // Organic tapered hanging sky-vines drooping from beneath cliff ledges
      const vineCount = isl.shrine ? 3 : 6;
      for (let v = 0; v < vineCount; v++) {
        const va = (v / vineCount) * Math.PI * 2 + rnd() * 0.4;
        const vLen = 8 + rnd() * 12;
        const vx = Math.cos(va) * isl.r * 0.92;
        const vz = Math.sin(va) * isl.r * 0.92;
        const vCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(vx, 0.2, vz),
          new THREE.Vector3(vx * 1.04, -vLen * 0.45, vz * 1.04),
          new THREE.Vector3(vx * 0.96, -vLen, vz * 0.96),
        ]);
        const vine = new THREE.Mesh(
          trackGeo(new THREE.TubeGeometry(vCurve, 6, 0.24, 5, false)),
          vineMat,
        );
        grp.add(vine);
      }

      // Lush 3-tier alpine pines growing on island edges (clear of center shrine/temple)
      const tCount = isl.trees ?? 0;
      for (let ti = 0; ti < tCount; ti++) {
        const ta = (ti / Math.max(1, tCount)) * Math.PI * 2 + rnd() * 0.45;
        const tr = isl.r * (isl.shrine ? 0.72 : 0.58 + rnd() * 0.22);
        const treeG = new THREE.Group();
        treeG.position.set(Math.cos(ta) * tr, 1.4, Math.sin(ta) * tr);
        const ts = 0.68 + rnd() * 0.45;
        treeG.scale.setScalar(ts);
        treeG.add(
          new THREE.Mesh(iTrunkGeo, barkMat),
          new THREE.Mesh(iBough1Geo, pineMat),
          new THREE.Mesh(iBough2Geo, pineMat),
          new THREE.Mesh(iBough3Geo, pineMat),
        );
        grp.add(treeG);
      }

      // Ancient weathered stone ruin columns + glowing runestone crystal
      if (isl.ruinPillars) {
        for (let ri = 0; ri < 4; ri++) {
          const ra = (ri / 4) * Math.PI * 2 + 0.35;
          const ph = 5.5 + rnd() * 6.5;
          const col = new THREE.Mesh(
            trackGeo(new THREE.CylinderGeometry(0.8, 1.0, ph, 8).translate(0, ph * 0.5, 0)),
            stoneMat,
          );
          col.position.set(Math.cos(ra) * isl.r * 0.42, 1.6, Math.sin(ra) * isl.r * 0.42);
          grp.add(col);
        }
        const obelisk = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(1.6, 0).scale(0.65, 2.1, 0.65)), runeMat);
        obelisk.position.set(0, 5.2, 0);
        grp.add(obelisk);
      }

      // Cozy Alpine Sky Lodge with slate roof, chimney smoke & glowing amber windows
      if (isl.lodge) {
        const house = new THREE.Group();
        const hx = isl.temple ? -isl.r * 0.36 : 0;
        const hz = isl.temple ? isl.r * 0.28 : 0;
        const rot = rnd() * Math.PI * 2;
        house.position.set(hx, 1.4, hz);
        house.rotation.y = rot;
        const w1 = new THREE.Mesh(cottageWinGeo, warmWinMat);
        w1.position.set(-1.3, 3.8, 2.84);
        const w2 = new THREE.Mesh(cottageWinGeo, warmWinMat);
        w2.position.set(1.3, 3.8, 2.84);
        house.add(
          new THREE.Mesh(cottageBaseGeo, stoneMat),
          new THREE.Mesh(cottageWallGeo, woodMat),
          new THREE.Mesh(cottageRoofGeo, slateRoofMat),
          new THREE.Mesh(cottageChimGeo, stoneMat),
          w1,
          w2,
        );
        grp.add(house);
        smokeOrigins.push({
          x: isl.x + hx + Math.cos(rot) * 2.0,
          y: isl.y + 10.6,
          z: isl.z + hz - Math.sin(rot) * 2.0,
          scale: 0.9,
        });
      }

      // Classical Golden-Domed Sky Temple
      if (isl.temple) {
        const stylo = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(isl.r * 0.48, isl.r * 0.54, 2.4, 12)),
          stoneMat,
        );
        stylo.position.y = 2.2;
        grp.add(stylo);
        for (let col = 0; col < 8; col++) {
          const a = (col / 8) * Math.PI * 2;
          const pillar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.95, 1.25, 13.5, 10)), stoneMat);
          pillar.position.set(Math.cos(a) * (isl.r * 0.38), 9.2, Math.sin(a) * (isl.r * 0.38));
          grp.add(pillar);
        }
        const architrave = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(isl.r * 0.38, 0.85, 8, 24)), stoneMat);
        architrave.rotation.x = Math.PI / 2;
        architrave.position.y = 15.8;
        const dome = new THREE.Mesh(
          trackGeo(new THREE.SphereGeometry(isl.r * 0.4, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)),
          goldTrimMat,
        );
        dome.position.y = 15.6;
        grp.add(architrave, dome);
      }

      // Grand Hero Citadel Spire Towers & Glowing Azure Beacon Windows
      if (isl.citadel) {
        for (const [tx, tz, th] of [[-18, -14, 34], [18, -14, 38], [-20, 12, 28], [20, 12, 30]]) {
          const tw = new THREE.Mesh(
            trackGeo(new THREE.CylinderGeometry(3.2, 4.0, th, 8).translate(0, th * 0.5, 0)),
            stoneMat,
          );
          tw.position.set(tx, 1.6, tz);
          const spire = new THREE.Mesh(
            trackGeo(new THREE.ConeGeometry(4.3, 12, 8).translate(0, th + 6.0, 0)),
            slateRoofMat,
          );
          spire.position.set(tx, 1.6, tz);
          const lantern = new THREE.Mesh(lanOrbGeo, warmWinMat);
          lantern.position.set(tx, th + 13.4, tz);
          grp.add(tw, spire, lantern);
        }
      }

      // Cascading Animated Waterfalls with Foam Lip & Rising Mist Plumes
      if (isl.waterfall) {
        const wfW = isl.citadel ? 14 : 9.5;
        const wf = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(wfW, 74)), waterfallShaderMat);
        wf.position.set(0, -35, isl.r * 0.94);
        grp.add(wf);
        smokeOrigins.push({ x: isl.x, y: isl.y - 44, z: isl.z + isl.r * 0.96, scale: 2.2 });
      }

      root.add(grp);
    });

    // Ornate Welcome Sky Gate Archway with Glowing Golden Lanterns framing Shrine #1
    const skyGate = new THREE.Group();
    skyGate.position.set(0, 27, 126);
    const arch = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(15.5, 2.0, 10, 28, Math.PI)), stoneMat);
    skyGate.add(arch);
    for (const lx of [-11.5, 11.5]) {
      const lan = new THREE.Mesh(lanOrbGeo, warmWinMat);
      lan.position.set(lx, 8.2, 0);
      skyGate.add(lan);
    }
    root.add(skyGate);

    // Grand Rotating Celestial Astrolabe Rings crowning the Hero Citadel [0, 52, -192]
    const astroGroup = new THREE.Group();
    astroGroup.position.set(0, 96, -192);
    const ringOuter = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(34, 0.9, 10, 56)), goldTrimMat);
    ringOuter.rotation.x = 0.48;
    const ringInner = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(25, 0.75, 10, 48)), goldTrimMat);
    ringInner.rotation.y = 0.65;
    const zenithGem = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(5.5, 0).scale(0.8, 1.5, 0.8)), runeMat);
    astroGroup.add(ringOuter, ringInner, zenithGem);
    root.add(astroGroup);
    floatingSpinners.push({
      obj: ringOuter,
      baseY: ringOuter.position.y,
      amp: 0,
      speed: 0,
      spinY: 0.24,
      spinZ: 0.14,
      phase: 0,
    });
    floatingSpinners.push({
      obj: ringInner,
      baseY: ringInner.position.y,
      amp: 0,
      speed: 0,
      spinY: -0.36,
      spinZ: 0.22,
      phase: 1.2,
    });
    floatingSpinners.push({
      obj: zenithGem,
      baseY: zenithGem.position.y,
      amp: 2.2,
      speed: 1.4,
      spinY: 0.85,
      phase: 0.4,
    });

    // 14 Levitating Azure Sky-Rune Obelisks suspended in mid-air between floating islands
    for (let oi = 0; oi < 14; oi++) {
      const ang = (oi / 14) * Math.PI * 2;
      const rad = 54 + rnd() * 125;
      const ox = Math.cos(ang) * rad;
      const oz = Math.sin(ang) * rad;
      if (Math.abs(ox) < 22 && oz > 86 && oz < 166) continue;
      if (shrineAnchors.some((s) => Math.hypot(ox - s.x, oz - s.z) < 24)) continue;
      const oy = 24 + rnd() * 34;
      const ob = new THREE.Group();
      ob.position.set(ox, oy, oz);
      const shard = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(2.2, 0).scale(0.65, 2.2, 0.65)), runeMat);
      const halo = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(3.2, 0.18, 6, 24)), goldTrimMat);
      halo.rotation.x = Math.PI * 0.42;
      ob.add(shard, halo);
      root.add(ob);
      floatingSpinners.push({
        obj: ob,
        baseY: oy,
        amp: 2.4,
        speed: 1.1 + rnd() * 0.6,
        spinY: 0.95,
        phase: rnd() * Math.PI * 2,
      });
    }
  } else {
    // B2 Golden-Sunset Highland Dragon Fortress — Weathered Granite Outcrops, Autumn/Evergreen Pines, Stone Bridge & Citadel
    const graniteFortMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.stoneMap,
        bumpMap: textures.stoneBump,
        bumpScale: 0.56,
        color: 0x626772,
        roughness: 0.84,
        metalness: 0.08,
      }),
    );
    const lanternMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffd26e,
        emissive: 0xffa62e,
        emissiveIntensity: 1.25,
        roughness: 0.28,
      }),
    );

    const b2BridgeZ = 54;
    const b2BridgeX = Math.cos(b2BridgeZ * 0.015) * 48;
    const fx = 62;
    const fz = -152;
    const outpostCoords: [number, number][] = [
      [-52, 68],
      [58, 38],
      [-86, -12],
      [88, -94],
    ];

    // 1. Sculpted weathered granite highland rock outcrops (grounded well below flight checkpoints)
    const cragGeo = trackGeo(sculptRockGeometry(6.2, 1, 3.3).scale(1.3, 1.35, 1.25).translate(0, 4.5, 0));
    const cragCount = 62;
    const crags = new THREE.InstancedMesh(cragGeo, rockBoulderMat, cragCount);
    let cragIdx = 0;
    for (let i = 0; i < 850 && cragIdx < cragCount; i++) {
      const x = (rnd() - 0.5) * 415;
      const z = (rnd() - 0.5) * 415;
      const lavaX = Math.cos(z * 0.015) * 48;
      if (Math.abs(x - lavaX) < 22) continue;
      if (Math.abs(x) < 26 && z > 84 && z < 168) continue;
      if (Math.hypot(x - b2BridgeX, z - b2BridgeZ) < 28) continue;
      if (Math.hypot(x - fx, z - fz) < 46) continue;
      if (outpostCoords.some(([ox, oz]) => Math.hypot(x - ox, z - oz) < 20)) continue;
      if (shrineAnchors.some((s) => Math.hypot(x - s.x, z - s.z) < 34)) continue;
      if (flightRings.some((r) => Math.hypot(x - r.x, z - r.z) < 24)) continue;

      const y = getKingdomTerrainHeight('B2', x, z);
      const s = 0.65 + rnd() * 0.65;
      dummy.position.set(x, y - 1.8, z);
      dummy.rotation.set((rnd() - 0.5) * 0.2, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.2);
      dummy.scale.set(s * (0.9 + rnd() * 0.45), s * (0.85 + rnd() * 0.45), s * (0.9 + rnd() * 0.45));
      dummy.updateMatrix();
      crags.setMatrixAt(cragIdx, dummy.matrix);
      cragIdx++;
    }
    crags.count = cragIdx;
    crags.instanceMatrix.needsUpdate = true;
    crags.computeBoundingSphere();
    root.add(crags);

    // 2. Sculpted highland granite boulders scattered along canyon rims & ridges
    const vBoulderGeo = trackGeo(sculptRockGeometry(3.4, 1, 2.7));
    const vBoulderCount = 88;
    const vBoulders = new THREE.InstancedMesh(vBoulderGeo, rockBoulderMat, vBoulderCount);
    for (let i = 0; i < vBoulderCount; i++) {
      const x = (rnd() - 0.5) * 405;
      const z = (rnd() - 0.5) * 405;
      if (Math.abs(x) < 18 && z > 88 && z < 165) {
        dummy.position.set(0, -100, 0);
      } else {
        const y = getKingdomTerrainHeight('B2', x, z);
        const s = 0.75 + rnd() * 1.95;
        dummy.position.set(x, y - s * 0.38, z);
        dummy.rotation.set(rnd() * 0.5, rnd() * Math.PI * 2, rnd() * 0.5);
        dummy.scale.set(s * 1.15, s * 0.74, s);
      }
      dummy.updateMatrix();
      vBoulders.setMatrixAt(i, dummy.matrix);
    }
    vBoulders.instanceMatrix.needsUpdate = true;
    vBoulders.computeBoundingSphere();
    root.add(vBoulders);

    // 3. Living Sculpted Highland Copper-Autumn & Evergreen Pines (zero charred dead snags!)
    const hTreeCount = 115;
    const hTrunkGeo = trackGeo(new THREE.CylinderGeometry(0.38, 1.35, 11.5, 8).translate(0, 5.75, 0));
    const hb1Geo = trackGeo(sculptBoughTier(5.2, 6.8, 7.8, 6, 0.5));
    const hb2Geo = trackGeo(sculptBoughTier(4.2, 6.0, 11.4, 6, 1.7));
    const hb3Geo = trackGeo(sculptBoughTier(3.2, 5.2, 14.6, 5, 2.9));
    const hb4Geo = trackGeo(sculptBoughTier(2.1, 4.4, 17.4, 4, 1.2));

    const hTrunks = new THREE.InstancedMesh(hTrunkGeo, barkMat, hTreeCount);
    const hb1 = new THREE.InstancedMesh(hb1Geo, pineMat, hTreeCount);
    const hb2 = new THREE.InstancedMesh(hb2Geo, pineMat, hTreeCount);
    const hb3 = new THREE.InstancedMesh(hb3Geo, pineMat, hTreeCount);
    const hb4 = new THREE.InstancedMesh(hb4Geo, pineMat, hTreeCount);

    const placedHighlandTrees: { x: number; z: number; r: number }[] = [];
    let hIdx = 0;
    for (let attempt = 0; attempt < 2200 && hIdx < hTreeCount; attempt++) {
      const x = (rnd() - 0.5) * 415;
      const z = (rnd() - 0.5) * 415;
      const lavaX = Math.cos(z * 0.015) * 48;
      if (Math.abs(x - lavaX) < 19) continue;
      if (Math.abs(x) < 22 && z > 84 && z < 168) continue;
      if (Math.hypot(x - b2BridgeX, z - b2BridgeZ) < 26) continue;
      if (Math.hypot(x - fx, z - fz) < 42) continue;
      if (outpostCoords.some(([ox, oz]) => Math.hypot(x - ox, z - oz) < 18)) continue;
      if (shrineAnchors.some((s) => Math.hypot(x - s.x, z - s.z) < 32)) continue;
      if (flightRings.some((r) => Math.hypot(x - r.x, z - r.z) < 20)) continue;

      const y = getKingdomTerrainHeight('B2', x, z);
      if (y < 4.5) continue;
      const s = 0.68 + rnd() * 0.58;
      const canopyR = 5.6 * s;
      if (placedHighlandTrees.some((t) => Math.hypot(x - t.x, z - t.z) < canopyR + t.r + 1.8)) continue;
      placedHighlandTrees.push({ x, z, r: canopyR });

      dummy.position.set(x, y - 0.8, z);
      dummy.rotation.set((rnd() - 0.5) * 0.05, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.05);
      dummy.scale.set(s, s * (0.86 + rnd() * 0.24), s);
      dummy.updateMatrix();
      hTrunks.setMatrixAt(hIdx, dummy.matrix);
      hb1.setMatrixAt(hIdx, dummy.matrix);
      hb2.setMatrixAt(hIdx, dummy.matrix);
      hb3.setMatrixAt(hIdx, dummy.matrix);
      hb4.setMatrixAt(hIdx, dummy.matrix);

      // Mix warm autumn copper/gold foliage with deep highland evergreens
      const hue = rnd() < 0.58 ? 0.07 + rnd() * 0.07 : 0.24 + rnd() * 0.07;
      const sat = hue < 0.16 ? 0.48 + rnd() * 0.18 : 0.34 + rnd() * 0.14;
      const lit = 0.24 + rnd() * 0.12;
      instColor.setHSL(hue, sat, lit);
      hb1.setColorAt(hIdx, instColor);
      hb2.setColorAt(hIdx, instColor.clone().offsetHSL(0.01, 0, 0.04));
      hb3.setColorAt(hIdx, instColor.clone().offsetHSL(0.015, 0, 0.07));
      hb4.setColorAt(hIdx, instColor.clone().offsetHSL(0.02, 0, 0.10));
      hIdx++;
    }
    hTrunks.count = hb1.count = hb2.count = hb3.count = hb4.count = hIdx;
    for (const m of [hTrunks, hb1, hb2, hb3, hb4]) {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    }
    root.add(hTrunks, hb1, hb2, hb3, hb4);

    // 4. Highland Stone Watchtowers with Slate Roofs, Warm Golden Windows & Lantern Beacons
    const outBaseGeo = trackGeo(new THREE.BoxGeometry(8.4, 12, 8.4).translate(0, 6, 0));
    const outRoofGeo = trackGeo(new THREE.ConeGeometry(6.8, 5.8, 4).rotateY(Math.PI / 4).translate(0, 14.8, 0));
    const outWinGeo = trackGeo(new THREE.PlaneGeometry(1.8, 2.8));
    for (const [ox, oz] of outpostCoords) {
      const oy = getKingdomTerrainHeight('B2', ox, oz);
      const tower = new THREE.Group();
      tower.position.set(ox, oy - 1, oz);
      tower.rotation.y = rnd() * Math.PI * 2;
      const w = new THREE.Mesh(outWinGeo, lanternMat);
      w.position.set(0, 7.2, 4.25);
      const beacon = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(1.3, 0)), lanternMat);
      beacon.position.set(0, 18.2, 0);
      tower.add(new THREE.Mesh(outBaseGeo, graniteFortMat), new THREE.Mesh(outRoofGeo, stoneMat), w, beacon);
      root.add(tower);
      smokeOrigins.push({ x: ox, y: oy + 17.5, z: oz, scale: 0.65 });
    }

    // 5. Vaulted Highland Stone Bridge spanning the canyon + Warm Golden Lantern Posts
    const vBridge = new THREE.Group();
    vBridge.position.set(b2BridgeX, 9.2, b2BridgeZ);
    for (const px of [-15, 15]) {
      const pier = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 16, 8.2)), graniteFortMat);
      pier.position.set(px, -4.8, 0);
      vBridge.add(pier);
    }
    const slabGeo = trackGeo(new THREE.BoxGeometry(36, 1.4, 7.2));
    vBridge.add(new THREE.Mesh(slabGeo, stoneMat));
    for (const [bx, bz] of [[-12, -3.4], [0, -3.4], [12, -3.4], [-12, 3.4], [0, 3.4], [12, 3.4]]) {
      const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.9, 3.2, 0.9)), graniteFortMat);
      post.position.set(bx, 1.8, bz);
      const lan = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.68, 0)), lanternMat);
      lan.position.set(bx, 3.8, bz);
      vBridge.add(post, lan);
    }
    root.add(vBridge);

    // 6. Grand Highland Feuerfestung Citadel
    const fort = new THREE.Group();
    const fy = getKingdomTerrainHeight('B2', fx, fz);
    fort.position.set(fx, fy - 2, fz);
    const fKeep = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(40, 44, 32).translate(0, 22, 0)), graniteFortMat);
    fort.add(fKeep);
    const slitMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffd27a }));
    const slitGeo = trackGeo(new THREE.PlaneGeometry(2.6, 5.2));
    for (const wx of [-10, 0, 10]) {
      const sl = new THREE.Mesh(slitGeo, slitMat);
      sl.position.set(wx, 26, 16.2);
      fort.add(sl);
    }
    for (const [tx, tz] of [[-20, -16], [20, -16], [-20, 16], [20, 16]]) {
      const tw = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(4.5, 5.6, 60, 6).translate(0, 30, 0)), graniteFortMat);
      tw.position.set(tx, 0, tz);
      const cap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(6.4, 16, 6).translate(0, 66, 0)), goldTrimMat);
      cap.position.set(tx, 0, tz);
      const lantern = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(2.2, 0)), lanternMat);
      lantern.position.set(tx, 59, tz);
      fort.add(tw, cap, lantern);
      smokeOrigins.push({ x: fx + tx, y: fy + 62, z: fz + tz, scale: 0.75 });
    }
    root.add(fort);

    const lwf = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(22, 70)), waterfallShaderMat);
    lwf.position.set(-46, 30, -198);
    root.add(lwf);
    smokeOrigins.push({ x: -46, y: 4, z: -194, scale: 1.6 });

    // Ornate Entrance Highland Stone Gate with Warm Golden Lanterns framing Shrine #1
    const vGate = new THREE.Group();
    vGate.position.set(0, getKingdomTerrainHeight('B2', 0, 128) + 8, 128);
    const vArch = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(15, 2.3, 8, 24, Math.PI)), graniteFortMat);
    vGate.add(vArch);
    for (const lx of [-11.5, 11.5]) {
      const lantern = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(1.2, 0)), lanternMat);
      lantern.position.set(lx, 7.6, 0);
      vGate.add(lantern);
    }
    root.add(vGate);

    // 2 Monumental Highland Dragon-Rune Stone Arches spanning the glowing amber canyon stream
    for (const az of [-36, -114]) {
      const ax = Math.cos(az * 0.015) * 48;
      const ay = getKingdomTerrainHeight('B2', ax, az);
      const cArch = new THREE.Group();
      cArch.position.set(ax, ay + 6, az);
      const stoneArch = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(20, 2.4, 8, 28, Math.PI)), graniteFortMat);
      const sunGem = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(2.6, 0).scale(0.8, 1.4, 0.8)), lanternMat);
      sunGem.position.set(0, 14, 0);
      cArch.add(stoneArch, sunGem);
      root.add(cArch);
      floatingSpinners.push({
        obj: sunGem,
        baseY: 14,
        amp: 1.5,
        speed: 1.6,
        spinY: 1.35,
        phase: az * 0.08,
      });
    }

    // Royal Citadel Crown Halo & Crimson-Gold Dragon Banners atop Feuerfestung
    const bannerMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb82422, roughness: 0.72, side: THREE.DoubleSide }));
    const bannerGeo = trackGeo(new THREE.PlaneGeometry(3.4, 13.5));
    for (const bx of [-14, 14]) {
      const ban = new THREE.Mesh(bannerGeo, bannerMat);
      ban.position.set(fx + bx, fy + 28, fz + 16.6);
      root.add(ban);
    }
    const crownHalo = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(16, 0.8, 8, 40)), goldTrimMat);
    crownHalo.position.set(fx, fy + 76, fz);
    crownHalo.rotation.x = Math.PI * 0.38;
    root.add(crownHalo);
    floatingSpinners.push({
      obj: crownHalo,
      baseY: fy + 76,
      amp: 2.0,
      speed: 1.0,
      spinY: 0.55,
      spinZ: 0.25,
      phase: 0,
    });

    // 48 Rising Golden Sunset Sky-Lanterns floating peacefully over the canyon & castle
    const slGeo = trackGeo(new THREE.CylinderGeometry(0.95, 0.65, 1.85, 6));
    const slCount = 48;
    const slMesh = new THREE.InstancedMesh(slGeo, lanternMat, slCount);
    const slCoords: { x: number; y: number; z: number; spd: number; ph: number; s: number }[] = [];
    for (let li = 0; li < slCount; li++) {
      const lx = (rnd() - 0.5) * 320;
      const lz = (rnd() - 0.5) * 320;
      const ly = 14 + rnd() * 68;
      const ls = 0.75 + rnd() * 0.8;
      slCoords.push({ x: lx, y: ly, z: lz, spd: 2.2 + rnd() * 2.4, ph: rnd() * Math.PI * 2, s: ls });
      dummy.position.set(lx, ly, lz);
      dummy.rotation.set(0, rnd() * Math.PI, 0);
      dummy.scale.setScalar(ls);
      dummy.updateMatrix();
      slMesh.setMatrixAt(li, dummy.matrix);
    }
    slMesh.instanceMatrix.needsUpdate = true;
    slMesh.frustumCulled = false;
    root.add(slMesh);
    skyLanterns = { mesh: slMesh, coords: slCoords };
  }

  // --- Billowing Atmospheric Smoke / Mist Plumes ---
  const smokePerOrigin = 10;
  const smokeTotal = Math.max(1, smokeOrigins.length * smokePerOrigin);
  const smokePos = new Float32Array(smokeTotal * 3);
  const smokeAge = new Float32Array(smokeTotal);
  for (let i = 0; i < smokeTotal; i++) {
    smokeAge[i] = rnd();
  }
  const smokeGeo = trackGeo(new THREE.BufferGeometry());
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
  const smokeMat = trackMat(
    new THREE.PointsMaterial({
      map: textures.smokeSprite,
      color: stufe === 'B2' ? 0xc8c2c8 : stufe === 'A2' ? 0xdcf0ff : 0xe4e8e2,
      size: stufe === 'B2' ? 10.5 : 9.5,
      transparent: true,
      opacity: stufe === 'B2' ? 0.26 : 0.38,
      depthWrite: false,
    }),
  );
  const smokePoints = new THREE.Points(smokeGeo, smokeMat);
  smokePoints.frustumCulled = false;
  if (smokeOrigins.length > 0) root.add(smokePoints);

  // --- 4. Ornate Multi-Part Learning Sanctuary Gates ---
  const shrines: ShrineVisual[] = [];
  const plinthGeo = trackGeo(new THREE.CylinderGeometry(8.8, 11.6, 5.2, 8));
  const stepGeo = trackGeo(new THREE.CylinderGeometry(12.2, 13.5, 1.8, 8));
  const pillarGeo = trackGeo(new THREE.CylinderGeometry(0.95, 1.25, 13.5, 8));
  const capGeo = trackGeo(new THREE.BoxGeometry(3.0, 1.1, 3.0));
  const ringHaloGeo = trackGeo(new THREE.TorusGeometry(12.4, 0.56, 10, 44));
  // Short, tasteful sanctuary beacon spire (no giant neon vertical columns slicing the sky!)
  const beamGeo = trackGeo(new THREE.CylinderGeometry(0.3, 3.6, 28, 12, 1, true).translate(0, 14, 0));

  for (const anchor of shrineAnchors) {
    const group = new THREE.Group();
    group.position.set(anchor.x, anchor.y - 3.6, anchor.z);
    group.rotation.y = anchor.approachHeading;

    const plinth = new THREE.Mesh(plinthGeo, stoneMat);
    const step = new THREE.Mesh(stepGeo, stoneMat);
    step.position.y = -2.2;
    const underCone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(9.4, 13, 8).rotateX(Math.PI)), barkMat);
    underCone.position.y = -8.8;
    group.add(plinth, step, underCone);

    for (const [px, pz] of [[-7.6, -5.8], [7.6, -5.8], [-7.6, 5.8], [7.6, 5.8]]) {
      const col = new THREE.Mesh(pillarGeo, stoneMat);
      col.position.set(px, 8.2, pz);
      const cap = new THREE.Mesh(capGeo, goldTrimMat);
      cap.position.set(px, 15.2, pz);
      group.add(col, cap);
    }

    const artifact = new THREE.Group();
    artifact.position.set(0, 7.0, 0);
    const artMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: palette.accentColor,
        emissive: palette.accentColor,
        emissiveIntensity: 1.65,
        roughness: 0.14,
        metalness: 0.35,
      }),
    );

    const gem = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(2.2, 0)), artMat);
    const band1 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(3.3, 0.22, 8, 28)), goldTrimMat);
    band1.rotation.x = Math.PI * 0.36;
    const band2 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(4.1, 0.15, 8, 28)), goldTrimMat);
    band2.rotation.y = Math.PI * 0.42;
    const satGeo = trackGeo(new THREE.OctahedronGeometry(0.55, 0));
    for (let si = 0; si < 3; si++) {
      const sa = (si / 3) * Math.PI * 2;
      const sat = new THREE.Mesh(satGeo, artMat);
      sat.position.set(Math.cos(sa) * 4.8, Math.sin(sa * 2) * 0.9, Math.sin(sa) * 4.8);
      artifact.add(sat);
    }
    artifact.add(gem, band1, band2);
    group.add(artifact);

    const haloMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: palette.accentColor,
        transparent: true,
        opacity: anchor.active ? 0.95 : 0.68,
      }),
    );
    const haloRing = new THREE.Mesh(ringHaloGeo, haloMat);
    haloRing.rotation.x = Math.PI / 2;
    haloRing.position.y = 3.2;
    group.add(haloRing);

    const innerRuneRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(5.6, 7.4, 24)), haloMat);
    innerRuneRing.rotation.x = -Math.PI / 2;
    innerRuneRing.position.y = 2.75;
    group.add(innerRuneRing);

    const beaconMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: palette.accentColor,
        transparent: true,
        opacity: anchor.active ? 0.14 : 0.055,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    const beaconBeam = new THREE.Mesh(beamGeo, beaconMat);
    beaconBeam.position.y = 2.6;
    group.add(beaconBeam);

    const glowLight = new THREE.PointLight(palette.accentColor, anchor.active ? 5.2 : 1.8, 48, 1.4);
    glowLight.position.set(0, 9.0, 0);
    group.add(glowLight);

    root.add(group);
    shrines.push({ anchor, group, artifact, beaconBeam, beaconMat, haloRing, haloMat, glowLight });
  }

  // --- 5. Ornate Spinning Golden Flight Speed Rings with Energy Swirl & Orbital Star Sparks ---
  const rings: RingVisual[] = [];
  const fRingGeo = trackGeo(
    new THREE.TorusGeometry(9.4, 0.6, isLowEnd ? 8 : 12, isLowEnd ? 24 : 36),
  );
  const swirlGeo = trackGeo(new THREE.RingGeometry(6.8, 9.1, isLowEnd ? 20 : 32));
  const sparkOrbGeo = trackGeo(new THREE.OctahedronGeometry(0.75, 0));
  const sparkOrbMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfff099 }));
  const swirlMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffd86e,
      transparent: true,
      opacity: 0.20,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  for (const r of flightRings) {
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffe078,
        emissive: 0xffae2e,
        emissiveIntensity: 1.35,
        roughness: 0.18,
        metalness: 0.86,
        transparent: true,
        opacity: 0.96,
      }),
    );
    const mesh = new THREE.Mesh(fRingGeo, mat);
    mesh.position.set(r.x, r.y, r.z);
    mesh.rotation.y = r.yaw;
    const swirl = new THREE.Mesh(swirlGeo, swirlMat);
    for (let si = 0; si < 3; si++) {
      const sa = (si / 3) * Math.PI * 2;
      const orb = new THREE.Mesh(sparkOrbGeo, sparkOrbMat);
      orb.position.set(Math.cos(sa) * 9.4, Math.sin(sa) * 9.4, 0);
      swirl.add(orb);
    }
    mesh.add(swirl);
    root.add(mesh);
    rings.push({ ring: r, mesh, swirl, mat });
  }

  // --- 6. Biome Ambient Weather / Fireflies / Snow / Embers (100% GPU-animated ShaderMaterial!) ---
  const particleCount = isLowEnd ? 220 : isMobile ? 420 : 520;
  const pPos = new Float32Array(particleCount * 3);
  const pSeed = new Float32Array(particleCount * 3);
  for (let i = 0; i < particleCount; i++) {
    pPos[i * 3] = (rnd() - 0.5) * 190;
    pPos[i * 3 + 1] = (rnd() - 0.35) * 96;
    pPos[i * 3 + 2] = (rnd() - 0.5) * 190;
    pSeed[i * 3] = rnd() * 6.283;
    pSeed[i * 3 + 1] = 0.72 + rnd() * 0.56;
    pSeed[i * 3 + 2] = rnd() * 100.0;
  }
  const wpGeo = trackGeo(new THREE.BufferGeometry());
  wpGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  wpGeo.setAttribute('aSeed', new THREE.BufferAttribute(pSeed, 3));
  const wpColor = new THREE.Color(
    stufe === 'A1'
      ? 0xd8f88c
      : stufe === 'A2'
        ? 0xf4faff
        : stufe === 'B1'
          ? 0xd8ecff
          : 0xffd278,
  );
  const wpBaseSize =
    (stufe === 'A2' ? 0.88 : stufe === 'B1' ? 0.78 : stufe === 'B2' ? 0.74 : 1.1) *
    (isMobile ? 1.12 : 1.0);
  const wpOpacity = stufe === 'B2' ? 0.44 : stufe === 'A2' ? 0.58 : stufe === 'B1' ? 0.38 : 0.74;
  const wpBiome = stufe === 'A2' ? 1.0 : stufe === 'B2' ? 3.0 : stufe === 'B1' ? 2.0 : 0.0;

  const wpMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSprite: { value: textures.particleSprite },
        uColor: { value: wpColor },
        uSize: { value: wpBaseSize },
        uOpacity: { value: wpOpacity },
        uBiome: { value: wpBiome },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aSeed;
        uniform float uTime;
        uniform float uSize;
        uniform float uBiome;
        varying float vAlpha;

        void main() {
          vec3 p = position;
          float ph = aSeed.x;
          float sp = aSeed.y;
          if (uBiome > 0.5 && uBiome < 1.5) {
            // A2 falling snow with gentle wind sway
            p.y = mod(p.y - uTime * (8.2 * sp) + 28.0, 92.0) - 28.0;
            p.x += sin(uTime * 0.85 + ph) * 3.2;
          } else if (uBiome > 2.5) {
            // B2 rising embers
            p.y = mod(p.y + uTime * (11.0 * sp) + 28.0, 92.0) - 28.0;
            p.x += cos(uTime * 0.72 + ph) * 2.8;
          } else if (uBiome > 1.5 && uBiome < 2.5) {
            // B1 sky wind wisps
            p.z = mod(p.z + uTime * (14.5 * sp) + 95.0, 190.0) - 95.0;
            p.y += sin(uTime * 1.1 + ph) * 1.8;
          } else {
            // A1 floating forest fireflies
            p.y += sin(uTime * 0.95 * sp + ph) * 2.4;
            p.x += cos(uTime * 0.58 * sp + ph) * 2.6;
          }
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float dist = max(6.0, -mv.z);
          gl_PointSize = clamp(uSize * (300.0 / dist), 2.0, 26.0);
          vAlpha = smoothstep(118.0, 62.0, dist);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uSprite;
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vAlpha;

        void main() {
          vec4 tex = texture2D(uSprite, gl_PointCoord);
          float a = tex.a * uOpacity * vAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(uColor * tex.rgb, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const weatherPoints = new THREE.Points(wpGeo, wpMat);
  weatherPoints.frustumCulled = false;
  root.add(weatherPoints);

  return {
    stufe,
    palette,
    root,
    shrines,
    rings,
    waterMesh,
    skyMat,
    auroraMesh,
    cloudsGroup,
    weatherPoints,
    textures,
    update(dt, elapsed, playerPos) {
      mobileFrameParity = (mobileFrameParity + 1) & 1;
      const runHeavyFx = !isMobile || mobileFrameParity === 0;
      const fxDt = isMobile ? dt * 2 : dt;

      skyMat.uniforms.uTime!.value = elapsed;
      wpMat.uniforms.uTime!.value = elapsed;
      weatherPoints.position.set(playerPos.x, playerPos.y, playerPos.z);

      if (waterShaderMat) waterShaderMat.uniforms.uTime!.value = elapsed;
      if (terrainShaderMat) terrainShaderMat.uniforms.uTime!.value = elapsed;
      if (waterfallShaderMat) waterfallShaderMat.uniforms.uTime!.value = elapsed;
      if (auroraMesh) {
        (auroraMesh.material as THREE.ShaderMaterial).uniforms.uTime!.value = elapsed;
      }
      if (auroraMesh2) {
        (auroraMesh2.material as THREE.ShaderMaterial).uniforms.uTime!.value = elapsed;
      }
      if (cloudsGroup) cloudsGroup.rotation.y += dt * 0.008;

      for (const fs of floatingSpinners) {
        fs.obj.rotation.y += dt * fs.spinY;
        if (fs.spinZ) fs.obj.rotation.z += dt * fs.spinZ;
        if (fs.amp > 0) {
          fs.obj.position.y = fs.baseY + Math.sin(elapsed * fs.speed + fs.phase) * fs.amp;
        }
      }
      if (skyLanterns && runHeavyFx) {
        const { mesh, coords } = skyLanterns;
        for (let li = 0; li < coords.length; li++) {
          const c = coords[li]!;
          c.y += fxDt * c.spd;
          if (c.y > 92) c.y = 10;
          dummy.position.set(
            c.x + Math.sin(elapsed * 0.6 + c.ph) * 2.2,
            c.y,
            c.z + Math.cos(elapsed * 0.5 + c.ph) * 2.2,
          );
          dummy.rotation.set(0, elapsed * 0.5 + c.ph, 0);
          dummy.scale.setScalar(c.s);
          dummy.updateMatrix();
          mesh.setMatrixAt(li, dummy.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
      }

      for (const s of shrines) {
        s.artifact.rotation.y += dt * (s.anchor.active ? 1.55 : 0.55);
        s.artifact.position.y = 7.0 + Math.sin(elapsed * 2.5 + s.anchor.id) * 0.72;
        if (s.anchor.active) {
          s.haloRing.rotation.z += dt * 0.82;
          s.beaconMat.opacity = 0.14 + Math.sin(elapsed * 3.0) * 0.04;
          s.haloMat.opacity = 0.86 + Math.sin(elapsed * 3.6) * 0.12;
          s.glowLight.intensity = 7.2 + Math.sin(elapsed * 3.2) * 1.5;
        }
      }
      for (const rv of rings) {
        if (!rv.ring.collected) {
          rv.mesh.rotation.z += dt * 1.05;
          rv.swirl.rotation.z -= dt * 2.1;
        }
      }

      // Animate soaring distant bird flock
      for (const b of birds) {
        const a = elapsed * b.speed + b.phase;
        const bx = b.centerX + Math.cos(a) * b.radius;
        const bz = b.centerZ + Math.sin(a) * b.radius;
        const by = b.alt + Math.sin(a * 2.0 + b.phase) * 3.2;
        b.group.position.set(bx, by, bz);
        b.group.rotation.y = -a + Math.PI / 2;
        const flap = Math.sin(elapsed * 6.5 + b.phase * 4.0) * 0.48;
        b.wingL.rotation.z = flap;
        b.wingR.rotation.z = -flap;
      }

      // Animate billowing smoke & waterfall mist plumes
      if (smokeOrigins.length > 0 && runHeavyFx) {
        const sAttr = smokeGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < smokeOrigins.length; i++) {
          const orig = smokeOrigins[i]!;
          for (let j = 0; j < smokePerOrigin; j++) {
            const k = i * smokePerOrigin + j;
            smokeAge[k] = (smokeAge[k]! + fxDt * 0.18) % 1;
            const t = smokeAge[k]!;
            sAttr.setXYZ(
              k,
              orig.x + Math.sin(elapsed * 0.7 + k) * t * 5.2 * orig.scale + t * 3.2,
              orig.y + t * (16 + orig.scale * 6),
              orig.z + Math.cos(elapsed * 0.55 + k) * t * 3.4 * orig.scale,
            );
          }
        }
        sAttr.needsUpdate = true;
      }
    },
    setActiveShrine(index: number) {
      shrines.forEach((s, i) => {
        s.anchor.active = i === index;
        if (i === index) {
          s.beaconMat.opacity = 0.14;
          s.haloMat.color.setHex(palette.accentColor);
          s.haloMat.opacity = 0.95;
          s.glowLight.intensity = 5.2;
        } else if (s.anchor.completed) {
          s.beaconMat.opacity = 0;
          s.haloMat.color.setHex(0x69f090);
          s.haloMat.opacity = 0.42;
          s.glowLight.intensity = 1.1;
        } else {
          // Keep soft beacons visible on every remaining unvisited question checkpoint!
          s.beaconMat.opacity = 0.055;
          s.haloMat.color.setHex(palette.accentColor);
          s.haloMat.opacity = 0.68;
          s.glowLight.intensity = 1.8;
        }
      });
    },
    markShrineCompleted(index: number) {
      const s = shrines[index];
      if (!s) return;
      s.anchor.completed = true;
      s.anchor.active = false;
      s.beaconMat.opacity = 0;
      s.haloMat.color.setHex(0x69f090);
      s.haloMat.opacity = 0.5;
      s.glowLight.intensity = 1.8;
    },
    markRingCollected(id: number) {
      const rv = rings.find((r) => r.ring.id === id);
      if (!rv) return;
      rv.ring.collected = true;
      rv.mesh.visible = false;
    },
    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of extraTextures) t.dispose();
      textures.dispose();
    },
  };
}
