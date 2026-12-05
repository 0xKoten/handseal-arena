import { useEffect, useMemo, useRef } from 'react';

/**
 * 8-bit 像素圖元件：以字元網格定義圖案，輸出為 crispEdges 的 SVG 方塊。
 * '.' 或空白 = 透明；其餘字元依 palette 對應顏色。
 */

export type PixelPalette = Record<string, string>;

interface PixelSpriteProps {
  sprite: readonly string[];
  palette: PixelPalette;
  /** 輸出高度（px）；寬度依比例 */
  size?: number;
  className?: string;
  title?: string;
  style?: React.CSSProperties;
}

export function PixelSprite({ sprite, palette, size, className, title, style }: PixelSpriteProps) {
  const h = sprite.length;
  const w = Math.max(...sprite.map((r) => r.length));
  const rects = useMemo(() => {
    const out: Array<{ x: number; y: number; w: number; fill: string }> = [];
    sprite.forEach((row, y) => {
      let x = 0;
      while (x < row.length) {
        const ch = row[x];
        const fill = ch !== '.' && ch !== ' ' ? palette[ch] : undefined;
        if (!fill) {
          x++;
          continue;
        }
        let run = 1;
        while (x + run < row.length && row[x + run] === ch) run++;
        out.push({ x, y, w: run, fill });
        x += run;
      }
    });
    return out;
  }, [sprite, palette]);

  const height = size ?? h * 2;
  const width = (height * w) / h;
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width={width}
      height={height}
      shapeRendering="crispEdges"
      className={className}
      style={{ display: 'block', flex: 'none', ...style }}
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
    >
      {title && <title>{title}</title>}
      {rects.map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} />
      ))}
    </svg>
  );
}

// -----------------------------------------------------------------------------
// 手勢（14×16）
// -----------------------------------------------------------------------------

export const SPRITE_HAND_OPEN = [
  '......##......',
  '...##.##.##...',
  '...##.##.##...',
  '...##.##.##.##',
  '...##.##.##.##',
  '...##.##.##.##',
  '...##.##.##.##',
  '...###########',
  '#..###########',
  '##.###########',
  '.#############',
  '..############',
  '...##########.',
  '...##########.',
  '....########..',
  '.....######...',
] as const;

export const SPRITE_HAND_V = [
  '.##......##...',
  '.##......##...',
  '..##....##....',
  '..##....##....',
  '...##..##.....',
  '...##..##.....',
  '...########...',
  '..##dd#dd###..',
  '.###########..',
  '.############.',
  '..###########.',
  '...#########..',
  '...#########..',
  '....#######...',
  '.....#####....',
  '..............',
] as const;

export const SPRITE_HAND_INDEX = [
  '.....##.......',
  '.....##.......',
  '.....##.......',
  '.....##.......',
  '.....##.......',
  '.....##.......',
  '.....######...',
  '...##d##d##...',
  '..##########..',
  '..###########.',
  '..###########.',
  '...##########.',
  '...#########..',
  '....#######...',
  '.....#####....',
  '..............',
] as const;

export const SPRITE_HAND_FIST = [
  '..............',
  '..............',
  '..............',
  '...##.##.##...',
  '..###d##d###..',
  '.####d##d####.',
  '.####d##d####.',
  '.############.',
  '.#dddd#######.',
  '.####d#######.',
  '..###d######..',
  '..##########..',
  '...########...',
  '...########...',
  '....######....',
  '..............',
] as const;

// -----------------------------------------------------------------------------
// 元素圖示（12×12）
// -----------------------------------------------------------------------------

export const SPRITE_FLAME = [
  '.....#......',
  '.....##.....',
  '....###.....',
  '....####....',
  '...#####.#..',
  '..########..',
  '..###++###..',
  '.###++++###.',
  '.###++++###.',
  '.###+++####.',
  '..###++###..',
  '...######...',
] as const;

export const SPRITE_DROP = [
  '.....##.....',
  '.....##.....',
  '....####....',
  '....####....',
  '...######...',
  '..########..',
  '..##+#####..',
  '.###+######.',
  '.###+######.',
  '.####+#####.',
  '..########..',
  '...######...',
] as const;

export const SPRITE_BOLT = [
  '.......###..',
  '......###...',
  '.....###....',
  '....###.....',
  '...#######..',
  '...+#####...',
  '......###...',
  '.....###....',
  '....###.....',
  '...##.......',
  '..##........',
  '.#..........',
] as const;

export const SPRITE_SHIELD = [
  '.##########.',
  '.#++++#####.',
  '.#+########.',
  '.#+########.',
  '.#+###+####.',
  '.#####+####.',
  '..###+++##..',
  '..####+###..',
  '...######...',
  '....####....',
  '.....##.....',
  '............',
] as const;

