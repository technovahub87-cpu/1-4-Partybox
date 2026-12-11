import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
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
  magnetizedTo: number | null;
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
}

interface VaultSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  size: number;
}

interface FloatPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 45;
const FLOOR_L = 82;
const FLOOR_R = ARENA_W - 82;
const FLOOR_T = 72;
const FLOOR_B = ARENA_H - 64;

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
      { x: 240, y: 450, face: -0.6 },
      { x: 800, y: 170, face: 2.5 },
      { x: 240, y: 170, face: 0.6 },
      { x: 800, y: 450, face: -2.5 },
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
      };
    });

    const loots: VaultLoot[] = [];
    const lasers: SecurityLaser[] = [];
    const sparks: VaultSpark[] = [];
    const popups: FloatPopup[] = [];
    let lootIdSeq = 1;
    let lootSpawnTimer = 0.2;
    let laserSpawnTimer = 5.5;
    let vaultWheelAngle = 0;

    let countdownTimer = 1.65;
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
        (roll < 0.08 ? 'magnet' : roll < 0.25 ? 'sack' : roll < 0.5 ? 'diamond' : 'coin');
      const ang = Math.random() * Math.PI * 2;
      const spd = burst ? 120 + Math.random() * 140 : 0;
      loots.push({
        id: lootIdSeq++,
        x: px ?? FLOOR_L + 40 + Math.random() * (FLOOR_R - FLOOR_L - 80),
        y: py ?? FLOOR_T + 40 + Math.random() * (FLOOR_B - FLOOR_T - 80),
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        kind,
        spin: Math.random() * Math.PI * 2,
        life: 14,
        magnetizedTo: null,
      });
    };

    for (let i = 0; i < 12; i++) spawnLoot();

    const spawnLaser = () => {
      if (lasers.length >= 10) lasers.shift();
      const horiz = Math.random() < 0.55;
      if (horiz) {
        const y = FLOOR_T + 65 + Math.random() * (FLOOR_B - FLOOR_T - 130);
        lasers.push({ x1: FLOOR_L, y1: y, x2: FLOOR_R, y2: y, warnTimer: 1.25, activeTimer: 1.1 });
      } else {
        const x = FLOOR_L + 110 + Math.random() * (FLOOR_R - FLOOR_L - 220);
        lasers.push({ x1: x, y1: FLOOR_T, x2: x, y2: FLOOR_B, warnTimer: 1.25, activeTimer: 1.1 });
      }
      soundEngine.playHazardWarn();
    };

    const spawnSparks = (x: number, y: number, color: string, count = 12) => {
      for (let i = 0; i < count; i++) {
        if (sparks.length >= 90) sparks.shift();
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const spd = 70 + Math.random() * 180;
        sparks.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          color,
          life: 0.45 + Math.random() * 0.25,
          size: 3 + Math.random() * 3.5,
        });
      }
    };

    const spawnPopup = (x: number, y: number, text: string, color: string) => {
      if (popups.length >= 16) popups.shift();
      popups.push({ x, y, text, color, life: 0.9 });
    };

    setHudPlayers([...players]);
    setTimeLeft(MATCH_DURATION);

    const keyDown = (e: KeyboardEvent) => {
      keysHeldRef.current.add(e.key.toLowerCase());
      keysHeldRef.current.add(e.code);
      if (e.key === ' ') {
        e.preventDefault();
        padDashQueueRef.current[1] = true;
      } else if (e.key === 'Enter') {
        e.preventDefault();
        padDashQueueRef.current[2] = true;
      } else if (e.key.toLowerCase() === 'u') {
        padDashQueueRef.current[3] = true;
      } else if (e.code === 'Numpad0' || e.key.toLowerCase() === 'r') {
        padDashQueueRef.current[4] = true;
      }
    };

    const keyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.key.toLowerCase());
      keysHeldRef.current.delete(e.code);
    };

    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);

    const getSteer = (id: 1 | 2 | 3 | 4) => {
      const k = keysHeldRef.current;
      const p = padSteerRef.current[id] ?? { x: 0, y: 0 };
      let x = p.x;
      let y = p.y;
      if (id === 1) {
        if (k.has('a')) x -= 1;
        if (k.has('d')) x += 1;
        if (k.has('w')) y -= 1;
        if (k.has('s')) y += 1;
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
        if (k.has('Numpad4')) x -= 1;
        if (k.has('Numpad6')) x += 1;
        if (k.has('Numpad8')) y -= 1;
        if (k.has('Numpad2')) y += 1;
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
        headline = aWins ? 'Team Red (P1 + P3) Wins!' : 'Team Blue (P2 + P4) Wins!';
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
      const rushMode = remaining <= 10;
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#13332C',
        mid: '#0D2122',
        bottom: '#060E12',
      });

      // Steel Vault Backdrop across entire visible stage
      const bg = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        40,
        ARENA_W / 2,
        ARENA_H / 2,
        Math.max(stage.visibleW, stage.visibleH) * 0.65
      );
      bg.addColorStop(0, '#13332C');
      bg.addColorStop(0.58, '#0D2122');
      bg.addColorStop(1, '#060E12');
      ctx.fillStyle = bg;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, stage.visibleH);

      // Giant Brushed-Steel Vault Door Gear Emblem Embedded in Floor Center
      ctx.save();
      ctx.translate(ARENA_W / 2, ARENA_H / 2 + 4);
      ctx.rotate(vaultWheelAngle);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(0, 0, 155, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI * 2 * i) / 8;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 44, Math.sin(a) * 44);
        ctx.lineTo(Math.cos(a) * 148, Math.sin(a) * 148);
        ctx.stroke();
      }
      ctx.restore();

      // Vault Floor Marble Border & Inlay
      ctx.strokeStyle = rushMode ? '#FACC15' : '#475569';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(FLOOR_L, FLOOR_T, FLOOR_R - FLOOR_L, FLOOR_B - FLOOR_T, 22);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(250, 204, 21, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(FLOOR_L + 10, FLOOR_T + 10, FLOOR_R - FLOOR_L - 20, FLOOR_B - FLOOR_T - 20, 16);
      ctx.stroke();

      if (rushMode) {
        ctx.fillStyle = 'rgba(250, 204, 21, 0.18)';
        ctx.font = '900 22px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('2X VAULT RUSH!', ARENA_W / 2, FLOOR_T + 30);
      }

      // Security Lasers
      for (const lz of lasers) {
        ctx.save();
        if (lz.warnTimer > 0) {
          ctx.setLineDash([10, 8]);
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(lz.x1, lz.y1);
          ctx.lineTo(lz.x2, lz.y2);
          ctx.stroke();
        } else {
          ctx.strokeStyle = 'rgba(244, 63, 94, 0.35)';
          ctx.lineWidth = 16;
          ctx.beginPath();
          ctx.moveTo(lz.x1, lz.y1);
          ctx.lineTo(lz.x2, lz.y2);
          ctx.stroke();

          ctx.strokeStyle = '#FDA4AF';
          ctx.lineWidth = 4.5;
          ctx.beginPath();
          ctx.moveTo(lz.x1, lz.y1);
          ctx.lineTo(lz.x2, lz.y2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Vault Loots
      for (const l of loots) {
        ctx.save();
        ctx.translate(l.x, l.y);
        const bob = Math.sin(l.spin * 1.8) * 3;
        ctx.translate(0, bob);
        ctx.scale(1.26, 1.26);

        // Soft shadow
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath();
        ctx.ellipse(0, 16 - bob, 13, 5, 0, 0, Math.PI * 2);
        ctx.fill();

        if (l.kind === 'coin') {
          const sx = 0.55 + Math.abs(Math.cos(l.spin)) * 0.45;
          ctx.scale(sx, 1);
          const cg = ctx.createRadialGradient(-4, -4, 2, 0, 0, 14);
          cg.addColorStop(0, '#FEF9C3');
          cg.addColorStop(0.55, '#FACC15');
          cg.addColorStop(1, '#B45309');
          ctx.fillStyle = cg;
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2;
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
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-10, -10);
          ctx.lineTo(10, -10);
          ctx.lineTo(16, -2);
          ctx.lineTo(0, 16);
          ctx.lineTo(-16, -2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (l.kind === 'sack') {
          const sg = ctx.createRadialGradient(-5, -4, 2, 0, 4, 20);
          sg.addColorStop(0, '#FDE047');
          sg.addColorStop(0.65, '#D97706');
          sg.addColorStop(1, '#78350F');
          ctx.fillStyle = sg;
          ctx.strokeStyle = '#FEF9C3';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(-12, -8);
          ctx.quadraticCurveTo(-20, 6, -13, 16);
          ctx.lineTo(13, 16);
          ctx.quadraticCurveTo(20, 6, 12, -8);
          ctx.lineTo(8, -16);
          ctx.lineTo(-8, -16);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#DC2626';
          ctx.beginPath();
          ctx.roundRect(-8, -10, 16, 4, 2);
          ctx.fill();
          ctx.fillStyle = '#FEF9C3';
          ctx.font = '900 16px Outfit, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('$', 0, 10);
        } else {
          // Coin Magnet Powerup
          ctx.rotate(Math.sin(l.spin) * 0.25);
          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = 7;
          ctx.lineCap = 'butt';
          ctx.beginPath();
          ctx.arc(0, 2, 11, Math.PI, 0, false);
          ctx.stroke();
          ctx.fillStyle = '#E2E8F0';
          ctx.beginPath();
          ctx.roundRect(-14.5, 2, 7, 9, 2);
          ctx.roundRect(7.5, 2, 7, 9, 2);
          ctx.fill();
        }

        ctx.restore();
      }

      // Collector Runners
      for (const p of players) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.scale(1.32, 1.32);

        // Magnet aura ring
        if (p.magnetTimer > 0) {
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
          ctx.lineWidth = 3;
          ctx.setLineDash([7, 5]);
          ctx.beginPath();
          ctx.arc(0, 0, 38, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Dash wake
        if (p.dashTimer > 0) {
          ctx.strokeStyle = '#FEF08A';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(0, 0, 31, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Shadow
        ctx.fillStyle = 'rgba(0,0,0,0.42)';
        ctx.beginPath();
        ctx.ellipse(0, 14, 24, 10, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.rotate(p.facing);

        // Plump Loot Sack carried on back
        const bagScale = Math.min(1.45, 0.85 + p.lootsGrabbed * 0.03);
        ctx.fillStyle = '#D97706';
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(-15, 0, 11 * bagScale, 14 * bagScale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Shaded Collector Torso / Cap
        const rg = ctx.createRadialGradient(-4, -5, 3, 0, 0, 22);
        rg.addColorStop(0, '#FFFFFF');
        rg.addColorStop(0.32, p.color);
        rg.addColorStop(1, '#090D16');
        ctx.fillStyle = rg;
        ctx.strokeStyle = p.stunTimer > 0 ? '#FB7185' : '#FFFFFF';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Reaching Collector Gloves
        ctx.fillStyle = '#FEF9C3';
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(17, -11, 5.5, 0, Math.PI * 2);
        ctx.arc(17, 11, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Eyes looking forward
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(7, -6, 4.2, 0, Math.PI * 2);
        ctx.arc(7, 6, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#090D16';
        ctx.beginPath();
        ctx.arc(8.5, -6, 2, 0, Math.PI * 2);
        ctx.arc(8.5, 6, 2, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();

        // Player Badge above head
        ctx.save();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '900 13px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 3.5;
        const tag = `${p.isAi ? 'AI' : `P${p.id}`} · $${p.score}`;
        ctx.strokeText(tag, p.x, p.y - 38);
        ctx.fillText(tag, p.x, p.y - 38);
        ctx.restore();
      }

      // Sparks & Popups
      for (const sp of sparks) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, sp.life * 1.6));
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const pop of popups) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, pop.life * 1.3));
        ctx.font = '900 18px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4;
        ctx.strokeText(pop.text, pop.x, pop.y);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        ctx.restore();
      }

      endFullStage(ctx);
    };

    let lastTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (!isPausedRef.current && !finished) {
        vaultWheelAngle += dt * 0.25;

        if (countdownTimer > 0) {
          countdownTimer -= dt;
          const n = Math.ceil(countdownTimer * 1.8);
          if (n !== lastCountMark && n >= 1 && n <= 3) {
            lastCountMark = n;
            soundEngine.playCountdownTick(false);
            setCountdownText(String(n));
          }
          if (countdownTimer <= 0) {
            soundEngine.playCountdownTick(true);
            setCountdownText('HEIST!');
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 500);
          }
        } else {
          remaining = Math.max(0, remaining - dt);
          if (remaining <= 0) {
            finalizeMatch();
          }

          const mult = remaining <= 10 ? 2 : 1;

          lootSpawnTimer -= dt;
          if (lootSpawnTimer <= 0 && loots.length < (remaining <= 10 ? 22 : 15)) {
            lootSpawnTimer = remaining <= 10 ? 0.34 : 0.65;
            spawnLoot();
          }

          laserSpawnTimer -= dt;
          if (laserSpawnTimer <= 0) {
            laserSpawnTimer = remaining <= 10 ? 3.2 : 4.8;
            spawnLaser();
          }

          // Players Move & Dash
          for (const p of players) {
            p.dashCooldown = Math.max(0, p.dashCooldown - dt);
            p.dashTimer = Math.max(0, p.dashTimer - dt);
            p.magnetTimer = Math.max(0, p.magnetTimer - dt);
            p.stunTimer = Math.max(0, p.stunTimer - dt);

            if (p.stunTimer > 0) {
              p.vx *= 0.88;
              p.vy *= 0.88;
            } else {
              let sx = 0;
              let sy = 0;
              let wantsDash = false;

              if (p.isAi) {
                // Target highest value safe loot
                let bestScore = -Infinity;
                let tx = ARENA_W / 2;
                let ty = ARENA_H / 2;
                for (const l of loots) {
                  const val = l.kind === 'sack' ? 50 : l.kind === 'diamond' ? 32 : l.kind === 'magnet' ? 38 : 12;
                  const d = Math.hypot(l.x - p.x, l.y - p.y);
                  const sc = val - d * 0.11;
                  if (sc > bestScore) {
                    bestScore = sc;
                    tx = l.x;
                    ty = l.y;
                  }
                }
                const ang = Math.atan2(ty - p.y, tx - p.x);
                sx = Math.cos(ang);
                sy = Math.sin(ang);

                // Steer away from active/warning lasers
                for (const lz of lasers) {
                  const d = distToSegment(p.x, p.y, lz.x1, lz.y1, lz.x2, lz.y2);
                  if (d < 52) {
                    const mx = (lz.x1 + lz.x2) / 2;
                    const my = (lz.y1 + lz.y2) / 2;
                    const away = Math.atan2(p.y - my, p.x - mx);
                    sx += Math.cos(away) * 1.4;
                    sy += Math.sin(away) * 1.4;
                  }
                }

                if (p.dashCooldown <= 0 && Math.hypot(tx - p.x, ty - p.y) > 95 && Math.random() < dt * 1.3) {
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
                p.dashCooldown = 0.9;
                p.vx = Math.cos(p.facing) * 610;
                p.vy = Math.sin(p.facing) * 610;
                soundEngine.playDash();
                spawnSparks(p.x, p.y, p.color, 8);
              } else if (p.dashTimer <= 0) {
                const speed = 285;
                p.vx += (sx * speed - p.vx) * Math.min(1, dt * 12);
                p.vy += (sy * speed - p.vy) * Math.min(1, dt * 12);
              }
            }

            p.x = Math.max(FLOOR_L + 22, Math.min(FLOOR_R - 22, p.x + p.vx * dt));
            p.y = Math.max(FLOOR_T + 22, Math.min(FLOOR_B - 22, p.y + p.vy * dt));
          }

          // Runner-to-Runner Bump Steals!
          for (let i = 0; i < players.length; i++) {
            for (let j = i + 1; j < players.length; j++) {
              const a = players[i];
              const b = players[j];
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const dist = Math.hypot(dx, dy);
              if (dist > 0 && dist < 42) {
                const nx = dx / dist;
                const ny = dy / dist;
                const overlap = 42 - dist;
                a.x -= nx * overlap * 0.5;
                b.x += nx * overlap * 0.5;

                if (a.dashTimer > 0 && b.dashTimer <= 0 && b.stunTimer <= 0) {
                  b.vx += nx * 380;
                  b.vy += ny * 380;
                  b.stunTimer = 0.45;
                  a.bumps += 1;
                  if (b.score >= 10) {
                    b.score -= 10;
                    spawnLoot('coin', b.x + nx * 30, b.y + ny * 30, true);
                  }
                  soundEngine.playBumperSmash(true);
                  spawnSparks((a.x + b.x) / 2, (a.y + b.y) / 2, '#FACC15', 14);
                } else if (b.dashTimer > 0 && a.dashTimer <= 0 && a.stunTimer <= 0) {
                  a.vx -= nx * 380;
                  a.vy -= ny * 380;
                  a.stunTimer = 0.45;
                  b.bumps += 1;
                  if (a.score >= 10) {
                    a.score -= 10;
                    spawnLoot('coin', a.x - nx * 30, a.y - ny * 30, true);
                  }
                  soundEngine.playBumperSmash(true);
                  spawnSparks((a.x + b.x) / 2, (a.y + b.y) / 2, '#FACC15', 14);
                }
              }
            }
          }

          // Lasers update & zaps
          for (let i = lasers.length - 1; i >= 0; i--) {
            const lz = lasers[i];
            if (lz.warnTimer > 0) {
              lz.warnTimer -= dt;
            } else {
              lz.activeTimer -= dt;
              for (const p of players) {
                if (p.stunTimer <= 0 && distToSegment(p.x, p.y, lz.x1, lz.y1, lz.x2, lz.y2) < 22) {
                  p.stunTimer = 0.55;
                  p.score = Math.max(0, p.score - 15);
                  spawnLoot('coin', p.x, p.y, true);
                  soundEngine.playBombHit();
                  spawnSparks(p.x, p.y, '#FB7185', 14);
                  spawnPopup(p.x, p.y - 26, 'ZAPPED -15', '#FB7185');
                }
              }
              if (lz.activeTimer <= 0) lasers.splice(i, 1);
            }
          }

          // Loot update, magnet pull & pickup
          for (let i = loots.length - 1; i >= 0; i--) {
            const l = loots[i];
            l.spin += dt * 3.2;
            l.life -= dt;
            l.x = Math.max(FLOOR_L + 18, Math.min(FLOOR_R - 18, l.x + l.vx * dt));
            l.y = Math.max(FLOOR_T + 18, Math.min(FLOOR_B - 18, l.y + l.vy * dt));
            l.vx *= 0.92;
            l.vy *= 0.92;

            // Magnet attract
            for (const p of players) {
              if (p.magnetTimer > 0) {
                const dist = Math.hypot(p.x - l.x, p.y - l.y);
                if (dist < 175 && dist > 1) {
                  l.x += ((p.x - l.x) / dist) * 280 * dt;
                  l.y += ((p.y - l.y) / dist) * 280 * dt;
                }
              }
            }

            let collected = false;
            for (const p of players) {
              if (Math.hypot(p.x - l.x, p.y - l.y) < 33) {
                if (l.kind === 'magnet') {
                  p.magnetTimer = 5.5;
                  p.score += 15 * mult;
                  soundEngine.playPowerUp();
                  spawnPopup(l.x, l.y - 16, `MAGNET! +$${15 * mult}`, '#38BDF8');
                } else {
                  const base = l.kind === 'sack' ? 45 : l.kind === 'diamond' ? 25 : 10;
                  const gain = base * mult;
                  p.score += gain;
                  p.lootsGrabbed += 1;
                  soundEngine.playVaultCoin(l.kind);
                  spawnPopup(l.x, l.y - 14, `+$${gain}`, l.kind === 'diamond' ? '#38BDF8' : '#FDE047');
                }
                spawnSparks(l.x, l.y, '#FACC15', 10);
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
          setHudPlayers(players.map((p) => ({ ...p })));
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
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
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
        subtitle="Drag pad / steer keys to run · Tap corner / Space to Vault Dash, steal coins & dodge security lasers!"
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
                timeLeft <= 10
                  ? 'border-amber-400 bg-rose-950 text-amber-300 animate-pulse'
                  : 'border-amber-400/50 bg-[#141824] text-amber-200'
              }`}
            >
              <Timer className="h-3 w-3 text-amber-300" />
              {timeLeft}s
            </span>
            {hudPlayers.map((p) => (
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
                {p.magnetTimer > 0 && <Flame className="h-3 w-3 text-sky-300" />}
              </div>
            ))}
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas
          ref={canvasRef}
          className="block h-full w-full"
        />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(250,204,21,0.85)]">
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
