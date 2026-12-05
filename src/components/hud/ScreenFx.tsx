import { useEffect, useRef, useState } from 'react';
import type { BattleSnapshot } from '../../types/game';

/**
 * 全螢幕邊緣回饋：受擊紅閃、完美格擋翠閃、奧義白閃、低血量脈動暈影。
 * 受擊閃光以 CSS 延遲 0.3s，與首領投射物抵達的時間點對齊。
 */
export function ScreenFx({ battle }: { battle: BattleSnapshot }) {
  const prev = useRef({
    hp: battle.playerHp,
    parries: battle.perfectParries,
    ult: battle.ultGauge,
    spells: battle.spellsCast,
  });
  const [hitKey, setHitKey] = useState(0);
  const [parryKey, setParryKey] = useState(0);
  const [ultKey, setUltKey] = useState(0);

  useEffect(() => {
    const p = prev.current;
    if (battle.phase === 'fighting' && battle.playerHp < p.hp) setHitKey((k) => k + 1);
    if (battle.perfectParries > p.parries) setParryKey((k) => k + 1);
    if (p.ult >= 100 && battle.ultGauge < 100 && battle.spellsCast > p.spells) setUltKey((k) => k + 1);
    prev.current = {
      hp: battle.playerHp,
      parries: battle.perfectParries,
      ult: battle.ultGauge,
      spells: battle.spellsCast,
    };
  }, [battle.playerHp, battle.perfectParries, battle.ultGauge, battle.spellsCast, battle.phase]);

  const lowHp =
    battle.phase === 'fighting' && battle.playerHp > 0 && battle.playerHp / Math.max(1, battle.playerMaxHp) <= 0.35;

  return (
    <div className="screen-fx" aria-hidden="true">
      {lowHp && <div className="fx-lowhp" />}
      {hitKey > 0 && <div key={`hit-${hitKey}`} className="fx-flash fx-hit" />}
      {parryKey > 0 && <div key={`parry-${parryKey}`} className="fx-flash fx-parry" />}
      {ultKey > 0 && <div key={`ult-${ultKey}`} className="fx-flash fx-ult" />}
    </div>
  );
}
