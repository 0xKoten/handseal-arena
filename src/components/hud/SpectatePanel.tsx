import type { RoomPlayer } from '../../types/game';

interface SpectatePanelProps {
  players: RoomPlayer[];
  selfId: string | null;
}

/** 多人連線中倒下：觀戰提示 + 隊友血量（撐過這一幕就能一起回來） */
export function SpectatePanel({ players, selfId }: SpectatePanelProps) {
  const mates = players.filter((p) => p.id !== selfId);
  const alive = mates.filter((p) => !p.down && p.hp > 0).length;
  return (
    <section className="ut-box spectate" role="status" aria-live="polite">
      <p className="spectate-title">* 你倒下了……</p>
      <p className="spectate-sub">
        * 觀戰中：還有 {alive} 位隊友在奮戰。撐過這一幕就能一起回來！
      </p>
      <ul className="spectate-mates">
        {mates.map((p) => {
          const down = p.down || p.hp <= 0;
          const pct = Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100));
          return (
            <li key={p.id} className={down ? 'down' : ''}>
              <span className="spectate-name" style={{ color: p.color }}>
                {p.name}
              </span>
              <span className="spectate-bar">
                <i style={{ width: `${down ? 0 : pct}%` }} />
              </span>
              <span className="spectate-hp">{down ? '倒下' : `${Math.round(p.hp)}/${p.maxHp}`}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
