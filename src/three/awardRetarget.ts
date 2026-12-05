import * as THREE from 'three';

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface BossAwardPose {
  bodyY: number;
  root: Vec3Tuple;
  spine: Vec3Tuple;
  head: Vec3Tuple;
  upperArmL: Vec3Tuple;
  forearmL: Vec3Tuple;
  upperArmR: Vec3Tuple;
  forearmR: Vec3Tuple;
  thighL: Vec3Tuple;
  shinL: Vec3Tuple;
  thighR: Vec3Tuple;
  shinR: Vec3Tuple;
  /** 0 = intact joined certificate, 0..1 = V-tear opening, 1 = fully torn into two halves */
  tearFrac: number;
  /** Inward paper snap curl intensity after tear release (1.64s - 1.88s) */
  snapCurl: number;
  /** Cheer bounce phase for paper flutter */
  cheerWave: number;
}

interface PoseKeyframe {
  t: number;
  bodyY: number;
  root: [number, number, number];
  spine: [number, number, number];
  head: [number, number, number];
  upperArmL: [number, number, number];
  forearmL: [number, number, number];
  upperArmR: [number, number, number];
  forearmR: [number, number, number];
  thighL: [number, number, number];
  shinL: [number, number, number];
  thighR: [number, number, number];
  shinR: [number, number, number];
}

