import React, { useEffect, useRef, useState } from 'react';
import { ShieldCheck, Timer, Zap } from 'lucide-react';
import { GameModeId } from '../../data/games';
import { multiplayerService } from '../../services/multiplayer';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult, PlayerScoreEntry } from './types';
import type { ReactorController, ReactorHudSnapshot, ReactorPlayerHud } from './reactor-defuse/sceneEngine';

const KEYS = [
  { slotId: 1 as const, left: 'a', right: 'd', up: 'w', down: 's', act: ' ' },
  { slotId: 2 as const, left: 'arrowleft', right: 'arrowright', up: 'arrowup', down: 'arrowdown', act: 'enter' },
  { slotId: 3 as const, left: 'j', right: 'l', up: 'i', down: 'k', act: 'u' },
  { slotId: 4 as const, left: 'f', right: 'h', up: 't', down: 'g', act: 'r' },
];

export const ReactorDefuseGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const { selectedMode } = useGameModeContext();
  const mode: GameModeId = selectedMode === '2v2' ? '2v2' : playerCount === 1 ? '1p' : playerCount === 2 ? '2p' : playerCount === 3 ? '3p' : '4p';
  const roomState = multiplayerService.getState();
  const isGuest = roomState.active && !roomState.isHost;

  const mountRef = useRef<HTMLDivElement | null>(null);
  const ctrlRef = useRef<ReactorController | null>(null);
  const reportedRef = useRef(false);
  const keysRef = useRef<Set<string>>(new Set());
  const ptrsRef = useRef<Map<number, { slotId: number; sx: number; sy: number; t: number; moved: boolean }>>(new Map());
  const cbRef = useRef(onMatchComplete);
  cbRef.current = onMatchComplete;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const [paused, setPaused] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [hud, setHud] = useState<ReactorHudSnapshot>({
    phase: 'countdown',
    countdownValue: 3,
    timeRemaining: 60,
    stability: 35,
    activeConsoleLabel: 'ALPHA',
    activeConsoleColor: '#ff3b5c',
    players: [],
    event: null,
  });
  const [result, setResult] = useState<MatchResult | null>(null);
  const hudRef = useRef(hud);
  hudRef.current = hud;

  useEffect(() => {
    let off = false;
    if (!mountRef.current) return;
    void (async () => {
      try {
        const m = await import('./reactor-defuse/sceneEngine');
        if (off || !mountRef.current) return;
        ctrlRef.current = m.createReactorEngine({
          container: mountRef.current,
          mode: modeRef.current,
          onHudUpdate: (s) => {
            if (!off) setHud(s);
          },
          onMatchEnd: (wid, wt, scores) => {
            if (off || reportedRef.current) return;
            reportedRef.current = true;
            const cur = hudRef.current.players;
            const entries: PlayerScoreEntry[] = cur.map((pl) => ({
              slotId: pl.slotId,
              name: pl.isAi ? `${pl.label} AI` : pl.label,
              isAi: pl.isAi,
              colorHex: pl.color,
              scoreLabel: `${pl.defuses} Locks · ${scores[pl.slotId] ?? pl.score} pts`,
              numericScore: scores[pl.slotId] ?? pl.score,
              isWinner: modeRef.current === '2v2' ? pl.team === wt : pl.slotId === wid,
            }));
            const mr: MatchResult = {
              headline:
                modeRef.current === '2v2'
                  ? `Team ${wt === 'A' ? 'A (P1+P3)' : 'B (P2+P4)'} Saved the Reactor!`
                  : `${entries.find((e) => e.slotId === wid)?.name ?? 'Engineer'} Led the Defuse!`,
              subline: `Core stability ${hudRef.current.stability}% · Reactor Defuse`,
              highlights: [`${cur.reduce((s, p) => s + p.defuses, 0)} Sequence Consoles Locked`],
              winningHumanIds: entries.filter((e) => e.isWinner && !e.isAi).map((e) => e.slotId),
              entries,
            };
            setResult(mr);
            cbRef.current(mr);
          },
          audio: {
            onLock: () => soundEngine.playBankPoints(),
            onZap: () => soundEngine.playLaserZap(),
            onVentWarn: () => soundEngine.playHazardWarn(),
            onVentBurst: () => soundEngine.playWaterGeyser(),
            onCountdown: (g) => soundEngine.playCountdownTick(g),
            onVictory: () => soundEngine.playVictory(),
          },
        });
      } catch (e) {
        if (!off) setErr(e instanceof Error ? e.message : 'Unable to start reactor chamber.');
      }
    })();
    return () => {
      off = true;
      ctrlRef.current?.dispose();
      ctrlRef.current = null;
    };
  }, []);

  useEffect(() => {
    const sync = () => {
      const c = ctrlRef.current;
      if (!c) return;
      const k = keysRef.current;
      for (const m of KEYS) {
        c.setKeyInput(m.slotId, k.has(m.left), k.has(m.right), k.has(m.up), k.has(m.down), k.has(m.act));
      }
    };
    const dn = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      keysRef.current.add(k);
      sync();
    };
    const up = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
      sync();
    };
    const bl = () => {
      keysRef.current.clear();
      sync();
    };
    window.addEventListener('keydown', dn, { passive: false });
    window.addEventListener('keyup', up);
    window.addEventListener('blur', bl);
    return () => {
      window.removeEventListener('keydown', dn);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', bl);
    };
  }, []);

  const togglePause = () => {
    if (result || isGuest) return;
    setPaused((p) => {
      const n = !p;
      ctrlRef.current?.setPaused(n);
      return n;
    });
  };
  const restart = () => {
    if (isGuest) return;
    reportedRef.current = false;
    setResult(null);
    setPaused(false);
    keysRef.current.clear();
    ptrsRef.current.clear();
    ctrlRef.current?.restart();
  };

  const pos = (id: number) =>
    id === 1 ? 'bottom-3 left-3 flex-row' : id === 2 ? 'bottom-3 right-3 flex-row-reverse' : id === 3 ? 'top-[68px] left-3 flex-row' : 'top-[68px] right-3 flex-row-reverse';

  const renderCorner = (pl: ReactorPlayerHud) => (
    <div key={pl.slotId} className={`pointer-events-none fixed z-20 flex items-center gap-2 ${pos(pl.slotId)}`}>
      {!pl.isAi && (
        <button
          type="button"
          aria-label={`${pl.label} drag to move and tap to lock console or sabotage`}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            ptrsRef.current.set(e.pointerId, { slotId: pl.slotId, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false });
            ctrlRef.current?.setPadInput(pl.slotId, true, 0, 0);
          }}
          onPointerMove={(e) => {
            const info = ptrsRef.current.get(e.pointerId);
            if (!info || info.slotId !== pl.slotId) return;
            const rx = e.clientX - info.sx;
            const ry = e.clientY - info.sy;
            if (Math.hypot(rx, ry) > 10) info.moved = true;
            ctrlRef.current?.setPadInput(pl.slotId, true, Math.max(-1, Math.min(1, rx / 42)), Math.max(-1, Math.min(1, ry / 42)));
          }}
          onPointerUp={(e) => {
            const info = ptrsRef.current.get(e.pointerId);
            ptrsRef.current.delete(e.pointerId);
            ctrlRef.current?.setPadInput(pl.slotId, false, 0, 0);
            if (info && !info.moved && performance.now() - info.t < 280) {
              ctrlRef.current?.triggerAction(pl.slotId);
            }
          }}
          onPointerCancel={() => ctrlRef.current?.setPadInput(pl.slotId, false, 0, 0)}
          className={`corner-pad-round p${pl.slotId} pointer-events-auto flex h-16 w-16 sm:h-20 sm:w-20 touch-none select-none flex-col items-center justify-center rounded-full border-3 shadow-lg active:scale-95`}
          style={{
            backgroundColor: pl.color,
            borderColor: pl.stunned ? '#facc15' : 'rgba(255,255,255,0.88)',
            color: pl.slotId === 4 ? '#422006' : pl.slotId === 3 ? '#052E16' : '#FFFFFF',
          }}
        >
          <Zap className="h-5 w-5 sm:h-6 sm:w-6 stroke-[2.5]" />
          <span className="mt-0.5 text-[9px] font-black uppercase">{pl.stunned ? 'ZAPPED' : 'LOCK/ZAP'}</span>
        </button>
      )}
      <div
        className="flex min-w-[96px] sm:min-w-[112px] flex-col rounded-2xl border-2 px-2.5 py-1.5 shadow-md"
        style={{ backgroundColor: 'rgba(10,20,34,0.9)', borderColor: pl.stunned ? '#facc15' : pl.color }}
      >
        <div className="flex items-center justify-between gap-2 text-[11px] font-black text-white">
          <span>
            {pl.label}
            {pl.isAi ? ' AI' : ''}
          </span>
          <span className="font-mono text-sky-300 tabular-nums">{pl.score}</span>
        </div>
        <div className="mt-1 flex items-center justify-between text-[10px] font-bold">
          <span className="inline-flex items-center gap-0.5 text-sky-200">
            <ShieldCheck className="h-2.5 w-2.5" />
            {pl.defuses} Locks
          </span>
          <span className={pl.stunned ? 'text-amber-300' : 'text-emerald-300'}>{pl.stunned ? 'STUN!' : 'OK'}</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 h-[100dvh] w-full overflow-hidden bg-[#09131f] select-none">
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />
      <div className="relative z-30">
        <GameTopBar
          title="Reactor Defuse"
          subtitle="Race to the glowing console · Tap to lock or sabotage rivals!"
          soundEnabled={soundEnabled}
          isPaused={paused}
          onToggleSound={onToggleSound}
          onTogglePause={togglePause}
          onRestart={restart}
          onExit={onExitLobby}
          centerHud={
            <div className="inline-flex items-center gap-2 rounded-xl border-2 bg-[#0d1c2e] px-3 py-1 font-mono text-xs sm:text-sm font-black" style={{ borderColor: hud.activeConsoleColor }}>
              <span className="text-white tabular-nums">{hud.stability}%</span>
              <span className="h-3 w-px bg-white/25" />
              <span className="inline-flex items-center gap-1 text-sky-200 tabular-nums">
                <Timer className="h-3.5 w-3.5" />
                {Math.ceil(hud.timeRemaining)}s
              </span>
            </div>
          }
        />
      </div>
      {hud.players.map(renderCorner)}
      {hud.event && hud.phase === 'playing' && (
        <div className="pointer-events-none fixed left-1/2 top-[76px] z-20 -translate-x-1/2">
          <div
            className="rounded-xl border-2 px-4 py-1 font-display text-sm font-black uppercase text-white shadow-lg"
            style={{ backgroundColor: 'rgba(10,20,34,0.92)', borderColor: hud.event.color }}
          >
            {hud.event.text}
          </div>
        </div>
      )}
      {hud.phase === 'countdown' && !paused && !err && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
          <div className="rounded-3xl border-4 border-sky-400 bg-[#0b1828]/92 px-8 py-5 text-center shadow-2xl">
            <div className="text-xs font-extrabold uppercase tracking-widest text-sky-300">Reactor Defuse</div>
            <div className="mt-1 font-display text-6xl font-black text-white tabular-nums">{hud.countdownValue > 0 ? hud.countdownValue : 'DEFUSE!'}</div>
            <div className="mt-2 text-xs font-bold text-sky-100">Lock glowing consoles & dodge steam vents!</div>
          </div>
        </div>
      )}
      {err && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#09131f] p-6">
          <div className="max-w-sm rounded-2xl border-2 border-rose-500 bg-[#FAF7F0] p-6 text-center">
            <h2 className="font-display text-xl font-extrabold text-[#141824]">3D Reactor Unavailable</h2>
            <p className="mt-2 text-sm text-slate-700">{err}</p>
            <button type="button" onClick={onExitLobby} className="mt-4 rounded-xl bg-[#141824] px-5 py-2 text-sm font-bold text-white cursor-pointer">
              Back to Lobby
            </button>
          </div>
        </div>
      )}
      {paused && !result && <GamePauseOverlay gameTitle="Reactor Defuse" onResume={togglePause} onRestart={restart} onBackToLobby={onExitLobby} />}
      {result && <GameResultOverlay gameTitle="Reactor Defuse" result={result} onPlayAgain={restart} onSurpriseNext={onSurpriseNextGame} onBackToLobby={onExitLobby} />}
    </div>
  );
};
