import { REQUIRED_SEALS_TO_CAST, SEALS } from '../data/grimoire';
import type { BattleSnapshot, SealId, SpellRecipe } from '../types/game';

interface HandPoseProps {
  seal: SealId;
  size?: number;
  color?: string;
}

/**
 * Crisp geometric Element Icons placed inside the 1-second Release Progress Ring.
 */
export function ElementIcon({
  element,
  size = 44,
  color,
}: {
  element: SealId | 'arcane';
  size?: number;
  color?: string;
}) {
  const c = color || (element === 'arcane' ? '#5b9bff' : SEALS[element].color);

  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      {element === 'fire' && (
        /* 🔥 Sculpted Flame Icon */
        <>
          <path
            d="M24 5 C24 5 35 14.5 35 25.5 C35 33 30.2 40 24 41.5 C17.8 40 13 33 13 25.5 C13 20 16.5 15 18 13 C18 17 20.5 18.5 20.5 18.5 C20.5 18.5 20 11 24 5 Z"
            fill={c}
            fillOpacity="0.32"
            stroke={c}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path
            d="M24 21 C24 21 29 25.5 29 30.5 C29 34 26.8 36.8 24 37.5 C21.2 36.8 19 34 19 30.5 C19 26.5 22 23 24 21 Z"
            fill="#ffd166"
          />
        </>
      )}

      {element === 'water' && (
        /* 💧 Sculpted Water Droplet & Wave Icon */
        <>
          <path
            d="M24 6 C24 6 36 20 36 29.5 C36 36.4 30.6 42 24 42 C17.4 42 12 36.4 12 29.5 C12 20 24 6 24 6 Z"
            fill={c}
            fillOpacity="0.3"
            stroke={c}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path
            d="M18.5 30 C19 34 22 36.5 25.5 36.5"
            stroke="#9ed2ff"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </>
      )}

      {element === 'thunder' && (
        /* ⚡ Sharp Lightning Bolt Icon */
        <path
          d="M27.5 5 L12 26.5 H23 L19.5 43 L36 21 H25 L27.5 5 Z"
          fill={c}
          fillOpacity="0.36"
          stroke="#ffe478"
          strokeWidth="2.3"
          strokeLinejoin="round"
        />
      )}

      {element === 'earth' && (
        /* 🛡️ Hexagonal Aegis Shield Icon */
        <>
          <path
            d="M24 6 L38 12.5 V24.5 C38 33.5 31.8 39.8 24 42.5 C16.2 39.8 10 33.5 10 24.5 V12.5 L24 6 Z"
            fill={c}
            fillOpacity="0.3"
            stroke={c}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path
            d="M24 14 L31 17.5 V24 C31 29.2 28 33 24 34.8 C20 33 17 29.2 17 24 V17.5 L24 14 Z"
            stroke="#9ef0c0"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </>
      )}

      {element === 'arcane' && (
        /* ✨ 4-Point Arcane Star Convergence Icon */
        <>
          <path
            d="M24 4 L28.5 19.5 L44 24 L28.5 28.5 L24 44 L19.5 28.5 L4 24 L19.5 19.5 L24 4 Z"
            fill={c}
            fillOpacity="0.34"
            stroke="#ffffff"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <circle cx="24" cy="24" r="5" fill="#5b9bff" stroke="#ffffff" strokeWidth="1.8" />
        </>
      )}
    </svg>
  );
}

/**
 * Illustrated Release Action Hand Gesture (Dual Hands Parting Outward from Center 👐 ←✦→)
 */
export function ReleaseGestureIcon({ size = 48, color = '#5b9bff' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" style={{ flex: 'none', display: 'block' }}>
      <g stroke={color} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
        {/* Center energy spark being parted */}
        <path d="M32 16 L34 26 L42 32 L34 38 L32 48 L30 38 L22 32 L30 26 Z" fill={color} fillOpacity="0.32" strokeWidth="1.8" />
        {/* Left palm moving outward left */}
        <path
          d="M22 44 C18 44 15 41 15 36 V25 C15 22.5 18.5 22.5 18.5 25 V31 H21 V22 C21 19.5 24.5 19.5 24.5 22 V39 C24.5 42 23.5 44 22 44 Z"
          fill={color}
          fillOpacity="0.22"
        />
        {/* Right palm moving outward right */}
        <path
          d="M42 44 C46 44 49 41 49 36 V25 C49 22.5 45.5 22.5 45.5 25 V31 H43 V22 C43 19.5 39.5 19.5 39.5 22 V39 C39.5 42 40.5 44 42 44 Z"
          fill={color}
          fillOpacity="0.22"
        />
        {/* Outward swipe arrows */}
        <path d="M12 32 H4 M8 27 L3.5 32 L8 37" strokeWidth="2.4" />
        <path d="M52 32 H60 M56 27 L60.5 32 L56 37" strokeWidth="2.4" />
      </g>
    </svg>
  );
}

