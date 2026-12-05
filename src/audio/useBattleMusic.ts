import { useEffect } from 'react';
import { BATTLE_SONGS, battleMusic } from './chiptune';
import type { BattleSnapshot } from '../types/game';

/**
 * 戰鬥配樂：開戰時依幕播放（首領進場喊話時先壓低），狂暴時加快、觀戰時悶住，
 * 打贏 / 落敗 / 離開戰鬥畫面時淡出，讓勝利與 GAME OVER 音效乾淨地出來。
 */
export function useBattleMusic(b: BattleSnapshot, opts: { active: boolean; enabled: boolean }) {
  const want = opts.active && opts.enabled && b.phase === 'fighting';

  useEffect(() => {
    if (!want) {
      if (battleMusic.playing) battleMusic.stop(b.phase === 'defeat' ? 0.35 : 0.9);
      return;
    }
    const song = BATTLE_SONGS[b.bossIndex] ?? BATTLE_SONGS[0];
    if (!battleMusic.playing || battleMusic.songName !== song.name) {
      battleMusic.play(song, 1.6);
      // 首領進場的「校方欺我太甚……再拔一獎！」要聽得清楚
      battleMusic.duck(3.6, 0.3);
      battleMusic.setTempo(b.bossEnraged ? 1.08 : 1);
    }
    // b.phase / b.bossEnraged 只影響進入時的狀態
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want, b.bossIndex]);

  useEffect(() => {
    battleMusic.setTempo(b.bossEnraged ? 1.08 : 1);
  }, [b.bossEnraged]);

  useEffect(() => {
    battleMusic.setMuffled(b.playerDown);
  }, [b.playerDown]);

  useEffect(() => () => battleMusic.stop(0.3), []);
}
