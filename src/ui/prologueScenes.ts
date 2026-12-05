import {
  MAGE_PALETTE,
  SPRITE_BOLT,
  SPRITE_DROP,
  SPRITE_FLAME,
  SPRITE_HAND_OPEN,
  SPRITE_MAGE,
} from './pixelArt';
import { bayer, disc, dither, glow, line, pixelText, poly, rect, rng, sprite, vgrad, type Ctx } from './pixelCanvas';

/**
 * 序章插畫：Undertale 開場那種褐色單色調的像素畫，192×108，程式繪製。
 * 只有「憤怒」與「希望」（火焰、結印、法師）才帶顏色。
 */

export const SCENE_W = 192;
export const SCENE_H = 108;

/** 褐色調色盤：暗 → 亮 */
const S = ['#0c0805', '#271a0f', '#46301b', '#6c4c2b', '#957040', '#bf9a5f', '#e3c98f', '#fbf0cc'];
/** 火焰 */
const F = ['#7a1d0a', '#c2410c', '#ff6a1f', '#ffb347', '#ffe11a'];

export type SceneId = 'school' | 'student' | 'ballot' | 'appeal' | 'storm' | 'seals' | 'arrival';

export interface SceneFrame {
  /** 本格開始後的秒數 */
  t: number;
  /** 目前第幾句旁白 */
  line: number;
  /** 本句開始後的秒數 */
  lineT: number;
  reduceMotion: boolean;
}

export interface PrologueScene {
  /** 靜態層（畫一次後快取） */
  base: (g: Ctx) => void;
  /** 動態層，每格重畫 */
  draw: (g: Ctx, f: SceneFrame) => void;
  /** 畫布總高（> SCENE_H 時鏡頭會由上往下平移） */
  height?: number;
  /** 鏡頭平移量（像素） */
  pan?: (f: SceneFrame) => number;
  /** 畫面震動（像素） */
  shake?: (f: SceneFrame) => number;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** 多邊形範圍內抖色（光束、光錐） */
function ditherPoly(g: Ctx, pts: Array<[number, number]>, color: string, density: number) {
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
      for (let x = Math.round(xs[i]); x < Math.round(xs[i + 1]); x++) {
        if (bayer(x, y) < density) g.fillRect(x, y, 1, 1);
      }
    }
  }
}

function ring(g: Ctx, cx: number, cy: number, r: number, color: string) {
  g.fillStyle = color;
  const steps = Math.max(24, Math.round(r * 7));
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1);
  }
}

/** 一根像素火舌：外焰 + 內芯 */
function flameTongue(g: Ctx, x: number, baseY: number, h: number, w: number) {
  for (let i = 0; i < h; i++) {
    const k = i / h;
    const half = Math.max(0, Math.round((1 - k) * w));
    const sway = Math.round(Math.sin(i * 0.5) * k * 1.5);
    rect(g, x - half + sway, baseY - i, half * 2 + 1, 1, k > 0.7 ? F[1] : F[2]);
    if (half >= 2 && k < 0.6) rect(g, x - half + 1 + sway, baseY - i, half * 2 - 1, 1, k < 0.25 ? F[4] : F[3]);
  }
}

/** 4 角閃光 */
function twinkle(g: Ctx, x: number, y: number, size: number, color: string) {
  rect(g, x, y, 1, 1, color);
  if (size >= 1) {
    rect(g, x - size, y, size, 1, color);
    rect(g, x + 1, y, size, 1, color);
    rect(g, x, y - size, 1, size, color);
    rect(g, x, y + 1, 1, size, color);
  }
}

const MINI_Q = ['###', '..#', '.##', '...', '.#.'];

/** 背影法師：臉換成兜帽色、胸前亮扣換成袍色 */
const MAGE_BACK = SPRITE_MAGE.map((row) => row.replace(/[de]/g, 'h').replace(/\+/g, 'r'));