/**
 * High-clarity anatomical illustrated Hand Pose SVGs for the 4 core seals.
 */
export function HandGestureIcon({ seal, size = 48, color }: HandPoseProps) {
  const c = color || SEALS[seal].color;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      style={{ flex: 'none', display: 'block' }}
    >
      {seal === 'fire' && (
        <g stroke={c} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M21 54 C17 51 15 44 15 38 L10 30 C8.5 27.5 11.5 24.5 14 26.5 L19 32 L19 15 C19 11.5 24 11.5 24 15 L24 27 L27 11 C27 7.5 32.5 7.5 32.5 11 L32.5 26 L36.5 13 C36.5 9.5 42 9.5 42 13 L41 28 L46 19 C47.5 16 52 18 50.5 21.5 L45 36 C44.5 45 41 52 36 54 Z"
            fill={c}
            fillOpacity="0.18"
          />
          <path d="M22 36 Q31 33 41 37" strokeOpacity="0.45" strokeWidth="1.8" />
        </g>
      )}

      {seal === 'water' && (
        <g stroke={c} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M24 31 L16 11 C14.8 7.8 20 6 21.5 9.2 L29 27 L34.5 9.2 C36 6 41.2 7.8 40 11 L34 31"
            fill={c}
            fillOpacity="0.22"
          />
          <path
            d="M20 32 C19 30 21 28 24 28 L42 29 C46 29.5 48 33 47.5 38 L46 46 C45 52 40 55 32 55 C24 55 19.5 50 19 42 Z"
            fill={c}
            fillOpacity="0.16"
          />
          <rect x="34.5" y="29" width="6.2" height="10.5" rx="3.1" fill={c} fillOpacity="0.32" />
          <rect x="40.8" y="31" width="5.8" height="9.5" rx="2.9" fill={c} fillOpacity="0.32" />
          <path
            d="M19 40 C19 35.5 23 34 29 35.5 L35.5 37 C38 37.8 37 42.5 34 42 L25 41"
            fill={c}
            fillOpacity="0.26"
          />
        </g>
      )}

      {seal === 'thunder' && (
        <g stroke={c} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M23.5 30 L23.5 10 C23.5 6.5 29.5 6.5 29.5 10 L29.5 29"
            fill={c}
            fillOpacity="0.25"
          />
          <path
            d="M20 33 C20 29.5 23 28 26 28 L43 29 C46.5 29.5 48.5 33 48 38 L46.5 46 C45.5 52 40.5 55 32.5 55 C24.5 55 19.5 50 19.5 42 Z"
            fill={c}
            fillOpacity="0.16"
          />
          <rect x="30" y="28.5" width="6" height="11" rx="3" fill={c} fillOpacity="0.32" />
          <rect x="36.2" y="29.5" width="5.8" height="10.5" rx="2.9" fill={c} fillOpacity="0.32" />
          <rect x="42" y="31.5" width="5.5" height="9.5" rx="2.75" fill={c} fillOpacity="0.32" />
          <path
            d="M19.5 40 C19.5 35.5 23.5 34.5 29 36 L34.5 37.5 C37 38.3 36 42.8 33 42.2 L25 41"
            fill={c}
            fillOpacity="0.26"
          />
          <path d="M18 11 L15 9 M35 11 L38 9" strokeWidth="2" strokeOpacity="0.7" />
        </g>
      )}

      {seal === 'earth' && (
        <g stroke={c} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M16 32 C16 25 20 21 26 21 L43 21 C47.5 21 50 24.5 50 29 L49 43 C48 50 42.5 54 33 54 C23.5 54 17 49 16 41 Z"
            fill={c}
            fillOpacity="0.18"
          />
          <rect x="17" y="19" width="8" height="14" rx="4" fill={c} fillOpacity="0.32" />
          <rect x="25" y="17.5" width="8.2" height="15.5" rx="4" fill={c} fillOpacity="0.32" />
          <rect x="33.2" y="18.5" width="8" height="14.5" rx="4" fill={c} fillOpacity="0.32" />
          <rect x="41.2" y="21" width="7.6" height="12.5" rx="3.8" fill={c} fillOpacity="0.32" />
          <path
            d="M16 36 C16 32.5 19.5 31 24 31 L36.5 32 C40 32.3 39.8 38.5 36 38.8 L22 38.8 C18.5 38.8 16 37.8 16 36 Z"
            fill={c}
            fillOpacity="0.4"
          />
        </g>
      )}
    </svg>
  );
}

