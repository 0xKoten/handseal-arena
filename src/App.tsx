import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Camera,
  CameraOff,
  Check,
  Copy,
  Crown,
  Eye,
  Heart,
  LogOut,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MoreHorizontal,
  Play,
  RefreshCw,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Type,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { BOSSES, REQUIRED_SEALS_TO_CAST, SEALS, SEAL_ORDER, resolveSpell } from './data/grimoire';
import { BattleEngine } from './engine/battleEngine';
import { VoiceChantEngine } from './audio/voiceEngine';
import { spellSynth } from './audio/spellSynth';
import { MultiplayerClient } from './net/multiplayer';
import { useScreenStack } from './ui/useScreenStack';
import {
  createStabilityState,
  detectFrame,
  drawHandSkeletonOverlay,
  getHandLandmarker,
  resetPartingGesture,
  tickSealStability,
} from './vision/handTracker';
import { Arena3D } from './components/Arena3D';
import { CastChargeRing, HandGestureIcon, InArenaGesturePrompt } from './components/GestureGuide';
import { VsEntranceOverlay } from './components/VsEntranceOverlay';
import { GrimoireView } from './components/GrimoireView';
import { CalibrationView } from './components/CalibrationView';
import type {
  AimState,
  BattleSnapshot,
  CameraMode,
  HandTelemetry,
  PitchZone,
  PublicRoomSummary,
  RoomPlayer,
  RoomState,
  SealId,
  VoiceTelemetry,
} from './types/game';

const INITIAL_HAND: HandTelemetry = {
  active: false,
  loading: false,
  error: null,
  handsCount: 0,
  detectedSeal: null,
  releasing: false,
  partingArmed: false,
  partingProgress: 0,
  confidence: 0,
  holdProgress: 0,
  dualHandReady: false,
  fingerStates: { thumb: false, index: false, middle: false, ring: false, pinky: false },
  pinchRatio: 1,
  fps: 0,
  landmarks: [],
};

const INITIAL_VOICE: VoiceTelemetry = {
  active: false,
  error: null,
  speechSupported: typeof window !== 'undefined' && ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window),
  speechActive: false,
  rms: 0,
  peakRms: 0,
  pitchHz: 0,
  pitchZone: 'mid',
  powerMultiplier: 1.0,
  lastTranscript: '',
  lastMatchedKeyword: null,
  waveform: new Array(40).fill(0),
};

const UI_SCALE_OPTIONS = [1, 1.15, 1.3] as const;
export type UiScaleOption = (typeof UI_SCALE_OPTIONS)[number];

function readSavedUiScale(): UiScaleOption {
  try {
    const raw = Number(localStorage.getItem('handseal-ui-scale'));
    if (raw === 1 || raw === 1.15 || raw === 1.3) return raw;
  } catch {
    // ignore storage failures
  }
  return 1;
}

