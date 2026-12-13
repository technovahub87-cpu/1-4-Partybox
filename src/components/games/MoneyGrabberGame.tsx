import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

type LootKind = 'coin' | 'diamond' | 'sack' | 'magnet';

interface VaultLoot {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: LootKind;
  spin: number;
  life: number;
}

interface SecurityLaser {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  warnTimer: number;
  activeTimer: number;
}

interface VaultRunner {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  dashTimer: number;
  dashCooldown: number;
  magnetTimer: number;
  stunTimer: number;
  score: number;
  lootsGrabbed: number;
  bumps: number;
  combo: number;
  comboTimer: number;
  maxCombo: number;
  trail: Array<{ x: number; y: number }>;
}

interface VaultSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  maxLife: number;
  size: number;
}

interface FloatPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

const ARENA_W = 860;
const ARENA_H = 550;
const MATCH_DURATION = 45;
const FEVER_THRESHOLD = 10;
const FLOOR_L = 16;
const FLOOR_R = ARENA_W - 16;
const FLOOR_T = 16;
const FLOOR_B = ARENA_H - 16;

function computeSafeStage(cssW: number, cssH: number, playerCount: number) {
  let padSide = 10;
  let padTop = 8;
  let padBot = cssW >= 640 ? 124 : 114;
  if (playerCount >= 2) {
    const wingW = Math.max(1, cssW - 244);
    const wingH = Math.max(1, cssH - 16);
    const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);
    const bandTop = cssW >= 640 ? 122 : 114;
    const bandW = Math.max(1, cssW - 20);
    const bandH = Math.max(1, cssH - bandTop * 2);
    const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);
    if (wingW >= 320 && sWing >= sBand) {
      padSide = cssW >= 640 ? 124 : 114;
      padTop = 8;
      padBot = 8;
    } else {
      padSide = 10;
      padTop = bandTop;
      padBot = bandTop;
    }
  }
  const availW = Math.max(1, cssW - padSide * 2);
  const availH = Math.max(1, cssH - padTop - padBot);
  const scaleView = Math.min(availW / ARENA_W, availH / ARENA_H);
  const offsetX = padSide + (availW - ARENA_W * scaleView) * 0.5;
  const offsetY = padTop + (availH - ARENA_H * scaleView) * 0.5;
  return { scaleView, offsetX, offsetY };
}

function tracePolygonPath(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  right: number,
  bottom: number
) {
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(right, top);
  ctx.lineTo(right, bottom);
  ctx.lineTo(left, bottom);
  ctx.closePath();
}