function smoothstep(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec3(a: [number, number, number], b: [number, number, number], t: number): Vec3Tuple {
  return {
    x: lerp(a[0], b[0], t),
    y: lerp(a[1], b[1], t),
    z: lerp(a[2], b[2], t),
  };
}

/**
 * Retargeted 5-phase 「再拔一獎」 DoubleAwardVictory keyframes calibrated specifically for
 * the real photo-textured 11-bone Blender Boss (boss.glb / PersonRig).
 *
 * Bone delta conventions (verified from boss.glb rest matrices):
 * - root / spine / head: +rx pitches forward, +ry turns left (+X), +rz tilts
 * - upper_arm.L (+X side): -rx swings forward/up, -rz abducts outward/up, +rz adducts inward
 * - upper_arm.R (-X side): -rx swings forward/up, +rz abducts outward/up, -rz adducts inward
 * - forearm.L: -rx bends forward/up, +rz curls inward toward chest
 * - forearm.R: -rx bends forward/up, -rz curls inward toward chest
 * - thigh.L/R: -rx lifts thigh forward; shin.L/R: +rx bends knee backward
 *
 * Upper-arm amplitudes are carefully bounded so the single-mesh I-pose photo scan jacket
 * never tears or explodes, while the 97%-independent forearms drive full expressive gestures!
 */
const AWARD_KEYFRAMES: PoseKeyframe[] = [
  // Phase 1 (0.00s - 1.54s): Hold intact certificate at chest while "誰叫他只有戴聖……" plays
  {
    t: 0.0,
    bodyY: 0.0,
    root: [0.03, 0, 0],
    spine: [0.06, 0, 0],
    head: [0.14, 0.09, 0],
    upperArmL: [-0.50, 0.12, 0.05],
    forearmL: [-1.35, 0.0, 0.45],
    upperArmR: [-0.54, -0.12, -0.14],
    forearmR: [-1.28, 0.0, -0.35],
    thighL: [-0.07, 0, 0.04],
    shinL: [0.13, 0, 0],
    thighR: [-0.07, 0, -0.04],
    shinR: [0.13, 0, 0],
  },
  {
    t: 0.72,
    bodyY: 0.025,
    root: [0.03, 0, 0],
    spine: [0.05, 0, 0],
    head: [0.13, 0.08, 0],
    upperArmL: [-0.52, 0.12, 0.06],
    forearmL: [-1.37, 0.0, 0.46],
    upperArmR: [-0.56, -0.12, -0.14],
    forearmR: [-1.30, 0.0, -0.36],
    thighL: [-0.06, 0, 0.04],
    shinL: [0.11, 0, 0],
    thighR: [-0.06, 0, -0.04],
    shinR: [0.11, 0, 0],
  },
  {
    t: 1.52,
    bodyY: -0.04,
    root: [0.025, 0, 0],
    spine: [0.04, 0, 0],
    head: [0.10, 0.06, 0],
    upperArmL: [-0.52, 0.10, 0.04],
    forearmL: [-1.36, 0.0, 0.44],
    upperArmR: [-0.55, -0.10, -0.13],
    forearmR: [-1.29, 0.0, -0.34],
    thighL: [-0.14, 0, 0.05],
    shinL: [0.24, 0, 0],
    thighR: [-0.14, 0, -0.05],
    shinR: [0.24, 0, 0],
  },
  // Phase 2 (1.54s - 1.64s): Rapid 0.10s top-to-bottom V-tear!
  {
    t: 1.64,
    bodyY: -0.09,
    root: [0.02, 0, 0],
    spine: [0.03, 0, 0],
    head: [0.06, 0.03, 0],
    upperArmL: [-0.46, 0.0, -0.46],
    forearmL: [-1.02, 0.0, 0.04],
    upperArmR: [-0.48, 0.0, 0.36],
    forearmR: [-1.16, 0.0, -0.12],
    thighL: [-0.18, 0, 0.06],
    shinL: [0.30, 0, 0],
    thighR: [-0.18, 0, -0.06],
    shinR: [0.30, 0, 0],
  },
  // Phase 3 (1.64s - 1.82s): Inward paper snap + left arm horizontal pull, right forearm snaps toward chest
  {
    t: 1.82,
    bodyY: -0.11,
    root: [0.01, 0, 0],
    spine: [-0.02, 0, 0],
    head: [0.0, 0.01, 0],
    upperArmL: [-0.34, 0.0, -0.78],
    forearmL: [-0.62, 0.0, -0.15],
    upperArmR: [-0.44, 0.0, 0.30],
    forearmR: [-1.36, 0.0, -0.30],
    thighL: [-0.19, 0, 0.06],
    shinL: [0.31, 0, 0],
    thighR: [-0.19, 0, -0.06],
    shinR: [0.31, 0, 0],
  },
  // Phase 4 (1.82s - 2.02s): Wide lateral sweep upward into V-pose right on "再拔一獎！"
  {
    t: 2.02,
    bodyY: 0.05,
    root: [-0.01, 0, 0],
    spine: [-0.07, 0, 0],
    head: [-0.07, 0.03, 0],
    upperArmL: [-0.78, -0.08, -0.82],
    forearmL: [-1.52, 0.0, -0.18],
    upperArmR: [-0.76, 0.08, 0.80],
    forearmR: [-1.52, 0.0, 0.18],
    thighL: [-0.11, 0, 0.06],
    shinL: [0.19, 0, 0],
    thighR: [-0.11, 0, -0.06],
    shinR: [0.19, 0, 0],
  },
  // Phase 5 (2.02s - 3.81s): High V-pose victory cheer with rhythmic bounce!
  {
    t: 2.45,
    bodyY: 0.12,
    root: [-0.02, 0, 0],
    spine: [-0.10, 0, 0],
    head: [-0.12, 0.08, -0.02],
    upperArmL: [-0.86, -0.10, -0.88],
    forearmL: [-1.66, 0.0, -0.18],
    upperArmR: [-0.83, 0.10, 0.85],
    forearmR: [-1.66, 0.0, 0.18],
    thighL: [-0.08, 0, 0.06],
    shinL: [0.14, 0, 0],
    thighR: [-0.08, 0, -0.06],
    shinR: [0.14, 0, 0],
  },
  {
    t: 2.82,
    bodyY: -0.02,
    root: [0.01, 0, 0],
    spine: [-0.05, 0, 0],
    head: [-0.06, 0.02, 0.01],
    upperArmL: [-0.78, -0.08, -0.82],
    forearmL: [-1.50, 0.0, -0.16],
    upperArmR: [-0.76, 0.08, 0.79],
    forearmR: [-1.50, 0.0, 0.16],
    thighL: [-0.16, 0, 0.06],
    shinL: [0.27, 0, 0],
    thighR: [-0.16, 0, -0.06],
    shinR: [0.27, 0, 0],
  },
  {
    t: 3.22,
    bodyY: 0.11,
    root: [-0.01, 0, 0],
    spine: [-0.09, 0, 0],
    head: [-0.10, -0.04, 0.02],
    upperArmL: [-0.86, -0.10, -0.88],
    forearmL: [-1.65, 0.0, -0.18],
    upperArmR: [-0.84, 0.10, 0.85],
    forearmR: [-1.65, 0.0, 0.18],
    thighL: [-0.10, 0, 0.06],
    shinL: [0.17, 0, 0],
    thighR: [-0.10, 0, -0.06],
    shinR: [0.17, 0, 0],
  },
  {
    t: 3.81,
    bodyY: -0.03,
    root: [0.02, 0, 0],
    spine: [-0.04, 0, 0],
    head: [-0.07, -0.14, 0.03],
    upperArmL: [-0.82, -0.09, -0.84],
    forearmL: [-1.56, 0.0, -0.16],
    upperArmR: [-0.80, 0.09, 0.82],
    forearmR: [-1.56, 0.0, 0.16],
    thighL: [-0.17, 0, 0.06],
    shinL: [0.28, 0, 0],
    thighR: [-0.17, 0, -0.06],
    shinR: [0.28, 0, 0],
  },
];

export function evaluateBossAwardPose(tSec: number): BossAwardPose {
  const t = Math.max(0, Math.min(3.81, tSec));

  let k0 = AWARD_KEYFRAMES[0];
  let k1 = AWARD_KEYFRAMES[AWARD_KEYFRAMES.length - 1];
  for (let i = 0; i < AWARD_KEYFRAMES.length - 1; i++) {
    if (t >= AWARD_KEYFRAMES[i].t && t <= AWARD_KEYFRAMES[i + 1].t) {
      k0 = AWARD_KEYFRAMES[i];
      k1 = AWARD_KEYFRAMES[i + 1];
      break;
    }
  }
  const span = Math.max(1e-5, k1.t - k0.t);
  const alpha = smoothstep((t - k0.t) / span);

  // Tear progression (0.00-1.54 intact, 1.54-1.64 rapid 0.10s tear, >1.64 torn)
  const tearFrac = t <= 1.54 ? 0 : t >= 1.64 ? 1 : (t - 1.54) / 0.1;

  // Sharp inward elastic paper curl right after the bottom edge snaps apart (1.64s - 1.88s)
  let snapCurl = 0;
  if (t > 1.62 && t < 1.98) {
    if (t < 1.72) {
      snapCurl = smoothstep((t - 1.62) / 0.1);
    } else {
      snapCurl = 1 - smoothstep((t - 1.72) / 0.26);
    }
  }

  // Rhythmic cheer flutter during V-pose (1.95s - 3.81s)
  const cheerWave = t > 1.95 ? Math.sin((t - 1.95) * 9.5) * smoothstep((t - 1.95) / 0.25) : 0;

  return {
    bodyY: lerp(k0.bodyY, k1.bodyY, alpha),
    root: lerpVec3(k0.root, k1.root, alpha),
    spine: lerpVec3(k0.spine, k1.spine, alpha),
    head: lerpVec3(k0.head, k1.head, alpha),
    upperArmL: lerpVec3(k0.upperArmL, k1.upperArmL, alpha),
    forearmL: lerpVec3(k0.forearmL, k1.forearmL, alpha),
    upperArmR: lerpVec3(k0.upperArmR, k1.upperArmR, alpha),
    forearmR: lerpVec3(k0.forearmR, k1.forearmR, alpha),
    thighL: lerpVec3(k0.thighL, k1.thighL, alpha),
    shinL: lerpVec3(k0.shinL, k1.shinL, alpha),
    thighR: lerpVec3(k0.thighR, k1.thighR, alpha),
    shinR: lerpVec3(k0.shinR, k1.shinR, alpha),
    tearFrac,
    snapCurl,
    cheerWave,
  };
}

interface CertHalfRig {
  root: THREE.Group;
  midPivot: THREE.Group;
  botPivot: THREE.Group;
}

export interface AwardCertificateProp3D {
  root: THREE.Group;
  update: (
    pose: BossAwardPose,
    tSec: number,
    leftHandLocal: THREE.Vector3,
    rightHandLocal: THREE.Vector3
  ) => void;
  setTexture: (tex: THREE.Texture) => void;
  dispose: () => void;
}

/**
 * Builds a single hinged 3-segment half of the A4 Award Certificate (Top / Mid / Bot)
 * so it holds cleanly intact before t=1.54s, rips in a V-tear, snaps inward on release,
 * and flutters realistically in the real Boss's hands!
 *
 * side = +1 => Boss's LEFT hand half (+X side, viewer's right: U in [0.5, 1.0])
 * side = -1 => Boss's RIGHT hand half (-X side, viewer's left: U in [0.0, 0.5])
 */
function buildCertHalf(
  side: 1 | -1,
  mat: THREE.MeshStandardMaterial,
  flipYFalse: boolean
): CertHalfRig {
  // Normalized world units for 4.4-tall Boss (full A4 certificate ≈ 0.76 wide x 1.06 tall)
  const halfW = 0.38;
  const segH = 0.355;

  const u0 = side === -1 ? 0.0 : 0.5;
  const u1 = side === -1 ? 0.5 : 1.0;

  const makeSeg = (rowIdx: number, xOffset: number, yOffset: number) => {
    const geo = new THREE.PlaneGeometry(halfW, segH, 2, 2);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    // rowIdx: 0 = top third, 1 = mid third, 2 = bot third
    const fTop = rowIdx / 3;
    const fBot = (rowIdx + 1) / 3;
    const vTop = flipYFalse ? fTop : 1 - fTop;
    const vBot = flipYFalse ? fBot : 1 - fBot;

    for (let i = 0; i < uv.count; i++) {
      const pu = uv.getX(i); // 0..1 left-to-right across PlaneGeometry
      const pv = uv.getY(i); // 1 at top, 0 at bottom of PlaneGeometry
      uv.setXY(i, lerp(u0, u1, pu), lerp(vBot, vTop, pv));
    }
    uv.needsUpdate = true;

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(xOffset, yOffset, 0);
    mesh.frustumCulled = false;
    return mesh;
  };

  // Anchor pivot at the inner tear seam edge (x = 0) and top grip height (y = 0)
  // For side = +1 (Boss Left, +X): inner seam is left edge of plane -> mesh center at x = +halfW/2
  // For side = -1 (Boss Right, -X): inner seam is right edge of plane -> mesh center at x = -halfW/2
  const xCenter = side * (halfW * 0.5);

  const root = new THREE.Group();
  const topMesh = makeSeg(0, xCenter, -segH * 0.5);
  root.add(topMesh);

  const midPivot = new THREE.Group();
  midPivot.position.set(0, -segH, 0);
  const midMesh = makeSeg(1, xCenter, -segH * 0.5);
  midPivot.add(midMesh);
  root.add(midPivot);

  const botPivot = new THREE.Group();
  botPivot.position.set(0, -segH, 0);
  const botMesh = makeSeg(2, xCenter, -segH * 0.5);
  botPivot.add(botMesh);
  midPivot.add(botPivot);

  return { root, midPivot, botPivot };
}

export function buildAwardCertificateProp(certTex: THREE.Texture | null): AwardCertificateProp3D {
  const root = new THREE.Group();
  root.visible = false;

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: certTex || null,
    roughness: 0.72,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  const flipYFalse = certTex ? certTex.flipY === false : true;
  const leftHalf = buildCertHalf(1, mat, flipYFalse);
  const rightHalf = buildCertHalf(-1, mat, flipYFalse);
  root.add(leftHalf.root, rightHalf.root);

  const midPt = new THREE.Vector3();
  const leftAnchor = new THREE.Vector3();
  const rightAnchor = new THREE.Vector3();

  const update = (
    pose: BossAwardPose,
    tSec: number,
    leftHandLocal: THREE.Vector3,
    rightHandLocal: THREE.Vector3
  ) => {
    midPt.addVectors(leftHandLocal, rightHandLocal).multiplyScalar(0.5);

    const tear = pose.tearFrac;
    const snap = pose.snapCurl;
    const wave = pose.cheerWave;

    if (tear <= 0.001) {
      // Phase 1: Perfectly seamless intact A4 certificate held right between the real Boss's hands!
      const breatheZ = Math.sin(tSec * 2.6) * 0.015;
      const topY = midPt.y + 0.42;
      const zPos = midPt.z + 0.14 + breatheZ;

      leftHalf.root.position.set(midPt.x, topY, zPos);
      rightHalf.root.position.set(midPt.x, topY, zPos);

      leftHalf.root.rotation.set(-0.08, 0.02, 0);
      rightHalf.root.rotation.set(-0.08, -0.02, 0);

      leftHalf.midPivot.rotation.set(0.03, 0, 0);
      leftHalf.botPivot.rotation.set(0.04, 0, 0);
      rightHalf.midPivot.rotation.set(0.03, 0, 0);
      rightHalf.botPivot.rotation.set(0.04, 0, 0);
    } else if (tear < 1.0) {
      // Phase 2: 0.10s rapid top-to-bottom V-tear!
      const s = smoothstep(tear);
      const sepX = s * 0.24;
      const vAngle = s * 0.36;
      const topY = midPt.y + 0.42;
      const zPos = midPt.z + 0.16;

      leftHalf.root.position.set(midPt.x + sepX, topY, zPos);
      rightHalf.root.position.set(midPt.x - sepX, topY, zPos);

      // Top edges open outward into a sharp V-gap while bottom edge catches then rips
      leftHalf.root.rotation.set(-0.1, -0.18 * s, -vAngle);
      rightHalf.root.rotation.set(-0.1, 0.18 * s, vAngle);

      leftHalf.midPivot.rotation.set(0.12 * s, -0.16 * s, 0.08 * s);
      leftHalf.botPivot.rotation.set(0.18 * s, -0.22 * s, 0.12 * s);
      rightHalf.midPivot.rotation.set(0.12 * s, 0.16 * s, -0.08 * s);
      rightHalf.botPivot.rotation.set(0.18 * s, 0.22 * s, -0.12 * s);
    } else {
      // Phase 3-5: Torn halves track directly in the real Boss's left & right hands!
      // Smoothly transition anchor from tear center to exact left/right hand tips
      const followBlend = smoothstep((tSec - 1.64) / 0.14);

      leftAnchor.set(
        lerp(midPt.x + 0.24, leftHandLocal.x - 0.16, followBlend),
        lerp(midPt.y + 0.42, leftHandLocal.y + 0.34, followBlend),
        lerp(midPt.z + 0.16, leftHandLocal.z + 0.14, followBlend)
      );
      rightAnchor.set(
        lerp(midPt.x - 0.24, rightHandLocal.x + 0.16, followBlend),
        lerp(midPt.y + 0.42, rightHandLocal.y + 0.34, followBlend),
        lerp(midPt.z + 0.16, rightHandLocal.z + 0.14, followBlend)
      );

      leftHalf.root.position.copy(leftAnchor);
      rightHalf.root.position.copy(rightAnchor);

      // Inward elastic snap right after tear release + proud outward flutter in V-pose
      const cheerHold = smoothstep((tSec - 1.84) / 0.22);
      leftHalf.root.rotation.set(
        -0.12 + wave * 0.14 + snap * 0.22,
        -0.25 + snap * 0.55 + wave * 0.12,
        -0.28 + snap * 0.48 - cheerHold * 0.12 + wave * 0.08
      );
      rightHalf.root.rotation.set(
        -0.12 - wave * 0.14 + snap * 0.22,
        0.25 - snap * 0.55 - wave * 0.12,
        0.28 - snap * 0.48 + cheerHold * 0.12 - wave * 0.08
      );

      // 3-segment flexible paper bending (sharp inward curl during snap, lively wave during cheer)
      const bendMid = snap * 0.72 + wave * 0.18;
      const bendBot = snap * 0.88 + wave * 0.26;
      leftHalf.midPivot.rotation.set(bendMid * 0.45, snap * 0.42, bendMid * 0.32);
      leftHalf.botPivot.rotation.set(bendBot * 0.55, snap * 0.52, bendBot * 0.38);

      rightHalf.midPivot.rotation.set(bendMid * 0.45, -snap * 0.42, -bendMid * 0.32);
      rightHalf.botPivot.rotation.set(bendBot * 0.55, -snap * 0.52, -bendBot * 0.38);
    }
  };

  const setTexture = (tex: THREE.Texture) => {
    mat.map = tex;
    mat.needsUpdate = true;
  };

  const dispose = () => {
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry) m.geometry.dispose();
    });
    mat.dispose();
  };

  return { root, update, setTexture, dispose };
}
