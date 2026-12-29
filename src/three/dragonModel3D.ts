import * as THREE from 'three';
import type { Stufe } from '@pruefung/core';
import {
  A1_FLY_ATLAS,
  A2_FLY_ATLAS,
  B1_FLY_ATLAS,
  B2_FLY_ATLAS,
  createGifAtlasDragon3D,
  type GifAtlasConfig,
} from './dragonGifAtlas3D';
import { createTurnaroundDragon3D } from './dragonTurnaround3D';
import type { DragonFlightState } from './types';

export const TURNAROUND_SHEETS: Partial<Record<Stufe, string>> = {};

/**
 * Full-360° Articulated 3D Chibi Dragon Character Models built faithfully from
 * the user's four original character designs:
 *   - A1 Green Dragon: emerald/lime scales, open toothy smile w/ red tongue,
 *     emerald zip hoodie w/ white drawstrings & aglets, white tee, olive cargo
 *     shorts, green sneakers w/ white toe cap & laces, lime-yellow wings.
 *   - A2 White Dragon: pearl-white scales w/ cool slate edge contrast, sweet
 *     closed smile, amber eyes, light-grey zip hoodie, white tee, dark cuffed
 *     denim jeans, crisp white sneakers, cream-gold wing membranes.
 *   - B1 Blue Dragon: royal cobalt scales, gentle confident smile, navy zip
 *     hoodie w/ white zipper trim, white tee, gold medallion pendant, brown
 *     leather backpack w/ straps, charcoal cargo pants, blue sneakers, sky wings.
 *   - B2 Red Dragon: crimson scales, fierce angled brows & smirk, segmented
 *     peach-orange bare dragon belly, jet-black hoodie w/ bright red inner
 *     lining & silver snaps, black cargo pants w/ dual silver wallet chains,
 *     red/dark-brown/white sneakers, fiery red-orange glowing wings.
 *
 * Local coordinate convention:
 *   - Dragon faces `-Z` (snout forward down the flight course).
 *   - Back / hood / backpack / tail trail along `+Z` toward the chase camera.
 *   - Wings extend along `±X`.
 */

export interface DragonRig3D {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  wingTipL: THREE.Object3D;
  wingTipR: THREE.Object3D;
  breathLight: THREE.PointLight;
  stufe: Stufe;
  wingPhase: number;
  lastFlapSign: number;
  animWeights: {
    flapAmp: number;
    flapFreq: number;
    glideFold: number;
    tailWave: number;
    bodyLean: number;
    hoverBob: number;
  };
  /** true = heroic upright stance (Hub); false = horizontal aerodynamic flight */
  setUpright: (upright: boolean) => void;
  /** Briefly flash golden celebration glow on correct answers */
  triggerCelebrate: () => void;
  /** Optional hook for multi-view turnaround dragons to swap front/side/back by camera angle */
  setCameraPosition?: (camPos: THREE.Vector3) => void;
  update: (
    dt: number,
    elapsed: number,
    state: DragonFlightState,
    speedRatio: number,
    bankRad: number,
    turnInput: number,
    pitchRad: number,
    onFlap?: (strength: number) => void,
  ) => void;
  dispose: () => void;
}

interface CharacterSpec {
  scaleMain: number;
  scaleDark: number;
  scaleLight: number; // belly / jaw / tail underside
  cheekBlush?: number;
  irisHex: string;
  irisDarkHex: string;
  browColor: number;
  browAngle: number; // positive = fierce inward slope
  mouthKind: 'open_happy' | 'smile' | 'smirk';
  hornBase: number;
  hornTip: number;
  hornSweep: number;
  crestColor: number;
  wingBone: number;
  wingInnerHex: string;
  wingOuterHex: string;
  wingEdgeHex: string;
  wingEmissive: number;
  wingEmissiveInt: number;
  hoodieColor: number;
  hoodieInner: number;
  hoodieTrim: number; // zipper/rib trim
  hasWhiteTee: boolean;
  hasDrawstrings: boolean;
  hasMedallion: boolean;
  hasBackpack: boolean;
  hasSilverSnaps: boolean;
  hasWalletChain: boolean;
  pantsKind: 'shorts' | 'cuffed_jeans' | 'cargo_pants';
  pantsColor: number;
  pantsAccent: number;
  shoeUpper: number;
  shoeAccent: number;
  shoeSoleBottom: number;
  shoeTonguePatch: boolean;
  auraHex: string;
  glowHex: number;
  tailSpikeColor: number;
  scaleSpeckleHex: string;
}

const SPECS: Record<Stufe, CharacterSpec> = {
  A1: {
    scaleMain: 0x6cd91e,
    scaleDark: 0x35ab14,
    scaleLight: 0xffe97e,
    cheekBlush: 0xffb380,
    irisHex: '#2ac41a',
    irisDarkHex: '#0b5c0d',
    browColor: 0x1e6b0c,
    browAngle: -0.14,
    mouthKind: 'open_happy',
    hornBase: 0xe6ad63,
    hornTip: 0xf7d89f,
    hornSweep: 1.0,
    crestColor: 0x26b21a,
    wingBone: 0x229918,
    wingInnerHex: '#dff96a',
    wingOuterHex: '#4ed11b',
    wingEdgeHex: '#187c11',
    wingEmissive: 0x45c416,
    wingEmissiveInt: 0.14,
    hoodieColor: 0x0b9637,
    hoodieInner: 0x066423,
    hoodieTrim: 0xeef3f6,
    hasWhiteTee: true,
    hasDrawstrings: true,
    hasMedallion: false,
    hasBackpack: false,
    hasSilverSnaps: false,
    hasWalletChain: false,
    pantsKind: 'shorts',
    pantsColor: 0x4f4b2b,
    pantsAccent: 0x3b381f,
    shoeUpper: 0x0b8c3c,
    shoeAccent: 0x0b8c3c,
    shoeSoleBottom: 0x26332c,
    shoeTonguePatch: false,
    auraHex: '#56f268',
    glowHex: 0x52f26b,
    tailSpikeColor: 0x24aa14,
    scaleSpeckleHex: 'rgba(255,245,140,0.22)',
  },
  A2: {
    scaleMain: 0xf3f5f8,
    scaleDark: 0xb7c2d2,
    scaleLight: 0xede2cb,
    irisHex: '#a15810',
    irisDarkHex: '#4a2103',
    browColor: 0x5d6272,
    browAngle: -0.1,
    mouthKind: 'smile',
    hornBase: 0xdca046,
    hornTip: 0xf8d483,
    hornSweep: 1.05,
    crestColor: 0xd3d8e2,
    wingBone: 0xc2c8d6,
    wingInnerHex: '#fcf0c2',
    wingOuterHex: '#e6c57a',
    wingEdgeHex: '#9aa4ba',
    wingEmissive: 0xd6c08a,
    wingEmissiveInt: 0.08,
    hoodieColor: 0xd9dde7,
    hoodieInner: 0xafb7c9,
    hoodieTrim: 0x9aa4b8,
    hasWhiteTee: true,
    hasDrawstrings: false,
    hasMedallion: false,
    hasBackpack: false,
    hasSilverSnaps: false,
    hasWalletChain: false,
    pantsKind: 'cuffed_jeans',
    pantsColor: 0x283244,
    pantsAccent: 0x6f7f9c,
    shoeUpper: 0xf0f2f7,
    shoeAccent: 0xcbd2e0,
    shoeSoleBottom: 0x4b4852,
    shoeTonguePatch: false,
    auraHex: '#66ccff',
    glowHex: 0x66ccff,
    tailSpikeColor: 0xd8c9b8,
    scaleSpeckleHex: 'rgba(140,156,184,0.22)',
  },
  B1: {
    scaleMain: 0x1c8cf2,
    scaleDark: 0x0b58bf,
    scaleLight: 0xf2e9d0,
    irisHex: '#965715',
    irisDarkHex: '#3f1e04',
    browColor: 0x101c30,
    browAngle: 0.04,
    mouthKind: 'smile',
    hornBase: 0xdaad66,
    hornTip: 0xf5d69c,
    hornSweep: 1.08,
    crestColor: 0x0d67d1,
    wingBone: 0x0a58bd,
    wingInnerHex: '#89d4ff',
    wingOuterHex: '#157ce8',
    wingEdgeHex: '#073c8a',
    wingEmissive: 0x298ff2,
    wingEmissiveInt: 0.16,
    hoodieColor: 0x163578,
    hoodieInner: 0x0d214e,
    hoodieTrim: 0xf2f5f9,
    hasWhiteTee: true,
    hasDrawstrings: false,
    hasMedallion: true,
    hasBackpack: true,
    hasSilverSnaps: false,
    hasWalletChain: false,
    pantsKind: 'cargo_pants',
    pantsColor: 0x2a2d38,
    pantsAccent: 0x3b3e4c,
    shoeUpper: 0x184aa8,
    shoeAccent: 0x103885,
    shoeSoleBottom: 0x262933,
    shoeTonguePatch: false,
    auraHex: '#4db8ff',
    glowHex: 0x4db8ff,
    tailSpikeColor: 0x0b60c8,
    scaleSpeckleHex: 'rgba(120,210,255,0.22)',
  },
  B2: {
    scaleMain: 0xeb2b19,
    scaleDark: 0xb0120c,
    scaleLight: 0xfab96c,
    irisHex: '#9e3609',
    irisDarkHex: '#421202',
    browColor: 0x290b0b,
    browAngle: 0.3,
    mouthKind: 'smirk',
    hornBase: 0xdca053,
    hornTip: 0xf6cf88,
    hornSweep: 1.24,
    crestColor: 0xd11a10,
    wingBone: 0x9c110b,
    wingInnerHex: '#ff6e36',
    wingOuterHex: '#cf1912',
    wingEdgeHex: '#690906',
    wingEmissive: 0xe63612,
    wingEmissiveInt: 0.18,
    hoodieColor: 0x222226,
    hoodieInner: 0xe32117,
    hoodieTrim: 0x383840,
    hasWhiteTee: false,
    hasDrawstrings: false,
    hasMedallion: false,
    hasBackpack: false,
    hasSilverSnaps: true,
    hasWalletChain: true,
    pantsKind: 'cargo_pants',
    pantsColor: 0x262221,
    pantsAccent: 0x36312f,
    shoeUpper: 0xc91e19,
    shoeAccent: 0x2e1817,
    shoeSoleBottom: 0x1e1616,
    shoeTonguePatch: true,
    auraHex: '#ff7433',
    glowHex: 0xff7733,
    tailSpikeColor: 0xc8160d,
    scaleSpeckleHex: 'rgba(255,190,90,0.28)',
  },
};

