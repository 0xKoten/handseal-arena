import { useEffect, useRef, useState } from 'react';
import { utSfx } from '../../audio/utSfx';
import { CERT_H, CERT_W, downloadCertificate, renderCertificate } from '../../ui/certificate';
import { ctx2d, rng } from '../../ui/pixelCanvas';

/**
 * 最終幕：漫天的獎狀碎片化作金光，飛回來拼成一張「勇氣獎」獎狀。
 * 低解析度畫布作畫（碎片旋轉時保留像素鋸齒），由 CSS 放大。
 */

// 舞台比獎狀寬很多：碎片從兩側飛進來時不會被畫布邊緣切掉
const STAGE_W = 640;
const STAGE_H = 300;
const EDGE = 34;
const OX = (STAGE_W - CERT_W) / 2;
const OY = (STAGE_H - CERT_H) / 2;

const GOLD = '#ffd84a';
const GOLD_LIGHT = '#fff3b0';

const T_START = 200;
const FLY_MS = 1450;
const MAX_DELAY = 420;
const T_DONE = T_START + MAX_DELAY + FLY_MS;

interface Shard {
  /** 相對於碎片重心的頂點（獎狀座標） */
  pts: Array<[number, number]>;
  cx: number;
  cy: number;
  /** 起始位移與旋轉 */
  dx: number;
  dy: number;
  rot: number;
  delay: number;
}

function buildShards(seed: number): Shard[] {
  const R = rng(seed);
  const cols = 6;
  const rows = 4;
  const v: Array<Array<[number, number]>> = [];
  for (let j = 0; j <= rows; j++) {
    const row: Array<[number, number]> = [];
    for (let i = 0; i <= cols; i++) {
      let x = (i * CERT_W) / cols;
      let y = (j * CERT_H) / rows;
      if (i > 0 && i < cols) x += (R() - 0.5) * (CERT_W / cols) * 0.55;
      if (j > 0 && j < rows) y += (R() - 0.5) * (CERT_H / rows) * 0.55;
      row.push([Math.round(x), Math.round(y)]);
    }
    v.push(row);
  }
  const shards: Shard[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = v[j][i];
      const b = v[j][i + 1];
      const c = v[j + 1][i + 1];
      const d = v[j + 1][i];
      const tris = (i + j) % 2 === 0 ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]];
      for (const tri of tris) {
        const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3;
        const cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
        // 從獎狀中心往外散開，越外圍的碎片飛得越遠
        const ang = Math.atan2(cy - CERT_H / 2, cx - CERT_W / 2) + (R() - 0.5) * 1.4;
        const dist = 120 + R() * 110;
        // 起點限制在舞台內
        const sx = Math.max(EDGE, Math.min(STAGE_W - EDGE, OX + cx + Math.cos(ang) * dist * 1.25));
        const sy = Math.max(EDGE, Math.min(STAGE_H - EDGE, OY + cy + Math.sin(ang) * dist * 0.45 - 12));
        shards.push({
          pts: tri.map(([x, y]) => [x - cx, y - cy] as [number, number]),
          cx,
          cy,
          dx: sx - OX - cx,
          dy: sy - OY - cy,
          rot: (R() - 0.5) * 7,
          delay: R() * MAX_DELAY,
        });
      }
    }
  }
  return shards;
}

const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);

interface CertificateAssemblyProps {
  playerName: string;
  reduceMotion: boolean;
}

