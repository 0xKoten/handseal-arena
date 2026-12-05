import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { LandmarkPoint, SealId } from '../types/game';
import { SEALS } from '../data/grimoire';
import {
  DualHandPartingTracker,
  GestureTemporalFilter,
  classifyHandLandmarks,
  type ClassificationResult,
} from './handClassifier';

export const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

let landmarkerPromise: Promise<HandLandmarker> | null = null;
const temporalFilter = new GestureTemporalFilter();
const partingTracker = new DualHandPartingTracker();

export async function getHandLandmarker(): Promise<HandLandmarker> {
  if (landmarkerPromise) return landmarkerPromise;

  landmarkerPromise = (async () => {
    const vision = await FilesetResolver.forVisionTasks('./mediapipe/wasm');
    const commonOpts = {
      runningMode: 'VIDEO' as const,
      numHands: 2,
      minHandDetectionConfidence: 0.62,
      minHandPresenceConfidence: 0.6,
      minTrackingConfidence: 0.6,
    };
    try {
      return await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: './mediapipe/hand_landmarker.task',
          delegate: 'GPU',
        },
        ...commonOpts,
      });
    } catch {
      return await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: './mediapipe/hand_landmarker.task',
          delegate: 'CPU',
        },
        ...commonOpts,
      });
    }
  })().catch((err) => {
    landmarkerPromise = null;
    throw err;
  });

  return landmarkerPromise;
}

export interface SealStabilityState {
  candidate: SealId | null;
  candidateSinceMs: number;
  lastSeenCandidateMs: number;
  lastLockedSeal: SealId | null;
  lastLockedAtMs: number;
  releasedSinceLock: boolean;
}

export function createStabilityState(): SealStabilityState {
  temporalFilter.reset();
  partingTracker.reset();
  return {
    candidate: null,
    candidateSinceMs: 0,
    lastSeenCandidateMs: 0,
    lastLockedSeal: null,
    lastLockedAtMs: 0,
    releasedSinceLock: true,
  };
}

/** Clears any stale arming state when a new seal locks in so finishing seal #3 never misfires */
export function resetPartingGesture() {
  partingTracker.reset();
}

export interface StabilityTickResult {
  lockedSeal: SealId | null;
  holdProgress: number;
}

/**
 * Prevents accidental transition misfires with a 95ms dropout grace window
 * so a single blurry frame never resets your lock progress!
 */
export function tickSealStability(
  state: SealStabilityState,
  classification: ClassificationResult,
  nowMs: number,
  holdMs: number
): StabilityTickResult {
  const seal =
    classification.releasing || classification.partingTriggered || classification.partingProgress > 0.28
      ? null
      : classification.seal;

  if (!seal || classification.confidence < 0.65) {
    // Grace window: tolerate tiny <=95ms frame dropouts before clearing candidate
    if (state.candidate && nowMs - state.lastSeenCandidateMs < 95) {
      const held = state.lastSeenCandidateMs - state.candidateSinceMs;
      return { lockedSeal: null, holdProgress: Math.min(0.95, held / Math.max(120, holdMs)) };
    }
    state.candidate = null;
    state.candidateSinceMs = 0;
    state.releasedSinceLock = true;
    return { lockedSeal: null, holdProgress: 0 };
  }

  state.lastSeenCandidateMs = nowMs;

  if (seal !== state.candidate) {
    state.candidate = seal;
    state.candidateSinceMs = nowMs;
    if (seal !== state.lastLockedSeal) {
      state.releasedSinceLock = true;
    }
    return { lockedSeal: null, holdProgress: 0 };
  }

  const sameSealCooldown = !state.releasedSinceLock && seal === state.lastLockedSeal;
  const elapsedSinceLock = nowMs - state.lastLockedAtMs;

  if (sameSealCooldown && elapsedSinceLock < 620) {
    return { lockedSeal: null, holdProgress: 0 };
  }

  const held = nowMs - state.candidateSinceMs;
  const progress = Math.min(1, held / Math.max(120, holdMs));

  if (held >= holdMs && elapsedSinceLock >= 260) {
    state.lastLockedSeal = seal;
    state.lastLockedAtMs = nowMs;
    state.releasedSinceLock = false;
    state.candidateSinceMs = nowMs;
    return { lockedSeal: seal, holdProgress: 1 };
  }

  return { lockedSeal: null, holdProgress: progress };
}

export function detectFrame(
  landmarker: HandLandmarker,
  video: HTMLVideoElement,
  nowMs: number
): { landmarks: LandmarkPoint[][]; classification: ClassificationResult } {
  const res = landmarker.detectForVideo(video, nowMs);

  // Pair image landmarks with 3D worldLandmarks and sort deterministically by wrist X
  // so left & right 3D hands NEVER swap/teleport between frames!
  const paired = (res.landmarks || []).map((hand, idx) => ({
    img: hand.map((p) => ({ x: p.x, y: p.y, z: p.z })),
    world: res.worldLandmarks?.[idx]?.map((p) => ({ x: p.x, y: p.y, z: p.z })),
  }));
  paired.sort((a, b) => (a.img[0]?.x ?? 0) - (b.img[0]?.x ?? 0));

  const landmarks = paired.map((p) => p.img);
  const worldLandmarks = paired.map((p) => p.world || p.img);

  const raw = classifyHandLandmarks(landmarks, worldLandmarks);
  const parting = partingTracker.update(landmarks, nowMs);
  raw.partingArmed = parting.armed;
  raw.partingProgress = parting.progress;
  raw.partingTriggered = parting.triggered;
  raw.releasing = parting.triggered || (parting.armed && parting.progress > 0.22);
  const classification = temporalFilter.push(raw);
  return { landmarks, classification };
}

export function drawHandSkeletonOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  landmarks: LandmarkPoint[][],
  detectedSeal: SealId | null,
  holdProgress: number,
  dualHandReady: boolean
): void {
  ctx.clearRect(0, 0, width, height);
  if (!landmarks || landmarks.length === 0) return;

  const accent = dualHandReady
    ? '#5b9bff'
    : detectedSeal
      ? SEALS[detectedSeal].color
      : '#a3a3a3';

  for (const hand of landmarks) {
    if (hand.length < 21) continue;

    const px = (pt: LandmarkPoint) => (1 - pt.x) * width;
    const py = (pt: LandmarkPoint) => pt.y * height;

    ctx.save();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.shadowColor = accent;
    ctx.shadowBlur = 8;

    ctx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
      ctx.moveTo(px(hand[a]), py(hand[a]));
      ctx.lineTo(px(hand[b]), py(hand[b]));
    }
    ctx.stroke();

    for (let i = 0; i < hand.length; i++) {
      const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
      const x = px(hand[i]);
      const y = py(hand[i]);
      ctx.beginPath();
      ctx.arc(x, y, isTip ? 4.2 : 2.4, 0, Math.PI * 2);
      ctx.fillStyle = isTip ? '#ffffff' : accent;
      ctx.fill();
      if (isTip) {
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }

    const cx = px(hand[9]);
    const cy = py(hand[9]);
    if (detectedSeal && holdProgress > 0.05) {
      const r = 22;
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * holdProgress);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.font = '600 13px "IBM Plex Sans", sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(SEALS[detectedSeal].kanji, cx, cy);
    }
    ctx.restore();
  }
}
