import { BOSSES } from './grimoire';

/**
 * 擊敗首領後的黑屏轉場劇情：首領單膝跪地、右手按胸口，說出憤怒底下真正想說的話。
 * 三幕各一段，最終幕收在和解。
 */

/** 轉場時間軸（毫秒，從首領被擊敗那一刻起算）— Arena3D 與 React 疊層共用 */
export const CINE_TIMING = {
  /** 先讓最後一擊的命中特效播完 */
  fadeOutAt: 650,
  /** 全黑：此時 3D 場景把首領擺成跪姿、鏡頭切特寫 */
  blackAt: 1450,
  fadeInAt: 2350,
  dialogAt: 3150,
} as const;

export type StorySpeaker = 'narr' | 'boss' | 'player';

export interface StoryLine {
  speaker: StorySpeaker;
  text: string;
  /** 'certificate'：從這句起，碎片飛回拼成「勇氣獎」獎狀並留在畫面上 */
  cue?: 'certificate';
}

const N = (text: string, cue?: StoryLine['cue']): StoryLine => ({ speaker: 'narr', text: `* ${text}`, cue });
const B = (text: string): StoryLine => ({ speaker: 'boss', text });
const P = (text: string): StoryLine => ({ speaker: 'player', text });

const STORIES: StoryLine[][] = [
  // 第一幕《評選黑箱 · 無記名迷霧》
  [
    N('熊熊怒火，一點一點熄滅了。'),
    N('失格怒炎單膝跪下，右手按在胸口。'),
    B('……初選第一、績優保送。我一直以為，努力會被看見。'),
    B('結果三個月，只換來一句「合乎規定」。'),
    P('規定可以被攤開來檢視。你要的不是獎——是一個說明。'),
    B('……對。我要的，只是一個交代。'),
    N('你從灰燼裡撿起了失蹤的評選會議紀錄。'),
    N('遠方的大禮堂，傳來畢業典禮的音樂。'),
  ],
  // 第二幕《典禮漏頒 · 行政疏失之雷》
  [
    N('雷聲停了。禮堂的燈，一盞一盞亮了回來。'),
    N('典禮暴走跪在舞台邊，手緊緊按著胸口。'),
    B('全場都在看……名單上，明明有我的名字。'),
    B('一句「行政疏失」，就能把三年的努力漏掉嗎？'),
    P('疏失可以補救。但你的委屈，不該被當成雜音。'),
    B('……謝謝你，願意聽我說完。'),
    N('校方承認了疏失，緊急補發了名單。'),
    N('但頒獎台上，還有最後一張獎狀在等著。'),
  ],
  // 最終幕《台上怒撕 · 校方欺我太甚！》
  [
    N('漫天的獎狀碎片，緩緩落下。'),
    N('真相撕裂者跪在頒獎台前，右手按在胸口。'),
    B('我撕掉的不是獎狀……是我忍了三個月的委屈。'),
    B('我只是想要有人告訴我：我值得。'),
    P('你值得。不是因為獎狀，是因為你從來沒有放棄追問。'),
    N('碎片在你們之間化作金光，拼回了一張全新的獎狀。', 'certificate'),
    N('上面寫著——「勇氣獎：敢於追問真相的人」。'),
    B('……再拔一獎？不。這一次——我收下了。'),
    N('評選程序終於公開透明。畢典風暴，平息了。'),
  ],
];

export function getVictoryStory(bossIndex: number): StoryLine[] {
  return STORIES[bossIndex] ?? STORIES[STORIES.length - 1];
}

/** 對話框上的說話者名稱：首領用短名（「初選第一・失格怒炎」→「失格怒炎」） */
export function speakerName(line: StoryLine, bossIndex: number, playerName: string): string {
  if (line.speaker === 'narr') return '';
  if (line.speaker === 'player') return playerName || '結印法師';
  const full = (BOSSES[bossIndex] || BOSSES[0]).nameZh;
  return full.split(/[・·]/).pop()?.trim() || full;
}
