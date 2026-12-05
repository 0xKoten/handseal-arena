import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import type { GazeTelemetry, LandmarkPoint } from '../types/game';

let faceLandmarkerPromise: Promise<FaceLandmarker> | null = null;
const CALIB_STORAGE_KEY = 'handseal_gaze_calib_v1';

export type GazeFeatureVec = [number, number, number, number, number, number];

export interface GazeCalibrationSample {
  feat: GazeFeatureVec;
  tx: number;
  ty: number;
}

export interface GazeCalibrationModel {
  wx: number[]; // length 7: [bias, irisX, irisY, bsX, bsY, headYaw, headPitch]
  wy: number[];
  rmse: number;
  sampleCount: number;
  createdAt: number;
}

export async function getFaceLandmarker(): Promise<FaceLandmarker> {
  if (faceLandmarkerPromise) return faceLandmarkerPromise;

  faceLandmarkerPromise = (async () => {
    const vision = await FilesetResolver.forVisionTasks('./mediapipe/wasm');
    const commonOpts = {
      runningMode: 'VIDEO' as const,
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: false,
      minFaceDetectionConfidence: 0.55,
      minFacePresenceConfidence: 0.55,
      minTrackingConfidence: 0.55,
    };
    try {
      return await FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: './mediapipe/face_landmarker.task',
          delegate: 'GPU',
        },
        ...commonOpts,
      });
    } catch {
      return await FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: './mediapipe/face_landmarker.task',
          delegate: 'CPU',
        },
        ...commonOpts,
      });
    }
  })().catch((err) => {
    faceLandmarkerPromise = null;
    throw err;
  });

  return faceLandmarkerPromise;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** Solve linear system A * x = b via Gaussian elimination with partial pivoting */
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxVal) {
        maxVal = v;
        pivotRow = r;
      }
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const diag = M[col][col];
    if (Math.abs(diag) < 1e-10) continue;

    for (let j = col; j <= n; j++) {
      M[col][j] /= diag;
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (Math.abs(factor) < 1e-12) continue;
      for (let j = col; j <= n; j++) {
        M[r][j] -= factor * M[col][j];
      }
    }
  }

  return M.map((row) => row[n]);
}

function predictWithWeights(w: number[], feat: GazeFeatureVec): number {
  return (
    w[0] +
    w[1] * feat[0] +
    w[2] * feat[1] +
    w[3] * feat[2] +
    w[4] * feat[3] +
    w[5] * feat[4] +
    w[6] * feat[5]
  );
}

/**
 * Fits a personalized 2D Ridge Regression model mapping 6 gaze features
 * [irisX, irisY, bsX, bsY, headYaw, headPitch] -> exact viewport (screenX, screenY).
 * Automatically adapts to screen size, sitting distance, glasses, and webcam tilt!
 */
export function fitGazeCalibration(samples: GazeCalibrationSample[]): GazeCalibrationModel | null {
  if (samples.length < 15) return null;
  const dim = 7; // [1, irisX, irisY, bsX, bsY, headYaw, headPitch]
  const XtX: number[][] = Array.from({ length: dim }, () => new Array(dim).fill(0));
  const XtyX: number[] = new Array(dim).fill(0);
  const XtyY: number[] = new Array(dim).fill(0);

  for (const s of samples) {
    const phi = [1, s.feat[0], s.feat[1], s.feat[2], s.feat[3], s.feat[4], s.feat[5]];
    for (let i = 0; i < dim; i++) {
      XtyX[i] += phi[i] * s.tx;
      XtyY[i] += phi[i] * s.ty;
      for (let j = 0; j < dim; j++) {
        XtX[i][j] += phi[i] * phi[j];
      }
    }
  }

  // Tikhonov Ridge regularization (stronger on higher-variance cues, 0 on intercept)
  const lambdas = [1e-5, 0.04, 0.04, 0.06, 0.06, 0.03, 0.03];
  for (let i = 0; i < dim; i++) {
    XtX[i][i] += lambdas[i] * samples.length * 0.025;
  }

  const wx = solveLinearSystem(XtX, XtyX);
  const wy = solveLinearSystem(XtX, XtyY);

  if (wx.some((v) => !Number.isFinite(v)) || wy.some((v) => !Number.isFinite(v))) {
    return null;
  }

  let sqErr = 0;
  for (const s of samples) {
    const px = predictWithWeights(wx, s.feat);
    const py = predictWithWeights(wy, s.feat);
    sqErr += (px - s.tx) ** 2 + (py - s.ty) ** 2;
  }
  const rmse = Math.sqrt(sqErr / (samples.length * 2));

  return {
    wx,
    wy,
    rmse,
    sampleCount: samples.length,
    createdAt: Date.now(),
  };
}

