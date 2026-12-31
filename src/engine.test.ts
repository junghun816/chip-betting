import { describe, expect, it } from 'vitest';
import {
  act, addChips, betweenHands, computePots, createGame, goShowdown, nextRound, moveSeats, optionsFor, pickFirst, potTotal, restore, settle, startHand,
  voidHand, type Direction, type Game,
} from './engine';

const make = (chips: number[], opt: { ante?: number; unit?: number; direction?: Direction } = {}) =>
  createGame({
    mode: 'solo', hostId: null, direction: opt.direction ?? 'cw', ante: opt.ante ?? 100, unit: opt.unit ?? 100,
    players: chips.map((c, i) => ({ id: 'ABCDEFGHIJ'[i], name: 'ABCDEFGHIJ'[i], seatAngle: i * 30, chips: c })),
  });
const chips = (g: Game) => g.players.map((p) => p.chips);
const turn = (g: Game) => g.hand!.turnPlayerId;
const call = (g: Game) => act(g, { type: 'call' });
const fold = (g: Game) => act(g, { type: 'fold' });
const allin = (g: Game) => act(g, { type: 'allin' });
const raise = (g: Game, amount: number) => act(g, { type: 'raise', amount });
const quick = (g: Game, key: string) => optionsFor(g)!.quicks.find((q) => q.key === key)!;

describe('차례', () => {
  it('참가비를 걷고 선부터 방향대로 돈다', () => {
    let g = startHand(make([1000, 1000, 1000]), 'B');
    expect(chips(g)).toEqual([900, 900, 900]);
    expect(turn(g)).toBe('B');
    expect(turn((g = call(g)))).toBe('C');
    expect(turn((g = call(g)))).toBe('A');
    expect(call(g).hand!.phase).toBe('roundEnd');
  });
  it('반시계방향', () => {
    const g = startHand(make([1000, 1000, 1000], { direction: 'ccw' }), 'A');
    expect(turn(call(g))).toBe('C');
  });
  it('레이즈하면 나머지가 다시 행동한다', () => {
    let g = startHand(make([1000, 1000, 1000]), 'A');
    g = raise(call(g), 200);
    expect(turn(g)).toBe('C');
    g = call(g);
    expect(turn(g)).toBe('A');
    expect(call(g).hand!.phase).toBe('roundEnd');
  });
  it('다음 라운드의 보스를 바꿀 수 있고, 다이했으면 다음 사람부터 한다', () => {
    let g = startHand(make([1000, 1000, 1000]), 'A');
    g = call(call(fold(g)));
    expect(turn(nextRound(g, 'C'))).toBe('C');
    expect(turn(nextRound(g))).toBe('B');
    expect(nextRound(g, 'C').hand!.firstPlayerId).toBe('A');
  });
  it('모두 다이하면 남은 사람이 가져간다', () => {
    const g = fold(fold(startHand(make([1000, 1000, 1000]), 'A')));
    expect(g.hand!.phase).toBe('settled');
    expect(chips(g)).toEqual([900, 900, 1200]);
  });
});

describe('금액', () => {
  it('설계서 예시: 팟 1,000에 500을 받으면 하프는 1,500', () => {
    let g = startHand(make([10000, 10000], { ante: 500 }), 'A');
    g = raise(g, 500);
    expect(quick(g, 'half').pay).toBe(1500);
    expect(quick(g, 'quarter').pay).toBe(1000);
    expect(quick(g, 'full').pay).toBe(2500);
    expect(quick(g, 'double').pay).toBe(1000);
  });
  it('기본 단위로 내림하고, 최소 인상액보다 적으면 막는다', () => {
    const g = startHand(make([10000, 10000, 10000]), 'A');
    expect(quick(g, 'half').raise).toBe(100);
    expect(quick(g, 'quarter').enabled).toBe(false);
    expect(quick(g, 'min').pay).toBe(100);
    expect(() => raise(raise(g, 300), 200)).toThrow('최소 인상액');
  });
  it('칩보다 많은 버튼은 올인이 된다', () => {
    const g = startHand(make([350, 10000], { ante: 300 }), 'A');
    expect(quick(g, 'full')).toMatchObject({ allin: true, pay: 50 });
  });
  it('상대가 모두 올인이면 콜과 다이만 된다', () => {
    const g = allin(startHand(make([500, 1000]), 'A'));
    expect(optionsFor(g)).toMatchObject({ canRaise: false, toCall: 400 });
    expect(() => allin(g)).toThrow();
    expect(call(g).hand!.phase).toBe('showdown');
  });
});

