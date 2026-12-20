import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, Flame, Shield, Sparkles, Timer } from 'lucide-react';
import { GameModeId } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult, PlayerScoreEntry } from './types';
import type { CannonClashController, CannonHudSnapshot, HudPlayerSnapshot } from './cannon-clash/sceneEngine';

const POWERUP_COLORS: Record<string, string> = {
  triple: '#f59e0b',
  giant: '#f97316',
  rapid: '#06b6d4',
  repair: '#22c55e',
};

const KEY_MAPS: Array<{
  slotId: 1 | 2 | 3 | 4;
  left: string;
  right: string;
  up: string;
  down: string;
  fire: string;
}> = [
  { slotId: 1, left: 'a', right: 'd', up: 'w', down: 's', fire: ' ' },
  { slotId: 2, left: 'arrowleft', right: 'arrowright', up: 'arrowup', down: 'arrowdown', fire: 'enter' },
  { slotId: 3, left: 'j', right: 'l', up: 'i', down: 'k', fire: 'u' },
  { slotId: 4, left: 'f', right: 'h', up: 't', down: 'g', fire: 'r' },
];

export const CannonClashGame: React.FC<ActiveGameProps> = ({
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

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<CannonClashController | null>(null);
  const reportedRef = useRef(false);
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const activePointersRef = useRef<Map<number, { slotId: number; startX: number; startY: number }>>(
    new Map()
  );

  const onMatchCompleteRef = useRef(onMatchComplete);
  onMatchCompleteRef.current = onMatchComplete;
  const effectiveModeRef = useRef(effectiveMode);
  effectiveModeRef.current = effectiveMode;

  const [paused, setPaused] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hud, setHud] = useState<CannonHudSnapshot>({
    phase: 'countdown',
    countdownValue: 3,
    timeRemaining: 65,
    overdrive: false,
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
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const boot = async () => {
      try {
        const mod = await import('./cannon-clash/sceneEngine');
        if (cancelled || !canvasMountRef.current) return;

        const ctrl = mod.createCannonClashEngine({
          container: canvasMountRef.current,
          mode: effectiveModeRef.current,
          onHudUpdate: (snapshot) => {
            if (!cancelled) setHud(snapshot);
          },
          onMatchEnd: (winnerSlotId, winnerTeam, scores) => {
            if (cancelled || reportedRef.current) return;
            reportedRef.current = true;

            const currentPlayers = latestHudRef.current.players;
            const entries: PlayerScoreEntry[] = currentPlayers.map((pl) => {
              const isWin =
                effectiveModeRef.current === '2v2'
                  ? pl.team === winnerTeam
                  : pl.slotId === winnerSlotId;
              const numScore = scores[pl.slotId] ?? pl.score;
              return {
                slotId: pl.slotId as 1 | 2 | 3 | 4,
                name: pl.isAi ? `${pl.name} AI` : pl.name,
                isAi: pl.isAi,
                colorHex: pl.color,
                scoreLabel: `${numScore} pts`,
                numericScore: numScore,
                isWinner: isWin,
              };
            });

            const winningHumanIds = entries
              .filter((e) => e.isWinner && !e.isAi)
              .map((e) => e.slotId);

            const headline =
              effectiveModeRef.current === '2v2'
                ? `Team ${winnerTeam === 'A' ? 'A (P1+P3)' : 'B (P2+P4)'} Rules the Sea!`
                : `${entries.find((e) => e.slotId === winnerSlotId)?.name ?? 'Champion'} Wins!`;

            const matchResult: MatchResult = {
              headline,
              subline: 'Fortress siege complete · High-seas artillery duel',
              highlights: [
                `${entries.reduce((s, e) => s + e.numericScore, 0)} Total Points`,
                `${currentPlayers.reduce((s, p) => s + p.kos, 0)} Cannon KOs`,
              ],
              winningHumanIds,
              entries,
            };

            setResult(matchResult);
            onMatchCompleteRef.current(matchResult);
          },
          audio: {
            onFire: (isMega) => {
              if (isMega) soundEngine.playNavalCannon();
              else soundEngine.playCannonFire();
            },
            onHit: (isDirect, isKo) => {
              if (isKo) soundEngine.playShipExplosion();
              else if (isDirect) soundEngine.playBombHit();
              else soundEngine.playBumperSmash(false);
            },
            onSplash: () => soundEngine.playWaterGeyser(),
            onPowerUp: () => soundEngine.playPowerUp(),
            onBastionBreak: () => soundEngine.playBumperSmash(true),
            onCountdown: (go) => soundEngine.playCountdownTick(go),
            onOverdrive: () => soundEngine.playFrenzyAlert(),
            onVictory: () => soundEngine.playVictory(),
          },
        });

        controllerRef.current = ctrl;
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : 'Unable to initialize 3D WebGL arena.'
          );
        }
      }
    };

    void boot();

    return () => {
      cancelled = true;
      controllerRef.current?.dispose();
      controllerRef.current = null;
    };
  }, []);

  // Keyboard aiming & hold-to-charge controls for all 4 player decks
  useEffect(() => {
    const syncKeys = () => {
      const ctrl = controllerRef.current;
      if (!ctrl) return;
      const pressed = pressedKeysRef.current;
      for (const m of KEY_MAPS) {
        ctrl.setKeyInput(
          m.slotId,
          pressed.has(m.left),
          pressed.has(m.right),
          pressed.has(m.up),
          pressed.has(m.down),
          pressed.has(m.fire)
        );
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
        e.preventDefault();
      }
      pressedKeysRef.current.add(k);
      syncKeys();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      pressedKeysRef.current.delete(e.key.toLowerCase());
      syncKeys();
    };

    const onBlur = () => {
      pressedKeysRef.current.clear();
      syncKeys();
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const handleTogglePause = () => {
    if (result) return;
    setPaused((prev) => {
      const next = !prev;
      controllerRef.current?.setPaused(next);
      return next;
    });
  };

  const handleRestart = () => {
    reportedRef.current = false;
    setResult(null);
    setPaused(false);
    pressedKeysRef.current.clear();
    activePointersRef.current.clear();
    controllerRef.current?.restart();
  };

  // Single unambiguous press-drag-release button per active human slot (online relay safe!)
  const handlePadDown = (slotId: number, e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, {
      slotId,
      startX: e.clientX,
      startY: e.clientY,
    });
    controllerRef.current?.setPadInput(slotId, true, 0, 0);
  };

  const handlePadMove = (slotId: number, e: React.PointerEvent<HTMLButtonElement>) => {
    const info = activePointersRef.current.get(e.pointerId);
    if (!info || info.slotId !== slotId) return;
    const dx = Math.max(-1, Math.min(1, (e.clientX - info.startX) / 56));
    const dy = Math.max(-1, Math.min(1, (e.clientY - info.startY) / 56));
    controllerRef.current?.setPadInput(slotId, true, dx, dy);
  };

  const handlePadUp = (slotId: number, e: React.PointerEvent<HTMLButtonElement>) => {
    activePointersRef.current.delete(e.pointerId);
    controllerRef.current?.setPadInput(slotId, false, 0, 0);
  };

  const cornerPosClass = (slotId: number) => {
    switch (slotId) {
      case 1:
        return 'bottom-3 left-3 flex-row';
      case 2:
        return 'bottom-3 right-3 flex-row-reverse';
      case 3:
        return 'top-[68px] left-3 flex-row';
      case 4:
      default:
        return 'top-[68px] right-3 flex-row-reverse';
    }
  };

  const formattedTime = `${Math.ceil(hud.timeRemaining)}s`;

  const renderCornerWidget = (pl: HudPlayerSnapshot) => {
    const hpPct = Math.max(0, Math.min(100, (pl.hp / pl.maxHp) * 100));
    const chargePct = Math.round(pl.charge * 100);
    const isDown = pl.respawnTimer > 0;

    return (
      <div
        key={pl.slotId}
        className={`pointer-events-none fixed z-20 flex items-center gap-2 ${cornerPosClass(pl.slotId)}`}
      >
        {!pl.isAi && (
          <button
            type="button"
            aria-label={`${pl.name} aim and fire cannon`}
            onPointerDown={(e) => handlePadDown(pl.slotId, e)}
            onPointerMove={(e) => handlePadMove(pl.slotId, e)}
            onPointerUp={(e) => handlePadUp(pl.slotId, e)}
            onPointerCancel={(e) => handlePadUp(pl.slotId, e)}
            className={`corner-pad-round p${pl.slotId} pointer-events-auto relative flex h-16 w-16 sm:h-20 sm:w-20 touch-none select-none flex-col items-center justify-center rounded-full border-3 shadow-lg transition-transform active:scale-95`}
            style={{
              backgroundColor: pl.color,
              borderColor: 'rgba(255,255,255,0.85)',
              color: pl.slotId === 4 ? '#422006' : pl.slotId === 3 ? '#052E16' : '#FFFFFF',
            }}
          >
            <Crosshair className="h-5 w-5 sm:h-6 sm:w-6 stroke-[2.5]" aria-hidden="true" />
            <span className="mt-0.5 text-[10px] sm:text-[11px] font-black uppercase tracking-tight">
              {isDown ? `${pl.respawnTimer.toFixed(1)}s` : `${chargePct}%`}
            </span>
          </button>
        )}

        <div
          className="flex min-w-[82px] sm:min-w-[96px] flex-col rounded-xl border-2 px-2 py-1 shadow-md"
          style={{
            backgroundColor: 'rgba(18, 22, 34, 0.88)',
            borderColor: pl.color,
          }}
        >
          <div className="flex items-center justify-between gap-2 text-[11px] font-black text-white">
            <span className="flex items-center gap-1">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: pl.color }}
              />
              {pl.name}
              {pl.isAi ? ' AI' : ''}
            </span>
            <span className="font-mono text-amber-300 tabular-nums">{pl.score}</span>
          </div>

          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full transition-all duration-150"
              style={{
                width: `${isDown ? 0 : hpPct}%`,
                backgroundColor: hpPct > 45 ? pl.color : '#f97316',
              }}
            />
          </div>

          <div className="mt-0.5 flex items-center justify-between text-[10px] font-bold text-slate-300">
            <span className="inline-flex items-center gap-0.5">
              <Shield className="h-2.5 w-2.5" aria-hidden="true" />
              {isDown ? 'KO' : `${Math.round(pl.hp)}`}
            </span>
            {pl.powerUp ? (
              <span
                className="inline-flex items-center gap-0.5 uppercase"
                style={{ color: POWERUP_COLORS[pl.powerUp] ?? '#facc15' }}
              >
                <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                {pl.powerUp}
              </span>
            ) : (
              <span>{pl.kos} KO</span>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 h-[100dvh] w-full overflow-hidden bg-[#1a263f] select-none">
      {/* Isolated full-screen WebGL mount container */}
      <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />

      {/* Top HUD Bar */}
      <div className="relative z-30">
        <GameTopBar
          title="Cannon Clash"
          subtitle="Aim · Hold charge · Fire"
          soundEnabled={soundEnabled}
          isPaused={paused}
          onToggleSound={onToggleSound}
          onTogglePause={handleTogglePause}
          onRestart={handleRestart}
          onExit={onExitLobby}
          centerHud={
            <div
              className={`inline-flex items-center gap-2 rounded-xl border-2 px-3 py-1 font-mono text-xs sm:text-sm font-black shadow-sm ${
                hud.overdrive
                  ? 'border-orange-500 bg-orange-600 text-white'
                  : 'border-amber-500/60 bg-[#141824] text-amber-300'
              }`}
            >
              {hud.overdrive ? (
                <Flame className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
              ) : (
                <Timer className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span className="tabular-nums">{formattedTime}</span>
              {effectiveMode === '2v2' && (
                <span className="ml-1 border-l border-white/20 pl-2 text-[11px] font-bold">
                  A:{hud.teamAScore} · B:{hud.teamBScore}
                </span>
              )}
            </div>
          }
        />
      </div>

      {/* Live corner score capsules & single unambiguous remote-safe touch pad per slot */}
      {hud.players.map(renderCornerWidget)}

      {/* Action event banner (no backdrop-blur over WebGL!) */}
      {hud.event && hud.phase === 'playing' && (
        <div className="pointer-events-none fixed left-1/2 top-[76px] z-20 -translate-x-1/2">
          <div
            className="rounded-xl border-2 px-4 py-1 font-display text-sm sm:text-base font-black uppercase tracking-wide text-white shadow-lg"
            style={{
              backgroundColor: 'rgba(18, 22, 34, 0.9)',
              borderColor: hud.event.color,
            }}
          >
            {hud.event.text}
          </div>
        </div>
      )}

      {/* Countdown overlay — live 3D fortress shines cleanly behind 3-2-1 */}
      {hud.phase === 'countdown' && !paused && !loadError && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-center">
          <div className="px-4 text-center">
            <div className="inline-block rounded-full border border-amber-400/70 bg-[#141824]/70 px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-widest text-amber-300">
              Cannon Clash · 3D Siege
            </div>
            <div
              className="mt-1 font-display text-7xl sm:text-8xl font-black text-white tabular-nums"
              style={{ textShadow: '0 6px 0 rgba(20,24,36,0.9), 0 0 28px rgba(251,191,36,0.65)' }}
            >
              {hud.countdownValue > 0 ? hud.countdownValue : 'FIRE!'}
            </div>
            <div className="mt-1 inline-block rounded-full bg-[#141824]/65 px-3 py-0.5 text-[11px] font-bold text-slate-100">
              Drag corner pad to aim · Release to launch
            </div>
          </div>
        </div>
      )}

      {/* Error fallback if WebGL fails */}
      {loadError && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#141824] p-6">
          <div className="max-w-sm rounded-2xl border-2 border-rose-500 bg-[#FAF7F0] p-6 text-center shadow-2xl">
            <h2 className="font-display text-xl font-extrabold text-[#141824]">
              3D Arena Unavailable
            </h2>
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

      {/* Pause Modal */}
      {paused && !result && (
        <GamePauseOverlay
          gameTitle="Cannon Clash"
          onResume={handleTogglePause}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {/* Match Complete Result Overlay */}
      {result && (
        <GameResultOverlay
          gameTitle="Cannon Clash"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
