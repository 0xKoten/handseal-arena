import * as THREE from 'three';
import { BOSSES, SEALS } from '../data/grimoire';
import { HAND_CONNECTIONS } from '../vision/handTracker';
import type { LandmarkPoint, SealId } from '../types/game';

export interface LimbRig {
  upper: THREE.Group;
  lower: THREE.Group;
}

export interface BossRig3D {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  core: THREE.Mesh;
  coreMat: THREE.MeshPhysicalMaterial;
  leftArm: LimbRig;
  rightArm: LimbRig;
  leftLeg: LimbRig;
  rightLeg: LimbRig;
  rings: THREE.Object3D[];
  orbiters: THREE.Object3D[];
  wings: THREE.Object3D[];
  lightningLines: THREE.Line[];
  shieldMesh: THREE.Mesh;
  telegraphRing: THREE.Mesh;
  telegraphMat: THREE.MeshBasicMaterial;
  eyeLocalY: number;
  headLocalY: number;
}

export interface MageRig3D {
  root: THREE.Group;
  body: THREE.Group;
  halo: THREE.Object3D;
  leftArm: LimbRig;
  rightArm: LimbRig;
  leftLeg: LimbRig;
  rightLeg: LimbRig;
  shieldDome: THREE.Mesh;
  shieldMat: THREE.MeshBasicMaterial;
  sealOrbs: THREE.Mesh[];
  sealOrbMats: THREE.MeshPhysicalMaterial[];
  accentColor: THREE.Color;
}

export interface HandRig3D {
  root: THREE.Group;
  joints: THREE.Mesh[];
  bones: THREE.Mesh[];
  palmRing: THREE.Mesh;
  palmGlow: THREE.Sprite;
  jointMat: THREE.MeshPhysicalMaterial;
  tipMat: THREE.MeshPhysicalMaterial;
  boneMat: THREE.MeshPhysicalMaterial;
  ringMat: THREE.MeshBasicMaterial;
}

/** Silky circular radial-gradient glow sprite texture */
export function createSoftGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.22, 'rgba(220, 238, 255, 0.85)');
  grad.addColorStop(0.55, 'rgba(120, 175, 255, 0.25)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** High-resolution (2048x1024) Celestial Crimson-Gold Twilight Sky Dome with Golden Eclipse Moon */
export function createSkyDome(): THREE.Mesh {
  const w = 2048;
  const h = 1024;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  // Rich zenith-to-horizon twilight gradient: midnight indigo -> imperial plum -> ember rose -> warm gold horizon
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#05040d');
  grad.addColorStop(0.24, '#0c091e');
  grad.addColorStop(0.46, '#1c1030');
  grad.addColorStop(0.62, '#3a1834');
  grad.addColorStop(0.73, '#7b2c3b');
  grad.addColorStop(0.81, '#c86a42');
  grad.addColorStop(0.86, '#e9b266');
  grad.addColorStop(0.91, '#261428');
  grad.addColorStop(1.0, '#090710');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Ethereal aurora / nebula ribbons across mid-sky
  const neb1 = ctx.createRadialGradient(w * 0.5, h * 0.44, 30, w * 0.5, h * 0.44, 620);
  neb1.addColorStop(0, 'rgba(245, 178, 92, 0.24)');
  neb1.addColorStop(0.38, 'rgba(186, 58, 96, 0.16)');
  neb1.addColorStop(0.72, 'rgba(84, 52, 168, 0.08)');
  neb1.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = neb1;
  ctx.fillRect(0, 0, w, h);

  const neb2 = ctx.createRadialGradient(w * 0.22, h * 0.52, 20, w * 0.22, h * 0.52, 420);
  neb2.addColorStop(0, 'rgba(91, 155, 255, 0.16)');
  neb2.addColorStop(0.6, 'rgba(130, 70, 210, 0.08)');
  neb2.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = neb2;
  ctx.fillRect(0, 0, w, h);

  // Soft stylized layered twilight horizon cloud bands
  for (let i = 0; i < 18; i++) {
    const cx = (i / 18) * w + (Math.random() - 0.5) * 140;
    const cy = h * (0.64 + Math.random() * 0.16);
    const rw = 160 + Math.random() * 240;
    const rh = 24 + Math.random() * 44;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, rh / rw);
    const cg = ctx.createRadialGradient(0, 0, 10, 0, 0, rw);
    cg.addColorStop(0, i % 2 === 0 ? 'rgba(255, 198, 125, 0.18)' : 'rgba(220, 92, 108, 0.14)');
    cg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 0, rw, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Luminous Golden Eclipse Moon positioned behind the Boss arena (-Z maps near u = 0.75 on SphereGeometry)
  const moonX = w * 0.75;
  const moonY = h * 0.36;
  const moonHalo = ctx.createRadialGradient(moonX, moonY, 24, moonX, moonY, 210);
  moonHalo.addColorStop(0, 'rgba(255, 232, 172, 0.85)');
  moonHalo.addColorStop(0.28, 'rgba(245, 178, 86, 0.36)');
  moonHalo.addColorStop(0.6, 'rgba(212, 74, 88, 0.12)');
  moonHalo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = moonHalo;
  ctx.fillRect(moonX - 220, moonY - 220, 440, 440);

  // Crisp golden eclipse ring
  ctx.save();
  ctx.beginPath();
  ctx.arc(moonX, moonY, 54, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 240, 200, 0.92)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(moonX - 5, moonY - 3, 47, 0, Math.PI * 2);
  ctx.fillStyle = '#130b24';
  ctx.fill();
  ctx.restore();

  // Crisp multi-tinted astral starfield in upper sky
  for (let i = 0; i < 480; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h * 0.62;
    const r = Math.random() * 1.35 + 0.35;
    const alpha = 0.25 + Math.random() * 0.72;
    const warm = i % 3 === 0;
    const sg = ctx.createRadialGradient(x, y, 0, x, y, r * 2.2);
    sg.addColorStop(0, warm ? `rgba(255, 234, 186, ${alpha})` : `rgba(214, 234, 255, ${alpha})`);
    sg.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return new THREE.Mesh(
    new THREE.SphereGeometry(66, 48, 32),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false })
  );
}