// ---------------------------------------------------------------------------
// 1. 黎明的學校
// ---------------------------------------------------------------------------
const school: PrologueScene = {
  base(g) {
    vgrad(g, 0, 0, SCENE_W, 78, [S[1], S[2], S[3], S[5], S[6]]);
    glow(g, 152, 64, 30, S[6], 0.85);
    disc(g, 152, 64, 13, S[7]);
    poly(g, [[0, 70], [30, 63], [62, 68], [100, 61], [140, 67], [192, 59], [192, 82], [0, 82]], S[3]);
    rect(g, 0, 78, SCENE_W, 30, S[2]);
    dither(g, 0, 78, SCENE_W, 30, S[1], 0.3);
    poly(g, [[87, 80], [105, 80], [140, 108], [52, 108]], S[3]);
    dither(g, 52, 80, 90, 28, S[4], 0.18);
    // 樹
    for (const [x, y, r] of [[10, 70, 9], [22, 66, 10], [6, 60, 7], [182, 70, 9], [171, 74, 7]] as const) disc(g, x, y, r, S[1]);
    // 校舍主體
    rect(g, 18, 44, 124, 3, S[0]);
    rect(g, 20, 47, 120, 33, S[1]);
    const R = rng(7);
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 11; col++) {
        const x = 25 + col * 10 + (col >= 5 ? 6 : 0);
        if (x + 5 > 67 && x < 93) continue;
        const lit = R() < 0.35;
        rect(g, x, 51 + row * 9, 5, 5, lit ? S[5] : S[0]);
      }
    }
    // 鐘樓
    rect(g, 68, 26, 24, 54, S[1]);
    poly(g, [[65, 27], [80, 15], [95, 27]], S[0]);
    disc(g, 80, 36, 6, S[6]);
    line(g, 80, 36, 80, 32, S[1]);
    line(g, 80, 36, 83, 37, S[1]);
    rect(g, 74, 64, 12, 16, S[0]);
    // 校門
    rect(g, 58, 69, 78, 3, S[0]);
    rect(g, 61, 72, 5, 20, S[0]);
    rect(g, 128, 72, 5, 20, S[0]);
    rect(g, 87, 66, 20, 5, S[2]);
    // 旗桿（逆光剪影）
    line(g, 150, 29, 150, 80, S[0]);
  },
  draw(g, f) {
    // 飄揚的旗子
    for (let c = 0; c < 14; c++) {
      const yo = Math.round(Math.sin(f.t * 4 - c * 0.55) * 1.3 * (c / 13));
      rect(g, 151 + c, 30 + yo, 1, 8, S[0]);
    }
    // 飛鳥
    for (let k = 0; k < 3; k++) {
      const bx = Math.round(((f.t * 9 + k * 74) % 232) - 20);
      const by = Math.round(20 + k * 8 + Math.sin(f.t * 1.7 + k) * 2);
      const up = Math.floor(f.t * 5 + k) % 2 === 0;
      rect(g, bx, by, 1, 1, S[1]);
      rect(g, bx - 2, by + (up ? -1 : 1), 2, 1, S[1]);
      rect(g, bx + 1, by + (up ? -1 : 1), 2, 1, S[1]);
    }
  },
};

