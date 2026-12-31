// 게임 규칙. 화면이나 저장소를 전혀 모르는 순수 함수만 둔다. (다같이 모드에서도 그대로 쓴다)

export type Direction = 'cw' | 'ccw';
export type FirstMethod = 'manual' | 'winner' | 'next' | 'random';

export type Player = {
  id: string;
  name: string;
  /** 폰 아래쪽이 0도, 위에서 봤을 때 시계방향으로 증가 (왼쪽 90, 위 180, 오른쪽 270) */
  seatAngle: number;
  chips: number;
  /** 지금까지 받은 칩 총합 (시작 칩 + 추가 칩) */
  bought: number;
};

export type PlayerState = {
  status: 'active' | 'folded' | 'allin';
  roundBet: number;
  totalBet: number;
  acted: boolean;
};

export type Hand = {
  no: number;
  /** 이번 판의 선 */
  firstPlayerId: string;
  /** 이번 라운드에 먼저 배팅하는 사람 (세븐포커의 보스) */
  roundFirstId: string;
  round: number;
  phase: 'betting' | 'roundEnd' | 'showdown' | 'settled';
  turnPlayerId: string | null;
  currentBet: number;
  lastRaise: number;
  states: Record<string, PlayerState>;
};

export type HandRecord = {
  no: number;
  pot: number;
  winners: string[];
  mainWinners: string[];
  delta: Record<string, number>;
};

export type Game = {
  version: number;
  mode: 'solo' | 'room';
  hostId: string | null;
  direction: Direction;
  ante: number;
  unit: number;
  firstMethod: FirstMethod;
  /** 항상 seatAngle 순서로 정렬한다. 배열 순서 = 시계방향 자리 순서 */
  players: Player[];
  hand: Hand | null;
  records: HandRecord[];
};

export type Pot = { amount: number; eligible: string[] };
export type Pots = { pots: Pot[]; refund: { playerId: string; amount: number } | null };

export type Action =
  | { type: 'fold' }
  | { type: 'call' }
  | { type: 'allin' }
  /** amount: 콜 금액 위에 더 올리는 금액 */
  | { type: 'raise'; amount: number };

export type QuickKey = 'min' | 'double' | 'quarter' | 'half' | 'full';
export type Quick = { key: QuickKey; raise: number; pay: number; allin: boolean; enabled: boolean };

export class RuleError extends Error {}

function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new RuleError(message);
}

const next = (g: Game, patch: Partial<Game>): Game => ({ ...g, ...patch, version: g.version + 1 });

export function createGame(
  config: Pick<Game, 'mode' | 'hostId' | 'direction' | 'ante' | 'unit'> & {
    players: Omit<Player, 'bought'>[];
  },
): Game {
  check(config.players.length >= 2 && config.players.length <= 10, '인원은 2~10명이어야 합니다.');
  check(new Set(config.players.map((p) => p.id)).size === config.players.length, '참가자가 중복됐습니다.');
  check(config.players.every((p) => Number.isInteger(p.chips) && p.chips > 0), '시작 칩은 1 이상이어야 합니다.');
  check(Number.isInteger(config.ante) && config.ante >= 0, '참가비를 확인해 주세요.');
  check(Number.isInteger(config.unit) && config.unit > 0, '기본 단위는 1 이상이어야 합니다.');
  return {
    ...config,
    version: 0,
    firstMethod: 'manual',
    players: config.players.map((p) => ({ ...p, bought: p.chips })).sort((a, b) => a.seatAngle - b.seatAngle),
    hand: null,
    records: [],
  };
}

export const playerOf = (g: Game, id: string): Player => {
  const p = g.players.find((x) => x.id === id);
  check(p, '없는 참가자입니다.');
  return p;
};

/** id 다음 사람부터 진행 방향으로 한 바퀴. 마지막이 id 자신이다. */
export function orderAfter(g: Game, id: string): string[] {
  const n = g.players.length;
  const at = g.players.findIndex((p) => p.id === id);
  check(at >= 0, '없는 참가자입니다.');
  const step = g.direction === 'cw' ? 1 : -1;
  return Array.from({ length: n }, (_, i) => g.players[(at + step * (i + 1) + n * n) % n].id);
}

const orderFrom = (g: Game, id: string) => [id, ...orderAfter(g, id).slice(0, -1)];

