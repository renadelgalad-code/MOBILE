import * as THREE from 'three';
import type { Stufe } from '@pruefung/core';

/**
 * High-resolution procedural CanvasTexture generator for crisp, weathered PBR
 * surfaces with zero external 404 dependencies.
 * Color/albedo textures use SRGBColorSpace; bump/roughness maps remain linear.
 */

function seededRand(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 0x100000000;
  };
}

function configureTexture(
  tex: THREE.CanvasTexture,
  isColor: boolean,
  maxAniso: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.max(1, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

function rgbCss(r: number, g: number, b: number): string {
  return `rgb(${Math.round(Math.max(0, Math.min(255, r)))},${Math.round(Math.max(0, Math.min(255, g)))},${Math.round(Math.max(0, Math.min(255, b)))})`;
}

export interface DragonTextureSet {
  scaleMap: THREE.CanvasTexture;
  scaleBump: THREE.CanvasTexture;
  membraneMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createDragonTextures(
  baseRgb: readonly [number, number, number],
  darkRgb: readonly [number, number, number],
  membraneRgb: readonly [number, number, number],
  wingBoneRgb: readonly [number, number, number],
  maxAniso: number,
): DragonTextureSet {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const bc = document.createElement('canvas');
  bc.width = size;
  bc.height = size;
  const bctx = bc.getContext('2d')!;

  const br = baseRgb[0] * 255;
  const bg = baseRgb[1] * 255;
  const bb = baseRgb[2] * 255;
  const dr = darkRgb[0] * 255;
  const dg = darkRgb[1] * 255;
  const db = darkRgb[2] * 255;

  ctx.fillStyle = rgbCss(dr * 0.85, dg * 0.85, db * 0.85);
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = 'rgb(40,40,40)';
  bctx.fillRect(0, 0, size, size);

  const cols = 10;
  const rows = 12;
  const sw = size / cols;
  const sh = size / rows;
  const rnd = seededRand(Math.round(br * 13 + bg * 37 + bb * 7));

  for (let row = -1; row <= rows; row++) {
    for (let col = -1; col <= cols; col++) {
      const ox = col * sw + (row % 2 === 0 ? 0 : sw * 0.5);
      const oy = row * sh;
      const cx = ox + sw * 0.5;
      const cy = oy + sh * 0.5;
      const shade = 0.88 + rnd() * 0.24;

      const grad = ctx.createRadialGradient(cx, cy - sh * 0.2, 1, cx, cy, sw * 0.72);
      grad.addColorStop(0, rgbCss(br * shade * 1.12, bg * shade * 1.12, bb * shade * 1.12));
      grad.addColorStop(0.65, rgbCss(br * shade * 0.92, bg * shade * 0.92, bb * shade * 0.92));
      grad.addColorStop(1, rgbCss(dr * 0.78, dg * 0.78, db * 0.78));

      ctx.beginPath();
      ctx.moveTo(cx, oy - sh * 0.08);
      ctx.quadraticCurveTo(ox + sw * 1.05, cy, cx, oy + sh * 1.08);
      ctx.quadraticCurveTo(ox - sw * 0.05, cy, cx, oy - sh * 0.08);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = rgbCss(dr * 0.62, dg * 0.62, db * 0.62);
      ctx.lineWidth = 1.2;
      ctx.stroke();

      const bgrad = bctx.createRadialGradient(cx, cy - sh * 0.15, 1, cx, cy, sw * 0.66);
      bgrad.addColorStop(0, 'rgb(245,245,245)');
      bgrad.addColorStop(0.75, 'rgb(165,165,165)');
      bgrad.addColorStop(1, 'rgb(30,30,30)');
      bctx.beginPath();
      bctx.moveTo(cx, oy - sh * 0.05);
      bctx.quadraticCurveTo(ox + sw * 1.0, cy, cx, oy + sh * 1.05);
      bctx.quadraticCurveTo(ox, cy, cx, oy - sh * 0.05);
      bctx.closePath();
      bctx.fillStyle = bgrad;
      bctx.fill();
    }
  }

  const mc = document.createElement('canvas');
  mc.width = 256;
  mc.height = 256;
  const mctx = mc.getContext('2d')!;
  const mr = membraneRgb[0] * 255;
  const mg = membraneRgb[1] * 255;
  const mb = membraneRgb[2] * 255;
  const wr = wingBoneRgb[0] * 255;
  const wg = wingBoneRgb[1] * 255;
  const wb = wingBoneRgb[2] * 255;

  const mgrad = mctx.createLinearGradient(0, 0, 256, 256);
  mgrad.addColorStop(0, rgbCss(mr * 0.72, mg * 0.72, mb * 0.72));
  mgrad.addColorStop(0.45, rgbCss(mr * 1.05, mg * 1.05, mb * 1.05));
  mgrad.addColorStop(1, rgbCss(wr * 0.9, wg * 0.9, wb * 0.9));
  mctx.fillStyle = mgrad;
  mctx.fillRect(0, 0, 256, 256);

  mctx.strokeStyle = `rgba(${Math.round(wr * 0.7)},${Math.round(wg * 0.7)},${Math.round(wb * 0.7)},0.34)`;
  mctx.lineWidth = 2;
  for (let i = 0; i < 16; i++) {
    mctx.beginPath();
    mctx.moveTo(0, i * 18);
    mctx.bezierCurveTo(85, i * 16 + 10, 170, i * 14 - 8, 256, i * 16 + 6);
    mctx.stroke();
  }
  for (let i = 0; i < 420; i++) {
    const px = rnd() * 256;
    const py = rnd() * 256;
    mctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)';
    mctx.fillRect(px, py, 2, 2);
  }

  const scaleMap = configureTexture(new THREE.CanvasTexture(c), true, maxAniso, 2, 2);
  const scaleBump = configureTexture(new THREE.CanvasTexture(bc), false, maxAniso, 2, 2);
  const membraneMap = configureTexture(new THREE.CanvasTexture(mc), true, maxAniso, 1, 1);

  return {
    scaleMap,
    scaleBump,
    membraneMap,
    dispose: () => {
      scaleMap.dispose();
      scaleBump.dispose();
      membraneMap.dispose();
    },
  };
}

export interface WorldTextureSet {
  terrainMap: THREE.CanvasTexture;
  terrainBump: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  barkOrRockMap: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  pineMap: THREE.CanvasTexture;
  woodPlankMap: THREE.CanvasTexture;
  liquidMap: THREE.CanvasTexture;
  shadowSprite: THREE.CanvasTexture;
  particleSprite: THREE.CanvasTexture;
  smokeSprite: THREE.CanvasTexture;
  shockwaveSprite: THREE.CanvasTexture;
  dispose: () => void;
}

export function createWorldTextures(
  stufe: Stufe,
  maxAniso: number,
  isLowEnd = false,
): WorldTextureSet {
  const size = isLowEnd ? 256 : 512;
  const small = isLowEnd ? 128 : 256;
  const loopScale = isLowEnd ? 0.35 : 1.0;
  const rnd = seededRand(stufe === 'A1' ? 101 : stufe === 'A2' ? 202 : stufe === 'B1' ? 303 : 404);

  // --- 1. Terrain Albedo & Bump (organic weathered soil/snow/basalt) ---
  const tc = document.createElement('canvas');
  tc.width = size;
  tc.height = size;
  const tctx = tc.getContext('2d')!;
  const tb = document.createElement('canvas');
  tb.width = size;
  tb.height = size;
  const tbctx = tb.getContext('2d')!;

  if (stufe === 'A1') {
    tctx.fillStyle = '#2d4724';
    tctx.fillRect(0, 0, size, size);
    tbctx.fillStyle = '#808080';
    tbctx.fillRect(0, 0, size, size);
    const countA1 = Math.round(4200 * loopScale);
    for (let i = 0; i < countA1; i++) {
      const x = rnd() * size;
      const y = rnd() * size;
      const r = 1.5 + rnd() * 11;
      tctx.fillStyle =
        rnd() > 0.58
          ? `rgba(68,98,42,${0.14 + rnd() * 0.2})`
          : rnd() > 0.25
            ? `rgba(28,50,22,${0.16 + rnd() * 0.24})`
            : `rgba(92,76,46,${0.14 + rnd() * 0.16})`;
      tctx.beginPath();
      tctx.arc(x, y, r, 0, Math.PI * 2);
      tctx.fill();
      const b = Math.round(70 + rnd() * 135);
      tbctx.fillStyle = `rgba(${b},${b},${b},0.28)`;
      tbctx.fillRect(x, y, r * 0.9, r * 0.7);
    }
  } else if (stufe === 'A2') {
    tctx.fillStyle = '#c4d5e4';
    tctx.fillRect(0, 0, size, size);
    tbctx.fillStyle = '#808080';
    tbctx.fillRect(0, 0, size, size);
    const countA2 = Math.round(2800 * loopScale);
    for (let i = 0; i < countA2; i++) {
      const x = rnd() * size;
      const y = rnd() * size;
      const w = 14 + rnd() * 44;
      const h = 3 + rnd() * 12;
      tctx.fillStyle =
        rnd() > 0.48
          ? `rgba(235,244,252,${0.22 + rnd() * 0.28})`
          : `rgba(116,146,178,${0.14 + rnd() * 0.22})`;
      tctx.fillRect(x, y, w, h);
      const b = Math.round(95 + rnd() * 125);
      tbctx.fillStyle = `rgba(${b},${b},${b},0.22)`;
      tbctx.fillRect(x, y, w, h);
    }
  } else if (stufe === 'B1') {
    tctx.fillStyle = '#3f5f3c';
    tctx.fillRect(0, 0, size, size);
    tbctx.fillStyle = '#808080';
    tbctx.fillRect(0, 0, size, size);
    const countB1 = Math.round(3200 * loopScale);
    for (let i = 0; i < countB1; i++) {
      const x = rnd() * size;
      const y = rnd() * size;
      const r = 2 + rnd() * 12;
      tctx.fillStyle =
        rnd() > 0.42
          ? `rgba(88,118,64,${0.18 + rnd() * 0.18})`
          : `rgba(68,86,98,${0.14 + rnd() * 0.18})`;
      tctx.beginPath();
      tctx.arc(x, y, r, 0, Math.PI * 2);
      tctx.fill();
      const b = Math.round(80 + rnd() * 115);
      tbctx.fillStyle = `rgba(${b},${b},${b},0.25)`;
      tbctx.fillRect(x, y, r, r);
    }
  } else {
    tctx.fillStyle = '#241d1d';
    tctx.fillRect(0, 0, size, size);
    tbctx.fillStyle = '#707070';
    tbctx.fillRect(0, 0, size, size);
    const countB2 = Math.round(3600 * loopScale);
    for (let i = 0; i < countB2; i++) {
      const x = rnd() * size;
      const y = rnd() * size;
      const r = 2 + rnd() * 13;
      tctx.fillStyle =
        rnd() > 0.86
          ? `rgba(92,48,30,${0.2 + rnd() * 0.2})`
          : rnd() > 0.42
            ? `rgba(26,20,22,${0.32 + rnd() * 0.28})`
            : `rgba(56,42,40,${0.2 + rnd() * 0.24})`;
      tctx.beginPath();
      tctx.arc(x, y, r, 0, Math.PI * 2);
      tctx.fill();
      const b = Math.round(50 + rnd() * 170);
      tbctx.fillStyle = `rgba(${b},${b},${b},0.3)`;
      tbctx.fillRect(x, y, r, r);
    }
  }

  // --- 2. Weathered Ashlar Masonry & Mortar Bump (512x512) ---
  const sc = document.createElement('canvas');
  sc.width = size;
  sc.height = size;
  const sctx = sc.getContext('2d')!;
  const sb = document.createElement('canvas');
  sb.width = size;
  sb.height = size;
  const sbctx = sb.getContext('2d')!;

  const stoneBase =
    stufe === 'A1'
      ? '#666b5e'
      : stufe === 'A2'
        ? '#9eb7ce'
        : stufe === 'B1'
          ? '#cbc8c0'
          : '#2e2729';
  sctx.fillStyle = stoneBase;
  sctx.fillRect(0, 0, size, size);
  sbctx.fillStyle = '#383838';
  sbctx.fillRect(0, 0, size, size);

  const rowH = 32;
  const rows = size / rowH;
  for (let row = 0; row < rows; row++) {
    const y = row * rowH;
    const offset = row % 2 === 0 ? 0 : 32;
    for (let col = -1; col < 10; col++) {
      const bw = 54 + Math.floor(rnd() * 18);
      const x = col * 64 + offset;
      const v = Math.round((rnd() - 0.5) * 34);
      sctx.fillStyle =
        v > 0 ? `rgba(255,250,240,${v / 220})` : `rgba(0,0,0,${-v / 145})`;
      sctx.fillRect(x + 2, y + 2, bw - 4, rowH - 4);
      // Beveled stone highlight & shadow edges
      sctx.fillStyle = 'rgba(255,255,255,0.08)';
      sctx.fillRect(x + 2, y + 2, bw - 4, 3);
      sctx.fillStyle = 'rgba(0,0,0,0.18)';
      sctx.fillRect(x + 2, y + rowH - 5, bw - 4, 3);
      sctx.strokeStyle = 'rgba(10,10,12,0.42)';
      sctx.lineWidth = 2.5;
      sctx.strokeRect(x + 1, y + 1, bw - 2, rowH - 2);

      // Matching deep mortar bump
      const bl = Math.round(165 + rnd() * 65);
      sbctx.fillStyle = `rgb(${bl},${bl},${bl})`;
      sbctx.fillRect(x + 3, y + 3, bw - 6, rowH - 6);
    }
  }
  // Weathering pits, moss/frost/soot speckles
  const countStoneDots = Math.round(1800 * loopScale);
  for (let i = 0; i < countStoneDots; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = 1 + rnd() * 3.5;
    if (stufe === 'A1' && rnd() > 0.72) {
      sctx.fillStyle = `rgba(52,82,36,${0.12 + rnd() * 0.22})`;
    } else if (stufe === 'A2' && rnd() > 0.65) {
      sctx.fillStyle = `rgba(226,242,255,${0.14 + rnd() * 0.22})`;
    } else {
      sctx.fillStyle = rnd() > 0.5 ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.06)';
    }
    sctx.fillRect(x, y, r, r);
    const g = rnd() > 0.5 ? 210 : 75;
    sbctx.fillStyle = `rgba(${g},${g},${g},0.22)`;
    sbctx.fillRect(x, y, r, r);
  }

  // --- 3. Realistic Bark / Stratified Rock Albedo & Bump (512x512) ---
  const kc = document.createElement('canvas');
  kc.width = size;
  kc.height = size;
  const kctx = kc.getContext('2d')!;
  const kb = document.createElement('canvas');
  kb.width = size;
  kb.height = size;
  const kbctx = kb.getContext('2d')!;

  kctx.fillStyle =
    stufe === 'A1'
      ? '#3f2c1f'
      : stufe === 'A2'
        ? '#68829a'
        : stufe === 'B1'
          ? '#655f58'
          : '#221c1e';
  kctx.fillRect(0, 0, size, size);
  kbctx.fillStyle = '#808080';
  kbctx.fillRect(0, 0, size, size);

  const countBarkLines = Math.round(160 * loopScale);
  for (let i = 0; i < countBarkLines; i++) {
    const x = rnd() * size;
    const lw = 1.2 + rnd() * 5.2;
    const dark = rnd() > 0.45;
    kctx.strokeStyle = dark ? 'rgba(0,0,0,0.34)' : 'rgba(255,244,230,0.09)';
    kctx.lineWidth = lw;
    kctx.beginPath();
    kctx.moveTo(x, 0);
    kctx.bezierCurveTo(
      x + (rnd() - 0.5) * 28,
      size * 0.35,
      x + (rnd() - 0.5) * 28,
      size * 0.7,
      x + (rnd() - 0.5) * 14,
      size,
    );
    kctx.stroke();

    kbctx.strokeStyle = dark ? 'rgba(30,30,30,0.55)' : 'rgba(220,220,220,0.42)';
    kbctx.lineWidth = lw;
    kbctx.stroke();
  }

  // --- 4. Rich Conifer / Pine Needle Texture (replaces flat green cones!) ---
  const pc = document.createElement('canvas');
  pc.width = small;
  pc.height = small;
  const pctx = pc.getContext('2d')!;
  pctx.fillStyle = stufe === 'A2' ? '#253d4e' : '#1e351c';
  pctx.fillRect(0, 0, small, small);
  const countNeedles = Math.round(2400 * loopScale);
  for (let i = 0; i < countNeedles; i++) {
    const x = rnd() * small;
    const y = rnd() * small;
    const len = 4 + rnd() * 10;
    const ang = -Math.PI / 2 + (rnd() - 0.5) * 1.4;
    if (stufe === 'A2') {
      pctx.strokeStyle =
        rnd() > 0.62
          ? `rgba(196,220,238,${0.32 + rnd() * 0.3})`
          : `rgba(42,72,92,${0.4 + rnd() * 0.35})`;
    } else {
      const h = 88 + rnd() * 34;
      const l = 16 + rnd() * 24;
      pctx.strokeStyle = `hsla(${h}, 42%, ${l}%, 0.65)`;
    }
    pctx.lineWidth = 1.2 + rnd() * 1.5;
    pctx.beginPath();
    pctx.moveTo(x, y);
    pctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    pctx.stroke();
  }

  // --- 5. Weathered Timber Plank Texture (256x256) ---
  const wc = document.createElement('canvas');
  wc.width = small;
  wc.height = small;
  const wctx = wc.getContext('2d')!;
  wctx.fillStyle = '#5c3c24';
  wctx.fillRect(0, 0, small, small);
  for (let p = 0; p < 8; p++) {
    const py = p * 32;
    const tint = Math.round((rnd() - 0.5) * 26);
    wctx.fillStyle = rgbCss(96 + tint, 62 + tint * 0.7, 36 + tint * 0.5);
    wctx.fillRect(0, py + 1, small, 30);
    for (let g = 0; g < 18; g++) {
      wctx.strokeStyle = rnd() > 0.5 ? 'rgba(0,0,0,0.16)' : 'rgba(255,215,170,0.06)';
      wctx.lineWidth = 1;
      wctx.beginPath();
      wctx.moveTo(0, py + rnd() * 30);
      wctx.lineTo(small, py + rnd() * 30);
      wctx.stroke();
    }
    wctx.fillStyle = 'rgba(0,0,0,0.45)';
    wctx.fillRect(0, py, small, 2);
  }

  // --- 6. Water / Lava / Ice liquid map ---
  const lc = document.createElement('canvas');
  lc.width = small;
  lc.height = small;
  const lctx = lc.getContext('2d')!;
  if (stufe === 'B2') {
    lctx.fillStyle = '#481408';
    lctx.fillRect(0, 0, small, small);
    for (let i = 0; i < 42; i++) {
      const y = rnd() * small;
      const g = lctx.createLinearGradient(0, y, small, y + 18);
      g.addColorStop(0, 'rgba(255,130,30,0.05)');
      g.addColorStop(0.5, i % 3 === 0 ? 'rgba(255,210,80,0.85)' : 'rgba(235,88,20,0.75)');
      g.addColorStop(1, 'rgba(255,110,20,0.05)');
      lctx.strokeStyle = g;
      lctx.lineWidth = 4 + rnd() * 14;
      lctx.beginPath();
      lctx.moveTo(0, y);
      lctx.bezierCurveTo(85, y + (rnd() - 0.5) * 32, 170, y + (rnd() - 0.5) * 32, small, y);
      lctx.stroke();
    }
  } else if (stufe === 'A2') {
    lctx.fillStyle = '#8cc0df';
    lctx.fillRect(0, 0, small, small);
    lctx.strokeStyle = 'rgba(255,255,255,0.45)';
    for (let i = 0; i < 36; i++) {
      lctx.lineWidth = 1 + rnd() * 2;
      lctx.beginPath();
      const sx = rnd() * small;
      const sy = rnd() * small;
      lctx.moveTo(sx, sy);
      lctx.lineTo(sx + (rnd() - 0.5) * 90, sy + (rnd() - 0.5) * 90);
      lctx.stroke();
    }
  } else {
    lctx.fillStyle = stufe === 'A1' ? '#2c7288' : '#3a86b8';
    lctx.fillRect(0, 0, small, small);
    for (let i = 0; i < 48; i++) {
      const x = rnd() * small;
      const y = rnd() * small;
      lctx.strokeStyle = 'rgba(215,244,255,0.22)';
      lctx.lineWidth = 1.5 + rnd() * 2;
      lctx.beginPath();
      lctx.arc(x, y, 8 + rnd() * 24, 0, Math.PI * 1.15);
      lctx.stroke();
    }
  }

  // --- 7. Soft Radial Contact Shadow ---
  const shc = document.createElement('canvas');
  shc.width = 128;
  shc.height = 128;
  const shctx = shc.getContext('2d')!;
  const shg = shctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  shg.addColorStop(0, 'rgba(0,0,0,0.68)');
  shg.addColorStop(0.5, 'rgba(0,0,0,0.28)');
  shg.addColorStop(1, 'rgba(0,0,0,0)');
  shctx.fillStyle = shg;
  shctx.fillRect(0, 0, 128, 128);

  // --- 8. Soft Glow Particle Sprite ---
  const ptc = document.createElement('canvas');
  ptc.width = 64;
  ptc.height = 64;
  const ptctx = ptc.getContext('2d')!;
  const ptg = ptctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  ptg.addColorStop(0, 'rgba(255,255,255,1)');
  ptg.addColorStop(0.32, 'rgba(255,255,255,0.72)');
  ptg.addColorStop(1, 'rgba(255,255,255,0)');
  ptctx.fillStyle = ptg;
  ptctx.fillRect(0, 0, 64, 64);

  // --- 9. Soft Billowing Smoke / Mist Puff Sprite ---
  const smc = document.createElement('canvas');
  smc.width = 128;
  smc.height = 128;
  const smctx = smc.getContext('2d')!;
  for (let i = 0; i < 6; i++) {
    const ox = 64 + (rnd() - 0.5) * 28;
    const oy = 64 + (rnd() - 0.5) * 28;
    const rr = 28 + rnd() * 20;
    const sg = smctx.createRadialGradient(ox, oy, 2, ox, oy, rr);
    sg.addColorStop(0, 'rgba(232,236,240,0.45)');
    sg.addColorStop(0.55, 'rgba(206,214,222,0.18)');
    sg.addColorStop(1, 'rgba(200,208,216,0)');
    smctx.fillStyle = sg;
    smctx.fillRect(0, 0, 128, 128);
  }

  // --- 10. Sonic Boost Shockwave Ring Sprite ---
  const rwc = document.createElement('canvas');
  rwc.width = small;
  rwc.height = small;
  const rwctx = rwc.getContext('2d')!;
  const rwh = small / 2;
  const rwg = rwctx.createRadialGradient(rwh, rwh, rwh * 0.56, rwh, rwh, rwh * 0.98);
  rwg.addColorStop(0, 'rgba(255,255,255,0)');
  rwg.addColorStop(0.35, 'rgba(255,255,255,0.22)');
  rwg.addColorStop(0.62, 'rgba(255,255,255,0.95)');
  rwg.addColorStop(0.76, 'rgba(255,255,255,0.42)');
  rwg.addColorStop(1, 'rgba(255,255,255,0)');
  rwctx.fillStyle = rwg;
  rwctx.fillRect(0, 0, small, small);

  const terrainMap = configureTexture(new THREE.CanvasTexture(tc), true, maxAniso, 16, 16);
  const terrainBump = configureTexture(new THREE.CanvasTexture(tb), false, maxAniso, 16, 16);
  const stoneMap = configureTexture(new THREE.CanvasTexture(sc), true, maxAniso, 2, 2);
  const stoneBump = configureTexture(new THREE.CanvasTexture(sb), false, maxAniso, 2, 2);
  const barkOrRockMap = configureTexture(new THREE.CanvasTexture(kc), true, maxAniso, 2, 3);
  const barkBump = configureTexture(new THREE.CanvasTexture(kb), false, maxAniso, 2, 3);
  const pineMap = configureTexture(new THREE.CanvasTexture(pc), true, maxAniso, 3, 2);
  const woodPlankMap = configureTexture(new THREE.CanvasTexture(wc), true, maxAniso, 2, 2);
  const liquidMap = configureTexture(new THREE.CanvasTexture(lc), true, maxAniso, 4, 4);
  const shadowSprite = new THREE.CanvasTexture(shc);
  const particleSprite = new THREE.CanvasTexture(ptc);
  particleSprite.colorSpace = THREE.SRGBColorSpace;
  const smokeSprite = new THREE.CanvasTexture(smc);
  smokeSprite.colorSpace = THREE.SRGBColorSpace;
  const shockwaveSprite = new THREE.CanvasTexture(rwc);
  shockwaveSprite.colorSpace = THREE.SRGBColorSpace;

  return {
    terrainMap,
    terrainBump,
    stoneMap,
    stoneBump,
    barkOrRockMap,
    barkBump,
    pineMap,
    woodPlankMap,
    liquidMap,
    shadowSprite,
    particleSprite,
    smokeSprite,
    shockwaveSprite,
    dispose: () => {
      terrainMap.dispose();
      terrainBump.dispose();
      stoneMap.dispose();
      stoneBump.dispose();
      barkOrRockMap.dispose();
      barkBump.dispose();
      pineMap.dispose();
      woodPlankMap.dispose();
      liquidMap.dispose();
      shadowSprite.dispose();
      particleSprite.dispose();
      smokeSprite.dispose();
      shockwaveSprite.dispose();
    },
  };
}
