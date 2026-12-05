import type { BossIntentKind, SealId } from '../types/game';

/**
 * 首領招式表：每一幕一組，依權重隨機出招（不會連續兩次同一類）。
 * - attack 一般攻擊、heavy 重擊：可在命中前 1.35 秒內握拳完美反彈
 * - combo 連擊：連續數下，每一下都可格擋
 * - rain 從天而降：多發小傷害，握拳減半（無法反彈）
 * - dash 衝刺：首領衝到你面前重擊，可完美反彈
 * - lock 封印：封住你的弱點印記數秒，逼你換別的屬性
 * - seal_break 破印儀式、barrier 護壁：原有機制
 */
export interface BossMove {
  kind: BossIntentKind;
  nameZh: string;
  /** 每一下的傷害（連擊 / 落雨為每一發） */
  damage: number;
  /** 預警時間（秒，尚未套用整體節奏） */
  durationSec: number;
  hint: string;
  weight: number;
  hits?: number;
  hitGap?: number;
  lockSec?: number;
  /** 破印儀式要比的印；'cycle4' = 四印依序輪替 */
  seals?: SealId[] | 'cycle4';
  /** 出招時播放的語音（見 bossVoice.ts）；給陣列就每次隨機挑一句 */
  voice?: string | string[];
}

