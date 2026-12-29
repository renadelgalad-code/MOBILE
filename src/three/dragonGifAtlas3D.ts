import * as THREE from 'three';
import type { Stufe } from '@pruefung/core';
import { DRAGONS } from '../lib/dragons';
import type { DragonRig3D } from './dragonModel3D';
import type { DragonFlightState } from './types';

/**
 * Dual-Mode Real-Animation Dragon Rig:
 * - In the Main Screen / Hub (`setUpright(true)`): displays the dragon's NORMAL
 *   standing front artwork (`DRAGONS[stufe].portrait`) cleanly facing the camera.
 * - In 3D Flight (`setUpright(false)`): plays the user's EXACT 60-frame animated
 *   back-view flying GIF converted into a transparent WebP sprite atlas
 *   (10 cols x 6 rows, 288x243 per frame, 1.80s native loop @ 33.3 fps).
 *
 * Frame playback speed dynamically responds to flight states (cruise, climb,
 * boost, dive, hover, banking, victory), paired with banking roll, subtle pitch,
 * glowing wingtip trails, aura light, and golden celebration burst.
 */

export interface GifAtlasConfig {
  url: string;
  cols: number;
  rows: number;
  frameCount: number;
  frameAspect: number; // width / height
  baseFps: number;
}

const ATLAS_BASE = `${import.meta.env.BASE_URL || '/'}assets/dragons/`;

export const A1_FLY_ATLAS: GifAtlasConfig = {
  url: `${ATLAS_BASE}dragon-a1-back-fly-atlas.webp`,
  cols: 10,
  rows: 6,
  frameCount: 60,
  frameAspect: 288 / 243,
  baseFps: 33.33,
};

export const A2_FLY_ATLAS: GifAtlasConfig = {
  url: `${ATLAS_BASE}dragon-a2-back-fly-atlas.webp`,
  cols: 6,
  rows: 5,
  frameCount: 30,
  frameAspect: 264 / 248,
  baseFps: 30.0,
};

export const B1_FLY_ATLAS: GifAtlasConfig = {
  url: `${ATLAS_BASE}dragon-b1-back-fly-atlas.webp`,
  cols: 6,
  rows: 5,
  frameCount: 30,
  frameAspect: 266 / 252,
  baseFps: 30.0,
};

export const B2_FLY_ATLAS: GifAtlasConfig = {
  url: `${ATLAS_BASE}dragon-b2-back-fly-atlas.webp`,
  cols: 6,
  rows: 5,
  frameCount: 30,
  frameAspect: 310 / 250,
  baseFps: 30.0,
};

const texLoader = new THREE.TextureLoader();
const atlasTexCache = new Map<string, THREE.Texture>();
const frontTexCache = new Map<string, THREE.Texture>();

