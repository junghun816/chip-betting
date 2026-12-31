import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import {
  act, canPlay, computePots, goShowdown, moveSeats, nextRound, optionsFor, orderAfter, pickFirst, playerOf, potTotal, settle,
  startHand, type Action, type FirstMethod, type Game, type Options, type QuickKey,
} from './engine';
import { signed, tone, won } from './format';
import Menu from './Menu';
import { angleAt, seatPositions, seatsFit, turnTo } from './seats';

const QUICK_NAMES: Record<QuickKey, string> = { min: '삥', double: '따당', quarter: '쿼터', half: '하프', full: '풀' };
const HOLD_MS = 250;
const TURN_MS = 400;

export type TableProps = {
  game: Game;
  canUndo: boolean;
  onChange: (g: Game) => void;
  onMove: (g: Game) => void;
  onUndo: () => void;
  onEnd: (g: Game) => void;
  onHome: () => void;
};

/** 화면에서만 쓰는 선택 상태. 게임이 바뀌면 처음부터 다시 고른다. */
type Ui = {
  version: number;
  picking: boolean;
  method: FirstMethod;
  first: string | null;
  lead: string | null;
  winners: string[][];
  marked: string[];
};

function fresh(g: Game): Ui {
  const h = g.hand;
  // 지금 보스가 다이했거나 올인이면 배팅할 수 있는 다음 사람
  const lead = h ? [h.roundFirstId, ...orderAfter(g, h.roundFirstId)].find((id) => h.states[id]?.status === 'active') : null;
  return {
    version: g.version,
    picking: !h,
    method: g.firstMethod,
    first: pickFirst(g, g.firstMethod),
    lead: lead ?? null,
    winners: [],
    marked: [],
  };
}

function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current!;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** 게임 중에는 화면이 꺼지지 않게 한다. 지원하지 않으면 조용히 넘어간다. */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let gone = false;
    const ask = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        lock = await navigator.wakeLock?.request('screen');
        if (gone) lock?.release();
      } catch {
        // 배터리 절약 모드 등에서는 거절될 수 있다.
      }
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', ask);
      lock?.release();
    };
  }, []);
}

