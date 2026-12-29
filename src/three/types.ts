import type { Stufe } from '@pruefung/core';

/**
 * All 14 requested 3D dragon flight states.
 */
export type DragonFlightState =
  | 'idle'
  | 'takeoff_prep'
  | 'takeoff'
  | 'cruise'
  | 'fast'
  | 'boost'
  | 'climb'
  | 'dive'
  | 'bank_left'
  | 'bank_right'
  | 'landing_approach'
  | 'landing'
  | 'hover'
  | 'victory';

export type EngineMode =
  | 'intro'
  | 'flight'
  | 'arriving'
  | 'question'
  | 'celebrate'
  | 'defeat'
  | 'paused';

export interface FlightInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  climb: boolean;
  descend: boolean;
  flap: boolean;
  boost: boolean;
  /** Analog joystick X in [-1, 1] (negative = left, positive = right) */
  steerX: number;
  /** Analog joystick Y throttle in [-1, 1] (positive = speed up, negative = slow down) */
  steerY: number;
  /** Analog pitch command in [-1, 1] for intuitive mobile touch climb/dive */
  steerPitch?: number;
  /** Optional mouse/touch orbit yaw offset in radians */
  camYawOffset: number;
  /** Optional mouse/touch orbit pitch offset in radians */
  camPitchOffset: number;
}

export interface ShrineAnchor {
  id: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  approachHeading: number;
  label: string;
  completed: boolean;
  active: boolean;
}

export interface FlightRing {
  id: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  yaw: number;
  collected: boolean;
}

export interface FlightSnapshot {
  speed: number;
  speedRatio: number;
  altitude: number;
  headingDeg: number;
  state: DragonFlightState;
  mode: EngineMode;
  dashCharge: number;
  distToTarget: number;
  targetBearingDeg: number; // relative to dragon heading (-180..180, 0 = straight ahead)
  ringsCollected: number;
  totalRings: number;
  nearShrine: boolean;
  /** 0..1 intensity of speed lines / directional motion blur */
  blurIntensity: number;
  /** 0..1 subtle damage flash */
  hurtFlash: number;
  /** Live world coordinates for real-map minimap */
  playerX?: number;
  playerZ?: number;
  playerYaw?: number;
  shrinesMini?: {
    id: number;
    x: number;
    z: number;
    active: boolean;
    completed: boolean;
  }[];
}

export interface FlightEngineCallbacks {
  onSnapshot: (snap: FlightSnapshot) => void;
  onArriveShrine: (shrineIndex: number) => void;
  onRingCollect: (ringId: number) => void;
  onWingFlap: (strength: number) => void;
  onBoostStart: () => void;
  onLanded: () => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
  onWebGLUnsupported?: (reason: string) => void;
}

export interface KingdomPalette3D {
  stufe: Stufe;
  skyZenith: number;
  skyMid: number;
  skyHorizon: number;
  sunColor: number;
  sunDir: [number, number, number];
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimColor: number;
  rimIntensity: number;
  fogColor: number;
  fogDensity: number;
  exposure: number;
  accentHex: string;
  accentColor: number;
  waterColor: number;
  ambientKind: 'leaves' | 'snow' | 'clouds' | 'embers';
  shrineTitle: string;
  portalLabel: string;
}

export interface WorldSizeConfig {
  radius: number;
  playableRadius: number;
  minAltitude: number;
  maxAltitude: number;
}