/** High-resolution (1024x1024) Imperial Gold & Vermilion Celestial Mandala Sanctum Floor Texture */
export function createRuneFloorTexture(maxAnisotropy = 8): THREE.CanvasTexture {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  const glow = ctx.createRadialGradient(cx, cy, 40, cx, cy, 490);
  glow.addColorStop(0, 'rgba(245, 196, 107, 0.16)');
  glow.addColorStop(0.55, 'rgba(217, 72, 58, 0.08)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  const ring = (r: number, lw: number, color: string, dash: number[] = []) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  };

  ring(492, 4.5, 'rgba(245, 200, 112, 0.72)');
  ring(470, 1.8, 'rgba(235, 108, 86, 0.48)', [20, 12]);
  ring(380, 2.8, 'rgba(245, 200, 112, 0.55)');
  ring(362, 1.4, 'rgba(130, 190, 255, 0.35)', [8, 10]);
  ring(252, 2.4, 'rgba(245, 200, 112, 0.48)', [14, 10]);
  ring(144, 3.0, 'rgba(245, 208, 128, 0.65)');

  ctx.strokeStyle = 'rgba(245, 196, 107, 0.42)';
  ctx.lineWidth = 2.2;
  for (let off = 0; off < 2; off++) {
    ctx.beginPath();
    for (let i = 0; i <= 4; i++) {
      const a = (Math.PI * 2 * i) / 4 + (off * Math.PI) / 4;
      const x = cx + Math.cos(a) * 378;
      const y = cy + Math.sin(a) * 378;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  for (let i = 0; i < 16; i++) {
    const a = (Math.PI * 2 * i) / 16;
    const major = i % 2 === 0;
    ctx.strokeStyle = major ? 'rgba(245, 198, 108, 0.38)' : 'rgba(235, 108, 86, 0.22)';
    ctx.lineWidth = major ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (major ? 144 : 252), cy + Math.sin(a) * (major ? 144 : 252));
    ctx.lineTo(cx + Math.cos(a) * 470, cy + Math.sin(a) * 470);
    ctx.stroke();

    if (major) {
      const nx = cx + Math.cos(a) * 425;
      const ny = cy + Math.sin(a) * 425;
      ctx.beginPath();
      ctx.arc(nx, ny, 7, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 215, 128, 0.72)';
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(16, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Helper to build a smooth articulated 2-segment humanoid limb (Arm or Leg)
 * with joint spheres, tapered capsules, and armored cuff/boot.
 */
function buildArticulatedLimb(opts: {
  upperLen: number;
  lowerLen: number;
  radiusTop: number;
  radiusMid: number;
  radiusEnd: number;
  armorMat: THREE.Material;
  accentMat: THREE.Material;
  metalMat: THREE.Material;
  isLeg?: boolean;
}): LimbRig {
  const upper = new THREE.Group();

  // Shoulder / Hip joint sphere
  const topJoint = new THREE.Mesh(
    new THREE.SphereGeometry(opts.radiusTop * 1.15, 18, 14),
    opts.metalMat
  );
  upper.add(topJoint);

  // Upper limb segment
  const upperMesh = new THREE.Mesh(
    new THREE.CapsuleGeometry(opts.radiusTop, Math.max(0.05, opts.upperLen - opts.radiusTop * 2), 10, 18),
    opts.armorMat
  );
  upperMesh.position.y = -opts.upperLen * 0.5;
  upper.add(upperMesh);

  // Lower limb group pivoted at Elbow / Knee
  const lower = new THREE.Group();
  lower.position.y = -opts.upperLen;
  upper.add(lower);

  // Elbow / Knee guard sphere
  const midJoint = new THREE.Mesh(
    new THREE.SphereGeometry(opts.radiusMid * 1.15, 16, 14),
    opts.accentMat
  );
  lower.add(midJoint);

  // Forearm / Shin segment
  const lowerMesh = new THREE.Mesh(
    new THREE.CapsuleGeometry(opts.radiusMid * 0.92, Math.max(0.05, opts.lowerLen - opts.radiusMid * 1.8), 10, 18),
    opts.armorMat
  );
  lowerMesh.position.y = -opts.lowerLen * 0.5;
  lower.add(lowerMesh);

  // Hand Gauntlet or Armored Boot
  if (opts.isLeg) {
    const boot = new THREE.Mesh(
      new THREE.CapsuleGeometry(opts.radiusEnd * 1.05, opts.radiusEnd * 1.4, 10, 16),
      opts.metalMat
    );
    boot.rotation.x = Math.PI / 2;
    boot.position.set(0, -opts.lowerLen, opts.radiusEnd * 0.65);
    lower.add(boot);
  } else {
    const cuff = new THREE.Mesh(
      new THREE.TorusGeometry(opts.radiusEnd * 1.15, opts.radiusEnd * 0.22, 10, 24),
      opts.accentMat
    );
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -opts.lowerLen * 0.82;
    const hand = new THREE.Mesh(
      new THREE.SphereGeometry(opts.radiusEnd * 1.18, 16, 14),
      opts.accentMat
    );
    hand.position.y = -opts.lowerLen;
    lower.add(cuff, hand);
  }

  return { upper, lower };
}

/**
 * Smooth High-Poly 4-Limbed Humanoid 3D Mage Character Model
 * (Articulated Arms + Legs + Armored Tunic + Split Cape + Hooded Head + Halo).
 */
export function buildMageRig(colorHex: string): MageRig3D {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const accent = new THREE.Color(colorHex);

  const armorMat = new THREE.MeshPhysicalMaterial({
    color: 0x161c2a,
    roughness: 0.36,
    metalness: 0.42,
    clearcoat: 0.5,
  });
  const trimMat = new THREE.MeshPhysicalMaterial({
    color: accent,
    emissive: accent,
    emissiveIntensity: 0.78,
    roughness: 0.16,
    metalness: 0.85,
    clearcoat: 0.95,
  });
  const capeMat = new THREE.MeshPhysicalMaterial({
    color: accent.clone().multiplyScalar(0.48),
    emissive: accent,
    emissiveIntensity: 0.18,
    roughness: 0.48,
    side: THREE.DoubleSide,
  });
  const metalMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6eefc,
    roughness: 0.18,
    metalness: 0.92,
    clearcoat: 0.85,
  });

  // Humanoid Pelvis / Waist (at y = 0.96)
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.21, 0.22, 24), armorMat);
  pelvis.position.y = 0.96;
  body.add(pelvis);

  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.026, 12, 36), trimMat);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 1.04;
  body.add(belt);

  // Sculpted Humanoid Chest / Torso
  const torsoProfile = [
    new THREE.Vector2(0.21, 0),
    new THREE.Vector2(0.28, 0.24),
    new THREE.Vector2(0.32, 0.52),
    new THREE.Vector2(0.22, 0.68),
  ];
  const torso = new THREE.Mesh(new THREE.LatheGeometry(torsoProfile, 28), armorMat);
  torso.position.y = 1.04;
  body.add(torso);

  // Chest Glowing Emblem
  const chestCore = new THREE.Mesh(new THREE.SphereGeometry(0.085, 18, 14), trimMat);
  chestCore.position.set(0, 1.44, -0.28);
  body.add(chestCore);

  // Flowing Back Cape (leaves both humanoid legs clearly visible!)
  const cape = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.54, 1.24, 24, 4, true, -Math.PI * 0.34, Math.PI * 0.68),
    capeMat
  );
  cape.position.set(0, 1.02, 0.1);
  body.add(cape);

  // Smooth Hooded Humanoid Head
  const headGroup = new THREE.Group();
  headGroup.position.y = 1.88;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.16, 16), armorMat);
  neck.position.y = -0.14;
  const hoodProfile = [
    new THREE.Vector2(0.27, -0.1),
    new THREE.Vector2(0.29, 0.04),
    new THREE.Vector2(0.22, 0.24),
    new THREE.Vector2(0.06, 0.42),
    new THREE.Vector2(0.01, 0.48),
  ];
  const hood = new THREE.Mesh(new THREE.LatheGeometry(hoodProfile, 28), armorMat);
  const face = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 24, 20),
    new THREE.MeshPhysicalMaterial({ color: 0x0a0e18, roughness: 0.15, metalness: 0.6 })
  );
  const visor = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.025, 0.15, 8, 16),
    new THREE.MeshBasicMaterial({ color: accent })
  );
  visor.rotation.z = Math.PI / 2;
  visor.position.set(0, 0.02, -0.17);
  headGroup.add(neck, hood, face, visor);
  body.add(headGroup);

  // Sculpted Metallic Shoulder Pauldrons
  for (const side of [-1, 1]) {
    const pauldron = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.65),
      metalMat
    );
    pauldron.scale.set(1.2, 0.85, 1.05);
    pauldron.position.set(side * 0.38, 1.62, 0);
    pauldron.rotation.z = -side * 0.3;
    body.add(pauldron);
  }

  // ---- 2 Articulated Humanoid Arms ----
  const leftArm = buildArticulatedLimb({
    upperLen: 0.36,
    lowerLen: 0.36,
    radiusTop: 0.072,
    radiusMid: 0.064,
    radiusEnd: 0.068,
    armorMat,
    accentMat: trimMat,
    metalMat,
  });
  leftArm.upper.position.set(-0.37, 1.56, 0);
  leftArm.upper.rotation.set(-0.45, 0, 0.18);
  leftArm.lower.rotation.x = -0.65;
  body.add(leftArm.upper);

  const rightArm = buildArticulatedLimb({
    upperLen: 0.36,
    lowerLen: 0.36,
    radiusTop: 0.072,
    radiusMid: 0.064,
    radiusEnd: 0.068,
    armorMat,
    accentMat: trimMat,
    metalMat,
  });
  rightArm.upper.position.set(0.37, 1.56, 0);
  rightArm.upper.rotation.set(-0.45, 0, -0.18);
  rightArm.lower.rotation.x = -0.65;
  body.add(rightArm.upper);

  // ---- 2 Articulated Humanoid Legs (facing -Z, so rotate boots -Z via rotation.y = Math.PI) ----
  const leftLeg = buildArticulatedLimb({
    upperLen: 0.44,
    lowerLen: 0.44,
    radiusTop: 0.095,
    radiusMid: 0.08,
    radiusEnd: 0.078,
    armorMat,
    accentMat: trimMat,
    metalMat,
    isLeg: true,
  });
  leftLeg.upper.position.set(-0.14, 0.92, 0);
  leftLeg.upper.rotation.y = Math.PI; // Feet point toward -Z (facing Boss)
  body.add(leftLeg.upper);

  const rightLeg = buildArticulatedLimb({
    upperLen: 0.44,
    lowerLen: 0.44,
    radiusTop: 0.095,
    radiusMid: 0.08,
    radiusEnd: 0.078,
    armorMat,
    accentMat: trimMat,
    metalMat,
    isLeg: true,
  });
  rightLeg.upper.position.set(0.14, 0.92, 0);
  rightLeg.upper.rotation.y = Math.PI;
  body.add(rightLeg.upper);

  // Subtle Arcane Halo behind shoulders
  const halo = new THREE.Group();
  halo.position.set(0, 1.62, 0.34);
  const haloOuter = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.016, 14, 64), trimMat);
  halo.add(haloOuter);
  body.add(halo);

  // Ground aura ring
  const baseRing = new THREE.Mesh(
    new THREE.RingGeometry(0.62, 0.69, 48),
    new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.34, side: THREE.DoubleSide })
  );
  baseRing.rotation.x = -Math.PI / 2;
  baseRing.position.y = 0.04;
  root.add(baseRing);

  const sealOrbs: THREE.Mesh[] = [];
  const sealOrbMats: THREE.MeshPhysicalMaterial[] = [];
  for (let i = 0; i < 3; i++) {
    const sm = new THREE.MeshPhysicalMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 1.15,
      roughness: 0.12,
      clearcoat: 1.0,
    });
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 16), sm);
    orb.visible = false;
    root.add(orb);
    sealOrbs.push(orb);
    sealOrbMats.push(sm);
  }

  // Front-only Guard Rune Ring (only shown while actively guarding)
  const shieldMat = new THREE.MeshBasicMaterial({
    color: accent,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const shieldDome = new THREE.Mesh(new THREE.RingGeometry(0.64, 0.75, 64), shieldMat);
  shieldDome.position.set(0, 1.25, -0.92);
  shieldDome.visible = false;
  root.add(shieldDome);

  return {
    root,
    body,
    halo,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    shieldDome,
    shieldMat,
    sealOrbs,
    sealOrbMats,
    accentColor: accent,
  };
}

/**
 * Smooth High-Poly 3D Articulated Spirit Hand (21 glossy joints + 21 smooth bone tubes + palm glow)
 */
export function create3DHandRig(glowTex: THREE.CanvasTexture): HandRig3D {
  const root = new THREE.Group();
  const jointMat = new THREE.MeshPhysicalMaterial({
    color: 0x5b9bff,
    emissive: 0x5b9bff,
    emissiveIntensity: 0.95,
    roughness: 0.15,
    metalness: 0.4,
    clearcoat: 1.0,
  });
  const tipMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    emissive: 0x5b9bff,
    emissiveIntensity: 1.45,
    roughness: 0.1,
    clearcoat: 1.0,
  });
  const boneMat = new THREE.MeshPhysicalMaterial({
    color: 0xaad0ff,
    emissive: 0x5b9bff,
    emissiveIntensity: 0.7,
    roughness: 0.2,
    transparent: true,
    opacity: 0.86,
  });

  const jointGeo = new THREE.SphereGeometry(0.031, 16, 14);
  const tipGeo = new THREE.SphereGeometry(0.042, 18, 16);
  const boneGeo = new THREE.CylinderGeometry(0.016, 0.016, 1, 12);

  const joints: THREE.Mesh[] = [];
  const tipSet = new Set([4, 8, 12, 16, 20]);
  for (let i = 0; i < 21; i++) {
    const m = new THREE.Mesh(tipSet.has(i) ? tipGeo : jointGeo, tipSet.has(i) ? tipMat : jointMat);
    root.add(m);
    joints.push(m);
  }

  const bones: THREE.Mesh[] = [];
  for (let i = 0; i < HAND_CONNECTIONS.length; i++) {
    const b = new THREE.Mesh(boneGeo, boneMat);
    root.add(b);
    bones.push(b);
  }

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x5b9bff,
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
  });
  const palmRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.01, 12, 48), ringMat);
  root.add(palmRing);

  const palmGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: 0x5b9bff,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  palmGlow.scale.set(0.6, 0.6, 1);
  root.add(palmGlow);

  return { root, joints, bones, palmRing, palmGlow, jointMat, tipMat, boneMat, ringMat };
}

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();

