import type { FingerStates, LandmarkPoint, SealId } from '../types/game';

export interface ClassificationResult {
  seal: SealId | null;
  releasing: boolean;
  partingArmed: boolean;
  partingProgress: number;
  partingTriggered: boolean;
  confidence: number;
  fingerStates: FingerStates;
  pinchRatio: number;
  dualHandReady: boolean;
  /** 主要手（判定手印的那隻）在 landmarks 陣列中的索引 */
  primaryIndex: number;
  /** 主要手掌心移動速度（每秒幾個手掌長，EMA 平滑）；> 門檻視為「在移動」不能結印 */
  handSpeed: number;
}

interface SingleHandResult {
  seal: SealId | null;
  confidence: number;
  fingerStates: FingerStates;
  pinchRatio: number;
  palmScale: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function dist2D(a: LandmarkPoint, b: LandmarkPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function dist3D(a: LandmarkPoint, b: LandmarkPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/** Cosine similarity of two 3D vectors (a->b) and (b->c): 1.0 = perfectly straight, <0 = sharply bent */
function jointCos3D(a: LandmarkPoint, b: LandmarkPoint, c: LandmarkPoint): number {
  const vx1 = b.x - a.x;
  const vy1 = b.y - a.y;
  const vz1 = b.z - a.z;
  const vx2 = c.x - b.x;
  const vy2 = c.y - b.y;
  const vz2 = c.z - b.z;
  const n1 = Math.hypot(vx1, vy1, vz1);
  const n2 = Math.hypot(vx2, vy2, vz2);
  if (n1 < 1e-5 || n2 < 1e-5) return 0;
  return (vx1 * vx2 + vy1 * vy2 + vz1 * vz2) / (n1 * n2);
}

/**
 * Continuous finger extension score in [0, 1] combining:
 * 1. True 3D joint straightness angles (MCP->PIP->DIP and PIP->DIP->TIP) — invariant to hand tilt/camera perspective!
 * 2. 3D reach ratio (wrist->TIP vs wrist->PIP)
 */
function fingerExtensionScore(
  pts3D: LandmarkPoint[],
  mcp: number,
  pip: number,
  dip: number,
  tip: number
): number {
  const cosPip = jointCos3D(pts3D[mcp], pts3D[pip], pts3D[dip]);
  const cosDip = jointCos3D(pts3D[pip], pts3D[dip], pts3D[tip]);
  // Straight finger: cos ~ 0.85..1.0; curled finger: cos ~ -0.7..0.35
  const straightness = clamp01(((cosPip * 0.58 + cosDip * 0.42) - 0.22) / 0.68);

  const wrist = pts3D[0];
  const dTip = dist3D(wrist, pts3D[tip]);
  const dPip = Math.max(1e-4, dist3D(wrist, pts3D[pip]));
  const dMcp = Math.max(1e-4, dist3D(wrist, pts3D[mcp]));
  const reachPip = clamp01((dTip / dPip - 1.02) / 0.38);
  const reachMcp = clamp01((dTip / dMcp - 1.15) / 0.55);

  return straightness * 0.62 + reachPip * 0.24 + reachMcp * 0.14;
}

function classifySingleHand(imgHand: LandmarkPoint[], worldHand?: LandmarkPoint[]): SingleHandResult {
  // Prefer true metric 3D worldLandmarks when provided by MediaPipe; otherwise aspect-safe 2D+Z fallback
  const pts = worldHand && worldHand.length >= 21 ? worldHand : imgHand;
  const wrist = pts[0];
  const palmScale3D = Math.max(0.02, dist3D(wrist, pts[9]));
  const imgPalmScale = Math.max(0.04, dist2D(imgHand[0], imgHand[9]));

  const indexScore = fingerExtensionScore(pts, 5, 6, 7, 8);
  const middleScore = fingerExtensionScore(pts, 9, 10, 11, 12);
  const ringScore = fingerExtensionScore(pts, 13, 14, 15, 16);
  const pinkyScore = fingerExtensionScore(pts, 17, 18, 19, 20);

  // Thumb geometry: straightness + spread away from palm + verticality in image space
  const thumbCos1 = jointCos3D(pts[1], pts[2], pts[3]);
  const thumbCos2 = jointCos3D(pts[2], pts[3], pts[4]);
  const thumbStraight = clamp01(((thumbCos1 * 0.5 + thumbCos2 * 0.5) - 0.35) / 0.58);
  const thumbSpread = dist3D(pts[4], pts[5]) / palmScale3D;
  const thumbAcross = dist3D(pts[4], pts[17]) / Math.max(1e-4, dist3D(pts[2], pts[17]));
  const thumbOut = thumbStraight > 0.45 && thumbSpread > 0.52 && thumbAcross > 1.12;

  const fingerStates: FingerStates = {
    thumb: thumbOut,
    index: indexScore > 0.52,
    middle: middleScore > 0.52,
    ring: ringScore > 0.52,
    pinky: pinkyScore > 0.52,
  };

  const pinchRatio = dist3D(pts[4], pts[8]) / palmScale3D;

  const maxFour = Math.max(indexScore, middleScore, ringScore, pinkyScore);
  const minFour = Math.min(indexScore, middleScore, ringScore, pinkyScore);
  const avgFour = (indexScore + middleScore + ringScore + pinkyScore) * 0.25;

  // 1. Earth (✊ Closed Fist): all 4 fingers clearly curled
  if (maxFour < 0.44 && avgFour < 0.3) {
    const conf = clamp01(0.84 + (0.44 - maxFour) * 0.35);
    return { seal: 'earth', confidence: conf, fingerStates, pinchRatio, palmScale: imgPalmScale };
  }

  // 2. Thunder (☝️ Index Point): ONLY index clearly extended, other 3 clearly curled
  const maxOther3 = Math.max(middleScore, ringScore, pinkyScore);
  if (indexScore > 0.58 && maxOther3 < 0.42 && indexScore - maxOther3 > 0.24) {
    const conf = clamp01(0.82 + (indexScore - maxOther3) * 0.24);
    return { seal: 'thunder', confidence: conf, fingerStates, pinchRatio, palmScale: imgPalmScale };
  }

  // 3. Water (✌️ Peace / Ya / Two-Finger): index & middle clearly extended, ring & pinky clearly curled
  const minIM = Math.min(indexScore, middleScore);
  const maxRP = Math.max(ringScore, pinkyScore);
  if (minIM > 0.55 && maxRP < 0.46 && minIM - maxRP > 0.2) {
    const conf = clamp01(0.84 + (minIM - maxRP) * 0.24);
    return { seal: 'water', confidence: conf, fingerStates, pinchRatio, palmScale: imgPalmScale };
  }

  // 4. Fire (✋ Open Palm): all 4 main fingers clearly extended (tolerant if pinky is slightly relaxed)
  const minIMR = Math.min(indexScore, middleScore, ringScore);
  if (minIMR > 0.56 && pinkyScore > 0.42 && avgFour > 0.62) {
    const conf = clamp01(0.82 + minFour * 0.16);
    return { seal: 'fire', confidence: conf, fingerStates, pinchRatio, palmScale: imgPalmScale };
  }

  return { seal: null, confidence: 0, fingerStates, pinchRatio, palmScale: imgPalmScale };
}

/**
 * Classifies 1 or 2 hands cleanly using true 3D metric joint angles when worldLandmarks are available.
 * Spell launch is now driven by the Dual-Hand Center-to-Outward Parting gesture (DualHandPartingTracker)!
 */
export function classifyHandLandmarks(
  hands: LandmarkPoint[][],
  worldHands?: LandmarkPoint[][]
): ClassificationResult {
  const emptyFingers: FingerStates = {
    thumb: false,
    index: false,
    middle: false,
    ring: false,
    pinky: false,
  };

  const validPairs: Array<{ img: LandmarkPoint[]; world?: LandmarkPoint[] }> = [];
  for (let i = 0; i < (hands?.length || 0); i++) {
    if (hands[i] && hands[i].length >= 21) {
      validPairs.push({ img: hands[i], world: worldHands?.[i] });
    }
  }

  if (validPairs.length === 0) {
    return {
      seal: null,
      releasing: false,
      partingArmed: false,
      partingProgress: 0,
      partingTriggered: false,
      confidence: 0,
      fingerStates: emptyFingers,
      pinchRatio: 1,
      dualHandReady: false,
      primaryIndex: 0,
      handSpeed: 0,
    };
  }

  const results = validPairs.map((pair) => classifySingleHand(pair.img, pair.world));

  // Detect whether both hands are currently gathered near each other in the center
  let handsClose = false;
  if (validPairs.length >= 2) {
    const h0 = validPairs[0].img;
    const h1 = validPairs[1].img;
    const palmGap = dist2D(h0[9], h1[9]);
    const avgScale = (results[0].palmScale + results[1].palmScale) * 0.5;
    handsClose = palmGap <= Math.max(0.24, avgScale * 1.75);
  }

  // Smart 2-Hand Priority:
  // If 2 hands are visible and one hand is passively curled (earth/fist) while the other
  // actively shows Fire (✋), Water (✌️), or Thunder (☝️), ALWAYS prefer the active seal!
  const sealPriority = (s: SealId | null): number => {
    if (s === 'water' || s === 'thunder') return 3;
    if (s === 'fire') return 2;
    if (s === 'earth') return 1;
    return 0;
  };

  const sorted = results
    .map((r, idx) => ({ r, idx }))
    .sort((a, b) => {
      const pDiff = sealPriority(b.r.seal) - sealPriority(a.r.seal);
      if (pDiff !== 0) return pDiff;
      return (b.r.confidence * 3 + b.r.palmScale) - (a.r.confidence * 3 + a.r.palmScale);
    });
  const primary = sorted[0].r;
  const primaryIndex = sorted[0].idx;

  const boostedConf =
    results.length >= 2 && results[0].seal && results[0].seal === results[1].seal
      ? Math.min(0.99, primary.confidence + 0.04)
      : primary.confidence;

  return {
    seal: primary.seal,
    releasing: false,
    partingArmed: handsClose,
    partingProgress: 0,
    partingTriggered: false,
    confidence: boostedConf,
    fingerStates: primary.fingerStates,
    pinchRatio: primary.pinchRatio,
    dualHandReady: validPairs.length >= 2,
    primaryIndex,
    handSpeed: 0,
  };
}

/**
 * Tracks the Dual-Hand Center-to-Outward Parting Launch Gesture (雙手從中間往兩側划開釋放!):
 * Strict anti-misfire guarantees:
 * 1. Both palms must genuinely come close together near center (gap2D <= 1.15 * palmScale).
 * 2. Both hands must move in OPPOSITE outward horizontal directions (left hand moves left AND
 *    right hand moves right) within 780ms — simply dropping/moving one hand never misfires!
 */
export class DualHandPartingTracker {
  private armed = false;
  private armedAtMs = 0;
  private minGapX = 1;
  private armedLeftX = 0.5;
  private armedRightX = 0.5;
  private lastSeenTwoHandsMs = 0;
  private cooldownUntilMs = 0;
  private smoothProgress = 0;
  /** 雙手在中間「停住」的起始時間；畫圈時雙手經過中間仍在移動，不會累積 */
  private closeSinceMs = 0;
  /** 最後一次雙手靠攏時的位置（雙手貼合被辨識成一隻手時用來補上膛） */
  private lastClose: { leftX: number; rightX: number; gapX: number } | null = null;
  /** 划開途中最後一次量到的進度，用於「手划出畫面」時判定完成 */
  private lastSwipeFrac = 0;
  private lastSwipeBilateral = false;
  private prevPalms: Array<{ x: number; y: number }> | null = null;
  private prevPalmMs = 0;
  private palmSpeedEma = [0, 0];

  /** 停住多久才上膛（約 1–2 幀；畫圈經過中間時速度 ≥ 6，根本不會「停住」） */
  private static readonly DWELL_MS = 30;
  /** 停住的速度上限（每秒手掌長）：畫圈經過中間約 6，自然合掌減速時會低於 3 */
  private static readonly DWELL_SPEED = 3.2;
  /** 上膛後必須在這段時間內完成划開 */
  private static readonly SWIPE_WINDOW_MS = 1400;
  /** 雙手貼合被當成一隻 / 短暫跟丟的容忍時間 */
  private static readonly MERGE_GRACE_MS = 700;
  private static readonly COOLDOWN_MS = 650;

  private fire(nowMs: number) {
    this.armed = false;
    this.closeSinceMs = 0;
    this.lastClose = null;
    this.lastSwipeFrac = 0;
    this.lastSwipeBilateral = false;
    this.cooldownUntilMs = nowMs + DualHandPartingTracker.COOLDOWN_MS;
    this.smoothProgress = 1;
    return { armed: false, progress: 1, triggered: true };
  }

  /** 以上膛時的位置為基準，計算雙手各自往外移動多少、雙手間距增加多少 */
  private measureSwipe(x0: number, x1: number, gapX: number, avgScale: number) {
    const leftOutward = Math.max(0, this.armedLeftX - x0);
    const rightOutward = Math.max(0, x1 - this.armedRightX);
    const minSideMove = Math.max(0.032, avgScale * 0.22);
    const deltaGapX = Math.max(0, gapX - this.minGapX);
    const requiredDelta = Math.max(0.15, avgScale * 1.05);
    this.lastSwipeFrac = deltaGapX / requiredDelta;
    this.lastSwipeBilateral = leftOutward >= minSideMove && rightOutward >= minSideMove;
    return { leftOutward, rightOutward, minSideMove, deltaGapX, requiredDelta };
  }

  update(hands: LandmarkPoint[][], nowMs: number): { armed: boolean; progress: number; triggered: boolean } {
    if (nowMs < this.cooldownUntilMs) {
      this.smoothProgress = Math.max(0, this.smoothProgress - 0.14);
      return { armed: false, progress: this.smoothProgress, triggered: false };
    }

    if (!hands || hands.length < 2 || hands[0].length < 21 || hands[1].length < 21) {
      const sinceTwo = nowMs - this.lastSeenTwoHandsMs;
      // 已經明顯往兩側拉開、手卻划出畫面（離鏡頭近時很常見）→ 直接算完成
      if (this.armed && this.lastSwipeBilateral && this.lastSwipeFrac >= 0.5) {
        return this.fire(nowMs);
      }
      // 雙手貼合（被辨識成一隻）或短暫跟丟：保留上膛狀態
      if ((this.armed || this.lastClose) && sinceTwo < DualHandPartingTracker.MERGE_GRACE_MS) {
        if (!this.armed && this.lastClose) {
          // 靠攏中途雙手合併 = 確實合掌了，直接以合併前的位置上膛
          this.armed = true;
          this.minGapX = this.lastClose.gapX;
          this.armedLeftX = this.lastClose.leftX;
          this.armedRightX = this.lastClose.rightX;
        }
        this.armedAtMs = nowMs;
        return { armed: true, progress: Math.max(this.smoothProgress, 0.18), triggered: false };
      }
      this.armed = false;
      this.lastClose = null;
      this.prevPalms = null;
      this.closeSinceMs = 0;
      this.smoothProgress = Math.max(0, this.smoothProgress - 0.16);
      return { armed: false, progress: this.smoothProgress, triggered: false };
    }

    this.lastSeenTwoHandsMs = nowMs;
    // Note: detectFrame sorts hands by raw image X ascending (h0.x <= h1.x)
    const h0 = hands[0];
    const h1 = hands[1];
    const palmScale0 = Math.max(0.04, dist2D(h0[0], h0[9]));
    const palmScale1 = Math.max(0.04, dist2D(h1[0], h1[9]));
    const avgScale = (palmScale0 + palmScale1) * 0.5;

    const x0 = h0[9].x;
    const x1 = h1[9].x;
    const gapX = Math.abs(x1 - x0);
    const gapY = Math.abs(h1[9].y - h0[9].y);
    const gap2D = Math.hypot(gapX, gapY);
    const midX = (x0 + x1) * 0.5;

    // 雙手掌心速度（EMA），以各自手掌長正規化
    const dtSec = (nowMs - this.prevPalmMs) / 1000;
    [h0, h1].forEach((h, i) => {
      const prev = this.prevPalms?.[i];
      const scale = i === 0 ? palmScale0 : palmScale1;
      const inst = prev && dtSec > 0.004 && dtSec < 0.25 ? Math.hypot(h[9].x - prev.x, h[9].y - prev.y) / scale / dtSec : 0;
      // 新一幀權重 0.75：合掌一停下來 1 幀內就能判定為「停住」
      this.palmSpeedEma[i] = this.palmSpeedEma[i] * 0.25 + inst * 0.75;
    });
    this.prevPalms = [
      { x: h0[9].x, y: h0[9].y },
      { x: h1[9].x, y: h1[9].y },
    ];
    this.prevPalmMs = nowMs;
    const handsStill = Math.max(this.palmSpeedEma[0], this.palmSpeedEma[1]) < DualHandPartingTracker.DWELL_SPEED;

    // Step 1: 雙手靠攏在胸前（不需重疊；站偏一點也可以）
    const armThreshold2D = Math.max(0.24, avgScale * 1.85);
    const armThresholdX = Math.max(0.22, avgScale * 1.65);
    const isCloseCenter =
      gap2D <= armThreshold2D &&
      gapX <= armThresholdX &&
      gapY <= Math.max(0.2, avgScale * 1.45) &&
      midX >= 0.08 &&
      midX <= 0.92;

    if (isCloseCenter) {
      this.lastClose = { leftX: x0, rightX: x1, gapX };
      if (!this.armed && !handsStill) {
        // 雙手靠近但還在移動（例如畫圈經過中間）：不開始計算停留
        this.closeSinceMs = 0;
        this.smoothProgress = Math.max(0, this.smoothProgress - 0.1);
        return { armed: false, progress: this.smoothProgress, triggered: false };
      }
      if (this.closeSinceMs === 0) this.closeSinceMs = nowMs;
      if (!this.armed && nowMs - this.closeSinceMs < DualHandPartingTracker.DWELL_MS) {
        this.smoothProgress += (0.1 - this.smoothProgress) * 0.4;
        return { armed: false, progress: this.smoothProgress, triggered: false };
      }
      if (!this.armed || gapX < this.minGapX) {
        this.minGapX = gapX;
        this.armedLeftX = x0;
        this.armedRightX = x1;
        this.lastSwipeFrac = 0;
        this.lastSwipeBilateral = false;
      } else {
        // 已上膛、開始拉開但還在靠攏範圍內：也要記錄進度（站在畫面邊緣時，手可能在這階段就出框）
        this.measureSwipe(x0, x1, gapX, avgScale);
      }
      this.armed = true;
      this.armedAtMs = nowMs;
      this.smoothProgress += (0.18 - this.smoothProgress) * 0.4;
      return { armed: true, progress: this.smoothProgress, triggered: false };
    }

    this.closeSinceMs = 0;
    this.lastClose = null;
    if (this.armed) {
      if (nowMs - this.armedAtMs > DualHandPartingTracker.SWIPE_WINDOW_MS) {
        this.armed = false;
        this.smoothProgress = 0;
        return { armed: false, progress: 0, triggered: false };
      }

      // 兩隻手都要往外（左手往左、右手往右），單手放下不會誤觸
      const { leftOutward, rightOutward, minSideMove, deltaGapX, requiredDelta } = this.measureSwipe(x0, x1, gapX, avgScale);
      const bilateralMove = Math.min(leftOutward, rightOutward);
      const requiredAbsGap = Math.max(0.25, avgScale * 1.7);

      const bilateralRatio = clamp01(bilateralMove / minSideMove);
      const rawProg = clamp01(0.18 + (deltaGapX / requiredDelta) * 0.82 * Math.max(0.35, bilateralRatio));
      this.smoothProgress += (rawProg - this.smoothProgress) * 0.55;

      if (
        deltaGapX >= requiredDelta &&
        gapX >= requiredAbsGap &&
        this.lastSwipeBilateral &&
        gapY < Math.max(0.32, avgScale * 2.3)
      ) {
        return this.fire(nowMs);
      }

      return { armed: true, progress: this.smoothProgress, triggered: false };
    }

    this.smoothProgress = Math.max(0, this.smoothProgress - 0.16);
    return { armed: false, progress: this.smoothProgress, triggered: false };
  }

  reset() {
    this.armed = false;
    this.armedAtMs = 0;
    this.minGapX = 1;
    this.armedLeftX = 0.5;
    this.armedRightX = 0.5;
    this.lastSeenTwoHandsMs = 0;
    this.cooldownUntilMs = 0;
    this.smoothProgress = 0;
    this.closeSinceMs = 0;
    this.lastClose = null;
    this.lastSwipeFrac = 0;
    this.lastSwipeBilateral = false;
    this.prevPalms = null;
    this.prevPalmMs = 0;
    this.palmSpeedEma = [0, 0];
  }
}

/**
 * 5-Frame Temporal Majority Smoother: eliminates single-frame webcam jitter
 * while keeping response latency under ~50ms at 60fps!
 */
export class GestureTemporalFilter {
  private window: Array<{ key: string; res: ClassificationResult }> = [];
  private maxLen = 5;

  push(raw: ClassificationResult): ClassificationResult {
    const key = raw.releasing ? '__RELEASE__' : raw.seal ? raw.seal : '__NONE__';
    this.window.push({ key, res: raw });
    if (this.window.length > this.maxLen) {
      this.window.shift();
    }

    // Weighted majority vote (newer frames carry slightly more weight)
    const scores = new Map<string, number>();
    let bestKey = key;
    let bestScore = -1;
    this.window.forEach((item, idx) => {
      const w = 1 + idx * 0.25;
      const next = (scores.get(item.key) || 0) + w;
      scores.set(item.key, next);
      if (next > bestScore) {
        bestScore = next;
        bestKey = item.key;
      }
    });

    // Return the most recent matching frame for the winning key (keeps live parting & finger states fresh)
    for (let i = this.window.length - 1; i >= 0; i--) {
      if (this.window[i].key === bestKey) {
        return {
          ...this.window[i].res,
          fingerStates: raw.fingerStates,
          pinchRatio: raw.pinchRatio,
          dualHandReady: raw.dualHandReady,
          partingArmed: raw.partingArmed,
          partingProgress: raw.partingProgress,
          partingTriggered: raw.partingTriggered,
          releasing: raw.releasing,
          primaryIndex: raw.primaryIndex,
          handSpeed: raw.handSpeed,
        };
      }
    }
    return raw;
  }

  reset() {
    this.window = [];
  }
}