export const betweenHands = (g: Game) => !g.hand || g.hand.phase === 'settled';
export const potTotal = (h: Hand) => Object.values(h.states).reduce((s, x) => s + x.totalBet, 0);
export const canPlay = (g: Game) => g.players.filter((p) => p.chips > 0);

/** 방식에 따라 다음 판의 선 후보를 고른다. 정할 수 없으면 null. */
export function pickFirst(g: Game, method: FirstMethod, random: () => number = Math.random): string | null {
  const alive = canPlay(g).map((p) => p.id);
  if (!alive.length) return null;
  if (method === 'random') return alive[Math.floor(random() * alive.length)];
  if (method === 'winner') {
    const w = g.records.at(-1)?.mainWinners ?? [];
    return w.length === 1 && alive.includes(w[0]) ? w[0] : null;
  }
  if (method === 'next') return g.hand ? (orderAfter(g, g.hand.firstPlayerId).find((id) => alive.includes(id)) ?? null) : null;
  return null;
}

export function startHand(g: Game, firstId: string, method: FirstMethod = 'manual'): Game {
  check(betweenHands(g), '진행 중인 판이 있습니다.');
  check(canPlay(g).length >= 2, '칩이 있는 사람이 2명 이상이어야 합니다.');
  check(playerOf(g, firstId).chips > 0, '칩이 없는 사람은 선이 될 수 없습니다.');
  const states: Hand['states'] = {};
  const players = g.players.map((p) => {
    if (p.chips <= 0) return p;
    const paid = Math.min(g.ante, p.chips);
    states[p.id] = { status: paid === p.chips ? 'allin' : 'active', roundBet: 0, totalBet: paid, acted: false };
    return { ...p, chips: p.chips - paid };
  });
  const hand: Hand = {
    no: (g.hand?.no ?? 0) + 1,
    firstPlayerId: firstId,
    roundFirstId: firstId,
    round: 1,
    phase: 'betting',
    turnPlayerId: null,
    currentBet: 0,
    lastRaise: g.unit,
    states,
  };
  return advance(next(g, { players, hand, firstMethod: method }), orderFrom(g, firstId));
}

/** order 순서로 다음에 행동할 사람을 찾고, 없으면 라운드를 끝낸다. */
function advance(g: Game, order: string[]): Game {
  const h = g.hand!;
  const ids = order.filter((id) => h.states[id]);
  const alive = ids.filter((id) => h.states[id].status !== 'folded');
  if (alive.length === 1) return finish(g, [alive]);
  const active = ids.filter((id) => h.states[id].status === 'active');
  const behind = (id: string) => h.states[id].roundBet < h.currentBet;
  // 혼자만 배팅할 수 있으면 맞출 금액이 있을 때만 차례를 준다.
  const pending = active.filter((id) => behind(id) || (!h.states[id].acted && active.length > 1));
  if (pending.length) return { ...g, hand: { ...h, turnPlayerId: pending[0] } };
  return { ...g, hand: { ...h, turnPlayerId: null, phase: active.length > 1 ? 'roundEnd' : 'showdown' } };
}

export type Options = {
  playerId: string;
  chips: number;
  pot: number;
  toCall: number;
  /** 실제로 내게 될 콜 금액 (칩이 모자라면 남은 칩) */
  callPay: number;
  callIsAllin: boolean;
  canRaise: boolean;
  minRaise: number;
  /** 올인했을 때 콜 위로 올라가는 금액 */
  maxRaise: number;
  quicks: Quick[];
};

export function optionsFor(g: Game): Options | null {
  const h = g.hand;
  if (!h || h.phase !== 'betting' || !h.turnPlayerId) return null;
  const id = h.turnPlayerId;
  const me = h.states[id];
  const chips = playerOf(g, id).chips;
  const pot = potTotal(h);
  const toCall = h.currentBet - me.roundBet;
  const maxRaise = Math.max(0, chips - toCall);
  // 다른 사람이 모두 다이/올인이면 더 올려도 받아 줄 사람이 없다.
  const rival = Object.entries(h.states).some(([pid, s]) => pid !== id && s.status === 'active');
  const canRaise = rival && maxRaise > 0;
  const down = (v: number) => Math.floor(v / g.unit) * g.unit;
  const after = pot + toCall;
  const quick = (key: QuickKey, raise: number, usable = true): Quick => {
    const allin = raise >= maxRaise;
    return {
      key,
      raise: Math.min(raise, maxRaise),
      pay: toCall + Math.min(raise, maxRaise),
      allin,
      enabled: canRaise && usable && raise >= h.lastRaise,
    };
  };
  return {
    playerId: id,
    chips,
    pot,
    toCall,
    callPay: Math.min(toCall, chips),
    callIsAllin: toCall >= chips,
    canRaise,
    minRaise: h.lastRaise,
    maxRaise,
    quicks: [
      h.currentBet === 0 ? quick('min', g.unit) : quick('double', h.currentBet),
      quick('quarter', down(after / 4)),
      quick('half', down(after / 2)),
      quick('full', down(after)),
    ],
  };
}

