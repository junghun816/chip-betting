import { useEffect, useState } from 'react';
import type { Game } from './engine';
import Results from './Results';
import Setup from './Setup';
import Table from './Table';
import { loadGame, saveGame, type Saved } from './storage';

type View = 'home' | 'setup' | 'game';

export default function App() {
  const [saved, setSaved] = useState<Saved | null>(loadGame);
  const [view, setView] = useState<View>('home');
  useEffect(() => saveGame(saved), [saved]);

  const start = (game: Game) => {
    setSaved({ game, undo: [], ended: false });
    setView('game');
  };

  if (view === 'setup') return <Setup onBack={() => setView('home')} onStart={start} replacing={!!saved && !saved.ended} />;
  if (view === 'game' && saved?.ended) {
    return (
      <Results
        game={saved.game}
        onResume={() => setSaved({ ...saved, ended: false })}
        onHome={() => setView('home')}
        onNew={() => setView('setup')}
      />
    );
  }
  if (view === 'game' && saved) {
    return (
      <Table
        game={saved.game}
        canUndo={saved.undo.length > 0}
        onChange={(game) => setSaved((s) => s && { ...s, game, undo: [...s.undo, s.game].slice(-30) })}
        onUndo={() => setSaved((s) => (s?.undo.length ? { ...s, game: s.undo[s.undo.length - 1], undo: s.undo.slice(0, -1) } : s))}
        onEnd={(game) => setSaved((s) => s && { game, undo: [], ended: true })}
        onHome={() => setView('home')}
      />
    );
  }

  const playing = !!saved && !saved.ended;
  return (
    <main className="page home">
      <div className="home-chip" aria-hidden="true" />
      <h1>칩판</h1>
      <p className="lead">카드만 챙기세요. 칩은 폰에 있어요.</p>
      <div className="stack">
        {playing && <button className="btn primary" onClick={() => setView('game')}>하던 게임 이어하기</button>}
        <button className={`btn ${playing ? '' : 'primary'}`} onClick={() => setView('setup')}>
          혼자서
          <small>폰 하나를 가운데 두고</small>
        </button>
        <button className="btn" disabled>
          다같이
          <small>준비 중이에요</small>
        </button>
        {saved?.ended && <button className="btn quiet" onClick={() => setView('game')}>지난 게임 결과</button>}
      </div>
    </main>
  );
}
