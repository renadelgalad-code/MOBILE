import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Stufe } from '@pruefung/core';
import { createDragonModel3D, type DragonRig3D } from './dragonModel3D';
import {
  createInitialFlightState,
  stepFlightPhysics,
  type FlightPhysicsState,
} from './flightController';
import {
  buildKingdomWorld3D,
  generateFlightRoute,
  getKingdomTerrainHeight,
  KINGDOM_PALETTES_3D,
  type BuiltKingdomWorld,
} from './kingdomWorld3D';
import { FlightPostPipeline } from './postEffects';
import type { FlightEngineCallbacks, FlightInput } from './types';
import { detectDeviceProfile, type DeviceProfile } from '../lib/deviceDetect';

/**
 * Software WebGL detection from GPU renderer string (Three.js skill directive).
 * Used strictly for rendering cost (pixel ratio, antialias, shadows, post-processing, loop pacing).
 */
export function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

// Pre-allocated math helpers (zero GC in render loop)
const _camDesired = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();
const _camBack = new THREE.Vector3();
const _camFwd = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _wingLPos = new THREE.Vector3();
const _wingRPos = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

const TRAIL_LEN = 26;
const WIND_LINE_COUNT = 78;
const BOOST_SPARK_COUNT = 64;

/** Builds a smooth tapered triangle-strip ribbon geometry for glowing wingtip contrails. */
function createRibbonGeometry(segments: number): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(segments * 2 * 3);
  const uvs = new Float32Array(segments * 2 * 2);
  const indices: number[] = [];
  for (let i = 0; i < segments; i++) {
    const u = i / Math.max(1, segments - 1);
    uvs[i * 4] = u;
    uvs[i * 4 + 1] = 0;
    uvs[i * 4 + 2] = u;
    uvs[i * 4 + 3] = 1;
    if (i < segments - 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

export class DragonFlightEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private post: FlightPostPipeline | null = null;
  private world: BuiltKingdomWorld;
  private dragon: DragonRig3D;
  private flight: FlightPhysicsState;
  private callbacks: FlightEngineCallbacks;
  private isSoftwareGl: boolean;
  private keyLight: THREE.DirectionalLight;
  private dragonLight: THREE.PointLight;
  private envTex: THREE.Texture | null = null;

  // Dynamic tapered volumetric wingtip ribbon trails
  private trailLPoints: THREE.Vector3[];
  private trailRPoints: THREE.Vector3[];
  private trailLGeo: THREE.BufferGeometry;
  private trailRGeo: THREE.BufferGeometry;
  private trailMat: THREE.ShaderMaterial;
  private trailL: THREE.Mesh;
  private trailR: THREE.Mesh;

  // 3D hyperspeed wind-line tunnel aligned with camera flight direction
  private windGeo: THREE.BufferGeometry;
  private windMat: THREE.LineBasicMaterial;
  private windLines: THREE.LineSegments;
  private windData: Float32Array; // [rx, ry, rz, len]

  // Expanding sonic boost shockwave ring
  private shockGeo: THREE.PlaneGeometry;
  private shockMat: THREE.MeshBasicMaterial;
  private shockMesh: THREE.Mesh;
  private shockAge = 99;

  // Boost slipstream spark burst trailing behind dragon
  private boostSparkGeo: THREE.BufferGeometry;
  private boostSparkMat: THREE.PointsMaterial;
  private boostSparks: THREE.Points;
  private boostSparkAge: Float32Array;
  private boostSparkVel: Float32Array;

  // Ground contact shadow beneath the dragon
  private shadowMesh: THREE.Mesh;

  // Celebration / ring-collect sparkle burst pool
  private burstGeo: THREE.BufferGeometry;
  private burstMat: THREE.PointsMaterial;
  private burstPts: THREE.Points;
  private burstVel: Float32Array;
  private burstLife = 0;

  private activeShrineIdx = 0;
  private totalRings = 0;
  private ringsCollected = 0;

  private input: FlightInput = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    climb: false,
    descend: false,
    flap: false,
    boost: false,
    steerX: 0,
    steerY: 0,
    steerPitch: 0,
    camYawOffset: 0,
    camPitchOffset: 0,
  };

  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camRoll = 0;
  private camFov = 56;
  private shakeMag = 0;

  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;
  private lastSnapTime = 0;
  private isTouchMobile: boolean;
  private isLowTierMobile: boolean;
  private currentPixelRatio: number;
  private minPixelRatio: number;
  private usePost = true;
  private lastPerfNow = 0;
  private emaFrameMs = 16.6;
  private slowAccumSec = 0;
  private resizeObserver: ResizeObserver;
  private onContextLostBound: (e: Event) => void;
  private onContextRestoredBound: () => void;
  private onVisibilityChangeBound: () => void;
  public readonly profile: DeviceProfile;

  constructor(
    container: HTMLElement,
    stufe: Stufe,
    shrineLabels: string[],
    callbacks: FlightEngineCallbacks,
  ) {
    this.container = container;
    this.callbacks = callbacks;
    const profile = detectDeviceProfile();
    this.profile = profile;
    this.isSoftwareGl = profile.isSoftwareGl;
    this.isTouchMobile = profile.isMobile || profile.isTouch;
    this.isLowTierMobile = profile.isLowEnd;

    const nativeDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.currentPixelRatio = Math.min(nativeDpr, profile.maxDpr);
    this.minPixelRatio = profile.isLowEnd ? 0.85 : 1.0;

    const width = Math.max(2, container.clientWidth || window.innerWidth);
    const height = Math.max(2, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !profile.isSoftwareGl && !profile.isLowEnd,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.setPixelRatio(this.currentPixelRatio);
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.shadowMap.enabled = !profile.isSoftwareGl && profile.enableShadowMap;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
      callbacks.onContextLost?.();
    };
    this.onContextRestoredBound = () => {
      callbacks.onContextRestored?.();
    };
    this.onVisibilityChangeBound = () => {
      if (this.disposed) return;
      if (document.hidden) {
        cancelAnimationFrame(this.frameId);
        window.clearTimeout(this.frameId);
        this.clock.stop();
      } else {
        this.clock.start();
        this.clock.getDelta();
        this.lastPerfNow = performance.now();
        if (!this.isSoftwareGl) {
          this.frameId = requestAnimationFrame(this.tick);
        } else {
          this.afterDraw(this.tick);
        }
      }
    };
    document.addEventListener('visibilitychange', this.onVisibilityChangeBound);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestoredBound);
    container.appendChild(this.renderer.domElement);

    const palette = KINGDOM_PALETTES_3D[stufe];
    this.renderer.toneMappingExposure = palette.exposure;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(palette.fogColor);
    this.scene.fog = new THREE.FogExp2(palette.fogColor, palette.fogDensity);

    // Procedural studio environment reflections (skipped on low-end/budget devices to save 30-50MB VRAM)
    if (profile.enablePmrem) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environment = this.envTex;
      pmrem.dispose();
    }

    this.camera = new THREE.PerspectiveCamera(56, width / height, 0.5, 920);

    // 3-Point Warm/Cool Atmospheric Lighting Rig
    const hemi = new THREE.HemisphereLight(
      palette.hemiSky,
      palette.hemiGround,
      palette.hemiIntensity,
    );
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight(palette.sunColor, palette.sunIntensity);
    this.keyLight.position.set(
      palette.sunDir[0] * 140,
      palette.sunDir[1] * 140,
      palette.sunDir[2] * 140,
    );
    if (!profile.isSoftwareGl && profile.enableShadowMap) {
      this.keyLight.castShadow = true;
      const smSize = 512;
      this.keyLight.shadow.mapSize.set(smSize, smSize);
      const d = 58;
      this.keyLight.shadow.camera.left = -d;
      this.keyLight.shadow.camera.right = d;
      this.keyLight.shadow.camera.top = d;
      this.keyLight.shadow.camera.bottom = -d;
      this.keyLight.shadow.camera.near = 10;
      this.keyLight.shadow.camera.far = 260;
      this.keyLight.shadow.bias = -0.0005;
      this.keyLight.shadow.normalBias = 0.03;
    }
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    const rimLight = new THREE.DirectionalLight(palette.rimColor, palette.rimIntensity);
    rimLight.position.set(-palette.sunDir[0] * 90, 46, -palette.sunDir[2] * 90);
    this.scene.add(rimLight);

    // Generate flight route & build realistic 3D kingdom
    const maxAniso = Math.min(
      this.renderer.capabilities.getMaxAnisotropy(),
      profile.maxAnisotropy,
    );
    const route = generateFlightRoute(stufe, shrineLabels);
    this.totalRings = route.rings.length;
    this.world = buildKingdomWorld3D(stufe, route.shrines, route.rings, maxAniso, {
      isMobile: profile.isMobile,
      isLowEnd: profile.isLowEnd,
    });
    this.scene.add(this.world.root);

    // Build level dragon (A1 dual-mode front Hub / 60-frame back-view GIF flight; A2/B1/B2 full 3D)
    this.dragon = createDragonModel3D(stufe, maxAniso);
    this.dragon.root.scale.setScalar(1.08);
    this.scene.add(this.dragon.root);

    // Subtle colored dragon aura light illuminating nearby arches, castle stone & shrine pillars
    this.dragonLight = new THREE.PointLight(palette.accentColor, 2.2, 42, 1.5);
    this.dragonLight.position.copy(this.dragon.root.position);
    this.scene.add(this.dragonLight);

    // Ground contact shadow beneath dragon
    const shGeo = new THREE.PlaneGeometry(11.5, 11.5);
    shGeo.rotateX(-Math.PI / 2);
    const shMat = new THREE.MeshBasicMaterial({
      map: this.world.textures.shadowSprite,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    this.shadowMesh = new THREE.Mesh(shGeo, shMat);
    this.scene.add(this.shadowMesh);

    // --- Tapered Volumetric Wingtip Ribbon Trails ---
    this.trailLPoints = Array.from({ length: TRAIL_LEN }, () => route.startPos.clone());
    this.trailRPoints = Array.from({ length: TRAIL_LEN }, () => route.startPos.clone());
    this.trailLGeo = createRibbonGeometry(TRAIL_LEN);
    this.trailRGeo = createRibbonGeometry(TRAIL_LEN);
    this.trailMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color(palette.accentColor) },
        uBoostColor: { value: new THREE.Color(0xfff0b8) },
        uOpacity: { value: 0.45 },
        uBoost: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform vec3 uBoostColor;
        uniform float uOpacity;
        uniform float uBoost;
        varying vec2 vUv;
        void main() {
          float fade = pow(1.0 - vUv.x, 1.85);
          float edge = sin(vUv.y * 3.14159);
          vec3 col = mix(uColor, uBoostColor, uBoost * 0.65 + (1.0 - vUv.x) * 0.3);
          gl_FragColor = vec4(col, fade * edge * uOpacity);
        }
      `,
    });
    this.trailL = new THREE.Mesh(this.trailLGeo, this.trailMat);
    this.trailR = new THREE.Mesh(this.trailRGeo, this.trailMat);
    this.trailL.frustumCulled = false;
    this.trailR.frustumCulled = false;
    this.scene.add(this.trailL, this.trailR);

    // --- 3D Hyperspeed Wind-Line Tunnel ---
    const wPos = new Float32Array(WIND_LINE_COUNT * 2 * 3);
    this.windData = new Float32Array(WIND_LINE_COUNT * 4);
    for (let i = 0; i < WIND_LINE_COUNT; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 7 + Math.random() * 19;
      this.windData[i * 4] = Math.cos(ang) * rad;
      this.windData[i * 4 + 1] = Math.sin(ang) * rad * 0.68;
      this.windData[i * 4 + 2] = Math.random() * 48;
      this.windData[i * 4 + 3] = 4.5 + Math.random() * 9.5;
    }
    this.windGeo = new THREE.BufferGeometry();
    this.windGeo.setAttribute('position', new THREE.BufferAttribute(wPos, 3));
    this.windMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.windLines = new THREE.LineSegments(this.windGeo, this.windMat);
    this.windLines.frustumCulled = false;
    this.scene.add(this.windLines);

    // --- Sonic Boost Shockwave Ring ---
    this.shockGeo = new THREE.PlaneGeometry(1, 1);
    this.shockMat = new THREE.MeshBasicMaterial({
      map: this.world.textures.shockwaveSprite,
      color: palette.accentColor,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.shockMesh = new THREE.Mesh(this.shockGeo, this.shockMat);
    this.shockMesh.visible = false;
    this.scene.add(this.shockMesh);

    // --- Boost Slipstream Spark Pool ---
    const bsPos = new Float32Array(BOOST_SPARK_COUNT * 3);
    this.boostSparkAge = new Float32Array(BOOST_SPARK_COUNT);
    this.boostSparkVel = new Float32Array(BOOST_SPARK_COUNT * 3);
    for (let i = 0; i < BOOST_SPARK_COUNT; i++) {
      this.boostSparkAge[i] = 99;
    }
    this.boostSparkGeo = new THREE.BufferGeometry();
    this.boostSparkGeo.setAttribute('position', new THREE.BufferAttribute(bsPos, 3));
    this.boostSparkMat = new THREE.PointsMaterial({
      map: this.world.textures.particleSprite,
      color: 0xffe08a,
      size: 1.55,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.boostSparks = new THREE.Points(this.boostSparkGeo, this.boostSparkMat);
    this.boostSparks.frustumCulled = false;
    this.scene.add(this.boostSparks);

    // --- Celebration Sparkle Burst Pool ---
    const bCount = 108;
    const bPos = new Float32Array(bCount * 3);
    this.burstVel = new Float32Array(bCount * 3);
    this.burstGeo = new THREE.BufferGeometry();
    this.burstGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
    this.burstMat = new THREE.PointsMaterial({
      map: this.world.textures.particleSprite,
      color: palette.accentColor,
      size: 2.35,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.burstPts = new THREE.Points(this.burstGeo, this.burstMat);
    this.burstPts.frustumCulled = false;
    this.scene.add(this.burstPts);

    // Initial flight physics & chase camera
    this.flight = createInitialFlightState(route.startPos, route.startYaw);
    this.dragon.root.position.copy(this.flight.position);
    this.camPos.set(route.startPos.x, route.startPos.y + 4.3, route.startPos.z + 13.8);
    this.camLook.set(route.startPos.x, route.startPos.y + 0.9, route.startPos.z - 14);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    if (!profile.isSoftwareGl) {
      this.usePost = profile.enablePostProcessing;
      if (this.usePost) {
        this.post = new FlightPostPipeline(
          this.renderer,
          this.scene,
          this.camera,
          width,
          height,
          palette.accentColor,
          stufe === 'B2' ? 0.14 : stufe === 'A2' ? 0.11 : stufe === 'B1' ? 0.12 : 0.14,
        );
        this.post.setSize(width, height, this.currentPixelRatio);
      }
      this.renderer.compile(this.scene, this.camera);
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
    this.lastPerfNow = performance.now();

    this.tick();
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(2, this.container.clientWidth || window.innerWidth);
    const h = Math.max(2, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.currentPixelRatio);
    this.renderer.setSize(w, h, false);
    this.post?.setSize(w, h, this.currentPixelRatio);
  }

  private triggerShockwave(pos: THREE.Vector3, colorHex: number): void {
    this.shockMesh.position.copy(pos);
    this.shockMesh.quaternion.copy(this.dragon.root.quaternion);
    this.shockMat.color.setHex(colorHex);
    this.shockMesh.visible = true;
    this.shockAge = 0;
  }

  private updateRibbonMesh(
    geo: THREE.BufferGeometry,
    points: THREE.Vector3[],
    headPos: THREE.Vector3,
    halfWidth: number,
  ): void {
    for (let i = TRAIL_LEN - 1; i > 0; i--) {
      points[i]!.copy(points[i - 1]!);
    }
    points[0]!.copy(headPos);
    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < TRAIL_LEN; i++) {
      const p = points[i]!;
      const taper = 1.0 - i / (TRAIL_LEN - 1);
      const w = halfWidth * taper;
      posAttr.setXYZ(i * 2, p.x, p.y + w, p.z);
      posAttr.setXYZ(i * 2 + 1, p.x, p.y - w, p.z);
    }
    posAttr.needsUpdate = true;
  }

  public setInput(patch: Partial<FlightInput>): void {
    Object.assign(this.input, patch);
  }

  public triggerBoost(): void {
    if (this.flight.mode === 'flight') {
      this.input.boost = true;
    }
  }

  public flyToActiveShrine(): void {
    if (this.flight.mode === 'flight') {
      this.flight.autopilotToShrine = true;
    }
  }

  public enterShrineNow(): void {
    let targetIdx = this.activeShrineIdx;
    let active = this.world.shrines[targetIdx]?.anchor;
    if (!active || active.completed) {
      const nextIdx = this.world.shrines.findIndex((s) => !s.anchor.completed);
      if (nextIdx >= 0) {
        targetIdx = nextIdx;
        this.activeShrineIdx = nextIdx;
        this.world.setActiveShrine(nextIdx);
        active = this.world.shrines[nextIdx]!.anchor;
      }
    }
    if (!active) return;
    if (
      this.flight.mode === 'flight' ||
      this.flight.mode === 'intro' ||
      this.flight.mode === 'arriving'
    ) {
      this.flight.autopilotToShrine = false;
      this.flight.ringPullTimer = 0;
      this.flight.position.set(
        active.x + Math.sin(active.approachHeading) * 11.5,
        active.y + 3.4,
        active.z + Math.cos(active.approachHeading) * 11.5,
      );
      this.flight.yaw = active.approachHeading;
      this.flight.pitch = 0.04;
      this.flight.roll = 0;
      this.flight.speed = 0;
      this.flight.mode = 'question';
      this.flight.modeTimer = 0;
      this.flight.state = 'hover';
      this.callbacks.onLanded();
      this.callbacks.onArriveShrine(targetIdx);
    }
  }

  public setPaused(paused: boolean): void {
    if (paused && (this.flight.mode === 'flight' || this.flight.mode === 'intro')) {
      this.flight.mode = 'paused';
    } else if (!paused && this.flight.mode === 'paused') {
      this.flight.mode = 'flight';
    }
  }

  public setActiveShrineIndex(index: number): void {
    const clamped = Math.max(0, Math.min(this.world.shrines.length - 1, index));
    this.activeShrineIdx = clamped;
    this.world.setActiveShrine(clamped);
    if (this.flight.mode === 'question' || this.flight.mode === 'arriving') {
      this.flight.mode = 'flight';
      this.flight.modeTimer = 0;
    }
  }

  public notifyAnswer(correct: boolean): void {
    if (correct) {
      this.world.markShrineCompleted(this.activeShrineIdx);
      this.dragon.triggerCelebrate();
      this.spawnBurst(this.flight.position, 0xf6d568);
      this.triggerShockwave(this.flight.position, 0xf6d568);
      this.flight.mode = 'celebrate';
      this.flight.modeTimer = 0;
    } else {
      this.flight.hurtFlash = 0.72;
      // Never shake the camera violently while the player is reading a question!
      if (this.flight.mode === 'flight') {
        this.shakeMag = Math.max(this.shakeMag, 0.4);
      }
    }
  }

  public resumeFlightAfterQuestion(nextShrineIndex: number): void {
    this.world.markShrineCompleted(this.activeShrineIdx);
    this.activeShrineIdx = Math.max(0, Math.min(this.world.shrines.length - 1, nextShrineIndex));
    this.world.setActiveShrine(this.activeShrineIdx);
    this.flight.mode = 'flight';
    this.flight.modeTimer = 0;
    this.flight.autopilotToShrine = false;
    this.flight.ringPullTimer = 0;
    this.flight.speed = 26;
    this.input.camYawOffset = 0;
    this.input.camPitchOffset = 0;
  }

  private spawnBurst(origin: THREE.Vector3, colorHex: number): void {
    this.burstMat.color.setHex(colorHex);
    const posAttr = this.burstGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      posAttr.setXYZ(i, origin.x, origin.y + 1.5, origin.z);
      const a = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.3) * Math.PI;
      const spd = 14 + Math.random() * 28;
      this.burstVel[i * 3] = Math.cos(a) * Math.cos(elev) * spd;
      this.burstVel[i * 3 + 1] = Math.sin(elev) * spd + 6;
      this.burstVel[i * 3 + 2] = Math.sin(a) * Math.cos(elev) * spd;
    }
    posAttr.needsUpdate = true;
    this.burstLife = 1.3;
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed || document.hidden) return;

    const now = performance.now();
    const rawFrameMs = now - this.lastPerfNow;
    this.lastPerfNow = now;
    if (!this.isSoftwareGl && rawFrameMs > 2 && rawFrameMs < 110) {
      this.emaFrameMs = this.emaFrameMs * 0.92 + rawFrameMs * 0.08;
      if (this.emaFrameMs > 24.5) {
        this.slowAccumSec += rawFrameMs * 0.001;
        if (this.slowAccumSec > 1.35) {
          this.slowAccumSec = 0;
          if (this.currentPixelRatio > this.minPixelRatio + 0.05) {
            this.currentPixelRatio = Math.max(
              this.minPixelRatio,
              Number((this.currentPixelRatio - 0.18).toFixed(2)),
            );
            this.handleResize();
          } else if (this.usePost) {
            this.usePost = false;
          }
        }
      } else {
        this.slowAccumSec = Math.max(0, this.slowAccumSec - rawFrameMs * 0.0005);
      }
    }

    const dt = Math.min(0.05, Math.max(0.001, this.clock.getDelta()));
    const elapsed = this.clock.elapsedTime;
    const activeShrine = this.world.shrines[this.activeShrineIdx]?.anchor ?? null;

    stepFlightPhysics(this.flight, this.input, dt, this.world.stufe, activeShrine, {
      onBoostStart: () => {
        this.shakeMag = Math.max(this.shakeMag, 0.72);
        this.triggerShockwave(this.flight.position, this.world.palette.accentColor);
        this.callbacks.onBoostStart();
      },
      onArriveComplete: () => {
        this.callbacks.onLanded();
        this.callbacks.onArriveShrine(this.activeShrineIdx);
      },
    });
    this.input.boost = false;
    this.input.flap = false;

    const boostRatio = THREE.MathUtils.clamp(this.flight.boostTimer / 0.85, 0, 1);

    // Target shrine bearing & ANY uncompleted checkpoint arrival (every checkpoint opens its own question!)
    let distToTarget = 999;
    let targetBearingDeg = 0;
    if (activeShrine) {
      const dx = activeShrine.x - this.flight.position.x;
      const dy = activeShrine.y - this.flight.position.y;
      const dz = activeShrine.z - this.flight.position.z;
      distToTarget = Math.hypot(dx, dy, dz);
      const bearingTo = Math.atan2(-dx, -dz);
      let rel = bearingTo - this.flight.yaw;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      targetBearingDeg = THREE.MathUtils.radToDeg(-rel);
    }

    if (this.flight.mode === 'flight') {
      const pullBonus = this.flight.ringPullTimer > 0 ? 4.5 : 0;
      for (let i = 0; i < this.world.shrines.length; i++) {
        const sh = this.world.shrines[i]!.anchor;
        if (sh.completed) continue;
        const sd = Math.hypot(
          sh.x - this.flight.position.x,
          sh.y - this.flight.position.y,
          sh.z - this.flight.position.z,
        );
        if (sd < sh.radius + pullBonus) {
          this.activeShrineIdx = i;
          this.world.setActiveShrine(i);
          this.flight.autopilotToShrine = false;
          this.flight.ringPullTimer = 0;
          this.flight.mode = 'arriving';
          this.flight.modeTimer = 0;
          break;
        }
      }
    }

    // Ring collection check: magnetically pulls & slingshots dragon with high speed + motion blur toward the nearest uncompleted question shrine!
    if (this.flight.mode === 'flight') {
      for (const rv of this.world.rings) {
        if (rv.ring.collected) continue;
        const d = this.flight.position.distanceTo(rv.mesh.position);
        if (d < rv.ring.radius + 4.2) {
          this.world.markRingCollected(rv.ring.id);
          this.ringsCollected++;

          // Find nearest uncompleted question shrine
          let nearestIdx = -1;
          let nearestDist = Infinity;
          for (let i = 0; i < this.world.shrines.length; i++) {
            const sh = this.world.shrines[i]!.anchor;
            if (sh.completed) continue;
            const dSh = Math.hypot(
              sh.x - this.flight.position.x,
              sh.y - this.flight.position.y,
              sh.z - this.flight.position.z,
            );
            if (dSh < nearestDist) {
              nearestDist = dSh;
              nearestIdx = i;
            }
          }
          if (nearestIdx >= 0) {
            this.activeShrineIdx = nearestIdx;
            this.world.setActiveShrine(nearestIdx);
            this.flight.ringPullTimer = 1.45;
            this.flight.autopilotToShrine = true;
          }

          this.flight.dashCharge = Math.min(1, this.flight.dashCharge + 0.6);
          this.flight.boostTimer = Math.max(this.flight.boostTimer, 1.35);
          this.flight.speed = Math.max(this.flight.speed, 76);
          this.flight.blurIntensity = 1.0;
          this.shakeMag = Math.max(this.shakeMag, 0.52);
          this.triggerShockwave(rv.mesh.position, 0xffd86e);
          this.spawnBurst(rv.mesh.position, 0xf6d568);
          this.callbacks.onBoostStart();
          this.callbacks.onRingCollect(rv.ring.id);
        }
      }
    }

    // Apply flight transform to dragon rig
    _euler.set(this.flight.pitch, this.flight.yaw, this.flight.roll, 'YXZ');
    this.dragon.root.position.copy(this.flight.position);
    this.dragon.root.quaternion.setFromEuler(_euler);

    const speedRatio = THREE.MathUtils.clamp((this.flight.speed - 10) / 70, 0, 1.2);
    this.dragon.update(
      dt,
      elapsed,
      this.flight.state,
      speedRatio,
      this.flight.roll,
      this.flight.turnInput,
      this.flight.pitch,
      (strength) => {
        if (this.flight.mode === 'flight' || this.flight.mode === 'intro') {
          this.callbacks.onWingFlap(strength);
        }
      },
    );

    // Move key light shadow frustum with dragon
    const pal = this.world.palette;
    this.keyLight.position.set(
      this.flight.position.x + pal.sunDir[0] * 120,
      this.flight.position.y + pal.sunDir[1] * 120,
      this.flight.position.z + pal.sunDir[2] * 120,
    );
    this.keyLight.target.position.copy(this.flight.position);

    // Ground contact shadow beneath dragon
    const groundY = getKingdomTerrainHeight(
      this.world.stufe,
      this.flight.position.x,
      this.flight.position.z,
    );
    const heightAboveGround = Math.max(0, this.flight.position.y - groundY);
    this.shadowMesh.position.set(
      this.flight.position.x,
      groundY + 0.16,
      this.flight.position.z,
    );
    const shScale = THREE.MathUtils.clamp(1 + heightAboveGround * 0.04, 0.9, 2.5);
    this.shadowMesh.scale.setScalar(shScale);
    (this.shadowMesh.material as THREE.MeshBasicMaterial).opacity =
      this.world.stufe === 'B1'
        ? 0
        : THREE.MathUtils.clamp(0.46 - heightAboveGround * 0.012, 0.06, 0.46);

    // Move dynamic dragon aura light with dragon
    this.dragonLight.position.set(
      this.flight.position.x,
      this.flight.position.y + 1.2,
      this.flight.position.z,
    );
    this.dragonLight.intensity = 2.0 + boostRatio * 2.4 + Math.sin(elapsed * 3.5) * 0.35;

    // --- Tapered Volumetric Wingtip Ribbon Trails ---
    this.dragon.wingTipL.getWorldPosition(_wingLPos);
    this.dragon.wingTipR.getWorldPosition(_wingRPos);
    const ribbonW = 0.24 + boostRatio * 0.44 + speedRatio * 0.18;
    this.updateRibbonMesh(this.trailLGeo, this.trailLPoints, _wingLPos, ribbonW);
    this.updateRibbonMesh(this.trailRGeo, this.trailRPoints, _wingRPos, ribbonW);
    this.trailMat.uniforms.uOpacity!.value =
      this.flight.mode === 'question'
        ? 0
        : THREE.MathUtils.clamp(0.32 + speedRatio * 0.36 + boostRatio * 0.32, 0.22, 0.90);
    this.trailMat.uniforms.uBoost!.value = boostRatio;

    // --- Expanding Sonic Boost Shockwave Ring ---
    if (this.shockAge < 0.72) {
      this.shockAge += dt;
      const t = this.shockAge / 0.72;
      const easeOut = 1 - Math.pow(1 - t, 3);
      this.shockMesh.scale.setScalar(4.0 + easeOut * 34.0);
      this.shockMat.opacity = Math.max(0, (1 - t) * 0.78);
    } else {
      this.shockMesh.visible = false;
    }

    // --- Boost Slipstream Sparks ---
    const bsAttr = this.boostSparkGeo.attributes.position as THREE.BufferAttribute;
    let activeSparks = 0;
    for (let i = 0; i < BOOST_SPARK_COUNT; i++) {
      this.boostSparkAge[i] = this.boostSparkAge[i]! + dt;
      if (this.boostSparkAge[i]! > 0.55) {
        if (boostRatio > 0.08 && this.flight.mode === 'flight') {
          this.boostSparkAge[i] = Math.random() * 0.08;
          const spread = 4.5;
          bsAttr.setXYZ(
            i,
            this.flight.position.x + (Math.random() - 0.5) * spread,
            this.flight.position.y + (Math.random() - 0.5) * spread * 0.6,
            this.flight.position.z + (Math.random() - 0.5) * spread,
          );
          this.boostSparkVel[i * 3] = Math.sin(this.flight.yaw) * 28 + (Math.random() - 0.5) * 6;
          this.boostSparkVel[i * 3 + 1] = (Math.random() - 0.5) * 5;
          this.boostSparkVel[i * 3 + 2] = Math.cos(this.flight.yaw) * 28 + (Math.random() - 0.5) * 6;
          activeSparks++;
        } else {
          bsAttr.setXYZ(i, 0, -9999, 0);
        }
      } else {
        bsAttr.setXYZ(
          i,
          bsAttr.getX(i) + this.boostSparkVel[i * 3]! * dt,
          bsAttr.getY(i) + this.boostSparkVel[i * 3 + 1]! * dt,
          bsAttr.getZ(i) + this.boostSparkVel[i * 3 + 2]! * dt,
        );
        activeSparks++;
      }
    }
    bsAttr.needsUpdate = true;
    this.boostSparkMat.opacity = activeSparks > 0 ? Math.max(0.2, boostRatio * 0.9) : 0;

    // --- Celebration Sparkle Burst ---
    if (this.burstLife > 0) {
      this.burstLife = Math.max(0, this.burstLife - dt);
      const attr = this.burstGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        attr.setXYZ(
          i,
          attr.getX(i) + this.burstVel[i * 3]! * dt,
          attr.getY(i) + this.burstVel[i * 3 + 1]! * dt,
          attr.getZ(i) + this.burstVel[i * 3 + 2]! * dt,
        );
        this.burstVel[i * 3 + 1]! -= 16 * dt;
      }
      attr.needsUpdate = true;
      this.burstMat.opacity = THREE.MathUtils.clamp(this.burstLife, 0, 1);
    } else {
      this.burstMat.opacity = 0;
    }

    // Update world shaders, birds, smoke & weather
    this.world.update(dt, elapsed, this.flight.position);

    // --- Real Third-Person Chase Camera ---
    // Keep camera rock-steady throughout arriving, question reading, AND celebratory answer feedback!
    const isCinematicArrival =
      this.flight.mode === 'arriving' ||
      this.flight.mode === 'question' ||
      this.flight.mode === 'celebrate';
    if (isCinematicArrival && activeShrine) {
      const isBackFlyAtlas = true;
      const sideAngle = isBackFlyAtlas
        ? activeShrine.approachHeading + 0.34
        : activeShrine.approachHeading + Math.PI * 0.68;
      const arrDist = isBackFlyAtlas ? 13.6 : 11.8;
      const arrHeight = isBackFlyAtlas ? 3.2 : 2.2;
      _camDesired.set(
        this.flight.position.x + Math.sin(sideAngle) * arrDist,
        this.flight.position.y + arrHeight,
        this.flight.position.z + Math.cos(sideAngle) * arrDist,
      );
      _camLookTarget.set(
        THREE.MathUtils.lerp(this.flight.position.x, activeShrine.x, isBackFlyAtlas ? 0.38 : 0.2),
        this.flight.position.y + 0.3,
        THREE.MathUtils.lerp(this.flight.position.z, activeShrine.z, isBackFlyAtlas ? 0.38 : 0.2),
      );
    } else {
      const dist = 13.4 + speedRatio * 2.8 + boostRatio * 2.2;
      const height = 4.3 + speedRatio * 0.4 - this.flight.pitch * 2.4;
      const effectiveYaw = this.flight.yaw + this.input.camYawOffset;
      const effectivePitch = THREE.MathUtils.clamp(
        this.flight.pitch * 0.45 + this.input.camPitchOffset,
        -0.4,
        0.55,
      );
      _camBack.set(
        Math.sin(effectiveYaw) * Math.cos(effectivePitch),
        -Math.sin(effectivePitch),
        Math.cos(effectiveYaw) * Math.cos(effectivePitch),
      );
      _camDesired.copy(this.flight.position).addScaledVector(_camBack, dist);
      _camDesired.y += height;

      const camGround = getKingdomTerrainHeight(
        this.world.stufe,
        _camDesired.x,
        _camDesired.z,
      );
      if (this.world.stufe !== 'B1' && _camDesired.y < camGround + 3.2) {
        _camDesired.y = camGround + 3.2;
      }

      _camLookTarget.set(
        this.flight.position.x - Math.sin(this.flight.yaw) * 10,
        this.flight.position.y + 1.2 + Math.sin(this.flight.pitch) * 6,
        this.flight.position.z - Math.cos(this.flight.yaw) * 10,
      );
    }

    const posLambda = isCinematicArrival ? 3.2 : 6.4;
    this.camPos.x = THREE.MathUtils.damp(this.camPos.x, _camDesired.x, posLambda, dt);
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, _camDesired.y, posLambda, dt);
    this.camPos.z = THREE.MathUtils.damp(this.camPos.z, _camDesired.z, posLambda, dt);

    this.camLook.x = THREE.MathUtils.damp(this.camLook.x, _camLookTarget.x, 8.2, dt);
    this.camLook.y = THREE.MathUtils.damp(this.camLook.y, _camLookTarget.y, 8.2, dt);
    this.camLook.z = THREE.MathUtils.damp(this.camLook.z, _camLookTarget.z, 8.2, dt);

    // Zero out ALL camera shake & boost buzz while stopped at a question checkpoint!
    if (isCinematicArrival) {
      this.shakeMag = 0;
      this.camera.position.set(this.camPos.x, this.camPos.y, this.camPos.z);
    } else {
      this.shakeMag = Math.max(0, this.shakeMag - dt * 2.1);
      const boostBuzz = boostRatio * 0.12;
      const sx = (Math.random() - 0.5) * (this.shakeMag * 0.7 + boostBuzz);
      const sy = (Math.random() - 0.5) * (this.shakeMag * 0.7 + boostBuzz);
      this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    }
    this.camera.lookAt(this.camLook);

    const targetCamRoll = isCinematicArrival ? 0 : this.flight.roll * 0.18;
    this.camRoll = THREE.MathUtils.damp(this.camRoll, targetCamRoll, 5.2, dt);
    this.camera.rotateZ(this.camRoll);

    // Dramatic speed-responsive FOV punch (56° calm → 78° full supersonic boost!)
    const targetFov = isCinematicArrival
      ? 52
      : 56 + speedRatio * 10 + boostRatio * 12;
    this.camFov = THREE.MathUtils.damp(this.camFov, targetFov, 5.4, dt);
    if (Math.abs(this.camera.fov - this.camFov) > 0.05) {
      this.camera.fov = this.camFov;
      this.camera.updateProjectionMatrix();
    }

    // --- 3D Hyperspeed Wind-Line Tunnel synced directly to camera frustum ---
    // Only appear during high-speed dives & boost so gentle cruising keeps the sky crystal-clear!
    const windOpacity =
      isCinematicArrival || this.flight.mode === 'paused'
        ? 0
        : THREE.MathUtils.clamp((speedRatio - 0.45) * 0.75 + boostRatio * 0.68, 0, 0.72);
    this.windMat.opacity = windOpacity;
    if (windOpacity > 0.02) {
      this.camera.getWorldDirection(_camFwd);
      _camRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
      _camUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
      const wAttr = this.windGeo.attributes.position as THREE.BufferAttribute;
      const windSpeed = 48 + this.flight.speed * 1.45;
      for (let i = 0; i < WIND_LINE_COUNT; i++) {
        const rx = this.windData[i * 4]!;
        const ry = this.windData[i * 4 + 1]!;
        let rz = this.windData[i * 4 + 2]! - dt * windSpeed;
        if (rz < 2) rz += 46;
        this.windData[i * 4 + 2] = rz;
        const len = this.windData[i * 4 + 3]! * (0.75 + boostRatio * 1.35);

        const bx =
          this.camera.position.x +
          _camFwd.x * rz +
          _camRight.x * rx +
          _camUp.x * ry;
        const by =
          this.camera.position.y +
          _camFwd.y * rz +
          _camRight.y * rx +
          _camUp.y * ry;
        const bz =
          this.camera.position.z +
          _camFwd.z * rz +
          _camRight.z * rx +
          _camUp.z * ry;

        wAttr.setXYZ(i * 2, bx, by, bz);
        wAttr.setXYZ(
          i * 2 + 1,
          bx + _camFwd.x * len,
          by + _camFwd.y * len,
          bz + _camFwd.z * len,
        );
      }
      wAttr.needsUpdate = true;
    }

    // Gentle auto-return for mouse camera offset
    this.input.camYawOffset = THREE.MathUtils.damp(this.input.camYawOffset, 0, 1.4, dt);
    this.input.camPitchOffset = THREE.MathUtils.damp(this.input.camPitchOffset, 0, 1.4, dt);

    // Sync billboard / turnaround dragon facing directly to active chase camera
    this.dragon.setCameraPosition?.(this.camera.position);

    if (this.post && this.usePost) {
      this.post.update(
        isCinematicArrival ? 0 : this.flight.blurIntensity,
        isCinematicArrival ? 0 : boostRatio,
        this.flight.hurtFlash,
        elapsed,
      );
      this.post.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Throttled telemetry snapshot (~12 Hz) to React HUD
    if (elapsed - this.lastSnapTime > 0.08) {
      this.lastSnapTime = elapsed;
      this.callbacks.onSnapshot({
        speed: Math.round(this.flight.speed),
        speedRatio,
        altitude: Math.round(Math.max(0, this.flight.position.y)),
        headingDeg: Math.round(((THREE.MathUtils.radToDeg(-this.flight.yaw) % 360) + 360) % 360),
        state: this.flight.state,
        mode: this.flight.mode,
        dashCharge: this.flight.dashCharge,
        distToTarget: Math.round(distToTarget),
        targetBearingDeg,
        ringsCollected: this.ringsCollected,
        totalRings: this.totalRings,
        nearShrine: distToTarget < 48 && this.flight.mode === 'flight',
        blurIntensity: this.flight.blurIntensity,
        hurtFlash: this.flight.hurtFlash,
        playerX: this.flight.position.x,
        playerZ: this.flight.position.z,
        playerYaw: this.flight.yaw,
        shrinesMini: this.world.shrines.map((s) => ({
          id: s.anchor.id,
          x: s.anchor.x,
          z: s.anchor.z,
          active: s.anchor.active,
          completed: s.anchor.completed,
        })),
      });
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
    this.post?.dispose();
    this.dragon.dispose();
    this.world.dispose();
    this.trailLGeo.dispose();
    this.trailRGeo.dispose();
    this.trailMat.dispose();
    this.windGeo.dispose();
    this.windMat.dispose();
    this.shockGeo.dispose();
    this.shockMat.dispose();
    this.boostSparkGeo.dispose();
    this.boostSparkMat.dispose();
    this.burstGeo.dispose();
    this.burstMat.dispose();
    this.shadowMesh.geometry.dispose();
    (this.shadowMesh.material as THREE.Material).dispose();
    this.envTex?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
