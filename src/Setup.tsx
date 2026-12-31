import { useEffect, useState } from 'react';
import { createGame, type Game } from './engine';
import { toNumber, won } from './format';
import { defaultSides, SIDE_MAX, SIDE_NAMES, seatAngles, seatPositions } from './seats';
import { loadSetup, saveSetup, type SetupConfig } from './storage';

const DEFAULTS: SetupConfig = {
  names: ['', '', '', ''],
  chips: [10000, 10000, 10000, 10000],
  sides: defaultSides(4),
  sameChips: true,
  ante: 100,
  unit: 100,
  table: 'round',
  direction: 'cw',
};

function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input inputMode="numeric" value={value ? won(value) : ''} placeholder="0" onChange={(e) => onChange(toNumber(e.target.value))} />
    </label>
  );
}

type ChoiceProps<T extends string> = { label: string; value: T; options: [T, string][]; onChange: (v: T) => void };

function Choice<T extends string>({ label, value, options, onChange }: ChoiceProps<T>) {
  return (
    <div className="field" role="group" aria-label={label}>
      <span>{label}</span>
      <div className="segments">
        {options.map(([v, text]) => (
          <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>
        ))}
      </div>
    </div>
  );
}

type Props = { onBack: () => void; onStart: (g: Game) => void; replacing: boolean };

export default function Setup({ onBack, onStart, replacing }: Props) {
  const [c, setC] = useState<SetupConfig>(() => loadSetup() ?? DEFAULTS);
  const [error, setError] = useState('');
  useEffect(() => saveSetup(c), [c]);

  const n = c.names.length;
  const patch = (p: Partial<SetupConfig>) => {
    setError('');
    setC((old) => ({ ...old, ...p }));
  };
  const nameOf = (i: number) => c.names[i].trim() || `${i + 1}번`;
  const setAt = <T,>(list: T[], i: number, v: T) => list.map((x, k) => (k === i ? v : x));

  const resize = (count: number) => {
    const grow = <T,>(list: T[], v: T) => Array.from({ length: count }, (_, i) => list[i] ?? v);
    patch({ names: grow(c.names, ''), chips: grow(c.chips, c.chips[0]), sides: defaultSides(count) });
  };
  // 자리는 그대로 두고 앉은 사람만 바꾼다.
  const swap = (i: number, k: number) => {
    const sw = <T,>(list: T[]) => list.map((x, at) => (at === i ? list[k] : at === k ? list[i] : x));
    patch({ names: sw(c.names), chips: sw(c.chips) });
  };
  const setSide = (i: number, side: number) => {
    const order = c.names
      .map((_, k) => ({ k, side: k === i ? side : c.sides[k] }))
      .sort((a, b) => a.side - b.side || a.k - b.k);
    patch({ names: order.map((o) => c.names[o.k]), chips: order.map((o) => c.chips[o.k]), sides: order.map((o) => o.side) });
  };

  const angles = seatAngles(c.table, n, c.sides);
  const preview = seatPositions(c.table, angles, 300, 230, 14);

  const start = () => {
    try {
      const names = c.names.map((_, i) => nameOf(i));
      if (new Set(names).size < n) throw new Error('같은 이름이 있어요. 구분되게 바꿔 주세요.');
      const full = SIDE_MAX.findIndex((max, s) => c.table === 'square' && c.sides.filter((x) => x === s).length > max);
      if (full >= 0) throw new Error(`${SIDE_NAMES[full]}에는 ${SIDE_MAX[full]}명까지 앉을 수 있어요.`);
      onStart(
        createGame({
          mode: 'solo',
          hostId: null,
          table: c.table,
          direction: c.direction,
          ante: c.ante,
          unit: c.unit,
          players: names.map((name, i) => ({
            id: `p${i + 1}`,
            name,
            seatAngle: angles[i],
            chips: c.sameChips ? c.chips[0] : c.chips[i],
          })),
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <main className="page">
      <header className="bar">
        <h1>게임 준비</h1>
        <button className="btn quiet small" onClick={onBack}>뒤로</button>
      </header>

      <section>
        <h2>칩</h2>
        <Choice label="시작 칩" value={c.sameChips ? 'same' : 'each'} options={[['same', '모두 같게'], ['each', '따로 정하기']]} onChange={(v) => patch({ sameChips: v === 'same' })} />
        {c.sameChips && <NumberField label="한 사람당" value={c.chips[0]} onChange={(v) => patch({ chips: c.chips.map(() => v) })} />}
        <NumberField label="참가비 (매 판)" value={c.ante} onChange={(v) => patch({ ante: v })} />
        <NumberField label="기본 단위 (삥)" value={c.unit} onChange={(v) => patch({ unit: v })} />
      </section>

      <section>
        <h2>자리</h2>
        <Choice label="책상 모양" value={c.table} options={[['round', '원형'], ['square', '사각']]} onChange={(v) => patch({ table: v })} />
        <div className={`preview ${c.table}`} role="img" aria-label="자리 배치 미리보기">
          <div className="preview-phone">폰</div>
          {preview.map((p, i) => (
            <span key={i} style={{ transform: `translate(-50%, -50%) translate(${p.x}px, ${p.y}px)` }}>{nameOf(i)}</span>
          ))}
        </div>
        <p className="hint">그림 아래쪽이 폰 아래쪽이에요. 아래에서 시작해 시계방향 순서로 적어 주세요.</p>
        <ol className="people">
          {c.names.map((name, i) => (
            <li key={i}>
              <div className="person">
                <input aria-label={`${i + 1}번 이름`} value={name} maxLength={6} placeholder={`${i + 1}번`} onChange={(e) => patch({ names: setAt(c.names, i, e.target.value) })} />
                <button className="icon" aria-label={`${nameOf(i)} 앞 순서로`} disabled={i === 0} onClick={() => swap(i, i - 1)}>↑</button>
                <button className="icon" aria-label={`${nameOf(i)} 뒤 순서로`} disabled={i === n - 1} onClick={() => swap(i, i + 1)}>↓</button>
              </div>
              {!c.sameChips && <NumberField label="칩" value={c.chips[i]} onChange={(v) => patch({ chips: setAt(c.chips, i, v) })} />}
              {c.table === 'square' && (
                <Choice label="앉은 쪽" value={String(c.sides[i])} options={SIDE_NAMES.map((s, k): [string, string] => [String(k), s])} onChange={(v) => setSide(i, Number(v))} />
              )}
            </li>
          ))}
        </ol>
        <div className="pair">
          <button className="btn small" disabled={n <= 2} onClick={() => resize(n - 1)}>한 명 빼기</button>
          <button className="btn small" disabled={n >= 10} onClick={() => resize(n + 1)}>한 명 추가</button>
        </div>
      </section>

      <section>
        <h2>진행 방향</h2>
        <Choice label="배팅 순서" value={c.direction} options={[['cw', '시계방향'], ['ccw', '반시계방향']]} onChange={(v) => patch({ direction: v })} />
        <p className="hint">게임을 시작하면 바꿀 수 없어요.</p>
      </section>

      <div className="stack">
        <p className="hint">폰의 화면 자동 회전을 끄고, 책상 가운데에 눕혀 두세요.</p>
        {replacing && <p className="hint">시작하면 하던 게임은 지워져요.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" onClick={start}>게임 시작</button>
      </div>
    </main>
  );
}
