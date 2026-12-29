import * as THREE from 'three';
import type { Stufe } from '@pruefung/core';
import { getKingdomTerrainHeight, WORLD_CONFIG } from './kingdomWorld3D';
import type { DragonFlightState, EngineMode, FlightInput, ShrineAnchor } from './types';

/**
 * Physical 3D dragon flight controller with inertia, turning radius, banking roll,
 * climb/dive pitch, air resistance, dash energy recharge, and smooth landing
 * approach transitions into Learning Sanctuaries.
 */

export interface FlightPhysicsState {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number; // radians, 0 faces -Z
  pitch: number; // radians, +up / -down
  roll: number; // radians, bank angle
  speed: number;
  dashCharge: number; // 0..1
  boostTimer: number;
  flapImpulseTimer: number;
  turnInput: number;
  state: DragonFlightState;
  mode: EngineMode;
  modeTimer: number;
  autopilotToShrine: boolean;
  ringPullTimer: number;
  blurIntensity: number;
  hurtFlash: number;
}

const CRUISE_SPEED = 26;
const MIN_SPEED = 10;
const FAST_SPEED = 48;
const BOOST_SPEED = 80;
const MAX_PITCH = 0.64;
const MAX_ROLL = 0.82;
const _forward = new THREE.Vector3();
const _targetPos = new THREE.Vector3();

export function createInitialFlightState(
  startPos: THREE.Vector3,
  startYaw: number,
): FlightPhysicsState {
  return {
    position: startPos.clone(),
    velocity: new THREE.Vector3(0, 0, -CRUISE_SPEED),
    yaw: startYaw,
    pitch: 0.04,
    roll: 0,
    speed: CRUISE_SPEED * 0.75,
    dashCharge: 1,
    boostTimer: 0,
    flapImpulseTimer: 0,
    turnInput: 0,
    state: 'takeoff',
    mode: 'intro',
    modeTimer: 0,
    autopilotToShrine: false,
    ringPullTimer: 0,
    blurIntensity: 0,
    hurtFlash: 0,
  };
}

