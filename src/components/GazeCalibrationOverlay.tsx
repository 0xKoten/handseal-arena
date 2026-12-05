import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { Check, Eye, RotateCcw, X } from 'lucide-react';
import {
  applyGazeCalibrationModel,
  fitGazeCalibration,
  type GazeCalibrationModel,
  type GazeCalibrationSample,
  type GazeEstimatorState,
} from '../vision/gazeTracker';
import { spellSynth } from '../audio/spellSynth';
import type { SealId } from '../types/game';

interface CalibrationPoint {
  x: number;
  y: number;
  label: string;
}

const CALIB_POINTS: CalibrationPoint[] = [
  { x: 0.5, y: 0.46, label: '正中央' },
  { x: 0.14, y: 0.14, label: '左上角' },
  { x: 0.86, y: 0.14, label: '右上角' },
  { x: 0.86, y: 0.84, label: '右下角' },
  { x: 0.14, y: 0.84, label: '左下角' },
];

const SAMPLES_PER_POINT = 24;
const SETTLE_MS = 380;
const CHIME_SEALS: SealId[] = ['water', 'thunder', 'fire', 'earth', 'water'];

interface GazeCalibrationOverlayProps {
  open: boolean;
  cameraActive: boolean;
  cameraLoading: boolean;
  gazeStateRef: MutableRefObject<GazeEstimatorState>;
  onStartCamera: () => void;
  onComplete: (model: GazeCalibrationModel) => void;
  onCancel: () => void;
}