describe('팟', () => {
  it('설계서 예시: 100/300/300은 메인 300, 사이드 400', () => {
    let g = startHand(make([100, 300, 300], { ante: 0 }), 'A');
    g = call(allin(allin(g)));
    expect(computePots(g.hand!).pots).toEqual([
      { amount: 300, eligible: ['A', 'B', 'C'] },
      { amount: 400, eligible: ['B', 'C'] },
    ]);
    expect(chips(settle(g, [['A'], ['C']]))).toEqual([300, 0, 400]);
    expect(() => settle(g, [['A'], ['A']])).toThrow('가져갈 수 없는');
    expect(() => settle(g, [['A']])).toThrow();
  });
  it('아무도 맞추지 않은 금액은 돌려준다', () => {
    let g = startHand(make([1000, 300], { ante: 0 }), 'A');
    g = call(allin(g));
    expect(computePots(g.hand!)).toEqual({
      pots: [{ amount: 600, eligible: ['A', 'B'] }],
      refund: { playerId: 'A', amount: 700 },
    });
    expect(chips(settle(g, [['B']]))).toEqual([700, 600]);
  });
  it('나누고 남는 칩은 선부터 준다', () => {
    let g = startHand(make([101, 101, 101], { ante: 1, unit: 1 }), 'B');
    g = goShowdown(call(call(call(g))));
    expect(chips(settle(g, [['A', 'B']]))).toEqual([101, 102, 100]);
  });
  it('참가비도 모자라면 올인 처리한다', () => {
    const g = startHand(make([50, 1000, 1000]), 'A');
    expect(g.hand!.states.A.status).toBe('allin');
    expect(turn(g)).toBe('B');
  });
});

describe('자리 옮기기', () => {
  const moveSeat = (g: Game, id: string, angle: number) => moveSeats(g, g.players.map((p) => (p.id === id ? angle : p.seatAngle)));
  const ids = (g: Game) => g.players.map((p) => p.id).join('');
  it('판 사이에는 자유롭게 옮기고 배팅 순서도 따라간다', () => {
    const g = moveSeat(make([1000, 1000, 1000]), 'A', 45);
    expect(ids(g)).toBe('BAC');
    expect(turn(call(startHand(g, 'B')))).toBe('A');
  });
  it('판 중에는 순서가 그대로일 때만 옮긴다', () => {
    const g = startHand(make([1000, 1000, 1000]), 'A');
    expect(() => moveSeat(g, 'A', 45)).toThrow('판이 끝난 뒤');
    expect(moveSeat(g, 'B', 50).players[1].seatAngle).toBe(50);
    // 0도를 넘어가도 둘러앉은 순서가 같으면 된다
    const w = moveSeat(g, 'A', 350);
    expect(ids(w)).toBe('BCA');
    expect(turn(call(w))).toBe('B');
  });
  it('되돌려도 옮긴 자리는 남는다', () => {
    const before = startHand(make([1000, 1000]), 'A');
    const now = moveSeat(raise(before, 300), 'B', 200);
    const back = restore(before, now);
    expect(chips(back)).toEqual([900, 900]);
    expect(back.players[1].seatAngle).toBe(200);
  });
});

describe('판 사이', () => {
  it('선 정하기', () => {
    const g = fold(startHand(make([1000, 1000]), 'A'));
    expect(pickFirst(g, 'winner')).toBe('B');
    expect(pickFirst(g, 'next')).toBe('B');
    expect(pickFirst(g, 'random', () => 0)).toBe('A');
    expect(pickFirst(make([1, 1]), 'winner')).toBeNull();
  });
  it('칩 추가와 판 무효', () => {
    const g = startHand(make([1000, 1000]), 'A');
    expect(() => addChips(g, 'A', 100)).toThrow();
    const v = voidHand(raise(g, 300));
    expect(chips(v)).toEqual([1000, 1000]);
    expect(addChips(v, 'A', 500).players[0]).toMatchObject({ chips: 1500, bought: 1500 });
  });
});

it('무작위로 2,000게임을 해도 칩 합계가 변하지 않는다', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  for (let t = 0; t < 2000; t++) {
    const stacks = Array.from({ length: 2 + Math.floor(rnd() * 9) }, () => 1 + Math.floor(rnd() * 3000));
    const total = stacks.reduce((a, b) => a + b);
    let g = make(stacks, { direction: pick(['cw', 'ccw']) });
    for (let n = 0; n < 5 && g.players.filter((p) => p.chips > 0).length > 1; n++) {
      g = startHand(g, pickFirst(g, 'random', rnd)!);
      for (let i = 0; g.hand!.phase !== 'settled'; i++) {
        expect(i).toBeLessThan(1000);
        const h = g.hand!;
        if (h.phase === 'betting') {
          const o = optionsFor(g)!;
          const moves = [() => call(g), () => call(g), () => fold(g)];
          if (o.canRaise) moves.push(() => allin(g));
          for (const q of o.quicks) if (q.enabled) moves.push(() => raise(g, q.raise));
          g = pick(moves)();
        } else if (h.phase === 'roundEnd') g = rnd() < 0.7 ? nextRound(g) : goShowdown(g);
        else g = settle(g, computePots(h).pots.map((p) => (rnd() < 0.3 ? p.eligible : [pick(p.eligible)])));
        const inPot = betweenHands(g) ? 0 : potTotal(g.hand!);
        expect(g.players.reduce((s, p) => s + p.chips, inPot)).toBe(total);
        expect(g.players.every((p) => p.chips >= 0)).toBe(true);
      }
      expect(Object.values(g.records.at(-1)!.delta).reduce((a, b) => a + b, 0)).toBe(0);
    }
  }
});
