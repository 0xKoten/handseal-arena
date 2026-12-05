import { useEffect, useRef } from 'react';
import { utSfx } from './utSfx';
import type { BattleSnapshot } from '../types/game';

/** 投射物從出手到命中約 0.26–0.33s：受擊音效延後到命中瞬間 */
const HIT_DELAY_MS = 270;

/**
 * 依戰鬥狀態變化播放 Undertale 音效：
 * 遭遇（! + 落下）、出手斬擊、首領受擊 / 重擊、護盾碎裂、玩家受傷、回復、
 * 完美格擋、奧義充滿、奧義光束、升級（過關）、勝利、靈魂碎裂（GAME OVER）。
 */
export function useBattleSfx(b: BattleSnapshot) {
  const prev = useRef(b);

  useEffect(() => {
    const p = prev.current;
    prev.current = b;
    if (p === b) return;

    // 遭遇：「!」警示 ×2 → 靈魂落下
    if (b.bossIntroTriggerId !== p.bossIntroTriggerId && b.bossIntroTriggerId > 0) {
      utSfx.play('noise');
      utSfx.play('noise', { delayMs: 120 });
      utSfx.play('battlefall', { delayMs: 300 });
    }

    // 階段轉換
    if (b.phase !== p.phase) {
      if (b.phase === 'defeat') {
        utSfx.play('break1', { delayMs: 350 });
        utSfx.play('break2', { delayMs: 1350 });
      } else if (b.phase === 'stage_clear') {
        utSfx.play('levelup', { delayMs: 500 });
      } else if (b.phase === 'victory') {
        utSfx.play('victory', { delayMs: 500 });
      }
    }

    // 以下只在「同一場戰鬥」中比較，避免重開 / 換關時的數值重置誤觸
    const sameFight =
      p.phase === 'fighting' && b.bossIndex === p.bossIndex && b.bossIntroTriggerId === p.bossIntroTriggerId;
    if (!sameFight) return;

    // 出手：一般斬擊 / 奧義光束
    if (b.spellsCast > p.spellsCast) {
      if (p.ultGauge >= 100 && b.ultGauge < 100) utSfx.play('beam');
      else utSfx.play('laz');
    }

    // 首領受擊（大傷害時降調並疊撞擊聲）
    if (b.bossHp < p.bossHp) {
      const heavy = p.bossHp - b.bossHp >= b.bossMaxHp * 0.12;
      utSfx.play('damage', { delayMs: HIT_DELAY_MS, rate: heavy ? 0.82 : 1, throttleMs: 60 });
      if (heavy) utSfx.play('impact', { delayMs: HIT_DELAY_MS, volume: 0.55 });
    }

    // 首領護盾被擊碎
    if (p.bossShield > 0 && b.bossShield === 0) {
      utSfx.play('glass', { delayMs: HIT_DELAY_MS });
    }

    // 玩家受傷 / 回復
    if (b.phase === 'fighting' && b.playerHp < p.playerHp) {
      utSfx.play('hurt', { delayMs: HIT_DELAY_MS, throttleMs: 80 });
    } else if (b.phase === 'fighting' && b.playerHp > p.playerHp) {
      utSfx.play('heal', { throttleMs: 120 });
    }

    // 完美格擋：在首領攻擊抵達時擋下
    if (b.perfectParries > p.perfectParries) {
      utSfx.play('block', { delayMs: HIT_DELAY_MS });
    }

    // 奧義充滿
    if (p.ultGauge < 100 && b.ultGauge >= 100) {
      utSfx.play('power');
    }
  }, [b]);
}
