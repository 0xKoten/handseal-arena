import { SEALS } from '../data/grimoire';
import { ELEMENT_HEX } from '../three/vfx';
import {
  PixelSprite,
  SPRITE_BOLT,
  SPRITE_DROP,
  SPRITE_FLAME,
  SPRITE_HAND_FIST,
  SPRITE_HAND_INDEX,
  SPRITE_HAND_OPEN,
  SPRITE_HAND_V,
  SPRITE_RELEASE,
  SPRITE_SHIELD,
  SPRITE_STAR,
} from '../ui/pixelArt';
import type { SealId, SpellRecipe } from '../types/game';

const HAND_SPRITES: Record<SealId, readonly string[]> = {
  fire: SPRITE_HAND_OPEN,
  water: SPRITE_HAND_V,
  thunder: SPRITE_HAND_INDEX,
  earth: SPRITE_HAND_FIST,
};

const ELEMENT_SPRITES: Record<SealId | 'arcane', readonly string[]> = {
  fire: SPRITE_FLAME,
  water: SPRITE_DROP,
  thunder: SPRITE_BOLT,
  earth: SPRITE_SHIELD,
  arcane: SPRITE_STAR,
};

/** 8-bit 元素圖示（火焰 / 水滴 / 閃電 / 盾 / 星） */
export function ElementIcon({ element, size = 44, color }: { element: SealId | 'arcane'; size?: number; color?: string }) {
  const c = color || ELEMENT_HEX[element];
  return <PixelSprite sprite={ELEMENT_SPRITES[element]} palette={{ '#': c, '+': '#fff6c8' }} size={size} />;
}

/** 雙手往兩側划開的提示圖示 */
export function ReleaseGestureIcon({ size = 48, color = ELEMENT_HEX.arcane }: { size?: number; color?: string }) {
  return <PixelSprite sprite={SPRITE_RELEASE} palette={{ '#': color }} size={Math.round(size * 0.5)} />;
}

/** 8-bit 手勢圖示：張開五指 / 比 V / 食指 / 握拳 */
export function HandGestureIcon({ seal, size = 48, color }: { seal: SealId; size?: number; color?: string }) {
  const c = color || ELEMENT_HEX[seal] || SEALS[seal].color;
  return <PixelSprite sprite={HAND_SPRITES[seal]} palette={{ '#': c, d: 'rgba(0,0,0,0.6)' }} size={size} />;
}

// -----------------------------------------------------------------------------
// Undertale 風「FIGHT」準星條：雙手划開的蓄力進度
// -----------------------------------------------------------------------------

/** 以程式產生的像素橢圓靶（48×11） */
const TARGET_SPRITE: string[] = (() => {
  const w = 49;
  const h = 11;
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  const rows: string[] = [];
  for (let y = 0; y < h; y++) {
    let row = '';
    for (let x = 0; x < w; x++) {
      const nx = (x - cx) / (w / 2);
      const ny = (y - cy) / (h / 2);
      const r = Math.sqrt(nx * nx + ny * ny);
      if (x === cx) row += r < 1 ? 'c' : '.';
      else if (r < 1 && Math.abs(r - 0.92) < 0.08) row += '#';
      else if (r < 0.62 && Math.abs(r - 0.56) < 0.07) row += '#';
      else if (r < 0.3 && Math.abs(r - 0.24) < 0.08) row += '#';
      else row += '.';
    }
    rows.push(row);
  }
  return rows;
})();

interface CastChargeRingProps {
  progress: number; // 0..1
  recipe: SpellRecipe | null;
  isUltimateCharge: boolean;
}

export function CastChargeRing({ progress, recipe, isUltimateCharge }: CastChargeRingProps) {
  if (progress <= 0.01) return null;
  const p = Math.max(0, Math.min(1, progress));
  const element: SealId | 'arcane' = isUltimateCharge ? 'arcane' : recipe?.element || 'arcane';
  const color = ELEMENT_HEX[element];
  const label = isUltimateCharge ? '禁術・天元破' : recipe?.nameZh || '釋放法術';
  const pct = Math.round(p * 100);

  return (
    <div
      className={`cast-meter${p > 0.92 ? ' is-full' : ''}`}
      style={{ '--accent': color } as React.CSSProperties}
      role="status"
      aria-label={`蓄力 ${pct}%：${label}`}
    >
      <div className="cast-meter-title">
        <ElementIcon element={element} size={24} color={color} />
        <strong>{label}</strong>
      </div>
      <div className="cast-meter-box">
        <PixelSprite sprite={TARGET_SPRITE} palette={{ '#': color, c: '#ffffff' }} size={66} className="cast-meter-target" />
        <span className="cast-meter-fill" style={{ width: `${pct}%` }} />
        <span className="cast-meter-cursor" style={{ left: `${pct}%` }} />
      </div>
      <div className="cast-meter-hint">
        ← 雙手划開 <b>{pct}%</b> →
      </div>
    </div>
  );
}