function traceVaultFloorPath(
  ctx: CanvasRenderingContext2D,
  l: number,
  t: number,
  r: number,
  b: number,
  chamfer = 34
) {
  ctx.beginPath();
  ctx.moveTo(l + chamfer, t);
  ctx.quadraticCurveTo((l + r) * 0.5, t - 10, r - chamfer, t);
  ctx.quadraticCurveTo(r, t, r, t + chamfer);
  ctx.quadraticCurveTo(r + 10, (t + b) * 0.5, r, b - chamfer);
  ctx.quadraticCurveTo(r, b, r - chamfer, b);
  ctx.quadraticCurveTo((l + r) * 0.5, b + 10, l + chamfer, b);
  ctx.quadraticCurveTo(l, b, l, b - chamfer);
  ctx.quadraticCurveTo(l - 10, (t + b) * 0.5, l, t + chamfer);
  ctx.quadraticCurveTo(l, t, l + chamfer, t);
  ctx.closePath();
}

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export const MoneyGrabberGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const { selectedMode } = useGameModeContext();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [matchSeed, setMatchSeed] = useState(0);
  const [countdownText, setCountdownText] = useState<string>('3');
  const [timeLeft, setTimeLeft] = useState<number>(MATCH_DURATION);
  const [isFeverHud, setIsFeverHud] = useState(false);
  const [hudPlayers, setHudPlayers] = useState<VaultRunner[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerRef = useRef<Record<number, { x: number; y: number }>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const padDashQueueRef = useRef<Record<number, boolean>>({});
  const canvasPointerRef = useRef<{ active: boolean; x: number; y: number }>({
    active: false,
    x: ARENA_W / 2,
    y: ARENA_H / 2,
  });

  const togglePause = useCallback(() => {
    if (resultRef.current) return;
    soundEngine.playClick();
    setIsPaused((prev) => {
      const next = !prev;
      isPausedRef.current = next;
      return next;
    });
  }, []);

  const resumeMatch = useCallback(() => {
    soundEngine.playClick();
    isPausedRef.current = false;
    setIsPaused(false);
  }, []);

  const handleRestart = useCallback(() => {
    soundEngine.playClick();
    isPausedRef.current = false;
    setIsPaused(false);
    setResult(null);
    setIsFeverHud(false);
    setCountdownText('3');
    setTimeLeft(MATCH_DURATION);
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const total = playerCount === 1 ? 2 : playerCount;
    const spawns = [
      { x: 165, y: 405, face: -0.6 },
      { x: ARENA_W - 165, y: 145, face: 2.5 },
      { x: 165, y: 145, face: 0.6 },
      { x: ARENA_W - 165, y: 405, face: -2.5 },
    ];

    const players: VaultRunner[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const sp = spawns[idx % spawns.length];
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: sp.x,
        y: sp.y,
        vx: 0,
        vy: 0,
        facing: sp.face,
        dashTimer: 0,
        dashCooldown: 0,
        magnetTimer: 0,
        stunTimer: 0,
        score: 0,
        lootsGrabbed: 0,
        bumps: 0,
        combo: 0,
        comboTimer: 0,
        maxCombo: 1,
        trail: [],
      };
    });

    const loots: VaultLoot[] = [];
    const lasers: SecurityLaser[] = [];
    const sparks: VaultSpark[] = [];
    const shockwaves: Array<{ x: number; y: number; r: number; maxR: number; color: string; life: number }> = [];
    const popups: FloatPopup[] = [];
    let lootIdSeq = 1;
    let lootSpawnTimer = 0.2;
    let laserSpawnTimer = 5.0;
    let vaultWheelAngle = 0;
    let screenShake = 0;
    let rushAnnounced = false;

    let countdownTimer = 1.85;
    let lastCountMark = 3;
    let remaining = MATCH_DURATION;
    let finished = false;
    let hudSync = 0;
    let countdownClearTimer: number | null = null;

    const spawnLoot = (kindOverride?: LootKind, px?: number, py?: number, burst = false) => {
      if (loots.length >= 28) loots.shift();
      const roll = Math.random();
      const kind: LootKind =
        kindOverride ??
        (roll < 0.08 ? 'magnet' : roll < 0.27 ? 'sack' : roll < 0.54 ? 'diamond' : 'coin');
      const ang = Math.random() * Math.PI * 2;
      const spd = burst ? 130 + Math.random() * 145 : 0;
      loots.push({
        id: lootIdSeq++,
        x: px ?? FLOOR_L + 48 + Math.random() * (FLOOR_R - FLOOR_L - 96),
        y: py ?? FLOOR_T + 48 + Math.random() * (FLOOR_B - FLOOR_T - 96),
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        kind,
        spin: Math.random() * Math.PI * 2,
        life: 14,
      });
    };

    for (let i = 0; i < 14; i++) spawnLoot();

    const spawnLaser = () => {
      if (lasers.length >= 9) lasers.shift();
      const horiz = Math.random() < 0.55;
      if (horiz) {
        const y = FLOOR_T + 66 + Math.random() * (FLOOR_B - FLOOR_T - 132);
        lasers.push({ x1: FLOOR_L + 8, y1: y, x2: FLOOR_R - 8, y2: y, warnTimer: 1.2, activeTimer: 1.1 });
      } else {
        const x = FLOOR_L + 95 + Math.random() * (FLOOR_R - FLOOR_L - 190);
        lasers.push({ x1: x, y1: FLOOR_T + 8, x2: x, y2: FLOOR_B - 8, warnTimer: 1.2, activeTimer: 1.1 });
      }
      soundEngine.playHazardWarn();
    };

    const spawnSparks = (x: number, y: number, color: string, count = 14) => {
      for (let i = 0; i < count; i++) {
        if (sparks.length >= 110) sparks.shift();
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const spd = 85 + Math.random() * 210;
        const life = 0.42 + Math.random() * 0.28;
        sparks.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          color: i % 4 === 0 ? '#FFFFFF' : color,
          life,
          maxLife: life,
          size: 3.6 + Math.random() * 4,
        });
      }
    };

    const spawnRing = (x: number, y: number, color: string, maxR = 104) => {
      if (shockwaves.length >= 18) shockwaves.shift();
      shockwaves.push({ x, y, r: 12, maxR, color, life: 0.36 });
    };

    const spawnPopup = (x: number, y: number, text: string, color: string) => {
      if (popups.length >= 16) popups.shift();
      popups.push({ x, y, text, color, life: 0.9 });
    };

    setHudPlayers([...players]);
    setTimeLeft(MATCH_DURATION);
    soundEngine.playCountdownTick(false);

    const keyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((k === 'escape' || k === 'p') && !e.repeat) {
        togglePause();
        return;
      }
      keysHeldRef.current.add(k);
      keysHeldRef.current.add(e.code);
      if (e.key === ' ') {
        e.preventDefault();
        padDashQueueRef.current[1] = true;
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (playerCount === 1) padDashQueueRef.current[1] = true;
        else padDashQueueRef.current[2] = true;
      } else if (k === 'u') {
        padDashQueueRef.current[3] = true;
      } else if (e.code === 'Numpad0' || k === 'r') {
        padDashQueueRef.current[4] = true;
      }
    };

    const keyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.key.toLowerCase());
      keysHeldRef.current.delete(e.code);
    };

    const toArenaPoint = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const safe = computeSafeStage(Math.max(1, rect.width), Math.max(1, rect.height), playerCount);
      return {
        x: (clientX - rect.left - safe.offsetX) / safe.scaleView,
        y: (clientY - rect.top - safe.offsetY) / safe.scaleView,
      };
    };

    const onCanvasDown = (e: PointerEvent) => {
      soundEngine.unlockNow();
      if (playerCount !== 1 || countdownTimer > 0 || isPausedRef.current || finished) return;
      const pt = toArenaPoint(e.clientX, e.clientY);
      canvasPointerRef.current = { active: true, x: pt.x, y: pt.y };
      padDashQueueRef.current[1] = true;
    };
    const onCanvasMove = (e: PointerEvent) => {
      if (!canvasPointerRef.current.active) return;
      const pt = toArenaPoint(e.clientX, e.clientY);
      canvasPointerRef.current.x = pt.x;
      canvasPointerRef.current.y = pt.y;
    };
    const onCanvasUp = () => {
      canvasPointerRef.current.active = false;
    };

    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    canvas.addEventListener('pointerdown', onCanvasDown);
    window.addEventListener('pointermove', onCanvasMove);
    window.addEventListener('pointerup', onCanvasUp);

    const getSteer = (id: 1 | 2 | 3 | 4) => {
      const k = keysHeldRef.current;
      const p = padSteerRef.current[id] ?? { x: 0, y: 0 };
      let x = p.x;
      let y = p.y;
      if (id === 1) {
        if (k.has('a') || (playerCount === 1 && k.has('arrowleft'))) x -= 1;
        if (k.has('d') || (playerCount === 1 && k.has('arrowright'))) x += 1;
        if (k.has('w') || (playerCount === 1 && k.has('arrowup'))) y -= 1;
        if (k.has('s') || (playerCount === 1 && k.has('arrowdown'))) y += 1;
      } else if (id === 2) {
        if (k.has('arrowleft')) x -= 1;
        if (k.has('arrowright')) x += 1;
        if (k.has('arrowup')) y -= 1;
        if (k.has('arrowdown')) y += 1;
      } else if (id === 3) {
        if (k.has('j')) x -= 1;
        if (k.has('l')) x += 1;
        if (k.has('i')) y -= 1;
        if (k.has('k')) y += 1;
      } else {
        if (k.has('f') || k.has('Numpad4')) x -= 1;
        if (k.has('h') || k.has('Numpad6')) x += 1;
        if (k.has('t') || k.has('Numpad8')) y -= 1;
        if (k.has('g') || k.has('Numpad2')) y += 1;
      }
      const mag = Math.hypot(x, y);
      if (mag > 1) {
        x /= mag;
        y /= mag;
      }
      return { x, y };
    };

    const finalizeMatch = () => {
      if (finished) return;
      finished = true;

      let winningHumanIds: (1 | 2 | 3 | 4)[] = [];
      let headline = '';
      let subline = 'Vault heist complete!';

      if (selectedMode === '2v2') {
        const teamA = (players[0]?.score ?? 0) + (players[2]?.score ?? 0);
        const teamB = (players[1]?.score ?? 0) + (players[3]?.score ?? 0);
        const aWins = teamA >= teamB;
        headline = aWins ? 'Team P1 & P3 Win the Vault!' : 'Team P2 & P4 Win the Vault!';
        winningHumanIds = aWins ? [1, 3] : [2, 4];
        subline = `Team Vault Haul: $${teamA} vs $${teamB}`;
      } else {
        const ranked = [...players].sort((a, b) => b.score - a.score);
        const top = ranked[0];
        headline = `${top.name} Wins!`;
        winningHumanIds = players
          .filter((p) => !p.isAi && p.score === top.score)
          .map((p) => p.id);
        subline = `$${top.score} hauled · ${top.lootsGrabbed} loot scoops!`;
      }

      const ranked = [...players].sort((a, b) => b.score - a.score);
      const topScore = ranked[0]?.score ?? 0;
      const entries = ranked.map((p) => ({
        slotId: p.id,
        name: p.name,
        isAi: p.isAi,
        colorHex: p.color,
        scoreLabel: `$${p.score}`,
        numericScore: p.score,
        isWinner:
          selectedMode === '2v2'
            ? winningHumanIds.includes(p.id)
            : p.score === topScore,
      }));

      const highlights = [
        `Most Loot: ${[...players].sort((a, b) => b.lootsGrabbed - a.lootsGrabbed)[0]?.name ?? 'P1'}`,
        `Peak Combo: x${Math.max(...players.map((p) => p.maxCombo))}`,
        `Vault Bumps: ${players.reduce((s, p) => s + p.bumps, 0)}`,
      ];

      const res: MatchResult = {
        headline,
        subline,
        highlights,
        entries,
        winningHumanIds,
      };
      soundEngine.playVictory();
      setResult(res);
      onMatchComplete(res);
    };

    const renderScene = () => {
      const rushMode = remaining <= FEVER_THRESHOLD && countdownTimer <= 0;
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const bg = ctx.createRadialGradient(
        cssW * 0.5,
        cssH * 0.5,
        36,
        cssW * 0.5,
        cssH * 0.5,
        Math.max(cssW, cssH) * 0.7
      );
      bg.addColorStop(0, rushMode ? '#29220F' : '#13332C');
      bg.addColorStop(0.58, '#0D2122');
      bg.addColorStop(1, '#050B10');
      ctx.fillStyle = bg;
      tracePolygonPath(ctx, 0, 0, cssW, cssH);
      ctx.fill();

      const safe = computeSafeStage(cssW, cssH, playerCount);
      const shakeX = screenShake > 0 ? (Math.random() - 0.5) * screenShake * 18 : 0;
      const shakeY = screenShake > 0 ? (Math.random() - 0.5) * screenShake * 18 : 0;

      ctx.save();
      ctx.translate(safe.offsetX + shakeX, safe.offsetY + shakeY);
      ctx.scale(safe.scaleView, safe.scaleView);

      const floorGrad = ctx.createRadialGradient(ARENA_W * 0.5, ARENA_H * 0.5, 45, ARENA_W * 0.5, ARENA_H * 0.5, 485);
      floorGrad.addColorStop(0, '#134E4A');
      floorGrad.addColorStop(0.65, '#0F292D');
      floorGrad.addColorStop(1, '#08171C');
      ctx.fillStyle = floorGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 6;
      traceVaultFloorPath(ctx, FLOOR_L, FLOOR_T, FLOOR_R, FLOOR_B, 34);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = rushMode ? '#FACC15' : '#5EEAD4';
      ctx.lineWidth = 2.8;
      traceVaultFloorPath(ctx, FLOOR_L + 8, FLOOR_T + 8, FLOOR_R - 8, FLOOR_B - 8, 28);
      ctx.stroke();

      ctx.save();
      ctx.translate(ARENA_W / 2, ARENA_H / 2);
      ctx.rotate(vaultWheelAngle);
      ctx.strokeStyle = rushMode ? 'rgba(250, 204, 21, 0.24)' : 'rgba(148, 163, 184, 0.18)';
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.arc(0, 0, 178, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI * 2 * i) / 8;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 52, Math.sin(a) * 52);
        ctx.lineTo(Math.cos(a) * 170, Math.sin(a) * 170);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 52, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      for (const lz of lasers) {
        ctx.save();
        if (lz.warnTimer > 0) {
          ctx.setLineDash([14, 8]);
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.8)';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(lz.x1, lz.y1);
          ctx.lineTo(lz.x2, lz.y2);
          ctx.stroke();
        } else {
          ctx.strokeStyle = 'rgba(244, 63, 94, 0.44)';
          ctx.lineWidth = 22;
          ctx.beginPath();
          ctx.moveTo(lz.x1, lz.y1);
          ctx.lineTo(lz.x2, lz.y2);
          ctx.stroke();

          ctx.strokeStyle = '#FDA4AF';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(lz.x1, lz.y1);
          ctx.lineTo(lz.x2, lz.y2);
          ctx.stroke();
        }
        for (const [ex, ey] of [
          [lz.x1, lz.y1],
          [lz.x2, lz.y2],
        ]) {
          ctx.fillStyle = lz.warnTimer > 0 ? '#FACC15' : '#FB7185';
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(ex, ey, 9.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      for (const l of loots) {
        ctx.save();
        ctx.translate(l.x, l.y);
        const bob = Math.sin(l.spin * 1.8) * 3.5;
        ctx.translate(0, bob);
        ctx.scale(1.62, 1.62);

        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.beginPath();
        ctx.ellipse(0, 16 - bob, 13, 5, 0, 0, Math.PI * 2);
        ctx.fill();

        if (l.kind === 'coin') {
          const sx = 0.62 + Math.abs(Math.cos(l.spin)) * 0.38;
          ctx.scale(sx, 1);
          const cg = ctx.createRadialGradient(-4, -4, 2, 0, 0, 14);
          cg.addColorStop(0, '#FEF9C3');
          cg.addColorStop(0.55, '#FACC15');
          cg.addColorStop(1, '#B45309');
          ctx.fillStyle = cg;
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(0, 0, 13, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#78350F';
          ctx.font = '900 13px Outfit, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('$', 0, 1);
        } else if (l.kind === 'diamond') {
          const dg = ctx.createLinearGradient(-14, -14, 14, 14);
          dg.addColorStop(0, '#E0F2FE');
          dg.addColorStop(0.5, '#38BDF8');
          dg.addColorStop(1, '#0369A1');
          ctx.fillStyle = dg;
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(-10, -10);
          ctx.lineTo(10, -10);
          ctx.lineTo(16, -2);
          ctx.lineTo(0, 16);
          ctx.lineTo(-16, -2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.strokeStyle = 'rgba(255,255,255,0.65)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(-14, -2);
          ctx.lineTo(14, -2);
          ctx.stroke();
        } else if (l.kind === 'sack') {
          const sg = ctx.createRadialGradient(-5, -4, 2, 0, 4, 20);
          sg.addColorStop(0, '#FEF08A');
          sg.addColorStop(0.65, '#D97706');
          sg.addColorStop(1, '#78350F');
          ctx.fillStyle = sg;
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(-11, -8);
          ctx.quadraticCurveTo(-20, 6, -13, 16);
          ctx.quadraticCurveTo(0, 19, 13, 16);
          ctx.quadraticCurveTo(20, 6, 11, -8);
          ctx.lineTo(8, -16);
          ctx.quadraticCurveTo(0, -13, -8, -16);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = 4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-9, -8);
          ctx.quadraticCurveTo(0, -6, 9, -8);
          ctx.stroke();

          ctx.fillStyle = '#FEF9C3';
          ctx.font = '900 15px Outfit, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('$', 0, 5);
        } else {
          ctx.rotate(Math.sin(l.spin) * 0.25);
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 11;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(0, 2, 11, Math.PI, 0, false);
          ctx.stroke();

          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = 6.5;
          ctx.beginPath();
          ctx.arc(0, 2, 11, Math.PI, 0, false);
          ctx.stroke();

          for (const px of [-11, 11]) {
            ctx.fillStyle = '#F8FAFC';
            ctx.strokeStyle = '#090514';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(px, 6, 4.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }

        ctx.restore();
      }

      for (const sw of shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.life * 2.5);
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const p of players) {
        for (let i = 0; i < p.trail.length; i++) {
          ctx.save();
          ctx.globalAlpha = ((i + 1) / p.trail.length) * 0.28;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.trail[i].x, p.trail[i].y, 11 + (i / p.trail.length) * 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.scale(1.95, 1.95);

        if (p.magnetTimer > 0) {
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.8)';
          ctx.lineWidth = 3;
          ctx.setLineDash([7, 5]);
          ctx.beginPath();
          ctx.arc(0, 0, 36, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        if (p.dashTimer > 0) {
          ctx.strokeStyle = '#FEF08A';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(0, 0, 30, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = 'rgba(0,0,0,0.42)';
        ctx.beginPath();
        ctx.ellipse(0, 15, 24, 10, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.rotate(p.facing);

        // Bulging Loot Sack on Back
        const bagScale = Math.min(1.45, 0.9 + p.lootsGrabbed * 0.03);
        const bagGrad = ctx.createRadialGradient(-16, -3, 2, -16, 0, 14 * bagScale);
        bagGrad.addColorStop(0, '#FEF08A');
        bagGrad.addColorStop(0.55, '#D97706');
        bagGrad.addColorStop(1, '#78350F');
        ctx.fillStyle = bagGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-9, -6);
        ctx.quadraticCurveTo(-28 * bagScale, -16 * bagScale, -26 * bagScale, 0);
        ctx.quadraticCurveTo(-28 * bagScale, 16 * bagScale, -9, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Trench Coat Shoulders & Arms Reaching Forward
        const coatGrad = ctx.createLinearGradient(-10, -18, 12, 18);
        coatGrad.addColorStop(0, '#FFFFFF');
        coatGrad.addColorStop(0.35, p.color);
        coatGrad.addColorStop(1, '#0F172A');
        ctx.fillStyle = coatGrad;
        ctx.strokeStyle = p.stunTimer > 0 ? '#FB7185' : '#090514';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-10, -17);
        ctx.lineTo(14, -15);
        ctx.lineTo(19, -9);
        ctx.lineTo(9, -6);
        ctx.lineTo(9, 6);
        ctx.lineTo(19, 9);
        ctx.lineTo(14, 15);
        ctx.lineTo(-10, 17);
        ctx.quadraticCurveTo(-16, 0, -10, -17);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Gloved Grabbing Hands
        ctx.fillStyle = '#FEF9C3';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2;
        for (const dir of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(15, dir * 10);
          ctx.lineTo(25, dir * 13);
          ctx.lineTo(23, dir * 6);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        // Angular Heist Fedora / Bandit Hood (Non-Circular!)
        const headGrad = ctx.createLinearGradient(-10, -12, 14, 12);
        headGrad.addColorStop(0, '#FFFFFF');
        headGrad.addColorStop(0.45, p.color);
        headGrad.addColorStop(1, '#0F172A');
        ctx.fillStyle = headGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-12, -10);
        ctx.lineTo(2, -14);
        ctx.lineTo(15, -8);
        ctx.lineTo(17, 0);
        ctx.lineTo(15, 8);
        ctx.lineTo(2, 14);
        ctx.lineTo(-12, 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Bandit Mask & Glowing Eyes
        ctx.fillStyle = '#090514';
        ctx.beginPath();
        ctx.moveTo(3, -10);
        ctx.lineTo(14, -7);
        ctx.lineTo(14, 7);
        ctx.lineTo(3, 10);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.moveTo(6, -7);
        ctx.lineTo(12, -5);
        ctx.lineTo(9, -2);
        ctx.closePath();
        ctx.moveTo(6, 7);
        ctx.lineTo(12, 5);
        ctx.lineTo(9, 2);
        ctx.closePath();
        ctx.fill();

        ctx.restore();

        ctx.save();
        ctx.font = '900 15px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4.5;
        const mult = Math.min(4, Math.max(1, p.combo));
        const tag = `${p.isAi ? 'AI' : `P${p.id}`} · $${p.score}${mult >= 2 ? ` x${mult}` : ''}`;
        ctx.strokeText(tag, p.x, p.y - 54);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(tag, p.x, p.y - 54);
        ctx.restore();
      }

      for (const sp of sparks) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
        ctx.fillStyle = sp.color;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      for (const pop of popups) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, pop.life * 1.3));
        ctx.font = '900 20px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5.5;
        ctx.strokeText(pop.text, pop.x, pop.y);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        ctx.restore();
      }

      ctx.restore();
    };

    let lastTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (!isPausedRef.current && !finished) {
        vaultWheelAngle += dt * 0.28;
        screenShake = Math.max(0, screenShake - dt * 2.4);

        if (countdownTimer > 0) {
          countdownTimer -= dt;
          const n = Math.ceil(countdownTimer * 1.65);
          if (n !== lastCountMark && n >= 1 && n <= 3) {
            lastCountMark = n;
            soundEngine.playCountdownTick(false);
            setCountdownText(String(n));
          }
          if (countdownTimer <= 0) {
            soundEngine.playCountdownTick(true);
            setCountdownText('HEIST!');
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 480);
          }
        } else {
          remaining = Math.max(0, remaining - dt);
          if (remaining <= 0) {
            finalizeMatch();
          }

          const rush = remaining <= FEVER_THRESHOLD;
          if (rush && !rushAnnounced) {
            rushAnnounced = true;
            setIsFeverHud(true);
            soundEngine.playFrenzyAlert();
            spawnPopup(ARENA_W / 2, ARENA_H / 2 - 20, '2X VAULT RUSH!', '#FDE047');
          }
          const mult = rush ? 2 : 1;

          lootSpawnTimer -= dt;
          if (lootSpawnTimer <= 0 && loots.length < (rush ? 24 : 16)) {
            lootSpawnTimer = rush ? 0.32 : 0.6;
            spawnLoot();
          }

          laserSpawnTimer -= dt;
          if (laserSpawnTimer <= 0) {
            laserSpawnTimer = rush ? 3.1 : 4.6;
            spawnLaser();
          }

          for (const p of players) {
            p.dashCooldown = Math.max(0, p.dashCooldown - dt);
            p.dashTimer = Math.max(0, p.dashTimer - dt);
            p.magnetTimer = Math.max(0, p.magnetTimer - dt);
            p.stunTimer = Math.max(0, p.stunTimer - dt);
            if (p.comboTimer > 0) {
              p.comboTimer -= dt;
              if (p.comboTimer <= 0) p.combo = 0;
            }

            if (p.stunTimer > 0) {
              p.vx *= 0.88;
              p.vy *= 0.88;
            } else {
              let sx = 0;
              let sy = 0;
              let wantsDash = false;

              if (p.isAi) {
                let bestScore = -Infinity;
                let tx = ARENA_W / 2;
                let ty = ARENA_H / 2;
                for (const l of loots) {
                  const val = l.kind === 'sack' ? 54 : l.kind === 'diamond' ? 34 : l.kind === 'magnet' ? 40 : 14;
                  const d = Math.hypot(l.x - p.x, l.y - p.y);
                  const sc = val - d * 0.12;
                  if (sc > bestScore) {
                    bestScore = sc;
                    tx = l.x;
                    ty = l.y;
                  }
                }
                const ang = Math.atan2(ty - p.y, tx - p.x);
                sx = Math.cos(ang);
                sy = Math.sin(ang);

                for (const lz of lasers) {
                  const d = distToSegment(p.x, p.y, lz.x1, lz.y1, lz.x2, lz.y2);
                  if (d < 62) {
                    const mx = (lz.x1 + lz.x2) / 2;
                    const my = (lz.y1 + lz.y2) / 2;
                    const away = Math.atan2(p.y - my, p.x - mx);
                    sx += Math.cos(away) * 1.45;
                    sy += Math.sin(away) * 1.45;
                  }
                }

                if (p.dashCooldown <= 0 && Math.hypot(tx - p.x, ty - p.y) > 90 && Math.random() < dt * 1.4) {
                  wantsDash = true;
                }
              } else if (playerCount === 1 && canvasPointerRef.current.active) {
                const dx = canvasPointerRef.current.x - p.x;
                const dy = canvasPointerRef.current.y - p.y;
                const d = Math.hypot(dx, dy);
                if (d > 8) {
                  sx = dx / d;
                  sy = dy / d;
                }
                if (padDashQueueRef.current[p.id]) {
                  padDashQueueRef.current[p.id] = false;
                  wantsDash = true;
                }
              } else {
                const st = getSteer(p.id);
                sx = st.x;
                sy = st.y;
                if (padDashQueueRef.current[p.id]) {
                  padDashQueueRef.current[p.id] = false;
                  wantsDash = true;
                }
              }

              const mag = Math.hypot(sx, sy);
              if (mag > 0.05) {
                sx /= mag;
                sy /= mag;
                p.facing = Math.atan2(sy, sx);
              }

              if (wantsDash && p.dashCooldown <= 0) {
                p.dashTimer = 0.22;
                p.dashCooldown = 0.85;
                p.vx = Math.cos(p.facing) * 635;
                p.vy = Math.sin(p.facing) * 635;
                soundEngine.playDash();
                spawnSparks(p.x, p.y, p.color, 12);
              } else if (p.dashTimer <= 0) {
                const speed = 305;
                p.vx += (sx * speed - p.vx) * Math.min(1, dt * 12);
                p.vy += (sy * speed - p.vy) * Math.min(1, dt * 12);
              }
            }

            p.x = Math.max(FLOOR_L + 34, Math.min(FLOOR_R - 34, p.x + p.vx * dt));
            p.y = Math.max(FLOOR_T + 34, Math.min(FLOOR_B - 34, p.y + p.vy * dt));
            p.trail.push({ x: p.x, y: p.y });
            if (p.trail.length > 7) p.trail.shift();
          }

          for (let i = 0; i < players.length; i++) {
            for (let j = i + 1; j < players.length; j++) {
              const a = players[i];
              const b = players[j];
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const dist = Math.hypot(dx, dy);
              if (dist > 0 && dist < 52) {
                const nx = dx / dist;
                const ny = dy / dist;
                const overlap = 52 - dist;
                a.x -= nx * overlap * 0.5;
                b.x += nx * overlap * 0.5;

                const sameTeam = selectedMode === '2v2' && (a.id % 2 === b.id % 2);
                if (!sameTeam) {
                  if (a.dashTimer > 0 && b.dashTimer <= 0 && b.stunTimer <= 0) {
                    b.vx += nx * 420;
                    b.vy += ny * 420;
                    b.stunTimer = 0.45;
                    b.combo = 0;
                    a.bumps += 1;
                    if (b.score >= 12) {
                      b.score -= 12;
                      spawnLoot('coin', b.x + nx * 36, b.y + ny * 36, true);
                    }
                    screenShake = Math.max(screenShake, 0.25);
                    soundEngine.playBumperSmash(true);
                    spawnSparks((a.x + b.x) / 2, (a.y + b.y) / 2, '#FACC15', 16);
                    spawnRing((a.x + b.x) / 2, (a.y + b.y) / 2, '#FACC15', 96);
                  } else if (b.dashTimer > 0 && a.dashTimer <= 0 && a.stunTimer <= 0) {
                    a.vx -= nx * 420;
                    a.vy -= ny * 420;
                    a.stunTimer = 0.45;
                    a.combo = 0;
                    b.bumps += 1;
                    if (a.score >= 12) {
                      a.score -= 12;
                      spawnLoot('coin', a.x - nx * 36, a.y - ny * 36, true);
                    }
                    screenShake = Math.max(screenShake, 0.25);
                    soundEngine.playBumperSmash(true);
                    spawnSparks((a.x + b.x) / 2, (a.y + b.y) / 2, '#FACC15', 16);
                    spawnRing((a.x + b.x) / 2, (a.y + b.y) / 2, '#FACC15', 96);
                  }
                }
              }
            }
          }

          for (let i = lasers.length - 1; i >= 0; i--) {
            const lz = lasers[i];
            if (lz.warnTimer > 0) {
              lz.warnTimer -= dt;
            } else {
              lz.activeTimer -= dt;
              for (const p of players) {
                if (p.stunTimer <= 0 && distToSegment(p.x, p.y, lz.x1, lz.y1, lz.x2, lz.y2) < 28) {
                  p.stunTimer = 0.55;
                  p.combo = 0;
                  p.score = Math.max(0, p.score - 15);
                  spawnLoot('coin', p.x, p.y, true);
                  screenShake = Math.max(screenShake, 0.34);
                  soundEngine.playBombHit();
                  spawnSparks(p.x, p.y, '#FB7185', 18);
                  spawnRing(p.x, p.y, '#FB7185', 96);
                  spawnPopup(p.x, p.y - 28, 'ZAPPED -15', '#FB7185');
                }
              }
              if (lz.activeTimer <= 0) lasers.splice(i, 1);
            }
          }

          for (let i = loots.length - 1; i >= 0; i--) {
            const l = loots[i];
            l.spin += dt * 3.2;
            l.life -= dt;
            l.x = Math.max(FLOOR_L + 24, Math.min(FLOOR_R - 24, l.x + l.vx * dt));
            l.y = Math.max(FLOOR_T + 24, Math.min(FLOOR_B - 24, l.y + l.vy * dt));
            l.vx *= 0.92;
            l.vy *= 0.92;

            for (const p of players) {
              if (p.magnetTimer > 0) {
                const dist = Math.hypot(p.x - l.x, p.y - l.y);
                if (dist < 210 && dist > 1) {
                  l.x += ((p.x - l.x) / dist) * 310 * dt;
                  l.y += ((p.y - l.y) / dist) * 310 * dt;
                }
              }
            }

            let collected = false;
            for (const p of players) {
              if (Math.hypot(p.x - l.x, p.y - l.y) < 42) {
                if (l.kind === 'magnet') {
                  p.magnetTimer = 5.5;
                  p.score += 18 * mult;
                  soundEngine.playPowerUp();
                  spawnRing(l.x, l.y, '#38BDF8', 98);
                  spawnPopup(l.x, l.y - 18, `MAGNET! +$${18 * mult}`, '#38BDF8');
                } else {
                  p.combo += 1;
                  p.comboTimer = 2.4;
                  const streakMult = Math.min(4, Math.max(1, p.combo));
                  if (streakMult > p.maxCombo) p.maxCombo = streakMult;
                  const base = l.kind === 'sack' ? 45 : l.kind === 'diamond' ? 25 : 10;
                  const gain = base * streakMult * mult;
                  p.score += gain;
                  p.lootsGrabbed += 1;
                  soundEngine.playVaultCoin(l.kind);
                  if (streakMult >= 2) soundEngine.playStreakChime(streakMult);
                  if (l.kind === 'sack') {
                    screenShake = Math.max(screenShake, 0.2);
                    spawnRing(l.x, l.y, '#FACC15', 102);
                  }
                  spawnPopup(
                    l.x,
                    l.y - 16,
                    `+$${gain}${streakMult >= 2 ? ` x${streakMult}` : ''}`,
                    l.kind === 'diamond' ? '#38BDF8' : '#FDE047'
                  );
                }
                spawnSparks(l.x, l.y, '#FACC15', 14);
                collected = true;
                break;
              }
            }

            if (collected || l.life <= 0) {
              loots.splice(i, 1);
            }
          }
        }

        for (let i = sparks.length - 1; i >= 0; i--) {
          const sp = sparks[i];
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          sp.life -= dt;
          if (sp.life <= 0) sparks.splice(i, 1);
        }
        for (let i = shockwaves.length - 1; i >= 0; i--) {
          const sw = shockwaves[i];
          sw.life -= dt;
          sw.r += (sw.maxR - sw.r) * Math.min(1, dt * 12);
          if (sw.life <= 0) shockwaves.splice(i, 1);
        }
        for (let i = popups.length - 1; i >= 0; i--) {
          const pop = popups[i];
          pop.y -= 30 * dt;
          pop.life -= dt;
          if (pop.life <= 0) popups.splice(i, 1);
        }

        hudSync += dt;
        if (hudSync >= 0.1) {
          hudSync = 0;
          setTimeLeft(Math.ceil(remaining));
          setHudPlayers(players.map((p) => ({ ...p, trail: [] })));
        }
      }

      renderScene();
      if (!finished) rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      canvas.removeEventListener('pointerdown', onCanvasDown);
      window.removeEventListener('pointermove', onCanvasMove);
      window.removeEventListener('pointerup', onCanvasUp);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode, togglePause]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    padSteerRef.current[slotId] = { x: 0, y: 0 };
    padDashQueueRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    padSteerRef.current[slotId] = {
      x: Math.max(-1, Math.min(1, (e.clientX - origin.x) / 26)),
      y: Math.max(-1, Math.min(1, (e.clientY - origin.y) / 26)),
    };
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padOriginRef.current[slotId] = null;
    padSteerRef.current[slotId] = { x: 0, y: 0 };
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudPlayers.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const pressed = Boolean(pressedPads[slotId]);
    const mult = Math.min(4, Math.max(1, hud.combo));

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} vault dash control`}
        style={{
          ...(pressed
            ? {
                borderColor: '#FDE047',
                boxShadow: `0 0 36px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : {}),
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-transform select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Zap className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
          {mult >= 2 && (
            <span className="rounded-full bg-amber-300 px-1.5 text-[10px] font-black text-slate-950">
              x{mult}
            </span>
          )}
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-0.5 tabular-nums">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`$${hud.score}`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Money Grabber"
        subtitle="Drag pad / steer keys to run · Tap corner / Space to Vault Dash & dodge lasers!"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums shadow-xs ${
                isFeverHud
                  ? 'border-amber-400 bg-rose-950 text-amber-300 animate-pulse'
                  : 'border-amber-400/50 bg-[#141824] text-amber-200'
              }`}
            >
              <Timer className="h-3 w-3 text-amber-300" />
              {timeLeft}s
            </span>
            {isFeverHud && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-500/20 px-2 py-0.5 font-display text-[11px] font-extrabold text-amber-200 animate-pulse">
                <Zap className="h-3 w-3 text-amber-300" />
                FEVER 2X
              </span>
            )}
            {hudPlayers.map((p) => {
              const mult = Math.min(4, Math.max(1, p.combo));
              return (
                <div
                  key={p.id}
                  className="flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs"
                  style={{ borderColor: p.color }}
                >
                  <span
                    className={`player-badge-round p${p.id} flex h-5 w-5 items-center justify-center text-[10px] font-extrabold`}
                    style={{
                      color: p.id === 4 ? '#422006' : p.id === 3 ? '#052E16' : '#FFFFFF',
                    }}
                  >
                    {p.isAi ? 'AI' : `P${p.id}`}
                  </span>
                  <span>${p.score}</span>
                  {mult >= 2 && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-300">
                      <Flame className="h-3 w-3" />x{mult}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas ref={canvasRef} className="block h-full w-full" />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(245,158,11,0.85)]">
              {countdownText}
            </div>
          </div>
        )}

        {playerCount === 1 ? (
          renderRoundCorner(1, 'absolute bottom-2.5 left-1/2 -translate-x-1/2')
        ) : playerCount === 2 ? (
          <>
            {renderRoundCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderRoundCorner(2, 'absolute top-2.5 right-2.5')}
          </>
        ) : (
          <>
            {renderRoundCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderRoundCorner(2, 'absolute bottom-2.5 right-2.5')}
            {renderRoundCorner(3, 'absolute top-2.5 left-2.5')}
            {renderRoundCorner(4, 'absolute top-2.5 right-2.5')}
          </>
        )}
      </div>

      {isPaused && !result && (
        <GamePauseOverlay
          gameTitle="Money Grabber"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Money Grabber"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
