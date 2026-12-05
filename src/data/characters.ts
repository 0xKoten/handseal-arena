/**
 * 可選擇的法師：三位都是同一套 19 骨人形骨架，各有一段招牌舞步。
 * 施法時播放舞步中最有力的一小段，奧義時跳完整段。
 */

export type CharacterId = 'headspin' | 'qinghai' | 'kemusan';

export interface MageCharacter {
  id: CharacterId;
  nameZh: string;
  titleZh: string;
  url: string;
  clip: string;
  /** 介面主色 */
  color: string;
  descZh: string;
  /** 在地圖上遇到其他法師時，對方會說的話（含玩法提示） */
  npcLines: string[];
  /** 施法時播放的舞步片段（秒）與速度 */
  cast: { start: number; end: number; speed: number };
  /** 奧義時完整跳一遍的速度 */
  ultSpeed: number;
}

export const CHARACTERS: MageCharacter[] = [
  {
    id: 'headspin',
    nameZh: '頭轉法師',
    titleZh: '地板旋風',
    url: './models/headspin.glb',
    clip: 'BreakdanceHeadspin',
    color: '#3fb2ff',
    descZh: '以頭為軸、以身為陣。每結成一次法印，就來一記地板頭轉。',
    npcLines: [
      '* 我在練新的頭轉。結印的時候轉一圈，氣勢就出來了！',
      '* 對了，首領「重擊」前握拳，可以完美格擋，還會反彈傷害喔。',
    ],
    cast: { start: 0.36, end: 1.15, speed: 1.5 },
    ultSpeed: 1.25,
  },
  {
    id: 'qinghai',
    nameZh: '青海搖法師',
    titleZh: '甩胯咒術師',
    url: './models/qinghai.glb',
    clip: 'QinghaiYaoDance',
    color: '#ffe11a',
    descZh: '高肘架框、左右甩胯，以「大鵬展翅」把法印推向敵人。',
    npcLines: [
      '* 青海搖的精髓在胯。結印也一樣——左右甩開，魔法就出來了！',
      '* 小提示：結滿三印之後，雙手往兩側「划開」才會施法。',
    ],
    cast: { start: 2.27, end: 3.06, speed: 1.35 },
    ultSpeed: 1.15,
  },
  {
    id: 'kemusan',
    nameZh: '科目三法師',
    titleZh: '歪腳滑步者',
    url: './models/kemusan.glb',
    clip: 'KemusanDance',
    color: '#ff6a1f',
    descZh: '招牌歪腳滑步，舉臂斜指的那一刻，結印之力全數釋放。',
    npcLines: [
      '* 科目三的歪腳滑步……可以閃過首領的攻擊。應該啦。',
      '* 首領進行「破印儀式」時，照順序結出它頭上的法印就能打斷它。',
    ],
    cast: { start: 2.95, end: 3.68, speed: 1.3 },
    ultSpeed: 1.2,
  },
];

const STORAGE_KEY = 'handseal-character';

export function getCharacter(id: string | null | undefined): MageCharacter {
  return CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0];
}

export function isCharacterId(id: unknown): id is CharacterId {
  return typeof id === 'string' && CHARACTERS.some((c) => c.id === id);
}

export function loadSavedCharacter(): CharacterId {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (isCharacterId(v)) return v;
  } catch {
    // ignore
  }
  return 'headspin';
}

export function saveCharacter(id: CharacterId) {
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // ignore
  }
}
