import type { Direction, Game, TableShape } from './engine';

export type Saved = { game: Game; undo: Game[]; ended: boolean };
export type SetupConfig = {
  names: string[];
  chips: number[];
  sides: number[];
  sameChips: boolean;
  ante: number;
  unit: number;
  table: TableShape;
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

export const loadGame = () => read<Saved>('chips.solo.v1');
export const saveGame = (s: Saved | null) => write('chips.solo.v1', s);
export const loadSetup = () => read<SetupConfig>('chips.setup.v1');
export const saveSetup = (s: SetupConfig) => write('chips.setup.v1', s);