function syncBonesAndColor(rig: HandRig3D, seal: SealId | null, time: number) {
  const col = new THREE.Color(seal ? SEALS[seal].color : '#5b9bff');
  rig.jointMat.color.copy(col);
  rig.jointMat.emissive.copy(col);
  rig.tipMat.emissive.copy(col);
  rig.boneMat.emissive.copy(col);
  rig.ringMat.color.copy(col);
  (rig.palmGlow.material as THREE.SpriteMaterial).color.copy(col);

  for (let i = 0; i < HAND_CONNECTIONS.length; i++) {
    const [a, b] = HAND_CONNECTIONS[i];
    _vA.copy(rig.joints[a].position);
    _vB.copy(rig.joints[b].position);
    const len = _vA.distanceTo(_vB);
    const bone = rig.bones[i];
    if (len > 0.001) {
      _mid.addVectors(_vA, _vB).multiplyScalar(0.5);
      _dir.subVectors(_vB, _vA).normalize();
      _quat.setFromUnitVectors(_up, _dir);
      bone.position.copy(_mid);
      bone.quaternion.copy(_quat);
      bone.scale.set(1, len, 1);
      bone.visible = true;
    } else {
      bone.visible = false;
    }
  }

  rig.palmRing.position.copy(rig.joints[9].position);
  rig.palmRing.position.z -= 0.04;
  rig.palmRing.rotation.z = time * 2.1;
  rig.palmGlow.position.copy(rig.palmRing.position);
}