export function act(g: Game, action: Action): Game {
  const o = optionsFor(g);
  check(o, '지금은 배팅할 수 없습니다.');
  const h = g.hand!;
  const id = o.playerId;
  const me = h.states[id];
  let pay = 0;

  if (action.type === 'call') pay = o.callPay;
  if (action.type === 'allin') {
    check(o.canRaise || o.callIsAllin, '더 올릴 상대가 없습니다.');
    pay = o.chips;
  }
  if (action.type === 'raise') {
    check(o.canRaise, '더 올릴 수 없습니다.');
    check(Number.isInteger(action.amount) && action.amount > 0, '금액을 확인해 주세요.');
    check(action.amount <= o.maxRaise, '가진 칩보다 많습니다.');
    check(action.amount >= o.minRaise || action.amount === o.maxRaise, '최소 인상액보다 적습니다.');
    pay = o.toCall + action.amount;
  }

  const roundBet = me.roundBet + pay;
  const raisedBy = roundBet - h.currentBet;
  const raised = raisedBy > 0;
  const states: Hand['states'] = {};
  for (const [pid, s] of Object.entries(h.states)) states[pid] = raised ? { ...s, acted: false } : s;
  states[id] = {
    status: action.type === 'fold' ? 'folded' : pay === o.chips ? 'allin' : 'active',
    roundBet,
    totalBet: me.totalBet + pay,
    acted: true,
  };
  const hand: Hand = {
    ...h,
    states,
    currentBet: Math.max(h.currentBet, roundBet),
    lastRaise: Math.max(h.lastRaise, raisedBy),
  };
  const players = g.players.map((p) => (p.id === id ? { ...p, chips: p.chips - pay } : p));
  return advance(next(g, { players, hand }), orderAfter(g, id));
}

export function nextRound(g: Game, firstId?: string): Game {
  const h = g.hand;
  check(h?.phase === 'roundEnd', '라운드가 끝나지 않았습니다.');
  const lead = firstId ?? h.roundFirstId;
  check(h.states[lead], '이번 판에 없는 사람입니다.');
  const states: Hand['states'] = {};
  for (const [id, s] of Object.entries(h.states)) states[id] = { ...s, roundBet: 0, acted: false };
  const hand: Hand = {
    ...h,
    states,
    roundFirstId: lead,
    round: h.round + 1,
    phase: 'betting',
    currentBet: 0,
    lastRaise: g.unit,
  };
  return advance(next(g, { hand }), orderFrom(g, lead));
}

export function goShowdown(g: Game): Game {
  check(g.hand?.phase === 'roundEnd', '라운드가 끝나지 않았습니다.');
  return next(g, { hand: { ...g.hand, phase: 'showdown' } });
}

/** 메인팟이 먼저 오는 팟 목록과, 아무도 맞추지 않아 돌려줄 금액 */
export function computePots(h: Hand): Pots {
  const all = Object.entries(h.states).map(([id, s]) => ({ id, bet: s.totalBet, live: s.status !== 'folded' }));
  const sorted = [...all].sort((a, b) => b.bet - a.bet);
  let refund: Pots['refund'] = null;
  if (sorted.length > 1 && sorted[0].live && sorted[0].bet > sorted[1].bet) {
    refund = { playerId: sorted[0].id, amount: sorted[0].bet - sorted[1].bet };
    sorted[0].bet = sorted[1].bet;
  }
  const levels = [...new Set(all.filter((x) => x.live && x.bet > 0).map((x) => x.bet))].sort((a, b) => a - b);
  let prev = 0;
  const pots = levels.map((level, i) => {
    // 마지막 팟은 다이한 사람이 그보다 더 낸 칩까지 모두 담는다.
    const top = i === levels.length - 1 ? Infinity : level;
    const amount = all.reduce((s, x) => s + Math.max(0, Math.min(x.bet, top) - prev), 0);
    prev = level;
    return { amount, eligible: all.filter((x) => x.live && x.bet >= level).map((x) => x.id) };
  });
  return { pots, refund };
}

