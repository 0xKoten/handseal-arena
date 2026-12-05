/**
 * 低解析度 Canvas 像素繪圖工具（序章插畫、獎狀共用）。
 * 一律以整數像素作畫，最後由 CSS `image-rendering: pixelated` 放大。
 */

export type Ctx = CanvasRenderingContext2D;

export const PIXEL_FONT = '"Cubic 11", "Microsoft JhengHei UI", "PingFang TC", monospace';

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** 4×4 Bayer 門檻（0..1），用來決定某像素是否吃到抖色 */
export function bayer(x: number, y: number): number {
  return (BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
}

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function ctx2d(c: HTMLCanvasElement): Ctx {
  const g = c.getContext('2d');
  if (!g) throw new Error('canvas 2d unavailable');
  g.imageSmoothingEnabled = false;
  return g;
}

export function rect(g: Ctx, x: number, y: number, w: number, h: number, color: string) {
  g.fillStyle = color;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** 以 Bayer 抖色在矩形範圍內鋪一層顏色；density 0..1 */
export function dither(g: Ctx, x: number, y: number, w: number, h: number, color: string, density: number) {
  if (density <= 0) return;
  g.fillStyle = color;
  const x0 = Math.round(x);
  const y0 = Math.round(y);
  for (let py = y0; py < y0 + Math.round(h); py++) {
    for (let px = x0; px < x0 + Math.round(w); px++) {
      if (bayer(px, py) < density) g.fillRect(px, py, 1, 1);
    }
  }
}

/** 實心像素圓 */
export function disc(g: Ctx, cx: number, cy: number, r: number, color: string) {
  g.fillStyle = color;
  const R = Math.max(0, Math.round(r));
  const x = Math.round(cx);
  const y = Math.round(cy);
  for (let dy = -R; dy <= R; dy++) {
    const half = Math.floor(Math.sqrt(R * R - dy * dy + R * 0.6));
    g.fillRect(x - half, y + dy, half * 2 + 1, 1);
  }
}

/** 抖色光暈（中心濃、外圍淡） */
export function glow(g: Ctx, cx: number, cy: number, r: number, color: string, strength = 0.7) {
  g.fillStyle = color;
  const R = Math.round(r);
  for (let dy = -R; dy <= R; dy++) {
    for (let dx = -R; dx <= R; dx++) {
      const d = Math.sqrt(dx * dx + dy * dy) / R;
      if (d > 1) continue;
      const px = Math.round(cx) + dx;
      const py = Math.round(cy) + dy;
      if (bayer(px, py) < (1 - d) * strength) g.fillRect(px, py, 1, 1);
    }
  }
}

/** Bresenham 直線 */
export function line(g: Ctx, x0: number, y0: number, x1: number, y1: number, color: string) {
  g.fillStyle = color;
  let ax = Math.round(x0);
  let ay = Math.round(y0);
  const bx = Math.round(x1);
  const by = Math.round(y1);
  const dx = Math.abs(bx - ax);
  const dy = -Math.abs(by - ay);
  const sx = ax < bx ? 1 : -1;
  const sy = ay < by ? 1 : -1;
  let err = dx + dy;
  for (let guard = 0; guard < 2000; guard++) {
    g.fillRect(ax, ay, 1, 1);
    if (ax === bx && ay === by) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      ax += sx;
    }
    if (e2 <= dx) {
      err += dx;
      ay += sy;
    }
  }
}

/** 實心多邊形（掃描線，像素邊緣） */
export function poly(g: Ctx, pts: Array<[number, number]>, color: string) {
  g.fillStyle = color;
  const ys = pts.map((p) => p[1]);
  const y0 = Math.floor(Math.min(...ys));
  const y1 = Math.ceil(Math.max(...ys));
  for (let y = y0; y <= y1; y++) {
    const cy = y + 0.5;
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[(i + 1) % pts.length];
      if ((ay <= cy && by > cy) || (by <= cy && ay > cy)) xs.push(ax + ((cy - ay) / (by - ay)) * (bx - ax));
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const a = Math.round(xs[i]);
      const b = Math.round(xs[i + 1]);
      if (b > a) g.fillRect(a, y, b - a, 1);
    }
  }
}