export function CertificateAssembly({ playerName, reduceMotion }: CertificateAssemblyProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [assembled, setAssembled] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const g = ctx2d(canvas);
    let raf = 0;
    let cancelled = false;
    let cert: HTMLCanvasElement | null = null;
    let t0 = 0;
    let landed = false;
    const shards = buildShards(20261205);
    const sparkR = rng(7);
    const sparks = Array.from({ length: 22 }, () => ({
      x: OX - 10 + sparkR() * (CERT_W + 20),
      y: OY - 10 + sparkR() * (CERT_H + 20),
      ph: sparkR() * 10,
    }));

    const drawSpark = (x: number, y: number, s: number, color: string) => {
      g.fillStyle = color;
      const X = Math.round(x);
      const Y = Math.round(y);
      g.fillRect(X, Y, 1, 1);
      if (s > 0) {
        g.fillRect(X - s, Y, s, 1);
        g.fillRect(X + 1, Y, s, 1);
        g.fillRect(X, Y - s, 1, s);
        g.fillRect(X, Y + 1, 1, s);
      }
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!cert) return;
      const t = reduceMotion ? T_DONE + 900 : now - t0;
      g.clearRect(0, 0, STAGE_W, STAGE_H);

      if (t < T_DONE) {
        for (const s of shards) {
          const p = Math.max(0, Math.min(1, (t - T_START - s.delay) / FLY_MS));
          const e = easeOut(p);
          const k = 1 - e;
          // 未起飛前在原地緩慢飄落旋轉
          const drift = p === 0 ? Math.sin(t * 0.004 + s.delay) * 3 : 0;
          const x = Math.round(OX + s.cx + s.dx * k);
          const y = Math.round(OY + s.cy + s.dy * k + drift);
          g.save();
          g.translate(x, y);
          g.rotate(s.rot * k);
          g.beginPath();
          g.moveTo(s.pts[0][0], s.pts[0][1]);
          g.lineTo(s.pts[1][0], s.pts[1][1]);
          g.lineTo(s.pts[2][0], s.pts[2][1]);
          g.closePath();
          g.save();
          g.clip();
          g.drawImage(cert, -s.cx, -s.cy);
          g.restore();
          // 飛行中描金邊
          if (k > 0.04) {
            g.strokeStyle = k > 0.5 ? GOLD_LIGHT : GOLD;
            g.lineWidth = 1;
            g.stroke();
          }
          g.restore();
          if (k > 0.15 && Math.floor(t / 70 + s.delay) % 3 === 0) drawSpark(x + s.dx * 0.08, y + s.dy * 0.08, 1, GOLD);
        }
      } else {
        g.drawImage(cert, OX, OY);
        if (!landed) {
          landed = true;
          utSfx.play('levelup', { volume: 0.7 });
          setAssembled(true);
        }
        const since = t - T_DONE;
        // 拼好的瞬間：階梯式白光
        if (since < 420) {
          g.globalAlpha = since < 140 ? 0.85 : since < 280 ? 0.5 : 0.22;
          g.fillStyle = '#fffbe6';
          g.fillRect(OX, OY, CERT_W, CERT_H);
          g.globalAlpha = 1;
        }
        // 一道斜向流光掃過
        if (since > 250 && since < 1250) {
          const pos = ((since - 250) / 1000) * (CERT_W + CERT_H * 0.5) - 20;
          g.globalAlpha = 0.45;
          g.fillStyle = '#ffffff';
          for (let y = 0; y < CERT_H; y++) {
            const x0 = Math.round(pos - y * 0.5);
            const a = Math.max(0, x0);
            const b = Math.min(CERT_W, x0 + 10);
            if (b > a) g.fillRect(OX + a, OY + y, b - a, 1);
          }
          g.globalAlpha = 1;
        }
      }

      // 四周閃爍的金光
      const glowOn = t > T_START;
      if (glowOn) {
        for (const s of sparks) {
          const ph = Math.floor(now / 120 + s.ph) % 6;
          if (ph < 3) drawSpark(s.x, s.y, ph === 1 ? 2 : ph === 0 ? 0 : 1, ph === 1 ? GOLD_LIGHT : GOLD);
        }
      }
    };

    void renderCertificate({ playerName }).then((c) => {
      if (cancelled) return;
      cert = c;
      t0 = performance.now();
      if (!reduceMotion) utSfx.play('heal', { volume: 0.6 });
      raf = requestAnimationFrame(frame);
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [playerName, reduceMotion]);

  return (
    <div className="cert-wrap">
      <canvas ref={canvasRef} className="cert-canvas" width={STAGE_W} height={STAGE_H} role="img" aria-label="勇氣獎獎狀：敢於追問真相的人" />
      {assembled && (
        <button
          type="button"
          className="hud-btn sm cert-save"
          disabled={saving}
          onClick={(e) => {
            e.stopPropagation();
            setSaving(true);
            void downloadCertificate(playerName).finally(() => setSaving(false));
          }}
        >
          {saving ? '儲存中……' : '保存獎狀 PNG'}
        </button>
      )}
    </div>
  );
}
