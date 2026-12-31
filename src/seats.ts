/** 이름표를 놓을 때 화면 가장자리에서 이름표 중심까지의 거리 */
export const SEAT_INSET = 27;
/** 이름표 길이(104px)에 여유를 더한 최소 간격 */
const GAP = 108;

export const evenAngles = (n: number) => Array.from({ length: n }, (_, i) => (360 / n) * i);

export type SeatPos = { x: number; y: number; rotate: number };

/** 화면 가운데에서 본 방향. 아래가 0도, 위에서 봤을 때 시계방향. */
export const angleAt = (dx: number, dy: number) => ((Math.atan2(-dx, dy) * 180) / Math.PI + 360) % 360;

/** 각 방향으로 뻗은 선이 화면 가장자리와 만나는 곳에 이름표를 놓는다. 겹치면 서로 밀어낸다. */
function layout(angles: number[], width: number, height: number) {
  const hw = width / 2 - SEAT_INSET;
  const hh = height / 2 - SEAT_INSET;
  const spots = angles.map((a): SeatPos => {
    const rad = (a * Math.PI) / 180;
    const dx = -Math.sin(rad);
    const dy = Math.cos(rad);
    const kx = Math.abs(dx) < 1e-6 ? Infinity : hw / Math.abs(dx);
    const ky = Math.abs(dy) < 1e-6 ? Infinity : hh / Math.abs(dy);
    const k = Math.min(kx, ky);
    return { x: dx * k, y: dy * k, rotate: ky <= kx ? (dy > 0 ? 0 : 180) : dx < 0 ? 90 : 270 };
  });
  let fits = true;
  for (const rotate of [0, 90, 180, 270]) {
    const axis = rotate % 180 === 0 ? 'x' : 'y';
    // 긴 변은 모서리에서 위아래 이름표와 부딪히지 않을 만큼 띄운다.
    const max = axis === 'x' ? hw - SEAT_INSET : hh - 3 * SEAT_INSET;
    const line = spots.filter((p) => p.rotate === rotate).sort((a, b) => a[axis] - b[axis]);
    const room = 2 * max;
    if ((line.length - 1) * GAP > room) fits = false;
    const gap = Math.min(GAP, room / Math.max(1, line.length - 1));
    // 겹친 만큼 양쪽으로 반씩 밀고, 화면 밖으로 나간 것은 안으로 들인다.
    for (let n = 0; n < 30; n++) {
      for (let i = 1; i < line.length; i++) {
        const over = gap - (line[i][axis] - line[i - 1][axis]);
        if (over <= 0) continue;
        line[i - 1][axis] -= over / 2;
        line[i][axis] += over / 2;
      }
    }
    line.forEach((p, i) => (p[axis] = Math.max(p[axis], i ? line[i - 1][axis] + gap : -max)));
    for (let i = line.length - 1; i >= 0; i--) {
      line[i][axis] = Math.min(line[i][axis], i === line.length - 1 ? max : line[i + 1][axis] - gap);
    }
  }
  return { spots, fits };
}

export const seatPositions = (angles: number[], width: number, height: number) => layout(angles, width, height).spots;
export const seatsFit = (angles: number[], width: number, height: number) => layout(angles, width, height).fits;

/** 지금 각도에서 목표 각도까지 짧은 쪽으로 도는 누적 각도 */
export function turnTo(current: number, target: number): number {
  const diff = ((((target - current) % 360) + 540) % 360) - 180;
  return current + diff;
}