/** 垂直漸層：色帶之間以 Bayer 抖色過渡 */
export function vgrad(g: Ctx, x: number, y: number, w: number, h: number, colors: string[]) {
  const n = colors.length - 1;
  for (let py = 0; py < h; py++) {
    const f = (py / Math.max(1, h - 1)) * n;
    const i = Math.min(n - 1, Math.floor(f));
    const frac = f - i;
    for (let px = 0; px < w; px++) {
      const X = x + px;
      const Y = y + py;
      g.fillStyle = bayer(X, Y) < frac ? colors[i + 1] : colors[i];
      g.fillRect(X, Y, 1, 1);
    }
  }
}

/** 字元網格像素圖（與 PixelSprite 同格式） */
export function sprite(
  g: Ctx,
  rows: readonly string[],
  palette: Record<string, string>,
  x: number,
  y: number,
  scale = 1,
  flipX = false
) {
  const w = Math.max(...rows.map((r) => r.length));
  rows.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      const col = palette[row[rx]];
      if (!col) continue;
      g.fillStyle = col;
      const cx = flipX ? w - 1 - rx : rx;
      g.fillRect(Math.round(x + cx * scale), Math.round(y + ry * scale), scale, scale);
    }
  });
}

const textScratch = typeof document !== 'undefined' ? makeCanvas(8, 8) : null;

/**
 * 像素字：先在暫存畫布寫字，再以 alpha 門檻轉成硬邊像素，避免反鋸齒糊邊。
 * align: 'left' | 'center' | 'right'；y 為字的頂端。回傳字寬。
 */
export function pixelText(
  g: Ctx,
  text: string,
  x: number,
  y: number,
  color: string,
  size = 12,
  align: 'left' | 'center' | 'right' = 'left'
): number {
  if (!textScratch || !text) return 0;
  const sg = textScratch.getContext('2d', { willReadFrequently: true });
  if (!sg) return 0;
  sg.font = `${size}px ${PIXEL_FONT}`;
  const w = Math.ceil(sg.measureText(text).width) + 2;
  const h = Math.ceil(size * 1.3) + 2;
  if (textScratch.width < w || textScratch.height < h) {
    textScratch.width = Math.max(textScratch.width, w);
    textScratch.height = Math.max(textScratch.height, h);
  }
  sg.clearRect(0, 0, textScratch.width, textScratch.height);
  sg.font = `${size}px ${PIXEL_FONT}`;
  sg.textBaseline = 'top';
  sg.fillStyle = '#fff';
  sg.fillText(text, 1, 1);
  const data = sg.getImageData(0, 0, w, h).data;
  const ox = Math.round(align === 'center' ? x - w / 2 : align === 'right' ? x - w : x);
  const oy = Math.round(y);
  g.fillStyle = color;
  for (let py = 0; py < h; py++) {
    let run = -1;
    for (let px = 0; px <= w; px++) {
      const on = px < w && data[(py * w + px) * 4 + 3] > 110;
      if (on && run < 0) run = px;
      else if (!on && run >= 0) {
        g.fillRect(ox + run, oy + py, px - run, 1);
        run = -1;
      }
    }
  }
  return w - 2;
}

/** 等字型載入完成（畫布上的字才會是 Cubic 11） */
export async function ensurePixelFont(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  try {
    await Promise.all([
      document.fonts.load(`12px ${PIXEL_FONT}`, '獎狀勇氣'),
      document.fonts.load(`24px ${PIXEL_FONT}`, '獎狀勇氣'),
      document.fonts.load(`36px ${PIXEL_FONT}`, '獎狀'),
    ]);
  } catch {
    // 字型失敗就用後備字型
  }
}

/** 可重現的亂數（同一個 seed 每次畫出一樣的星星、碎片） */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}