export function update3DHandFromLandmarks(
  rig: HandRig3D,
  landmarks: LandmarkPoint[],
  seal: SealId | null,
  time: number,
  spreadX = 2.9,
  spreadY = 2.0
) {
  rig.root.visible = true;
  for (let i = 0; i < 21; i++) {
    const pt = landmarks[i];
    if (!pt) continue;
    const x = (0.5 - pt.x) * spreadX;
    const y = (0.55 - pt.y) * spreadY;
    const z = -pt.z * 2.4;
    rig.joints[i].position.set(x, y, z);
  }
  syncBonesAndColor(rig, seal, time);
}

export function update3DHandPresetPose(
  rig: HandRig3D,
  seal: SealId | null,
  side: -1 | 1,
  time: number,
  castKick: number
) {
  rig.root.visible = true;
  const s = seal || 'fire';
  const ext = {
    thumb: s === 'fire',
    index: s === 'fire' || s === 'thunder' || s === 'water',
    middle: s === 'fire' || s === 'water',
    ring: s === 'fire',
    pinky: s === 'fire',
  };

  const ox = side * 0.72;
  const oy = -0.25 + Math.sin(time * 2.2 + side) * 0.04;
  const oz = -castKick * 0.45;

  rig.joints[0].position.set(ox, oy - 0.34, oz + 0.1);
  const tOpen = ext.thumb ? 1 : 0.35;
  rig.joints[1].position.set(ox - side * 0.14, oy - 0.22, oz + 0.06);
  rig.joints[2].position.set(ox - side * (0.24 * tOpen + 0.05), oy - 0.1, oz + 0.02);
  rig.joints[3].position.set(ox - side * (0.32 * tOpen + 0.06), oy + 0.01, oz - 0.02);
  rig.joints[4].position.set(ox - side * (0.38 * tOpen + 0.06), oy + 0.1, oz - 0.05);

  const fingers: Array<{ base: number; xOff: number; isUp: boolean; len: number; spread: number }> = [
    { base: 5, xOff: -side * 0.14, isUp: ext.index, len: 0.42, spread: s === 'water' ? -side * 0.1 : 0 },
    { base: 9, xOff: -side * 0.03, isUp: ext.middle, len: 0.46, spread: s === 'water' ? side * 0.09 : 0 },
    { base: 13, xOff: side * 0.08, isUp: ext.ring, len: 0.43, spread: 0 },
    { base: 17, xOff: side * 0.18, isUp: ext.pinky, len: 0.35, spread: 0 },
  ];

  for (const f of fingers) {
    const bx = ox + f.xOff;
    const by = oy - 0.02;
    rig.joints[f.base].position.set(bx, by, oz);

    if (f.isUp) {
      rig.joints[f.base + 1].position.set(bx + f.spread * 0.35, by + f.len * 0.38, oz - 0.02);
      rig.joints[f.base + 2].position.set(bx + f.spread * 0.7, by + f.len * 0.72, oz - 0.03);
      rig.joints[f.base + 3].position.set(bx + f.spread, by + f.len, oz - 0.04);
    } else {
      rig.joints[f.base + 1].position.set(bx, by + 0.09, oz - 0.09);
      rig.joints[f.base + 2].position.set(bx, by + 0.02, oz - 0.15);
      rig.joints[f.base + 3].position.set(bx, by - 0.07, oz - 0.11);
    }
  }

  syncBonesAndColor(rig, seal, time);
}

