import { BOSSES } from '../../data/grimoire';
import { HeartIcon } from '../../ui/pixelArt';
import { downloadCertificate } from '../../ui/certificate';
import { useTypewriter } from '../../ui/useTypewriter';
import { splitChapter } from './BossBar';
import type { BattleSnapshot } from '../../types/game';

interface MenuOption {
  label: string;
  onSelect: (anchor: HTMLElement) => void;
  disabled?: boolean;
}

/** Undertale 選單：滑過 / 鍵盤聚焦時出現紅心游標，預設停在第一項 */
function UtMenu({ options }: { options: MenuOption[] }) {
  return (
    <div className="ut-menu" role="group">
      {options.map((o, i) => (
        <button
          key={o.label}
          type="button"
          className="ut-menu-item"
          disabled={o.disabled}
          onClick={(e) => o.onSelect(e.currentTarget)}
          {...(i === 0 ? { 'data-default-focus': '' } : {})}
        >
          <span className="ut-menu-heart" aria-hidden="true">
            <HeartIcon size={16} />
          </span>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Typed({
  text,
  instant,
  className,
  voice = 'txt',
}: {
  text: string;
  instant: boolean;
  className?: string;
  voice?: 'txt' | 'txtBoss';
}) {
  const shown = useTypewriter(text, instant, 26, voice);
  return <p className={className}>{shown}</p>;
}

interface PhaseProps {
  battle: BattleSnapshot;
  camActive: boolean;
  camLoading: boolean;
  micActive: boolean;
  isGuest: boolean;
  reduceMotion: boolean;
  onStart: () => void;
  onStartSimCam?: () => void;
  onNext: () => void;
  onRetry: () => void;
  onRestartAll: () => void;
  onOpenGrimoire: (anchor: HTMLElement) => void;
  playerName?: string;
  /** 冒險模式：離開戰鬥回到地圖；自由模式：回主畫面 */
  adventure?: boolean;
  onLeave?: () => void;
}

const WAIT_LABEL = '等待房主……';

function statsLine(b: BattleSnapshot) {
  return `* 分數 ${b.score.toLocaleString()}　總傷害 ${b.totalDamage.toLocaleString()}　最高連擊 ${b.maxCombo}　完美格擋 ${b.perfectParries}`;
}

/**
 * 準備 / 突破 / 全破：直接顯示在底部戰鬥框裡（Undertale 的文字都在那個框），
 * 不擋住畫面中央的首領。
 */
export function PhasePanel({
  battle,
  camActive,
  camLoading,
  micActive,
  isGuest,
  reduceMotion,
  onStart,
  onStartSimCam,
  onNext,
  onRestartAll,
  onOpenGrimoire,
  playerName = '',
  adventure = false,
  onLeave,
}: PhaseProps) {
  const leave: MenuOption[] = onLeave ? [{ label: adventure ? '返回地圖' : '返回主畫面', onSelect: onLeave }] : [];
  const boss = BOSSES[battle.bossIndex] || BOSSES[0];
  const [act, title] = splitChapter(boss.chapterZh);

  if (battle.phase === 'ready') {
    const sensorsReady = camActive && micActive;
    return (
      <div className="phase-panel" aria-labelledby="phase-title">
        <h1 id="phase-title" className="phase-title">
          * {act}《{title}》
        </h1>
        <Typed key={`ready-${battle.bossIndex}`} text={`* ${boss.storyPremise}`} instant={reduceMotion} className="phase-story" />
        <p className="phase-sensors">
          <span className={camActive ? 'ok' : ''}>鏡頭 {camLoading ? '……' : camActive ? '✓' : '✗'}</span>
          <span className={micActive ? 'ok' : ''}>麥克風 {micActive ? '✓' : '✗'}</span>
          <span className="phase-tip">結滿 3 印 → 雙手往兩側划開 → 重擊時握拳</span>
        </p>
        <UtMenu
          options={[
            {
              label: isGuest ? WAIT_LABEL : sensorsReady ? '開始戰鬥' : '開啟鏡頭與麥克風・開戰',
              onSelect: onStart,
              disabled: isGuest,
            },
            ...(!camActive && !isGuest && onStartSimCam
              ? [{ label: '模擬鏡頭・開戰（免實體鏡頭）', onSelect: onStartSimCam }]
              : []),
            { label: '手勢魔導書', onSelect: onOpenGrimoire },
            ...leave,
          ]}
        />
      </div>
    );
  }

  if (battle.phase === 'stage_clear') {
    return (
      <div className="phase-panel" aria-labelledby="phase-title">
        <h1 id="phase-title" className="phase-title">
          * {boss.nameZh} 被鎮壓了。
        </h1>
        <Typed key={`clear-${battle.bossIndex}`} text={`* ${boss.clearEpilogue}`} instant={reduceMotion} className="phase-story" />
        <p className="phase-stats">{statsLine(battle)}</p>
        <UtMenu
          options={
            adventure ? leave : [{ label: isGuest ? WAIT_LABEL : '前往下一幕', onSelect: onNext, disabled: isGuest }, ...leave]
          }
        />
      </div>
    );
  }

  if (battle.phase === 'victory') {
    return (
      <div className="phase-panel" aria-labelledby="phase-title">
        <h1 id="phase-title" className="phase-title">
          * 你贏了！
        </h1>
        <Typed
          key="victory"
          text={`* 獲得 ${battle.score.toLocaleString()} 分、1 張獎狀（勇氣獎）。真相大白，畢典風暴平息了。`}
          instant={reduceMotion}
          className="phase-story"
        />
        <p className="phase-stats">{statsLine(battle)}</p>
        <UtMenu
          options={[
            ...(adventure ? [] : [{ label: isGuest ? WAIT_LABEL : '從第一幕再戰', onSelect: onRestartAll, disabled: isGuest }]),
            { label: '保存獎狀 PNG', onSelect: () => void downloadCertificate(playerName) },
            ...leave,
          ]}
        />
      </div>
    );
  }

  return null;
}

/** 落敗：全黑 GAME OVER 畫面 */
export function GameOverScreen({ battle, isGuest, reduceMotion, onRetry, onOpenGrimoire, adventure = false, onLeave }: PhaseProps) {
  if (battle.phase !== 'defeat') return null;
  return (
    <div className="phase-gameover" role="dialog" aria-labelledby="gameover-title">
      <h1 id="gameover-title" className="gameover-title">
        GAME
        <br />
        OVER
      </h1>
      <section className="ut-box gameover-box">
        <Typed
          key="defeat"
          text={'* 你不能放棄……\n* 法師！保持你的決心！'}
          instant={reduceMotion}
          className="phase-story is-multiline"
          voice="txtBoss"
        />
        <p className="phase-stats">{statsLine(battle)}</p>
        <UtMenu
          options={[
            { label: isGuest ? WAIT_LABEL : '重新挑戰本幕', onSelect: onRetry, disabled: isGuest },
            { label: '複習手勢', onSelect: onOpenGrimoire },
            ...(onLeave ? [{ label: adventure ? '返回地圖' : '返回主畫面', onSelect: onLeave }] : []),
          ]}
        />
      </section>
    </div>
  );
}