// ---------------------------------------------------------------------------
// 2. 深夜苦讀的學生（背影）
// ---------------------------------------------------------------------------
const student: PrologueScene = {
  base(g) {
    vgrad(g, 0, 0, SCENE_W, 86, [S[1], S[2]]);
    rect(g, 0, 86, SCENE_W, 22, S[1]);
    rect(g, 0, 93, SCENE_W, 1, S[0]);
    rect(g, 0, 101, SCENE_W, 1, S[0]);
    // 窗與月
    rect(g, 118, 12, 56, 46, S[3]);
    rect(g, 121, 15, 50, 40, S[0]);
    const R = rng(21);
    for (let i = 0; i < 16; i++) rect(g, 122 + Math.floor(R() * 48), 16 + Math.floor(R() * 38), 1, 1, R() < 0.5 ? S[5] : S[4]);
    disc(g, 160, 24, 5, S[7]);
    disc(g, 162, 23, 4, S[0]);
    rect(g, 145, 15, 2, 40, S[3]);
    rect(g, 121, 34, 50, 2, S[3]);
    ditherPoly(g, [[121, 86], [171, 86], [156, 108], [96, 108]], S[2], 0.45);
    // 牆上的層架：獎盃與獎狀
    rect(g, 12, 30, 54, 3, S[3]);
    rect(g, 20, 20, 8, 6, S[5]);
    rect(g, 18, 21, 2, 3, S[5]);
    rect(g, 28, 21, 2, 3, S[5]);
    rect(g, 23, 26, 2, 3, S[5]);
    rect(g, 21, 29, 6, 1, S[5]);
    for (const x of [34, 50]) {
      rect(g, x, 17, 13, 13, S[4]);
      rect(g, x + 1, 18, 11, 11, S[6]);
      rect(g, x + 3, 21, 7, 1, S[4]);
      rect(g, x + 3, 24, 7, 1, S[4]);
      rect(g, x + 8, 26, 2, 2, S[3]);
    }
    // 牆上的「第一」
    rect(g, 79, 15, 32, 18, S[4]);
    rect(g, 80, 16, 30, 16, S[6]);
    pixelText(g, '第一', 95, 18, S[2], 12, 'center');
    // 書桌
    rect(g, 26, 68, 96, 4, S[3]);
    rect(g, 26, 68, 96, 1, S[4]);
    rect(g, 30, 72, 4, 20, S[2]);
    rect(g, 114, 72, 4, 20, S[2]);
    // 書堆
    rect(g, 29, 63, 20, 5, S[4]);
    rect(g, 31, 58, 16, 5, S[3]);
    rect(g, 30, 53, 18, 5, S[5]);
    rect(g, 32, 48, 14, 5, S[4]);
    rect(g, 31, 44, 15, 4, S[3]);
    // 檯燈與光錐
    ditherPoly(g, [[97, 53], [113, 53], [124, 68], [72, 68]], S[5], 0.38);
    rect(g, 104, 66, 10, 2, S[3]);
    line(g, 109, 66, 104, 54, S[3]);
    poly(g, [[99, 46], [110, 46], [114, 53], [95, 53]], S[4]);
    rect(g, 102, 53, 6, 1, S[7]);
    // 椅子
    rect(g, 58, 60, 3, 32, S[2]);
    rect(g, 58, 78, 26, 3, S[2]);
    rect(g, 81, 81, 3, 11, S[2]);
    // 學生背影
    poly(g, [[53, 86], [59, 62], [79, 62], [85, 86]], S[0]);
    disc(g, 69, 55, 7, S[0]);
    rect(g, 64, 47, 8, 2, S[0]);
    // 桌上的紙
    rect(g, 84, 66, 15, 2, S[7]);
  },
  draw(g, f) {
    // 握筆的手來回書寫
    const hx = 86 + Math.round(Math.sin(f.t * 6) * 3);
    line(g, 78, 64, hx, 65, S[0]);
    rect(g, hx, 63, 3, 3, S[0]);
    line(g, hx + 2, 63, hx + 4, 60, S[4]);
    // 偶爾翻頁
    if (Math.floor(f.t / 2.4) % 2 === 1 && f.t % 2.4 < 0.25) rect(g, 92, 62, 6, 4, S[7]);
  },
};

// ---------------------------------------------------------------------------
// 3. 無記名審查
// ---------------------------------------------------------------------------
const JUDGES = [26, 58, 134, 166];
const ballot: PrologueScene = {
  base(g) {
    vgrad(g, 0, 0, SCENE_W, SCENE_H, [S[0], S[0], S[1], S[1]]);
    ditherPoly(g, [[86, 0], [106, 0], [154, 76], [38, 76]], S[3], 0.28);
    // 沒有臉的評審剪影
    for (const x of [...JUDGES, 96]) {
      poly(g, [[x - 12, 65], [x - 9, 52], [x + 9, 52], [x + 12, 65]], S[2]);
      disc(g, x, 45, 6, S[2]);
      rect(g, x - 3, 39, 6, 1, S[4]);
      rect(g, x - 5, 40, 2, 1, S[3]);
      rect(g, x + 3, 40, 2, 1, S[3]);
      rect(g, x - 9, 52, 18, 1, S[3]);
    }
    rect(g, 0, 64, SCENE_W, 6, S[3]);
    rect(g, 0, 64, SCENE_W, 1, S[4]);
    rect(g, 0, 70, SCENE_W, 38, S[2]);
    dither(g, 0, 70, SCENE_W, 38, S[1], 0.3);
    // 無記名的名牌
    for (const x of JUDGES) {
      rect(g, x - 8, 59, 16, 6, S[4]);
      sprite(g, MINI_Q, { '#': S[1] }, x - 1, 60);
    }
    // 票箱
    rect(g, 82, 42, 28, 22, S[5]);
    rect(g, 105, 43, 5, 21, S[4]);
    rect(g, 80, 40, 32, 3, S[6]);
    rect(g, 90, 41, 12, 1, S[0]);
    pixelText(g, '?', 94, 46, S[2], 12, 'center');
  },
  draw(g, f) {
    // 投入票箱的選票
    const p = (f.t % 1.6) / 1.6;
    if (p < 0.5) rect(g, 93, Math.round(18 + p * 2 * 22), 6, 4, S[7]);
    // 飄起的問號
    for (let k = 0; k < 6; k++) {
      const life = (f.t * 0.35 + k / 6) % 1;
      const x = Math.round(20 + ((k * 61) % 152) + Math.sin(f.t + k) * 3);
      const y = Math.round(62 - life * 56);
      sprite(g, MINI_Q, { '#': life > 0.66 ? S[2] : life > 0.33 ? S[3] : S[4] }, x, y);
    }
    // 第一句：一張名牌從空中翻轉、落入黑暗
    if (f.line === 0) {
      const fall = (f.lineT % 3.2) / 3.2;
      const w = Math.max(1, Math.round(Math.abs(Math.cos(f.t * 3)) * 14));
      const x = Math.round(150 + Math.sin(f.t * 2) * 8 - w / 2);
      const y = Math.round(-6 + fall * 118);
      rect(g, x, y, w, 7, S[6]);
      if (w > 6) rect(g, x + 2, y + 3, w - 4, 1, S[3]);
    }
  },
};