function readSavedReduceMotion(): boolean {
  try {
    const raw = localStorage.getItem('handseal-reduce-motion');
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // ignore storage failures
  }
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

export default function App() {
  // Game UI/UX Screen Stack (replaces boolean overlay soup; handles focus trap & focus restore)
  const {
    topScreen,
    isModalTop,
    isScreenOpen,
    pushScreen,
    replaceTopScreen,
    popScreen,
    toggleScreen,
    registerContainer,
  } = useScreenStack();

  const menuOpen = isScreenOpen('menu');
  const roomDrawerOpen = isScreenOpen('coop');
  const activeModal: 'none' | 'grimoire' | 'lab' =
    topScreen === 'grimoire' ? 'grimoire' : topScreen === 'lab' ? 'lab' : 'none';

  const [uiScale, setUiScale] = useState<UiScaleOption>(readSavedUiScale);
  const [reduceMotion, setReduceMotion] = useState<boolean>(readSavedReduceMotion);
  const [muted, setMuted] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [holdMs, setHoldMs] = useState(240);
  const [shoutThreshold, setShoutThreshold] = useState(0.12);

  const [cameraMode, setCameraMode] = useState<CameraMode>('third');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const viewportRef = useRef<HTMLDivElement | null>(null);

  const handleChangeUiScale = useCallback((next: UiScaleOption) => {
    setUiScale(next);
    try {
      localStorage.setItem('handseal-ui-scale', String(next));
    } catch {
      // ignore
    }
  }, []);

  const cycleUiScale = useCallback(() => {
    const idx = UI_SCALE_OPTIONS.indexOf(uiScale);
    handleChangeUiScale(UI_SCALE_OPTIONS[(idx + 1) % UI_SCALE_OPTIONS.length]);
  }, [uiScale, handleChangeUiScale]);

  const toggleReduceMotion = useCallback(() => {
    setReduceMotion((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('handseal-reduce-motion', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  // Multiplayer & Host states
  const [playerName, setPlayerName] = useState(() => `法師_${Math.floor(100 + Math.random() * 899)}`);
  const [joinCode, setJoinCode] = useState(() => (new URLSearchParams(window.location.search).get('room') || '').toUpperCase());
  const [mpConnected, setMpConnected] = useState(false);
  const [mpClientId, setMpClientId] = useState<string | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [openRooms, setOpenRooms] = useState<PublicRoomSummary[]>([]);
  const [copiedRoom, setCopiedRoom] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('room')) {
      pushScreen('coop');
    }
  }, [pushScreen]);

  const isHost = Boolean(room && mpClientId && room.hostId === mpClientId);
  const isGuest = Boolean(room && mpClientId && room.hostId !== mpClientId);
  const localPlayer = useMemo(
    () => room?.players.find((p) => p.id === mpClientId) || null,
    [room, mpClientId]
  );
  const teammates = useMemo(
    () => (room ? room.players.filter((p) => p.id !== mpClientId) : []),
    [room, mpClientId]
  );

  const handRef = useRef<HandTelemetry>(INITIAL_HAND);
  const teammatesRef = useRef<RoomPlayer[]>([]);
  teammatesRef.current = teammates;
  const aimStateRef = useRef<AimState>({ quality: 'body', worldX: 0, worldY: 3.15, worldZ: -5.4 });

  // Dual-hand center-to-outward parting cast progress (0..1)
  const [castProgress, setCastProgress] = useState(0);
  const castProgressRef = useRef(0);
  const chargeStartedAudioRef = useRef(false);

  const engineRef = useRef<BattleEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new BattleEngine(() => {});
  }
  const engine = engineRef.current;

  // Event-driven HUD state: initialized once from engine, updated strictly via BattleEngine subscription
  const [battle, setBattle] = useState<BattleSnapshot>(() => engine.getSnapshot());

  // Event-driven cast progress update (zero per-frame idle polling!)
  const updateCastProgressFromState = useCallback((h: HandTelemetry, snap: BattleSnapshot) => {
    const canCastSpell = snap.phase === 'fighting' && snap.sealQueue.length >= REQUIRED_SEALS_TO_CAST;
    let targetProg = 0;
    if (h.active && canCastSpell && (h.partingArmed || h.partingProgress > 0.16)) {
      targetProg = Math.max(0, Math.min(1, h.partingProgress));
      if (targetProg > 0.24 && !chargeStartedAudioRef.current) {
        chargeStartedAudioRef.current = true;
        const leadSeal = snap.sealQueue[snap.sealQueue.length - 1];
        spellSynth.playChargeStart(leadSeal ? SEALS[leadSeal].pitchHz : 392);
      }
    } else {
      chargeStartedAudioRef.current = false;
    }

    const smoothed =
      targetProg === 0 && castProgressRef.current < 0.08
        ? 0
        : castProgressRef.current + (targetProg - castProgressRef.current) * 0.48;
    const cleanProg = smoothed < 0.015 ? 0 : smoothed;
    if (Math.abs(cleanProg - castProgressRef.current) > 0.008 || (cleanProg === 0 && castProgressRef.current !== 0)) {
      castProgressRef.current = cleanProg;
      setCastProgress(cleanProg);
    }
  }, []);

  useEffect(() => {
    return engine.subscribe((snap) => {
      setBattle(snap);
      if (snap.phase !== 'fighting' || snap.sealQueue.length < REQUIRED_SEALS_TO_CAST) {
        if (castProgressRef.current !== 0) {
          castProgressRef.current = 0;
          chargeStartedAudioRef.current = false;
          setCastProgress(0);
        }
      }
    });
  }, [engine]);

  const mpRef = useRef<MultiplayerClient | null>(null);
  const [hand, setHand] = useState<HandTelemetry>(INITIAL_HAND);
  const [voice, setVoice] = useState<VoiceTelemetry>(INITIAL_VOICE);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const camCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const camRunningRef = useRef(false);
  const camRafRef = useRef(0);
  const holdMsRef = useRef(holdMs);
  holdMsRef.current = holdMs;
  const voiceEngineRef = useRef<VoiceChantEngine | null>(null);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // ignore
      }
      setIsFullscreen(false);
      return;
    }
    if (viewportRef.current?.requestFullscreen) {
      try {
        await viewportRef.current.requestFullscreen();
        setIsFullscreen(true);
      } catch {
        // ignore
      }
    }
  }, []);

  const toggleCameraMode = useCallback(() => {
    setCameraMode((prev) => (prev === 'third' ? 'first' : 'third'));
  }, []);

  useEffect(() => {
    const client = new MultiplayerClient({
      onStatus: (connected, clientId, error) => {
        setMpConnected(connected);
        if (clientId) setMpClientId(clientId);
        setMpError(error);
      },
      onRoomUpdate: (nextRoom) => setRoom(nextRoom),
      onBossSync: (bossState, hpScale) => engineRef.current?.applyHostBossSync(bossState, hpScale),
      onHostCommand: (cmd) => {
        const eng = engineRef.current;
        if (!eng) return;
        if (cmd.command === 'start' || cmd.command === 'set_stage') {
          eng.startBattle(cmd.bossIndex ?? 0, cmd.hpScale ?? 1.0);
        } else if (cmd.command === 'next_stage') {
          eng.nextStage();
        } else if (cmd.command === 'set_hp_scale' && cmd.hpScale) {
          eng.setHpScale(cmd.hpScale);
        } else if (cmd.command === 'boss_attack' && cmd.damage) {
          eng.receiveBossAttack(cmd.damage, cmd.intentName || '首領攻擊', Boolean(cmd.heavy));
        }
      },
      onCoopSpell: (ev) => engineRef.current?.applyRemoteTeammateSpell(ev),
      onCoopSealBreak: (seal, fromName) => engineRef.current?.applyRemoteSealBreak(seal, fromName),
    });
    mpRef.current = client;
    void client.fetchOpenRooms().then((list) => setOpenRooms(list));
    return () => {
      client.disconnect();
      mpRef.current = null;
    };
  }, []);

  useEffect(() => {
    engine.setRemoteControlled(isGuest);
    engine.setHooks({
      onLocalSpellCast: (payload) => {
        if (room) mpRef.current?.sendCoopSpell(payload);
      },
      onLocalSealQueued: (seal) => {
        if (room && isGuest) mpRef.current?.sendCoopSealBreak(seal);
      },
      onHostBossAttack: (damage, intentName, heavy) => {
        if (room && isHost) {
          mpRef.current?.sendHostCommand({ command: 'boss_attack', damage, intentName, heavy });
        }
      },
    });
  }, [engine, room, isHost, isGuest]);

  useEffect(() => {
    if (!room) return;
    const bossInterval = isHost
      ? window.setInterval(() => {
          const snap = engine.getSnapshot();
          mpRef.current?.sendHostSync(engine.getSyncedBossState(), snap.hpScale);
        }, 110)
      : null;

    const playerInterval = window.setInterval(() => {
      const snap = engine.getSnapshot();
      mpRef.current?.sendPlayerState({
        hp: snap.playerHp,
        maxHp: snap.playerMaxHp,
        shield: snap.playerShield,
        guarding: snap.guarding,
        sealQueue: snap.sealQueue,
        activeSeal: handRef.current.detectedSeal,
        totalDamage: snap.totalDamage,
      });
    }, 180);

    return () => {
      if (bossInterval) clearInterval(bossInterval);
      clearInterval(playerInterval);
    };
  }, [room, isHost, engine]);

  const handleStartOrStage = useCallback(
    (bossIdx: number) => {
      if (isGuest) return;
      const scale = room ? room.hpScale : 1.0;
      engine.startBattle(bossIdx, scale);
      if (room && isHost) {
        mpRef.current?.sendHostCommand({ command: 'start', bossIndex: bossIdx, hpScale: scale });
      }
    },
    [engine, room, isHost, isGuest]
  );

  const handleNextStage = useCallback(() => {
    if (isGuest) return;
    handleStartOrStage((battle.bossIndex + 1) % BOSSES.length);
  }, [battle.bossIndex, handleStartOrStage, isGuest]);

  const handleSetHpScale = useCallback(
    (scale: number) => {
      if (isGuest) return;
      engine.setHpScale(scale);
      if (room && isHost) {
        mpRef.current?.sendHostCommand({ command: 'set_hp_scale', hpScale: scale });
      }
    },
    [engine, room, isHost, isGuest]
  );

  const copyRoomInvite = () => {
    if (!room) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${room.code}`;
    void navigator.clipboard?.writeText(url);
    setCopiedRoom(true);
    window.setTimeout(() => setCopiedRoom(false), 1800);
  };

  const refreshOpenRooms = async () => {
    const list = await mpRef.current?.fetchOpenRooms();
    if (list) setOpenRooms(list);
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    spellSynth.setMuted(next);
  };

  const toggleTts = () => {
    const next = !ttsEnabled;
    setTtsEnabled(next);
    spellSynth.setTtsEnabled(next);
  };

  useEffect(() => {
    const ve = new VoiceChantEngine(
      {
        // Microphone strictly provides real-time Voice Overdrive (1.0x-1.75x), Pitch Crit/Break,
        // and chant keyword bonuses when you swipe apart — ambient noise or speaker audio NEVER auto-fires spells!
        onShoutCast: () => {
          // Intentionally no auto-cast on ambient audio; spell release is strictly controlled by the hand-parting gesture.
        },
        onVoiceSealHint: undefined,
      },
      (t) => setVoice(t)
    );
    voiceEngineRef.current = ve;
    return () => {
      ve.stop();
      voiceEngineRef.current = null;
    };
  }, []);

  useEffect(() => {
    voiceEngineRef.current?.setThreshold(shoutThreshold);
  }, [shoutThreshold]);

  const stopCamera = useCallback(() => {
    camRunningRef.current = false;
    if (camRafRef.current) {
      cancelAnimationFrame(camRafRef.current);
      camRafRef.current = 0;
    }
    if (camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    engineRef.current?.setGuarding(false);
    handRef.current = INITIAL_HAND;
    castProgressRef.current = 0;
    chargeStartedAudioRef.current = false;
    setCastProgress(0);
    setHand((prev) => ({ ...INITIAL_HAND, error: prev.error }));
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const startCamera = useCallback(async () => {
    if (camRunningRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setHand((prev) => ({ ...prev, error: '瀏覽器不支援鏡頭' }));
      return;
    }

    setHand((prev) => ({ ...prev, loading: true, error: null }));

    try {
      const [stream, landmarker] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
          audio: false,
        }),
        getHandLandmarker(),
      ]);

      camStreamRef.current = stream;
      camRunningRef.current = true;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
      }

      const stability = createStabilityState();
      let lastVideoTime = -1;
      let frames = 0;
      let fpsStamp = performance.now();
      let currentFps = 0;

      setHand((prev) => ({ ...prev, active: true, loading: false, error: null }));

      const tickCam = () => {
        if (!camRunningRef.current) return;
        const v = videoRef.current;
        const now = performance.now();

        if (v && v.readyState >= 2 && v.currentTime !== lastVideoTime) {
          lastVideoTime = v.currentTime;
          frames++;
          if (now - fpsStamp >= 1000) {
            currentFps = frames;
            frames = 0;
            fpsStamp = now;
          }

          const { landmarks, classification } = detectFrame(landmarker, v, now);
          const { lockedSeal, holdProgress } = tickSealStability(
            stability,
            classification,
            now,
            holdMsRef.current
          );

          engineRef.current?.setGuarding(classification.seal === 'earth' && classification.confidence > 0.72);
          const snapCur = engineRef.current?.getSnapshot();
          const curQueueLen = snapCur ? snapCur.sealQueue.length : 0;
          const hasCompletedSeals = curQueueLen >= REQUIRED_SEALS_TO_CAST;
          const isSealBreakTrial = snapCur?.intent.kind === 'seal_break';
          // Once 3 seals are complete, freeze seal queuing (unless doing Boss Seal-Break) so parting gesture is never interrupted!
          const canQueueSeal = !hasCompletedSeals || isSealBreakTrial;
          if (lockedSeal && canQueueSeal && !classification.releasing && !classification.partingTriggered) {
            engineRef.current?.queueSeal(lockedSeal);
            // Reset parting arming only while building up to seal #3 so finishing seal #3 never misfires!
            if (curQueueLen < REQUIRED_SEALS_TO_CAST) {
              resetPartingGesture();
            }
          }

          // Dual-Hand Center-to-Outward Parting Launch — strictly requires completed 3-seal weave!
          // Reads live mic volume & pitch at launch time for Voice Overdrive (1.0x-1.75x) + chant keyword bonus!
          if (classification.partingTriggered && engineRef.current) {
            const snapNow = engineRef.current.getSnapshot();
            if (snapNow.phase === 'fighting') {
              const ve = voiceEngineRef.current;
              const vt = ve?.getTelemetry();
              const mult = vt && vt.active ? Math.max(1.0, vt.powerMultiplier) : 1.0;
              const zone: PitchZone = vt && vt.active ? vt.pitchZone : 'mid';
              const kw = vt && vt.active ? vt.lastMatchedKeyword : null;
              engineRef.current.castQueuedSpell(mult, zone, kw, aimStateRef.current);
            }
          }

          const ov = camCanvasRef.current;
          if (ov) {
            const rect = ov.getBoundingClientRect();
            const w = Math.max(120, Math.floor(rect.width));
            const h = Math.max(90, Math.floor(rect.height));
            if (ov.width !== w || ov.height !== h) {
              ov.width = w;
              ov.height = h;
            }
            const ctx = ov.getContext('2d');
            if (ctx) {
              drawHandSkeletonOverlay(
                ctx,
                w,
                h,
                landmarks,
                classification.seal,
                classification.releasing ? castProgressRef.current : holdProgress,
                classification.dualHandReady || classification.releasing
              );
            }
          }

          const nextHand: HandTelemetry = {
            active: true,
            loading: false,
            error: null,
            handsCount: landmarks.length,
            detectedSeal: classification.seal,
            releasing: classification.releasing,
            partingArmed: classification.partingArmed,
            partingProgress: classification.partingProgress,
            confidence: classification.confidence,
            holdProgress,
            dualHandReady: classification.dualHandReady,
            fingerStates: classification.fingerStates,
            pinchRatio: classification.pinchRatio,
            fps: currentFps,
            landmarks,
          };
          handRef.current = nextHand;
          setHand(nextHand);
          if (engineRef.current) {
            updateCastProgressFromState(nextHand, engineRef.current.getSnapshot());
          }
        }

        camRafRef.current = requestAnimationFrame(tickCam);
      };

      camRafRef.current = requestAnimationFrame(tickCam);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '鏡頭啟動失敗';
      stopCamera();
      setHand({ ...INITIAL_HAND, error: msg });
    }
  }, [stopCamera, updateCastProgressFromState]);

  const toggleCamera = () => {
    if (hand.active) stopCamera();
    else void startCamera();
  };

  const toggleMic = () => {
    if (voice.active) voiceEngineRef.current?.stop();
    else void voiceEngineRef.current?.start();
  };

  const enableSensorsAndStart = useCallback(() => {
    if (!hand.active && !hand.loading) void startCamera();
    if (!voice.active) void voiceEngineRef.current?.start();
    if (!isGuest && battle.phase !== 'fighting') {
      handleStartOrStage(battle.bossIndex);
    }
  }, [hand.active, hand.loading, startCamera, voice.active, isGuest, battle.phase, battle.bossIndex, handleStartOrStage]);

  const previewRecipe = useMemo(() => resolveSpell(battle.sealQueue), [battle.sealQueue]);
  const playerHpPct = Math.max(0, Math.min(100, (battle.playerHp / Math.max(1, battle.playerMaxHp)) * 100));
  const isPlayerLowHp = playerHpPct <= 35 && battle.playerHp > 0;
  const sealsComplete = battle.sealQueue.length >= REQUIRED_SEALS_TO_CAST;
  const readyForUlt = sealsComplete && battle.ultGauge >= 100;

  return (
    <div
      ref={viewportRef}
      className="game-viewport"
      style={{ '--ui-scale': uiScale } as React.CSSProperties}
      data-reduce-motion={reduceMotion ? 'true' : 'false'}
      data-top-screen={topScreen || 'hud'}
    >
      {/* FULL-VIEWPORT SERENE 3D WORLD + 3D-PROJECTED BOSS OVERHEAD BAR + AIM RETICLE (Decorative Bleed) */}
      <Arena3D
        engine={engine}
        theme="dark"
        cameraMode={cameraMode}
        handRef={handRef}
        teammatesRef={teammatesRef}
        castProgressRef={castProgressRef}
        aimStateRef={aimStateRef}
        localPlayerColor={localPlayer?.color || '#5b9bff'}
      />

      {/* LEFT & RIGHT SLIDE-IN CINEMATIC VS ENTRANCE OVERLAY (Event-driven via BattleSnapshot) */}
      <VsEntranceOverlay
        triggerId={battle.bossIntroTriggerId}
        bossIndex={battle.bossIndex}
        playerName={playerName}
        reduceMotion={reduceMotion}
      />

      {/* DEAD-CENTER CIRCULAR CAST RING WITH ELEMENT ICON */}
      <CastChargeRing
        progress={castProgress}
        recipe={previewRecipe}
        isUltimateCharge={readyForUlt}
      />

      {/* CRITICAL HUD LAYER (Safe-Area Inset; becomes inert while a Modal sits above it on the Screen Stack!) */}
      <div
        className="hud-safe-layer"
        aria-hidden={isModalTop ? true : undefined}
        {...(isModalTop ? ({ inert: '' } as Record<string, string>) : {})}
      >
        {/* TOP-LEFT ANCHOR: Stage Selector + Start/Restart (+ Score once fighting) */}
        <div className="hud-top-left">
          <select
            className="hud-stage-select"
            value={battle.bossIndex}
            disabled={isGuest}
            onChange={(e) => handleStartOrStage(Number(e.target.value))}
            aria-label="選擇首領關卡"
          >
            {BOSSES.map((b, idx) => (
              <option key={b.id} value={idx}>
                0{idx + 1} · {b.nameZh}
              </option>
            ))}
          </select>

          {battle.phase === 'stage_clear' ? (
            <button type="button" className="hud-btn hue" disabled={isGuest} onClick={handleNextStage}>
              <Play size={14} aria-hidden="true" /> {isGuest ? '等房主' : '下一關'}
            </button>
          ) : (
            <button
              type="button"
              className="hud-btn primary"
              disabled={isGuest}
              onClick={enableSensorsAndStart}
            >
              {battle.phase === 'fighting' ? <RotateCcw size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
              {isGuest
                ? '等房主'
                : battle.phase === 'fighting'
                  ? '重開'
                  : !hand.active || !voice.active
                    ? '開啟鏡頭＆麥克風開戰'
                    : '開始戰鬥'}
            </button>
          )}

          {battle.score > 0 && (
            <div className="hud-score-chip mono" aria-label={`目前分數 ${battle.score}`}>
              <strong>{battle.score.toLocaleString()}</strong>
              {battle.combo > 1 && <span style={{ color: '#7dd3fc' }}>{battle.combo}x</span>}
            </div>
          )}
        </div>

        {/* TOP-RIGHT ANCHOR: 4 Clean Controls (鏡頭 / 麥克風 / 多人 / 選單) + Stacked Popovers */}
        <div className="hud-top-right">
          <div className="hud-toolbar" role="toolbar" aria-label="感測與系統控制">
            <button
              type="button"
              className={`hud-btn ${hand.active ? 'active' : ''}`}
              onClick={toggleCamera}
              disabled={hand.loading}
              aria-pressed={hand.active}
            >
              {hand.active ? <CameraOff size={14} aria-hidden="true" /> : <Camera size={14} aria-hidden="true" />}
              {hand.loading ? '載入' : hand.active ? '鏡頭開' : '鏡頭'}
            </button>

            <button
              type="button"
              className={`hud-btn ${voice.active ? 'active' : ''}`}
              onClick={toggleMic}
              aria-pressed={voice.active}
            >
              {voice.active ? <MicOff size={14} aria-hidden="true" /> : <Mic size={14} aria-hidden="true" />}
              {voice.active ? `${voice.powerMultiplier.toFixed(1)}x` : '麥克風'}
            </button>

            <button
              type="button"
              className={`hud-btn ${room || roomDrawerOpen ? 'active' : ''}`}
              aria-expanded={roomDrawerOpen}
              aria-controls="coop-drawer"
              onClick={(e) => toggleScreen('coop', e.currentTarget)}
            >
              <Users size={14} aria-hidden="true" />
              {room ? `${room.code} (${room.players.length}/4)` : '多人'}
            </button>

            <button
              type="button"
              className={`hud-btn icon-only ${menuOpen ? 'active' : ''}`}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-controls="hud-settings-menu"
              onClick={(e) => toggleScreen('menu', e.currentTarget)}
              title="更多設定（視角 / 全螢幕 / 魔導書 / 校準 / 介面縮放）"
              aria-label="更多設定"
            >
              <MoreHorizontal size={16} aria-hidden="true" />
            </button>
          </div>

          {/* Screen Stack Layer: Compact Settings Popover Menu */}
          {menuOpen && (
            <div
              id="hud-settings-menu"
              ref={registerContainer('menu')}
              role="menu"
              aria-label="系統與輔助設定"
              className="hud-glass hud-menu-popover"
            >
              <button
                type="button"
                role="menuitem"
                data-default-focus=""
                className="hud-menu-item"
                onClick={() => {
                  toggleCameraMode();
                  popScreen();
                }}
              >
                <span className="hud-menu-item-label">
                  <Eye size={14} aria-hidden="true" /> {cameraMode === 'third' ? '切第一人稱' : '切第三人稱'}
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="hud-menu-item"
                onClick={() => {
                  void toggleFullscreen();
                  popScreen();
                }}
              >
                <span className="hud-menu-item-label">
                  {isFullscreen ? <Minimize2 size={14} aria-hidden="true" /> : <Maximize2 size={14} aria-hidden="true" />}
                  {isFullscreen ? '退出全螢幕' : '全螢幕模式'}
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="hud-menu-item"
                onClick={() => replaceTopScreen('grimoire')}
              >
                <span className="hud-menu-item-label">
                  <BookOpen size={14} aria-hidden="true" /> 手勢魔導書
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="hud-menu-item"
                onClick={() => replaceTopScreen('lab')}
              >
                <span className="hud-menu-item-label">
                  <SlidersHorizontal size={14} aria-hidden="true" /> 感測校準
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="hud-menu-item"
                onClick={cycleUiScale}
              >
                <span className="hud-menu-item-label">
                  <Type size={14} aria-hidden="true" /> 介面縮放
                </span>
                <span className="mono hud-menu-badge">{Math.round(uiScale * 100)}%</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="hud-menu-item"
                onClick={toggleReduceMotion}
              >
                <span className="hud-menu-item-label">
                  <Sparkles size={14} aria-hidden="true" /> 減少動態
                </span>
                <span className="mono hud-menu-badge">{reduceMotion ? '開' : '關'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="hud-menu-item"
                onClick={() => {
                  toggleMute();
                  popScreen();
                }}
              >
                <span className="hud-menu-item-label">
                  {muted ? <VolumeX size={14} aria-hidden="true" /> : <Volume2 size={14} aria-hidden="true" />}
                  {muted ? '開啟音效' : '靜音'}
                </span>
              </button>
            </div>
          )}

          {/* Screen Stack Layer: Floating Co-Op / Host Drawer */}
          {roomDrawerOpen && (
            <div
              id="coop-drawer"
              ref={registerContainer('coop')}
              role="dialog"
              aria-label="多人共鬥房間"
              className="hud-glass hud-coop-drawer"
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Users size={14} aria-hidden="true" /> 多人共鬥 · {room ? (isHost ? '房主端' : '隊員') : mpConnected ? '可開房' : '連線'}
                </strong>
                <button
                  type="button"
                  className="hud-btn icon-only"
                  style={{ height: 28, width: 28 }}
                  onClick={popScreen}
                  aria-label="關閉多人面板"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>

              {!room ? (
                <>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      data-default-focus=""
                      className="room-input"
                      style={{ flex: 1 }}
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      placeholder="暱稱"
                      aria-label="玩家暱稱"
                      maxLength={14}
                    />
                    <button
                      type="button"
                      className="hud-btn primary"
                      style={{ height: 32 }}
                      onClick={() => void mpRef.current?.createRoom(playerName, battle.bossIndex)}
                    >
                      <Crown size={13} aria-hidden="true" /> 建房
                    </button>
                  </div>

                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      className="room-input mono"
                      style={{ flex: 1, textTransform: 'uppercase' }}
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      placeholder="輸入 4 碼房號"
                      aria-label="輸入房間代碼"
                      maxLength={6}
                    />
                    <button
                      type="button"
                      className="hud-btn hue"
                      style={{ height: 32 }}
                      disabled={!joinCode.trim()}
                      onClick={() => void mpRef.current?.joinRoom(joinCode, playerName)}
                    >
                      加入
                    </button>
                    <button
                      type="button"
                      className="hud-btn icon-only"
                      style={{ height: 32, width: 32 }}
                      onClick={() => void refreshOpenRooms()}
                      title="刷新房間列表"
                      aria-label="刷新房間列表"
                    >
                      <RefreshCw size={13} aria-hidden="true" />
                    </button>
                  </div>

                  {openRooms.length > 0 && (
                    <div className="squad-list">
                      {openRooms.map((r) => (
                        <div key={r.code} className="squad-row">
                          <span>
                            <strong className="mono">{r.code}</strong> · {r.hostName} ({r.playerCount}/{r.maxPlayers})
                          </span>
                          <button
                            type="button"
                            className="hud-btn"
                            style={{ height: 28, padding: '0 9px' }}
                            onClick={() => void mpRef.current?.joinRoom(r.code, playerName)}
                          >
                            加入
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  {mpError && <div className="small" style={{ color: '#ff8da1' }} role="alert">{mpError}</div>}
                </>
              ) : (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong className="mono" style={{ fontSize: 16, letterSpacing: '0.08em' }}>{room.code}</strong>
                    <div style={{ display: 'flex', gap: 5 }}>
                      <button
                        type="button"
                        data-default-focus=""
                        className="hud-btn"
                        style={{ height: 28 }}
                        onClick={copyRoomInvite}
                      >
                        {copiedRoom ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
                        {copiedRoom ? '已複製' : '邀請'}
                      </button>
                      <button
                        type="button"
                        className="hud-btn icon-only"
                        style={{ height: 28, width: 28 }}
                        onClick={() => mpRef.current?.leaveRoom()}
                        title="離開房間"
                        aria-label="離開房間"
                      >
                        <LogOut size={12} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="squad-list">
                    {room.players.map((p) => (
                      <div key={p.id} className="squad-row">
                        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span className="squad-swatch" style={{ background: p.color }} />
                          {p.isHost ? '★ ' : ''}{p.name}{p.id === mpClientId ? ' (你)' : ''}
                        </span>
                        <span className="mono small">{p.totalDamage.toLocaleString()}</span>
                      </div>
                    ))}
                  </div>

                  {isHost && (
                    <div className="host-bar">
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {[1.0, 1.6, 2.2, 3.0].map((sc) => (
                          <button
                            key={sc}
                            type="button"
                            className={`hud-btn ${Math.abs(battle.hpScale - sc) < 0.05 ? 'hue' : ''}`}
                            style={{ height: 28, padding: '0 8px' }}
                            onClick={() => handleSetHpScale(sc)}
                          >
                            {sc.toFixed(1)}x
                          </button>
                        ))}
                        <button
                          type="button"
                          className="hud-btn primary"
                          style={{ height: 28, marginLeft: 'auto' }}
                          onClick={() => handleStartOrStage(battle.bossIndex)}
                        >
                          全員開戰
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Ultra-compact squad pill only when in multi-player room & overlays closed */}
          {!roomDrawerOpen && !menuOpen && room && room.players.length > 1 && (
            <div className="hud-glass hud-mini-squad">
              {room.players.map((p) => (
                <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span className="squad-swatch" style={{ background: p.color }} />
                    {p.isHost ? '★ ' : ''}{p.name}
                  </span>
                  <span className="mono" style={{ opacity: 0.9 }}>{p.totalDamage.toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* BOTTOM-LEFT ANCHOR: Single Focused Visual Hand Gesture Coach (Camera + Mic Only) */}
        <InArenaGesturePrompt
          battle={battle}
          detectedSeal={hand.detectedSeal}
          releasing={hand.releasing || castProgress > 0.02}
          previewRecipe={previewRecipe}
        />

        {/* BOTTOM-CENTER ANCHOR: Diegetic Status & Live Gesture Reference Bar (No Color-Only Signals!) */}
        <div className="hud-bottom-center">
          <div className="hud-glass hud-action-dock">
            {/* Accessible Vitals Row (Icons + Bars + Explicit Labels, High Contrast) */}
            <div className="hud-vitals-slim">
              <div className={`hud-vital-bar ${isPlayerLowHp ? 'danger' : ''}`}>
                <span className="hud-vital-label">
                  {isPlayerLowHp ? (
                    <AlertTriangle size={12} color="#ff8a7a" aria-hidden="true" />
                  ) : (
                    <Heart size={12} color="#4ade80" aria-hidden="true" />
                  )}
                  HP
                </span>
                <div className="bar-track" role="progressbar" aria-valuenow={battle.playerHp} aria-valuemin={0} aria-valuemax={battle.playerMaxHp} aria-label="玩家血量">
                  <div
                    className="bar-fill"
                    style={{
                      width: `${playerHpPct}%`,
                      background: isPlayerLowHp ? '#ff6b6b' : '#3fc07a',
                    }}
                  />
                </div>
                <strong className="mono">{battle.playerHp}</strong>
                {isPlayerLowHp && <span className="hud-state-tag danger">瀕危</span>}
                {battle.playerShield > 0 && (
                  <span className="hud-state-tag shield mono" title="當前護盾值">
                    <Shield size={10} aria-hidden="true" />+{battle.playerShield}
                  </span>
                )}
              </div>

              <div className="hud-vital-bar hud-vital-ult">
                <span className="hud-vital-label" style={{ color: '#f8d47c' }}>
                  <Sparkles size={12} aria-hidden="true" />
                  奧義
                </span>
                <div className="bar-track" role="progressbar" aria-valuenow={Math.floor(battle.ultGauge)} aria-valuemin={0} aria-valuemax={100} aria-label="奧義能量">
                  <div
                    className="bar-fill"
                    style={{
                      width: `${battle.ultGauge}%`,
                      background:
                        battle.ultGauge >= 100
                          ? 'linear-gradient(90deg, #f5c86b, #ff8a5b)'
                          : 'linear-gradient(90deg, #b86b35, #f5c86b)',
                    }}
                  />
                </div>
                <strong className="mono" style={{ color: '#f8d47c' }}>{Math.floor(battle.ultGauge)}%</strong>
                {battle.ultGauge >= 100 && <span className="hud-state-tag ready">就緒</span>}
              </div>
            </div>

            {/* 4 Live Hand-Gesture Indicators | 3 Compact Woven Seal Slots + Ready Spell Name */}
            <div className="hud-controls-row">
              <div className="hud-seal-row" aria-label="四大手勢狀態">
                {SEAL_ORDER.map((id) => {
                  const s = SEALS[id];
                  const isDetected = hand.detectedSeal === id;
                  return (
                    <div
                      key={id}
                      className={`hud-seal-badge ${isDetected ? 'detected' : ''}`}
                      title={`${s.nameZh}：${s.gestureZh}`}
                    >
                      <HandGestureIcon seal={id} size={26} color={s.color} />
                      <span className="hud-seal-kanji">{s.kanji}</span>
                      {isDetected && <span className="hud-seal-check" aria-hidden="true">✓</span>}
                    </div>
                  );
                })}
              </div>

              <div className="hud-divider" aria-hidden="true" />

              <div className="hud-queue-group">
                {[0, 1, 2].map((slotIdx) => {
                  const sId = battle.sealQueue[slotIdx];
                  const sDef = sId ? SEALS[sId] : null;
                  return (
                    <div
                      key={slotIdx}
                      className={`hud-slot ${sDef ? 'filled' : ''}`}
                      style={sDef ? { background: sDef.color, borderColor: sDef.color } : undefined}
                      aria-label={sDef ? `第 ${slotIdx + 1} 印：${sDef.nameZh}` : `第 ${slotIdx + 1} 印槽位空白`}
                    >
                      {sDef ? sDef.kanji : slotIdx + 1}
                    </div>
                  );
                })}

                <div className="hud-release-cue" aria-live="polite">
                  {readyForUlt ? (
                    <span style={{ color: '#93c5fd', fontWeight: 700 }}>✦ 結印完成！雙手划開禁術</span>
                  ) : sealsComplete && previewRecipe ? (
                    <span style={{ color: '#6ee7b7', fontWeight: 700 }}>
                      ✓ {previewRecipe.nameZh} · 雙手划開發射
                    </span>
                  ) : (
                    <span style={{ color: 'rgba(255, 244, 224, 0.88)' }}>
                      {hand.active
                        ? `結印中 (${battle.sealQueue.length}/${REQUIRED_SEALS_TO_CAST}) · 結滿後划開`
                        : '請先開鏡頭＆麥克風'}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* BOTTOM-RIGHT ANCHOR: Clean Borderless Mini Camera PiP (ONLY visible when Camera is ON!) */}
        <div className="hud-pip-minimal" style={{ display: hand.active ? 'block' : 'none' }}>
          <span className="hud-pip-live-dot">CAM · {hand.fps} FPS</span>
          <video ref={videoRef} className="cam-video" playsInline muted />
          <canvas ref={camCanvasRef} className="cam-overlay" />
        </div>
      </div>

      {/* SCREEN STACK MODAL LAYER: GRIMOIRE / CALIBRATION (Full Focus Trap + Escape Pop + Focus Restore) */}
      {activeModal !== 'none' && (
        <div
          className="hud-modal-backdrop"
          onClick={popScreen}
          role="presentation"
        >
          <div
            ref={registerContainer(activeModal)}
            className="hud-modal-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="hud-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="hud-modal-head">
              <strong id="hud-modal-title">
                {activeModal === 'grimoire' ? '手勢魔導書 · Grimoire' : '感測校準與介面設定 · Calibration'}
              </strong>
              <button
                type="button"
                data-default-focus=""
                className="btn sm ghost"
                onClick={popScreen}
              >
                <X size={14} aria-hidden="true" /> 返回 (Esc)
              </button>
            </div>

            {activeModal === 'grimoire' && (
              <GrimoireView
                onPracticeSeal={(seal) => {
                  engine.queueSeal(seal);
                  popScreen();
                }}
              />
            )}

            {activeModal === 'lab' && (
              <CalibrationView
                hand={hand}
                voice={voice}
                holdMs={holdMs}
                onChangeHoldMs={setHoldMs}
                shoutThreshold={shoutThreshold}
                onChangeShoutThreshold={setShoutThreshold}
                ttsEnabled={ttsEnabled}
                onToggleTts={toggleTts}
                uiScale={uiScale}
                onChangeUiScale={handleChangeUiScale}
                reduceMotion={reduceMotion}
                onToggleReduceMotion={toggleReduceMotion}
                onToggleCam={toggleCamera}
                onToggleMic={toggleMic}
                onSimulateVoice={(intensity, pitchHz) => {
                  voiceEngineRef.current?.triggerSimulatedChant(intensity, pitchHz);
                  spellSynth.playSealChime(pitchHz > 300 ? 'thunder' : 'earth', 0);
                }}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
