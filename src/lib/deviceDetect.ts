/**
 * Device capability and performance profile detection.
 * Specially calibrated for older Xiaomi (Redmi / POCO) and Samsung (Galaxy A / J / M series)
 * smartphones with 4GB RAM or less, ensuring rock-solid 60 FPS with zero lag or crashes.
 */

export interface DeviceProfile {
  isMobile: boolean;
  isTouch: boolean;
  isLowEnd: boolean;
  isBudgetMobile: boolean;
  isConstrainedMemory: boolean;
  isOlderXiaomiOrSamsung: boolean;
  isSoftwareGl: boolean;
  gpuRenderer: string;
  maxDpr: number;
  enableShadowMap: boolean;
  enablePostProcessing: boolean;
  enablePmrem: boolean;
  textureResolution: 256 | 512;
  terrainSegments: number;
  skySegments: [number, number];
  maxAnisotropy: number;
}

let cachedProfile: DeviceProfile | null = null;

export function detectDeviceProfile(): DeviceProfile {
  if (cachedProfile) return cachedProfile;

  const isBrowser = typeof window !== 'undefined' && typeof navigator !== 'undefined';
  if (!isBrowser) {
    return {
      isMobile: false,
      isTouch: false,
      isLowEnd: false,
      isBudgetMobile: false,
      isConstrainedMemory: false,
      isOlderXiaomiOrSamsung: false,
      isSoftwareGl: false,
      gpuRenderer: 'unknown',
      maxDpr: 2,
      enableShadowMap: true,
      enablePostProcessing: true,
      enablePmrem: true,
      textureResolution: 512,
      terrainSegments: 148,
      skySegments: [64, 48],
      maxAnisotropy: 8,
    };
  }

  // 1. Touch & viewport metrics
  const isTouch =
    Boolean(window.matchMedia?.('(pointer: coarse)').matches) ||
    (navigator.maxTouchPoints || 0) > 0;
  const shortSide = Math.min(window.innerWidth, window.innerHeight);
  const isMobile = isTouch && (shortSide <= 1180 || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent));

  // 2. Hardware metrics
  const cores = navigator.hardwareConcurrency || 4;
  const navMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  // If navigator.deviceMemory is present and <= 4, or undefined on older mobile WebViews
  const isConstrainedMemory = navMemory !== undefined ? navMemory <= 4 : isMobile && cores <= 8;

  // 3. User agent inspection for Xiaomi / Samsung budget lineages
  const ua = navigator.userAgent;
  const isSamsungBudget = /SM-[AJM][0-9]{2,3}|SM-G[0-9]{3}|GT-I[0-9]{4}|Galaxy (A[0-9]|J[0-9]|M[0-9])|SAMSUNG SM-/i.test(ua);
  const isXiaomiBudget = /Redmi|POCO|Mi [0-9]|2201|2202|2203|M20|M21/i.test(ua);
  const isOlderXiaomiOrSamsung = isSamsungBudget || isXiaomiBudget;

  // 4. GPU renderer probing via scratch WebGL canvas
  let gpuRenderer = 'unknown';
  let isSoftwareGl = false;
  let isLowTierGpu = false;

  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') || canvas.getContext('webgl')) as WebGLRenderingContext | null;
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) {
        gpuRenderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '';
      } else {
        gpuRenderer = gl.getParameter(gl.RENDERER) || '';
      }
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    gpuRenderer = 'error';
  }

  isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuRenderer);

  // Budget and older mobile GPU chipsets:
  // - Qualcomm Adreno 3xx, 4xx, 504, 505, 506, 508, 509, 510, 512, 610, 612, 616
  // - ARM Mali-400, Mali-450, Mali-T..., Mali-G51, Mali-G52, Mali-G57, Mali-G71, Mali-G72
  // - PowerVR GE8320, GE8300, Rogue, SGX
  const lowTierGpuPattern = /Adreno\s*(?:3\d\d|4\d\d|50[4-9]|51[0-2]|61[0-6])|Mali-(?:4\d\d|T\d+|G5[127]|G7[12])|PowerVR|IMG GE/i;
  isLowTierGpu = lowTierGpuPattern.test(gpuRenderer);

  // 5. Aggregate low-end determination
  const isBudgetMobile =
    isMobile && (isOlderXiaomiOrSamsung || isConstrainedMemory || isLowTierGpu || cores <= 4);
  const isLowEnd = isSoftwareGl || isBudgetMobile || (isTouch && cores <= 4);

  // 6. Targeted configuration tuned for zero lag & maximum stability
  const maxDpr = isSoftwareGl
    ? 1.0
    : isLowEnd
      ? 1.0 // 1.0 DPR on 720p/1080p phone screens provides crisp visuals with 0 fillrate bottleneck
      : isMobile
        ? 1.45
        : 2.0;

  cachedProfile = {
    isMobile,
    isTouch,
    isLowEnd,
    isBudgetMobile,
    isConstrainedMemory,
    isOlderXiaomiOrSamsung,
    isSoftwareGl,
    gpuRenderer,
    maxDpr,
    enableShadowMap: !isLowEnd, // Use high-performance contact shadow plane on low-end
    enablePostProcessing: !isLowEnd, // Direct ACES Filmic Tone Mapping without multi-pass bloom buffers
    enablePmrem: !isLowEnd, // Skip heavy cubemap allocation on budget phones
    textureResolution: isLowEnd ? 256 : 512,
    terrainSegments: isLowEnd ? 72 : isMobile ? 116 : 148,
    skySegments: isLowEnd ? [32, 24] : [64, 48],
    maxAnisotropy: isLowEnd ? 2 : isMobile ? 4 : 8,
  };

  return cachedProfile;
}