// ---------------------------------------------------------------------------
// 4. 三個月的申訴與「合乎規定」
// ---------------------------------------------------------------------------
const MONTHS = ['第一個月', '第二個月', '第三個月'];
const appeal: PrologueScene = {
  base(g) {
    rect(g, 0, 0, SCENE_W, SCENE_H, S[2]);
    for (const y of [9, 24, 41, 58, 77, 95]) {
      for (let x = 0; x < SCENE_W; x++) if (Math.sin(x * 0.09 + y) > -0.55) rect(g, x, y + Math.round(Math.sin(x * 0.05 + y) * 1.2), 1, 1, S[1]);
    }
    // 一疊申訴信
    for (let k = 0; k < 5; k++) {
      const ex = 14 + k * 3;
      const ey = 72 - k * 5;
      rect(g, ex + 1, ey + 1, 48, 30, S[1]);
      rect(g, ex, ey, 48, 30, S[6]);
      rect(g, ex, ey, 48, 1, S[5]);
      line(g, ex, ey, ex + 24, ey + 13, S[4]);
      line(g, ex + 24, ey + 13, ex + 47, ey, S[4]);
      rect(g, ex + 40, ey + 3, 5, 6, S[4]);
    }
    // 回函
    rect(g, 112, 24, 64, 80, S[1]);
    rect(g, 110, 22, 64, 80, S[7]);
    pixelText(g, '回　函', 142, 26, S[2], 12, 'center');
    for (let y = 44; y < 96; y += 6) rect(g, 118, y, y % 12 === 2 ? 34 : 48, 1, S[4]);
    // 月曆
    rect(g, 18, 6, 58, 38, S[6]);
    rect(g, 18, 6, 58, 13, S[3]);
    rect(g, 26, 3, 2, 5, S[1]);
    rect(g, 66, 3, 2, 5, S[1]);
  },
  draw(g, f) {
    // 月曆一頁頁翻過：第一個月 → 第三個月
    const idx = Math.min(2, Math.floor(f.t / 0.9));
    pixelText(g, '申訴', 47, 6, S[7], 12, 'center');
    pixelText(g, MONTHS[idx], 47, 25, S[1], 12, 'center');
    const flip = f.t % 0.9;
    if (idx < 2 && flip > 0.72) {
      const k = (flip - 0.72) / 0.18;
      rect(g, 18, 19, 58, Math.round(25 * (1 - k)), S[5]);
    }
    // 第二句：紅色印章「合乎規定」重重蓋下
    if (f.line >= 1) {
      const big = !f.reduceMotion && f.lineT < 0.09;
      const RED = '#b3261e';
      if (big) {
        rect(g, 108, 54, 68, 30, RED);
      } else {
        rect(g, 116, 62, 52, 18, RED);
        rect(g, 118, 64, 48, 14, '#e86a4f');
        rect(g, 119, 65, 46, 12, RED);
        pixelText(g, '合乎規定', 142, 65, '#ffe8dc', 12, 'center');
      }
    }
  },
  shake: (f) => (f.line >= 1 && f.lineT < 0.25 ? 1 : 0),
};

