import { SPRITE_STAR } from './pixelArt';
import { ctx2d, dither, ensurePixelFont, line, makeCanvas, pixelText, rect, sprite } from './pixelCanvas';

/**
 * 最終幕的「勇氣獎」獎狀：以低解析度像素作畫（360×256），
 * 轉場中由碎片拼回、勝利畫面可另存成放大的 PNG。
 */

export const CERT_W = 360;
export const CERT_H = 256;

const C = {
  paper: '#f4e8c6',
  paperDot: '#e8d6a6',
  gold: '#d4a62a',
  goldLight: '#ffe08a',
  goldDark: '#7a5310',
  ink: '#3a2510',
  inkSoft: '#6b4a24',
  red: '#b3261e',
  redDark: '#7d1610',
  seal: '#c8312a',
  sealLight: '#ffd9c8',
};

const CN_DIGIT = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

/** 1..99 → 十二、二十五 */
function cnNumber(n: number): string {
  if (n < 10) return CN_DIGIT[n];
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  return `${tens === 1 ? '' : CN_DIGIT[tens]}十${ones ? CN_DIGIT[ones] : ''}`;
}

/** 民國紀年，例：中華民國一一五年十二月五日 */
export function rocDateText(d = new Date()): string {
  const year = String(d.getFullYear() - 1911)
    .split('')
    .map((ch) => CN_DIGIT[Number(ch)])
    .join('');
  return `中華民國${year}年${cnNumber(d.getMonth() + 1)}月${cnNumber(d.getDate())}日`;
}

/** 角落的梅花（5 瓣） */
function plum(g: CanvasRenderingContext2D, x: number, y: number) {
  const P = C.red;
  rect(g, x + 2, y, 3, 2, P);
  rect(g, x, y + 2, 2, 3, P);
  rect(g, x + 5, y + 2, 2, 3, P);
  rect(g, x + 1, y + 5, 2, 2, P);
  rect(g, x + 4, y + 5, 2, 2, P);
  rect(g, x + 2, y + 2, 3, 3, C.goldLight);
  rect(g, x + 3, y + 3, 1, 1, C.goldDark);
}

function frame(g: CanvasRenderingContext2D) {
  const W = CERT_W;
  const H = CERT_H;
  // 外框：深棕描邊 + 金色寬帶 + 斜紋
  rect(g, 0, 0, W, H, C.goldDark);
  rect(g, 2, 2, W - 4, H - 4, C.gold);
  for (let i = 0; i < W + H; i += 6) {
    line(g, i, 2, i - 6, 8, C.goldLight);
    line(g, i - H, H - 3, i - H - 6, H - 9, C.goldLight);
  }
  for (let y = 2; y < H - 2; y += 6) {
    rect(g, 3, y, 4, 2, C.goldLight);
    rect(g, W - 7, y + 3, 4, 2, C.goldLight);
  }
  rect(g, 8, 8, W - 16, H - 16, C.goldDark);
  rect(g, 9, 9, W - 18, H - 18, C.paper);
  dither(g, 9, 9, W - 18, H - 18, C.paperDot, 0.07);
  // 內框：紅色細線
  const ix = 14;
  g.fillStyle = C.red;
  g.fillRect(ix, ix, W - ix * 2, 1);
  g.fillRect(ix, H - ix - 1, W - ix * 2, 1);
  g.fillRect(ix, ix, 1, H - ix * 2);
  g.fillRect(W - ix - 1, ix, 1, H - ix * 2);
  g.fillRect(ix + 2, ix + 2, W - ix * 2 - 4, 1);
  g.fillRect(ix + 2, H - ix - 3, W - ix * 2 - 4, 1);
  g.fillRect(ix + 2, ix + 2, 1, H - ix * 2 - 4);
  g.fillRect(W - ix - 3, ix + 2, 1, H - ix * 2 - 4);
  // 四角梅花
  plum(g, ix + 5, ix + 5);
  plum(g, W - ix - 12, ix + 5);
  plum(g, ix + 5, H - ix - 12);
  plum(g, W - ix - 12, H - ix - 12);
}

/** 紅色方印：2×2 排列的「勇氣之印」 */
function seal(g: CanvasRenderingContext2D, x: number, y: number) {
  rect(g, x, y, 34, 34, C.seal);
  rect(g, x + 2, y + 2, 30, 30, C.sealLight);
  rect(g, x + 3, y + 3, 28, 28, C.seal);
  // 印文由右而左直書：右行「勇氣」、左行「之印」
  pixelText(g, '勇', x + 17, y + 3, C.sealLight, 12);
  pixelText(g, '氣', x + 17, y + 17, C.sealLight, 12);
  pixelText(g, '之', x + 3, y + 3, C.sealLight, 12);
  pixelText(g, '印', x + 3, y + 17, C.sealLight, 12);
  // 印泥不均的斑駁感
  dither(g, x + 3, y + 3, 28, 28, C.seal, 0.08);
}

export interface CertificateOptions {
  playerName: string;
  date?: Date;
}

/** 畫出獎狀（低解析度原尺寸 360×256） */
export async function renderCertificate({ playerName, date }: CertificateOptions): Promise<HTMLCanvasElement> {
  await ensurePixelFont();
  const canvas = makeCanvas(CERT_W, CERT_H);
  const g = ctx2d(canvas);
  frame(g);

  const cx = CERT_W / 2;
  // 頂端金星
  sprite(g, SPRITE_STAR, { '#': C.gold, '+': C.goldLight }, cx - 6, 20);
  line(g, cx - 64, 26, cx - 14, 26, C.gold);
  line(g, cx + 14, 26, cx + 64, 26, C.gold);

  // 標題（陰影 + 本字）
  pixelText(g, '獎　狀', cx + 1, 36, C.redDark, 36, 'center');
  pixelText(g, '獎　狀', cx, 35, C.red, 36, 'center');

  // 獎項名稱
  pixelText(g, '勇 氣 獎', cx + 1, 79, C.goldLight, 24, 'center');
  pixelText(g, '勇 氣 獎', cx, 78, C.goldDark, 24, 'center');
  pixelText(g, '── 敢於追問真相的人 ──', cx, 106, C.inkSoft, 12, 'center');

  // 分隔點線
  for (let x = 44; x < CERT_W - 44; x += 4) rect(g, x, 124, 2, 1, C.gold);

  const left = 44;
  pixelText(g, '受獎人　那位不肯沉默的畢業生', left, 132, C.ink, 12);
  pixelText(g, '　　三年不懈，初選第一。面對無記名的黑箱，', left, 152, C.ink, 12);
  pixelText(g, '　　不沉默、不放棄，三個月持續追問真相，', left, 168, C.ink, 12);
  pixelText(g, '　　終使評選程序公開透明。特頒此狀，以資表揚。', left, 184, C.ink, 12);

  const name = (playerName || '結印法師').slice(0, 14);
  pixelText(g, `見證人　結印法師 ${name}`, left, 208, C.inkSoft, 12);
  pixelText(g, rocDateText(date), left, 224, C.inkSoft, 12);

  seal(g, CERT_W - 44 - 34, 198);
  return canvas;
}

/** 放大成高解析度 PNG（最近鄰取樣，保留像素感）並下載 */
export async function downloadCertificate(playerName: string, scale = 4): Promise<void> {
  const src = await renderCertificate({ playerName });
  const out = makeCanvas(CERT_W * scale, CERT_H * scale);
  const g = ctx2d(out);
  g.drawImage(src, 0, 0, out.width, out.height);
  const blob: Blob | null = await new Promise((resolve) => out.toBlob(resolve, 'image/png'));
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = '勇氣獎_獎狀.png';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