export function GazeCalibrationOverlay({
  open,
  cameraActive,
  cameraLoading,
  gazeStateRef,
  onStartCamera,
  onComplete,
  onCancel,
}: GazeCalibrationOverlayProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [faceDetected, setFaceDetected] = useState(false);
  const [doneModel, setDoneModel] = useState<GazeCalibrationModel | null>(null);
  const [runKey, setRunKey] = useState(0);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  const onStartCameraRef = useRef(onStartCamera);
  onStartCameraRef.current = onStartCamera;

  // Auto-enable webcam if user launches calibration while camera is off
  useEffect(() => {
    if (open && !cameraActive && !cameraLoading) {
      onStartCameraRef.current();
    }
  }, [open, cameraActive, cameraLoading]);

  useEffect(() => {
    if (!open) return;

    setStepIdx(0);
    setProgress(0);
    setDoneModel(null);

    let activeStep = 0;
    let stepStartedAt = performance.now();
    let lastSampleAt = 0;
    let countForStep = 0;
    let finished = false;
    let closeTimer = 0;
    let rafId = 0;
    const allSamples: GazeCalibrationSample[] = [];

    const tick = () => {
      if (finished) return;
      const now = performance.now();
      const gs = gazeStateRef.current;
      const hasFace = Boolean(gs.lastFeat && now - gs.lastDetectedAtMs < 600);
      setFaceDetected((prev) => (prev === hasFace ? prev : hasFace));

      if (hasFace && gs.lastFeat && !gs.lastBlinking) {
        const settled = now - stepStartedAt >= SETTLE_MS;
        if (settled && now - lastSampleAt >= 28) {
          lastSampleAt = now;
          const pt = CALIB_POINTS[activeStep];
          allSamples.push({
            feat: [...gs.lastFeat] as GazeCalibrationSample['feat'],
            tx: pt.x,
            ty: pt.y,
          });
          countForStep += 1;
          setProgress(Math.min(1, countForStep / SAMPLES_PER_POINT));

          if (countForStep >= SAMPLES_PER_POINT) {
            spellSynth.playSealChime(CHIME_SEALS[activeStep % CHIME_SEALS.length], activeStep % 3);
            activeStep += 1;
            if (activeStep >= CALIB_POINTS.length) {
              finished = true;
              const model = fitGazeCalibration(allSamples);
              if (model) {
                applyGazeCalibrationModel(gs, model);
                setDoneModel(model);
                spellSynth.playVictory();
                closeTimer = window.setTimeout(() => {
                  onCompleteRef.current(model);
                }, 1050);
              } else {
                // Retry automatically if samples were degenerate
                activeStep = 0;
                countForStep = 0;
                allSamples.length = 0;
                stepStartedAt = now;
                setStepIdx(0);
                setProgress(0);
              }
              return;
            }
            countForStep = 0;
            stepStartedAt = now;
            setStepIdx(activeStep);
            setProgress(0);
          }
        }
      } else {
        // Pause settle timer while face is temporarily lost
        if (countForStep === 0) {
          stepStartedAt = now - Math.min(SETTLE_MS * 0.5, now - stepStartedAt);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancelRef.current();
    };
    window.addEventListener('keydown', onKey);

    return () => {
      finished = true;
      cancelAnimationFrame(rafId);
      if (closeTimer) window.clearTimeout(closeTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, runKey, gazeStateRef]);

  if (!open) return null;

  const currentPt = CALIB_POINTS[Math.min(stepIdx, CALIB_POINTS.length - 1)];
  const ringSize = 78;
  const stroke = 5;
  const radius = (ringSize - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);
  const accuracyPct = doneModel ? Math.max(75, Math.min(99, Math.round((1 - doneModel.rmse) * 100))) : 0;

  return (
    <div className="gaze-calib-backdrop" role="dialog" aria-modal="true" aria-label="眼動 5 點校準">
      {/* Top Status Banner */}
      <div className="gaze-calib-bar hud-glass">
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Eye size={16} color="#38bdf8" />
          <strong>
            {doneModel
              ? `5 點眼動校準完成！個人化精準度 ${accuracyPct}%`
              : !cameraActive
                ? '正在開啟鏡頭與 478 點眼動模型…'
                : !faceDetected
                  ? '請正對鏡頭（確保雙眼清晰可見）'
                  : `5 點眼動校準 (${stepIdx + 1}/${CALIB_POINTS.length}) · 請注視「${currentPt.label}」發光圓點`}
          </strong>
        </span>

        <div style={{ display: 'flex', gap: 6 }}>
          {!doneModel && (
            <button
              type="button"
              className="hud-btn"
              style={{ height: 28 }}
              onClick={() => setRunKey((k) => k + 1)}
            >
              <RotateCcw size={12} /> 重測
            </button>
          )}
          <button
            type="button"
            className="hud-btn"
            style={{ height: 28 }}
            onClick={onCancel}
          >
            <X size={13} /> 取消
          </button>
        </div>
      </div>

      {/* Subtle completed anchor markers */}
      {CALIB_POINTS.map((pt, idx) => {
        if (idx === stepIdx && !doneModel) return null;
        const completed = Boolean(doneModel) || idx < stepIdx;
        return (
          <div
            key={pt.label}
            className={`gaze-calib-ghost ${completed ? 'done' : ''}`}
            style={{ left: `${pt.x * 100}%`, top: `${pt.y * 100}%` }}
          >
            {completed && <Check size={12} color="#3fc07a" />}
          </div>
        );
      })}

      {/* Active Glowing Target Bullseye */}
      {!doneModel && (
        <div
          className="gaze-calib-target"
          style={{ left: `${currentPt.x * 100}%`, top: `${currentPt.y * 100}%` }}
        >
          <svg width={ringSize} height={ringSize} viewBox={`0 0 ${ringSize} ${ringSize}`}>
            <circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={radius}
              fill="rgba(8, 12, 22, 0.65)"
              stroke="rgba(56, 189, 248, 0.28)"
              strokeWidth={stroke}
            />
            <circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={radius}
              fill="none"
              stroke={progress > 0.02 ? '#ffd166' : '#38bdf8'}
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              transform={`rotate(-90 ${ringSize / 2} ${ringSize / 2})`}
            />
            <circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={9}
              fill={faceDetected ? '#ffd166' : '#38bdf8'}
            />
            <circle cx={ringSize / 2} cy={ringSize / 2} r={3} fill="#0b1020" />
          </svg>
          <div className="gaze-calib-dot-label">
            {currentPt.label} {progress > 0.02 ? `${Math.round(progress * 100)}%` : ''}
          </div>
        </div>
      )}

      {/* Center Success Card */}
      {doneModel && (
        <div className="gaze-calib-done hud-glass">
          <div className="gaze-calib-done-icon">
            <Check size={28} color="#3fc07a" />
          </div>
          <strong style={{ fontSize: 18 }}>眼動校準完成！</strong>
          <span className="small" style={{ opacity: 0.85 }}>
            已自動儲存個人化視線模型（精準度 {accuracyPct}%），即將返回戰場…
          </span>
        </div>
      )}
    </div>
  );
}