// ---------------------------------------------------------------------------
// 5. 畢業典禮：怒火成形
// ---------------------------------------------------------------------------
const storm: PrologueScene = {
  base(g) {
    vgrad(g, 0, 0, SCENE_W, 72, [S[0], S[1], S[2]]);
    rect(g, 46, 12, 100, 15, S[3]);
    rect(g, 47, 13, 98, 13, S[5]);
    pixelText(g, '畢業典禮', 96, 13, S[1], 12, 'center');
    rect(g, 0, 0, SCENE_W, 8, S[2]);
    rect(g, 0, 8, SCENE_W, 1, S[3]);
    for (let x = 4; x < SCENE_W; x += 8) rect(g, x, 9, 1, 2, S[4]);
    poly(g, [[0, 0], [32, 0], [22, 80], [0, 80]], S[2]);
    poly(g, [[192, 0], [160, 0], [170, 80], [192, 80]], S[2]);
    for (const x of [6, 13, 20]) line(g, x, 0, x - 2, 80, S[1]);
    for (const x of [186, 179, 172]) line(g, x, 0, x + 2, 80, S[1]);
    rect(g, 0, 72, SCENE_W, 8, S[3]);
    rect(g, 0, 72, SCENE_W, 1, S[4]);
    rect(g, 0, 80, SCENE_W, 28, S[1]);
    // 講台
    rect(g, 140, 57, 16, 15, S[3]);
    rect(g, 138, 55, 20, 3, S[4]);
    disc(g, 148, 64, 3, S[5]);
  },
  draw(g, f) {
    const erupt = f.line >= 1;
    const storming = f.line >= 2;
    if (erupt) {
      // 怒火映紅整座禮堂（橫幅保持清楚）
      dither(g, 0, 28, SCENE_W, 52, F[0], 0.16);
      dither(g, 0, 0, 46, 28, F[0], 0.16);
      dither(g, 146, 0, 46, 28, F[0], 0.16);
      for (let k = 0; k < 11; k++) {
        const fx = 96 + (k - 5) * 5 + Math.round(Math.sin(f.t * 5 + k) * 1);
        const grow = Math.min(1, f.lineT * 2 + (f.line >= 2 ? 1 : 0));
        const h = Math.round((12 + (Math.sin(f.t * 9 + k * 1.7) + 1) * 5 + (5 - Math.abs(k - 5)) * 4) * grow);
        flameTongue(g, fx, 72, h, 3);
      }
      for (let k = 0; k < 16; k++) {
        const ex = Math.round(96 + Math.sin(k * 12.9) * 52 + Math.sin(f.t * 2 + k) * 3);
        const ey = Math.round(72 - ((f.t * 24 + k * 13) % 70));
        rect(g, ex, ey, 1, 1, k % 3 === 0 ? F[4] : F[3]);
      }
    }
    // 學生剪影
    const tremble = !f.reduceMotion && f.line === 0 && Math.floor(f.t * 12) % 2 === 0 ? 1 : 0;
    const x = 96 + tremble;
    poly(g, [[x - 8, 72], [x - 5, 54], [x + 5, 54], [x + 8, 72]], S[0]);
    disc(g, x, 49, 5, S[0]);
    if (erupt) {
      rect(g, x - 10, 37, 3, 18, S[0]);
      rect(g, x + 7, 37, 3, 18, S[0]);
      rect(g, x - 15, 30, 8, 9, S[7]);
      rect(g, x + 7, 30, 8, 9, S[7]);
      line(g, x - 7, 30, x - 8, 38, S[4]);
      line(g, x + 7, 31, x + 8, 38, S[4]);
    } else {
      rect(g, x - 8, 56, 3, 12, S[0]);
      rect(g, x + 5, 56, 3, 12, S[0]);
      rect(g, x + 5, 66, 6, 8, S[6]);
    }
    if (storming) {
      // 撕碎的獎狀繞著飛
      for (let k = 0; k < 14; k++) {
        const a = f.t * 1.6 + k * 0.9;
        const r = 26 + (k % 5) * 7;
        rect(g, Math.round(96 + Math.cos(a) * r), Math.round(44 + Math.sin(a) * r * 0.45), 2, 1, S[7]);
      }
      // 閃電
      const ph = f.t % 1.4;
      if (!f.reduceMotion && ph < 0.1) {
        const bx = Math.floor(f.t / 1.4) % 2 === 0 ? 38 : 156;
        let px = bx;
        let py = 0;
        while (py < 72) {
          const nx = px + Math.round(Math.sin(py * 1.7 + f.t) * 4);
          line(g, px, py, nx, py + 8, F[4]);
          px = nx;
          py += 8;
        }
        dither(g, 0, 0, SCENE_W, SCENE_H, S[7], 0.25);
      }
    }
    // 前景的觀眾頭
    for (let i = 0; i < 24; i++) disc(g, i * 9 - 2, 101, 5, S[0]);
    for (let i = 0; i < 24; i++) disc(g, i * 9 + 3, 107, 5, S[0]);
  },
  shake: (f) => (f.line === 1 && f.lineT < 0.6 ? 1 : f.line >= 2 && f.t % 1.4 < 0.12 ? 1 : 0),
};

