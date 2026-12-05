import { useEffect, useState } from 'react';
import { BOSSES } from '../data/grimoire';
import { MAGE_PALETTE, PixelImage, PixelSprite, SPRITE_HEART, SPRITE_MAGE } from '../ui/pixelArt';

interface VsEntranceOverlayProps {
  triggerId: number;
  bossIndex: number;
  playerName: string;
  reduceMotion?: boolean;
}

/**
 * 8-bit VS 進場：左右面板以階梯動畫滑入，中間紅心 VS 徽章。
 * 1.44s 分開 —— 與 3D 首領 1.54s 撕獎狀的節拍同步。
 */
export function VsEntranceOverlay({ triggerId, bossIndex, playerName, reduceMotion = false }: VsEntranceOverlayProps) {
  const [phase, setPhase] = useState<'hidden' | 'enter' | 'exit'>('hidden');

  useEffect(() => {
    if (triggerId <= 0) {
      setPhase('hidden');
      return;
    }
    setPhase('enter');
    const exitTimer = window.setTimeout(() => setPhase('exit'), 1440);
    const hideTimer = window.setTimeout(() => setPhase('hidden'), 1840);
    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(hideTimer);
    };
  }, [triggerId]);

  if (phase === 'hidden') return null;
  const boss = BOSSES[bossIndex] || BOSSES[0];

  return (
    <div className={`vs-overlay ${phase} ${reduceMotion ? 'reduced-motion' : ''}`} aria-hidden="true">
      <div className="vs-panel vs-left">
        <div className="vs-art-wrap left">
          <PixelSprite sprite={SPRITE_MAGE} palette={MAGE_PALETTE} size={200} className="vs-challenger-svg" />
        </div>
        <div className="vs-meta left">
          <span className="vs-role-tag blue">CHALLENGER</span>
          <div className="vs-char-name">{playerName || '結印法師'}</div>
          <div className="vs-char-sub">* 三印結界 · 雲林找到田</div>
        </div>
      </div>

      <div className="vs-panel vs-right" style={{ '--boss-accent': boss.color } as React.CSSProperties}>
        <div className="vs-art-wrap right">
          <PixelImage src="./images/boss_portrait.png" alt={boss.nameZh} pixelHeight={64} className="vs-boss-portrait" keyBackground />
        </div>
        <div className="vs-meta right">
          <span className="vs-role-tag crimson">{boss.titleZh}</span>
          <div className="vs-char-name">{boss.nameZh}</div>
          <div className="vs-char-quote">* {boss.quoteZh}</div>
        </div>
      </div>

      <div className="vs-clash-badge">
        <PixelSprite sprite={SPRITE_HEART} palette={{ '#': '#ff0000' }} size={84} className="vs-clash-heart" />
        <span className="vs-clash-text">VS</span>
      </div>

      <div className="vs-story-ribbon">
        <span className="vs-story-chapter">* {boss.chapterZh}</span>
        <span className="vs-story-text">{boss.storyPremise}</span>
      </div>
    </div>
  );
}
