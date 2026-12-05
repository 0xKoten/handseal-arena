import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { CINE_TIMING, getVictoryStory, speakerName } from '../../data/victoryStory';
import { utSfx } from '../../audio/utSfx';
import { CertificateAssembly } from './CertificateAssembly';

export type CinematicShot = 'none' | 'closeup';

type Stage = 'impact' | 'fadeOut' | 'black' | 'fadeIn' | 'dialog';

const SILENT = /[\s*＊・·、，。！？「」《》（）…—\-.,!?]/;

interface VictoryCinematicProps {
  bossIndex: number;
  playerName: string;
  reduceMotion: boolean;
  /** 告訴 Arena3D 何時切到「首領跪姿 + 特寫鏡頭」 */
  shotRef: MutableRefObject<CinematicShot>;
  onDone: () => void;
}

/**
 * 獲勝轉場：命中特效 → 階梯黑屏 → 首領單膝跪地、手按胸口的特寫 → Undertale 對話框逐句劇情。
 * Z / 空白 / Enter / 點擊：打字中→立即顯示整句；已顯示→下一句。Esc：跳過。
 */
export function VictoryCinematic({ bossIndex, playerName, reduceMotion, shotRef, onDone }: VictoryCinematicProps) {
  const [stage, setStage] = useState<Stage>('impact');
  const [lineIdx, setLineIdx] = useState(0);
  const [shown, setShown] = useState(0);
  const lines = getVictoryStory(bossIndex);
  const line = lines[Math.min(lineIdx, lines.length - 1)];
  const doneRef = useRef(false);

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    shotRef.current = 'none';
    onDone();
  }, [onDone, shotRef]);

  // 黑屏時間軸（減少動態時壓縮）
  useEffect(() => {
    const k = reduceMotion ? 0.35 : 1;
    const timers = [
      window.setTimeout(() => setStage('fadeOut'), CINE_TIMING.fadeOutAt * k),
      window.setTimeout(() => {
        setStage('black');
        shotRef.current = 'closeup';
      }, CINE_TIMING.blackAt * k),
      window.setTimeout(() => setStage('fadeIn'), CINE_TIMING.fadeInAt * k),
      window.setTimeout(() => setStage('dialog'), CINE_TIMING.dialogAt * k),
    ];
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [reduceMotion, shotRef]);

  // 卸載時一律還原鏡頭
  useEffect(
    () => () => {
      shotRef.current = 'none';
    },
    [shotRef]
  );

  // 逐字打出目前這句
  useEffect(() => {
    if (stage !== 'dialog') return;
    setShown(0);
    let i = 0;
    const voice = line.speaker === 'boss' ? 'txtBoss' : 'txt';
    const id = window.setInterval(() => {
      i += 1;
      setShown(i);
      const ch = line.text[i - 1];
      if (ch && !SILENT.test(ch)) utSfx.blip(voice);
      if (i >= line.text.length) window.clearInterval(id);
    }, reduceMotion ? 12 : 42);
    return () => window.clearInterval(id);
  }, [stage, lineIdx, line, reduceMotion]);

  const typed = shown >= line.text.length;

  const advance = useCallback(() => {
    if (stage !== 'dialog') return;
    if (!typed) {
      setShown(line.text.length);
      return;
    }
    if (lineIdx >= lines.length - 1) finish();
    else setLineIdx((i) => i + 1);
  }, [stage, typed, line, lineIdx, lines.length, finish]);

  // 打完一句後自動前進
  useEffect(() => {
    if (stage !== 'dialog' || !typed) return;
    const id = window.setTimeout(advance, line.speaker === 'narr' ? 2300 : 2700);
    return () => window.clearTimeout(id);
  }, [stage, typed, advance, line.speaker]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finish();
      } else if (e.key === ' ' || e.key === 'Enter' || e.key === 'z' || e.key === 'Z') {
        e.preventDefault();
        advance();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [advance, finish]);

  const name = speakerName(line, bossIndex, playerName);
  const showBars = stage === 'fadeIn' || stage === 'dialog';
  const certFrom = lines.findIndex((l) => l.cue === 'certificate');
  const showCert = stage === 'dialog' && certFrom >= 0 && lineIdx >= certFrom;

  return (
    <div className={`cine stage-${stage}`} role="dialog" aria-label="勝利劇情" onClick={advance}>
      {showBars && (
        <>
          <div className="cine-bar top" />
          <div className="cine-bar bottom" />
        </>
      )}
      <div className="cine-black" />
      {stage === 'black' && <p className="cine-black-text">* 四周突然安靜了下來。</p>}

      {showCert && <CertificateAssembly playerName={playerName} reduceMotion={reduceMotion} />}

      {stage === 'dialog' && (
        <div className={`ut-box cine-dialog speaker-${line.speaker}`}>
          {name && <span className="cine-speaker">{name}</span>}
          <p className="cine-line">{line.text.slice(0, shown)}</p>
          <span className="cine-meta">
            {lineIdx + 1}/{lines.length}
            <i className={typed ? 'is-ready' : ''}>▼</i>
          </span>
        </div>
      )}

      {stage !== 'impact' && (
        <button
          type="button"
          className="hud-btn sm cine-skip"
          onClick={(e) => {
            e.stopPropagation();
            finish();
          }}
        >
          跳過 ▶▶ <kbd>Esc</kbd>
        </button>
      )}
    </div>
  );
}