export const BOSS_MOVES: BossMove[][] = [
  // 第一幕《失格怒炎》
  [
    { kind: 'attack', nameZh: '無記名黑箱審判', voice: ['angry', 'lower'], damage: 44, durationSec: 3.9, weight: 3, hint: '攻擊前 1.35 秒內握拳【盾印】觸發完美反彈！' },
    { kind: 'heavy', nameZh: '三個月已讀不回（重擊）', voice: ['delay', 'noreply'], damage: 78, durationSec: 4.3, weight: 2, hint: '高傷重擊！看準最後 1.35 秒握拳【盾】完美反彈！' },
    { kind: 'combo', nameZh: '申訴駁回三連擊', voice: ['teacher', 'notice'], damage: 22, hits: 3, hitGap: 0.42, durationSec: 3.8, weight: 3, hint: '三連擊！持續握拳格擋，抓準第一下還能完美反彈！' },
    { kind: 'rain', nameZh: '怒火申訴書雨', voice: ['recuse', 'opaque'], damage: 13, hits: 5, hitGap: 0.2, durationSec: 3.6, weight: 2, hint: '申訴書從天而降！握拳可以減傷一半。' },
    { kind: 'dash', nameZh: '怒火衝撞', voice: ['question', 'angry'], damage: 70, durationSec: 4.0, weight: 1, hint: '首領蓄力衝刺！最後 1.35 秒握拳反彈！' },
    { kind: 'seal_break', nameZh: '評選規章破印試煉', voice: ['first', 'lower'], damage: 68, durationSec: 5.8, weight: 2, seals: ['water', 'water', 'thunder'], hint: '依序結出上方 3 印打斷！失敗將讓 BOSS 回盾回血！' },
    { kind: 'barrier', nameZh: '合乎規定・官腔護壁', voice: ['noreply', 'zaiba'], damage: 38, durationSec: 4.0, weight: 1, hint: '張開護盾！用【火+雷 超載】或低音聲浪擊碎！' },
  ],
  // 第二幕《典禮暴走》
  [
    { kind: 'attack', nameZh: '禮堂失控電弧', voice: ['cancel', 'angry'], damage: 54, durationSec: 3.5, weight: 3, hint: '快節奏突襲！保持護盾並抓準完美格擋！' },
    { kind: 'heavy', nameZh: '名單蒸發天雷（重擊）', voice: ['zaiba', 'cancel'], damage: 92, durationSec: 4.1, weight: 2, hint: '致命雷擊！最後 1.35 秒握拳【盾印】反彈！' },
    { kind: 'rain', nameZh: '漏頒名單落雷', voice: ['angry', 'first'], damage: 15, hits: 6, hitGap: 0.18, durationSec: 3.8, weight: 3, hint: '落雷要來了！握拳可以減傷一半。' },
    { kind: 'combo', nameZh: '麥克風爆音連擊', voice: ['unfinished', 'delay'], damage: 26, hits: 3, hitGap: 0.38, durationSec: 3.6, weight: 2, hint: '三連爆音！持續握拳格擋！' },
    { kind: 'lock', nameZh: '行政疏失・印記凍結', voice: ['absent', 'noreply'], damage: 20, lockSec: 5, durationSec: 3.6, weight: 2, hint: '首領要封住你的弱點印記！先準備其他屬性的組合！' },
    { kind: 'seal_break', nameZh: '行政疏失破印矩陣', voice: ['notice', 'opaque'], damage: 82, durationSec: 5.6, weight: 2, seals: ['fire', 'water', 'earth'], hint: '限時依序結出 3 印打斷，否則觸發全場暴走回盾！' },
    { kind: 'barrier', nameZh: '事後補寄公文護壁', voice: ['delay', 'zaiba'], damage: 48, durationSec: 3.8, weight: 1, hint: '以【火+雷 超載】快速擊穿厚重護盾！' },
  ],
  // 最終幕《真相撕裂者》
  [
    { kind: 'attack', nameZh: '熱心服務獎・一刀兩斷', voice: ['angry', 'cancel', 'lower'], damage: 64, durationSec: 3.3, weight: 2, hint: '極速撕裂！格擋並迅速回擊！' },
    { kind: 'heavy', nameZh: '校方欺我太甚（超重擊）', voice: ['zaiba'], damage: 112, durationSec: 4.0, weight: 2, hint: '滅團級重擊！務必在最後 1.35 秒握拳或聖泉鏡盾反彈！' },
    { kind: 'combo', nameZh: '撕裂獎狀四連斬', voice: ['teacher', 'first'], damage: 24, hits: 4, hitGap: 0.36, durationSec: 3.8, weight: 3, hint: '四連斬！持續握拳，抓準第一下完美反彈！' },
    { kind: 'dash', nameZh: '再拔一獎・衝鋒', voice: ['zaiba', 'question'], damage: 96, durationSec: 3.8, weight: 2, hint: '首領衝上前來！最後 1.35 秒握拳反彈！' },
    { kind: 'rain', nameZh: '碎紙風暴', voice: ['cancel', 'opaque'], damage: 13, hits: 7, hitGap: 0.16, durationSec: 3.8, weight: 2, hint: '漫天碎紙！握拳可以減傷一半。' },
    { kind: 'lock', nameZh: '迴避原則・封印', voice: ['recuse', 'notice'], damage: 24, lockSec: 6, durationSec: 3.4, weight: 2, hint: '首領要封住你的弱點印記 6 秒！改用其他屬性！' },
    { kind: 'seal_break', nameZh: '真相公開・四印審判', voice: ['opaque', 'notice', 'question'], damage: 98, durationSec: 6.4, weight: 2, seals: 'cycle4', hint: '終極 4 印破印試煉！依序比出四印才可令其破防！' },
    { kind: 'barrier', nameZh: '無記名迴避・相位重構', voice: ['recuse', 'noreply'], damage: 56, durationSec: 3.9, weight: 1, hint: '首領動態切換弱點並張開重盾，立刻調整三印屬性！' },
  ],
];

/** 依權重挑一招（排除上一招的類型，避免連續重複） */
export function pickBossMove(bossIndex: number, lastKind: BossIntentKind | null, rand = Math.random): BossMove {
  const pool = BOSS_MOVES[bossIndex] ?? BOSS_MOVES[0];
  const candidates = pool.filter((m) => m.kind !== lastKind);
  const total = candidates.reduce((s, m) => s + m.weight, 0);
  let r = rand() * total;
  for (const m of candidates) {
    r -= m.weight;
    if (r <= 0) return m;
  }
  return candidates[candidates.length - 1];
}