/** winners[i] = pots[i]의 승자들 */
export function settle(g: Game, winners: string[][]): Game {
  check(g.hand?.phase === 'showdown', '승부 단계가 아닙니다.');
  return finish(next(g, {}), winners);
}

function finish(g: Game, winners: string[][]): Game {
  const h = g.hand!;
  const { pots, refund } = computePots(h);
  const gain: Record<string, number> = {};
  const add = (id: string, v: number) => (gain[id] = (gain[id] ?? 0) + v);
  if (refund) add(refund.playerId, refund.amount);
  // 똑같이 나누고 남는 칩은 선부터 진행 방향으로 1개씩
  const order = orderFrom(g, h.firstPlayerId);
  pots.forEach((pot, i) => {
    const w = order.filter((id) => winners[i]?.includes(id));
    check(w.length > 0 && w.length === winners[i].length, '팟마다 승자를 골라 주세요.');
    check(w.every((id) => pot.eligible.includes(id)), '이 팟을 가져갈 수 없는 사람입니다.');
    const share = Math.floor(pot.amount / w.length);
    w.forEach((id, k) => add(id, share + (k < pot.amount % w.length ? 1 : 0)));
  });
  const delta: Record<string, number> = {};
  for (const [id, s] of Object.entries(h.states)) delta[id] = (gain[id] ?? 0) - s.totalBet;
  const record: HandRecord = {
    no: h.no,
    pot: pots.reduce((s, p) => s + p.amount, 0),
    winners: order.filter((id) => winners.some((w) => w.includes(id))),
    mainWinners: winners[0] ?? [],
    delta,
  };
  return {
    ...g,
    players: g.players.map((p) => ({ ...p, chips: p.chips + (gain[p.id] ?? 0) })),
    hand: { ...h, phase: 'settled', turnPlayerId: null },
    records: [...g.records, record],
  };
}

/**
 * 자리를 옮긴다. angles는 players와 같은 순서다. 배팅 순서가 바뀌는 이동은 판 사이에만 된다.
 * 칩이나 차례는 그대로이므로 version은 올리지 않는다.
 */
export function moveSeats(g: Game, angles: number[]): Game {
  const players = g.players.map((p, i) => ({ ...p, seatAngle: angles[i] })).sort((a, b) => a.seatAngle - b.seatAngle);
  if (!betweenHands(g)) {
    const at = players.findIndex((p) => p.id === g.players[0].id);
    const same = g.players.every((p, i) => players[(at + i) % players.length].id === p.id);
    check(same, '순서를 바꾸는 이동은 판이 끝난 뒤에 돼요.');
  }
  return { ...g, players };
}

/** 되돌리기는 칩과 차례만 되돌리고, 옮겨 둔 자리는 지금 그대로 둔다. */
export const restore = (snapshot: Game, now: Game): Game => ({
  ...snapshot,
  players: now.players.map((p) => ({ ...playerOf(snapshot, p.id), seatAngle: p.seatAngle })),
});

/** 진행 중인 판을 없던 일로 하고 낸 칩을 돌려준다. */
export function voidHand(g: Game): Game {
  const h = g.hand;
  if (!h || h.phase === 'settled') return g;
  const players = g.players.map((p) => ({ ...p, chips: p.chips + (h.states[p.id]?.totalBet ?? 0) }));
  return next(g, { players, hand: { ...h, phase: 'settled', turnPlayerId: null } });
}

export function addChips(g: Game, id: string, amount: number): Game {
  check(betweenHands(g), '칩은 판이 끝난 뒤에 추가할 수 있습니다.');
  check(Number.isInteger(amount) && amount > 0, '금액을 확인해 주세요.');
  playerOf(g, id);
  return next(g, {
    players: g.players.map((p) => (p.id === id ? { ...p, chips: p.chips + amount, bought: p.bought + amount } : p)),
  });
}
