import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * GPU Post-Processing pipeline for cinematic dragon flight:
 * - Selective soft HDR UnrealBloomPass (golden sunlight, shrine beams, lava, crystals, boost glow)
 * - Custom SpeedCinematicShader:
 *     * Directional radial motion blur zooming outward from screen center (zero blur on center dragon!)
 *     * Subtle speed-scaled chromatic aberration at screen edges
 *     * Warm/accent boost edge energy pulse
 *     * Cinematic filmic vignette & gentle contrast boost
 *     * Brief red hurt tint on wrong answers
 */

const SpeedCinematicShader = {
  uniforms: {
    tDiffuse: { value: null },
    uBlur: { value: 0.0 },
    uBoost: { value: 0.0 },
    uHurt: { value: 0.0 },
    uTime: { value: 0.0 },
    uAccent: { value: new THREE.Color(0x52f26b) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uBlur;
    uniform float uBoost;
    uniform float uHurt;
    uniform float uTime;
    uniform vec3 uAccent;
    varying vec2 vUv;

    void main() {
      vec2 center = vec2(0.5, 0.5);
      vec2 dir = vUv - center;
      float dist = length(dir);

      // Keep the hero dragon sharp in the center while edges streak radially during high speed/boost!
      float edgeMask = smoothstep(0.18, 0.72, dist);
      float blurAmt = uBlur * 0.022 * edgeMask;

      vec3 col = vec3(0.0);
      if (blurAmt > 0.0005) {
        // 9-tap radial motion blur + subtle chromatic aberration
        float ca = (uBlur * 0.006 + uBoost * 0.005) * edgeMask;
        float total = 0.0;
        for (int i = 0; i < 9; i++) {
          float t = float(i) / 8.0;
          float w = 1.0 - t * 0.55;
          vec2 offset = dir * blurAmt * t;
          vec2 suv = clamp(vUv - offset, 0.001, 0.999);
          float r = texture2D(tDiffuse, clamp(suv + dir * ca, 0.001, 0.999)).r;
          float g = texture2D(tDiffuse, suv).g;
          float b = texture2D(tDiffuse, clamp(suv - dir * ca, 0.001, 0.999)).b;
          col += vec3(r, g, b) * w;
          total += w;
        }
        col /= total;
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }

      // Subtle crisp 4K filmic contrast, rich vibrance & warm/cool split-toning
      col = max(col, vec3(0.0));
      col = pow(col, vec3(1.03));
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(luma), col, 1.16);
      // Warm sunlit highlights & cool atmospheric shadow depth
      col += mix(vec3(-0.008, 0.0, 0.015), vec3(0.022, 0.010, -0.006), smoothstep(0.18, 0.78, luma));

      // Subtle atmospheric cinematic vignette
      float vig = smoothstep(0.46, 1.08, dist * 1.18);
      col *= (1.0 - vig * (0.24 + uBoost * 0.12));

      // Boost kinetic edge glow + pulsing energy rim
      if (uBoost > 0.01) {
        float streak = sin(atan(dir.y, dir.x) * 28.0 + uTime * 12.0) * 0.5 + 0.5;
        float rim = smoothstep(0.42, 0.88, dist) * (0.2 + 0.22 * streak);
        col += mix(uAccent, vec3(1.0, 0.92, 0.78), 0.35) * rim * uBoost * 0.26;
      }

      // Brief hurt edge flash on wrong answers
      if (uHurt > 0.01) {
        col = mix(col, vec3(0.95, 0.18, 0.14), smoothstep(0.22, 0.88, dist) * uHurt * 0.42);
      }

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export class FlightPostPipeline {
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private speedPass: ShaderPass;
  private baseBloomStrength: number;
  private width: number;
  private height: number;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    width: number,
    height: number,
    accentColorHex: number,
    bloomStrength = 0.28,
  ) {
    this.width = width;
    this.height = height;
    this.baseBloomStrength = bloomStrength;

    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));

    // Half-res selective HDR bloom (threshold 1.08 keeps sky & snow crisp while making lanterns, runes & rings radiate!)
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2))),
      bloomStrength,
      0.42,
      1.08,
    );
    this.composer.addPass(this.bloomPass);

    this.speedPass = new ShaderPass(SpeedCinematicShader);
    this.speedPass.uniforms.uAccent!.value = new THREE.Color(accentColorHex);
    this.composer.addPass(this.speedPass);

    // OutputPass applies ACES tone mapping + sRGB conversion cleanly once!
    this.composer.addPass(new OutputPass());
  }

  public setSize(width: number, height: number, pixelRatio: number): void {
    this.width = width;
    this.height = height;
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(
      Math.max(1, Math.floor((width * pixelRatio) / 2)),
      Math.max(1, Math.floor((height * pixelRatio) / 2)),
    );
  }

  public update(blurIntensity: number, boostRatio: number, hurtFlash: number, elapsed: number): void {
    this.speedPass.uniforms.uBlur!.value = blurIntensity;
    this.speedPass.uniforms.uBoost!.value = boostRatio;
    this.speedPass.uniforms.uHurt!.value = hurtFlash;
    this.speedPass.uniforms.uTime!.value = elapsed;
    this.bloomPass.strength = this.baseBloomStrength + boostRatio * 0.11;
  }

  public render(): void {
    this.composer.render();
  }

  public dispose(): void {
    this.bloomPass.dispose();
    this.composer.dispose();
  }
}
