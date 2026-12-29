import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronRight, Star } from 'lucide-react';
import type { Stufe } from '@pruefung/core';
import { DRAGONS } from '../lib/dragons';
import { KINGDOM_ORDER, KINGDOMS } from '../lib/kingdoms';
import { getKingdomSummary } from '../lib/kingdomProgress';
import { createDragonModel3D, type DragonRig3D } from '../three/dragonModel3D';
import { detectSoftwareGl } from '../three/DragonFlightEngine';
import { KINGDOM_PALETTES_3D } from '../three/kingdomWorld3D';

interface Props {
  activeStufe: Stufe;
  progressVersion: number;
  onEnterKingdom: (stufe: Stufe) => void;
}

const SANCTUARY_POSITIONS: Record<Stufe, [number, number]> = {
  A1: [-15, -4],
  A2: [-5, -10],
  B1: [5, -10],
  B2: [15, -4],
};

/**
 * Explorable 3D Dragon Sanctuary Hub showcasing all four articulated 3D dragon
 * models (Green, White, Blue, Red) hovering/perched before their glowing kingdom portals.
 */
export function DragonHub3D({
  activeStufe,
  progressVersion,
  onEnterKingdom,
}: Props) {
  const [focusedId, setFocusedId] = useState<Stufe>(activeStufe);
  const focusedRef = useRef<Stufe>(focusedId);
  focusedRef.current = focusedId;
  const mountRef = useRef<HTMLDivElement>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  void progressVersion;

  const summaries = KINGDOM_ORDER.map((id) => getKingdomSummary(id));
  const totalCompleted = summaries.reduce((s, k) => s + k.completedCount, 0);
  const totalStages = summaries.reduce((s, k) => s + k.totalStages, 0);
  const totalStars = summaries.reduce((s, k) => s + k.totalStars, 0);

  const focused = KINGDOMS[focusedId];
  const focusedSummary = getKingdomSummary(focusedId);
  const focusedPct =
    focusedSummary.totalStages > 0
      ? Math.round((focusedSummary.completedCount / focusedSummary.totalStages) * 100)
      : 0;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = Math.max(2, container.clientWidth || window.innerWidth);
    const height = Math.max(2, container.clientHeight || window.innerHeight);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x162230);
    scene.fog = new THREE.FogExp2(0x162230, 0.014);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.5, 220);
    camera.position.set(0, 7.5, 19);

    const hemi = new THREE.HemisphereLight(0xaad4ff, 0x263240, 1.0);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff2dc, 2.2);
    key.position.set(18, 28, 20);
    if (!isSoftwareGl) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
    }
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x6db6ff, 0.9);
    rim.position.set(-16, 12, -24);
    scene.add(rim);

    // Floating Sanctuary Terrace Platform
    const islandGeo = new THREE.CylinderGeometry(28, 16, 9, 24);
    const islandMat = new THREE.MeshStandardMaterial({
      color: 0x2e3c4c,
      roughness: 0.78,
      metalness: 0.14,
    });
    const island = new THREE.Mesh(islandGeo, islandMat);
    island.position.set(0, -4.8, -6);
    island.receiveShadow = true;
    scene.add(island);

    const trimGeo = new THREE.TorusGeometry(27.8, 0.36, 8, 48);
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xd4b26a,
      roughness: 0.3,
      metalness: 0.8,
    });
    const trim = new THREE.Mesh(trimGeo, trimMat);
    trim.rotation.x = Math.PI / 2;
    trim.position.set(0, -0.35, -6);
    scene.add(trim);

    // Ambient starry dome motes
    const starCount = 260;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 160;
      starPos[i * 3 + 1] = 6 + Math.random() * 58;
      starPos[i * 3 + 2] = -25 - Math.random() * 85;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xdceeff,
      size: 0.55,
      transparent: true,
      opacity: 0.7,
    });
    scene.add(new THREE.Points(starGeo, starMat));

    // Four glowing Kingdom Portals + their real articulated 3D Dragon guardians
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const dragons: Record<Stufe, DragonRig3D> = {} as Record<Stufe, DragonRig3D>;
    const portalRings: THREE.Mesh[] = [];
    const portalMaterials: THREE.Material[] = [];
    const portalGeos: THREE.BufferGeometry[] = [];
    const portalTextures: THREE.Texture[] = [];
    const pedestalLights: Record<Stufe, THREE.PointLight> = {} as Record<Stufe, THREE.PointLight>;
    const texLoader = new THREE.TextureLoader();

    const archGeo = new THREE.TorusGeometry(3.6, 0.34, 10, 28, Math.PI);
    const discGeo = new THREE.CircleGeometry(3.4, 28);
    const pedGeo = new THREE.CylinderGeometry(3.1, 3.6, 0.7, 16);
    portalGeos.push(archGeo, discGeo, pedGeo);

    for (const id of KINGDOM_ORDER) {
      const [px, pz] = SANCTUARY_POSITIONS[id];
      const pal = KINGDOM_PALETTES_3D[id];

      const pedMat = new THREE.MeshStandardMaterial({
        color: 0x3b4858,
        roughness: 0.65,
        metalness: 0.2,
      });
      const ped = new THREE.Mesh(pedGeo, pedMat);
      ped.position.set(px, 0.1, pz);
      ped.receiveShadow = true;
      scene.add(ped);

      const archMat = new THREE.MeshStandardMaterial({
        color: pal.accentColor,
        emissive: pal.accentColor,
        emissiveIntensity: 0.45,
        roughness: 0.28,
        metalness: 0.55,
      });
      const arch = new THREE.Mesh(archGeo, archMat);
      arch.position.set(px, 0.3, pz - 2.6);
      arch.lookAt(0, 0.3, 18);
      scene.add(arch);
      portalRings.push(arch);

      const mapTex = texLoader.load(KINGDOMS[id].mapImage, (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.needsUpdate = true;
      });
      portalTextures.push(mapTex);

      const discMat = new THREE.MeshBasicMaterial({
        map: mapTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
      });
      const disc = new THREE.Mesh(discGeo, discMat);
      disc.position.set(px, 2.0, pz - 2.6);
      disc.lookAt(0, 2.0, 18);
      scene.add(disc);
      portalMaterials.push(pedMat, archMat, discMat);

      const pLight = new THREE.PointLight(pal.accentColor, 2.6, 18, 1.5);
      pLight.position.set(px, 3.5, pz + 1.4);
      scene.add(pLight);
      pedestalLights[id] = pLight;

      const rig = createDragonModel3D(id, maxAniso);
      rig.setUpright(true);
      rig.root.scale.setScalar(0.86);
      rig.root.position.set(px, 2.75, pz + 0.55);
      // Full-3D dragon faces -Z locally — rotateY(PI) after lookAt turns face & outfit toward camera!
      rig.root.lookAt(0, 2.8, 19);
      rig.root.rotateY(Math.PI);
      scene.add(rig.root);
      dragons[id] = rig;
    }

    const camTargetPos = new THREE.Vector3();
    const camTargetLook = new THREE.Vector3();
    const curLook = new THREE.Vector3(0, 2.6, -8);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, clock.getDelta()));
      const elapsed = clock.elapsedTime;
      const fid = focusedRef.current;
      const [fx, fz] = SANCTUARY_POSITIONS[fid];

      // Smoothly glide camera to frame the focused dragon + adjacent realms
      camTargetPos.set(
        fx * 0.52 + Math.sin(elapsed * 0.25) * 1.4,
        6.2 + Math.sin(elapsed * 0.4) * 0.35,
        14.8,
      );
      camTargetLook.set(fx * 0.72, 2.8, fz + 0.5);

      camera.position.x = THREE.MathUtils.damp(camera.position.x, camTargetPos.x, 3.8, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, camTargetPos.y, 3.8, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, camTargetPos.z, 3.8, dt);
      curLook.x = THREE.MathUtils.damp(curLook.x, camTargetLook.x, 4.5, dt);
      curLook.y = THREE.MathUtils.damp(curLook.y, camTargetLook.y, 4.5, dt);
      curLook.z = THREE.MathUtils.damp(curLook.z, camTargetLook.z, 4.5, dt);
      camera.lookAt(curLook);

      for (const id of KINGDOM_ORDER) {
        const rig = dragons[id];
        const isSel = id === fid;
        const [px, pz] = SANCTUARY_POSITIONS[id];
        const targetY = isSel ? 3.25 : 2.15;
        rig.root.position.y = THREE.MathUtils.damp(
          rig.root.position.y,
          targetY + Math.sin(elapsed * 1.6 + px) * 0.16,
          4.0,
          dt,
        );
        const targetScale = isSel ? 1.12 : 0.92;
        const curS = THREE.MathUtils.damp(rig.root.scale.x, targetScale, 4.5, dt);
        rig.root.scale.setScalar(curS);
        rig.update(
          dt,
          elapsed,
          isSel ? 'hover' : 'idle',
          isSel ? 0.35 : 0,
          0,
          Math.sin(elapsed * 0.6 + pz) * 0.15,
          0,
        );
        rig.setCameraPosition?.(camera.position);
        pedestalLights[id].intensity = THREE.MathUtils.damp(
          pedestalLights[id].intensity,
          isSel ? 6.2 : 1.6,
          4.5,
          dt,
        );
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    const ro = new ResizeObserver(() => {
      const nw = Math.max(2, container.clientWidth || window.innerWidth);
      const nh = Math.max(2, container.clientHeight || window.innerHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh, false);
    });
    ro.observe(container);

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      ro.disconnect();
      for (const id of KINGDOM_ORDER) dragons[id].dispose();
      islandGeo.dispose();
      islandMat.dispose();
      trimGeo.dispose();
      trimMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      portalGeos.forEach((g) => g.dispose());
      portalMaterials.forEach((m) => m.dispose());
      portalTextures.forEach((t) => t.dispose());
      portalRings.length = 0;
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <section
      className="dk3d-hub"
      aria-label="Dragon Kingdom 3D"
      style={{ '--active-accent': focused.theme.accent } as React.CSSProperties}
    >
      {/* Full-viewport 3D Sanctuary Canvas */}
      <div
        ref={mountRef}
        className="dk3d-hub__canvas"
        aria-label="3D Drachen-Heiligtum"
      />
      {webglFailed && (
        <div className="dk3d-hub__fallback">
          <img
            src={focused.mapImage}
            alt={focused.name}
            referrerPolicy="no-referrer"
          />
        </div>
      )}

      {/* Minimal Top Overlay */}
      <div className="dk3d-hub__top">
        <h1 className="dk3d-hub__title">Dragon Kingdom</h1>
        <p className="dk3d-hub__stats tabular-nums">
          <span>
            {totalCompleted}/{totalStages} Etappen
          </span>
          <span aria-hidden="true">·</span>
          <span className="dk3d-hub__stars">
            <Star size={14} fill="#f2c45a" stroke="#f2c45a" aria-hidden="true" />
            {totalStars}
          </span>
        </p>
      </div>

      {/* Unified Bottom Dock — Zero viewport occlusion, crisp realm switcher + Enter CTA */}
      <div className="dk3d-hub__dock">
        <div className="dk3d-hub__realms" role="tablist" aria-label="Königreiche">
          {KINGDOM_ORDER.map((id) => {
            const k = KINGDOMS[id];
            const d = DRAGONS[id];
            const s = getKingdomSummary(id);
            const active = id === focusedId;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`dk3d-realm-tab ${active ? 'dk3d-realm-tab--active' : ''}`}
                style={{ '--tab-accent': k.theme.accent } as React.CSSProperties}
                onMouseEnter={() => setFocusedId(id)}
                onFocus={() => setFocusedId(id)}
                onClick={() => setFocusedId(id)}
              >
                <span className="dk3d-realm-tab__code">{id}</span>
                <span className="dk3d-realm-tab__info">
                  <strong>{d.name}</strong>
                  <span className="tabular-nums">
                    {s.completedCount}/{s.totalStages}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="dk3d-hub__cta-row">
          <div className="dk3d-hub__summary">
            <strong>{focused.name}</strong>
            <span className="tabular-nums">
              {focused.subtitle} · {focusedPct}%
            </span>
          </div>
          <button
            type="button"
            className="dk3d-hub__enter"
            style={{ background: focused.theme.accent } as React.CSSProperties}
            onClick={() => onEnterKingdom(focused.id)}
          >
            <span>Betreten</span>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
