import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

/**
 * 玩家角色：headspin.glb（照片頭像 b-boy，19 骨人形 T-pose + 3.88 秒頭轉動作 BreakdanceHeadspin）。
 * - 戰鬥待機：以骨骼程式擺出 toprock 站姿（呼吸 + 彈跳），蓄力時雙手前推
 * - 施法：播放一段頭轉（第一圈 0.36–1.15s，1.5 倍速）
 * - 奧義：完整頭轉一次
 * - 準備 / 過關 / 全破：循環頭轉
 * - 格擋：雙拳護臉；落敗：跪倒
 * 站姿與頭轉之間用逐骨 slerp 混合，切換平順。
 */

const BONE_NAMES = [
  'Hips',
  'Spine',
  'Chest',
  'Neck',
  'Head',
  'LeftShoulder',
  'LeftUpperArm',
  'LeftForearm',
  'LeftHand',
  'RightShoulder',
  'RightUpperArm',
  'RightForearm',
  'RightHand',
  'LeftThigh',
  'LeftShin',
  'LeftFoot',
  'RightThigh',
  'RightShin',
  'RightFoot',
] as const;
type BoneName = (typeof BONE_NAMES)[number];

const MODEL_HEIGHT = 1.737;
const HIPS_REST_Y = 0.92;

let templatePromise: Promise<GLTF> | null = null;

/** 只下載一次，之後每位玩家都從同一份模板複製骨架 */
export function loadHeadspinTemplate(url = './models/headspin.glb'): Promise<GLTF> {
  if (!templatePromise) {
    templatePromise = new GLTFLoader().loadAsync(url).catch((err) => {
      templatePromise = null;
      throw err;
    });
  }
  return templatePromise;
}

export type AvatarMode = 'battle' | 'showcase' | 'defeat';

export interface AvatarPoseInput {
  time: number;
  mode: AvatarMode;
  /** 0..1 蓄力 / 出手時雙手前推 */
  castKick: number;
  guarding: boolean;
  /** 0..1 受擊後仰 */
  hit: number;
}

const _euler = new THREE.Euler(0, 0, 0, 'XYZ');
const _q = new THREE.Quaternion();
const _clipHips = new THREE.Vector3();

export class HeadspinAvatar {
  /** 掛到法師 root 底下（root 的前方是 -Z） */
  readonly object = new THREE.Group();
  private model: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private action: THREE.AnimationAction | null = null;
  private duration = 0;
  private bones: Partial<Record<BoneName, THREE.Bone>> = {};
  private boneList: THREE.Bone[] = [];
  private idleQ: THREE.Quaternion[] = [];
  private hipsIdle = new THREE.Vector3();
  private spinWeight = 0;
  private spinT = 0;
  private burst: { end: number; speed: number } | null = null;

