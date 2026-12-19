import React, { useEffect, useRef, useState } from 'react';
import { Flame, Rocket, Timer, Zap } from 'lucide-react';
import { GameModeId } from '../../data/games';
import { multiplayerService } from '../../services/multiplayer';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult, PlayerScoreEntry } from './types';
import type { RelayPlayerHud, RocketRelayController, RocketRelayHudSnapshot } from './rocket-relay/sceneEngine';

const TAP_KEYS: Record<string, 1 | 2 | 3 | 4> = {
  ' ': 1,
  w: 1,
  d: 1,
  enter: 2,
  arrowup: 2,
  arrowright: 2,
  u: 3,
  i: 3,
  l: 3,
  r: 4,
  t: 4,
  h: 4,
};

export const RocketRelayGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const { selectedMode } = useGameModeContext();
  const effectiveMode: GameModeId =
    selectedMode === '2v2' ? '2v2' : playerCount === 1 ? '1p' : playerCount === 2 ? '2p' : playerCount === 3 ? '3p' : '4p';
  const roomState = multiplayerService.getState();
  const isOnlineGuest = roomState.active && !roomState.isHost;

  const mountRef = useRef<HTMLDivElement | null>(null);
  const ctrlRef = useRef<RocketRelayController | null>(null);
  const reportedRef = useRef(false);
  const onMatchCompleteRef = useRef(onMatchComplete);
  onMatchCompleteRef.current = onMatchComplete;
  const modeRef = useRef(effectiveMode);
  modeRef.current = effectiveMode;

  const [paused, setPaused] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hud, setHud] = useState<RocketRelayHudSnapshot>({
    phase: 'countdown',
    countdownValue: 3,
    timeElapsed: 0,
    players: [],
    event: null,
  });
  const [result, setResult] = useState<MatchResult | null>(null);
  const hudRef = useRef(hud);
  hudRef.current = hud;

  useEffect(() => {
    let cancelled = false;
    if (!mountRef.current) return;
    const boot = async () => {
      try {
        const mod = await import('./rocket-relay/sceneEngine');
        if (cancelled || !mountRef.current) return;
        ctrlRef.current = mod.createRocketRelayEngine({
          container: mountRef.current,
          mode: modeRef.current,
          onHudUpdate: (s) => { if (!cancelled) setHud(s); },
          onMatchEnd: (winnerSlotId, winnerTeam, scores) => {
            if (cancelled || reportedRef.current) return;
            reportedRef.current = true;
            const cur = hudRef.current.players;
            const entries: PlayerScoreEntry[] = cur.map((pl) => ({
              slotId: pl.slotId,
              name: pl.isAi ? `${pl.label} AI` : pl.label,
              isAi: pl.isAi,
              colorHex: pl.color,
              scoreLabel: `${pl.distanceM}m · ${scores[pl.slotId] ?? pl.score} pts`,
              numericScore: scores[pl.slotId] ?? pl.score,
              isWinner: modeRef.current === '2v2' ? pl.team === winnerTeam : pl.slotId === winnerSlotId,
            }));
            const mr: MatchResult = {
              headline:
                modeRef.current === '2v2'
                  ? `Team ${winnerTeam === 'A' ? 'A (P1+P3)' : 'B (P2+P4)'} Wins the Relay!`
                  : `${entries.find((e) => e.slotId === winnerSlotId)?.name ?? 'Sprinter'} Takes Gold!`,
              subline: `4-Lane Rocket Relay finished in ${hudRef.current.timeElapsed.toFixed(1)}s`,
              highlights: [`${cur.reduce((s, p) => s + p.combo, 0)} Perfect Baton Passes`],
              winningHumanIds: entries.filter((e) => e.isWinner && !e.isAi).map((e) => e.slotId),
              entries,
            };
            setResult(mr);
            onMatchCompleteRef.current(mr);
          },
          audio: {
            onBoost: () => soundEngine.playEngineBoost(),
            onPerfectPass: (c) => soundEngine.playStreakChime(Math.max(2, c)),
            onWobble: () => soundEngine.playFalseStart(),
            onFinish: () => soundEngine.playLapComplete(),
            onCountdown: (go) => soundEngine.playCountdownTick(go),
            onVictory: () => soundEngine.playVictory(),
          },
        });
      } catch (e) {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : 'Unable to start 3D stadium.');
      }
    };
    void boot();
    return () => { cancelled = true; ctrlRef.current?.dispose(); ctrlRef.current = null; };
  }, []);

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowright', ' '].includes(k)) e.preventDefault();
      const slot = TAP_KEYS[k];
      if (slot) ctrlRef.current?.triggerTap(slot);
    };
    window.addEventListener('keydown', onDown, { passive: false });
    return () => window.removeEventListener('keydown', onDown);
  }, []);

  const togglePause = () => {
    if (result || isOnlineGuest) return;
    setPaused((p) => { const n = !p; ctrlRef.current?.setPaused(n); return n; });
  };
  const restart = () => {
    if (isOnlineGuest) return;
    reportedRef.current = false;
    setResult(null);
    setPaused(false);
    ctrlRef.current?.restart();
  };

  const cornerPos = (id: number) =>
    id === 1 ? 'bottom-3 left-3 flex-row' : id === 2 ? 'bottom-3 right-3 flex-row-reverse' : id === 3 ? 'top-[68px] left-3 flex-row' : 'top-[68px] right-3 flex-row-reverse';

  const renderCorner = (pl: RelayPlayerHud) => (
    <div key={pl.slotId} className={`pointer-events-none fixed z-20 flex items-center gap-2 ${cornerPos(pl.slotId)}`}>
      {!pl.isAi && (
        <button
          type="button"
          aria-label={`${pl.label} boost and baton pass`}
          onPointerDown={() => ctrlRef.current?.triggerTap(pl.slotId)}
          className={`corner-pad-round p${pl.slotId} pointer-events-auto relative flex h-16 w-16 sm:h-20 sm:w-20 touch-none select-none flex-col items-center justify-center rounded-full border-3 shadow-lg active:scale-90`}
          style={{
            backgroundColor: pl.inGate ? '#facc15' : pl.color,
            borderColor: pl.turbo ? '#38bdf8' : 'rgba(255,255,255,0.88)',
            color: pl.inGate || pl.slotId === 4 ? '#422006' : pl.slotId === 3 ? '#052E16' : '#FFFFFF',
          }}
        >
          {pl.inGate ? <Zap className="h-6 w-6 stroke-[2.8]" /> : <Rocket className="h-5 w-5 sm:h-6 sm:w-6 stroke-[2.5]" />}
          <span className="mt-0.5 text-[9px] sm:text-[10px] font-black uppercase">
            {pl.inGate ? 'PASS!' : pl.turbo ? 'TURBO' : 'TAP!'}
          </span>
        </button>
      )}
      <div
        className="flex min-w-[94px] sm:min-w-[110px] flex-col rounded-2xl border-2 px-2.5 py-1.5 shadow-md"
        style={{ backgroundColor: 'rgba(12, 22, 46, 0.9)', borderColor: pl.inGate ? '#facc15' : pl.color }}
      >
        <div className="flex items-center justify-between gap-2 text-[11px] font-black text-white">
          <span>{pl.label}{pl.isAi ? ' AI' : ''}</span>
          <span className="font-mono text-sky-300 tabular-nums">{pl.distanceM}m</span>
        </div>
        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
          <div className="h-full transition-all" style={{ width: `${pl.progressPct}%`, backgroundColor: pl.turbo ? '#facc15' : pl.color }} />
        </div>
        <div className="mt-0.5 flex items-center justify-between text-[10px] font-bold text-slate-300">
          <span className={pl.turbo ? 'text-amber-300 inline-flex items-center gap-0.5' : ''}>
            {pl.turbo && <Flame className="h-2.5 w-2.5" />}×{pl.combo}
          </span>
          <span className="tabular-nums">{pl.score}</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 h-[100dvh] w-full overflow-hidden bg-[#0f1b38] select-none">
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />
      <div className="relative z-30">
        <GameTopBar
          title="Rocket Relay"
          subtitle="Tap fast to sprint · Hit timing gates for Perfect Pass Turbo!"
          soundEnabled={soundEnabled}
          isPaused={paused}
          onToggleSound={onToggleSound}
          onTogglePause={togglePause}
          onRestart={restart}
          onExit={onExitLobby}
          centerHud={
            <div className="inline-flex items-center gap-1.5 rounded-xl border-2 border-sky-400/60 bg-[#0d1834] px-3 py-1 font-mono text-xs sm:text-sm font-black text-sky-200">
              <Timer className="h-3.5 w-3.5" />
              <span className="tabular-nums">{hud.timeElapsed.toFixed(1)}s</span>
            </div>
          }
        />
      </div>
      {hud.players.map(renderCorner)}
      {hud.event && hud.phase === 'playing' && (
        <div className="pointer-events-none fixed left-1/2 top-[76px] z-20 -translate-x-1/2">
          <div className="rounded-xl border-2 px-4 py-1 font-display text-sm font-black uppercase text-white shadow-lg" style={{ backgroundColor: 'rgba(12,22,46,0.92)', borderColor: hud.event.color }}>
            {hud.event.text}
          </div>
        </div>
      )}
      {hud.phase === 'countdown' && !paused && !loadError && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
          <div className="rounded-3xl border-4 border-sky-400 bg-[#0c1630]/92 px-8 py-5 text-center shadow-2xl">
            <div className="text-xs font-extrabold uppercase tracking-widest text-sky-300">Rocket Relay · 4-Lane Sprint</div>
            <div className="mt-1 font-display text-6xl font-black text-white tabular-nums">{hud.countdownValue > 0 ? hud.countdownValue : 'GO!'}</div>
            <div className="mt-2 text-xs font-bold text-slate-200">Tap in glowing gates for Turbo Pass!</div>
          </div>
        </div>
      )}
      {loadError && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0f1b38] p-6">
          <div className="max-w-sm rounded-2xl border-2 border-rose-500 bg-[#FAF7F0] p-6 text-center shadow-2xl">
            <h2 className="font-display text-xl font-extrabold text-[#141824]">3D Stadium Unavailable</h2>
            <p className="mt-2 text-sm text-slate-700">{loadError}</p>
            <button type="button" onClick={onExitLobby} className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#141824] px-5 py-2 font-display text-sm font-bold text-white cursor-pointer">Back to Lobby</button>
          </div>
        </div>
      )}
      {paused && !result && <GamePauseOverlay gameTitle="Rocket Relay" onResume={togglePause} onRestart={restart} onBackToLobby={onExitLobby} />}
      {result && <GameResultOverlay gameTitle="Rocket Relay" result={result} onPlayAgain={restart} onSurpriseNext={onSurpriseNextGame} onBackToLobby={onExitLobby} />}
    </div>
  );
};