// Shared texture cache so Hub + Flight never regenerate duplicate canvases
const eyeTexCache = new Map<string, THREE.CanvasTexture>();
const wingTexCache = new Map<string, THREE.CanvasTexture>();
const scaleTexCache = new Map<string, THREE.CanvasTexture>();
const bellyTexCache = new Map<string, THREE.CanvasTexture>();

function createEyeTexture(spec: CharacterSpec, maxAniso: number): THREE.CanvasTexture {
  const key = `${spec.irisHex}-${spec.irisDarkHex}`;
  const cached = eyeTexCache.get(key);
  if (cached) return cached;

  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  // Clean pearl-white sclera
  ctx.fillStyle = '#fcfdff';
  ctx.fillRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.52;
  const irisR = size * 0.34;

  // Soft upper eyelid shadow
  const lidGrad = ctx.createLinearGradient(0, 0, 0, size * 0.45);
  lidGrad.addColorStop(0, 'rgba(30,40,60,0.18)');
  lidGrad.addColorStop(1, 'rgba(30,40,60,0)');
  ctx.fillStyle = lidGrad;
  ctx.fillRect(0, 0, size, size * 0.45);

  // Dark iris outer ring
  ctx.beginPath();
  ctx.arc(cx, cy, irisR + 4, 0, Math.PI * 2);
  ctx.fillStyle = spec.irisDarkHex;
  ctx.fill();

  // Vibrant iris gradient
  const iGrad = ctx.createRadialGradient(cx, cy + 16, irisR * 0.15, cx, cy, irisR);
  iGrad.addColorStop(0, spec.irisHex);
  iGrad.addColorStop(0.72, spec.irisHex);
  iGrad.addColorStop(1, spec.irisDarkHex);
  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fillStyle = iGrad;
  ctx.fill();

  // Crisp glossy pupil
  ctx.beginPath();
  ctx.ellipse(cx, cy - 2, irisR * 0.56, irisR * 0.62, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#0c0f14';
  ctx.fill();

  // Primary big catchlight highlight (top-left)
  ctx.beginPath();
  ctx.ellipse(cx - 28, cy - 30, 22, 18, -0.35, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // Secondary small sparkle highlight (bottom-right)
  ctx.beginPath();
  ctx.arc(cx + 26, cy + 28, 9, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  eyeTexCache.set(key, tex);
  return tex;
}

function createWingMembraneTexture(spec: CharacterSpec, maxAniso: number): THREE.CanvasTexture {
  const key = `${spec.wingInnerHex}-${spec.wingOuterHex}`;
  const cached = wingTexCache.get(key);
  if (cached) return cached;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const g = ctx.createRadialGradient(50, 210, 12, 128, 128, 220);
  g.addColorStop(0, spec.wingInnerHex);
  g.addColorStop(0.58, spec.wingOuterHex);
  g.addColorStop(1, spec.wingEdgeHex);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle organic vein lines radiating from shoulder
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 3;
  for (let i = 1; i <= 5; i++) {
    ctx.beginPath();
    ctx.moveTo(45, 220);
    ctx.quadraticCurveTo(95 + i * 18, 140, 20 + i * 44, 24);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  wingTexCache.set(key, tex);
  return tex;
}

function createScalePatternTexture(stufe: Stufe, spec: CharacterSpec, maxAniso: number): THREE.CanvasTexture {
  const cached = scaleTexCache.get(stufe);
  if (cached) return cached;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const baseCol = new THREE.Color(spec.scaleMain);
  ctx.fillStyle = `#${baseCol.getHexString()}`;
  ctx.fillRect(0, 0, 256, 256);

  // Delicate chibi dragon scale dots/arcs (subtle so character stays clean & smooth)
  ctx.fillStyle = spec.scaleSpeckleHex;
  for (let row = 0; row < 10; row++) {
    for (let col = 0; col < 10; col++) {
      const ox = (row % 2) * 14;
      const x = col * 28 + ox;
      const y = row * 28 + 10;
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI, false);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = maxAniso;
  scaleTexCache.set(stufe, tex);
  return tex;
}

function createBellyPlatesTexture(hexLight: number, maxAniso: number): THREE.CanvasTexture {
  const key = hexLight.toString(16);
  const cached = bellyTexCache.get(key);
  if (cached) return cached;

  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const base = new THREE.Color(hexLight);
  ctx.fillStyle = `#${base.getHexString()}`;
  ctx.fillRect(0, 0, 128, 256);

  // Horizontal segmented dragon belly plates
  ctx.strokeStyle = 'rgba(110, 56, 18, 0.34)';
  ctx.lineWidth = 4;
  for (let y = 18; y < 256; y += 30) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.quadraticCurveTo(64, y + 10, 128, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  bellyTexCache.set(key, tex);
  return tex;
}

/**
 * Helper to create a curved beveled dragon spike/fin via ExtrudeGeometry.
 */
function createSpikeGeometry(length: number, width: number, thickness: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -width * 0.5);
  shape.quadraticCurveTo(length * 0.45, -width * 0.36, length, 0);
  shape.quadraticCurveTo(length * 0.48, width * 0.38, 0, width * 0.5);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.45,
    bevelSize: width * 0.08,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.center();
  // Pivot near base along +X
  geo.translate(length * 0.35, 0, 0);
  return geo;
}

/**
 * Tapered curved horn built along a CatmullRomCurve3 with sculpted ridge rings.
 */
function buildCurvedHorn(
  side: -1 | 1,
  spec: CharacterSpec,
  matBase: THREE.Material,
  matRidge: THREE.Material,
  track: { geos: THREE.BufferGeometry[]; mats: THREE.Material[] },
): THREE.Group {
  const g = new THREE.Group();
  const s = spec.hornSweep;
  const pts = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(side * 0.16 * s, 0.36 * s, 0.05),
    new THREE.Vector3(side * 0.32 * s, 0.72 * s, 0.24),
    new THREE.Vector3(side * 0.42 * s, 0.98 * s, 0.52),
  ];
  const curve = new THREE.CatmullRomCurve3(pts);
  const segs = 14;
  const radial = 10;

  // Build tapered horn mesh manually by sampling Tube radius cleanly
  const tubeGeo = new THREE.TubeGeometry(curve, segs, 0.16, radial, false);
  const pos = tubeGeo.attributes.position as THREE.BufferAttribute;
  const ringVerts = radial + 1;
  const cPts = curve.getPoints(segs);
  const tmp = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const taper = Math.pow(1 - t * 0.86, 0.85);
    const ridge = 1 + Math.sin(t * Math.PI * 10) * 0.08;
    const center = cPts[i]!;
    for (let j = 0; j < ringVerts; j++) {
      const idx = i * ringVerts + j;
      tmp.fromBufferAttribute(pos, idx).sub(center).multiplyScalar(taper * ridge).add(center);
      pos.setXYZ(idx, tmp.x, tmp.y, tmp.z);
    }
  }
  tubeGeo.computeVertexNormals();
  track.geos.push(tubeGeo);

  const hornMesh = new THREE.Mesh(tubeGeo, matBase);
  hornMesh.castShadow = true;
  g.add(hornMesh);

  // Add subtle lighter ridge collar bands near base
  const ringGeo = new THREE.TorusGeometry(0.145, 0.022, 6, 12);
  track.geos.push(ringGeo);
  for (let k = 0; k < 3; k++) {
    const tt = 0.14 + k * 0.18;
    const cp = curve.getPointAt(tt);
    const tg = curve.getTangentAt(tt);
    const r = new THREE.Mesh(ringGeo, matRidge);
    r.position.copy(cp);
    r.scale.setScalar(1 - tt * 0.55);
    r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tg);
    g.add(r);
  }
  return g;
}

/**
 * Full articulated scalloped dragon wing with leading arm bone, thumb claw,
 * radiating curved finger struts, and translucent shaded membrane.
 */
function buildDragonWing(
  side: -1 | 1,
  spec: CharacterSpec,
  boneMat: THREE.Material,
  membraneMat: THREE.Material,
  track: { geos: THREE.BufferGeometry[] },
): { shoulderPivot: THREE.Group; outerPivot: THREE.Group; tipMarker: THREE.Object3D } {
  const shoulderPivot = new THREE.Group();
  const outerPivot = new THREE.Group();
  outerPivot.position.set(side * 1.15, 0.62, 0.18);
  shoulderPivot.add(outerPivot);

  // Inner upper wing arm from shoulder to elbow/apex
  const innerCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(side * 0.62, 0.42, 0.06),
    new THREE.Vector3(side * 1.18, 0.66, 0.18),
  ]);
  const innerArmGeo = new THREE.TubeGeometry(innerCurve, 10, 0.105, 8, false);
  track.geos.push(innerArmGeo);
  const innerArm = new THREE.Mesh(innerArmGeo, boneMat);
  innerArm.castShadow = true;
  shoulderPivot.add(innerArm);

  // Cute chunky thumb knob/claw at the wing apex
  const thumbGeo = new THREE.SphereGeometry(0.115, 10, 8);
  track.geos.push(thumbGeo);
  const thumb = new THREE.Mesh(thumbGeo, boneMat);
  thumb.position.set(side * 0.02, 0.08, -0.06);
  thumb.scale.set(0.9, 1.35, 0.9);
  outerPivot.add(thumb);

  // Outer sweeping finger struts (wide, dramatic, heroic silhouette!)
  const fingers = [
    new THREE.Vector3(side * 2.05, 0.65, 0.35), // top leading tip
    new THREE.Vector3(side * 1.95, -0.58, 0.56), // upper-mid tip
    new THREE.Vector3(side * 1.18, -1.25, 0.52), // mid tip
    new THREE.Vector3(side * 0.32, -1.42, 0.36), // inner trailing tip
  ];

  const apex = new THREE.Vector3(0, 0, 0);
  const shoulderAnchor = new THREE.Vector3(-side * 1.15, -0.62, -0.18);

  // Build scalloped outer membrane panels between adjacent finger struts
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vIdx = 0;

  const addScallopedBay = (
    p0: THREE.Vector3, // root (apex or shoulder)
    pA: THREE.Vector3, // finger A tip
    pB: THREE.Vector3, // finger B tip
    scallopDepth: number,
    uStart: number,
    uEnd: number,
  ) => {
    const segsU = 8;
    const segsV = 5;
    const baseIdx = vIdx;
    for (let iv = 0; iv <= segsV; iv++) {
      const vt = iv / segsV; // 0 = root, 1 = trailing edge
      for (let iu = 0; iu <= segsU; iu++) {
        const ut = iu / segsU;
        // Concave scallop bite between pA and pB
        const arch = Math.sin(ut * Math.PI) * scallopDepth;
        const edgeX = THREE.MathUtils.lerp(pA.x, pB.x, ut);
        const edgeY = THREE.MathUtils.lerp(pA.y, pB.y, ut) + arch * 0.52;
        const edgeZ = THREE.MathUtils.lerp(pA.z, pB.z, ut) - arch * 0.14;

        const px = THREE.MathUtils.lerp(p0.x, edgeX, vt);
        const py = THREE.MathUtils.lerp(p0.y, edgeY, vt);
        const pz = THREE.MathUtils.lerp(p0.z, edgeZ, vt) + Math.sin(vt * Math.PI) * 0.06;

        positions.push(px, py, pz);
        uvs.push(THREE.MathUtils.lerp(uStart, uEnd, ut), 1 - vt);
        vIdx++;
      }
    }
    const row = segsU + 1;
    for (let iv = 0; iv < segsV; iv++) {
      for (let iu = 0; iu < segsU; iu++) {
        const a = baseIdx + iv * row + iu;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
  };

  for (let i = 0; i < fingers.length; i++) {
    const tip = fingers[i]!;
    const mid = tip.clone().multiplyScalar(0.55);
    mid.y += i === 0 ? 0.25 : 0.1;
    const fCurve = new THREE.CatmullRomCurve3([apex, mid, tip]);
    const fGeo = new THREE.TubeGeometry(fCurve, 8, i === 0 ? 0.075 : 0.048, 6, false);
    track.geos.push(fGeo);
    const fMesh = new THREE.Mesh(fGeo, boneMat);
    fMesh.castShadow = true;
    outerPivot.add(fMesh);

    if (i < fingers.length - 1) {
      addScallopedBay(apex, tip, fingers[i + 1]!, 0.42, i / 4, (i + 1) / 4);
    }
  }
  // Inner membrane bay attaching cleanly back to torso/shoulder!
  addScallopedBay(
    apex,
    fingers[fingers.length - 1]!,
    new THREE.Vector3(shoulderAnchor.x, shoulderAnchor.y - 0.85, shoulderAnchor.z + 0.05),
    0.34,
    0.72,
    1.0,
  );

  const memGeo = new THREE.BufferGeometry();
  memGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  memGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  memGeo.setIndex(indices);
  memGeo.computeVertexNormals();
  track.geos.push(memGeo);
  const memMesh = new THREE.Mesh(memGeo, membraneMat);
  memMesh.castShadow = true;
  outerPivot.add(memMesh);

  const tipMarker = new THREE.Object3D();
  tipMarker.position.copy(fingers[0]!);
  outerPivot.add(tipMarker);

  return { shoulderPivot, outerPivot, tipMarker };
}

/**
 * Signature detailed streetwear canvas sneaker (white toe cap, flat sole, dark
 * tread, colored upper, 3 crisp white laces, optional B2 white tongue patch).
 */
function buildSneaker(
  spec: CharacterSpec,
  mats: {
    upper: THREE.Material;
    accent: THREE.Material;
    white: THREE.Material;
    soleBottom: THREE.Material;
  },
  track: { geos: THREE.BufferGeometry[] },
): THREE.Group {
  const shoe = new THREE.Group();

  // Flat white rubber midsole
  const soleGeo = new THREE.BoxGeometry(0.46, 0.12, 0.78);
  track.geos.push(soleGeo);
  const sole = new THREE.Mesh(soleGeo, mats.white);
  sole.position.set(0, 0.06, -0.06);
  shoe.add(sole);

  // Dark bottom outsole tread
  const treadGeo = new THREE.BoxGeometry(0.47, 0.045, 0.8);
  track.geos.push(treadGeo);
  const tread = new THREE.Mesh(treadGeo, mats.soleBottom);
  tread.position.set(0, 0.015, -0.06);
  shoe.add(tread);

  // Main colored sneaker upper
  const upperGeo = new THREE.BoxGeometry(0.42, 0.28, 0.56);
  track.geos.push(upperGeo);
  const upper = new THREE.Mesh(upperGeo, mats.upper);
  upper.position.set(0, 0.24, 0.04);
  upper.castShadow = true;
  shoe.add(upper);

  // Side heel/panel accent (super prominent on B2 dark-brown + red sneakers!)
  const heelGeo = new THREE.BoxGeometry(0.44, 0.22, 0.24);
  track.geos.push(heelGeo);
  const heel = new THREE.Mesh(heelGeo, mats.accent);
  heel.position.set(0, 0.21, 0.21);
  shoe.add(heel);

  // Rounded crisp white rubber toe cap
  const toeGeo = new THREE.SphereGeometry(0.225, 12, 10);
  track.geos.push(toeGeo);
  const toe = new THREE.Mesh(toeGeo, mats.white);
  toe.scale.set(1.02, 0.68, 1.05);
  toe.position.set(0, 0.17, -0.28);
  shoe.add(toe);

  // Tongue rising slightly above laces
  const tongueGeo = new THREE.BoxGeometry(0.28, 0.18, 0.09);
  track.geos.push(tongueGeo);
  const tongue = new THREE.Mesh(tongueGeo, mats.upper);
  tongue.position.set(0, 0.36, -0.06);
  tongue.rotation.x = -0.35;
  shoe.add(tongue);

  if (spec.shoeTonguePatch) {
    const patchGeo = new THREE.BoxGeometry(0.14, 0.08, 0.03);
    track.geos.push(patchGeo);
    const patch = new THREE.Mesh(patchGeo, mats.white);
    patch.position.set(0, 0.4, -0.105);
    patch.rotation.x = -0.35;
    shoe.add(patch);
  }

  // 3 crisp white laces across the instep
  const laceGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.32, 6);
  laceGeo.rotateZ(Math.PI / 2);
  track.geos.push(laceGeo);
  for (let i = 0; i < 3; i++) {
    const lace = new THREE.Mesh(laceGeo, mats.white);
    lace.position.set(0, 0.275 + i * 0.048, -0.18 + i * 0.055);
    shoe.add(lace);
  }

  return shoe;
}

const FLY_ATLASES: Partial<Record<Stufe, GifAtlasConfig>> = {
  A1: A1_FLY_ATLAS,
  A2: A2_FLY_ATLAS,
  B1: B1_FLY_ATLAS,
  B2: B2_FLY_ATLAS,
};

export function createDragonModel3D(
  stufe: Stufe,
  maxAniso = 4,
): DragonRig3D {
  const flyAtlas = FLY_ATLASES[stufe];
  if (flyAtlas) {
    return createGifAtlasDragon3D(stufe, flyAtlas, maxAniso);
  }
  const sheetUrl = TURNAROUND_SHEETS[stufe];
  if (sheetUrl) {
    return createTurnaroundDragon3D(stufe, sheetUrl, maxAniso);
  }
  const spec = SPECS[stufe];
  const track = {
    geos: [] as THREE.BufferGeometry[],
    mats: [] as THREE.Material[],
    texs: [] as THREE.Texture[],
  };
  const regGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    track.geos.push(g);
    return g;
  };
  const regMat = <T extends THREE.Material>(m: T): T => {
    track.mats.push(m);
    return m;
  };

  // --- PBR Material Palette (distinct roughness/metalness per material!) ---
  const scaleTex = createScalePatternTexture(stufe, spec, maxAniso);
  const bellyTex = createBellyPlatesTexture(spec.scaleLight, maxAniso);
  const eyeTex = createEyeTexture(spec, maxAniso);
  const wingTex = createWingMembraneTexture(spec, maxAniso);

  const skinMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: scaleTex,
      roughness: 0.46,
      metalness: 0.04,
    }),
  );
  const scaleDarkMat = regMat(
    new THREE.MeshStandardMaterial({
      color: spec.scaleDark,
      roughness: 0.5,
      metalness: 0.05,
    }),
  );
  const crestMat = regMat(
    new THREE.MeshStandardMaterial({
      color: spec.crestColor,
      roughness: 0.42,
      metalness: 0.06,
    }),
  );
  const bellyMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: bellyTex,
      roughness: 0.52,
      metalness: 0.02,
    }),
  );
  const hornBaseMat = regMat(
    new THREE.MeshStandardMaterial({
      color: spec.hornBase,
      roughness: 0.36,
      metalness: 0.14,
    }),
  );
  const hornRidgeMat = regMat(
    new THREE.MeshStandardMaterial({
      color: spec.hornTip,
      roughness: 0.32,
      metalness: 0.16,
    }),
  );
  const wingBoneMat = regMat(
    new THREE.MeshStandardMaterial({
      color: spec.wingBone,
      roughness: 0.42,
      metalness: 0.08,
    }),
  );
  const wingMembraneMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wingTex,
      emissive: spec.wingEmissive,
      emissiveIntensity: spec.wingEmissiveInt,
      roughness: 0.52,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
  );
  const hoodieMat = regMat(
    new THREE.MeshStandardMaterial({
      color: spec.hoodieColor,
      roughness: 0.88, // soft matte cotton fleece
      metalness: 0.02,
    }),
  );
  const hoodieInnerMat = regMat(
    new THREE.MeshStandardMaterial({
      color: spec.hoodieInner,
      roughness: 0.85,
      metalness: 0.02,
    }),
  );
  const hoodieTrimMat = regMat(
    new THREE.MeshStandardMaterial({
      color: spec.hoodieTrim,
      roughness: 0.45,
      metalness: spec.hasDrawstrings ? 0.15 : 0.05,
    }),
  );
  const whiteMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xf7f9fc,
      roughness: 0.72,
      metalness: 0.02,
    }),
  );
  const pantsMat = regMat(
    new THREE.MeshStandardMaterial({
      color: spec.pantsColor,
      roughness: 0.9,
      metalness: 0.02,
    }),
  );
  const pantsAccentMat = regMat(
    new THREE.MeshStandardMaterial({
      color: spec.pantsAccent,
      roughness: 0.82,
      metalness: 0.04,
    }),
  );
  const shoeUpperMat = regMat(
    new THREE.MeshStandardMaterial({
      color: spec.shoeUpper,
      roughness: 0.62,
      metalness: 0.04,
    }),
  );
  const shoeAccentMat = regMat(
    new THREE.MeshStandardMaterial({
      color: spec.shoeAccent,
      roughness: 0.58,
      metalness: 0.04,
    }),
  );
  const soleBottomMat = regMat(
    new THREE.MeshStandardMaterial({
      color: spec.shoeSoleBottom,
      roughness: 0.92,
      metalness: 0.02,
    }),
  );
  const metalMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xdce4ee,
      roughness: 0.18,
      metalness: 0.94,
    }),
  );
  const goldMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xdfb252,
      roughness: 0.24,
      metalness: 0.88,
    }),
  );
  const eyeMat = regMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: eyeTex,
      roughness: 0.08,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    }),
  );
  const browMat = regMat(
    new THREE.MeshStandardMaterial({
      color: spec.browColor,
      roughness: 0.55,
      metalness: 0.05,
    }),
  );

  // Subtle rim highlight shell for A2 white dragon on snow? Darkened outline is not
  // needed when hoodie/jeans/wings/horns have rich contrast & Studio env map!

  // --- Root & Articulated Hierarchy ---
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const torsoGroup = new THREE.Group();
  bodyPivot.add(torsoGroup);

  // 1. Torso / Hoodie Core (faces -Z)
  const chestGeo = regGeo(new THREE.CylinderGeometry(0.84, 0.92, 1.56, 16));
  const chestMesh = new THREE.Mesh(chestGeo, hoodieMat);
  chestMesh.position.set(0, 0.12, 0);
  chestMesh.scale.set(1.06, 1.0, 0.84);
  chestMesh.castShadow = true;
  torsoGroup.add(chestMesh);

  // Front open hoodie lapels (left & right curving slightly apart to reveal tee/belly!)
  for (const side of [-1, 1] as const) {
    const lapelGeo = regGeo(new THREE.BoxGeometry(0.36, 1.48, 0.34));
    const lapel = new THREE.Mesh(lapelGeo, hoodieMat);
    lapel.position.set(side * 0.52, 0.12, -0.58);
    lapel.rotation.y = side * -0.18;
    lapel.castShadow = true;
    torsoGroup.add(lapel);

    // Bright zipper/trim line running down inside lapel edge
    const trimGeo = regGeo(new THREE.BoxGeometry(0.055, 1.44, 0.08));
    const trim = new THREE.Mesh(trimGeo, hoodieTrimMat);
    trim.position.set(side * 0.33, 0.12, -0.71);
    torsoGroup.add(trim);

    // Front angled hoodie pocket
    const pktGeo = regGeo(new THREE.BoxGeometry(0.46, 0.42, 0.14));
    const pkt = new THREE.Mesh(pktGeo, hoodieInnerMat);
    pkt.position.set(side * 0.5, -0.25, -0.72);
    pkt.rotation.z = side * 0.14;
    torsoGroup.add(pkt);
  }

  // Center visible front torso (white tee on A1/A2/B1, bare orange belly plates on B2!)
  const frontTorsoGeo = regGeo(new THREE.CylinderGeometry(0.58, 0.64, 1.48, 14, 1, false, -0.95, 1.9));
  const frontTorso = new THREE.Mesh(
    frontTorsoGeo,
    spec.hasWhiteTee ? whiteMat : bellyMat,
  );
  frontTorso.position.set(0, 0.1, -0.18);
  frontTorso.rotation.y = Math.PI; // face -Z
  frontTorso.scale.set(1.0, 1.0, 0.96);
  torsoGroup.add(frontTorso);

  // Ribbed bottom hoodie hem
  const hemGeo = regGeo(new THREE.TorusGeometry(0.84, 0.12, 8, 22));
  hemGeo.rotateX(Math.PI / 2);
  const hem = new THREE.Mesh(hemGeo, hoodieInnerMat);
  hem.position.set(0, -0.62, 0);
  hem.scale.set(1.08, 0.9, 1.0);
  torsoGroup.add(hem);

  // Thick folded Hood behind neck (exact 3-view turnaround BACK cowl + center seam!)
  const hoodGeo = regGeo(new THREE.TorusGeometry(0.68, 0.27, 10, 18, Math.PI * 1.45));
  const hood = new THREE.Mesh(hoodGeo, hoodieMat);
  hood.position.set(0, 0.9, 0.16);
  hood.rotation.x = Math.PI * 0.56;
  hood.rotation.z = Math.PI * 0.78;
  hood.castShadow = true;
  torsoGroup.add(hood);

  // Inner colored hood lining rim (signature bright RED peeking on B2 black hoodie!)
  const hoodLiningGeo = regGeo(new THREE.TorusGeometry(0.62, 0.16, 8, 16, Math.PI * 1.35));
  const hoodLining = new THREE.Mesh(hoodLiningGeo, hoodieInnerMat);
  hoodLining.position.set(0, 0.94, 0.04);
  hoodLining.rotation.x = Math.PI * 0.56;
  hoodLining.rotation.z = Math.PI * 0.82;
  torsoGroup.add(hoodLining);

  // Rounded-triangle back hood cowl resting cleanly down the upper back
  const cowlShape = new THREE.Shape();
  cowlShape.moveTo(-0.76, 0.28);
  cowlShape.quadraticCurveTo(-0.82, -0.18, -0.24, -0.44);
  cowlShape.quadraticCurveTo(0, -0.52, 0.24, -0.44);
  cowlShape.quadraticCurveTo(0.82, -0.18, 0.76, 0.28);
  cowlShape.quadraticCurveTo(0.32, 0.44, 0, 0.42);
  cowlShape.quadraticCurveTo(-0.32, 0.44, -0.76, 0.28);
  const cowlGeo = regGeo(
    new THREE.ExtrudeGeometry(cowlShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.1,
      bevelSize: 0.08,
      bevelSegments: 3,
      curveSegments: 10,
    }),
  );
  cowlGeo.center();
  const cowlMesh = new THREE.Mesh(cowlGeo, hoodieMat);
  cowlMesh.position.set(0, 0.58, 0.72);
  cowlMesh.rotation.x = -0.18;
  cowlMesh.castShadow = true;
  torsoGroup.add(cowlMesh);

  // Vertical center hood seam ridge (prominent detail in BACK turnaround view!)
  const seamGeo = regGeo(new THREE.BoxGeometry(0.045, 0.78, 0.12));
  const seam = new THREE.Mesh(seamGeo, hoodieInnerMat);
  seam.position.set(0, 0.62, 0.9);
  seam.rotation.x = -0.18;
  torsoGroup.add(seam);

  // Bottom shadow lip under hood fold
  const hoodLipGeo = regGeo(new THREE.TorusGeometry(0.56, 0.075, 6, 16, Math.PI));
  const hoodLip = new THREE.Mesh(hoodLipGeo, hoodieInnerMat);
  hoodLip.position.set(0, 0.24, 0.68);
  hoodLip.rotation.z = Math.PI;
  hoodLip.rotation.x = -0.2;
  torsoGroup.add(hoodLip);

  // A1 Signature White Hoodie Drawstrings + Silver Aglet Tips
  if (spec.hasDrawstrings) {
    for (const side of [-1, 1] as const) {
      const dsCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.24, 0.78, -0.68),
        new THREE.Vector3(side * 0.28, 0.35, -0.78),
        new THREE.Vector3(side * 0.3, -0.14, -0.76),
      ]);
      const dsGeo = regGeo(new THREE.TubeGeometry(dsCurve, 8, 0.036, 6, false));
      torsoGroup.add(new THREE.Mesh(dsGeo, whiteMat));
      const agletGeo = regGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.11, 8));
      const aglet = new THREE.Mesh(agletGeo, metalMat);
      aglet.position.set(side * 0.3, -0.18, -0.76);
      torsoGroup.add(aglet);
    }
    // Cute silver zipper pull tab at bottom of front zipper!
    const zipTabGeo = regGeo(new THREE.BoxGeometry(0.075, 0.16, 0.045));
    const zipTab = new THREE.Mesh(zipTabGeo, metalMat);
    zipTab.position.set(-0.33, -0.66, -0.75);
    zipTab.rotation.z = 0.12;
    torsoGroup.add(zipTab);
  }

  // B1 Signature Round Gold-Rimmed Pendant Medallion
  if (spec.hasMedallion) {
    const cordCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.28, 0.86, -0.64),
      new THREE.Vector3(0, 0.36, -0.79),
      new THREE.Vector3(0.28, 0.86, -0.64),
    ]);
    const cordGeo = regGeo(new THREE.TubeGeometry(cordCurve, 12, 0.022, 6, false));
    const cordMat = regMat(new THREE.MeshStandardMaterial({ color: 0x5c3c22, roughness: 0.85 }));
    torsoGroup.add(new THREE.Mesh(cordGeo, cordMat));

    const rimGeo = regGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.055, 16));
    rimGeo.rotateX(Math.PI / 2);
    const rim = new THREE.Mesh(rimGeo, goldMat);
    rim.position.set(0, 0.26, -0.8);
    torsoGroup.add(rim);

    const gemGeo = regGeo(new THREE.CylinderGeometry(0.125, 0.125, 0.068, 16));
    gemGeo.rotateX(Math.PI / 2);
    const gem = new THREE.Mesh(gemGeo, whiteMat);
    gem.position.set(0, 0.26, -0.8);
    torsoGroup.add(gem);
  }

  // B2 Signature Silver Snap Buttons on Black Hoodie
  if (spec.hasSilverSnaps) {
    const snapGeo = regGeo(new THREE.SphereGeometry(0.055, 8, 8));
    for (const side of [-1, 1] as const) {
      for (const y of [0.62, -0.25]) {
        const snap = new THREE.Mesh(snapGeo, metalMat);
        snap.position.set(side * 0.35, y, -0.74);
        torsoGroup.add(snap);
      }
    }
  }

  // B1 Signature Brown Leather Backpack (STUNNING from behind-the-dragon flight camera!)
  if (spec.hasBackpack) {
    const leatherMat = regMat(
      new THREE.MeshStandardMaterial({ color: 0x624029, roughness: 0.68, metalness: 0.06 }),
    );
    const leatherDarkMat = regMat(
      new THREE.MeshStandardMaterial({ color: 0x3b2415, roughness: 0.72, metalness: 0.08 }),
    );
    const packGroup = new THREE.Group();
    packGroup.position.set(0, 0.16, 0.94);

    const packBodyGeo = regGeo(new THREE.BoxGeometry(1.18, 1.38, 0.56));
    const packBody = new THREE.Mesh(packBodyGeo, leatherMat);
    packBody.castShadow = true;
    packGroup.add(packBody);

    const packTopGeo = regGeo(new THREE.BoxGeometry(1.24, 0.42, 0.62));
    const packTop = new THREE.Mesh(packTopGeo, leatherDarkMat);
    packTop.position.set(0, 0.56, 0.04);
    packGroup.add(packTop);

    const frontPktGeo = regGeo(new THREE.BoxGeometry(0.88, 0.52, 0.22));
    const frontPkt = new THREE.Mesh(frontPktGeo, leatherDarkMat);
    frontPkt.position.set(0, -0.28, 0.32);
    packGroup.add(frontPkt);

    // Brass buckle clasps on backpack
    const buckleGeo = regGeo(new THREE.BoxGeometry(0.14, 0.14, 0.06));
    for (const sx of [-0.32, 0.32]) {
      const b = new THREE.Mesh(buckleGeo, goldMat);
      b.position.set(sx, 0.34, 0.36);
      packGroup.add(b);
    }
    torsoGroup.add(packGroup);

    // Thick brown shoulder straps wrapping cleanly over both hoodie shoulders!
    for (const side of [-1, 1] as const) {
      const strapCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.44, 0.78, 0.72),
        new THREE.Vector3(side * 0.58, 0.96, 0.05),
        new THREE.Vector3(side * 0.56, 0.35, -0.66),
        new THREE.Vector3(side * 0.62, -0.35, 0.68),
      ]);
      const strapGeo = regGeo(new THREE.TubeGeometry(strapCurve, 12, 0.095, 6, false));
      torsoGroup.add(new THREE.Mesh(strapGeo, leatherMat));
    }
  }

  // 2. Arms / Rolled Hoodie Sleeves + Dragon Hands
  const armPivots: THREE.Group[] = [];
  for (const side of [-1, 1] as const) {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.88, 0.62, -0.05);
    torsoGroup.add(armPivot);
    armPivots.push(armPivot);

    const sleeveGeo = regGeo(new THREE.CapsuleGeometry(0.28, 0.68, 6, 12));
    const sleeve = new THREE.Mesh(sleeveGeo, hoodieMat);
    sleeve.position.set(side * 0.1, -0.36, -0.06);
    sleeve.rotation.z = side * 0.25;
    sleeve.castShadow = true;
    armPivot.add(sleeve);

    // Rolled ribbed cuff
    const cuffGeo = regGeo(new THREE.TorusGeometry(0.27, 0.08, 6, 14));
    cuffGeo.rotateX(Math.PI / 2);
    const cuff = new THREE.Mesh(cuffGeo, hoodieInnerMat);
    cuff.position.set(side * 0.22, -0.76, -0.14);
    armPivot.add(cuff);

    // Open cute 4-finger chibi dragon hand peeking out of rolled cuff (exact 3-view art!)
    const palmGeo = regGeo(new THREE.SphereGeometry(0.19, 10, 10));
    const palm = new THREE.Mesh(palmGeo, skinMat);
    palm.position.set(side * 0.24, -0.92, -0.18);
    palm.scale.set(0.95, 1.05, 0.78);
    armPivot.add(palm);

    const fingerGeo = regGeo(new THREE.CapsuleGeometry(0.048, 0.14, 4, 6));
    for (let fIdx = 0; fIdx < 3; fIdx++) {
      const f = new THREE.Mesh(fingerGeo, skinMat);
      f.position.set(side * (0.29 - fIdx * 0.03), -1.1, -0.25 + fIdx * 0.085);
      f.rotation.z = side * 0.14;
      armPivot.add(f);
    }
    const thumb = new THREE.Mesh(fingerGeo, skinMat);
    thumb.position.set(side * 0.16, -0.98, -0.32);
    thumb.rotation.x = 0.58;
    thumb.rotation.z = -side * 0.42;
    thumb.scale.setScalar(0.85);
    armPivot.add(thumb);
  }

  // 3. Pants / Shorts / Jeans + Legs + Signature Sneakers!
  const hipGroup = new THREE.Group();
  hipGroup.position.set(0, -0.68, 0);
  bodyPivot.add(hipGroup);

  const pelvisGeo = regGeo(new THREE.CylinderGeometry(0.82, 0.78, 0.52, 16));
  const pelvis = new THREE.Mesh(pelvisGeo, pantsMat);
  pelvis.scale.set(1.06, 1.0, 0.82);
  pelvis.castShadow = true;
  hipGroup.add(pelvis);

  // B2 Signature Dual Silver Wallet Chains draped on the right hip/thigh pocket!
  if (spec.hasWalletChain) {
    for (const [sag, offset] of [
      [0.44, 0.02],
      [0.72, 0.08],
    ] as const) {
      const chCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.46, 0.14, -0.62),
        new THREE.Vector3(0.78 + offset, 0.14 - sag, -0.52),
        new THREE.Vector3(0.92, -0.12, 0.08),
      ]);
      const chGeo = regGeo(new THREE.TubeGeometry(chCurve, 14, 0.03, 6, false));
      const ch = new THREE.Mesh(chGeo, metalMat);
      hipGroup.add(ch);
    }
  }

  const legPivots: THREE.Group[] = [];
  for (const side of [-1, 1] as const) {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.44, -0.16, 0);
    hipGroup.add(legPivot);
    legPivots.push(legPivot);

    const isShorts = spec.pantsKind === 'shorts';
    const pantLen = isShorts ? 0.58 : 1.08;
    const thighGeo = regGeo(new THREE.CylinderGeometry(0.37, isShorts ? 0.4 : 0.34, pantLen, 14));
    const thigh = new THREE.Mesh(thighGeo, pantsMat);
    thigh.position.set(0, -pantLen * 0.5, 0);
    thigh.castShadow = true;
    legPivot.add(thigh);

    // Side cargo flap pockets with top flap seam & pleat (exact SIDE & BACK view detail!)
    if (spec.pantsKind === 'shorts' || spec.pantsKind === 'cargo_pants') {
      const cargoGeo = regGeo(new THREE.BoxGeometry(0.14, 0.36, 0.38));
      const cargo = new THREE.Mesh(cargoGeo, pantsAccentMat);
      cargo.position.set(side * 0.38, -0.34, 0.02);
      legPivot.add(cargo);

      const flapGeo = regGeo(new THREE.BoxGeometry(0.165, 0.11, 0.4));
      const flap = new THREE.Mesh(flapGeo, pantsMat);
      flap.position.set(side * 0.385, -0.19, 0.02);
      legPivot.add(flap);

      const pleatGeo = regGeo(new THREE.BoxGeometry(0.16, 0.24, 0.04));
      const pleat = new THREE.Mesh(pleatGeo, pantsMat);
      pleat.position.set(side * 0.39, -0.37, 0.02);
      legPivot.add(pleat);
    }

    // Thick lighter blue-grey rolled cuffs on A2 denim jeans!
    if (spec.pantsKind === 'cuffed_jeans') {
      const cuffGeo = regGeo(new THREE.TorusGeometry(0.32, 0.095, 8, 16));
      cuffGeo.rotateX(Math.PI / 2);
      const cuff = new THREE.Mesh(cuffGeo, pantsAccentMat);
      cuff.position.set(0, -1.04, 0);
      legPivot.add(cuff);
    }

    // Visible bare dragon shins on A1 cargo shorts!
    if (isShorts) {
      const shinGeo = regGeo(new THREE.CylinderGeometry(0.24, 0.21, 0.54, 12));
      const shin = new THREE.Mesh(shinGeo, skinMat);
      shin.position.set(0, -0.82, 0);
      legPivot.add(shin);

      // Tiny white sock rim peeking above sneaker
      const sockGeo = regGeo(new THREE.CylinderGeometry(0.225, 0.225, 0.1, 12));
      const sock = new THREE.Mesh(sockGeo, whiteMat);
      sock.position.set(0, -1.06, 0);
      legPivot.add(sock);
    }

    // Signature Low-Top Canvas Sneakers
    const sneaker = buildSneaker(
      spec,
      {
        upper: shoeUpperMat,
        accent: shoeAccentMat,
        white: whiteMat,
        soleBottom: soleBottomMat,
      },
      track,
    );
    sneaker.position.set(0, -1.44, 0);
    legPivot.add(sneaker);
  }

  // 4. Neck + Huge Expressive Chibi Dragon Head!
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.15, -0.08);
  bodyPivot.add(headPivot);

  // Neck base with cream/pale front throat patch
  const neckGeo = regGeo(new THREE.CylinderGeometry(0.46, 0.56, 0.65, 14));
  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.position.set(0, -0.08, 0.04);
  headPivot.add(neck);
  const throatGeo = regGeo(new THREE.CylinderGeometry(0.32, 0.36, 0.58, 12, 1, false, -0.8, 1.6));
  const throat = new THREE.Mesh(throatGeo, bellyMat);
  throat.position.set(0, -0.08, -0.14);
  throat.rotation.y = Math.PI;
  headPivot.add(throat);

  // Main rounded skull
  const skullGeo = regGeo(new THREE.SphereGeometry(1.06, 22, 18));
  const skull = new THREE.Mesh(skullGeo, skinMat);
  skull.position.set(0, 0.92, -0.06);
  skull.scale.set(1.08, 0.96, 1.02);
  skull.castShadow = true;
  headPivot.add(skull);

  // Cute forward dragon snout
  const snoutGeo = regGeo(new THREE.SphereGeometry(0.68, 18, 14));
  const snout = new THREE.Mesh(snoutGeo, skinMat);
  snout.position.set(0, 0.66, -0.82);
  snout.scale.set(1.06, 0.72, 0.88);
  snout.castShadow = true;
  headPivot.add(snout);

  // Pale jaw / lower chin matching character art
  const jawGeo = regGeo(new THREE.SphereGeometry(0.62, 16, 12));
  const jaw = new THREE.Mesh(jawGeo, bellyMat);
  jaw.position.set(0, 0.45, -0.78);
  jaw.scale.set(1.08, 0.44, 0.85);
  headPivot.add(jaw);

  // Subtle rosy blush ovals on A1 cheeks
  if (spec.cheekBlush) {
    const blushMat = regMat(
      new THREE.MeshBasicMaterial({
        color: spec.cheekBlush,
        transparent: true,
        opacity: 0.42,
      }),
    );
    const blushGeo = regGeo(new THREE.SphereGeometry(0.24, 10, 8));
    for (const side of [-1, 1] as const) {
      const b = new THREE.Mesh(blushGeo, blushMat);
      b.position.set(side * 0.78, 0.56, -0.72);
      b.scale.set(1.0, 0.55, 0.4);
      headPivot.add(b);
    }
  }

  // Tiny nostrils
  const nostrilGeo = regGeo(new THREE.SphereGeometry(0.048, 8, 8));
  for (const side of [-1, 1] as const) {
    const n = new THREE.Mesh(nostrilGeo, scaleDarkMat);
    n.position.set(side * 0.16, 0.81, -1.36);
    headPivot.add(n);
  }

  // Mouth (exact personality match: A1 happy open w/ red tongue & fangs, A2/B1 smile, B2 smirk!)
  if (spec.mouthKind === 'open_happy') {
    const mDarkGeo = regGeo(new THREE.SphereGeometry(0.32, 12, 10));
    const mDarkMat = regMat(new THREE.MeshBasicMaterial({ color: 0x451214 }));
    const mDark = new THREE.Mesh(mDarkGeo, mDarkMat);
    mDark.position.set(0, 0.49, -1.24);
    mDark.scale.set(1.32, 0.65, 0.52);
    headPivot.add(mDark);

    const tongueGeo = regGeo(new THREE.SphereGeometry(0.22, 10, 8));
    const tongueMat = regMat(new THREE.MeshStandardMaterial({ color: 0xeb524c, roughness: 0.45 }));
    const tongue = new THREE.Mesh(tongueGeo, tongueMat);
    tongue.position.set(0, 0.42, -1.28);
    tongue.scale.set(1.2, 0.42, 0.6);
    headPivot.add(tongue);

    const fangGeo = regGeo(new THREE.ConeGeometry(0.04, 0.11, 6));
    fangGeo.rotateX(Math.PI);
    for (const side of [-1, 1] as const) {
      const fang = new THREE.Mesh(fangGeo, whiteMat);
      fang.position.set(side * 0.24, 0.61, -1.35);
      headPivot.add(fang);
    }
  } else {
    const smilePts =
      spec.mouthKind === 'smirk'
        ? [
            new THREE.Vector3(-0.34, 0.52, -1.24),
            new THREE.Vector3(0.02, 0.49, -1.35),
            new THREE.Vector3(0.36, 0.59, -1.22),
          ]
        : [
            new THREE.Vector3(-0.36, 0.56, -1.22),
            new THREE.Vector3(0, 0.46, -1.36),
            new THREE.Vector3(0.36, 0.56, -1.22),
          ];
    const smileCurve = new THREE.CatmullRomCurve3(smilePts);
    const smileGeo = regGeo(new THREE.TubeGeometry(smileCurve, 10, 0.024, 6, false));
    headPivot.add(new THREE.Mesh(smileGeo, browMat));
  }

  // Huge glossy Pixar/Anime Dragon Eyes + Expressive Eyebrows
  const eyeGeo = regGeo(new THREE.SphereGeometry(0.36, 16, 14));
  const lashGeo = regGeo(new THREE.TorusGeometry(0.365, 0.036, 6, 14, Math.PI * 0.85));
  const browGeo = regGeo(new THREE.CapsuleGeometry(0.052, 0.34, 4, 8));
  browGeo.rotateZ(Math.PI / 2);

  const eyeMeshes: THREE.Mesh[] = [];
  for (const side of [-1, 1] as const) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side * 0.5, 1.02, -0.84);
    eye.scale.set(0.95, 1.08, 0.72);
    // Rotate sphere UV front toward -Z
    eye.rotation.y = Math.PI * 0.5 + side * -0.18;
    headPivot.add(eye);
    eyeMeshes.push(eye);

    // Upper dark lash arc
    const lash = new THREE.Mesh(lashGeo, browMat);
    lash.position.set(side * 0.5, 1.04, -0.88);
    lash.rotation.z = Math.PI * 0.08 + side * (spec.browAngle * -0.35);
    lash.rotation.y = Math.PI + side * -0.22;
    headPivot.add(lash);

    // Expressive eyebrow (happy arch on A1/A2, fierce angled V on B2!)
    const brow = new THREE.Mesh(browGeo, browMat);
    brow.position.set(side * 0.5, 1.44, -0.96);
    brow.rotation.z = -side * spec.browAngle;
    headPivot.add(brow);
  }

  // Curved Segmented Golden-Tan Horns
  for (const side of [-1, 1] as const) {
    const horn = buildCurvedHorn(side, spec, hornBaseMat, hornRidgeMat, track);
    horn.position.set(side * 0.56, 1.66, 0.14);
    headPivot.add(horn);
  }

  // Sweeping Mohawk Crown Tufts + Vertical Teardrop Spine Row down BACK of Head! (EXACT BACK VIEW!)
  const crownTufts = [
    { len: 0.72, w: 0.34, y: 1.92, z: -0.18, rotX: 0.32 },
    { len: 0.82, w: 0.38, y: 1.92, z: 0.22, rotX: 0.62 },
  ];
  for (const cs of crownTufts) {
    const cg = regGeo(createSpikeGeometry(cs.len, cs.w, 0.19));
    const cm = new THREE.Mesh(cg, crestMat);
    cm.position.set(0, cs.y, cs.z);
    // Euler XYZ: Rz(+PI/2) puts tip on +Y, Ry(+PI/2) aligns fin ridge front-to-back, +Rx tilts tip back (+Z)!
    cm.rotation.set(cs.rotX, Math.PI * 0.5, Math.PI * 0.5);
    cm.castShadow = true;
    headPivot.add(cm);
  }
  // 4 distinct teardrop dorsal spikes marching cleanly down center-back of skull to hood!
  const backSpineGeo = regGeo(createSpikeGeometry(0.46, 0.28, 0.14));
  const backSpinePoints = [
    { y: 1.62, z: 0.72, rx: 0.95, s: 1.0 },
    { y: 1.24, z: 0.96, rx: 1.32, s: 1.06 },
    { y: 0.82, z: 1.04, rx: 1.58, s: 1.02 },
    { y: 0.42, z: 0.92, rx: 1.86, s: 0.92 },
  ];
  for (const bp of backSpinePoints) {
    const bm = new THREE.Mesh(backSpineGeo, crestMat);
    bm.position.set(0, bp.y, bp.z);
    bm.rotation.set(bp.rx, Math.PI * 0.5, Math.PI * 0.5);
    bm.scale.setScalar(bp.s);
    bm.castShadow = true;
    headPivot.add(bm);
  }

  // 3 Iconic Flared Cheek Spikes per Side!
  const cheekSpikeGeo = regGeo(createSpikeGeometry(0.56, 0.26, 0.12));
  for (const side of [-1, 1] as const) {
    for (let k = 0; k < 3; k++) {
      const sp = new THREE.Mesh(cheekSpikeGeo, crestMat);
      sp.position.set(side * (0.98 - k * 0.08), 0.98 - k * 0.26, 0.08 + k * 0.08);
      sp.rotation.y = side === 1 ? -0.32 : Math.PI + 0.32;
      sp.rotation.z = (1 - k) * 0.26;
      sp.scale.setScalar(1.0 - k * 0.14);
      headPivot.add(sp);
    }
  }

  // 5. Real Wide Articulated Scalloped Dragon Wings (emerging under hood cowl edge, exact BACK view!)
  const wingL = buildDragonWing(-1, spec, wingBoneMat, wingMembraneMat, track);
  const wingR = buildDragonWing(1, spec, wingBoneMat, wingMembraneMat, track);
  wingL.shoulderPivot.position.set(-0.56, 0.42, 0.68);
  wingR.shoulderPivot.position.set(0.56, 0.42, 0.68);
  torsoGroup.add(wingL.shoulderPivot, wingR.shoulderPivot);

  // 6. Thick Streaming Spiked Dragon Tail (exact BACK & SIDE curve emerging under hoodie hem!)
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, -0.58, 0.54);
  bodyPivot.add(tailPivot);

  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.08, -0.22, 1.05),
    new THREE.Vector3(0.32, -0.18, 2.08),
    new THREE.Vector3(0.52, 0.12, 2.86),
    new THREE.Vector3(0.68, 0.42, 3.28),
  ]);
  const tSegs = 20;
  const tRad = 10;
  const tailGeo = regGeo(new THREE.TubeGeometry(tailCurve, tSegs, 0.44, tRad, false));
  const tPos = tailGeo.attributes.position as THREE.BufferAttribute;
  const tCenters = tailCurve.getPoints(tSegs);
  const tmpV = new THREE.Vector3();
  for (let i = 0; i <= tSegs; i++) {
    const t = i / tSegs;
    const taper = Math.pow(1 - t * 0.88, 0.72);
    const c = tCenters[i]!;
    for (let j = 0; j < tRad + 1; j++) {
      const idx = i * (tRad + 1) + j;
      tmpV.fromBufferAttribute(tPos, idx).sub(c).multiplyScalar(taper).add(c);
      tPos.setXYZ(idx, tmpV.x, tmpV.y, tmpV.z);
    }
  }
  tailGeo.computeVertexNormals();
  const tailMesh = new THREE.Mesh(tailGeo, skinMat);
  tailMesh.castShadow = true;
  tailPivot.add(tailMesh);

  // Sculpted dorsal spikes marching down the tail ridge!
  const tailSpikeGeo = regGeo(createSpikeGeometry(0.42, 0.24, 0.1));
  const tailSpikeMat = regMat(
    new THREE.MeshStandardMaterial({ color: spec.tailSpikeColor, roughness: 0.44, metalness: 0.05 }),
  );
  for (let sIdx = 1; sIdx <= 7; sIdx++) {
    const tt = sIdx / 8.0;
    const cp = tailCurve.getPointAt(tt);
    const sp = new THREE.Mesh(tailSpikeGeo, tailSpikeMat);
    sp.position.set(cp.x, cp.y + 0.34 * (1 - tt * 0.65), cp.z);
    sp.rotation.set(0.45, Math.PI * 0.5, Math.PI * 0.5);
    sp.scale.setScalar(1.05 - tt * 0.58);
    tailPivot.add(sp);
  }

  // Soft pale cream underbelly tail stripe segments
  const stripeGeo = regGeo(new THREE.SphereGeometry(0.24, 8, 6));
  for (let k = 1; k <= 5; k++) {
    const tt = k / 6.2;
    const cp = tailCurve.getPointAt(tt);
    const st = new THREE.Mesh(stripeGeo, bellyMat);
    st.position.set(cp.x, cp.y - 0.18 * (1 - tt * 0.6), cp.z);
    st.scale.set(0.95 - tt * 0.48, 0.45, 1.35);
    tailPivot.add(st);
  }

  // Local magic glow light illuminating nearby shrines & clouds
  const breathLight = new THREE.PointLight(spec.glowHex, 2.8, 18, 1.5);
  breathLight.position.set(0, 0.6, -1.6);
  bodyPivot.add(breathLight);

  // Subtle celebratory ring halo (hidden unless answering right!)
  const celebGeo = regGeo(new THREE.TorusGeometry(2.6, 0.08, 8, 32));
  const celebMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffdf68,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const celebRing = new THREE.Mesh(celebGeo, celebMat);
  celebRing.position.set(0, 0.4, 0.1);
  bodyPivot.add(celebRing);

  // --- Animation State ---
  let uprightMode = false;
  let celebrateTimer = 0;
  let blinkTimer = 2.6 + Math.random() * 2.2;
  let blinkAmount = 0;

  const rig: DragonRig3D = {
    root,
    bodyPivot,
    wingTipL: wingL.tipMarker,
    wingTipR: wingR.tipMarker,
    breathLight,
    stufe,
    wingPhase: 0,
    lastFlapSign: 1,
    animWeights: {
      flapAmp: 0.56,
      flapFreq: 4.8,
      glideFold: 0,
      tailWave: 0.35,
      bodyLean: -0.68,
      hoverBob: 0.25,
    },
    setUpright(upright: boolean) {
      uprightMode = upright;
    },
    triggerCelebrate() {
      celebrateTimer = 1.15;
    },
    update(dt, elapsed, state, speedRatio, bankRad, turnInput, pitchRad, onFlap) {
      const safeDt = Math.min(0.05, Math.max(0.001, dt));
      const w = rig.animWeights;

      // Dynamic wingbeat kinematics matching all 14 flight states
      let tAmp = 0.52;
      let tFreq = 4.6;
      let tFold = 0.0;
      let tTail = 0.36;
      let tLean = uprightMode ? 0.0 : -0.68 - speedRatio * 0.22;
      let tBob = 0.24;

      switch (state) {
        case 'idle':
          tAmp = 0.14;
          tFreq = 1.8;
          tTail = 0.2;
          tBob = 0.12;
          break;
        case 'takeoff_prep':
          tAmp = 0.42;
          tFreq = 5.4;
          tLean = -0.3;
          break;
        case 'takeoff':
        case 'climb':
          tAmp = 0.72;
          tFreq = 6.2;
          tLean = uprightMode ? -0.1 : -0.52;
          break;
        case 'fast':
          tAmp = 0.46;
          tFreq = 5.6;
          tFold = 0.22;
          tTail = 0.55;
          break;
        case 'boost':
          tAmp = 0.38;
          tFreq = 7.4;
          tFold = 0.42;
          tTail = 0.85;
          tLean = -0.92;
          break;
        case 'dive':
          tAmp = 0.16;
          tFreq = 2.6;
          tFold = 0.52;
          tLean = -0.96;
          break;
        case 'bank_left':
        case 'bank_right':
          tAmp = 0.46;
          tFreq = 5.0;
          tFold = 0.12;
          tTail = 0.5;
          break;
        case 'landing_approach':
        case 'landing':
          tAmp = 0.62;
          tFreq = 5.2;
          tLean = -0.22;
          break;
        case 'hover':
          tAmp = 0.54;
          tFreq = 4.9;
          tLean = uprightMode ? 0.0 : -0.18;
          tBob = 0.32;
          break;
        case 'victory':
          tAmp = 0.68;
          tFreq = 6.4;
          tTail = 0.72;
          tBob = 0.4;
          break;
        default:
          break;
      }

      if (celebrateTimer > 0) {
        celebrateTimer = Math.max(0, celebrateTimer - safeDt);
        const k = Math.sin((celebrateTimer / 1.15) * Math.PI);
        celebMat.opacity = k * 0.72;
        celebRing.scale.setScalar(1 + (1 - celebrateTimer / 1.15) * 0.9);
        breathLight.intensity = 3.2 + k * 5.0;
      } else {
        celebMat.opacity = 0;
        breathLight.intensity = THREE.MathUtils.damp(breathLight.intensity, 2.8, 4.0, safeDt);
      }

      w.flapAmp = THREE.MathUtils.damp(w.flapAmp, tAmp, 5.2, safeDt);
      w.flapFreq = THREE.MathUtils.damp(w.flapFreq, tFreq, 5.2, safeDt);
      w.glideFold = THREE.MathUtils.damp(w.glideFold, tFold, 5.0, safeDt);
      w.tailWave = THREE.MathUtils.damp(w.tailWave, tTail, 4.5, safeDt);
      w.bodyLean = THREE.MathUtils.damp(w.bodyLean, tLean, 4.8, safeDt);
      w.hoverBob = THREE.MathUtils.damp(w.hoverBob, tBob, 4.5, safeDt);

      // Advance wing phase & trigger subtle wing-whoosh SFX on downstroke
      rig.wingPhase += safeDt * w.flapFreq;
      const sinP = Math.sin(rig.wingPhase);
      const sign = sinP >= 0 ? 1 : -1;
      if (sign < 0 && rig.lastFlapSign > 0 && w.flapAmp > 0.32) {
        onFlap?.(THREE.MathUtils.clamp(w.flapAmp, 0.25, 1.0));
      }
      rig.lastFlapSign = sign;

      // Apply authentic 3D dual-joint wing flap (shoulder sweep + lagged elbow bend!)
      const lag = Math.sin(rig.wingPhase - 0.58);
      const flapZ = sinP * w.flapAmp;
      const sweepY = -w.glideFold * 0.42;

      wingL.shoulderPivot.rotation.set(0.18, -sweepY, -flapZ);
      wingR.shoulderPivot.rotation.set(0.18, sweepY, flapZ);
      wingL.outerPivot.rotation.set(0, -w.glideFold * 0.35, -lag * w.flapAmp * 0.52);
      wingR.outerPivot.rotation.set(0, w.glideFold * 0.35, lag * w.flapAmp * 0.52);

      // Body aerodynamic lean & subtle hover bob + turn banking
      bodyPivot.position.y = Math.sin(elapsed * 2.8) * w.hoverBob - sinP * w.flapAmp * 0.14;
      bodyPivot.rotation.x = w.bodyLean + pitchRad * (uprightMode ? 0.1 : 0.22);
      bodyPivot.rotation.z = bankRad * (uprightMode ? 0.08 : 0.32);

      // Expressive head look-ahead (counter-leans against bodyLean so dragon always looks forward!)
      headPivot.rotation.x = -bodyPivot.rotation.x * (uprightMode ? 0.2 : 0.72) + Math.sin(elapsed * 1.4) * 0.04;
      headPivot.rotation.y = THREE.MathUtils.damp(
        headPivot.rotation.y,
        -turnInput * 0.32 + (uprightMode ? Math.sin(elapsed * 0.9) * 0.14 : 0),
        4.8,
        safeDt,
      );

      // Periodic realistic blinking
      blinkTimer -= safeDt;
      if (blinkTimer <= 0) {
        blinkAmount = 1.0;
        blinkTimer = 2.8 + Math.random() * 3.4;
      }
      blinkAmount = Math.max(0, blinkAmount - safeDt * 7.5);
      const blinkScale = 1.08 * (1 - Math.sin(blinkAmount * Math.PI) * 0.88);
      for (const em of eyeMeshes) em.scale.y = Math.max(0.14, blinkScale);

      // Streaming tail undulation (counter-tilts bodyLean so tail streams straight behind!)
      tailPivot.rotation.y = Math.sin(elapsed * 3.6 + 0.4) * (0.14 + w.tailWave * 0.22) + turnInput * 0.25;
      tailPivot.rotation.x = uprightMode
        ? -0.22 + Math.sin(elapsed * 2.2) * 0.08
        : 0.42 + Math.sin(elapsed * 4.2) * 0.12;

      // Arms & legs flight pose (negative X rotates feet backward toward +Z!)
      const legSweep = uprightMode ? 0 : -(0.78 + speedRatio * 0.26);
      for (let i = 0; i < 2; i++) {
        const s = i === 0 ? -1 : 1;
        legPivots[i]!.rotation.x = legSweep + Math.sin(elapsed * 3.4 + i) * (uprightMode ? 0.02 : 0.06);
        armPivots[i]!.rotation.x = uprightMode
          ? stufe === 'B2'
            ? 0.56
            : 0.16
          : 0.22 + Math.sin(elapsed * 2.6 + i) * 0.05;
        armPivots[i]!.rotation.z = uprightMode
          ? stufe === 'B2'
            ? -s * 0.42
            : s * 0.12
          : s * 0.18;
      }
    },
    dispose() {
      track.geos.forEach((g) => g.dispose());
      track.mats.forEach((m) => m.dispose());
      track.texs.forEach((t) => t.dispose());
    },
  };

  // Apply initial clean pose
  rig.update(0.016, 0, 'hover', 0, 0, 0, 0);
  return rig;
}
