import React, { useEffect, useRef, useState } from 'react';
import { Anchor, Flag, Timer } from 'lucide-react';
import { GameModeId } from '../../data/games';
import { multiplayerService } from '../../services/multiplayer';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult, PlayerScoreEntry } from './types';
import type { SkyhookController, SkyhookHudSnapshot, SkyhookPlayerHud } from './skyhook-capture/sceneEngine';

const KEYS = [
  { slotId: 1 as const, left: 'a', right: 'd', up: 'w', down: 's', act: ' ' },
  { slotId: 2 as const, left: 'arrowleft', right: 'arrowright', up: 'arrowup', down: 'arrowdown', act: 'enter' },
  { slotId: 3 as const, left: 'j', right: 'l', up: 'i', down: 'k', act: 'u' },
  { slotId: 4 as const, left: 'f', right: 'h', up: 't', down: 'g', act: 'r' },
];

export const SkyhookCaptureGame: React.FC<ActiveGameProps> = ({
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
  const ctrlRef = useRef<SkyhookController | null>(null);
  const reportedRef = useRef(false);
  const keysRef = useRef<Set<string>>(new Set());
  const ptrsRef = useRef<Map<number, { slotId: number; sx: number; sy: number }>>(new Map());
  const cbRef = useRef(onMatchComplete);
  cbRef.current = onMatchComplete;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const [paused, setPaused] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [hud, setHud] = useState<SkyhookHudSnapshot>({ phase: 'countdown', countdownValue: 3, timeRemaining: 65, players: [], event: null });
  const [result, setResult] = useState<MatchResult | null>(null);
  const hudRef = useRef(hud);
  hudRef.current = hud;

  useEffect(() => {
    let off = false;
    if (!mountRef.current) return;
    void (async () => {
      try {
        const m = await import('./skyhook-capture/sceneEngine');
        if (off || !mountRef.current) return;
        ctrlRef.current = m.createSkyhookEngine({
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
              scoreLabel: `${pl.captures} Cap · ${scores[pl.slotId] ?? pl.score} pts`,
              numericScore: scores[pl.slotId] ?? pl.score,
              isWinner: modeRef.current === '2v2' ? pl.team === wt : pl.slotId === wid,
            }));
            const mr: MatchResult = {
              headline:
                modeRef.current === '2v2'
                  ? `Team ${wt === 'A' ? 'A (P1+P3)' : 'B (P2+P4)'} Ruled the Skies!`
                  : `${entries.find((e) => e.slotId === wid)?.name ?? 'Pilot'} Captured the Sky Flag!`,
              subline: 'Floating island grapple match · Skyhook Capture',
              highlights: [`${cur.reduce((s, p) => s + p.captures, 0)} Flag Captures`],
              winningHumanIds: entries.filter((e) => e.isWinner && !e.isAi).map((e) => e.slotId),
              entries,
            };
            setResult(mr);
            cbRef.current(mr);
          },
          audio: {
            onGrapple: () => soundEngine.playRopeBounce(),
            onJump: () => soundEngine.playJump(),
            onSnag: () => soundEngine.playVaultCoin('diamond'),
            onSteal: () => soundEngine.playClash(1.1),
            onCapture: () => soundEngine.playBankPoints(),
            onFall: () => soundEngine.playWaterGeyser(),
            onCountdown: (g) => soundEngine.playCountdownTick(g),
            onVictory: () => soundEngine.playVictory(),
          },
        });
      } catch (e) {
        if (!off) setErr(e instanceof Error ? e.message : 'Unable to start sky arena.');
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

  const renderCorner = (pl: SkyhookPlayerHud) => (
    <div key={pl.slotId} className={`pointer-events-none fixed z-20 flex items-center gap-2 ${pos(pl.slotId)}`}>
      {!pl.isAi && (
        <button
          type="button"
          aria-label={`${pl.label} hold to grapple and drag to steer`}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            ptrsRef.current.set(e.pointerId, { slotId: pl.slotId, sx: e.clientX, sy: e.clientY });
            ctrlRef.current?.setPadInput(pl.slotId, true, 0, 0);
            ctrlRef.current?.setActionHold(pl.slotId, true);
          }}
          onPointerMove={(e) => {
            const info = ptrsRef.current.get(e.pointerId);
            if (!info || info.slotId !== pl.slotId) return;
            const dx = Math.max(-1, Math.min(1, (e.clientX - info.sx) / 42));
            const dy = Math.max(-1, Math.min(1, (e.clientY - info.sy) / 42));
            ctrlRef.current?.setPadInput(pl.slotId, true, dx, dy);
          }}
          onPointerUp={(e) => {
            ptrsRef.current.delete(e.pointerId);
            ctrlRef.current?.setPadInput(pl.slotId, false, 0, 0);
            ctrlRef.current?.setActionHold(pl.slotId, false);
          }}
          onPointerCancel={() => {
            ctrlRef.current?.setPadInput(pl.slotId, false, 0, 0);
            ctrlRef.current?.setActionHold(pl.slotId, false);
          }}
          className={`corner-pad-round p${pl.slotId} pointer-events-auto flex h-16 w-16 sm:h-20 sm:w-20 touch-none select-none flex-col items-center justify-center rounded-full border-3 shadow-lg active:scale-95`}
          style={{
            backgroundColor: pl.color,
            borderColor: pl.hasFlag ? '#fde047' : pl.isSwinging ? '#7dd3fc' : 'rgba(255,255,255,0.88)',
            color: pl.slotId === 4 ? '#422006' : pl.slotId === 3 ? '#052E16' : '#FFFFFF',
          }}
        >
          <Anchor className="h-5 w-5 sm:h-6 sm:w-6 stroke-[2.5]" />
          <span className="mt-0.5 text-[9px] font-black uppercase">{pl.isSwinging ? 'RELEASE' : 'SWING'}</span>
        </button>
      )}
      <div
        className="flex min-w-[96px] sm:min-w-[112px] flex-col rounded-2xl border-2 px-2.5 py-1.5 shadow-md"
        style={{ backgroundColor: 'rgba(12,32,58,0.9)', borderColor: pl.hasFlag ? '#fde047' : pl.color }}
      >
        <div className="flex items-center justify-between gap-2 text-[11px] font-black text-white">
          <span>
            {pl.label}
            {pl.isAi ? ' AI' : ''}
          </span>
          <span className="font-mono text-amber-300 tabular-nums">{pl.score}</span>
        </div>
        <div className="mt-1 flex items-center justify-between text-[10px] font-bold">
          <span className={pl.hasFlag ? 'inline-flex items-center gap-0.5 text-amber-300' : 'text-sky-200/75'}>
            {pl.hasFlag && <Flag className="h-2.5 w-2.5" />}
            {pl.hasFlag ? 'FLAG!' : pl.team === 'A' ? '← HOME' : 'HOME →'}
          </span>
          <span className="text-sky-200 tabular-nums">{pl.captures} Cap</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 h-[100dvh] w-full overflow-hidden bg-[#1e6091] select-none">
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />
      <div className="relative z-30">
        <GameTopBar
          title="Skyhook Capture"
          subtitle="Hold & drag pad to grapple-swing · Snatch the Sky Flag · Return home!"
          soundEnabled={soundEnabled}
          isPaused={paused}
          onToggleSound={onToggleSound}
          onTogglePause={togglePause}
          onRestart={restart}
          onExit={onExitLobby}
          centerHud={
            <div className="inline-flex items-center gap-1.5 rounded-xl border-2 border-amber-300/70 bg-[#102d4e] px-3 py-1 font-mono text-xs sm:text-sm font-black text-amber-200">
              <Timer className="h-3.5 w-3.5" />
              <span className="tabular-nums">{Math.ceil(hud.timeRemaining)}s</span>
            </div>
          }
        />
      </div>
      {hud.players.map(renderCorner)}
      {hud.event && hud.phase === 'playing' && (
        <div className="pointer-events-none fixed left-1/2 top-[76px] z-20 -translate-x-1/2">
          <div
            className="rounded-xl border-2 px-4 py-1 font-display text-sm font-black uppercase text-white shadow-lg"
            style={{ backgroundColor: 'rgba(12,32,58,0.92)', borderColor: hud.event.color }}
          >
            {hud.event.text}
          </div>
        </div>
      )}
      {hud.phase === 'countdown' && !paused && !err && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
          <div className="rounded-3xl border-4 border-amber-300 bg-[#0d2744]/92 px-8 py-5 text-center shadow-2xl">
            <div className="text-xs font-extrabold uppercase tracking-widest text-sky-300">Skyhook Capture</div>
            <div className="mt-1 font-display text-6xl font-black text-white tabular-nums">{hud.countdownValue > 0 ? hud.countdownValue : 'LAUNCH!'}</div>
            <div className="mt-2 text-xs font-bold text-amber-200">Hold to grapple overhead brass rings!</div>
          </div>
        </div>
      )}
      {err && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0d2744] p-6">
          <div className="max-w-sm rounded-2xl border-2 border-rose-500 bg-[#FAF7F0] p-6 text-center">
            <h2 className="font-display text-xl font-extrabold text-[#141824]">3D Sky Arena Unavailable</h2>
            <p className="mt-2 text-sm text-slate-700">{err}</p>
            <button type="button" onClick={onExitLobby} className="mt-4 rounded-xl bg-[#141824] px-5 py-2 text-sm font-bold text-white cursor-pointer">
              Back to Lobby
            </button>
          </div>
        </div>
      )}
      {paused && !result && <GamePauseOverlay gameTitle="Skyhook Capture" onResume={togglePause} onRestart={restart} onBackToLobby={onExitLobby} />}
      {result && <GameResultOverlay gameTitle="Skyhook Capture" result={result} onPlayAgain={restart} onSurpriseNext={onSurpriseNextGame} onBackToLobby={onExitLobby} />}
    </div>
  );
};
