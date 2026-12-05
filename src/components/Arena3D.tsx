import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BOSSES, SEALS } from '../data/grimoire';
import type { BattleEngine } from '../engine/battleEngine';
import {
  buildBossRig3D,
  buildMageRig,
  create3DHandRig,
  createRuneFloorTexture,
  createSkyDome,
  createSoftGlowTexture,
  update3DHandFromLandmarks,
  update3DHandPresetPose,
  type BossRig3D,
  type HandRig3D,
  type MageRig3D,
} from '../three/models';
import { buildCustomGlbBossRig, type CustomBossRig3D } from '../three/bossLoader';
import { spellSynth } from '../audio/spellSynth';
import type { AimState, CameraMode, HandTelemetry, RoomPlayer, SealId } from '../types/game';

interface Arena3DProps {
  engine: BattleEngine;
  theme: 'light' | 'dark';
  cameraMode: CameraMode;
  handRef: MutableRefObject<HandTelemetry>;
  teammatesRef: MutableRefObject<RoomPlayer[]>;
  castProgressRef: MutableRefObject<number>;
  aimStateRef: MutableRefObject<AimState>;
  localPlayerColor: string;
}

interface Particle3D {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
}

interface Shockwave3D {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  maxScale: number;
}

// Semicircle positions for up to 3 remote co-op teammates flanking the local player at (0, 0, 5.2)
const TEAMMATE_SPOTS: Array<[number, number]> = [
  [-3.85, 4.35],
  [3.85, 4.35],
  [-6.2, 2.2],
  [6.2, 2.2],
];

function createProjectileMesh(
  element: SealId | 'arcane',
  colorHex: string,
  isUltimate: boolean,
  fromBoss: boolean,
  glowTex: THREE.CanvasTexture
): THREE.Group {
  const g = new THREE.Group();
  const col = new THREE.Color(colorHex);

  if (element === 'thunder' && !fromBoss) {
    const spear = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 2.0, 20),
      new THREE.MeshBasicMaterial({ color: 0xfff5c0 })
    );
    spear.rotation.x = -Math.PI / 2;
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.45, 0.045, 16, 40),
      new THREE.MeshBasicMaterial({ color: col })
    );
    g.add(spear, halo);
  } else {
    const r = isUltimate ? 0.62 : fromBoss ? 0.5 : 0.34;
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(r, 28, 22),
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        emissive: col,
        emissiveIntensity: 1.5,
        roughness: 0.08,
        clearcoat: 1.0,
      })
    );
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(r * 1.4, 0.032, 14, 48),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.78 })
    );
    g.add(core, ring);
  }

  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: col,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const gScale = isUltimate ? 3.2 : 2.1;
  glow.scale.set(gScale, gScale, 1);
  g.add(glow);

  const light = new THREE.PointLight(col, isUltimate ? 6 : 3.5, 9);
  g.add(light);
  return g;
}