// ---------------------------------------------------------------------------
// 6. 古老的結印術
// ---------------------------------------------------------------------------
const SEAL_POS: Array<[number, number]> = [
  [96, 23],
  [64, 77],
  [128, 77],
];
const SEAL_SPRITES = [SPRITE_FLAME, SPRITE_DROP, SPRITE_BOLT];
const SEAL_COLORS = [
  { '#': '#ff6a1f', '+': '#ffe11a' },
  { '#': '#3fb2ff', '+': '#bff6ff' },
  { '#': '#ffe11a', '+': '#fff7b0' },
];
const seals: PrologueScene = {
  base(g) {
    rect(g, 0, 0, SCENE_W, SCENE_H, S[1]);
    rect(g, 20, 8, 152, 92, S[6]);
    dither(g, 20, 8, 152, 92, S[5], 0.14);
    for (const x of [11, 171]) {
      rect(g, x, 4, 10, 100, S[3]);
      rect(g, x + 2, 4, 2, 100, S[4]);
      rect(g, x - 2, 2, 14, 3, S[2]);
      rect(g, x - 2, 103, 14, 3, S[2]);
    }
    ring(g, 96, 54, 40, S[4]);
    ring(g, 96, 54, 36, S[4]);
    line(g, SEAL_POS[0][0], SEAL_POS[0][1], SEAL_POS[1][0], SEAL_POS[1][1], S[5]);
    line(g, SEAL_POS[1][0], SEAL_POS[1][1], SEAL_POS[2][0], SEAL_POS[2][1], S[5]);
    line(g, SEAL_POS[2][0], SEAL_POS[2][1], SEAL_POS[0][0], SEAL_POS[0][1], S[5]);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      rect(g, Math.round(96 + Math.cos(a) * 38) - 1, Math.round(54 + Math.sin(a) * 38) - 1, 2, 2, S[3]);
    }
  },
  draw(g, f) {
    // 三印依序亮起
    SEAL_POS.forEach(([x, y], i) => {
      const lit = f.line >= 1 || f.lineT > 0.6 + i * 0.7;
      if (lit) glow(g, x, y, 15, SEAL_COLORS[i]['#'], 0.45);
      sprite(g, SEAL_SPRITES[i], lit ? SEAL_COLORS[i] : { '#': S[4], '+': S[5] }, x - 12, y - 12, 2);
    });
    // 雙手：先合掌結印，第二句時向兩側划開
    const part = f.line >= 1 ? clamp01((f.lineT - 0.25) / 0.5) : 0;
    const ease = 1 - (1 - part) * (1 - part);
    const gap = Math.round(1 + ease * 20);
    const jig = f.line === 0 && !f.reduceMotion && Math.floor(f.t * 10) % 4 === 0 ? 1 : 0;
    const handPal = { '#': S[2], d: S[1] };
    sprite(g, SPRITE_HAND_OPEN, handPal, 96 - gap - 14, 48 + jig);
    sprite(g, SPRITE_HAND_OPEN, handPal, 96 + gap, 48 + jig, 1, true);
    if (part > 0 && part < 1.6) {
      const r = Math.round(part * 34);
      ring(g, 96, 56, r, S[7]);
      if (r > 4) ring(g, 96, 56, r - 3, '#ffe11a');
    }
    if (part >= 1) {
      for (let k = 0; k < 6; k++) {
        const a = f.t * 2 + k;
        twinkle(g, Math.round(96 + Math.cos(a) * 10), Math.round(56 + Math.sin(a) * 8), Math.floor(f.t * 6 + k) % 2, S[7]);
      }
    }
  },
};