export function loadSavedGazeCalibration(): GazeCalibrationModel | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CALIB_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GazeCalibrationModel;
    if (
      Array.isArray(parsed?.wx) &&
      parsed.wx.length === 7 &&
      Array.isArray(parsed?.wy) &&
      parsed.wy.length === 7
    ) {
      return parsed;
    }
  } catch {
    // ignore storage read errors
  }
  return null;
}

export function saveGazeCalibration(model: GazeCalibrationModel): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CALIB_STORAGE_KEY, JSON.stringify(model));
  } catch {
    // ignore storage quota errors
  }
}

export function clearSavedGazeCalibration(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CALIB_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export interface GazeEstimatorState {
  smoothX: number;
  smoothY: number;
  baseRawX: number;
  baseRawY: number;
  calibCount: number;
  calibSumX: number;
  calibSumY: number;
  calibrated: boolean;
  model: GazeCalibrationModel | null;
  lastRawX: number;
  lastRawY: number;
  lastFeat: GazeFeatureVec | null;
  lastBlinking: boolean;
  lastLeftIris: LandmarkPoint | null;
  lastRightIris: LandmarkPoint | null;
  lastDetectedAtMs: number;
}

export function createGazeEstimatorState(savedModel?: GazeCalibrationModel | null): GazeEstimatorState {
  const model = savedModel !== undefined ? savedModel : loadSavedGazeCalibration();
  return {
    smoothX: 0.5,
    smoothY: 0.44,
    baseRawX: 0,
    baseRawY: 0,
    calibCount: 0,
    calibSumX: 0,
    calibSumY: 0,
    calibrated: Boolean(model),
    model: model || null,
    lastRawX: 0,
    lastRawY: 0,
    lastFeat: null,
    lastBlinking: false,
    lastLeftIris: null,
    lastRightIris: null,
    lastDetectedAtMs: 0,
  };
}

export function applyGazeCalibrationModel(state: GazeEstimatorState, model: GazeCalibrationModel | null) {
  state.model = model;
  state.calibrated = Boolean(model);
  if (model) {
    saveGazeCalibration(model);
  } else {
    clearSavedGazeCalibration();
    state.calibCount = 0;
    state.calibSumX = 0;
    state.calibSumY = 0;
  }
}

/** Recenter neutral gaze origin (also adjusts saved model bias if 5-point model is active) */
export function recenterGaze(state: GazeEstimatorState) {
  if (state.model && state.lastFeat) {
    const curX = predictWithWeights(state.model.wx, state.lastFeat);
    const curY = predictWithWeights(state.model.wy, state.lastFeat);
    const updated: GazeCalibrationModel = {
      ...state.model,
      wx: [state.model.wx[0] + (0.5 - curX), ...state.model.wx.slice(1)],
      wy: [state.model.wy[0] + (0.45 - curY), ...state.model.wy.slice(1)],
    };
    applyGazeCalibrationModel(state, updated);
    return;
  }
  state.baseRawX = state.lastRawX;
  state.baseRawY = state.lastRawY;
  state.calibrated = true;
  state.calibCount = 18;
}

/**
 * High-Precision Multi-Cue Eye-Gaze Estimator (100% offline via MediaPipe 478-point FaceLandmarker):
 * - Uses personalized 5-point Ridge Regression model when calibrated (auto-saved in localStorage)
 * - Falls back seamlessly to rigid canthus-referenced Iris + Blendshape + 3D Head Pitch estimation
 */
export function detectGazeFrame(
  landmarker: FaceLandmarker,
  video: HTMLVideoElement,
  nowMs: number,
  state: GazeEstimatorState
): GazeTelemetry {
  const res = landmarker.detectForVideo(video, nowMs);
  const face = res.faceLandmarks?.[0];

  if (!face || face.length < 478) {
    const recentlySeen = nowMs - state.lastDetectedAtMs < 450;
    if (!recentlySeen) {
      state.lastFeat = null;
    }
    return {
      active: true,
      detected: recentlySeen,
      x: state.smoothX,
      y: state.smoothY,
      blinking: false,
      calibrated: state.calibrated,
      leftIris: recentlySeen ? state.lastLeftIris : null,
      rightIris: recentlySeen ? state.lastRightIris : null,
    };
  }

  state.lastDetectedAtMs = nowMs;

  // ---- 1. Rigid Canthus-Referenced Iris Tracking (immune to eyelid drop!) ----
  const rOuter = face[33];
  const rInner = face[133];
  const rIris = face[468];

  const lInner = face[362];
  const lOuter = face[263];
  const lIris = face[473];

  const rWidth = Math.max(0.012, Math.hypot(rInner.x - rOuter.x, rInner.y - rOuter.y));
  const lWidth = Math.max(0.012, Math.hypot(lOuter.x - lInner.x, lOuter.y - lInner.y));

  const rCenterX = (rOuter.x + rInner.x) * 0.5;
  const lCenterX = (lOuter.x + lInner.x) * 0.5;
  const irisX = (((rCenterX - rIris.x) / rWidth) + ((lCenterX - lIris.x) / lWidth)) * 0.5;

  const rCornerMidY = (rOuter.y + rInner.y) * 0.5;
  const lCornerMidY = (lOuter.y + lInner.y) * 0.5;
  const irisY = (((rIris.y - rCornerMidY) / rWidth) + ((lIris.y - lCornerMidY) / lWidth)) * 0.5;

  // ---- 2. MediaPipe Eye-Look & True Blink Blendshapes ----
  let bsX = 0;
  let bsY = 0;
  let blinkL = 0;
  let blinkR = 0;
  const cats = res.faceBlendshapes?.[0]?.categories;
  if (cats && cats.length > 0) {
    let lookInL = 0;
    let lookOutL = 0;
    let lookInR = 0;
    let lookOutR = 0;
    let lookUpL = 0;
    let lookUpR = 0;
    let lookDownL = 0;
    let lookDownR = 0;
    for (let i = 0; i < cats.length; i++) {
      const c = cats[i];
      switch (c.categoryName) {
        case 'eyeLookInLeft': lookInL = c.score; break;
        case 'eyeLookOutLeft': lookOutL = c.score; break;
        case 'eyeLookInRight': lookInR = c.score; break;
        case 'eyeLookOutRight': lookOutR = c.score; break;
        case 'eyeLookUpLeft': lookUpL = c.score; break;
        case 'eyeLookUpRight': lookUpR = c.score; break;
        case 'eyeLookDownLeft': lookDownL = c.score; break;
        case 'eyeLookDownRight': lookDownR = c.score; break;
        case 'eyeBlinkLeft': blinkL = c.score; break;
        case 'eyeBlinkRight': blinkR = c.score; break;
      }
    }
    bsX = ((lookInL + lookOutR) - (lookOutL + lookInR)) * 0.5;
    const upAvg = (lookUpL + lookUpR) * 0.5 * 1.5;
    const downAvg = (lookDownL + lookDownR) * 0.5;
    bsY = downAvg - upAvg;
  }

  const blinking = (blinkL + blinkR) * 0.5 > 0.58;

  // ---- 3. Rigid 3D Skull Head Yaw & Pitch ----
  const nose = face[1];
  const cheekR = face[234];
  const cheekL = face[454];
  const forehead = face[10];
  const chin = face[152];

  const faceW = Math.max(0.04, Math.abs(cheekL.x - cheekR.x));
  const faceH = Math.max(0.05, Math.abs(chin.y - forehead.y));
  const midCheekX = (cheekL.x + cheekR.x) * 0.5;
  const earMidY = (cheekR.y + cheekL.y) * 0.5;

  const headYaw = (midCheekX - nose.x) / faceW;
  const headPitch2D = (nose.y - earMidY) / faceH;
  const headPitch3D = (chin.z - forehead.z) / faceH;
  const headPitch = headPitch2D * 0.65 + headPitch3D * 0.55;

  const feat: GazeFeatureVec = [irisX, irisY, bsX, bsY, headYaw, headPitch];
  state.lastBlinking = blinking;
  if (!blinking) {
    state.lastFeat = feat;
  }

  const rawX = bsX * 0.52 + irisX * 0.58 + headYaw * 1.15;
  const rawY = blinking ? state.lastRawY : bsY * 0.55 + irisY * 1.35 + headPitch * 1.35;

  state.lastRawX = rawX;
  state.lastRawY = rawY;
  state.lastLeftIris = { x: lIris.x, y: lIris.y, z: lIris.z };
  state.lastRightIris = { x: rIris.x, y: rIris.y, z: rIris.z };

  let targetX: number;
  let targetY: number;

  if (state.model) {
    // Personalized 5-Point Ridge Regression prediction!
    targetX = clamp(predictWithWeights(state.model.wx, feat), 0.03, 0.97);
    targetY = blinking ? state.smoothY : clamp(predictWithWeights(state.model.wy, feat), 0.04, 0.92);
  } else {
    // Default uncalibrated fallback with automatic center baseline on first 16 frames
    if (!state.calibrated && !blinking) {
      state.calibSumX += rawX;
      state.calibSumY += rawY;
      state.calibCount += 1;
      state.baseRawX = state.calibSumX / state.calibCount;
      state.baseRawY = state.calibSumY / state.calibCount;
      if (state.calibCount >= 16) {
        state.calibrated = true;
      }
    }
    const dx = rawX - state.baseRawX;
    const dy = rawY - state.baseRawY;
    const verticalGain = dy < 0 ? 2.15 : 1.75;
    targetX = clamp(0.5 + dx * 1.65, 0.05, 0.95);
    targetY = clamp(0.45 + dy * verticalGain, 0.05, 0.90);
  }

  const vel = Math.hypot(targetX - state.smoothX, targetY - state.smoothY);
  const alpha = clamp(0.16 + vel * 2.4, 0.16, 0.62);

  state.smoothX += (targetX - state.smoothX) * alpha;
  if (!blinking) {
    state.smoothY += (targetY - state.smoothY) * alpha;
  }

  return {
    active: true,
    detected: true,
    x: state.smoothX,
    y: state.smoothY,
    blinking,
    calibrated: Boolean(state.model),
    leftIris: state.lastLeftIris,
    rightIris: state.lastRightIris,
  };
}

/** Draws subtle live cyan iris-tracking rings onto the mini webcam PiP overlay */
export function drawGazePipOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  gaze: GazeTelemetry
): void {
  if (!gaze.active || !gaze.detected) return;
  const irises = [gaze.leftIris, gaze.rightIris];
  ctx.save();
  for (const pt of irises) {
    if (!pt) continue;
    const x = (1 - pt.x) * width;
    const y = pt.y * height;
    ctx.beginPath();
    ctx.arc(x, y, 5.5, 0, Math.PI * 2);
    ctx.strokeStyle = gaze.blinking ? 'rgba(245, 196, 81, 0.7)' : '#38bdf8';
    ctx.lineWidth = 1.6;
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 8;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x, y, 1.8, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }
  ctx.restore();
}