function getAtlasTexture(url: string, maxAniso: number): THREE.Texture {
  const cached = atlasTexCache.get(url);
  if (cached) return cached;
  const tex = texLoader.load(url, (t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  // Critical for sprite atlases: disable mipmaps so adjacent frames NEVER bleed edges!
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  atlasTexCache.set(url, tex);
  return tex;
}

function getFrontTexture(url: string, maxAniso: number): THREE.Texture {
  const cached = frontTexCache.get(url);
  if (cached) return cached;
  const tex = texLoader.load(url, (t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  frontTexCache.set(url, tex);
  return tex;
}

function createAuraSprite(colorHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, colorHex);
  g.addColorStop(0.42, `${colorHex}55`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const ATLAS_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uSpeed;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 p = position;
    // Subtle high-speed slipstream flutter at outer edges only
    float edge = smoothstep(0.28, 0.5, abs(uv.x - 0.5));
    p.z += sin(uTime * 15.0 + uv.y * 8.0) * uSpeed * 0.06 * edge;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const ATLAS_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec2 uGrid;      // (cols, rows)
  uniform float uFrame;    // 0 .. frameCount-1
  uniform float uUseAtlas; // 1.0 = flying GIF atlas, 0.0 = normal front PNG
  uniform float uCelebrate;

  varying vec2 vUv;

  void main() {
    vec2 sampleUv = vUv;
    if (uUseAtlas > 0.5) {
      float f = floor(uFrame);
      float col = mod(f, uGrid.x);
      // WebGL UV v=0 is bottom, atlas row 0 is top!
      float row = uGrid.y - 1.0 - floor(f / uGrid.x);
      // Tiny half-pixel inset eliminates any hairline bleed between frames
      vec2 pad = vec2(0.004, 0.004);
      vec2 inner = mix(pad, vec2(1.0) - pad, vUv);
      sampleUv = (vec2(col, row) + inner) / uGrid;
    }

    vec4 tex = texture2D(uMap, sampleUv);
    if (tex.a < 0.08) discard;

    vec3 col = tex.rgb;
    col = mix(col, col + vec3(0.95, 0.84, 0.34), uCelebrate * 0.36);

    // Output sRGB directly (no double tonemapping/colorspace encoding!)
    gl_FragColor = vec4(col, tex.a);
  }
`;

export function createGifAtlasDragon3D(
  stufe: Stufe,
  atlas: GifAtlasConfig,
  maxAniso = 4,
): DragonRig3D {
  const profile = DRAGONS[stufe];
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const billboardGroup = new THREE.Group();
  bodyPivot.add(billboardGroup);
  const tiltGroup = new THREE.Group();
  billboardGroup.add(tiltGroup);

  const atlasTex = getAtlasTexture(atlas.url, maxAniso);
  const frontTex = getFrontTexture(profile.portrait, maxAniso);

  const baseH = 6.2;
  const baseW = baseH * atlas.frameAspect;
  const flyGeo = new THREE.PlaneGeometry(baseW, baseH, 8, 8);
  const hubH = baseH * 1.06;
  const hubGeo = new THREE.PlaneGeometry(hubH * 0.75, hubH, 8, 8);

  const mat = new THREE.ShaderMaterial({
    vertexShader: ATLAS_VERT,
    fragmentShader: ATLAS_FRAG,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: true,
    uniforms: {
      uMap: { value: atlasTex },
      uGrid: { value: new THREE.Vector2(atlas.cols, atlas.rows) },
      uFrame: { value: 0 },
      uUseAtlas: { value: 1.0 },
      uCelebrate: { value: 0 },
      uTime: { value: 0 },
      uSpeed: { value: 0 },
    },
  });

  const dragonMesh = new THREE.Mesh(flyGeo, mat);
  dragonMesh.renderOrder = 3;
  tiltGroup.add(dragonMesh);

  // Soft elemental aura glow behind dragon (restrained on light dragons so outlines stay razor-sharp)
  const baseAuraOpacity = stufe === 'A2' ? 0.11 : 0.2;
  const baseLightIntensity = stufe === 'A2' ? 1.45 : 2.6;
  const auraTex = createAuraSprite(profile.glowHex);
  const auraGeo = new THREE.PlaneGeometry(baseW * 1.18, baseH * 1.12);
  const auraMat = new THREE.MeshBasicMaterial({
    map: auraTex,
    transparent: true,
    opacity: baseAuraOpacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const auraMesh = new THREE.Mesh(auraGeo, auraMat);
  auraMesh.position.set(0, 0.2, -0.35);
  auraMesh.renderOrder = 1;
  tiltGroup.add(auraMesh);

  const breathLight = new THREE.PointLight(profile.glowHex, baseLightIntensity, 16, 1.6);
  breathLight.position.set(0, 0.4, 0.8);
  tiltGroup.add(breathLight);

  // Wingtip sockets synced with the animated GIF's wing sweep!
  const wingTipL = new THREE.Object3D();
  const wingTipR = new THREE.Object3D();
  wingTipL.position.set(-baseW * 0.44, 0.4, -0.1);
  wingTipR.position.set(baseW * 0.44, 0.4, -0.1);
  tiltGroup.add(wingTipL, wingTipR);

  let uprightMode = false;
  let frameCursor = 0;
  let celebrateTimer = 0;
  let lastFlapCycle = -1;

  const _wp = new THREE.Vector3();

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
      flapAmp: 1,
      flapFreq: 1,
      glideFold: 0,
      tailWave: 0.3,
      bodyLean: -0.18,
      hoverBob: 0.14,
    },
    setUpright(upright: boolean) {
      uprightMode = upright;
      if (upright) {
        // Main Screen / Hub: crisp NORMAL standing front portrait!
        dragonMesh.geometry = hubGeo;
        mat.uniforms.uUseAtlas!.value = 0.0;
        mat.uniforms.uMap!.value = frontTex;
      } else {
        // 3D Flight: user's EXACT 60-frame back-view flying GIF!
        dragonMesh.geometry = flyGeo;
        mat.uniforms.uUseAtlas!.value = 1.0;
        mat.uniforms.uMap!.value = atlasTex;
      }
    },
    triggerCelebrate() {
      celebrateTimer = 1.15;
    },
    setCameraPosition(camPos: THREE.Vector3) {
      root.getWorldPosition(_wp);
      // Always face cleanly toward viewer (no edge-on disappearing!)
      billboardGroup.lookAt(camPos.x, _wp.y + bodyPivot.position.y, camPos.z);
    },
    update(dt, elapsed, state, speedRatio, bankRad, turnInput, pitchRad, onFlap) {
      const safeDt = Math.min(0.05, Math.max(0.001, dt));

      // Celebration golden glow pulse
      if (celebrateTimer > 0) {
        celebrateTimer = Math.max(0, celebrateTimer - safeDt);
        const k = Math.sin((celebrateTimer / 1.15) * Math.PI);
        mat.uniforms.uCelebrate!.value = k;
        auraMat.opacity = baseAuraOpacity + k * 0.34;
        breathLight.intensity = baseLightIntensity + k * 3.8;
      } else {
        mat.uniforms.uCelebrate!.value = 0;
        auraMat.opacity = baseAuraOpacity;
        breathLight.intensity = baseLightIntensity;
      }

      mat.uniforms.uTime!.value = elapsed;
      mat.uniforms.uSpeed!.value = uprightMode ? 0 : speedRatio;

      if (uprightMode) {
        // Calm living hover bob in the Main Sanctuary Hub
        bodyPivot.position.y = Math.sin(elapsed * 2.2) * 0.14;
        tiltGroup.rotation.set(0, 0, Math.sin(elapsed * 1.1) * 0.02);
        return;
      }

      // Dynamic playback speed tuned to each flight state!
      let rate = 1.0;
      let tLean = -0.14 - speedRatio * 0.1;
      switch (state) {
        case 'idle':
        case 'hover':
          rate = 0.82;
          tLean = -0.06;
          break;
        case 'takeoff_prep':
        case 'takeoff':
        case 'climb':
          rate = 1.42;
          tLean = -0.1;
          break;
        case 'fast':
          rate = 1.25;
          tLean = -0.22;
          break;
        case 'boost':
          rate = 1.68;
          tLean = -0.3;
          break;
        case 'dive':
          rate = 0.36;
          tLean = -0.34;
          break;
        case 'bank_left':
        case 'bank_right':
          rate = 1.18;
          break;
        case 'landing_approach':
        case 'landing':
          rate = 1.1;
          tLean = -0.08;
          break;
        case 'victory':
          rate = 1.45;
          break;
        default:
          rate = 1.0;
          break;
      }

      frameCursor = (frameCursor + safeDt * atlas.baseFps * rate) % atlas.frameCount;
      const curFrame = Math.floor(frameCursor);
      mat.uniforms.uFrame!.value = curFrame;

      // Sync wingtip trails & gentle whoosh SFX to the GIF's natural wingbeat cycle (2 beats per 60 frames)
      const cyclePos = (frameCursor / atlas.frameCount) * Math.PI * 2;
      const cycleIdx = Math.floor((frameCursor / atlas.frameCount) * 2);
      if (cycleIdx !== lastFlapCycle && rate > 0.5) {
        lastFlapCycle = cycleIdx;
        onFlap?.(THREE.MathUtils.clamp(rate * 0.55, 0.3, 0.95));
      }
      const trailY = 0.35 + Math.sin(cyclePos) * 0.85;
      wingTipL.position.set(-baseW * 0.44, trailY, -0.08);
      wingTipR.position.set(baseW * 0.44, trailY, -0.08);

      // Smooth banking & subtle flight lean (rock-calm when hovering at a question!)
      const isCalmHover = state === 'hover' || state === 'idle';
      bodyPivot.position.y = Math.sin(elapsed * (isCalmHover ? 1.5 : 2.0)) * (isCalmHover ? 0.04 : 0.08);
      tiltGroup.rotation.x = THREE.MathUtils.damp(
        tiltGroup.rotation.x,
        isCalmHover ? -0.02 : tLean + pitchRad * 0.14,
        6.0,
        safeDt,
      );
      tiltGroup.rotation.z = THREE.MathUtils.damp(
        tiltGroup.rotation.z,
        isCalmHover ? 0 : bankRad * 0.28 + turnInput * -0.06,
        6.0,
        safeDt,
      );
    },
    dispose() {
      flyGeo.dispose();
      hubGeo.dispose();
      mat.dispose();
      auraGeo.dispose();
      auraMat.dispose();
      auraTex.dispose();
    },
  };

  return rig;
}