export const SPRITE_STAR = [
  '.....##.....',
  '.....##.....',
  '....####....',
  '....#++#....',
  '############',
  '.####++####.',
  '..########..',
  '...######...',
  '..###..###..',
  '..##....##..',
  '.##......##.',
  '............',
] as const;

export const SPRITE_BOOK = [
  '............',
  '.####..####.',
  '#++++##++++#',
  '#+dd+##+dd+#',
  '#++++##++++#',
  '#+dd+##+dd+#',
  '#++++##++++#',
  '#+dd+##+dd+#',
  '#++++##++++#',
  '############',
  '.....##.....',
  '............',
] as const;

export const SPRITE_RELEASE = [
  '...#........#...',
  '..##...##...##..',
  '.###..####..###.',
  '####.######.####',
  '.###..####..###.',
  '..##...##...##..',
  '...#........#...',
] as const;

/** Undertale 風格的靈魂愛心（9×8） */
export const SPRITE_HEART = [
  '.##...##.',
  '####.####',
  '#########',
  '#########',
  '.#######.',
  '..#####..',
  '...###...',
  '....#....',
] as const;

/** VS 進場用的像素法師（16×20） */
export const SPRITE_MAGE = [
  '.......hh.......',
  '......hhhh......',
  '.....hhhhhh.....',
  '....hhhhhhhh....',
  '...hhhddddhhh...',
  '...hhddddddhh...',
  '...hhdeddedhh...',
  '...hhddddddhh...',
  '....hhddddhh....',
  '...gghhhhhhgg...',
  '..rrrgrrrrgrrr..',
  '..rrrrgrrgrrrr..',
  '.rrrrrrggrrrrrr.',
  '.rrrrrrggrrrrrr.',
  '.rrr++rrrr++rrr.',
  'rrrr++rrrr++rrrr',
  'rrrrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrrrr',
  'rrgrrrrrrrrrrgrr',
  'gggggggggggggggg',
] as const;

export const MAGE_PALETTE: PixelPalette = {
  h: '#2b4fd8',
  d: '#0b0b1a',
  e: '#7df9ff',
  g: '#ffd84a',
  r: '#1a237e',
  '+': '#bff6ff',
};

export function HeartIcon({ size = 16, color = '#ff0000', className }: { size?: number; color?: string; className?: string }) {
  return <PixelSprite sprite={SPRITE_HEART} palette={{ '#': color }} size={size} className={className} />;
}

/**
 * 以低解析度 canvas 重新取樣圖片，再用 image-rendering: pixelated 放大 —— 照片也能變點陣圖。
 */
export function PixelImage({
  src,
  alt,
  pixelHeight = 72,
  className,
  colors = 12,
  keyBackground = false,
}: {
  src: string;
  alt: string;
  pixelHeight?: number;
  className?: string;
  /** 每通道色階數（限色） */
  colors?: number;
  /** 去除照片四周的亮色平底 */
  keyBackground?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const img = new Image();
    let cancelled = false;
    img.onload = () => {
      if (cancelled || !ref.current) return;
      const c = ref.current;
      const h = pixelHeight;
      const w = Math.max(1, Math.round((img.naturalWidth / img.naturalHeight) * h));
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(img, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h);
      const d = data.data;
      if (keyBackground) {
        // 從四邊往內 flood fill「亮且低彩度」的像素 → 透明（去掉照片的灰白底）
        const isBg = (i: number) => {
          const r = d[i], g = d[i + 1], b = d[i + 2];
          return Math.min(r, g, b) > 168 && Math.max(r, g, b) - Math.min(r, g, b) < 30;
        };
        const seen = new Uint8Array(w * h);
        const stack: number[] = [];
        for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
        for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
        while (stack.length) {
          const p = stack.pop()!;
          if (seen[p]) continue;
          seen[p] = 1;
          if (!isBg(p * 4)) continue;
          d[p * 4 + 3] = 0;
          const x = p % w;
          const y = (p / w) | 0;
          if (x > 0) stack.push(p - 1);
          if (x < w - 1) stack.push(p + 1);
          if (y > 0) stack.push(p - w);
          if (y < h - 1) stack.push(p + w);
        }
      }
      const step = 255 / Math.max(1, colors - 1);
      const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const dither = (bayer[(y % 4) * 4 + (x % 4)] / 16 - 0.5) * step;
          for (let k = 0; k < 3; k++) {
            d[i + k] = Math.max(0, Math.min(255, Math.round((d[i + k] + dither) / step) * step));
          }
          d[i + 3] = d[i + 3] > 110 ? 255 : 0;
        }
      }
      ctx.putImageData(data, 0, 0);
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [src, pixelHeight, colors, keyBackground]);
  return <canvas ref={ref} className={className} role="img" aria-label={alt} style={{ imageRendering: 'pixelated' }} />;
}