// ---------------------------------------------------------------------------
// 7. 你來了（由天空往下平移到法師背影）
// ---------------------------------------------------------------------------
const ARRIVAL_H = 180;
const arrival: PrologueScene = {
  height: ARRIVAL_H,
  base(g) {
    vgrad(g, 0, 0, SCENE_W, 140, [S[0], S[1], S[2], S[3]]);
    const R = rng(99);
    for (let i = 0; i < 14; i++) disc(g, Math.floor(R() * 200) - 4, 8 + Math.floor(R() * 44), 6 + Math.floor(R() * 8), R() < 0.5 ? S[1] : S[0]);
    glow(g, 96, 112, 44, S[4], 0.55);
    // 遠方的學校剪影
    rect(g, 68, 104, 56, 16, S[0]);
    rect(g, 90, 92, 12, 28, S[0]);
    poly(g, [[88, 93], [96, 85], [104, 93]], S[0]);
    poly(g, [[0, 124], [50, 116], [96, 121], [150, 114], [192, 122], [192, ARRIVAL_H], [0, ARRIVAL_H]], S[1]);
    poly(g, [[0, 150], [60, 142], [130, 148], [192, 138], [192, ARRIVAL_H], [0, ARRIVAL_H]], S[2]);
    // 蜿蜒的小路
    poly(g, [[82, ARRIVAL_H], [114, ARRIVAL_H], [103, 150], [98, 124], [95, 124], [90, 150]], S[3]);
    dither(g, 82, 124, 32, ARRIVAL_H - 124, S[4], 0.12);
    for (let i = 0; i < 40; i++) {
      const x = Math.floor(R() * SCENE_W);
      const y = 150 + Math.floor(R() * 28);
      if (x > 80 && x < 116) continue;
      line(g, x, y, x + (R() < 0.5 ? -1 : 1), y - 3, S[3]);
    }
  },
  draw(g, f) {
    // 校舍上方的火光與閃電（整張圖唯一的彩色：怒火）
    for (let k = 0; k < 7; k++) {
      const h = 4 + Math.round((Math.sin(f.t * 8 + k * 2.1) + 1) * 2.5);
      flameTongue(g, 72 + k * 8, 104, h, 2);
    }
    if (!f.reduceMotion && f.t % 2.2 < 0.09) {
      let px = 40;
      for (let py = 20; py < 104; py += 7) {
        const nx = px + Math.round(Math.sin(py + f.t) * 4) + 2;
        line(g, px, py, nx, py + 7, F[4]);
        px = nx;
      }
    }
    for (let k = 0; k < 10; k++) {
      const a = f.t * 0.8 + k * 0.63;
      rect(g, Math.round(96 + Math.cos(a) * (30 + k * 3)), Math.round(70 + Math.sin(a * 1.3) * 14), 2, 1, S[6]);
    }
    // 法師（背影）站在路口，斗篷隨風擺動
    const mx = 80;
    const my = 137;
    sprite(g, MAGE_BACK, MAGE_PALETTE, mx, my, 2);
    if (Math.floor(f.t * 4) % 2 === 0) rect(g, mx + 30, my + 30, 2, 8, MAGE_PALETTE.r);
    else rect(g, mx + 30, my + 34, 2, 4, MAGE_PALETTE.r);
    // 風
    for (let k = 0; k < 4; k++) {
      const wx = Math.round(((f.t * 60 + k * 57) % 240) - 30);
      rect(g, wx, 128 + k * 12, 8, 1, S[4]);
    }
  },
  pan: (f) => Math.round(clamp01((f.t - 0.8) / 4.6) ** 0.8 * (ARRIVAL_H - SCENE_H)),
};

export const SCENES: Record<SceneId, PrologueScene> = { school, student, ballot, appeal, storm, seals, arrival };
