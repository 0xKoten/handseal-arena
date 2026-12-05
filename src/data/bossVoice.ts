/**
 * 首領語音：出招時播放、並在台詞泡泡顯示同一句話。
 * offset / duration 以秒為單位（同一個音檔可以切出好幾句）。
 */
export interface VoiceLine {
  url: string;
  offset?: number;
  duration: number;
  /** 泡泡裡顯示的字（要跟語音內容一致） */
  text: string;
  rate?: number;
  volume?: number;
}

// 新聞報導裡當事學生親口說的話（東森、華視；見 public/audio/boss/CREDITS.txt）
const V = (file: string, duration: number, text: string): VoiceLine => ({ url: `./audio/boss/${file}.aac`, duration, text, volume: 0.95 });

export const BOSS_VOICE: Record<string, VoiceLine> = {
  zaiba: { url: './audio/award_audio.aac', offset: 2.5, duration: 1.32, rate: 1.05, volume: 0.9, text: '再拔一獎！' },
  angry: V('voice-angry', 1.62, '那我當下非常憤怒！'),
  cancel: V('voice-cancel', 1.72, '我的獎項被取消了！'),
  question: V('voice-question', 2.02, '立刻對校長提出質疑！'),
  teacher: V('voice-teacher', 2.65, '學生的指導老師可以參與投票？'),
  recuse: V('voice-recuse', 2.1, '這個有沒有不符合迴避原則？'),
  absent: V('voice-absent', 1.16, '承辦人員不在……'),
  unfinished: V('voice-unfinished', 1.14, '或是沒有調查完成……'),
  // 以下節錄自華視新聞報導（同一位當事學生）
  delay: V('voice-delay', 1.59, '拖延了三個月！'),
  noreply: V('voice-noreply', 2.1, '都不願意給我一個正式的回覆！'),
  lower: V('voice-lower', 2.33, '我的平均分數會比其他人低？'),
  first: V('voice-first', 3.01, '我在技能類的第一階段，是推薦為第一名！'),
  notice: V('voice-notice', 2.94, '可以給我開一個正式的申訴調查通知嗎？'),
  opaque: V('voice-opaque', 2.64, '申訴的過程有點不太透明。'),
};

/** 從一招的語音池挑一句（盡量不跟上一句重複） */
export function pickVoice(pool: string | string[] | undefined, last: string | null, rand = Math.random): string | undefined {
  if (!pool) return undefined;
  if (typeof pool === 'string') return pool;
  if (pool.length === 0) return undefined;
  const options = pool.length > 1 && last ? pool.filter((id) => id !== last) : pool;
  return options[Math.floor(rand() * options.length) % options.length];
}