/**
 * 3 Towering High-Poly PBR 4-Limbed Humanoid Bosses!
 * All stand upright on the Sanctum floor (root.y = 0) with articulated Head, Torso,
 * 2 Arms, and 2 Legs so they stride, dash, wind up, and strike dynamically!
 */
export function buildBossRig3D(stageIndex: number, glowTex: THREE.CanvasTexture): BossRig3D {
  const boss = BOSSES[stageIndex] || BOSSES[0];
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const mainColor = new THREE.Color(boss.color);
  const accentColor = new THREE.Color(boss.accent);

  const rings: THREE.Object3D[] = [];
  const orbiters: THREE.Object3D[] = [];
  const wings: THREE.Object3D[] = [];
  const lightningLines: THREE.Line[] = [];

  const coreMat = new THREE.MeshPhysicalMaterial({
    color: mainColor,
    emissive: mainColor,
    emissiveIntensity: 1.05,
    roughness: 0.14,
    metalness: 0.45,
    clearcoat: 1.0,
  });

  const armorMat = new THREE.MeshPhysicalMaterial({
    color: stageIndex === 0 ? 0x1e161a : stageIndex === 1 ? 0x161d2e : 0x1a152a,
    emissive: mainColor,
    emissiveIntensity: 0.14,
    roughness: 0.24,
    metalness: 0.85,
    clearcoat: 0.78,
  });

  const trimMat = new THREE.MeshPhysicalMaterial({
    color: stageIndex === 1 ? 0xf6cf65 : stageIndex === 2 ? 0xeed58c : accentColor,
    emissive: mainColor,
    emissiveIntensity: stageIndex === 0 ? 0.85 : 0.48,
    roughness: 0.16,
    metalness: 0.9,
    clearcoat: 1.0,
  });

  // Boss Humanoid Proportions (Towering ~4.6 units tall!)
  const hipY = 1.95;
  const shoulderY = 3.42;
  const headY = 4.18;

  // Pelvis + Waist Armor
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.44, 0.48, 28), armorMat);
  pelvis.position.y = hipY;
  body.add(pelvis);

  const waistBelt = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.06, 14, 40), trimMat);
  waistBelt.rotation.x = Math.PI / 2;
  waistBelt.position.y = hipY + 0.18;
  body.add(waistBelt);

  // Sculpted Heroic V-Taper Humanoid Torso
  const torsoProfile = [
    new THREE.Vector2(0.46, 0),
    new THREE.Vector2(0.62, 0.48),
    new THREE.Vector2(0.84, 1.08),
    new THREE.Vector2(0.76, 1.46),
    new THREE.Vector2(0.42, 1.58),
  ];
  const torsoMesh = new THREE.Mesh(new THREE.LatheGeometry(torsoProfile, 32), armorMat);
  torsoMesh.scale.set(1.12, 1.0, 0.82);
  torsoMesh.position.y = hipY + 0.16;
  body.add(torsoMesh);

  // Glowing Weak-Point Chest Heart Core (Aiming Sweet Spot!)
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.36, 32, 24), coreMat);
  core.position.set(0, 3.05, 0.64);
  body.add(core);

  const coreHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: accentColor,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  coreHalo.scale.set(2.4, 2.4, 1);
  coreHalo.position.set(0, 3.05, 0.72);
  body.add(coreHalo);

  // Sculpted Humanoid Head
  const head = new THREE.Group();
  head.position.set(0, headY, 0.05);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.34, 20), armorMat);
  neck.position.y = -0.34;
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.42, 28, 24), armorMat);
  skull.scale.set(0.95, 1.12, 1.0);
  const visor = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.06, 0.44, 10, 20),
    new THREE.MeshBasicMaterial({ color: stageIndex === 2 ? 0xa5d8ff : 0xffe484 })
  );
  visor.rotation.z = Math.PI / 2;
  visor.position.set(0, 0.03, 0.36);
  head.add(neck, skull, visor);
  body.add(head);

  // Broad Armored Shoulder Pauldrons
  for (const side of [-1, 1]) {
    const pld = new THREE.Mesh(
      new THREE.SphereGeometry(0.46, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.68),
      trimMat
    );
    pld.scale.set(1.25, 0.9, 1.1);
    pld.position.set(side * 1.04, shoulderY + 0.12, 0);
    pld.rotation.z = -side * 0.34;
    body.add(pld);
  }

  // ---- 2 Towering Articulated Boss Arms ----
  const leftArm = buildArticulatedLimb({
    upperLen: 0.95,
    lowerLen: 0.95,
    radiusTop: 0.21,
    radiusMid: 0.18,
    radiusEnd: 0.2,
    armorMat,
    accentMat: trimMat,
    metalMat: trimMat,
  });
  leftArm.upper.position.set(-1.05, shoulderY, 0);
  leftArm.upper.rotation.z = -0.18;
  leftArm.lower.rotation.x = -0.35;
  body.add(leftArm.upper);

  const rightArm = buildArticulatedLimb({
    upperLen: 0.95,
    lowerLen: 0.95,
    radiusTop: 0.21,
    radiusMid: 0.18,
    radiusEnd: 0.2,
    armorMat,
    accentMat: trimMat,
    metalMat: trimMat,
  });
  rightArm.upper.position.set(1.05, shoulderY, 0);
  rightArm.upper.rotation.z = 0.18;
  rightArm.lower.rotation.x = -0.35;
  body.add(rightArm.upper);

  // ---- 2 Towering Articulated Boss Legs (Standing solidly at y = 0!) ----
  const leftLeg = buildArticulatedLimb({
    upperLen: 0.96,
    lowerLen: 0.96,
    radiusTop: 0.24,
    radiusMid: 0.2,
    radiusEnd: 0.19,
    armorMat,
    accentMat: trimMat,
    metalMat: armorMat,
    isLeg: true,
  });
  leftLeg.upper.position.set(-0.34, hipY, 0);
  body.add(leftLeg.upper);

  const rightLeg = buildArticulatedLimb({
    upperLen: 0.96,
    lowerLen: 0.96,
    radiusTop: 0.24,
    radiusMid: 0.2,
    radiusEnd: 0.19,
    armorMat,
    accentMat: trimMat,
    metalMat: armorMat,
    isLeg: true,
  });
  rightLeg.upper.position.set(0.34, hipY, 0);
  body.add(rightLeg.upper);

  // ---- Boss-Specific Signature Silhouette & Weapons ----
  if (stageIndex === 0) {
    // Stage 1: 緋紅炎魔 Ignis Warden — Curved Sweeping Demon Horns + Flame Greatsword + Back Magma Ring
    for (const side of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.28, 0.22, 0.0),
        new THREE.Vector3(side * 0.62, 0.56, 0.1),
        new THREE.Vector3(side * 0.78, 1.05, -0.06),
      ]);
      const horn = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.085, 12, false), trimMat);
      head.add(horn);
    }

    // Blazing Flame Greatsword in Right Hand!
    const sword = new THREE.Group();
    sword.position.set(0, -0.98, 0.12);
    sword.rotation.x = Math.PI * 0.42;
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.65, 16), armorMat);
    const guard = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 10, 24), trimMat);
    guard.position.y = 0.24;
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.18, 2.2, 4), trimMat);
    blade.scale.set(1.1, 1, 0.26);
    blade.position.y = 1.38;
    sword.add(hilt, guard, blade);
    rightArm.lower.add(sword);

    const backRing = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.06, 16, 64), trimMat);
    backRing.position.set(0, 3.25, -0.65);
    body.add(backRing);
    rings.push(backRing);
  } else if (stageIndex === 1) {
    // Stage 2: 蒼穹雷神 Raijin Construct — Thunder Samurai Crest + 6 Golden Taiko Drums + Thunder Spear + Plasma Wings
    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.85, 20), trimMat);
    crest.position.set(0, 0.62, 0.08);
    head.add(crest);

    // Golden Thunder Spear in Right Hand
    const spear = new THREE.Group();
    spear.position.set(0, -0.96, 0.1);
    spear.rotation.x = Math.PI * 0.45;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 3.1, 16), trimMat);
    shaft.position.y = 0.6;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.72, 16), new THREE.MeshBasicMaterial({ color: 0xfff5c0 }));
    tip.position.y = 2.4;
    spear.add(shaft, tip);
    rightArm.lower.add(spear);

    // Classic 6 Golden Raijin Drums Halo behind back + 3D Lightning Arcs
    const halo = new THREE.Group();
    halo.position.set(0, 3.35, -0.88);
    const drumGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.18, 28);
    drumGeo.rotateX(Math.PI / 2);
    const drumPositions: THREE.Vector3[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI * 2 * i) / 6;
      const pos = new THREE.Vector3(Math.cos(a) * 2.15, Math.sin(a) * 2.15, 0);
      drumPositions.push(pos);
      const drum = new THREE.Mesh(drumGeo, trimMat);
      drum.position.copy(pos);
      const face = new THREE.Mesh(new THREE.CircleGeometry(0.23, 24), new THREE.MeshBasicMaterial({ color: 0xfff5c0 }));
      face.position.z = 0.1;
      drum.add(face);
      halo.add(drum);
      orbiters.push(drum);
    }
    for (let i = 0; i < 6; i++) {
      const pts = Array.from({ length: 9 }, () => new THREE.Vector3());
      const lGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(
        lGeo,
        new THREE.LineBasicMaterial({ color: 0xffe885, transparent: true, opacity: 0.9 })
      );
      line.userData = { from: drumPositions[i], to: drumPositions[(i + 1) % 6] };
      halo.add(line);
      lightningLines.push(line);
    }
    body.add(halo);
    rings.push(halo);
  } else {
    // Stage 3: 虛空織夢者 Void Weaver — 6 Graceful Seraphim Wings + Celestial Crown + Dual Golden Astrolabe Rings
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.035, 14, 48), trimMat);
    crown.rotation.x = Math.PI * 0.42;
    crown.position.y = 0.42;
    head.add(crown);

    const wingMat = new THREE.MeshPhysicalMaterial({
      color: 0x7ab4ff,
      emissive: 0x7c3aed,
      emissiveIntensity: 0.72,
      roughness: 0.15,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.88,
    });
    const wingProfile = [
      new THREE.Vector2(0.01, -1.05),
      new THREE.Vector2(0.28, -0.3),
      new THREE.Vector2(0.2, 0.5),
      new THREE.Vector2(0.01, 1.25),
    ];
    const wingGeo = new THREE.LatheGeometry(wingProfile, 24);
    for (const side of [-1, 1]) {
      for (let tier = 0; tier < 3; tier++) {
        const w = new THREE.Mesh(wingGeo, wingMat);
        w.scale.set(1.0, 1.0 - tier * 0.1, 0.32);
        w.position.set(side * (1.25 + tier * 0.28), 3.6 - tier * 0.65, -0.6);
        w.rotation.z = side * (-1.05 - tier * 0.22);
        w.userData = { side, tier, baseRotZ: w.rotation.z };
        body.add(w);
        wings.push(w);
      }
    }

    const r1 = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.045, 16, 80), trimMat);
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.04, 16, 80), trimMat);
    r1.position.set(0, 3.25, -0.7);
    r2.position.set(0, 3.25, -0.7);
    r2.rotation.x = Math.PI / 3;
    body.add(r1, r2);
    rings.push(r1, r2);
  }

  // Smooth Translucent Boss Shield Barrier (only visible when bossShield > 0)
  const shieldMesh = new THREE.Mesh(
    new THREE.SphereGeometry(2.65, 36, 28),
    new THREE.MeshPhysicalMaterial({
      color: 0x5b9bff,
      emissive: 0x1d5fbf,
      emissiveIntensity: 0.42,
      transparent: true,
      opacity: 0.2,
      roughness: 0.08,
      clearcoat: 1.0,
    })
  );
  shieldMesh.position.y = 2.4;
  shieldMesh.visible = false;
  root.add(shieldMesh);

  // Smooth Floor Telegraph Ring right around Boss's feet
  const telegraphMat = new THREE.MeshBasicMaterial({
    color: mainColor,
    transparent: true,
    opacity: 0.52,
    side: THREE.DoubleSide,
  });
  const telegraphRing = new THREE.Mesh(new THREE.RingGeometry(1.55, 1.82, 64), telegraphMat);
  telegraphRing.rotation.x = -Math.PI / 2;
  telegraphRing.position.y = 0.06;
  root.add(telegraphRing);

  return {
    root,
    body,
    head,
    core,
    coreMat,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    rings,
    orbiters,
    wings,
    lightningLines,
    shieldMesh,
    telegraphRing,
    telegraphMat,
    eyeLocalY: 3.05,
    headLocalY: 5.05,
  };
}