interface CastChargeRingProps {
  progress: number; // 0..1 (1.0 second hold)
  recipe: SpellRecipe | null;
  isUltimateCharge: boolean;
}

/**
 * 1.0-Second Circular Release Progress Ring centered inside the 3D Arena,
 * displaying the resolved spell's Element Icon right inside the circle!
 */
export function CastChargeRing({ progress, recipe, isUltimateCharge }: CastChargeRingProps) {
  if (progress <= 0.01) return null;

  const clamped = Math.max(0, Math.min(1, progress));
  const element: SealId | 'arcane' = isUltimateCharge
    ? 'arcane'
    : recipe?.element || 'arcane';
  const ringColor = isUltimateCharge ? '#5b9bff' : recipe?.color || '#5b9bff';
  const label = isUltimateCharge ? '禁術・天元破' : recipe?.nameZh || '釋放法術';
  const pctText = `${Math.round(clamped * 100)}%`;

  const size = 112;
  const stroke = 6.5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped);

  return (
    <div className="cast-ring-overlay" aria-live="polite" aria-label={`釋放蓄力中 ${Math.round(clamped * 100)}%`}>
      <div
        className="cast-ring-shell"
        style={{
          boxShadow: `0 0 28px ${ringColor}55, inset 0 0 18px ${ringColor}28`,
          borderColor: `${ringColor}66`,
        }}
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="cast-ring-svg">
          {/* Background track ring */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(255, 255, 255, 0.14)"
            strokeWidth={stroke}
          />
          {/* Active 1.0s radial progress arc */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={ringColor}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        </svg>

        {/* Element Icon centered right inside the progress circle */}
        <div
          className="cast-ring-icon"
          style={{ transform: `scale(${0.92 + clamped * 0.18})` }}
        >
          <ElementIcon element={element} size={46} color={ringColor} />
        </div>
      </div>

      <div className="cast-ring-label">
        <strong>{label}</strong>
        <span className="mono">← 划開 {pctText} →</span>
      </div>
    </div>
  );
}

interface GesturePromptOverlayProps {
  battle: BattleSnapshot;
  detectedSeal: SealId | null;
  releasing: boolean;
  previewRecipe: SpellRecipe | null;
}

/**
 * Pure Hand-Gesture Visual Prompt floating inside the 3D Arena (Camera + Mic only!).
 */
export function InArenaGesturePrompt({
  battle,
  detectedSeal,
  releasing,
  previewRecipe,
}: GesturePromptOverlayProps) {
  // Priority 1: Seal-Break Trial
  if (
    battle.phase === 'fighting' &&
    battle.intent.kind === 'seal_break' &&
    battle.intent.requiredSeals
  ) {
    const brokenCount = battle.intent.brokenIndices?.length || 0;
    const nextSeal = battle.intent.requiredSeals[brokenCount];
    if (nextSeal) {
      const def = SEALS[nextSeal];
      const matched = detectedSeal === nextSeal;
      return (
        <div className={`arena-gesture-card urgent ${matched ? 'matched' : ''}`}>
          <div className="arena-gesture-art" style={{ borderColor: def.color, background: def.softBg }}>
            <HandGestureIcon seal={nextSeal} size={52} color={def.color} />
          </div>
          <div className="arena-gesture-info">
            <span className="arena-gesture-tag" style={{ color: '#f5c451' }}>
              {matched ? '✓ 手勢正確' : `破印 ${brokenCount + 1}/${battle.intent.requiredSeals.length}`}
            </span>
            <strong className="arena-gesture-title">快比「{def.gestureShort}」</strong>
            <span className="arena-gesture-sub">{def.kanji} {def.nameZh}</span>
          </div>
        </div>
      );
    }
  }

  // Priority 2: Incoming Heavy Attack -> Fist Parry
  if (
    battle.phase === 'fighting' &&
    battle.intent.kind === 'heavy' &&
    battle.intent.remainingSec <= 3.8
  ) {
    const def = SEALS.earth;
    const matched = detectedSeal === 'earth';
    return (
      <div className={`arena-gesture-card urgent ${matched ? 'matched' : ''}`}>
        <div className="arena-gesture-art" style={{ borderColor: def.color, background: def.softBg }}>
          <HandGestureIcon seal="earth" size={52} color={def.color} />
        </div>
        <div className="arena-gesture-info">
          <span className="arena-gesture-tag" style={{ color: '#f5c451' }}>
            {matched ? '✓ 格擋中' : `格擋 ${battle.intent.remainingSec.toFixed(1)}s`}
          </span>
          <strong className="arena-gesture-title">快「握緊拳頭」！</strong>
          <span className="arena-gesture-sub">盾 盾印 · 完美反彈</span>
        </div>
      </div>
    );
  }

  // Priority 3: All 3 Seals Completed -> Prompt Dual-Hand Center-to-Outward Parting Swipe or Voice Shout!
  if (battle.phase === 'fighting' && battle.sealQueue.length >= REQUIRED_SEALS_TO_CAST && previewRecipe) {
    const isUlt = battle.ultGauge >= 100;
    const col = isUlt ? '#5b9bff' : previewRecipe.color;
    return (
      <div
        className={`arena-gesture-card ${releasing ? 'matched' : ''}`}
        style={{ borderColor: releasing ? '#3fc07a' : `${col}aa` }}
      >
        <div className="arena-gesture-art" style={{ borderColor: col, background: `${col}26` }}>
          <ReleaseGestureIcon size={52} color={col} />
        </div>
        <div className="arena-gesture-info">
          <span className="arena-gesture-tag" style={{ color: releasing ? '#3fc07a' : col }}>
            {releasing ? '← 往兩側划開即發射！ →' : `✓ 結印完成 (${REQUIRED_SEALS_TO_CAST}/${REQUIRED_SEALS_TO_CAST})`}
          </span>
          <strong className="arena-gesture-title">雙手從中間往兩側划開</strong>
          <span className="arena-gesture-sub">
            發射：{isUlt ? '禁術・天元破（奧義）' : previewRecipe.nameZh}（邊喊威力最高 1.75x）
          </span>
        </div>
      </div>
    );
  }

  // Default: Weave Seals Prompt (shows live 0/3 -> 1/3 -> 2/3 progress before attacking!)
  const targetSeal: SealId = battle.playerHp < battle.playerMaxHp * 0.42 ? 'water' : battle.bossWeakness;
  const def = SEALS[targetSeal];
  const matched = detectedSeal === targetSeal;
  const remaining = Math.max(1, REQUIRED_SEALS_TO_CAST - battle.sealQueue.length);
  return (
    <div className={`arena-gesture-card ${matched ? 'matched' : ''}`}>
      <div className="arena-gesture-art" style={{ borderColor: def.color, background: def.softBg }}>
        <HandGestureIcon seal={targetSeal} size={52} color={def.color} />
      </div>
      <div className="arena-gesture-info">
        <span className="arena-gesture-tag" style={{ color: def.color }}>
          {matched
            ? `✓ 手勢正確 · 結印 ${battle.sealQueue.length}/${REQUIRED_SEALS_TO_CAST}`
            : `先結完印 (${battle.sealQueue.length}/${REQUIRED_SEALS_TO_CAST}) · 還差 ${remaining} 印`}
        </span>
        <strong className="arena-gesture-title">比出「{def.gestureShort}」</strong>
        <span className="arena-gesture-sub">{def.kanji} {def.nameZh} · 結滿 3 印後雙手划開</span>
      </div>
    </div>
  );
}