export default function Table({ game, canUndo, onChange, onMove, onUndo, onEnd, onHome }: TableProps) {
  useWakeLock();
  const [ref, size] = useSize();
  const [menu, setMenu] = useState(false);
  const [ui, setUi] = useState(() => fresh(game));
  if (ui.version !== game.version) setUi(fresh(game));

  const h = game.hand;
  const picking = ui.picking;
  const phase = picking || !h ? 'pick' : h.phase;
  const o = optionsFor(game);
  const pots = h && phase === 'showdown' ? computePots(h).pots : [];
  // 혼자만 가져갈 수 있는 팟은 물어보지 않는다.
  const potIndex = pots.findIndex((p, i) => i >= ui.winners.length && p.eligible.length > 1);

  // 배팅판은 차례인 사람 쪽으로 돈다. 볼 사람이 정해지지 않았으면 그대로 둔다.
  const facing = phase === 'betting' ? h!.turnPlayerId : phase === 'pick' ? ui.first : phase === 'roundEnd' ? ui.lead : null;
  const [angle, setAngle] = useState(0);
  const target = facing ? turnTo(angle, playerOf(game, facing).seatAngle) : angle;
  if (Math.abs(target - angle) > 0.01) setAngle(target);

  // 도는 동안의 터치는 앞사람 것이므로 무시한다.
  const [settledVersion, setSettledVersion] = useState(game.version);
  const locked = settledVersion !== game.version;
  useEffect(() => {
    const t = setTimeout(() => setSettledVersion(game.version), TURN_MS + 50);
    return () => clearTimeout(t);
  }, [game.version]);

  const selectable = (id: string) => {
    if (phase === 'pick') return playerOf(game, id).chips > 0;
    if (phase === 'roundEnd') return h!.states[id]?.status === 'active';
    return potIndex >= 0 && pots[potIndex].eligible.includes(id);
  };
  const selected = (id: string) =>
    phase === 'pick' ? ui.first === id : phase === 'roundEnd' ? ui.lead === id : ui.marked.includes(id);
  const tapSeat = (id: string) => {
    if (locked) return;
    if (phase === 'pick') setUi({ ...ui, first: id, method: 'manual' });
    else if (phase === 'roundEnd') setUi({ ...ui, lead: id });
    else setUi({ ...ui, marked: ui.marked.includes(id) ? ui.marked.filter((x) => x !== id) : [...ui.marked, id] });
  };

  // 이름표를 꾹 누르면 들고, 끌면 가장자리를 따라 움직인다.
  const [drag, setDrag] = useState<{ id: string; angle: number } | null>(null);
  const [toast, setToast] = useState('');
  const press = useRef({ timer: 0, x: 0, y: 0, tap: false });
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2500);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => () => clearTimeout(press.current.timer), []);

  const withDrag = (d: typeof drag) => game.players.map((p) => (p.id === d?.id ? d.angle : p.seatAngle));
  const holdSeat = (id: string, e: PointerEvent<HTMLButtonElement>) => {
    if (!e.isPrimary || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    clearTimeout(press.current.timer);
    const timer = window.setTimeout(() => {
      press.current.tap = false;
      navigator.vibrate?.(15);
      setDrag({ id, angle: playerOf(game, id).seatAngle });
    }, HOLD_MS);
    press.current = { timer, x: e.clientX, y: e.clientY, tap: true };
  };
  const dragSeat = (id: string, e: PointerEvent) => {
    const s = press.current;
    if (drag) {
      const box = ref.current!.getBoundingClientRect();
      setDrag({ id, angle: angleAt(e.clientX - box.left - box.width / 2, e.clientY - box.top - box.height / 2) });
    } else if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > 12) {
      clearTimeout(s.timer);
      s.tap = false;
    }
  };
  const dropSeat = (commit: boolean) => {
    clearTimeout(press.current.timer);
    if (!drag) return;
    setDrag(null);
    if (!commit || drag.angle === playerOf(game, drag.id).seatAngle) return;
    if (!seatsFit(withDrag(drag), size.w, size.h)) return setToast('이쪽은 자리가 꽉 찼어요.');
    try {
      // 보이는 위치 그대로 저장해야 보이는 순서와 배팅 순서가 같다.
      const shown = seatPositions(withDrag(drag), size.w, size.h);
      onMove(moveSeats(game, shown.map((p) => angleAt(p.x, p.y))));
    } catch (err) {
      setToast((err as Error).message);
    }
  };

  const confirmWinners = () => {
    const winners = pots.slice(0, potIndex).map((p, i) => ui.winners[i] ?? p.eligible);
    winners.push(ui.marked);
    if (pots.some((p, i) => i > potIndex && p.eligible.length > 1)) setUi({ ...ui, winners, marked: [] });
    else onChange(settle(game, pots.map((p, i) => winners[i] ?? p.eligible)));
  };

  const last = game.records.at(-1);
  const result = h && last?.no === h.no ? last : null;
  const nameOf = (id: string) => playerOf(game, id).name;

  const panel = (): ReactNode => {
    if (phase === 'betting' && o) return <BetPanel key={game.version} game={game} o={o} onAct={(a) => onChange(act(game, a))} />;

    if (phase === 'roundEnd') {
      return (
        <Panel title={`${h!.round}라운드 끝`} info={<>팟 <b>{won(potTotal(h!))}</b></>}>
          <p>다음 보스는 <b>{nameOf(ui.lead!)}</b><br />바뀌었으면 자리를 누르세요</p>
          <div className="row"><button className="key main" onClick={() => onChange(nextRound(game, ui.lead!))}>다음 라운드</button></div>
          <div className="row two one"><button className="key" onClick={() => onChange(goShowdown(game))}>승부 보기</button></div>
        </Panel>
      );
    }

    if (phase === 'showdown') {
      const label = pots.length === 1 ? '팟' : potIndex === 0 ? '메인팟' : `사이드팟 ${potIndex}`;
      const more = ui.marked.length - 1;
      return (
        <Panel title="누가 이겼나요?" info={<>{label} <b>{won(pots[potIndex].amount)}</b></>}>
          <p>이긴 사람의 자리를 누르세요<br />비겼으면 여러 명을 누르세요</p>
          <div className="row">
            <button className="key main" disabled={more < 0} onClick={confirmWinners}>
              {more < 0 ? '승자 선택' : `${nameOf(ui.marked[0])}${more ? ` 외 ${more}명` : ''} 승리`}
            </button>
          </div>
        </Panel>
      );
    }

    if (phase === 'settled') {
      return (
        <Panel title={result ? `${h!.no}번째 판 결과` : '무효로 한 판'} info={result && <>팟 <b>{won(result.pot)}</b></>}>
          {result ? (
            <p className="result">
              {result.winners.slice(0, 3).map((id) => <span key={id}><b>{nameOf(id)}</b> {signed(result.delta[id])}</span>)}
            </p>
          ) : (
            <p>낸 칩은 모두 돌려줬어요</p>
          )}
          <div className="row"><button className="key main" onClick={() => setUi({ ...ui, picking: true })}>다음 판</button></div>
        </Panel>
      );
    }

    if (canPlay(game).length < 2) {
      return (
        <Panel title="혼자 남았어요">
          <p>메뉴에서 칩을 추가하거나<br />게임을 끝내세요</p>
          <div className="row"><button className="key main" onClick={() => setMenu(true)}>메뉴 열기</button></div>
        </Panel>
      );
    }
    const choose = (method: FirstMethod, label: string) => {
      const usable = method === 'random' || pickFirst(game, method) !== null;
      return (
        <button className="key" aria-pressed={ui.method === method && !!ui.first} disabled={!usable} onClick={() => setUi({ ...ui, method, first: pickFirst(game, method) })}>
          {label}
        </button>
      );
    };
    return (
      <Panel title="선 정하기" info={ui.first ? <>선 <b>{nameOf(ui.first)}</b></> : '선이 될 자리를 누르세요'}>
        <div className="row three">
          {choose('winner', '이긴 사람')}
          {choose('next', '다음 사람')}
          {choose('random', '무작위')}
        </div>
        <div className="row">
          <button className="key main" disabled={!ui.first} onClick={() => onChange(startHand(game, ui.first!, ui.method))}>
            {(h?.no ?? 0) + 1}번째 판 시작
          </button>
        </div>
        <p>누르면 선, 꾹 눌러 끌면 자리 이동</p>
      </Panel>
    );
  };

  const d = Math.max(200, Math.min(size.w, size.h, 560) - 104);
  const seats = seatPositions(withDrag(drag), size.w, size.h);

  return (
    <main className="table">
      <div className="felt" ref={ref}>
        {size.w > 0 && (
          <>
            {game.players.map((p, i) => {
              const s = phase === 'pick' ? undefined : h?.states[p.id];
              const live = phase !== 'settled';
              const out = phase === 'pick' ? p.chips === 0 : !s || (live && s.status === 'folded');
              const boss = phase === 'pick' ? null : phase === 'betting' ? h!.roundFirstId : h!.firstPlayerId;
              const delta = phase === 'settled' ? result?.delta[p.id] : 0;
              const can = selectable(p.id);
              const cls = ['seat', phase === 'betting' && h!.turnPlayerId === p.id && 'turn', out && 'out', can && 'can', selected(p.id) && 'on', drag?.id === p.id && 'drag'];
              return (
                <button
                  key={p.id}
                  className={cls.filter(Boolean).join(' ')}
                  aria-disabled={!can}
                  aria-pressed={can ? selected(p.id) : undefined}
                  onPointerDown={(e) => holdSeat(p.id, e)}
                  onPointerMove={(e) => dragSeat(p.id, e)}
                  onPointerUp={() => {
                    // 끌고 난 직후에는 브라우저가 click을 빼먹기도 해서 손을 뗄 때 직접 판정한다.
                    if (press.current.tap && can) tapSeat(p.id);
                    press.current.tap = false;
                    dropSeat(true);
                  }}
                  onPointerCancel={() => dropSeat(false)}
                  onContextMenu={(e) => e.preventDefault()}
                  onClick={(e) => {
                    // 키보드와 화면 낭독기로 누른 경우
                    if (e.detail === 0 && can) tapSeat(p.id);
                  }}
                  style={{ transform: `translate(-50%, -50%) translate(${seats[i].x}px, ${seats[i].y}px) rotate(${seats[i].rotate}deg)` }}
                >
                  <span className="seat-name">
                    {p.name}
                    {boss === p.id && <i>선</i>}
                    {live && s?.status === 'folded' && <i className="gray">다이</i>}
                    {live && s?.status === 'allin' && <i className="gray">올인</i>}
                  </span>
                  <span className="seat-chips">
                    {won(p.chips)}
                    {phase === 'betting' && !!s?.roundBet && <em>{won(s.roundBet)}</em>}
                    {!!delta && <em className={tone(delta)}>{signed(delta)}</em>}
                  </span>
                </button>
              );
            })}
            <div
              className={`disc ${locked ? 'locked' : ''}`}
              style={{ width: d, height: d, fontSize: d / 28.6, transitionDuration: `${TURN_MS}ms`, transform: `translate(-50%, -50%) rotate(${angle}deg)` }}
            >
              <div className="disc-face" inert={locked}>{panel()}</div>
            </div>
          </>
        )}
        {toast && <div className="toast" role="status">{toast}</div>}
        <button className="corner left" disabled={!canUndo || locked} onClick={onUndo}>되돌리기</button>
        <button className="corner right" onClick={() => setMenu(true)}>메뉴</button>
      </div>
      {menu && <Menu game={game} onClose={() => setMenu(false)} onChange={onChange} onEnd={onEnd} onHome={onHome} />}
    </main>
  );
}

