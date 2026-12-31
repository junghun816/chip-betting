import { useEffect, useRef, useState } from 'react';
import { addChips, betweenHands, playerOf, voidHand } from './engine';
import { signed, tone, toNumber, won } from './format';
import type { TableProps } from './Table';

type Props = Pick<TableProps, 'game' | 'onChange' | 'onEnd' | 'onHome'> & { onClose: () => void };

export default function Menu({ game, onClose, onChange, onEnd, onHome }: Props) {
  const [sure, setSure] = useState(false);
  const [who, setWho] = useState<string | null>(null);
  const [amount, setAmount] = useState(0);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    if (!el.open) el.showModal();
  }, []);
  const free = betweenHands(game);

  return (
    <dialog ref={ref} className="sheet" onClose={onClose} aria-label="메뉴">
      <header className="bar">
        <h1>메뉴</h1>
        <button className="btn quiet small" onClick={onClose}>닫기</button>
      </header>

      <section>
        <h2>칩 추가</h2>
        {free ? (
          <>
            <div className="segments wrap">
              {game.players.map((p) => (
                <button key={p.id} aria-pressed={who === p.id} onClick={() => setWho(p.id)}>{p.name}</button>
              ))}
            </div>
            <div className="pair">
              <input aria-label="추가할 칩" inputMode="numeric" placeholder="추가할 칩" value={amount ? won(amount) : ''} onChange={(e) => setAmount(toNumber(e.target.value))} />
              <button
                className="btn small"
                disabled={!who || !amount}
                onClick={() => {
                  onChange(addChips(game, who!, amount));
                  onClose();
                }}
              >
                추가
              </button>
            </div>
          </>
        ) : (
          <p className="hint">판이 끝난 뒤에 추가할 수 있어요.</p>
        )}
      </section>

      <section>
        <h2>판 기록</h2>
        {game.records.length ? (
          <ol className="rows">
            {[...game.records].reverse().map((r) => (
              <li key={r.no}>
                <span><b>{r.no}번째 판</b><small>팟 {won(r.pot)}</small></span>
                <span className="wins">
                  {r.winners.map((id) => (
                    <span key={id}>{playerOf(game, id).name} <strong className={tone(r.delta[id])}>{signed(r.delta[id])}</strong></span>
                  ))}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="hint">아직 끝난 판이 없어요.</p>
        )}
      </section>

      <section className="stack">
        <button className="btn" onClick={onHome}>처음 화면으로<small>게임은 저장돼요</small></button>
        {sure ? (
          <>
            <p className="hint">{free ? '게임을 끝내고 결과를 볼까요?' : '진행 중인 판은 무효가 되고, 낸 칩은 돌려줘요.'}</p>
            <button className="btn danger" onClick={() => onEnd(voidHand(game))}>네, 끝낼게요</button>
          </>
        ) : (
          <button className="btn danger" onClick={() => setSure(true)}>게임 끝내기</button>
        )}
      </section>
    </dialog>
  );
}