export function Arena3D({
  engine,
  theme,
  cameraMode,
  handRef,
  teammatesRef,
  castProgressRef,
  aimStateRef,
  localPlayerColor,
}: Arena3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hudCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const mouseRef = useRef({ x: 0, y: 0, screenX: 0.5, screenY: 0.44, lastMoveAt: 0 });
  const cameraModeRef = useRef<CameraMode>(cameraMode);
  cameraModeRef.current = cameraMode;

  useEffect(() => {
    const container = containerRef.current;
    const hudCanvas = hudCanvasRef.current;
    if (!container || !hudCanvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('瀏覽器未啟用 WebGL，請確認硬體加速設定。');
      return;
    }

    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.domElement.className = 'arena-webgl-canvas';
    container.insertBefore(renderer.domElement, hudCanvas);

    // ---- Scene, Studio IBL Environment Reflections, Crimson-Gold Twilight Sky & Fog ----
    const scene = new THREE.Scene();
    const bgHex = theme === 'dark' ? 0x100918 : 0x140c1f;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(0x140b1d, 0.017);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.72;

    const glowTex = createSoftGlowTexture();
    const skyDome = createSkyDome();
    scene.add(skyDome);

    const camera = new THREE.PerspectiveCamera(54, 16 / 9, 0.1, 120);
    camera.position.set(0, 4.2, 11.2);
    const camLookTarget = new THREE.Vector3(0, 2.3, -4.5);

    // ---- Warm-vs-Cool Cinema Lighting (Gold Key + Cool Moonlight Rim + Crimson Horizon) ----
    const hemi = new THREE.HemisphereLight(0xffd7a8, 0x1d1126, 1.05);
    scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xffe6bd, 1.55);
    dirLight.position.set(7, 15, 10);
    scene.add(dirLight);

    const rimLight = new THREE.DirectionalLight(0x78aaff, 0.85);
    rimLight.position.set(-9, 7, -11);
    scene.add(rimLight);

    const horizonGlowLight = new THREE.PointLight(0xe86a4a, 6.5, 36);
    horizonGlowLight.position.set(0, 6.5, -15.5);
    scene.add(horizonGlowLight);

    const bossLight = new THREE.PointLight(0xd94826, 8, 22);
    bossLight.position.set(0, 3.4, -4.8);
    scene.add(bossLight);

    const castLight = new THREE.PointLight(0xf5c46b, 2.8, 12);
    castLight.position.set(0, 2.0, 4.6);
    scene.add(castLight);

    // ---- Grand Obsidian-Lacquer & Brushed-Gold Tiered Sanctum Dais ----
    const platformMat = new THREE.MeshPhysicalMaterial({
      color: 0x130e1c,
      roughness: 0.28,
      metalness: 0.65,
      clearcoat: 0.65,
      clearcoatRoughness: 0.22,
    });
    const goldMat = new THREE.MeshPhysicalMaterial({
      color: 0xe6b862,
      emissive: 0x7c4a12,
      emissiveIntensity: 0.45,
      metalness: 0.92,
      roughness: 0.22,
      clearcoat: 0.5,
    });
    const lacquerRedMat = new THREE.MeshPhysicalMaterial({
      color: 0x8f1d28,
      emissive: 0x2c070c,
      emissiveIntensity: 0.35,
      roughness: 0.26,
      metalness: 0.32,
      clearcoat: 0.75,
    });

    const upperDeck = new THREE.Mesh(new THREE.CylinderGeometry(10.2, 10.75, 0.64, 64), platformMat);
    upperDeck.position.y = -0.32;
    const lowerDeck = new THREE.Mesh(new THREE.CylinderGeometry(11.4, 12.6, 0.92, 64), platformMat);
    lowerDeck.position.y = -1.08;
    scene.add(upperDeck, lowerDeck);

    // Double beveled Brushed-Gold perimeter inlays
    const trimRing = new THREE.Mesh(new THREE.TorusGeometry(10.18, 0.095, 16, 96), goldMat);
    trimRing.rotation.x = Math.PI / 2;
    trimRing.position.y = 0.02;
    const outerTrimRing = new THREE.Mesh(new THREE.TorusGeometry(11.35, 0.075, 14, 96), goldMat);
    outerTrimRing.rotation.x = Math.PI / 2;
    outerTrimRing.position.y = -0.62;
    scene.add(trimRing, outerTrimRing);

    const runeTex = createRuneFloorTexture(renderer.capabilities.getMaxAnisotropy());
    const runeFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(18.2, 18.2),
      new THREE.MeshBasicMaterial({
        map: runeTex,
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    runeFloor.rotation.x = -Math.PI / 2;
    runeFloor.position.y = 0.03;
    scene.add(runeFloor);

    // ---- Grand Ceremonial Crimson-Gold Torii Sanctum Archway behind the Boss ----
    const toriiGroup = new THREE.Group();
    toriiGroup.position.set(0, -0.4, -13.6);
    const tColGeo = new THREE.CylinderGeometry(0.42, 0.56, 11.4, 24);
    const tBaseGeo = new THREE.CylinderGeometry(0.76, 0.86, 1.1, 24);
    for (const side of [-1, 1]) {
      const col = new THREE.Mesh(tColGeo, lacquerRedMat);
      col.position.set(side * 5.2, 5.7, 0);
      const base = new THREE.Mesh(tBaseGeo, platformMat);
      base.position.set(side * 5.2, 0.55, 0);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.08, 12, 32), goldMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(side * 5.2, 1.15, 0);
      toriiGroup.add(col, base, collar);
    }
    // Upper Kasagi lintel & lower Nuki tie-beam with brushed-gold trim
    const topBeam = new THREE.Mesh(new THREE.BoxGeometry(14.8, 0.72, 0.92), lacquerRedMat);
    topBeam.position.set(0, 11.25, 0);
    const topCap = new THREE.Mesh(new THREE.BoxGeometry(15.4, 0.24, 1.05), goldMat);
    topCap.position.set(0, 11.72, 0);
    const midBeam = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.46, 0.62), lacquerRedMat);
    midBeam.position.set(0, 9.25, 0);
    const centerPlaque = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.8, 0.24), goldMat);
    centerPlaque.position.set(0, 10.25, 0.12);
    toriiGroup.add(topBeam, topCap, midBeam, centerPlaque);

    // Slowly rotating Celestial Halo Ring framed inside the Torii archway
    const archHalo = new THREE.Mesh(
      new THREE.TorusGeometry(3.2, 0.055, 14, 72),
      new THREE.MeshBasicMaterial({
        color: 0xf5c86b,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
      })
    );
    archHalo.position.set(0, 5.4, -0.4);
    toriiGroup.add(archHalo);
    scene.add(toriiGroup);

    // High-altitude counter-rotating Celestial Sky Halo Rings
    const skyHaloOuter = new THREE.Mesh(
      new THREE.TorusGeometry(19.5, 0.07, 12, 96),
      new THREE.MeshBasicMaterial({
        color: 0xf5c86b,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
      })
    );
    skyHaloOuter.rotation.x = Math.PI / 2 + 0.14;
    skyHaloOuter.position.set(0, 14.5, -5.0);
    const skyHaloInner = new THREE.Mesh(
      new THREE.TorusGeometry(14.2, 0.05, 12, 80),
      new THREE.MeshBasicMaterial({
        color: 0xe86a4a,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
      })
    );
    skyHaloInner.rotation.x = Math.PI / 2 - 0.12;
    skyHaloInner.position.set(0, 13.8, -5.0);
    scene.add(skyHaloOuter, skyHaloInner);

    // Floating Obsidian-Lacquer & Gold Sanctum Columns with Warm Glowing Lantern Orbs
    const pillars: THREE.Group[] = [];
    const pillarGeo = new THREE.CylinderGeometry(0.38, 0.52, 6.8, 24);
    const pillarCapGeo = new THREE.CylinderGeometry(0.66, 0.46, 0.36, 24);
    const bandGeo = new THREE.TorusGeometry(0.46, 0.05, 14, 36);
    const lanternMat = new THREE.MeshPhysicalMaterial({
      color: 0xffe6a3,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.8,
      roughness: 0.18,
      metalness: 0.1,
    });
    const tipGeo = new THREE.SphereGeometry(0.34, 24, 20);

    for (let i = 0; i < 8; i++) {
      const ang = (Math.PI * 2 * i) / 8 + Math.PI / 8;
      // Keep front camera view and rear Torii archway unobstructed
      if (Math.sin(ang) > 0.68 || Math.sin(ang) < -0.82) continue;
      const pg = new THREE.Group();
      const body = new THREE.Mesh(pillarGeo, i % 2 === 0 ? platformMat : lacquerRedMat);
      const capTop = new THREE.Mesh(pillarCapGeo, goldMat);
      capTop.position.y = 3.45;
      const band1 = new THREE.Mesh(bandGeo, goldMat);
      band1.rotation.x = Math.PI / 2;
      band1.position.y = 1.85;
      const band2 = new THREE.Mesh(bandGeo, goldMat);
      band2.rotation.x = Math.PI / 2;
      band2.position.y = -1.2;
      const tip = new THREE.Mesh(tipGeo, lanternMat);
      tip.position.y = 4.2;
      const tipGlow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: 0xffb84d,
          transparent: true,
          opacity: 0.82,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      tipGlow.scale.set(2.1, 2.1, 1);
      tipGlow.position.y = 4.2;

      pg.add(body, capTop, band1, band2, tip, tipGlow);
      pg.position.set(Math.cos(ang) * 12.6, 3.0, Math.sin(ang) * 12.6 - 1.2);
      pg.userData = { baseY: 3.0, phase: i * 0.9, tip };
      scene.add(pg);
      pillars.push(pg);
    }

    // Warm golden ember & twilight blossom-spark motes drifting upward
    const dustCount = 170;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 34;
      dustPos[i * 3 + 1] = Math.random() * 13;
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * 30 - 3;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustPoints = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({
        map: glowTex,
        color: 0xffd27d,
        size: 0.19,
        alphaTest: 0.01,
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    scene.add(dustPoints);

    // ---- Local Player 3D Mage Character (visible in 3rd-Person POV!) ----
    const localMagePos = new THREE.Vector3(0, 0, 5.4);
    const localMage: MageRig3D = buildMageRig(localPlayerColor || '#5b9bff');
    localMage.root.position.copy(localMagePos);
    scene.add(localMage.root);

    // ---- Local Player Live 3D Articulated Spirit Hands (Visible in BOTH 1st & 3rd Person!) ----
    const handsAnchor = new THREE.Group();
    handsAnchor.position.set(0, 1.72, 4.45);
    scene.add(handsAnchor);

    const handRigA: HandRig3D = create3DHandRig(glowTex);
    const handRigB: HandRig3D = create3DHandRig(glowTex);
    handsAnchor.add(handRigA.root, handRigB.root);

    // Whisper-subtle Foreground Arcane Casting Ring (never obscures 3D hands!)
    const castRingMat = new THREE.MeshBasicMaterial({
      color: 0x5b9bff,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
    });
    const castRingOuter = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.014, 14, 72), castRingMat);
    const castRingInner = new THREE.Mesh(
      new THREE.TorusGeometry(0.8, 0.008, 10, 48),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
      })
    );
    handsAnchor.add(castRingOuter, castRingInner);

    // 3 Smooth Glossy Foreground Orbiting Seal Orbs
    const sealSlotMeshes: THREE.Mesh[] = [];
    const sealSlotMats: THREE.MeshPhysicalMaterial[] = [];
    for (let i = 0; i < 3; i++) {
      const m = new THREE.MeshPhysicalMaterial({
        color: 0x5b9bff,
        emissive: 0x5b9bff,
        emissiveIntensity: 1.25,
        roughness: 0.1,
        metalness: 0.25,
        clearcoat: 1.0,
      });
      const crystal = new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 20), m);
      crystal.visible = false;
      handsAnchor.add(crystal);
      sealSlotMeshes.push(crystal);
      sealSlotMats.push(m);
    }

    // Sleek front-only 1st-Person Guard Ring (no wireframe polygon around body!)
    const fpShieldMat = new THREE.MeshBasicMaterial({
      color: 0x3fc07a,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const fpShieldMesh = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.08, 36), fpShieldMat);
    fpShieldMesh.position.set(0, 0.05, -0.85);
    fpShieldMesh.visible = false;
    handsAnchor.add(fpShieldMesh);

    // ---- Multiplayer Teammate 3D Mage Pool (up to 3 co-op allies!) ----
    const teammateRigs = new Map<string, { rig: MageRig3D; spotIdx: number; worldPos: THREE.Vector3 }>();

    // ---- Ultimate Arcane Convergence 3D Beam ----
    const ultBeamGroup = new THREE.Group();
    const beamLen = 11.4;
    const beamCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.58, beamLen, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      })
    );
    beamCore.rotation.x = Math.PI / 2;
    const beamOuter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.78, 1.22, beamLen, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x5b9bff,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      })
    );
    beamOuter.rotation.x = Math.PI / 2;
    ultBeamGroup.add(beamCore, beamOuter);
    ultBeamGroup.position.set(0, 2.35, -0.3);
    ultBeamGroup.visible = false;
    scene.add(ultBeamGroup);

    // ---- Unified Real-Photo 26-Joint Boss Rig (王育文 — 再拔一獎 v2 ./models/boss.glb) ----
    let currentBossStage = -1;
    let bossRig: BossRig3D | null = null;
    let customBossRig: CustomBossRig3D | null = null;
    let customBossLoading = false;
    let customBossFailed = false;
    let disposed = false;
    const bossPos = new THREE.Vector3(0, 0, -5.0);
    const bossVel = new THREE.Vector3(0, 0, 0);
    const bossTarget = new THREE.Vector3(0, 0, -5.0);
    let bossNextMoveAt = 1.2;
    let bossWalkPhase = 0;
    let bossRunBlend = 0;
    let bossFlightBlend = 0;
    let bossNextBlinkAt = 5.4;
    let bossBlinkPhase = 0;
    let bossBlinkJumped = false;
    const bossBlinkDest = new THREE.Vector3(0, 0, -5.0);
    let bossBlinkBannerSec = 0;
    let flightTrailAccum = 0;
    let prevIntroTriggerId = -1;
    let introTearVfxFired = false;
    let introCheerVfxFired = false;
    let prevAttackTriggerId = -1;
    let prevAwardVisible = false;

    const mountCustomBoss = (stageIdx: number) => {
      if (customBossLoading || customBossRig || customBossFailed) return;
      customBossLoading = true;
      buildCustomGlbBossRig(stageIdx)
        .then((rig) => {
          customBossLoading = false;
          if (disposed) return;
          if (bossRig) {
            scene.remove(bossRig.root);
            bossRig = null;
          }
          customBossRig = rig;
          customBossRig.root.position.copy(bossPos);
          scene.add(customBossRig.root);
        })
        .catch((err) => {
          customBossLoading = false;
          customBossFailed = true;
          console.warn('[Arena3D] Failed to load custom boss.glb, falling back to procedural boss:', err);
          if (!disposed && !bossRig) {
            bossRig = buildBossRig3D(Math.max(0, currentBossStage), glowTex);
            bossRig.root.position.copy(bossPos);
            scene.add(bossRig.root);
          }
        });
    };

    const ensureBossRig = (stageIdx: number) => {
      if (stageIdx === currentBossStage && (customBossRig || bossRig || customBossLoading)) return;
      bossPos.set(0, 0, -5.0);
      bossVel.set(0, 0, 0);
      bossTarget.set(0, 0, -5.0);
      bossRunBlend = 0;
      currentBossStage = stageIdx;
      const b = BOSSES[stageIdx] || BOSSES[0];
      bossLight.color.set(b.color);

      if (customBossRig) {
        customBossRig.root.position.copy(bossPos);
        customBossRig.telegraphMat.color.set(b.color);
        return;
      }
      if (!customBossFailed) {
        mountCustomBoss(stageIdx);
        return;
      }
      if (bossRig) scene.remove(bossRig.root);
      bossRig = buildBossRig3D(stageIdx, glowTex);
      bossRig.root.position.copy(bossPos);
      scene.add(bossRig.root);
    };

    // ---- Smooth Glossy 3D Seal-Break Orbs above Boss ----
    const orbGroup = new THREE.Group();
    scene.add(orbGroup);
    const orbMeshes: THREE.Mesh[] = [];
    const orbMats: THREE.MeshPhysicalMaterial[] = [];
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveIntensity: 1.0,
        roughness: 0.12,
        clearcoat: 1.0,
      });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.4, 24, 20), mat);
      mesh.visible = false;
      orbGroup.add(mesh);
      orbMeshes.push(mesh);
      orbMats.push(mat);
    }

    // ---- Dynamic 3D Projectiles, Smooth Glowing Particles & Shockwaves ----
    const activeProjectiles = new Map<number, THREE.Group>();
    const particles3D: Particle3D[] = [];
    const shockwaves3D: Shockwave3D[] = [];
    const sparkGeo = new THREE.SphereGeometry(0.095, 12, 10);

    const spawnBurst3D = (origin: THREE.Vector3, colorHex: string, count = 24, speed = 5.8) => {
      const col = new THREE.Color(colorHex);
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(
          sparkGeo,
          new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 1 })
        );
        m.position.copy(origin);
        const dir = new THREE.Vector3(
          Math.random() - 0.5,
          Math.random() - 0.3,
          Math.random() - 0.5
        ).normalize();
        const vel = dir.multiplyScalar(speed * (0.4 + Math.random() * 0.9));
        scene.add(m);
        particles3D.push({ mesh: m, vel, age: 0, maxAge: 0.45 + Math.random() * 0.35 });
      }
    };

    const spawnShockwave3D = (origin: THREE.Vector3, colorHex: string, maxScale = 4.6) => {
      const m = new THREE.Mesh(
        new THREE.TorusGeometry(0.85, 0.06, 8, 32),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(colorHex),
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
        })
      );
      m.position.copy(origin);
      m.lookAt(camera.position);
      scene.add(m);
      shockwaves3D.push({ mesh: m, age: 0, maxAge: 0.52, maxScale });
    };

    let prevBossFlash = 0;
    let prevParryFlash = 0;
    let prevPlayerFlash = 0;

    // ---- Resize Observer ----
    const resize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(320, Math.floor(rect.width));
      const h = Math.max(240, Math.floor(rect.height));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      hudCanvas.width = Math.floor(w * dpr);
      hudCanvas.height = Math.floor(h * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const onPointerMove = (e: PointerEvent) => {
      // Subtle 3D camera parallax only — combat aiming is strictly driven by Webcam Hands!
      const rect = container.getBoundingClientRect();
      const nx = Math.max(0.03, Math.min(0.97, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const ny = Math.max(0.05, Math.min(0.92, (e.clientY - rect.top) / Math.max(1, rect.height)));
      mouseRef.current.x = (nx - 0.5) * 2;
      mouseRef.current.y = (ny - 0.5) * 2;
    };
    container.addEventListener('pointermove', onPointerMove);

    const aimSmooth = { x: 0.5, y: 0.44 };
    const raycaster = new THREE.Raycaster();
    const aimPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 5.4); // plane z = -5.4
    const aimWorldHit = new THREE.Vector3(0, 3.15, -5.4);
    const ndcVec = new THREE.Vector2();

    const projVec = new THREE.Vector3();
    const projectToHud = (worldPt: THREE.Vector3, w: number, h: number) => {
      projVec.copy(worldPt).project(camera);
      return {
        x: (projVec.x * 0.5 + 0.5) * w,
        y: (-projVec.y * 0.5 + 0.5) * h,
        visible: projVec.z < 1,
      };
    };

    // ---- Main 60fps Render Loop ----
    let rafId = 0;
    let lastNow = performance.now();
    const hudCtx = hudCanvas.getContext('2d')!;

    const animate = (now: number) => {
      const dt = Math.min(0.06, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      engine.tick(dt);

      const snap = engine.getSnapshot();
      const vis = engine.getVisualState();
      const boss = BOSSES[snap.bossIndex] || BOSSES[0];
      const handData = handRef.current;
      const mates = teammatesRef.current;
      const cp = Math.max(0, Math.min(1, castProgressRef.current));
      const isThird = cameraModeRef.current === 'third';

      ensureBossRig(snap.bossIndex);

      const isIntroActive = snap.phase === 'fighting' && vis.bossIntroSec > 0;
      const introElapsed = isIntroActive ? Math.max(0, vis.bossIntroDuration - vis.bossIntroSec) : 0;
      const introCamZoom = isIntroActive
        ? Math.sin(Math.min(1, introElapsed / Math.max(0.1, vis.bossIntroDuration)) * Math.PI) * 1.45
        : 0;

      // 1. Smooth 1st-Person <-> 3rd-Person Camera Interpolation + Shake + Charge Focus + Boss Intro Zoom
      const targetFov = vis.ultBeam > 0.05 ? 66 : (isThird ? 52 : 58) - cp * 4.5 - introCamZoom * 2.2;
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 7);
      camera.updateProjectionMatrix();

      const idleOrbit = snap.phase === 'ready' || snap.phase === 'victory' ? Math.sin(vis.time * 0.45) * 1.45 : 0;
      const shakeMag = vis.shake * 0.36;
      const sx = shakeMag > 0.005 ? (Math.random() - 0.5) * shakeMag : 0;
      const sy = shakeMag > 0.005 ? (Math.random() - 0.5) * shakeMag : 0;

      const desiredCamX = (isThird ? 0 : 0) + mouseRef.current.x * (isThird ? 1.1 : 0.45) + idleOrbit + sx;
      const desiredCamY = (isThird ? 4.35 : 2.38) - mouseRef.current.y * 0.35 + Math.sin(vis.time * 1.2) * 0.06 - introCamZoom * 0.25 + sy;
      const desiredCamZ = (isThird ? 11.4 : 6.75) + (vis.ultBeam > 0.05 ? 0.55 * vis.ultBeam : 0) - introCamZoom;

      camera.position.x += (desiredCamX - camera.position.x) * Math.min(1, dt * 7);
      camera.position.y += (desiredCamY - camera.position.y) * Math.min(1, dt * 7);
      camera.position.z += (desiredCamZ - camera.position.z) * Math.min(1, dt * 7);

      const desiredLookY = (isThird ? 2.35 : 2.45) + bossPos.y * 0.42;
      camLookTarget.y += (desiredLookY - camLookTarget.y) * Math.min(1, dt * 7);
      camera.lookAt(camLookTarget);

      // 2. Environment Animation
      runeFloor.rotation.z = vis.time * 0.075;
      skyDome.rotation.y = vis.time * 0.008;
      archHalo.rotation.z = -vis.time * 0.22;
      skyHaloOuter.rotation.z = vis.time * 0.05;
      skyHaloInner.rotation.z = -vis.time * 0.08;
      for (const p of pillars) {
        p.position.y = p.userData.baseY + Math.sin(vis.time * 0.8 + p.userData.phase) * 0.28;
        if (p.userData.tip) p.userData.tip.rotation.y = vis.time * 1.5;
      }
      const posArr = dustGeo.attributes.position.array as Float32Array;
      for (let i = 0; i < dustCount; i++) {
        posArr[i * 3 + 1] += dt * 0.42;
        if (posArr[i * 3 + 1] > 12) posArr[i * 3 + 1] = 0.2;
      }
      dustGeo.attributes.position.needsUpdate = true;

      // 3. Local Player 4-Limbed Humanoid 3D Mage (3rd-Person) — clean unobstructed silhouette
      const castKick = Math.max(cp * 0.75, Math.max(0, 1 - (vis.time - vis.lastCastAt) * 3.5));
      localMage.root.visible = isThird;
      if (isThird) {
        const breathe = Math.sin(vis.time * 2.3);
        localMage.body.position.y = breathe * 0.035;
        localMage.halo.rotation.z = vis.time * 0.9;
        localMage.leftArm.upper.rotation.x = -0.45 - castKick * 0.75;
        localMage.rightArm.upper.rotation.x = -0.45 - castKick * 0.75;
        localMage.leftArm.lower.rotation.x = -0.65 + castKick * 0.45;
        localMage.rightArm.lower.rotation.x = -0.65 + castKick * 0.45;
        // Subtle heroic stance shift on legs
        localMage.leftLeg.upper.rotation.x = -0.08 + breathe * 0.025;
        localMage.rightLeg.upper.rotation.x = 0.08 - breathe * 0.025;
        const showGuardRing = snap.guarding || snap.playerReflect || vis.parryFlash > 0.05;
        localMage.shieldDome.visible = showGuardRing;
        if (showGuardRing) {
          localMage.shieldDome.rotation.z = vis.time * 2.2;
          localMage.shieldMat.color.set(
            vis.parryFlash > 0.05 || snap.playerReflect ? 0x3fc07a : 0xf5c451
          );
          localMage.shieldMat.opacity = 0.72;
        }
      }

      // Position live 3D Hands cleanly for both 1st and 3rd person!
      const targetHandY = isThird ? 1.85 : 1.72;
      const targetHandZ = isThird ? 3.85 : 4.55;
      handsAnchor.position.y += (targetHandY - handsAnchor.position.y) * Math.min(1, dt * 8);
      handsAnchor.position.z += (targetHandZ - handsAnchor.position.z) * Math.min(1, dt * 8);

      const activeHandSeal = handData.detectedSeal || snap.sealQueue[snap.sealQueue.length - 1] || vis.lastCastSeal;
      if (handData.active && handData.landmarks.length > 0) {
        // Real-time 21-point MediaPipe 3D hands directly in game space!
        update3DHandFromLandmarks(handRigA, handData.landmarks[0], activeHandSeal, vis.time, isThird ? 2.4 : 2.9, isThird ? 1.7 : 1.95);
        if (handData.landmarks.length >= 2) {
          update3DHandFromLandmarks(handRigB, handData.landmarks[1], activeHandSeal, vis.time, isThird ? 2.4 : 2.9, isThird ? 1.7 : 1.95);
        } else {
          handRigB.root.visible = false;
        }
      } else {
        // Stylized 3D spirit hands showing the active seal gesture even in keyboard mode!
        update3DHandPresetPose(handRigA, activeHandSeal, -1, vis.time, castKick);
        update3DHandPresetPose(handRigB, activeHandSeal, 1, vis.time, castKick);
      }

      // Casting Ring & Orbiting Seal Crystals (accelerate & converge during 1s Release Charge!)
      castRingOuter.rotation.z += dt * (snap.sealQueue.length > 0 ? 1.8 + cp * 8.5 : 0.55);
      castRingInner.rotation.z -= dt * (1.2 + cp * 6.5);
      const ringColor = snap.ultGauge >= 100 && cp > 0.05 && snap.sealQueue.length === 0 ? '#5b9bff' : activeHandSeal ? SEALS[activeHandSeal].color : '#5b9bff';
      castRingMat.color.set(ringColor);
      castLight.color.set(ringColor);
      castLight.intensity = 2.2 + snap.sealQueue.length * 1.6 + cp * 7.5 + vis.ultBeam * 8;

      for (let i = 0; i < 3; i++) {
        const sId = snap.sealQueue[i];
        const mesh = sealSlotMeshes[i];
        if (sId) {
          const def = SEALS[sId];
          mesh.visible = true;
          const ang = vis.time * (2.2 + cp * 5.0) + (i * Math.PI * 2) / Math.max(1, snap.sealQueue.length);
          const orbitShrink = 1 - cp * 0.62;
          mesh.position.set(
            Math.cos(ang) * 1.12 * orbitShrink,
            Math.sin(ang) * 0.82 * orbitShrink,
            0.12 - cp * 0.32
          );
          mesh.scale.setScalar(1 + cp * 0.45);
          mesh.rotation.x = vis.time * (2.4 + cp * 5);
          mesh.rotation.y = vis.time * (1.9 + cp * 5);
          sealSlotMats[i].color.set(def.color);
          sealSlotMats[i].emissive.set(def.color);
        } else {
          mesh.visible = false;
        }
      }

      // 1st-Person Guard Ring (ONLY while actively guarding or parrying!)
      const showFpShield = !isThird && (snap.guarding || snap.playerReflect || vis.parryFlash > 0.05);
      fpShieldMesh.visible = showFpShield;
      if (showFpShield) {
        fpShieldMesh.rotation.z = vis.time * 2.4;
        fpShieldMesh.scale.setScalar(1 + vis.parryFlash * 0.25);
        fpShieldMat.color.set(vis.parryFlash > 0.05 || snap.playerReflect ? 0x3fc07a : 0xf5c451);
        fpShieldMat.opacity = 0.7;
      }

      // 4. Sync Multiplayer Co-Op Teammate 3D Mages
      const presentIds = new Set<string>();
      const teammateScreenLabels: Array<{ x: number; y: number; mate: RoomPlayer }> = [];
      const wCss = container.clientWidth || 640;
      const hCss = container.clientHeight || 360;

      mates.forEach((mate, idx) => {
        presentIds.add(mate.id);
        let entry = teammateRigs.get(mate.id);
        if (!entry) {
          const rig = buildMageRig(mate.color);
          const spot = TEAMMATE_SPOTS[idx % TEAMMATE_SPOTS.length];
          const wp = new THREE.Vector3(spot[0], 0, spot[1]);
          rig.root.position.copy(wp);
          rig.root.lookAt(bossPos.x, 0, bossPos.z);
          // buildMageRig faces -Z, so rotate Y by PI after lookAt (which aims +Z)
          rig.root.rotateY(Math.PI);
          scene.add(rig.root);
          entry = { rig, spotIdx: idx, worldPos: wp };
          teammateRigs.set(mate.id, entry);
        }

        const r = entry.rig;
        r.body.position.y = Math.sin(vis.time * 2.2 + idx * 1.3) * 0.06;
        r.halo.rotation.z = vis.time * 0.9;
        r.shieldDome.visible = mate.guarding;
        if (r.shieldDome.visible) {
          r.shieldDome.rotation.z = vis.time * 2.0;
          r.shieldMat.color.set(0xf5c451);
        }

        for (let s = 0; s < 3; s++) {
          const sId = mate.sealQueue[s];
          const orb = r.sealOrbs[s];
          if (sId) {
            orb.visible = true;
            const ang = vis.time * 2.5 + (s * Math.PI * 2) / mate.sealQueue.length;
            orb.position.set(Math.cos(ang) * 0.72, 1.55 + Math.sin(ang) * 0.22, Math.sin(ang) * 0.72);
            r.sealOrbMats[s].color.set(SEALS[sId].color);
            r.sealOrbMats[s].emissive.set(SEALS[sId].color);
          } else {
            orb.visible = false;
          }
        }

        const labelPt = projectToHud(
          new THREE.Vector3(entry.worldPos.x, 2.55, entry.worldPos.z),
          wCss,
          hCss
        );
        if (labelPt.visible) {
          teammateScreenLabels.push({ x: labelPt.x, y: labelPt.y, mate });
        }
      });

      for (const [id, entry] of teammateRigs.entries()) {
        if (!presentIds.has(id)) {
          scene.remove(entry.rig.root);
          teammateRigs.delete(id);
        }
      }

      // 5. Dynamic Boss X/Z Arena Locomotion + Award Celebration Intro/Attack Animation!
      const activeBossRoot = customBossRig ? customBossRig.root : bossRig ? bossRig.root : null;
      const bossCoreY = customBossRig ? customBossRig.coreY : bossRig ? bossRig.eyeLocalY : 2.6;
      const bossHeadY = customBossRig ? customBossRig.headY : bossRig ? bossRig.headLocalY : 4.75;

      const isStaggered = snap.bossStaggerSec > 0;
      const isAttackBurst = snap.phase === 'fighting' && !isStaggered && !isIntroActive && vis.bossAttackAnimSec > 0;
      const attackElapsed = isAttackBurst ? Math.max(0, vis.bossAttackAnimDuration - vis.bossAttackAnimSec) : 0;
      const isAttackWindup =
        snap.phase === 'fighting' &&
        !isStaggered &&
        !isIntroActive &&
        !isAttackBurst &&
        (snap.intent.kind === 'attack' || snap.intent.kind === 'heavy' || snap.intent.kind === 'barrier') &&
        snap.intent.remainingSec <= 1.75;
      const isAwardMotion = isIntroActive || isAttackWindup || isAttackBurst;

      if (activeBossRoot) {
        const intentRatio = 1 - Math.max(0, Math.min(1, snap.intent.remainingSec / Math.max(0.1, snap.intent.durationSec)));

        // Reset Boss center stage cleanly on new Boss Entrance
        if (isIntroActive && vis.bossIntroTriggerId !== prevIntroTriggerId) {
          prevIntroTriggerId = vis.bossIntroTriggerId;
          introTearVfxFired = false;
          introCheerVfxFired = false;
          bossPos.set(0, 0, -4.6);
          bossVel.set(0, 0, 0);
          bossTarget.set(0, 0, -4.6);
          bossRunBlend = 0;
          bossFlightBlend = 0;
          bossBlinkPhase = 0;
          bossBlinkBannerSec = 0;
          bossNextBlinkAt = vis.time + 5.6;
          activeBossRoot.scale.set(1, 1, 1);
          spawnShockwave3D(new THREE.Vector3(0, 0.25, -4.6), '#ffd166', 5.2);
          spawnBurst3D(new THREE.Vector3(0, bossCoreY, -4.6), boss.color, 20, 5.0);
        }

        bossBlinkBannerSec = Math.max(0, bossBlinkBannerSec - dt);

        // Cancel blink cleanly if staggered or leaving fight
        if ((isStaggered || snap.phase !== 'fighting') && bossBlinkPhase > 0) {
          bossBlinkPhase = 0;
          activeBossRoot.scale.set(1, 1, 1);
        }

        // Trigger Boss Spatial Teleport / Blink (faster when Enraged!)
        if (
          snap.phase === 'fighting' &&
          !isStaggered &&
          !isAwardMotion &&
          bossBlinkPhase <= 0 &&
          vis.time >= bossNextBlinkAt
        ) {
          bossNextBlinkAt = vis.time + (snap.bossEnraged ? 2.8 + Math.random() * 1.7 : 4.4 + Math.random() * 2.5);
          bossBlinkPhase = 0.001;
          bossBlinkJumped = false;
          const oppSign = bossPos.x >= 0 ? -1 : 1;
          const destX = oppSign * (2.2 + Math.random() * 2.5);
          const destZ = -6.5 + Math.random() * 3.8;
          const destY = Math.random() < 0.62 ? 1.7 + Math.random() * 1.55 : 0;
          bossBlinkDest.set(destX, destY, destZ);
          const departPt = new THREE.Vector3(bossPos.x, bossPos.y + bossCoreY, bossPos.z);
          spawnShockwave3D(departPt, '#7ec8ff', 4.4);
          spawnBurst3D(departPt, '#a855f7', 22, 6.4);
          spellSynth.playBossBlink();
        }

        // Execute 0.38s Teleport Warp (0..0.16s vanish stretch -> instant jump -> 0.16..0.38s materialize!)
        let blinkEmissive = 0;
        if (bossBlinkPhase > 0) {
          bossBlinkPhase += dt;
          if (bossBlinkPhase < 0.16) {
            const f = bossBlinkPhase / 0.16;
            activeBossRoot.scale.set(Math.max(0.08, 1 - f * 0.9), 1 + f * 0.72, Math.max(0.08, 1 - f * 0.9));
            blinkEmissive = 0.55 + f * 0.65;
          } else {
            if (!bossBlinkJumped) {
              bossBlinkJumped = true;
              bossPos.copy(bossBlinkDest);
              bossTarget.copy(bossBlinkDest);
              bossVel.set(0, 0, 0);
              bossNextMoveAt = vis.time + 1.5 + Math.random() * 1.0;
              bossBlinkBannerSec = 0.95;
              const arriveYaw = Math.atan2(0 - bossPos.x, 5.4 - bossPos.z) + (customBossRig ? customBossRig.facingOffsetY : 0);
              activeBossRoot.rotation.y = arriveYaw;
              const arrivePt = new THREE.Vector3(bossPos.x, bossPos.y + bossCoreY, bossPos.z);
              spawnShockwave3D(arrivePt, '#ffd166', 5.0);
              spawnBurst3D(arrivePt, '#7ec8ff', 28, 7.2);
            }
            const f = Math.min(1, (bossBlinkPhase - 0.16) / 0.22);
            const ease = 1 - Math.pow(1 - f, 3);
            activeBossRoot.scale.set(0.1 + ease * 0.9, 1.65 - ease * 0.65, 0.1 + ease * 0.9);
            blinkEmissive = (1 - ease) * 0.9;
            if (bossBlinkPhase >= 0.38) {
              bossBlinkPhase = 0;
              activeBossRoot.scale.set(1, 1, 1);
            }
          }
        } else {
          activeBossRoot.scale.set(1, 1, 1);
        }

        // Pick a fresh 3D arena waypoint (Ground Run OR Mid-Air Flight!) every 2.0-3.3s
        if (isIntroActive) {
          bossTarget.set(0, 0, -4.6);
        } else if (isStaggered) {
          bossTarget.set(bossPos.x, 0, bossPos.z);
        } else if (isAttackWindup || isAttackBurst) {
          bossTarget.copy(bossPos);
        } else if (snap.phase === 'fighting' && bossBlinkPhase <= 0) {
          if (vis.time >= bossNextMoveAt) {
            bossNextMoveAt = vis.time + 2.0 + Math.random() * 1.3;
            const sideSign = bossPos.x >= 0 ? -1 : 1;
            const nextX = sideSign * (1.8 + Math.random() * 2.8);
            const nextZ = -6.5 + Math.random() * 3.8;
            // ~58% chance to soar into aerial flight (Y = 1.65..3.25), otherwise land/sprint on deck
            const wantFly = Math.random() < 0.58;
            const nextY = wantFly ? 1.65 + Math.random() * 1.6 : 0;
            bossTarget.set(nextX, nextY, nextZ);
          }
        } else if (snap.phase !== 'fighting') {
          bossTarget.set(0, 0, -5.0);
        }

        // Smooth 3D acceleration & deceleration (X/Z run/swoop + Y lift/dive!)
        const dx = bossTarget.x - bossPos.x;
        const dy = bossTarget.y - bossPos.y;
        const dz = bossTarget.z - bossPos.z;
        const distXZ = Math.hypot(dx, dz);
        const maxSpeed = (snap.bossIndex === 1 ? 5.2 : snap.bossIndex === 2 ? 4.8 : 4.3) * (snap.bossEnraged ? 1.2 : 1.0);

        let desiredVx = 0;
        let desiredVy = 0;
        let desiredVz = 0;
        if (bossBlinkPhase <= 0) {
          if (!isStaggered && !isAwardMotion && distXZ > 0.16) {
            const decel = Math.min(1, distXZ / 1.4);
            const spd = (bossPos.y > 0.35 ? maxSpeed * 1.18 : maxSpeed) * decel;
            desiredVx = (dx / distXZ) * spd;
            desiredVz = (dz / distXZ) * spd;
          }
          if (Math.abs(dy) > 0.04) {
            desiredVy = Math.max(-5.2, Math.min(4.6, dy * (isStaggered ? 4.5 : 2.8)));
          }
        }

        const accelLerp = Math.min(1, dt * (isAwardMotion ? 12 : 6.5));
        bossVel.x += (desiredVx - bossVel.x) * accelLerp;
        bossVel.y += (desiredVy - bossVel.y) * Math.min(1, dt * 6.0);
        bossVel.z += (desiredVz - bossVel.z) * accelLerp;

        bossPos.x += bossVel.x * dt;
        bossPos.y = Math.max(0, bossPos.y + bossVel.y * dt);
        bossPos.z += bossVel.z * dt;
        const moveSpeed = Math.hypot(bossVel.x, bossVel.z);

        const targetFlightBlend = !isStaggered && !isIntroActive && bossPos.y > 0.2 ? Math.min(1, bossPos.y / 1.1) : 0;
        bossFlightBlend += (targetFlightBlend - bossFlightBlend) * Math.min(1, dt * 6.5);
        const fb = bossFlightBlend;

        // Subtle aerodynamic levitation spark trail under Boss feet while flying!
        if (fb > 0.25 && bossBlinkPhase <= 0 && snap.phase === 'fighting') {
          flightTrailAccum += dt;
          if (flightTrailAccum >= 0.14) {
            flightTrailAccum = 0;
            spawnBurst3D(
              new THREE.Vector3(bossPos.x + (Math.random() - 0.5) * 0.6, bossPos.y + 0.15, bossPos.z),
              fb > 0.7 ? '#7ec8ff' : boss.color,
              2,
              2.2
            );
          }
        }

        activeBossRoot.position.set(bossPos.x, bossPos.y, bossPos.z);

        // Smooth shortest-angle yaw: face Player directly during Intro/Attack/Hover, or velocity while sprinting
        const playerYaw = Math.atan2(0 - bossPos.x, 5.4 - bossPos.z);
        const moveYaw = moveSpeed > 0.65 && !isAwardMotion && fb < 0.45 ? Math.atan2(bossVel.x, bossVel.z) : playerYaw;
        const desiredYaw =
          (moveSpeed > 0.65 && !isAwardMotion && fb < 0.45 ? moveYaw : playerYaw) +
          (customBossRig ? customBossRig.facingOffsetY : 0);
        let yawDiff = desiredYaw - activeBossRoot.rotation.y;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        activeBossRoot.rotation.y += yawDiff * Math.min(1, dt * (isAwardMotion ? 14 : 7.5));
        bossLight.position.set(bossPos.x, bossPos.y + 3.6, bossPos.z + 2.2);
        bossLight.intensity = isIntroActive
          ? 10.5 + (introElapsed >= 1.54 ? 4.5 : 0)
          : isAttackBurst
            ? 12.5
            : fb > 0.3
              ? 10.2
              : 8;

        // Compute synced 「再拔一獎」 timeline & trigger 3D VFX right on tear and cheer beats!
        let awardClipT = 0;
        if (isAwardMotion) {
          if (!prevAwardVisible && !isIntroActive) {
            spawnShockwave3D(new THREE.Vector3(bossPos.x, bossPos.y + bossCoreY, bossPos.z + 0.35), '#ffd166', 3.4);
          }
          if (isIntroActive) {
            awardClipT = introElapsed;
            if (introElapsed >= 1.54 && !introTearVfxFired) {
              introTearVfxFired = true;
              const tearPt = new THREE.Vector3(bossPos.x, bossPos.y + bossCoreY + 0.25, bossPos.z + 0.65);
              spawnBurst3D(tearPt, '#ffd166', 28, 6.8);
              spawnShockwave3D(tearPt, '#ec5f74', 4.8);
            }
            if (introElapsed >= 1.88 && !introCheerVfxFired) {
              introCheerVfxFired = true;
              const cheerPt = new THREE.Vector3(bossPos.x, bossPos.y + bossCoreY + 0.85, bossPos.z + 0.35);
              spawnBurst3D(cheerPt, boss.color, 26, 6.2);
              spawnShockwave3D(cheerPt, '#ffd166', 5.6);
            }
          } else if (isAttackWindup) {
            const windupFrac = Math.max(0, Math.min(1, 1 - snap.intent.remainingSec / 1.75));
            awardClipT = 0.55 + windupFrac * 0.98;
          } else if (isAttackBurst) {
            awardClipT = Math.min(3.81, 1.54 + attackElapsed * 1.15);
            if (vis.bossAttackTriggerId !== prevAttackTriggerId) {
              prevAttackTriggerId = vis.bossAttackTriggerId;
              const tearPt = new THREE.Vector3(bossPos.x, bossPos.y + bossCoreY + 0.25, bossPos.z + 0.65);
              spawnBurst3D(tearPt, vis.bossAttackHeavy ? '#ec5f74' : '#ffd166', vis.bossAttackHeavy ? 32 : 22, 6.5);
              spawnShockwave3D(tearPt, vis.bossAttackHeavy ? '#ec5f74' : boss.color, vis.bossAttackHeavy ? 5.2 : 3.8);
            }
          }
        }
        prevAwardVisible = isAwardMotion;

        // Smooth runBlend (0 = athletic combat idle / flying, 1 = full ground sprint)
        const targetRunBlend = isStaggered || isAwardMotion || fb > 0.4 ? 0 : Math.min(1, moveSpeed / (maxSpeed * 0.72));
        bossRunBlend += (targetRunBlend - bossRunBlend) * Math.min(1, dt * 8);

        // Advance phase proportionally to actual speed (no foot skating!)
        bossWalkPhase += (1.2 + moveSpeed * 2.15) * dt;
        const rb = bossRunBlend;
        const windup = !isStaggered && (snap.intent.kind === 'heavy' || snap.intent.kind === 'attack') ? intentRatio : 0;

        if (customBossRig) {
          customBossRig.body.visible = true;
          if (isAwardMotion && customBossRig.awardAction) {
            // Play the v2 GLB's native 30-channel 「再拔一獎」 animation (with built-in intact->torn certificate!)
            customBossRig.body.position.y = 0;
            customBossRig.body.rotation.set(0, 0, 0);
            customBossRig.setAwardClipTime(awardClipT);
          } else if (customBossRig.hasHumanoidBones) {
            // Restore clean locomotion skeleton & hide certificate props during sprint / aerial flight / stagger
            customBossRig.resetToLocomotionPose();
            const b = customBossRig.bones;
            const rq = customBossRig.restQuats;
            const tmpEul = new THREE.Euler(0, 0, 0, 'XYZ');
            const tmpQ = new THREE.Quaternion();
            const setBoneDelta = (bone: THREE.Bone | null, rx: number, ry: number, rz: number) => {
              if (!bone) return;
              const base = rq.get(bone);
              if (!base) return;
              tmpEul.set(rx, ry, rz);
              tmpQ.setFromEuler(tmpEul);
              bone.quaternion.copy(base).multiply(tmpQ);
            };

            const ph = bossWalkPhase;
            const idleBreath = Math.sin(vis.time * 2.5);
            const flinch = vis.bossFlash > 0.06 ? vis.bossFlash : 0;

            if (isStaggered) {
              // Hunched guard-break stagger pose on clean T-pose skeleton
              customBossRig.body.position.y = -0.26;
              customBossRig.body.rotation.set(0, 0, 0);
              setBoneDelta(b.root, 0.1, 0, 0);
              setBoneDelta(b.spine, 0.16, 0, 0);
              setBoneDelta(b.chest, 0.16, 0, 0);
              setBoneDelta(b.head, 0.28, Math.sin(vis.time * 3.0) * 0.08, 0);
              setBoneDelta(b.thighL, -0.32, 0, 0);
              setBoneDelta(b.shinL, 0.52, 0, 0);
              setBoneDelta(b.thighR, 0.18, 0, 0);
              setBoneDelta(b.shinR, 0.38, 0, 0);
              setBoneDelta(b.upperArmL, -0.22, 0, -1.24);
              setBoneDelta(b.forearmL, 0, -0.45, 0);
              setBoneDelta(b.upperArmR, -0.22, 0, 1.24);
              setBoneDelta(b.forearmR, 0, 0.45, 0);
            } else {
              // 1. Athletic ground sprint bounce OR smooth anime aerial levitation bob & banking!
              const runBounce = (Math.abs(Math.cos(ph)) * 0.18 - 0.05) * rb * (1 - fb);
              const hoverBob = Math.sin(vis.time * 3.2) * 0.16 * fb;
              const flightBank = Math.max(-0.24, Math.min(0.24, -bossVel.x * 0.048 * fb));
              const flightTilt = Math.max(-0.12, Math.min(0.26, (moveSpeed * 0.048 + 0.08) * fb));
              const turnBank = Math.max(-0.14, Math.min(0.14, -yawDiff * 0.18 * rb)) * (1 - fb) + flightBank;
              customBossRig.body.position.y = runBounce + hoverBob + idleBreath * 0.025 * (1 - rb) * (1 - fb);
              customBossRig.body.rotation.set(flightTilt, 0, turnBank);

              // 2. Spine & Chest sprint lean, aerial hover arch, counter-twist & hit flinch
              const forwardLean = 0.18 * rb * (1 - fb) - 0.08 * fb - windup * 0.12 - flinch * 0.2;
              const torsoTwist = Math.sin(ph) * 0.18 * rb * (1 - fb) + Math.sin(vis.time * 1.4) * 0.04 * (1 - rb);
              setBoneDelta(b.root, 0.04 * rb * (1 - fb) + 0.06 * fb, -torsoTwist * 0.35, 0);
              setBoneDelta(b.spine, forwardLean * 0.55 + idleBreath * 0.02 * (1 - rb), torsoTwist * 0.55, 0);
              setBoneDelta(b.chest, forwardLean * 0.45, torsoTwist * 0.45, 0);

              // 3. Head smoothly tracks the Player
              let headTargetYaw = playerYaw - activeBossRoot.rotation.y - torsoTwist;
              while (headTargetYaw > Math.PI) headTargetYaw -= Math.PI * 2;
              while (headTargetYaw < -Math.PI) headTargetYaw += Math.PI * 2;
              headTargetYaw = Math.max(-0.62, Math.min(0.62, headTargetYaw));
              setBoneDelta(
                b.head,
                -forwardLean * 0.55 - flightTilt * 0.55 - flinch * 0.18 + idleBreath * 0.025,
                headTargetYaw,
                -turnBank * 0.4
              );

              // 4. Full athletic bipedal sprint stride blended into superhero aerial levitation leg pose!
              const groundLThigh = (-Math.sin(ph) * 0.62 - 0.08) * rb - 0.04 * (1 - rb);
              const groundRThigh = (Math.sin(ph) * 0.62 - 0.08) * rb + 0.04 * (1 - rb);
              const groundLKnee = Math.max(0.04, (0.38 + 0.44 * Math.cos(ph - 0.65)) * rb + 0.08 * (1 - rb));
              const groundRKnee = Math.max(0.04, (0.38 - 0.44 * Math.cos(ph - 0.65)) * rb + 0.08 * (1 - rb));

              const flyLThigh = -0.34 + Math.sin(vis.time * 3.0) * 0.06;
              const flyRThigh = 0.18 - Math.sin(vis.time * 3.0) * 0.05;
              const flyLKnee = 0.58 + Math.sin(vis.time * 3.0) * 0.06;
              const flyRKnee = 0.22;

              setBoneDelta(b.thighL, groundLThigh * (1 - fb) + flyLThigh * fb, 0, 0.04);
              setBoneDelta(b.shinL, groundLKnee * (1 - fb) + flyLKnee * fb, 0, 0);
              setBoneDelta(b.thighR, groundRThigh * (1 - fb) + flyRThigh * fb, 0, -0.04);
              setBoneDelta(b.shinR, groundRKnee * (1 - fb) + flyRKnee * fb, 0, 0);

              // 5. Full-range T-pose separated arms (rz = -/+1.32 lowers arms down, -rx swings forward, ry bends elbows!)
              const idleSwingL = -0.10 + Math.sin(vis.time * 2.4) * 0.06;
              const idleSwingR = -0.10 - Math.sin(vis.time * 2.4) * 0.06;
              const runSwingL = Math.sin(ph) * 0.58 - 0.06;
              const runSwingR = -Math.sin(ph) * 0.58 - 0.06;

              const armPitchL = (runSwingL * rb + idleSwingL * (1 - rb)) * (1 - fb) + (-0.24 + Math.sin(vis.time * 2.6) * 0.08) * fb;
              const armPitchR = (runSwingR * rb + idleSwingR * (1 - rb)) * (1 - fb) + (-0.24 - Math.sin(vis.time * 2.6) * 0.08) * fb;
              // Lower from T-pose to natural side (-1.32 / +1.32), spreading slightly wider when flying (-0.98 / +0.98)
              const armDrop = 1.32 * (1 - fb) + 0.96 * fb - windup * 0.15;
              const elbowFlex = (0.95 * rb + 0.28 * (1 - rb)) * (1 - fb) + 0.52 * fb;

              setBoneDelta(b.upperArmL, armPitchL + flinch * 0.22, 0, -armDrop);
              setBoneDelta(b.forearmL, 0, -elbowFlex, 0);

              setBoneDelta(b.upperArmR, armPitchR + flinch * 0.22, 0, armDrop);
              setBoneDelta(b.forearmR, 0, elbowFlex, 0);
            }
          } else {
            if (customBossRig.mixer) {
              const animSpeed = isStaggered ? 0.08 : 0.28 + rb * 2.1;
              customBossRig.mixer.update(dt * animSpeed);
            }
            if (isStaggered) {
              customBossRig.body.position.y = -0.34;
              customBossRig.body.rotation.set(0.24, 0, 0);
            } else {
              const idleBreath = Math.sin(vis.time * 2.2);
              const runBounce = Math.abs(Math.cos(bossWalkPhase)) * 0.14 * rb;
              const forwardLean = 0.14 * rb - windup * 0.1;
              const turnBank = Math.max(-0.16, Math.min(0.16, -yawDiff * 0.2 * rb));
              customBossRig.body.position.y = runBounce + idleBreath * 0.025 * (1 - rb);
              customBossRig.body.rotation.set(forwardLean, 0, turnBank);
            }
          }

          // Smooth PBR hit-flash, spatial blink glow & stagger tinting without overriding original Blender textures/colors
          for (let mi = 0; mi < customBossRig.materials.length; mi++) {
            const mat = customBossRig.materials[mi];
            const baseEm = customBossRig.baseEmissives[mi];
            if (blinkEmissive > 0.05) {
              mat.emissive.setHex(0x7ec8ff);
              mat.emissiveIntensity = blinkEmissive;
            } else if (vis.bossFlash > 0.08) {
              mat.emissive.setHex(0xffffff);
              mat.emissiveIntensity = 0.75 * vis.bossFlash;
            } else if (isStaggered) {
              mat.emissive.setHex(0x5b9bff);
              mat.emissiveIntensity = 0.35;
            } else {
              mat.emissive.copy(baseEm);
              mat.emissiveIntensity = baseEm.getHex() === 0 ? 0 : 1.0;
            }
          }

          customBossRig.shieldMesh.visible = snap.bossShield > 0;
          if (snap.bossShield > 0) customBossRig.shieldMesh.rotation.y = -vis.time * 0.65;

          // Keep ground telegraph ring projected cleanly on the obsidian deck right under the flying Boss!
          customBossRig.telegraphRing.position.y = 0.06 - bossPos.y;
          customBossRig.telegraphRing.scale.setScalar(0.8 + intentRatio * 0.45 + fb * 0.18);
          customBossRig.telegraphMat.color.set(
            isStaggered
              ? 0x5b9bff
              : snap.intent.kind === 'heavy'
                ? 0xec5f74
                : snap.intent.kind === 'seal_break'
                  ? 0xf5c451
                  : boss.color
          );
          customBossRig.telegraphMat.opacity = 0.28 + intentRatio * 0.55;
        } else if (bossRig) {
          bossRig.body.visible = true;
          if (isStaggered) {
            bossRig.body.position.y = -0.36;
            bossRig.body.rotation.set(0.24, 0, 0);
            bossRig.head.rotation.set(0.35, 0, 0);
            bossRig.leftLeg.upper.rotation.x = -0.42;
            bossRig.leftLeg.lower.rotation.x = 0.72;
            bossRig.rightLeg.upper.rotation.x = 0.32;
            bossRig.rightLeg.lower.rotation.x = 0.58;
            bossRig.leftArm.upper.rotation.set(0.35, 0, -0.18);
            bossRig.leftArm.lower.rotation.x = -0.35;
            bossRig.rightArm.upper.rotation.set(0.35, 0, 0.18);
            bossRig.rightArm.lower.rotation.x = -0.35;
          } else {
            const ph = bossWalkPhase;
            const idleBreath = Math.sin(vis.time * 2.4);

            const runBounce = (Math.abs(Math.cos(ph)) * 0.24 - 0.08) * rb;
            bossRig.body.position.y = runBounce + idleBreath * 0.035 * (1 - rb);

            const forwardLean = 0.26 * rb + windup * -0.14;
            const torsoTwist = Math.sin(ph) * 0.16 * rb;
            const turnBank = Math.max(-0.18, Math.min(0.18, -yawDiff * 0.22 * rb));
            bossRig.body.rotation.set(forwardLean, torsoTwist, turnBank);

            let headTargetYaw = playerYaw - bossRig.root.rotation.y - torsoTwist;
            while (headTargetYaw > Math.PI) headTargetYaw -= Math.PI * 2;
            while (headTargetYaw < -Math.PI) headTargetYaw += Math.PI * 2;
            headTargetYaw = Math.max(-0.65, Math.min(0.65, headTargetYaw));
            bossRig.head.rotation.set(-forwardLean * 0.6 + idleBreath * 0.03, headTargetYaw, -turnBank * 0.5);

            const lThigh = (-Math.sin(ph) * 0.82 - 0.12) * rb - 0.06 * (1 - rb);
            const rThigh = (Math.sin(ph) * 0.82 - 0.12) * rb + 0.06 * (1 - rb);
            const lKnee = (0.48 + 0.56 * Math.cos(ph - 0.65)) * 1.05 * rb + 0.1 * (1 - rb);
            const rKnee = (0.48 - 0.56 * Math.cos(ph - 0.65)) * 1.05 * rb + 0.1 * (1 - rb);

            bossRig.leftLeg.upper.rotation.x = lThigh;
            bossRig.leftLeg.lower.rotation.x = Math.max(0.06, lKnee);
            bossRig.rightLeg.upper.rotation.x = rThigh;
            bossRig.rightLeg.lower.rotation.x = Math.max(0.06, rKnee);

            const armSwingL = (Math.sin(ph) * 0.78 - 0.1) * rb;
            const armSwingR = (-Math.sin(ph) * 0.78 - 0.1) * rb;
            const runElbow = -1.25 * rb - 0.35 * (1 - rb);

            bossRig.leftArm.upper.rotation.set(armSwingL - windup * 1.05, 0, -0.16 - 0.08 * rb);
            bossRig.leftArm.lower.rotation.x = Math.min(-0.25, runElbow - windup * 0.35);
            bossRig.rightArm.upper.rotation.set(armSwingR * (1 - windup * 0.7) - windup * 1.75, 0, 0.16 + 0.08 * rb);
            bossRig.rightArm.lower.rotation.x = Math.min(-0.25, runElbow * (1 - windup * 0.5) - windup * 0.45);
          }

          bossRig.rings.forEach((r, idx) => {
            const dir = idx % 2 === 0 ? 1 : -1;
            const spd = isStaggered ? 0.2 : 0.88 + idx * 0.32;
            r.rotation.z += dt * spd * dir;
          });

          bossRig.wings.forEach((w, idx) => {
            const flap = Math.sin(vis.time * 2.8 + idx * 0.6) * 0.14;
            if (w.userData.baseRotZ !== undefined) {
              w.rotation.z = w.userData.baseRotZ + flap * w.userData.side;
            } else {
              w.rotation.y = flap * (idx === 0 ? 1 : -1);
            }
          });

          for (const line of bossRig.lightningLines) {
            const from = line.userData.from as THREE.Vector3;
            const to = line.userData.to as THREE.Vector3;
            const arr = line.geometry.attributes.position.array as Float32Array;
            const segs = 8;
            for (let s = 0; s <= segs; s++) {
              const t = s / segs;
              const jitter = s === 0 || s === segs ? 0 : 0.22;
              arr[s * 3] = from.x + (to.x - from.x) * t + (Math.random() - 0.5) * jitter;
              arr[s * 3 + 1] = from.y + (to.y - from.y) * t + (Math.random() - 0.5) * jitter;
              arr[s * 3 + 2] = from.z + (to.z - from.z) * t + (Math.random() - 0.5) * jitter;
            }
            line.geometry.attributes.position.needsUpdate = true;
          }

          if (vis.bossFlash > 0.08) {
            bossRig.coreMat.emissive.setHex(0xffffff);
            bossRig.coreMat.emissiveIntensity = 2.0;
          } else if (isStaggered) {
            bossRig.coreMat.emissive.setHex(0x5b9bff);
            bossRig.coreMat.emissiveIntensity = 0.95;
          } else {
            bossRig.coreMat.emissive.set(boss.color);
            bossRig.coreMat.emissiveIntensity = 1.0;
          }

          bossRig.shieldMesh.visible = snap.bossShield > 0;
          if (snap.bossShield > 0) bossRig.shieldMesh.rotation.y = -vis.time * 0.65;

          bossRig.telegraphRing.position.y = 0.06 - bossPos.y;
          bossRig.telegraphRing.scale.setScalar(0.8 + intentRatio * 0.45 + fb * 0.18);
          bossRig.telegraphMat.color.set(
            isStaggered
              ? 0x5b9bff
              : snap.intent.kind === 'heavy'
                ? 0xec5f74
                : snap.intent.kind === 'seal_break'
                  ? 0xf5c451
                  : boss.color
          );
          bossRig.telegraphMat.opacity = 0.28 + intentRatio * 0.55;
        }
      }

      // 6. Trigger 3D Impact Bursts & Shockwaves at Boss Chest Core (tracks aerial Y!)
      const bossCenterWorld = new THREE.Vector3(bossPos.x, bossPos.y + bossCoreY, bossPos.z);
      if (vis.bossFlash > 0.6 && prevBossFlash <= 0.6) {
        const c = ringColor || boss.accent;
        spawnBurst3D(bossCenterWorld, c, 24, 6.2);
        spawnShockwave3D(bossCenterWorld, c, 4.6);
      }
      if (vis.parryFlash > 0.7 && prevParryFlash <= 0.7) {
        const parryPt = new THREE.Vector3(0, 1.85, 4.2);
        spawnBurst3D(parryPt, '#3fc07a', 26, 5.2);
        spawnShockwave3D(parryPt, '#3fc07a', 3.8);
      }
      if (vis.playerFlash > 0.65 && prevPlayerFlash <= 0.65) {
        spawnBurst3D(new THREE.Vector3(0, 1.8, 4.4), boss.color, 18, 4.6);
      }
      prevBossFlash = vis.bossFlash;
      prevParryFlash = vis.parryFlash;
      prevPlayerFlash = vis.playerFlash;

      // 7. 3D Seal-Break Orbs above Boss (raised above Boss Overhead HP Bar)
      const orbScreenCoords: Array<{ x: number; y: number; kanji: string; broken: boolean; next: boolean; color: string }> = [];
      if (snap.intent.kind === 'seal_break' && snap.intent.requiredSeals && snap.phase === 'fighting') {
        const reqs = snap.intent.requiredSeals;
        const broken = snap.intent.brokenIndices || [];
        const spread = 1.7;
        for (let i = 0; i < orbMeshes.length; i++) {
          const om = orbMeshes[i];
          if (i < reqs.length) {
            const sId = reqs[i];
            const def = SEALS[sId];
            const isBroken = broken.includes(i);
            const isNext = i === broken.length;
            const ox = bossPos.x + (i - (reqs.length - 1) / 2) * spread;
            const oy = bossPos.y + bossHeadY + 1.35 + Math.sin(vis.time * 3 + i) * 0.12;
            const oz = bossPos.z + 0.5;

            om.visible = !isBroken;
            om.position.set(ox, oy, oz);
            om.rotation.y = vis.time * 2.2;
            om.scale.setScalar(isNext ? 1.25 : 0.9);
            orbMats[i].color.set(def.color);
            orbMats[i].emissive.set(def.color);

            const pt = projectToHud(new THREE.Vector3(ox, oy, oz), wCss, hCss);
            if (pt.visible) {
              orbScreenCoords.push({ x: pt.x, y: pt.y, kanji: def.kanji, broken: isBroken, next: isNext, color: def.color });
            }
          } else {
            om.visible = false;
          }
        }
      } else {
        for (const om of orbMeshes) om.visible = false;
      }

      // 8. Sync 3D Projectiles (including Co-Op Teammate Spell Origins!)
      const aliveIds = new Set<number>();
      for (const proj of vis.projectiles) {
        aliveIds.add(proj.id);
        let mesh = activeProjectiles.get(proj.id);
        if (!mesh) {
          mesh = createProjectileMesh(proj.element, proj.color, proj.kind === 'ultimate', Boolean(proj.fromBoss), glowTex);
          scene.add(mesh);
          activeProjectiles.set(proj.id, mesh);
        }
        const t = proj.progress;
        let sxPos = 0;
        let syPos = 1.75;
        let szPos = 4.6;

        if (proj.fromBoss) {
          sxPos = bossPos.x;
          syPos = bossPos.y + bossCoreY;
          szPos = bossPos.z + 0.8;
        } else if (proj.fromSlot !== undefined) {
          const spot = TEAMMATE_SPOTS[proj.fromSlot % TEAMMATE_SPOTS.length];
          sxPos = spot[0];
          syPos = 1.7;
          szPos = spot[1];
        }

        const txPos = proj.fromBoss ? 0 : proj.targetX !== undefined ? proj.targetX : bossPos.x;
        const tyPos = proj.fromBoss ? 1.85 : proj.targetY !== undefined ? proj.targetY : bossPos.y + bossCoreY;
        const tzPos = proj.fromBoss ? 5.2 : proj.targetZ !== undefined ? proj.targetZ : bossPos.z;
        const arcY = Math.sin(t * Math.PI) * 1.05;
        const curveX = proj.fromBoss || proj.fromSlot !== undefined ? 0 : Math.sin(t * Math.PI) * (proj.id % 2 === 0 ? 0.55 : -0.55);

        mesh.position.set(
          sxPos + (txPos - sxPos) * t + curveX,
          syPos + (tyPos - syPos) * t + arcY,
          szPos + (tzPos - szPos) * t
        );
        mesh.rotation.z += dt * 7;
        mesh.rotation.x += dt * 4;
        mesh.scale.setScalar(0.88 + proj.powerScale * 0.25);
      }
      for (const [id, mesh] of activeProjectiles.entries()) {
        if (!aliveIds.has(id)) {
          scene.remove(mesh);
          activeProjectiles.delete(id);
        }
      }

      // 9. Ultimate Beam
      if (vis.ultBeam > 0.02) {
        ultBeamGroup.visible = true;
        const s = 0.55 + vis.ultBeam * 1.15;
        ultBeamGroup.scale.set(s, s, 1);
        ultBeamGroup.rotation.z = vis.time * 8.5;
        (beamCore.material as THREE.MeshBasicMaterial).opacity = vis.ultBeam;
        (beamOuter.material as THREE.MeshBasicMaterial).opacity = vis.ultBeam * 0.62;
      } else {
        ultBeamGroup.visible = false;
      }

      // 10. Particles & Shockwaves
      for (let i = particles3D.length - 1; i >= 0; i--) {
        const p = particles3D[i];
        p.age += dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        p.vel.y -= dt * 4.5;
        p.mesh.rotation.x += dt * 5;
        p.mesh.rotation.y += dt * 4;
        const alpha = Math.max(0, 1 - p.age / p.maxAge);
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = alpha;
        p.mesh.scale.setScalar(0.5 + alpha * 0.8);
        if (p.age >= p.maxAge) {
          scene.remove(p.mesh);
          (p.mesh.material as THREE.Material).dispose();
          particles3D.splice(i, 1);
        }
      }

      for (let i = shockwaves3D.length - 1; i >= 0; i--) {
        const sw = shockwaves3D[i];
        sw.age += dt;
        const frac = sw.age / sw.maxAge;
        sw.mesh.scale.setScalar(0.4 + frac * sw.maxScale);
        (sw.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - frac);
        if (sw.age >= sw.maxAge) {
          scene.remove(sw.mesh);
          sw.mesh.geometry.dispose();
          (sw.mesh.material as THREE.Material).dispose();
          shockwaves3D.splice(i, 1);
        }
      }

      renderer.render(scene, camera);

      // ---- 2D Crisp Projected In-Game Floating World HUD (Boss Overhead Bar, Teammates, Orbs, Damage) ----
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      hudCtx.save();
      hudCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      hudCtx.clearRect(0, 0, wCss, hCss);

      // Helper for rounded rect on Canvas
      const roundRectPath = (x: number, y: number, w: number, h: number, r: number) => {
        hudCtx.beginPath();
        hudCtx.moveTo(x + r, y);
        hudCtx.arcTo(x + w, y, x + w, y + h, r);
        hudCtx.arcTo(x + w, y + h, x, y + h, r);
        hudCtx.arcTo(x, y + h, x, y, r);
        hudCtx.arcTo(x, y, x + w, y, r);
        hudCtx.closePath();
      };

      // ---- 3D-Projected Floating Boss Overhead Bar (Follows Humanoid Boss X, Y, Z dynamically!) ----
      const bossHudPt = projectToHud(new THREE.Vector3(bossPos.x, bossPos.y + bossHeadY + 0.35, bossPos.z), wCss, hCss);
      if (bossHudPt.visible) {
        const weakDef = SEALS[snap.bossWeakness];
        const weakText = `弱點 ${weakDef.kanji} ${weakDef.gestureShort}`;
        const hpText = `${snap.bossHp.toLocaleString()}/${snap.bossMaxHp.toLocaleString()}`;

        const bossDisplayTitle = snap.bossEnraged ? `🔥 ${boss.nameZh} [狂暴]` : boss.nameZh;
        hudCtx.font = '700 13.5px "IBM Plex Sans", sans-serif';
        const nameW = hudCtx.measureText(bossDisplayTitle).width;
        hudCtx.font = '600 10.5px "IBM Plex Sans", sans-serif';
        const pillW = hudCtx.measureText(weakText).width + 12;
        hudCtx.font = '600 11px "IBM Plex Mono", monospace';
        const hpW = hudCtx.measureText(hpText).width;

        const isNarrowHud = wCss <= 760;
        const topSafeY = isNarrowHud ? 108 : 66;
        const sideSafeX = isNarrowHud ? 12 : 16;

        const bw = Math.min(wCss - sideSafeX * 2, Math.max(isNarrowHud ? 250 : 296, nameW + pillW + hpW + 44));
        const bh = 64;
        const bx = Math.max(sideSafeX, Math.min(wCss - bw - sideSafeX, bossHudPt.x - bw / 2));
        const by = Math.max(topSafeY, Math.min(hCss * (isNarrowHud ? 0.34 : 0.42), bossHudPt.y - bh));

        // Gilded Imperial Obsidian Floating Boss Crest above Boss's head
        roundRectPath(bx, by, bw, bh, 10);
        const plateGrad = hudCtx.createLinearGradient(bx, by, bx, by + bh);
        plateGrad.addColorStop(0, 'rgba(20, 13, 30, 0.88)');
        plateGrad.addColorStop(1, 'rgba(10, 8, 18, 0.84)');
        hudCtx.fillStyle = plateGrad;
        hudCtx.fill();
        hudCtx.strokeStyle = snap.bossStaggerSec > 0 ? 'rgba(91, 155, 255, 0.9)' : 'rgba(245, 200, 112, 0.45)';
        hudCtx.lineWidth = 1.3;
        hudCtx.stroke();

        // Top champagne-gold hairline accent along Boss Crest
        hudCtx.fillStyle = snap.bossStaggerSec > 0 ? '#5b9bff' : 'rgba(245, 200, 112, 0.72)';
        hudCtx.fillRect(bx + 18, by, bw - 36, 1.5);

        // Row 1: Boss Name + Weakness Pill + HP numeric
        hudCtx.textAlign = 'left';
        hudCtx.textBaseline = 'middle';
        hudCtx.font = '700 13.5px "IBM Plex Sans", sans-serif';
        hudCtx.fillStyle = snap.bossEnraged ? '#ff9b85' : '#fff8ea';
        hudCtx.fillText(bossDisplayTitle, bx + 11, by + 16);

        // Weakness pill right beside Boss Name
        const pillX = bx + 18 + nameW;
        roundRectPath(pillX, by + 7, pillW, 18, 999);
        hudCtx.fillStyle = weakDef.softBg;
        hudCtx.fill();
        hudCtx.strokeStyle = weakDef.color;
        hudCtx.lineWidth = 1;
        hudCtx.stroke();
        hudCtx.font = '600 10.5px "IBM Plex Sans", sans-serif';
        hudCtx.fillStyle = '#ffffff';
        hudCtx.fillText(weakText, pillX + 6, by + 16);

        // HP Text right-aligned
        hudCtx.textAlign = 'right';
        hudCtx.font = '600 11px "IBM Plex Mono", monospace';
        hudCtx.fillStyle = 'rgba(255, 240, 210, 0.92)';
        hudCtx.fillText(hpText, bx + bw - 10, by + 16);

        // Row 2: Boss Gradient HP Bar (+ Shield bar if active)
        const barX = bx + 11;
        const barY = by + 30;
        const barW = bw - 22;
        const barH = 9;
        const hpRatio = Math.max(0, Math.min(1, snap.bossHp / Math.max(1, snap.bossMaxHp)));

        roundRectPath(barX, barY, barW, barH, 4.5);
        hudCtx.fillStyle = 'rgba(255, 255, 255, 0.12)';
        hudCtx.fill();

        if (hpRatio > 0) {
          const fillW = Math.max(6, barW * hpRatio);
          roundRectPath(barX, barY, fillW, barH, 4.5);
          if (snap.bossStaggerSec > 0) {
            hudCtx.fillStyle = '#5b9bff';
          } else {
            const hpGrad = hudCtx.createLinearGradient(barX, barY, barX + fillW, barY);
            hpGrad.addColorStop(0, '#c82333');
            hpGrad.addColorStop(0.65, boss.color);
            hpGrad.addColorStop(1, '#f5c86b');
            hudCtx.fillStyle = hpGrad;
          }
          hudCtx.fill();
        }

        if (snap.bossShield > 0) {
          const shRatio = Math.min(1, snap.bossShield / Math.max(160, snap.bossMaxHp * 0.25));
          roundRectPath(barX, barY, Math.max(6, barW * shRatio), 3, 2);
          hudCtx.fillStyle = '#7ec8ff';
          hudCtx.fill();
        }

        // Row 3: Next Action / Intent Countdown (Icon + Text — never color alone!)
        hudCtx.textAlign = 'left';
        hudCtx.font = '600 11.5px "IBM Plex Sans", sans-serif';
        const isDanger = snap.intent.kind === 'heavy' || snap.intent.kind === 'seal_break';
        hudCtx.fillStyle = isIntroActive
          ? '#ffd166'
          : snap.bossStaggerSec > 0
            ? '#7dd3fc'
            : isDanger
              ? '#ffd166'
              : 'rgba(245, 240, 232, 0.9)';
        const intentGlyph =
          snap.intent.kind === 'heavy'
            ? '⚠ '
            : snap.intent.kind === 'seal_break'
              ? '✦ '
              : snap.intent.kind === 'barrier'
                ? '🛡 '
                : '▸ ';
        const intentLabel = isIntroActive
          ? '✦ BOSS 登場 · 再拔一獎儀式'
          : snap.bossStaggerSec > 0
            ? `⚡ 破防中 STAGGER (+50% 增傷)`
            : `${intentGlyph}${snap.intent.nameZh}${snap.bossShield > 0 ? ` · 🛡 護盾 ${snap.bossShield}` : ''}`;
        hudCtx.fillText(intentLabel, bx + 11, by + 51);

        hudCtx.textAlign = 'right';
        hudCtx.font = '600 11.5px "IBM Plex Mono", monospace';
        hudCtx.fillText(
          isIntroActive
            ? `${Math.max(0, vis.bossIntroSec).toFixed(1)}s`
            : snap.bossStaggerSec > 0
              ? `${snap.bossStaggerSec.toFixed(1)}s`
              : `${Math.max(0, snap.intent.remainingSec).toFixed(1)}s`,
          bx + bw - 10,
          by + 51
        );
      }

      // Dramatic 「再拔一獎！」 Floating Callout during Boss Intro & Tear Attack
      const showIntroShout = isIntroActive && introElapsed >= 1.52 && introElapsed <= 3.68;
      const showAttackShout = isAttackBurst && attackElapsed >= 0.04 && attackElapsed <= 1.22;
      if (showIntroShout || showAttackShout) {
        const calloutPt = projectToHud(new THREE.Vector3(bossPos.x, bossPos.y + bossHeadY - 0.15, bossPos.z + 0.5), wCss, hCss);
        if (calloutPt.visible) {
          const localAge = showIntroShout ? introElapsed - 1.52 : attackElapsed - 0.04;
          const popScale = Math.min(1.0, 0.72 + Math.sin(Math.min(1, localAge * 7) * Math.PI * 0.5) * 0.34);
          const fadeOut = showIntroShout
            ? Math.min(1, (3.68 - introElapsed) * 2.5)
            : Math.min(1, (1.22 - attackElapsed) * 3.0);
          const cx = Math.max(120, Math.min(wCss - 120, calloutPt.x));
          const cy = Math.max(145, Math.min(hCss * 0.52, calloutPt.y + 42));
          hudCtx.save();
          hudCtx.translate(cx, cy);
          hudCtx.scale(popScale, popScale);
          hudCtx.globalAlpha = Math.max(0, Math.min(1, fadeOut));

          const text = showIntroShout
            ? '「再拔一獎！！」'
            : vis.bossAttackName
              ? `「再拔一獎！」 · ${vis.bossAttackName}`
              : '「再拔一獎！」';
          hudCtx.font = '800 19px "IBM Plex Sans", sans-serif';
          const tw = hudCtx.measureText(text).width;
          const pw = tw + 34;
          const ph = 38;
          roundRectPath(-pw / 2, -ph / 2, pw, ph, 19);
          hudCtx.fillStyle = 'rgba(14, 10, 22, 0.86)';
          hudCtx.fill();
          hudCtx.strokeStyle = '#ffd166';
          hudCtx.lineWidth = 2;
          hudCtx.stroke();

          hudCtx.textAlign = 'center';
          hudCtx.textBaseline = 'middle';
          hudCtx.fillStyle = '#ffd166';
          hudCtx.fillText(text, 0, 1);
          hudCtx.restore();
        }
      } else if (isIntroActive && introElapsed < 1.52) {
        const subPt = projectToHud(new THREE.Vector3(bossPos.x, bossPos.y + bossCoreY + 0.8, bossPos.z + 0.5), wCss, hCss);
        if (subPt.visible) {
          const cx = Math.max(130, Math.min(wCss - 130, subPt.x));
          const cy = Math.max(145, Math.min(hCss * 0.55, subPt.y));
          hudCtx.save();
          const text = '「校方欺我太甚……」';
          hudCtx.font = '600 14px "IBM Plex Sans", sans-serif';
          const tw = hudCtx.measureText(text).width;
          const pw = tw + 26;
          const ph = 30;
          roundRectPath(cx - pw / 2, cy - ph / 2, pw, ph, 15);
          hudCtx.fillStyle = 'rgba(10, 14, 26, 0.78)';
          hudCtx.fill();
          hudCtx.strokeStyle = 'rgba(255, 209, 102, 0.55)';
          hudCtx.lineWidth = 1.2;
          hudCtx.stroke();
          hudCtx.textAlign = 'center';
          hudCtx.textBaseline = 'middle';
          hudCtx.fillStyle = '#f8fafc';
          hudCtx.fillText(text, cx, cy + 0.5);
          hudCtx.restore();
        }
      }

      // Projected Co-Op Teammate Nameplates
      for (const item of teammateScreenLabels) {
        const { x, y, mate } = item;
        const label = `${mate.isHost ? '★ ' : ''}${mate.name}`;
        hudCtx.font = '600 11px "IBM Plex Sans", sans-serif';
        hudCtx.textAlign = 'center';
        hudCtx.textBaseline = 'middle';
        roundRectPath(x - 46, y - 20, 92, 26, 5);
        hudCtx.fillStyle = 'rgba(8, 12, 22, 0.78)';
        hudCtx.fill();
        hudCtx.strokeStyle = mate.color;
        hudCtx.lineWidth = 1.2;
        hudCtx.stroke();
        hudCtx.fillStyle = '#ffffff';
        hudCtx.fillText(label, x, y - 10);
        const hpRatio = Math.max(0, Math.min(1, mate.hp / Math.max(1, mate.maxHp)));
        hudCtx.fillStyle = 'rgba(255,255,255,0.2)';
        hudCtx.fillRect(x - 38, y - 1, 76, 3.5);
        hudCtx.fillStyle = '#3fc07a';
        hudCtx.fillRect(x - 38, y - 1, 76 * hpRatio, 3.5);
      }

      // Boss Teleport Blink Callout Tag
      if (bossBlinkBannerSec > 0 && snap.phase === 'fighting') {
        const blPt = projectToHud(new THREE.Vector3(bossPos.x, bossPos.y + bossCoreY + 0.9, bossPos.z + 0.4), wCss, hCss);
        if (blPt.visible) {
          hudCtx.save();
          hudCtx.globalAlpha = Math.min(1, bossBlinkBannerSec * 2.2);
          hudCtx.font = '700 13px "IBM Plex Mono", "IBM Plex Sans", sans-serif';
          hudCtx.textAlign = 'center';
          hudCtx.fillStyle = '#7ec8ff';
          hudCtx.fillText(bossPos.y > 0.6 ? '⚡ 空中瞬移 BLINK!' : '⚡ 瞬移 BLINK!', blPt.x, blPt.y);
          hudCtx.restore();
        }
      }

      // Projected Seal-Break Orbs
      if (orbScreenCoords.length > 0) {
        const bossTop = projectToHud(new THREE.Vector3(bossPos.x, bossPos.y + bossHeadY + 2.15, bossPos.z), wCss, hCss);
        if (bossTop.visible) {
          hudCtx.font = '600 12px "IBM Plex Sans", sans-serif';
          hudCtx.fillStyle = '#f5c451';
          hudCtx.textAlign = 'center';
          hudCtx.fillText('依序結出破印手勢！', bossTop.x, Math.max(58, bossTop.y));
        }
        for (const o of orbScreenCoords) {
          hudCtx.beginPath();
          hudCtx.arc(o.x, o.y, o.next ? 17 : 13.5, 0, Math.PI * 2);
          hudCtx.fillStyle = o.broken ? 'rgba(63,192,122,0.28)' : 'rgba(10,12,18,0.78)';
          hudCtx.fill();
          hudCtx.strokeStyle = o.broken ? '#3fc07a' : o.next ? '#ffffff' : o.color;
          hudCtx.lineWidth = o.next ? 2.4 : 1.5;
          hudCtx.stroke();

          hudCtx.font = '700 13px "IBM Plex Sans", sans-serif';
          hudCtx.fillStyle = o.broken ? '#3fc07a' : '#ffffff';
          hudCtx.textAlign = 'center';
          hudCtx.textBaseline = 'middle';
          hudCtx.fillText(o.broken ? '✓' : o.kanji, o.x, o.y + 0.5);
        }
      }

      // Boss Stagger Tag
      if (snap.bossStaggerSec > 0) {
        const bPt = projectToHud(new THREE.Vector3(bossPos.x, 0.7, bossPos.z + 0.8), wCss, hCss);
        if (bPt.visible) {
          hudCtx.font = '700 13px "IBM Plex Mono", monospace';
          hudCtx.fillStyle = '#5b9bff';
          hudCtx.textAlign = 'center';
          hudCtx.fillText(`STAGGERED · ${snap.bossStaggerSec.toFixed(1)}s (+50% DMG)`, bPt.x, bPt.y);
        }
      }

      // ---- 3D AUTO-AIM SYSTEM: Smoothly tracks & locks onto moving / flying / teleporting Boss Core! ----
      const bossCoreWorld = new THREE.Vector3(bossPos.x, bossPos.y + bossCoreY, bossPos.z + 0.65);
      const bossCorePt = projectToHud(bossCoreWorld, wCss, hCss);

      const rawAimX = bossCorePt.visible ? Math.max(0.06, Math.min(0.94, bossCorePt.x / wCss)) : 0.5;
      const rawAimY = bossCorePt.visible ? Math.max(0.08, Math.min(0.88, bossCorePt.y / hCss)) : 0.44;

      aimSmooth.x += (rawAimX - aimSmooth.x) * Math.min(1, dt * 14);
      aimSmooth.y += (rawAimY - aimSmooth.y) * Math.min(1, dt * 14);

      const retX = aimSmooth.x * wCss;
      const retY = aimSmooth.y * hCss;

      const distToCore = bossCorePt.visible ? Math.hypot(retX - bossCorePt.x, retY - bossCorePt.y) : 0;
      const aimQuality: AimState['quality'] = distToCore <= 64 ? 'core' : 'body';

      aimStateRef.current = {
        quality: aimQuality,
        worldX: bossCoreWorld.x,
        worldY: bossCoreWorld.y,
        worldZ: bossPos.z,
      };

      // Draw subtle Boss Core Sweet-Spot Diamond on the Boss Chest
      if (bossCorePt.visible && snap.phase === 'fighting') {
        hudCtx.save();
        hudCtx.translate(bossCorePt.x, bossCorePt.y);
        hudCtx.rotate(Math.PI / 4 + vis.time * 0.8);
        const dSize = aimQuality === 'core' ? 11 : 8;
        hudCtx.strokeStyle = aimQuality === 'core' ? '#ffd166' : 'rgba(255, 255, 255, 0.45)';
        hudCtx.lineWidth = aimQuality === 'core' ? 2 : 1.2;
        hudCtx.strokeRect(-dSize, -dSize, dSize * 2, dSize * 2);
        hudCtx.restore();
      }

      // Subtle charge sightline only while parting hands to launch
      if (cp > 0.04) {
        const handPt = projectToHud(handsAnchor.position, wCss, hCss);
        if (handPt.visible) {
          hudCtx.save();
          hudCtx.strokeStyle = aimQuality === 'core' ? 'rgba(255, 209, 102, 0.55)' : 'rgba(91, 155, 255, 0.45)';
          hudCtx.lineWidth = 1.6;
          hudCtx.setLineDash([5, 6]);
          hudCtx.beginPath();
          hudCtx.moveTo(handPt.x, handPt.y);
          hudCtx.lineTo(retX, retY);
          hudCtx.stroke();
          hudCtx.restore();
        }
      }

      // Draw Crisp Auto-Lock Arcane Crosshair Reticle
      if (bossCorePt.visible) {
        const isCore = aimQuality === 'core';
        const retColor = isCore ? '#ffd166' : '#5b9bff';
        const baseR = isCore ? 20 : 25;
        const r = Math.max(12, baseR - cp * 7);

        hudCtx.save();
        hudCtx.translate(retX, retY);

        // Rotating 4 corner lock-on arcs
        hudCtx.save();
        hudCtx.rotate(vis.time * (isCore ? 2.4 : 1.1));
        hudCtx.strokeStyle = retColor;
        hudCtx.lineWidth = isCore ? 2.4 : 1.8;
        for (let k = 0; k < 4; k++) {
          const a0 = (k * Math.PI) / 2 + 0.22;
          const a1 = (k * Math.PI) / 2 + Math.PI / 2 - 0.22;
          hudCtx.beginPath();
          hudCtx.arc(0, 0, r, a0, a1);
          hudCtx.stroke();
        }
        hudCtx.restore();

        // Crisp 4 crosshair ticks + center dot
        hudCtx.strokeStyle = retColor;
        hudCtx.lineWidth = 1.4;
        const tIn = r + 3;
        const tOut = r + 9;
        hudCtx.beginPath();
        hudCtx.moveTo(-tOut, 0); hudCtx.lineTo(-tIn, 0);
        hudCtx.moveTo(tIn, 0); hudCtx.lineTo(tOut, 0);
        hudCtx.moveTo(0, -tOut); hudCtx.lineTo(0, -tIn);
        hudCtx.moveTo(0, tIn); hudCtx.lineTo(0, tOut);
        hudCtx.stroke();

        hudCtx.beginPath();
        hudCtx.arc(0, 0, isCore ? 3.2 : 2.4, 0, Math.PI * 2);
        hudCtx.fillStyle = retColor;
        hudCtx.fill();

        // Micro lock-on status label
        hudCtx.font = '600 10.5px "IBM Plex Mono", "IBM Plex Sans", sans-serif';
        hudCtx.textAlign = 'center';
        hudCtx.textBaseline = 'top';
        hudCtx.fillStyle = retColor;
        hudCtx.fillText(isCore ? '◎ 自動鎖定' : '◎ 追蹤目標', 0, r + 13);
        hudCtx.restore();
      }

      // Floating Combat Numbers (tracks moving Humanoid Boss X/Z!)
      for (const f of vis.floats) {
        const alpha = Math.max(0, 1 - Math.pow(f.age / f.maxAge, 1.8));
        const isBossSide = f.x > 0.5;
        const anchor = isBossSide
          ? new THREE.Vector3(bossPos.x + (f.x - 0.74) * 5, bossPos.y + bossCoreY + 0.8 + f.age * 1.4, bossPos.z + 1.0)
          : new THREE.Vector3((f.x - 0.24) * 5, 2.25 + f.age * 1.0, 4.2);
        const pt = projectToHud(anchor, wCss, hCss);
        if (!pt.visible) continue;

        hudCtx.save();
        hudCtx.globalAlpha = alpha;
        hudCtx.font = `700 ${Math.round(20 * f.scale)}px "IBM Plex Sans", sans-serif`;
        hudCtx.textAlign = 'center';
        hudCtx.fillStyle = 'rgba(0,0,0,0.75)';
        hudCtx.fillText(f.text, pt.x + 1.5, pt.y + 1.5);
        hudCtx.fillStyle = f.color;
        hudCtx.fillText(f.text, pt.x, pt.y);
        if (f.subtext) {
          hudCtx.font = '500 11px "IBM Plex Mono", "IBM Plex Sans", sans-serif';
          hudCtx.fillStyle = 'rgba(255,255,255,0.92)';
          hudCtx.fillText(f.subtext, pt.x, pt.y + 18);
        }
        hudCtx.restore();
      }

      // Ready / Stage Clear / Victory / Defeat Gilded Story Banner (Safe-area clamped across portrait & ultrawide)
      if (snap.phase !== 'fighting') {
        const isReady = snap.phase === 'ready';
        const isCompact = wCss <= 760;
        const bannerW = Math.min(wCss - (isCompact ? 24 : 40), 560);
        const bannerH = isReady ? (isCompact ? 106 : 102) : (isCompact ? 118 : 114);
        const minBannerY = isCompact ? 184 : 138;
        const maxBannerY = Math.max(minBannerY, hCss - (isCompact ? 286 : 184) - bannerH);
        const desiredY = isReady ? hCss * (isCompact ? 0.42 : 0.54) : hCss * 0.42;
        const bannerY = Math.max(minBannerY, Math.min(maxBannerY, desiredY));
        const bannerX = (wCss - bannerW) / 2;

        roundRectPath(bannerX, bannerY, bannerW, bannerH, 12);
        const bgGrad = hudCtx.createLinearGradient(bannerX, bannerY, bannerX, bannerY + bannerH);
        bgGrad.addColorStop(0, 'rgba(22, 13, 32, 0.9)');
        bgGrad.addColorStop(1, 'rgba(10, 8, 18, 0.88)');
        hudCtx.fillStyle = bgGrad;
        hudCtx.fill();
        hudCtx.strokeStyle = 'rgba(245, 200, 112, 0.6)';
        hudCtx.lineWidth = 1.4;
        hudCtx.stroke();

        // Top ornamental gold accent line
        hudCtx.fillStyle = 'rgba(245, 200, 112, 0.88)';
        hudCtx.fillRect(bannerX + bannerW * 0.22, bannerY, bannerW * 0.56, 2);

        hudCtx.textAlign = 'center';
        hudCtx.textBaseline = 'middle';
        hudCtx.fillStyle = '#f8d47c';
        hudCtx.font = `700 ${isReady ? 15.5 : 19}px "IBM Plex Sans", sans-serif`;
        const heading =
          isReady
            ? `✦ ${boss.chapterZh} ✦`
            : snap.phase === 'stage_clear'
              ? `✦ 第 ${snap.bossIndex + 1} 幕突破 · ${boss.nameZh} 鎮壓！ ✦`
              : snap.phase === 'victory'
                ? '✦ 全三幕真相大白 · 畢典風暴平息 ✦'
                : '結界崩潰 · 未能平息怒火';
        hudCtx.fillText(heading, wCss * 0.5, bannerY + 24);

        const storyLine = isReady
          ? boss.storyPremise
          : snap.phase === 'stage_clear'
            ? boss.clearEpilogue
            : snap.phase === 'victory'
              ? boss.clearEpilogue
              : '提示：結滿 3 印後雙手划開發射；重擊前 1.35 秒內握拳可完美格擋反彈並回魔！';

        // Clean 2-line wrap for Chinese story text
        hudCtx.font = '400 12px "IBM Plex Sans", sans-serif';
        hudCtx.fillStyle = 'rgba(255, 244, 224, 0.9)';
        const maxLineW = bannerW - 36;
        const lines: string[] = [];
        let cur = '';
        for (const ch of storyLine) {
          if (hudCtx.measureText(cur + ch).width > maxLineW && cur.length > 0) {
            lines.push(cur);
            cur = ch;
          } else {
            cur += ch;
          }
        }
        if (cur) lines.push(cur);
        const startY = bannerY + (lines.length > 1 ? 47 : 54);
        lines.slice(0, 2).forEach((ln, idx) => {
          hudCtx.fillText(ln, wCss * 0.5, startY + idx * 17);
        });

        hudCtx.font = '600 11.5px "IBM Plex Mono", "IBM Plex Sans", sans-serif';
        hudCtx.fillStyle = 'rgba(245, 200, 112, 0.85)';
        const foot =
          isReady
            ? '開啟鏡頭＆麥克風 → 結滿 3 印後雙手從中間划開發射'
            : snap.phase === 'stage_clear'
              ? `累計分數 ${snap.score.toLocaleString()} · 點擊左上「下一關」進入下一幕`
              : `最終得分 ${snap.score.toLocaleString()} · 總傷害 ${snap.totalDamage.toLocaleString()} · 完美格擋 ${snap.perfectParries} 次`;
        hudCtx.fillText(foot, wCss * 0.5, bannerY + bannerH - 16);
      }

      hudCtx.restore();
      rafId = requestAnimationFrame(animate);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      customBossRig?.mixer?.stopAllAction();
      spellSynth.stopAwardCelebration();
      cancelAnimationFrame(rafId);
      ro.disconnect();
      container.removeEventListener('pointermove', onPointerMove);
      envRT.dispose();
      pmrem.dispose();
      glowTex.dispose();
      runeTex.dispose();
      dustGeo.dispose();
      sparkGeo.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [engine, theme, handRef, teammatesRef, castProgressRef, aimStateRef, localPlayerColor]);

  if (webglError) {
    return (
      <div className="cam-empty" style={{ position: 'static', minHeight: 320 }}>
        <div className="small">{webglError}</div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="arena-3d-host" aria-label="HandSeal Arena 3D 戰鬥競技場">
      <canvas ref={hudCanvasRef} className="arena-hud-overlay" />
    </div>
  );
}