function Panel({ title, info, children }: { title: string; info?: ReactNode; children: ReactNode }) {
  return (
    <div className="panel">
      <h2>{title}</h2>
      {info && <div className="info">{info}</div>}
      {children}
    </div>
  );
}

function BetPanel({ game, o, onAct }: { game: Game; o: Options; onAct: (a: Action) => void }) {
  const [custom, setCustom] = useState<number | null>(null);
  const name = playerOf(game, o.playerId).name;

  if (custom !== null) {
    const all = custom === o.maxRaise;
    const ok = custom > 0 && (custom >= o.minRaise || all);
    return (
      <Panel title={name} info={<>{o.toCall > 0 && <>콜 {won(o.toCall)} + </>}<b>{won(custom)}</b></>}>
        <div className="row four">
          {[1, 5, 10, 50].map((k) => (
            <button key={k} className="key" disabled={all} onClick={() => setCustom(Math.min(custom + k * game.unit, o.maxRaise))}>
              +{won(k * game.unit)}
            </button>
          ))}
        </div>
        <div className="row">
          <button className="key main" disabled={!ok} onClick={() => onAct({ type: 'raise', amount: custom })}>
            {ok ? `${won(o.toCall + custom)} ${all ? '올인' : '내기'}` : `최소 ${won(Math.min(o.minRaise, o.maxRaise))}`}
          </button>
        </div>
        <div className="row two">
          <button className="key" onClick={() => setCustom(null)}>취소</button>
          <button className="key" disabled={!custom} onClick={() => setCustom(0)}>지우기</button>
        </div>
      </Panel>
    );
  }

  return (
    <Panel title={name} info={<>팟 <b>{won(o.pot)}</b></>}>
      <div className="row four">
        {o.quicks.map((q) => (
          <button key={q.key} className="key" disabled={!q.enabled} onClick={() => onAct({ type: 'raise', amount: q.raise })}>
            {QUICK_NAMES[q.key]}
            <small>{!o.canRaise ? '–' : q.enabled && q.allin ? '올인' : won(q.pay)}</small>
          </button>
        ))}
      </div>
      <div className="row bet">
        <button className="key fold" onClick={() => onAct({ type: 'fold' })}>다이</button>
        <button className="key main" onClick={() => onAct({ type: 'call' })}>
          {o.toCall === 0 ? '체크' : `${o.callIsAllin ? '올인 콜' : '콜'} ${won(o.callPay)}`}
        </button>
      </div>
      <div className="row two">
        <button className="key" disabled={!o.canRaise} onClick={() => setCustom(0)}>직접 입력</button>
        <button className="key" disabled={!o.canRaise} onClick={() => onAct({ type: 'allin' })}>올인</button>
      </div>
      <p>{game.hand!.no}번째 판 · {game.hand!.round}라운드</p>
    </Panel>
  );
}
