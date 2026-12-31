import type { TableShape } from './engine';

export const SIDE_NAMES = ['아래쪽', '왼쪽', '위쪽', '오른쪽'];
/** 짧은 변은 3명, 긴 변은 5명까지 겹치지 않는다. */
export const SIDE_MAX = [3, 5, 3, 5];

export const defaultSides = (n: number) => Array.from({ length: n }, (_, i) => Math.floor((i * 4) / n));

export const seatAngles = (table: TableShape, n: number, sides: number[]) =>
  Array.from({ length: n }, (_, i) => (table === 'round' ? (360 / n) * i : sides[i] * 90));

export type SeatPos = { x: number; y: number; rotate: number };

/** 화면 가운데 기준 좌석 위치. 배열 순서는 위에서 봤을 때 시계방향이다. */
export function seatPositions(table: TableShape, angles: number[], width: number, height: number, inset: number): SeatPos[] {
  const hw = width / 2 - inset;
  const hh = height / 2 - inset;
  const spots = angles.map((a, i): SeatPos => {
    if (table === 'square') {
      const side = Math.round(a / 90) % 4;
      const mates = angles.map((x, k) => ({ side: Math.round(x / 90) % 4, k })).filter((m) => m.side === side);
      const count = mates.length;
      const at = mates.findIndex((m) => m.k === i);
      // 짧은 변은 칸을 똑같이 나누고, 긴 변은 모서리 좌석을 피해 나눈다.
      const short = ((at + 0.5) / count - 0.5) * width;
      const long = ((at + 0.5) / count - 0.5) * (2 * hh - 2 * inset);
      // 시계방향: 아래는 오른쪽→왼쪽, 왼쪽은 아래→위, 위는 왼쪽→오른쪽, 오른쪽은 위→아래
      const at4 = [
        { x: -short, y: hh },
        { x: -hw, y: -long },
        { x: short, y: -hh },
        { x: hw, y: long },
      ];
      return { ...at4[side], rotate: side * 90 };
    }
    const rad = (a * Math.PI) / 180;
    const dx = -Math.sin(rad);
    const dy = Math.cos(rad);
    const kx = Math.abs(dx) < 1e-6 ? Infinity : hw / Math.abs(dx);
    const ky = Math.abs(dy) < 1e-6 ? Infinity : hh / Math.abs(dy);
    const k = Math.min(kx, ky);
    const rotate = ky <= kx ? (dy > 0 ? 0 : 180) : dx < 0 ? 90 : 270;
    return { x: dx * k, y: dy * k, rotate };
  });
  if (table === 'round') {
    // 작은 화면에서 이름표가 화면 밖으로 나가거나 서로 겹치지 않게 한다. (이름표 길이는 inset의 약 4배)
    const maxX = hw - inset;
    const maxY = hh - 3 * inset;
    for (const p of spots) {
      if (p.rotate % 180 === 0) p.x = Math.max(-maxX, Math.min(maxX, p.x));
      else p.y = Math.max(-maxY, Math.min(maxY, p.y));
    }
    for (const side of [90, 270]) {
      const line = spots.filter((p) => p.rotate === side).sort((a, b) => a.y - b.y);
      if (line.some((p, i) => i > 0 && p.y - line[i - 1].y < 4 * inset)) {
        line.forEach((p, i) => (p.y = -maxY + (2 * maxY * i) / (line.length - 1)));
      }
    }
  }
  return spots;
}

/** 지금 각도에서 목표 각도까지 짧은 쪽으로 도는 누적 각도 */
export function turnTo(current: number, target: number): number {
  const diff = ((((target - current) % 360) + 540) % 360) - 180;
  return current + diff;
}
