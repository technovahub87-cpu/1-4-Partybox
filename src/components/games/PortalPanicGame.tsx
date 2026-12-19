import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, Timer, Zap } from 'lucide-react';
import { GameModeId } from '../../data/games';
import { multiplayerService } from '../../services/multiplayer';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult, PlayerScoreEntry } from './types';
import type { PortalPanicController, PortalPanicHudSnapshot, PortalPlayerHud } from './portal-panic/sceneEngine';

const KEY_MAPS = [
  { slotId: 1 as const, left: 'a', right: 'd', up: 'w', down: 's', blink: ' ' },
  { slotId: 2 as const, left: 'arrowleft', right: 'arrowright', up: 'arrowup', down: 'arrowdown', blink: 'enter' },
  { slotId: 3 as const, left: 'j', right: 'l', up: 'i', down: 'k', blink: 'u' },
  { slotId: 4 as const, left: 'f', right: 'h', up: 't', down: 'g', blink: 'r' },
];

export const PortalPanicGame: React.FC<ActiveGameProps> = ({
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
  const ctrlRef = useRef<PortalPanicController | null>(null);
  const reportedRef = useRef(false);
  const keysRef = useRef<Set<string>>(new Set());
  const ptrsRef = useRef<Map<number, { slotId: number; sx: number; sy: number; t: number; moved: boolean }>>(new Map());
  const onMatchCompleteRef = useRef(onMatchComplete);
  onMatchCompleteRef.current = onMatchComplete;
  const modeRef = useRef(effectiveMode);
  modeRef.current = effectiveMode;

  const [paused, setPaused] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hud, setHud] = useState<PortalPanicHudSnapshot>({
    phase: 'countdown',
    countdownValue: 3,
    timeRemaining: 60,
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
        const mod = await import('./portal-panic/sceneEngine');
        if (cancelled || !mountRef.current) return;
        ctrlRef.current = mod.createPortalPanicEngine({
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
              scoreLabel: `${pl.deliveries} Rift · ${scores[pl.slotId] ?? pl.score} pts`,
              numericScore: scores[pl.slotId] ?? pl.score,
              isWinner: modeRef.current === '2v2' ? pl.team === winnerTeam : pl.slotId === winnerSlotId,
            }));
            const mr: MatchResult = {
              headline:
                modeRef.current === '2v2'
                  ? `Team ${winnerTeam === 'A' ? 'A (P1+P3)' : 'B (P2+P4)'} Stabilized the Rift!`
                  : `${entries.find((e) => e.slotId === winnerSlotId)?.name ?? 'Courier'} Rules the Rift!`,
              subline: 'Isometric rift delivery complete · Portal Panic',
              highlights: [`${cur.reduce((s, p) => s + p.deliveries, 0)} Energy Shards Delivered`],
              winningHumanIds: entries.filter((e) => e.isWinner && !e.isAi).map((e) => e.slotId),
              entries,
            };
            setResult(mr);
            onMatchCompleteRef.current(mr);
          },
          audio: {
            onPickup: (gold) => soundEngine.playOrbEat(gold ? 'gold' : 'pearl'),
            onDeliver: (bonus) => soundEngine.playCardMatch(bonus ? 3 : 1),
            onPortal: () => soundEngine.playMirrorBounce(2),
            onBlink: () => soundEngine.playDash(),
            onZap: () => soundEngine.playLaserZap(),
            onCountdown: (go) => soundEngine.playCountdownTick(go),
            onVictory: () => soundEngine.playVictory(),
          },
        });
      } catch (e) {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : 'Unable to start 3D rift arena.');
      }
    };
    void boot();
    return () => { cancelled = true; ctrlRef.current?.dispose(); ctrlRef.current = null; };
  }, []);

  useEffect(() => {
    const sync = () => {
      const c = ctrlRef.current;
      if (!c) return;
      const k = keysRef.current;
      for (const m of KEY_MAPS) c.setKeyInput(m.slotId, k.has(m.left), k.has(m.right), k.has(m.up), k.has(m.down), k.has(m.blink));
    };
    const dn = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
      keysRef.current.add(key);
      sync();
    };
    const up = (e: KeyboardEvent) => { keysRef.current.delete(e.key.toLowerCase()); sync(); };
    const bl = () => { keysRef.current.clear(); sync(); };
    window.addEventListener('keydown', dn, { passive: false });
    window.addEventListener('keyup', up);
    window.addEventListener('blur', bl);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); window.removeEventListener('blur', bl); };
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
    keysRef.current.clear();
    ptrsRef.current.clear();
    ctrlRef.current?.restart();
  };

  const cornerPos = (id: number) =>
    id === 1 ? 'bottom-3 left-3 flex-row' : id === 2 ? 'bottom-3 right-3 flex-row-reverse' : id === 3 ? 'top-[68px] left-3 flex-row' : 'top-[68px] right-3 flex-row-reverse';

  const renderCorner = (pl: PortalPlayerHud) => (
    <div key={pl.slotId} className={`pointer-events-none fixed z-20 flex items-center gap-2 ${cornerPos(pl.slotId)}`}>
      {!pl.isAi && (
        <button
          type="button"
          aria-label={`${pl.label} move and blink dash`}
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
            ctrlRef.current?.setPadInput(pl.slotId, true, Math.max(-1, Math.min(1, rx / 44)), Math.max(-1, Math.min(1, ry / 44)));
          }}
          onPointerUp={(e) => {
            const info = ptrsRef.current.get(e.pointerId);
            ptrsRef.current.delete(e.pointerId);
            ctrlRef.current?.setPadInput(pl.slotId, false, 0, 0);
            if (info && !info.moved && performance.now() - info.t < 280) ctrlRef.current?.triggerBlink(pl.slotId);
          }}
          onPointerCancel={() => ctrlRef.current?.setPadInput(pl.slotId, false, 0, 0)}
          className={`corner-pad-round p${pl.slotId} pointer-events-auto relative flex h-16 w-16 sm:h-20 sm:w-20 touch-none select-none flex-col items-center justify-center rounded-full border-3 shadow-lg active:scale-95`}
          style={{
            backgroundColor: pl.color,
            borderColor: pl.carrying === 'gold' ? '#facc15' : pl.carrying === 'normal' ? '#38bdf8' : 'rgba(255,255,255,0.85)',
            color: pl.slotId === 4 ? '#422006' : pl.slotId === 3 ? '#052E16' : '#FFFFFF',
          }}
        >
          <Zap className="h-5 w-5 sm:h-6 sm:w-6 stroke-[2.5]" />
          <span className="mt-0.5 text-[9px] sm:text-[10px] font-black uppercase">
            {pl.blinkCooldown <= 0.05 ? 'BLINK' : `${pl.blinkCooldown.toFixed(1)}s`}
          </span>
        </button>
      )}
      <div
        className="flex min-w-[94px] sm:min-w-[110px] flex-col rounded-2xl border-2 px-2.5 py-1.5 shadow-md"
        style={{ backgroundColor: 'rgba(18, 12, 42, 0.9)', borderColor: pl.carrying === 'gold' ? '#facc15' : pl.color }}
      >
        <div className="flex items-center justify-between gap-2 text-[11px] font-black text-white">
          <span>{pl.label}{pl.isAi ? ' AI' : ''}</span>
          <span className="font-mono text-cyan-300 tabular-nums">{pl.score}</span>
        </div>
        <div className="mt-1 flex items-center justify-between text-[10px] font-bold">
          <span className={pl.carrying === 'gold' ? 'text-amber-300 inline-flex items-center gap-0.5' : pl.carrying === 'normal' ? 'text-cyan-300 inline-flex items-center gap-0.5' : 'text-slate-400'}>
            {pl.carrying !== 'none' && <Sparkles className="h-2.5 w-2.5" />}
            {pl.carrying === 'gold' ? 'GOLD!' : pl.carrying === 'normal' ? 'SHARD' : 'EMPTY'}
          </span>
          <span className="text-slate-300 tabular-nums">{pl.deliveries} Rift</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 h-[100dvh] w-full overflow-hidden bg-[#130f2d] select-none">
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />
      <div className="relative z-30">
        <GameTopBar
          title="Portal Panic"
          subtitle="Warp through color-linked portals · Deliver shards to the Center Core!"
          soundEnabled={soundEnabled}
          isPaused={paused}
          onToggleSound={onToggleSound}
          onTogglePause={togglePause}
          onRestart={restart}
          onExit={onExitLobby}
          centerHud={
            <div className="inline-flex items-center gap-1.5 rounded-xl border-2 border-fuchsia-400/60 bg-[#191138] px-3 py-1 font-mono text-xs sm:text-sm font-black text-fuchsia-200">
              <Timer className="h-3.5 w-3.5" />
              <span className="tabular-nums">{Math.ceil(hud.timeRemaining)}s</span>
            </div>
          }
        />
      </div>
      {hud.players.map(renderCorner)}
      {hud.event && hud.phase === 'playing' && (
        <div className="pointer-events-none fixed left-1/2 top-[76px] z-20 -translate-x-1/2">
          <div className="rounded-xl border-2 px-4 py-1 font-display text-sm font-black uppercase text-white shadow-lg" style={{ backgroundColor: 'rgba(18,12,42,0.92)', borderColor: hud.event.color }}>
            {hud.event.text}
          </div>
        </div>
      )}
      {hud.phase === 'countdown' && !paused && !loadError && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
          <div className="rounded-3xl border-4 border-fuchsia-400 bg-[#191138]/92 px-8 py-5 text-center shadow-2xl">
            <div className="text-xs font-extrabold uppercase tracking-widest text-fuchsia-300">Portal Panic · Rift Delivery</div>
            <div className="mt-1 font-display text-6xl font-black text-white tabular-nums">{hud.countdownValue > 0 ? hud.countdownValue : 'WARP!'}</div>
            <div className="mt-2 text-xs font-bold text-cyan-100">Use matching color portals for bonus points!</div>
          </div>
        </div>
      )}
      {loadError && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#130f2d] p-6">
          <div className="max-w-sm rounded-2xl border-2 border-rose-500 bg-[#FAF7F0] p-6 text-center shadow-2xl">
            <h2 className="font-display text-xl font-extrabold text-[#141824]">3D Rift Unavailable</h2>
            <p className="mt-2 text-sm text-slate-700">{loadError}</p>
            <button type="button" onClick={onExitLobby} className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#141824] px-5 py-2 font-display text-sm font-bold text-white cursor-pointer">Back to Lobby</button>
          </div>
        </div>
      )}
      {paused && !result && <GamePauseOverlay gameTitle="Portal Panic" onResume={togglePause} onRestart={restart} onBackToLobby={onExitLobby} />}
      {result && <GameResultOverlay gameTitle="Portal Panic" result={result} onPlayAgain={restart} onSurpriseNext={onSurpriseNextGame} onBackToLobby={onExitLobby} />}
    </div>
  );
};
