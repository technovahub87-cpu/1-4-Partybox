import React, { useEffect, useRef, useState } from 'react';
import { Crown, Flame, Skull, Zap } from 'lucide-react';
import { GameModeId } from '../../data/games';
import { multiplayerService } from '../../services/multiplayer';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult, PlayerScoreEntry } from './types';
import type {
  MagmaSumoController,
  MagmaSumoHudSnapshot,
  MagmaSumoPlayerHud,
} from './magma-sumo/sceneEngine';

const KEY_MAPS = [
  { slotId: 1 as const, left: 'a', right: 'd', up: 'w', down: 's', charge: ' ' },
  { slotId: 2 as const, left: 'arrowleft', right: 'arrowright', up: 'arrowup', down: 'arrowdown', charge: 'enter' },
  { slotId: 3 as const, left: 'j', right: 'l', up: 'i', down: 'k', charge: 'u' },
  { slotId: 4 as const, left: 'f', right: 'h', up: 't', down: 'g', charge: 'r' },
];

export const MagmaSumoGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const { selectedMode } = useGameModeContext();
  const effectiveMode: GameModeId =
    selectedMode === '2v2'
      ? '2v2'
      : playerCount === 1
        ? '1p'
        : playerCount === 2
          ? '2p'
          : playerCount === 3
            ? '3p'
            : '4p';

  const roomState = multiplayerService.getState();
  const isOnlineGuest = roomState.active && !roomState.isHost;

  const mountRef = useRef<HTMLDivElement | null>(null);
  const ctrlRef = useRef<MagmaSumoController | null>(null);
  const reportedRef = useRef(false);
  const keysRef = useRef<Set<string>>(new Set());
  const pointersRef = useRef<Map<number, { slotId: number; sx: number; sy: number; startAt: number; moved: boolean }>>(
    new Map()
  );

  const onMatchCompleteRef = useRef(onMatchComplete);
  onMatchCompleteRef.current = onMatchComplete;
  const effectiveModeRef = useRef(effectiveMode);
  effectiveModeRef.current = effectiveMode;

  const [paused, setPaused] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hud, setHud] = useState<MagmaSumoHudSnapshot>({
    phase: 'countdown',
    round: 1,
    roundsToWin: 3,
    countdownValue: 3,
    roundElapsed: 0,
    arenaRadius: 11.4,
    players: [],
    teamAWins: 0,
    teamBWins: 0,
    event: null,
  });
  const [result, setResult] = useState<MatchResult | null>(null);
  const latestHudRef = useRef(hud);
  latestHudRef.current = hud;

  useEffect(() => {
    let cancelled = false;
    if (!mountRef.current) return;

    const boot = async () => {
      try {
        const mod = await import('./magma-sumo/sceneEngine');
        if (cancelled || !mountRef.current) return;
        const ctrl = mod.createMagmaSumoEngine({
          container: mountRef.current,
          mode: effectiveModeRef.current,
          onHudUpdate: (snap) => {
            if (!cancelled) setHud(snap);
          },
          onMatchEnd: (winnerSlotId, winnerTeam, scores) => {
            if (cancelled || reportedRef.current) return;
            reportedRef.current = true;
            const cur = latestHudRef.current.players;
            const entries: PlayerScoreEntry[] = cur.map((pl) => ({
              slotId: pl.slotId,
              name: pl.isAi ? `${pl.label} AI` : pl.label,
              isAi: pl.isAi,
              colorHex: pl.color,
              scoreLabel: `${pl.wins}W · ${scores[pl.slotId] ?? pl.score} pts`,
              numericScore: scores[pl.slotId] ?? pl.score,
              isWinner:
                effectiveModeRef.current === '2v2'
                  ? pl.team === winnerTeam
                  : pl.slotId === winnerSlotId,
            }));
            const matchResult: MatchResult = {
              headline:
                effectiveModeRef.current === '2v2'
                  ? `Team ${winnerTeam === 'A' ? 'A (P1+P3)' : 'B (P2+P4)'} Owns the Foundry!`
                  : `${entries.find((e) => e.slotId === winnerSlotId)?.name ?? 'Champion'} Rules the Ring!`,
              subline: 'Volcanic foundry sumo complete · Best-of-3 survival',
              highlights: [
                `${cur.reduce((s, p) => s + p.kos, 0)} Lava Ring-Outs`,
                `${latestHudRef.current.round} Intense Rounds`,
              ],
              winningHumanIds: entries.filter((e) => e.isWinner && !e.isAi).map((e) => e.slotId),
              entries,
            };
            setResult(matchResult);
            onMatchCompleteRef.current(matchResult);
          },
          audio: {
            onChargeSlam: () => soundEngine.playWrestleSlam(true),
            onFeint: () => soundEngine.playDash(),
            onClash: (heavy) => soundEngine.playBumperSmash(heavy),
            onRingOut: () => soundEngine.playShipExplosion(),
            onSlabDrop: () => soundEngine.playTowerTopple(),
            onRoundWin: () => soundEngine.playTrophy(),
            onCountdown: (go) => soundEngine.playCountdownTick(go),
            onVictory: () => soundEngine.playVictory(),
          },
        });
        ctrlRef.current = ctrl;
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Unable to start volcanic arena.');
        }
      }
    };

    void boot();
    return () => {
      cancelled = true;
      ctrlRef.current?.dispose();
      ctrlRef.current = null;
    };
  }, []);

  useEffect(() => {
    const sync = () => {
      const ctrl = ctrlRef.current;
      if (!ctrl) return;
      const ks = keysRef.current;
      for (const m of KEY_MAPS) {
        ctrl.setKeyInput(
          m.slotId,
          ks.has(m.left),
          ks.has(m.right),
          ks.has(m.up),
          ks.has(m.down),
          ks.has(m.charge)
        );
      }
    };
    const onDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      keysRef.current.add(k);
      sync();
    };
    const onUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
      sync();
    };
    const onBlur = () => {
      keysRef.current.clear();
      sync();
    };
    window.addEventListener('keydown', onDown, { passive: false });
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const handleTogglePause = () => {
    if (result || isOnlineGuest) return;
    setPaused((prev) => {
      const next = !prev;
      ctrlRef.current?.setPaused(next);
      return next;
    });
  };

  const handleRestart = () => {
    if (isOnlineGuest) return;
    reportedRef.current = false;
    setResult(null);
    setPaused(false);
    keysRef.current.clear();
    pointersRef.current.clear();
    ctrlRef.current?.restart();
  };

  const handlePadDown = (slotId: number, e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, {
      slotId,
      sx: e.clientX,
      sy: e.clientY,
      startAt: performance.now(),
      moved: false,
    });
    ctrlRef.current?.setPadInput(slotId, true, 0, 0);
  };

  const handlePadMove = (slotId: number, e: React.PointerEvent<HTMLButtonElement>) => {
    const info = pointersRef.current.get(e.pointerId);
    if (!info || info.slotId !== slotId) return;
    const rawX = e.clientX - info.sx;
    const rawY = e.clientY - info.sy;
    if (Math.hypot(rawX, rawY) > 10) info.moved = true;
    ctrlRef.current?.setPadInput(
      slotId,
      true,
      Math.max(-1, Math.min(1, rawX / 44)),
      Math.max(-1, Math.min(1, rawY / 44))
    );
  };

  const handlePadUp = (slotId: number, e: React.PointerEvent<HTMLButtonElement>) => {
    const info = pointersRef.current.get(e.pointerId);
    pointersRef.current.delete(e.pointerId);
    ctrlRef.current?.setPadInput(slotId, false, 0, 0);
    if (info && !info.moved && performance.now() - info.startAt < 280) {
      ctrlRef.current?.triggerFeint(slotId);
    }
  };

  const cornerPos = (slotId: number) => {
    switch (slotId) {
      case 1:
        return 'bottom-3 left-3 flex-row';
      case 2:
        return 'bottom-3 right-3 flex-row-reverse';
      case 3:
        return 'top-[68px] left-3 flex-row';
      default:
        return 'top-[68px] right-3 flex-row-reverse';
    }
  };

  const renderCorner = (pl: MagmaSumoPlayerHud) => (
    <div key={pl.slotId} className={`pointer-events-none fixed z-20 flex items-center gap-2 ${cornerPos(pl.slotId)}`}>
      {!pl.isAi && (
        <button
          type="button"
          aria-label={`${pl.label} sumo move and feint hop`}
          onPointerDown={(e) => handlePadDown(pl.slotId, e)}
          onPointerMove={(e) => handlePadMove(pl.slotId, e)}
          onPointerUp={(e) => handlePadUp(pl.slotId, e)}
          onPointerCancel={(e) => handlePadUp(pl.slotId, e)}
          className={`corner-pad-round p${pl.slotId} pointer-events-auto relative flex h-16 w-16 sm:h-20 sm:w-20 touch-none select-none flex-col items-center justify-center rounded-full border-3 shadow-lg active:scale-95`}
          style={{
            backgroundColor: pl.color,
            borderColor: pl.alive ? 'rgba(255,255,255,0.85)' : '#475569',
            opacity: pl.alive ? 1 : 0.45,
            color: pl.slotId === 4 ? '#422006' : pl.slotId === 3 ? '#052E16' : '#FFFFFF',
          }}
        >
          <Zap className="h-5 w-5 sm:h-6 sm:w-6 stroke-[2.5]" aria-hidden="true" />
          <span className="mt-0.5 text-[9px] sm:text-[10px] font-black uppercase tracking-tight">
            {pl.alive ? 'SLAM' : 'OUT'}
          </span>
        </button>
      )}

      <div
        className="flex min-w-[96px] sm:min-w-[112px] flex-col rounded-2xl border-2 px-2.5 py-1.5 shadow-md"
        style={{ backgroundColor: 'rgba(28, 12, 12, 0.9)', borderColor: pl.alive ? pl.color : '#64748b' }}
      >
        <div className="flex items-center justify-between gap-2 text-[11px] font-black text-white">
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: pl.color }} />
            {pl.label}
            {pl.isAi ? ' AI' : ''}
          </span>
          <span className="font-mono text-amber-300 tabular-nums">{pl.score}</span>
        </div>

        {/* Round win crown pips */}
        <div className="mt-1 flex items-center justify-between">
          <div className="flex items-center gap-1">
            {Array.from({ length: hud.roundsToWin }).map((_, i) => (
              <Crown
                key={i}
                className={`h-3 w-3 ${i < pl.wins ? 'text-amber-400 fill-amber-400' : 'text-slate-600'}`}
                aria-hidden="true"
              />
            ))}
          </div>
          <span className={`inline-flex items-center gap-0.5 text-[10px] font-bold ${pl.alive ? 'text-emerald-300' : 'text-rose-400'}`}>
            {pl.alive ? `${pl.kos} KO` : <><Skull className="h-2.5 w-2.5" />OUT</>}
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 h-[100dvh] w-full overflow-hidden bg-[#280b0e] select-none">
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      <div className="relative z-30">
        <GameTopBar
          title="Magma Sumo"
          subtitle="Drag pad or WASD to move · Tap to Feint · Hold Space to Charge Slam"
          soundEnabled={soundEnabled}
          isPaused={paused}
          onToggleSound={onToggleSound}
          onTogglePause={handleTogglePause}
          onRestart={handleRestart}
          onExit={onExitLobby}
          centerHud={
            <div className="inline-flex items-center gap-2 rounded-xl border-2 border-orange-500/70 bg-[#230c0c] px-3 py-1 font-mono text-xs sm:text-sm font-black text-amber-300 shadow-sm">
              <Flame className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />
              <span className="tabular-nums">R{hud.round}</span>
              <span className="text-[11px] text-orange-200 tabular-nums">
                · {hud.arenaRadius.toFixed(1)}m
              </span>
            </div>
          }
        />
      </div>

      {hud.players.map(renderCorner)}

      {hud.event && (hud.phase === 'playing' || hud.phase === 'round_end') && (
        <div className="pointer-events-none fixed left-1/2 top-[76px] z-20 -translate-x-1/2">
          <div
            className="rounded-xl border-2 px-4 py-1 font-display text-sm sm:text-base font-black uppercase tracking-wide text-white shadow-lg"
            style={{ backgroundColor: 'rgba(28, 10, 10, 0.92)', borderColor: hud.event.color }}
          >
            {hud.event.text}
          </div>
        </div>
      )}

      {hud.phase === 'countdown' && !paused && !loadError && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
          <div className="rounded-3xl border-4 border-orange-500 bg-[#210909]/92 px-8 py-5 text-center shadow-2xl">
            <div className="text-xs font-extrabold uppercase tracking-widest text-orange-300">
              Magma Sumo · Round {hud.round}
            </div>
            <div className="mt-1 font-display text-6xl font-black text-white tabular-nums">
              {hud.countdownValue > 0 ? hud.countdownValue : 'SLAM!'}
            </div>
            <div className="mt-2 text-xs font-bold text-amber-100">
              Knock rivals off the crumbling basalt ring!
            </div>
          </div>
        </div>
      )}

      {loadError && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#280b0e] p-6">
          <div className="max-w-sm rounded-2xl border-2 border-rose-500 bg-[#FAF7F0] p-6 text-center shadow-2xl">
            <h2 className="font-display text-xl font-extrabold text-[#141824]">3D Foundry Unavailable</h2>
            <p className="mt-2 text-sm text-slate-700">{loadError}</p>
            <button
              type="button"
              onClick={onExitLobby}
              className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#141824] px-5 py-2 font-display text-sm font-bold text-white cursor-pointer"
            >
              Back to Lobby
            </button>
          </div>
        </div>
      )}

      {paused && !result && (
        <GamePauseOverlay
          gameTitle="Magma Sumo"
          onResume={handleTogglePause}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Magma Sumo"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
