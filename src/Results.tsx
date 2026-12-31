import type { Game } from './engine';
import { signed, tone, won } from './format';

type Props = { game: Game; onResume: () => void; onHome: () => void; onNew: () => void };

export default function Results({ game, onResume, onHome, onNew }: Props) {
  const rows = game.players.map((p) => ({ ...p, net: p.chips - p.bought })).sort((a, b) => b.net - a.net);
  return (
    <main className="page">
      <h1>최종 결과</h1>
      <p className="lead">{game.records.length}판을 했어요.</p>
      <ol className="rows">
        {rows.map((p) => (
          <li key={p.id}>
            <span>
              <b>{p.name}</b>
              <small>받은 칩 {won(p.bought)} → 남은 칩 {won(p.chips)}</small>
            </span>
            <strong className={tone(p.net)}>{signed(p.net)}</strong>
          </li>
        ))}
      </ol>
      <div className="stack">
        <button className="btn primary" onClick={onNew}>새 게임</button>
        <button className="btn" onClick={onResume}>게임으로 돌아가기</button>
        <button className="btn quiet" onClick={onHome}>처음으로</button>
      </div>
    </main>
  );
}