  constructor(gltf: GLTF, height = 1.9) {
    this.model = cloneSkinned(gltf.scene);
    this.model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.frustumCulled = false;
    });
    this.model.scale.setScalar(height / MODEL_HEIGHT);
    // glTF 正面是 +Z；法師 root 的正面是 -Z（面向首領）
    this.model.rotation.y = Math.PI;
    this.object.add(this.model);

    for (const name of BONE_NAMES) {
      const b = this.model.getObjectByName(name) as THREE.Bone | undefined;
      if (b) {
        this.bones[name] = b;
        this.boneList.push(b);
        this.idleQ.push(new THREE.Quaternion());
      }
    }

    this.mixer = new THREE.AnimationMixer(this.model);
    const clip = gltf.animations.find((a) => a.name === 'BreakdanceHeadspin') ?? gltf.animations[0];
    if (clip) {
      this.action = this.mixer.clipAction(clip);
      this.action.play();
      this.duration = clip.duration;
    }
  }

  get loaded() {
    return this.boneList.length > 0;
  }

  /** 施法時頭轉一下；奧義時完整轉一輪 */
  burstSpin(kind: 'cast' | 'ult') {
    if (!this.action) return;
    if (kind === 'ult') {
      this.spinT = 0;
      this.burst = { end: this.duration, speed: 1.25 };
    } else {
      this.spinT = 0.36;
      this.burst = { end: 1.15, speed: 1.5 };
    }
  }

  private set(name: BoneName, rx: number, ry: number, rz: number) {
    const b = this.bones[name];
    if (!b) return;
    _euler.set(rx, ry, rz, 'XYZ');
    b.quaternion.setFromEuler(_euler);
  }

  /** 骨架是全單位旋轉的 T-pose：左臂沿 +X、右臂沿 -X、腿沿 -Y，正面 +Z */
  private applyIdle(p: AvatarPoseInput) {
    const t = p.time;
    const breathe = Math.sin(t * 2.4);
    const bounce = Math.abs(Math.sin(t * 3.2));
    const hips = this.bones.Hips;

    if (p.mode === 'defeat') {
      if (hips) hips.position.set(0, 0.42, 0);
      this.set('Hips', 0, 0, 0);
      this.set('Spine', 0.7, 0, 0);
      this.set('Chest', 0.2, 0, 0);
      this.set('Neck', 0.2, 0, 0);
      this.set('Head', 0.4 + breathe * 0.02, 0, 0);
      this.set('LeftShoulder', 0, 0, 0);
      this.set('RightShoulder', 0, 0, 0);
      this.set('LeftUpperArm', -0.35, 0, -1.35);
      this.set('RightUpperArm', -0.35, 0, 1.35);
      this.set('LeftForearm', 0, -0.3, 0);
      this.set('RightForearm', 0, 0.3, 0);
      this.set('LeftHand', 0, 0, 0);
      this.set('RightHand', 0, 0, 0);
      this.set('LeftThigh', -1.45, 0, 0.12);
      this.set('RightThigh', -1.45, 0, -0.12);
      this.set('LeftShin', 2.3, 0, 0);
      this.set('RightShin', 2.3, 0, 0);
      this.set('LeftFoot', 0, 0, 0);
      this.set('RightFoot', 0, 0, 0);
      return;
    }

    const guard = p.guarding ? 1 : 0;
    const kick = Math.max(0, Math.min(1, p.castKick)) * (1 - guard);
    const hit = Math.max(0, Math.min(1, p.hit));

    if (hips) hips.position.set(0, HIPS_REST_Y - 0.035 * bounce - 0.06 * guard, 0);
    this.set('Hips', 0, Math.sin(t * 1.6) * 0.06, 0);
    this.set('Spine', 0.05 + breathe * 0.02 + guard * 0.18 - hit * 0.25, 0, 0);
    this.set('Chest', 0.03 + kick * 0.1, 0, 0);
    this.set('Neck', 0, 0, 0);
    this.set('Head', -0.05 - hit * 0.25 + guard * 0.1, Math.sin(t * 0.9) * 0.08, 0);
    this.set('LeftShoulder', 0, 0, 0);
    this.set('RightShoulder', 0, 0, 0);

    // 手臂：待機下垂 → 蓄力往前推 → 格擋雙拳護臉
    const idleRx = -0.15 + breathe * 0.03;
    const armRx = idleRx * (1 - kick) + -1.35 * kick;
    const armRz = 1.25 * (1 - kick) + 0.9 * kick;
    const foreBend = 0.55 * (1 - kick) + 0.08 * kick;
    this.set('LeftUpperArm', armRx * (1 - guard) + -1.15 * guard, 0, -(armRz * (1 - guard) + 0.95 * guard));
    this.set('RightUpperArm', armRx * (1 - guard) + -1.15 * guard, 0, armRz * (1 - guard) + 0.95 * guard);
    this.set('LeftForearm', 0, -(foreBend * (1 - guard) + 1.9 * guard), 0);
    this.set('RightForearm', 0, foreBend * (1 - guard) + 1.9 * guard, 0);
    this.set('LeftHand', 0, 0, 0);
    this.set('RightHand', 0, 0, 0);

    // 腿：b-boy toprock 小彈跳
    this.set('LeftThigh', -0.06 - 0.16 * bounce - 0.2 * guard, 0, 0.1);
    this.set('RightThigh', -0.06 - 0.16 * bounce - 0.2 * guard, 0, -0.1);
    this.set('LeftShin', 0.1 + 0.3 * bounce + 0.35 * guard, 0, 0);
    this.set('RightShin', 0.1 + 0.3 * bounce + 0.35 * guard, 0, 0);
    this.set('LeftFoot', 0, 0, 0);
    this.set('RightFoot', 0, 0, 0);
  }

  update(dt: number, p: AvatarPoseInput) {
    if (!this.loaded) return;

    // 1. 頭轉時間軸
    if (p.mode === 'showcase' && this.action) {
      this.burst = null;
      this.spinT = (this.spinT + dt) % Math.max(0.1, this.duration);
    } else if (this.burst) {
      this.spinT += dt * this.burst.speed;
      if (this.spinT >= this.burst.end) {
        this.spinT = this.burst.end;
        this.burst = null;
      }
    }
    const wantSpin = Boolean(this.action) && (p.mode === 'showcase' || this.burst !== null);
    this.spinWeight += ((wantSpin ? 1 : 0) - this.spinWeight) * Math.min(1, dt * 14);

    // 2. 站姿（程式擺骨）
    this.applyIdle(p);

    // 3. 疊上頭轉動作：逐骨 slerp（weight 0 = 站姿，1 = 頭轉）
    const w = this.spinWeight;
    if (w > 0.002 && this.action) {
      const hips = this.bones.Hips;
      this.boneList.forEach((b, i) => this.idleQ[i].copy(b.quaternion));
      if (hips) this.hipsIdle.copy(hips.position);
      this.action.time = this.spinT;
      this.mixer.update(0);
      this.boneList.forEach((b, i) => {
        _q.copy(this.idleQ[i]).slerp(b.quaternion, w);
        b.quaternion.copy(_q);
      });
      if (hips) {
        _clipHips.copy(hips.position);
        hips.position.lerpVectors(this.hipsIdle, _clipHips, w);
      }
    }
  }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    this.object.parent?.remove(this.object);
  }
}