export function stepFlightPhysics(
  f: FlightPhysicsState,
  input: FlightInput,
  dt: number,
  stufe: Stufe,
  activeShrine: ShrineAnchor | null,
  callbacks: {
    onBoostStart: () => void;
    onArriveComplete: () => void;
  },
): void {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  f.modeTimer += safeDt;
  f.hurtFlash = Math.max(0, f.hurtFlash - safeDt * 2.2);

  // --- Intro Takeoff Sequence (snappy so player flies immediately) ---
  if (f.mode === 'intro') {
    f.state = f.modeTimer < 0.18 ? 'takeoff_prep' : 'takeoff';
    const targetSpeed = f.modeTimer < 0.18 ? 14 : CRUISE_SPEED;
    f.speed = THREE.MathUtils.damp(f.speed, targetSpeed, 5.2, safeDt);
    f.pitch = THREE.MathUtils.damp(f.pitch, 0.08, 5.0, safeDt);
    f.roll = THREE.MathUtils.damp(f.roll, 0, 6.0, safeDt);
    _forward.set(-Math.sin(f.yaw) * Math.cos(f.pitch), Math.sin(f.pitch), -Math.cos(f.yaw) * Math.cos(f.pitch));
    f.position.addScaledVector(_forward, f.speed * safeDt);
    f.blurIntensity = THREE.MathUtils.damp(f.blurIntensity, 0.05, 5, safeDt);
    if (f.modeTimer >= 0.45) {
      f.mode = 'flight';
      f.modeTimer = 0;
    }
    return;
  }

  // --- Question Arrival Approach (fast, responsive landing/hover facing the shrine) ---
  if (f.mode === 'arriving' && activeShrine) {
    // Hover perch just in front of the shrine facing the glowing artifact
    const offsetDist = 11.5;
    const tx = activeShrine.x - Math.sin(activeShrine.approachHeading) * -offsetDist;
    const tz = activeShrine.z - Math.cos(activeShrine.approachHeading) * -offsetDist;
    const ty = activeShrine.y + 3.4;
    _targetPos.set(tx, ty, tz);

    const dist = f.position.distanceTo(_targetPos);
    f.position.x = THREE.MathUtils.damp(f.position.x, _targetPos.x, 7.5, safeDt);
    f.position.y = THREE.MathUtils.damp(f.position.y, _targetPos.y, 7.5, safeDt);
    f.position.z = THREE.MathUtils.damp(f.position.z, _targetPos.z, 7.5, safeDt);

    // Smoothly orient heading toward the shrine artifact
    const desiredYaw = Math.atan2(-(activeShrine.x - f.position.x), -(activeShrine.z - f.position.z));
    let yawDiff = desiredYaw - f.yaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    f.yaw += yawDiff * (1 - Math.exp(-safeDt * 8.5));

    f.pitch = THREE.MathUtils.damp(f.pitch, 0.04, 6.5, safeDt);
    f.roll = THREE.MathUtils.damp(f.roll, 0, 8.0, safeDt);
    f.speed = THREE.MathUtils.damp(f.speed, 0, 8.0, safeDt);
    f.boostTimer = 0;
    f.ringPullTimer = 0;
    f.autopilotToShrine = false;
    f.flapImpulseTimer = 0;
    f.blurIntensity = THREE.MathUtils.damp(f.blurIntensity, 0, 12.0, safeDt);
    f.turnInput = THREE.MathUtils.damp(f.turnInput, 0, 8.0, safeDt);

    f.state = dist > 5.5 ? 'landing_approach' : 'landing';
    if (dist < 3.0 || f.modeTimer > 0.52) {
      f.mode = 'question';
      f.modeTimer = 0;
      f.state = 'hover';
      callbacks.onArriveComplete();
    }
    return;
  }

  if (f.mode === 'question') {
    f.state = 'hover';
    f.speed = 0;
    f.boostTimer = 0;
    f.flapImpulseTimer = 0;
    f.turnInput = 0;
    f.roll = THREE.MathUtils.damp(f.roll, 0, 10, safeDt);
    f.pitch = THREE.MathUtils.damp(f.pitch, 0.03, 10, safeDt);
    f.blurIntensity = 0;
    f.dashCharge = Math.min(1, f.dashCharge + safeDt * 0.35);
    return;
  }

  if (f.mode === 'celebrate') {
    f.state = 'victory';
    f.speed = 0;
    f.boostTimer = 0;
    f.turnInput = 0;
    f.roll = THREE.MathUtils.damp(f.roll, 0, 8.0, safeDt);
    f.pitch = THREE.MathUtils.damp(f.pitch, 0.06, 6.0, safeDt);
    f.blurIntensity = 0;
    if (f.modeTimer > 1.1) {
      f.mode = 'question';
      f.modeTimer = 0;
    }
    return;
  }

  if (f.mode === 'defeat' || f.mode === 'paused') {
    f.state = f.mode === 'defeat' ? 'idle' : 'hover';
    f.blurIntensity = THREE.MathUtils.damp(f.blurIntensity, 0, 8, safeDt);
    return;
  }

  // --- Active Free 3D Flight ---
  let turnCmd = 0;
  let pitchCmd = 0;
  let throttle = 0;

  const steerPitch = input.steerPitch ?? 0;

  // Player manual input cancels slow autopilot cleanly; explicit brake cancels ring slingshot pull
  const hasManual =
    input.left ||
    input.right ||
    input.forward ||
    input.backward ||
    input.climb ||
    input.descend ||
    Math.abs(input.steerX) > 0.14 ||
    Math.abs(input.steerY) > 0.14 ||
    Math.abs(steerPitch) > 0.14;
  if (hasManual && f.ringPullTimer <= 0) {
    f.autopilotToShrine = false;
  }
  if (input.backward) {
    f.ringPullTimer = 0;
  }

  f.ringPullTimer = Math.max(0, f.ringPullTimer - safeDt);
  const isRingPull = f.ringPullTimer > 0 && activeShrine !== null;

  if (isRingPull && activeShrine) {
    const dx = activeShrine.x - f.position.x;
    const dy = activeShrine.y + 3.8 - f.position.y;
    const dz = activeShrine.z - f.position.z;
    const hDist = Math.hypot(dx, dz);
    const desiredYaw = Math.atan2(-dx, -dz);
    let diff = desiredYaw - f.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    turnCmd = THREE.MathUtils.clamp(-diff * 2.6, -1, 1);
    const desiredPitch = THREE.MathUtils.clamp(Math.atan2(dy, Math.max(6, hDist)), -0.52, 0.52);
    pitchCmd = THREE.MathUtils.clamp((desiredPitch - f.pitch) * 3.2, -1, 1);
    throttle = 1.0;
    f.boostTimer = Math.max(f.boostTimer, 0.18);
  } else if (f.autopilotToShrine && activeShrine) {
    const dx = activeShrine.x - f.position.x;
    const dy = activeShrine.y + 4.0 - f.position.y;
    const dz = activeShrine.z - f.position.z;
    const hDist = Math.hypot(dx, dz);
    const desiredYaw = Math.atan2(-dx, -dz);
    let diff = desiredYaw - f.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    turnCmd = THREE.MathUtils.clamp(-diff * 1.65, -1, 1);
    const desiredPitch = THREE.MathUtils.clamp(Math.atan2(dy, Math.max(8, hDist)), -0.45, 0.48);
    pitchCmd = THREE.MathUtils.clamp((desiredPitch - f.pitch) * 2.2, -1, 1);
    throttle = 0.72;
  } else {
    if (input.left) turnCmd -= 1;
    if (input.right) turnCmd += 1;
    turnCmd = THREE.MathUtils.clamp(turnCmd + input.steerX, -1, 1);

    if (input.forward) throttle += 1;
    if (input.backward) throttle -= 1;
    throttle = THREE.MathUtils.clamp(throttle + input.steerY, -1, 1);

    if (input.climb || input.flap) pitchCmd += 0.85;
    if (input.descend) pitchCmd -= 0.75;
    if (Math.abs(steerPitch) > 0.01) pitchCmd += steerPitch * 0.9;
    pitchCmd = THREE.MathUtils.clamp(pitchCmd, -1, 1);
    if (input.backward && !input.climb) pitchCmd -= 0.25;
  }

  // Trigger boost / dash
  if (input.boost && f.dashCharge >= 0.3 && f.boostTimer <= 0) {
    f.boostTimer = 1.15;
    f.dashCharge = Math.max(0, f.dashCharge - 0.5);
    callbacks.onBoostStart();
  }
  if (input.flap) {
    f.flapImpulseTimer = 0.22;
  }

  f.boostTimer = Math.max(0, f.boostTimer - safeDt);
  f.flapImpulseTimer = Math.max(0, f.flapImpulseTimer - safeDt);
  if (f.boostTimer <= 0) {
    f.dashCharge = Math.min(1, f.dashCharge + safeDt * 0.24);
  }

  // Smooth, unrestricted 360° steering response everywhere on the map
  f.turnInput = THREE.MathUtils.damp(f.turnInput, turnCmd, isRingPull ? 10.5 : 6.8, safeDt);
  const turnRate = isRingPull ? 2.85 : f.boostTimer > 0 ? 1.32 : 1.92;
  f.yaw -= f.turnInput * turnRate * safeDt;

  const targetRoll = -f.turnInput * MAX_ROLL;
  f.roll = THREE.MathUtils.damp(f.roll, targetRoll, 5.8, safeDt);

  const targetPitch = THREE.MathUtils.clamp(
    pitchCmd * MAX_PITCH + (f.flapImpulseTimer > 0 ? 0.14 : 0),
    -MAX_PITCH,
    MAX_PITCH,
  );
  f.pitch = THREE.MathUtils.damp(f.pitch, targetPitch, 4.4, safeDt);

  // Speed with air resistance, dive acceleration, and boost surge
  const diveAccel = -Math.sin(f.pitch) * 14;
  let desiredSpeed = CRUISE_SPEED + throttle * (FAST_SPEED - CRUISE_SPEED) + diveAccel;
  if (throttle < 0) {
    desiredSpeed = THREE.MathUtils.lerp(CRUISE_SPEED, MIN_SPEED, -throttle);
  }
  if (f.boostTimer > 0) desiredSpeed = BOOST_SPEED;
  desiredSpeed = THREE.MathUtils.clamp(desiredSpeed, MIN_SPEED, BOOST_SPEED);
  f.speed = THREE.MathUtils.damp(f.speed, desiredSpeed, f.boostTimer > 0 ? 7.5 : 3.0, safeDt);

  // Velocity along 3D heading
  _forward.set(
    -Math.sin(f.yaw) * Math.cos(f.pitch),
    Math.sin(f.pitch),
    -Math.cos(f.yaw) * Math.cos(f.pitch),
  );
  f.velocity.copy(_forward).multiplyScalar(f.speed);
  f.position.addScaledVector(f.velocity, safeDt);

  // Pure soft radial position clamp at the outer mountain ring — NEVER fights or hijacks player yaw!
  // Player can freely spin 360° in either direction anywhere on the map and fly right back in.
  const maxR = WORLD_CONFIG.playableRadius + 45;
  const distFromCenter = Math.hypot(f.position.x, f.position.z);
  if (distFromCenter > maxR) {
    const clampScale = maxR / distFromCenter;
    f.position.x = f.position.x * clampScale;
    f.position.z = f.position.z * clampScale;
  }

  // Terrain collision avoidance + ceiling cushion
  const groundY = getKingdomTerrainHeight(stufe, f.position.x, f.position.z);
  const floorY = stufe === 'B1' ? -6 : groundY + 6.5;
  if (f.position.y < floorY) {
    f.position.y = THREE.MathUtils.damp(f.position.y, floorY, 10, safeDt);
    if (f.pitch < 0) f.pitch = THREE.MathUtils.damp(f.pitch, 0.08, 6, safeDt);
  }
  if (f.position.y > WORLD_CONFIG.maxAltitude) {
    f.position.y = WORLD_CONFIG.maxAltitude;
    if (f.pitch > 0) f.pitch = THREE.MathUtils.damp(f.pitch, -0.05, 6, safeDt);
  }

  // Determine exact DragonFlightState for animation blending
  if (f.boostTimer > 0) {
    f.state = 'boost';
  } else if (Math.abs(f.turnInput) > 0.36) {
    f.state = f.turnInput < 0 ? 'bank_left' : 'bank_right';
  } else if (f.pitch > 0.22) {
    f.state = 'climb';
  } else if (f.pitch < -0.22) {
    f.state = 'dive';
  } else if (f.speed > CRUISE_SPEED + 10) {
    f.state = 'fast';
  } else {
    f.state = 'cruise';
  }

  // Speed-dependent directional radial motion-blur intensity (crisp in normal flight, dramatic on boost!)
  const targetBlur =
    f.boostTimer > 0
      ? 1.0
      : f.speed > CRUISE_SPEED + 8
        ? THREE.MathUtils.clamp((f.speed - (CRUISE_SPEED + 8)) / 36, 0, 0.58)
        : 0;
  f.blurIntensity = THREE.MathUtils.damp(f.blurIntensity, targetBlur, 6.2, safeDt);
}
