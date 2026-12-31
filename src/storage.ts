import type { Direction, Game } from './engine';
import { evenAngles } from './seats';

export type Saved = { game: Game; undo: Game[]; ended: boolean };
export type SetupConfig = {
  names: string[];
  chips: number[];
  /** 지난 게임에서 옮겨 둔 자리. names와 같은 순서 */
  angles?: number[];
  sameChips: boolean;
  ante: number;
  unit: number;
  direction: Direction;
};

const read = <T,>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 저장이 막힌 브라우저에서도 게임은 계속할 수 있다.
  }
};

export function loadGame(): Saved | null {
  const s = read<Saved>('chips.solo.v1');
  if (!s || !('table' in s.game)) return s;
  // 책상 모양을 고르던 첫 버전의 저장본: 자리를 고르게 다시 놓는다.
  const angles = evenAngles(s.game.players.length);
  const fix = (old: Game): Game => {
    const g = { ...old, players: old.players.map((p, i) => ({ ...p, seatAngle: angles[i] })) };
    delete (g as { table?: unknown }).table;
    return g;
  };
  return { ...s, game: fix(s.game), undo: s.undo.map(fix) };
}
export const saveGame = (s: Saved | null) => write('chips.solo.v1', s);
export const loadSetup = () => read<SetupConfig>('chips.setup.v1');
export const saveSetup = (s: SetupConfig) => write('chips.setup.v1', s);
