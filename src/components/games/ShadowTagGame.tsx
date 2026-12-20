import React, { useEffect, useRef, useState } from 'react';
import { Crown, Eye, Flame, Ghost, Radio, Timer, Wind } from 'lucide-react';
import { GameModeId } from '../../data/games';
import { multiplayerService } from '../../services/multiplayer';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult, PlayerScoreEntry } from './types';
import type {
  ShadowTagController,
  ShadowTagHudSnapshot,
  ShadowTagPlayerHud,
} from './shadow-tag/sceneEngine';

const KEY_MAPS = [
  { slotId: 1 as const, left: 'a', right: 'd', up: 'w', down: 's', action: ' ' },
  { slotId: 2 as const, left: 'arrowleft', right: 'arrowright', up: 'arrowup', down: 'arrowdown', action: 'enter' },
  { slotId: 3 as const, left: 'j', right: 'l', up: 'i', down: 'k', action: 'u' },
  { slotId: 4 as const, left: 'f', right: 'h', up: 't', down: 'g', action: 'r' },
];

export const ShadowTagGame: React.FC<ActiveGameProps> = ({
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
  const ctrlRef = useRef<ShadowTagController | null>(null);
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
  const [hud, setHud] = useState<ShadowTagHudSnapshot>({
    phase: 'countdown',
    countdownValue: 3,
    timeRemaining: 60,
    frenzy: false,
    players: [],
    teamAScore: 0,
    teamBScore: 0,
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
        const mod = await import('./shadow-tag/sceneEngine');
        if (cancelled || !mountRef.current) return;
        const ctrl = mod.createShadowTagEngine({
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
              scoreLabel: `${scores[pl.slotId] ?? pl.score} pts`,
              numericScore: scores[pl.slotId] ?? pl.score,
              isWinner:
                effectiveModeRef.current === '2v2'
                  ? pl.team === winnerTeam
                  : pl.slotId === winnerSlotId,
            }));
            const matchResult: MatchResult = {
              headline:
                effectiveModeRef.current === '2v2'
                  ? `Team ${winnerTeam === 'A' ? 'A (P1+P3)' : 'B (P2+P4)'} Rules the Night!`
                  : `${entries.find((e) => e.slotId === winnerSlotId)?.name ?? 'Phantom'} Wins!`,
              subline: 'Moonlit rooftop chase complete · Shadow Tag',
              highlights: [
                `${cur.reduce((s, p) => s + p.tags, 0)} Rooftop Tags`,
                `${entries.reduce((s, e) => s + e.numericScore, 0)} Total Points`,
              ],
              winningHumanIds: entries.filter((e) => e.isWinner && !e.isAi).map((e) => e.slotId),
              entries,
            };
            setResult(matchResult);
            onMatchCompleteRef.current(matchResult);
          },
          audio: {
            onDash: () => soundEngine.playDash(),
            onSmoke: () => soundEngine.playSplash(),
            onPulse: () => soundEngine.playPrismBeam(),
            onTag: (spot) => soundEngine.playClash(spot ? 1.4 : 1.0),
            onSpotlightCatch: () => soundEngine.playHazardWarn(),
            onCountdown: (go) => soundEngine.playCountdownTick(go),
            onFrenzy: () => soundEngine.playFrenzyAlert(),
            onVictory: () => soundEngine.playVictory(),
          },
        });
        ctrlRef.current = ctrl;
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Unable to start 3D rooftop arena.');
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
          ks.has(m.action)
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
    const dx = Math.max(-1, Math.min(1, rawX / 44));
    const dy = Math.max(-1, Math.min(1, rawY / 44));
    ctrlRef.current?.setPadInput(slotId, true, dx, dy);
  };

  const handlePadUp = (slotId: number, e: React.PointerEvent<HTMLButtonElement>) => {
    const info = pointersRef.current.get(e.pointerId);
    pointersRef.current.delete(e.pointerId);
    ctrlRef.current?.setPadInput(slotId, false, 0, 0);
    if (info && !info.moved && performance.now() - info.startAt < 280) {
      ctrlRef.current?.triggerAction(slotId);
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

  const renderCorner = (pl: ShadowTagPlayerHud) => {
    const cdPct = pl.abilityMaxCooldown > 0 ? Math.max(0, 1 - pl.abilityCooldown / pl.abilityMaxCooldown) : 1;
    const ready = pl.abilityCooldown <= 0.05;

    return (
      <div key={pl.slotId} className={`pointer-events-none fixed z-20 flex items-center gap-2 ${cornerPos(pl.slotId)}`}>
        {!pl.isAi && (
          <button
            type="button"
            aria-label={`${pl.label} move and ${pl.isHunter ? 'sonar pulse' : 'smoke dash'}`}
            onPointerDown={(e) => handlePadDown(pl.slotId, e)}
            onPointerMove={(e) => handlePadMove(pl.slotId, e)}
            onPointerUp={(e) => handlePadUp(pl.slotId, e)}
            onPointerCancel={(e) => handlePadUp(pl.slotId, e)}
            className={`corner-pad-round p${pl.slotId} pointer-events-auto relative flex h-16 w-16 sm:h-20 sm:w-20 touch-none select-none flex-col items-center justify-center rounded-full border-3 shadow-lg active:scale-95`}
            style={{
              backgroundColor: pl.color,
              borderColor: pl.isHunter ? '#fbbf24' : 'rgba(255,255,255,0.85)',
              color: pl.slotId === 4 ? '#422006' : pl.slotId === 3 ? '#052E16' : '#FFFFFF',
            }}
          >
            {pl.isHunter ? (
              <Radio className="h-5 w-5 sm:h-6 sm:w-6 stroke-[2.5]" aria-hidden="true" />
            ) : (
              <Wind className="h-5 w-5 sm:h-6 sm:w-6 stroke-[2.5]" aria-hidden="true" />
            )}
            <span className="mt-0.5 text-[9px] sm:text-[10px] font-black uppercase tracking-tight">
              {ready ? (pl.isHunter ? 'PULSE' : 'SMOKE') : `${pl.abilityCooldown.toFixed(1)}s`}
            </span>
          </button>
        )}

        <div
          className="flex min-w-[82px] sm:min-w-[96px] flex-col rounded-xl border-2 px-2 py-1 shadow-md"
          style={{ backgroundColor: 'rgba(12, 18, 36, 0.9)', borderColor: pl.isHunter ? '#fbbf24' : pl.color }}
        >
          <div className="flex items-center justify-between gap-2 text-[11px] font-black text-white">
            <span className="flex items-center gap-1">
              {pl.isHunter ? (
                <Crown className="h-3 w-3 text-amber-400" aria-hidden="true" />
              ) : (
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: pl.color }} />
              )}
              {pl.label}
              {pl.isAi ? ' AI' : ''}
            </span>
            <span className="font-mono text-amber-300 tabular-nums">{pl.score}</span>
          </div>

          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full transition-all duration-100"
              style={{ width: `${cdPct * 100}%`, backgroundColor: pl.isHunter ? '#fbbf24' : '#a78bfa' }}
            />
          </div>

          <div className="mt-0.5 flex items-center justify-between text-[10px] font-bold">
            <span className={pl.isHunter ? 'text-amber-300' : pl.isHidden ? 'text-violet-300' : pl.isRevealed ? 'text-rose-300' : 'text-slate-300'}>
              {pl.isHunter ? 'HUNTER' : pl.isHidden ? (
                <span className="inline-flex items-center gap-0.5"><Ghost className="h-2.5 w-2.5" />HIDDEN</span>
              ) : pl.isRevealed ? (
                <span className="inline-flex items-center gap-0.5"><Eye className="h-2.5 w-2.5" />SPOTTED</span>
              ) : 'RUNNER'}
            </span>
            <span className="text-slate-400 tabular-nums">{pl.tags} tag</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 h-[100dvh] w-full overflow-hidden bg-[#0c142b] select-none">
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      <div className="relative z-30">
        <GameTopBar
          title="Shadow Tag"
          subtitle="Move & tap for Pulse or Smoke"
          soundEnabled={soundEnabled}
          isPaused={paused}
          onToggleSound={onToggleSound}
          onTogglePause={handleTogglePause}
          onRestart={handleRestart}
          onExit={onExitLobby}
          centerHud={
            <div
              className={`inline-flex items-center gap-2 rounded-xl border-2 px-3 py-1 font-mono text-xs sm:text-sm font-black shadow-sm ${
                hud.frenzy ? 'border-amber-400 bg-amber-600 text-white' : 'border-violet-400/60 bg-[#111830] text-violet-200'
              }`}
            >
              {hud.frenzy ? <Flame className="h-3.5 w-3.5 animate-pulse" /> : <Timer className="h-3.5 w-3.5" />}
              <span className="tabular-nums">{Math.ceil(hud.timeRemaining)}s</span>
              {effectiveMode === '2v2' && (
                <span className="ml-1 border-l border-white/20 pl-2 text-[11px]">
                  A:{hud.teamAScore} · B:{hud.teamBScore}
                </span>
              )}
            </div>
          }
        />
      </div>

      {hud.players.map(renderCorner)}

      {hud.event && hud.phase === 'playing' && (
        <div className="pointer-events-none fixed left-1/2 top-[76px] z-20 -translate-x-1/2">
          <div
            className="rounded-xl border-2 px-4 py-1 font-display text-sm sm:text-base font-black uppercase tracking-wide text-white shadow-lg"
            style={{ backgroundColor: 'rgba(12, 18, 36, 0.92)', borderColor: hud.event.color }}
          >
            {hud.event.text}
          </div>
        </div>
      )}

      {hud.phase === 'countdown' && !paused && !loadError && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
          <div className="px-4 text-center">
            <div className="inline-block rounded-full border border-violet-400/70 bg-[#0d142c]/70 px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-widest text-violet-300">
              Shadow Tag · Moonlit Rooftops
            </div>
            <div
              className="mt-1 font-display text-7xl sm:text-8xl font-black text-white tabular-nums"
              style={{ textShadow: '0 6px 0 rgba(13,20,44,0.9), 0 0 26px rgba(167,139,250,0.65)' }}
            >
              {hud.countdownValue > 0 ? hud.countdownValue : 'RUN!'}
            </div>
            <div className="mt-1 inline-block rounded-full bg-[#0d142c]/65 px-3 py-0.5 text-[11px] font-bold text-slate-100">
              Hide in purple shadow alcoves · Dodge searchlights!
            </div>
          </div>
        </div>
      )}

      {loadError && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0c142b] p-6">
          <div className="max-w-sm rounded-2xl border-2 border-rose-500 bg-[#FAF7F0] p-6 text-center shadow-2xl">
            <h2 className="font-display text-xl font-extrabold text-[#141824]">3D Rooftops Unavailable</h2>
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
          gameTitle="Shadow Tag"
          onResume={handleTogglePause}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Shadow Tag"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
