import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Gem, Hand, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface SurferPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  hopTimer: number;
  hopCooldown: number;
  shieldTimer: number;
  scorchTimer: number;
  score: number;
  gemsCollected: number;
  combo: number;
  maxCombo: number;
  aiPhase: number;
  trail: Array<{ x: number; y: number }>;
}

interface BasaltIsland {
  id: number;
  x: number;
  y: number;
  vx: number;
  rx: number;
  ry: number;
  cracked: boolean;
  points: Array<{ ax: number; ay: number }>;
}

interface MagmaGem {
  id: number;
  x: number;
  y: number;
  vy: number;
  kind: 'ruby' | 'crown' | 'shield';
  radius: number;
  phase: number;
}

interface LavaPlume {
  id: number;
  x: number;
  y: number;
  r: number;
  warnTimer: number;
  eruptTimer: number;
}

const ARENA_W = 900;
const ARENA_H = 560;
const MATCH_DURATION = 45;
const FEVER_THRESHOLD = 10;

function lerpHex(hexA: string, hexB: string, t: number): string {
  const c = Math.max(0, Math.min(1, t));
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) * (1 - c) + ((b >> 16) & 255) * c);
  const g = Math.round(((a >> 8) & 255) * (1 - c) + ((b >> 8) & 255) * c);
  const bl = Math.round((a & 255) * (1 - c) + (b & 255) * c);
  return `rgb(${r}, ${g}, ${bl})`;
}

function computeSafeStage(cssW: number, cssH: number, playerCount: number) {
  let padSide = 12;
  let padTop = 10;
  let padBot = cssW >= 640 ? 124 : 114;
  if (playerCount >= 2) {
    const wingW = Math.max(1, cssW - 248);
    const wingH = Math.max(1, cssH - 18);
    const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);
    const bandTop = cssW >= 640 ? 122 : 114;
    const bandW = Math.max(1, cssW - 24);
    const bandH = Math.max(1, cssH - bandTop * 2);
    const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);
    if (wingW >= 320 && sWing >= sBand) {
      padSide = cssW >= 640 ? 124 : 114;
      padTop = 10;
      padBot = 10;
    } else {
      padSide = 12;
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

function makeIslandShape(seed: number): Array<{ ax: number; ay: number }> {
  const pts: Array<{ ax: number; ay: number }> = [];
  const count = 14;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const wobble = 0.86 + Math.sin(seed * 3.1 + i * 2.2) * 0.12;
    pts.push({ ax: Math.cos(a) * wobble, ay: Math.sin(a) * wobble });
  }
  return pts;
}

export const LavaSurfersGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<SurferPlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padVecRef = useRef<Record<number, { x: number; y: number }>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const hopQueueRef = useRef<Record<number, boolean>>({});

  // Lock intended landscape orientation when supported
  useEffect(() => {
    const ori = (window.screen as unknown as {
      orientation?: { lock?: (o: string) => Promise<void>; unlock?: () => void };
    })?.orientation;
    let locked = false;
    if (ori?.lock) {
      ori
        .lock('landscape')
        .then(() => {
          locked = true;
        })
        .catch(() => {});
    }
    return () => {
      if (locked) {
        try {
          ori?.unlock?.();
        } catch {
          // Ignore unlock errors
        }
      }
    };
  }, []);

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
    const players: SurferPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const startX = ARENA_W * (0.24 + ((idx + 0.5) / total) * 0.52);
      const startY = ARENA_H * (idx % 2 === 0 ? 0.38 : 0.65);
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: startX,
        y: startY,
        vx: 0,
        vy: 0,
        facing: 0,
        hopTimer: 0,
        hopCooldown: 0,
        shieldTimer: 0,
        scorchTimer: 0,
        score: 0,
        gemsCollected: 0,
        combo: 0,
        maxCombo: 1,
        aiPhase: idx * 1.9,
        trail: [],
      };
    });

    const islands: BasaltIsland[] = [
      { id: 1, x: 205, y: 185, vx: 42, rx: 132, ry: 72, cracked: false, points: makeIslandShape(1.4) },
      { id: 2, x: 470, y: 295, vx: -46, rx: 142, ry: 76, cracked: false, points: makeIslandShape(2.7) },
      { id: 3, x: 730, y: 175, vx: -36, rx: 126, ry: 68, cracked: true, points: makeIslandShape(3.9) },
      { id: 4, x: 290, y: 420, vx: 48, rx: 134, ry: 70, cracked: false, points: makeIslandShape(5.2) },
      { id: 5, x: 675, y: 430, vx: -42, rx: 128, ry: 66, cracked: true, points: makeIslandShape(6.8) },
    ];

    const gems: MagmaGem[] = [];
    const plumes: LavaPlume[] = [];
    let nextEntityId = 10;
    let gemSpawnTimer = 0.2;
    let plumeSpawnTimer = 1.5;
    let stageLevel = 1;
    let themeBlend = 0;
    let feverTriggered = false;
    let screenShake = 0;

    const embers = Array.from({ length: 72 }, (_, i) => ({
      x: ((i * 193) % (ARENA_W + 320)) - 160,
      y: ((i * 97) % (ARENA_H + 160)) - 80,
      size: 3.5 + (i % 4) * 1.6,
      rot: i * 0.9,
      speed: 28 + (i % 5) * 15,
      phase: i * 0.7,
    }));

    const particles: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      r: number;
      rot: number;
      life: number;
      maxLife: number;
      color: string;
    }> = [];

    const rings: Array<{
      x: number;
      y: number;
      r: number;
      maxR: number;
      life: number;
      color: string;
    }> = [];

    const callouts: Array<{
      x: number;
      y: number;
      text: string;
      color: string;
      life: number;
      scale: number;
    }> = [];

    const spawnBurst = (x: number, y: number, color: string, count = 20) => {
      for (let i = 0; i < count; i++) {
        if (particles.length > 200) particles.shift();
        const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const spd = 95 + Math.random() * 230;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          r: 4.5 + Math.random() * 5.5,
          rot: a,
          life: 0.48 + Math.random() * 0.25,
          maxLife: 0.72,
          color,
        });
      }
    };

    const spawnRing = (x: number, y: number, color: string, maxR = 116) => {
      if (rings.length > 28) rings.shift();
      rings.push({ x, y, r: 18, maxR, life: 0.44, color });
    };

    const spawnGem = (forceCrown = false) => {
      if (gems.length >= 11) return;
      const roll = Math.random();
      const kind: MagmaGem['kind'] = forceCrown || roll > 0.8 ? 'crown' : roll < 0.16 ? 'shield' : 'ruby';
      gems.push({
        id: nextEntityId++,
        x: 92 + Math.random() * (ARENA_W - 184),
        y: 86 + Math.random() * (ARENA_H - 172),
        vy: (Math.random() - 0.5) * 22,
        kind,
        radius: kind === 'crown' ? 35 : 29,
        phase: Math.random() * Math.PI * 2,
      });
    };

    for (let i = 0; i < 6; i++) spawnGem(i === 0);

    const syncHud = () => setHudPlayers(players.map((p) => ({ ...p })));
    syncHud();

    const keyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
        e.preventDefault();
        togglePause();
        return;
      }
      const k = e.key.toLowerCase();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        e.preventDefault();
      }
      keysHeldRef.current.add(k);
      if (k === ' ') hopQueueRef.current[1] = true;
      if (k === 'enter') hopQueueRef.current[2] = true;
      if (k === 'u') hopQueueRef.current[3] = true;
      if (k === 'r') hopQueueRef.current[4] = true;
    };

    const keyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.key.toLowerCase());
    };

    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);

    let elapsed = 0;
    let countdownStep = 3;
    let phase: 'COUNTDOWN' | 'PLAYING' | 'DONE' = 'COUNTDOWN';
    let lastTs = performance.now();
    let rafId = 0;
    let finished = false;
    let hudSyncTimer = 0;
    let countdownClearTimer: number | null = null;

    soundEngine.playCountdownTick(false);

    const finalizeMatch = () => {
      if (finished) return;
      finished = true;
      phase = 'DONE';

      const is2v2 = selectedMode === '2v2' && players.length === 4;
      let winningHumanIds: Array<1 | 2 | 3 | 4> = [];
      let headline = 'Volcano Victory!';
      let subline = 'Cleanest magma surfing across the caldera!';

      if (is2v2) {
        const teamA = players[0].score + players[2].score;
        const teamB = players[1].score + players[3].score;
        if (teamA > teamB) {
          winningHumanIds = [1, 3];
          headline = 'Team Red & Green Rule the Magma!';
          subline = `Team A surfed to ${teamA} vs ${teamB} pts.`;
        } else if (teamB > teamA) {
          winningHumanIds = [2, 4];
          headline = 'Team Blue & Yellow Rule the Magma!';
          subline = `Team B surfed to ${teamB} vs ${teamA} pts.`;
        } else {
          winningHumanIds = [1, 2, 3, 4];
          headline = 'Caldera Draw!';
          subline = `Both squads tied at ${teamA} pts!`;
        }
      } else {
        const bestScore = Math.max(...players.map((p) => p.score));
        const winners = players.filter((p) => p.score === bestScore);
        winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
        if (winners.length > 1) {
          headline = 'Molten Tie!';
          subline = `Rivals tied at ${bestScore} pts!`;
        } else if (winners[0].isAi) {
          headline = `${winners[0].name} Won the Surf!`;
          subline = `Beat the heat with ${bestScore} pts.`;
        } else {
          headline = `${winners[0].name} Is Magma King!`;
          subline = `Blazed through with ${bestScore} pts (x${winners[0].maxCombo} peak combo)!`;
        }
      }

      soundEngine.playVictory();
      const matchRes: MatchResult = {
        headline,
        subline,
        highlights: [
          `Peak streak: x${Math.max(...players.map((p) => p.maxCombo))}`,
          `Total gems carved: ${players.reduce((s, p) => s + p.gemsCollected, 0)}`,
        ],
        winningHumanIds,
        entries: [...players]
          .sort((a, b) => b.score - a.score)
          .map((p) => ({
            slotId: p.id,
            name: p.name,
            isAi: p.isAi,
            colorHex: p.color,
            scoreLabel: `${p.score} pts`,
            numericScore: p.score,
            isWinner: is2v2
              ? winningHumanIds.includes(p.id)
              : p.score === Math.max(...players.map((x) => x.score)),
          })),
      };
      setResult(matchRes);
      onMatchComplete(matchRes);
    };

    const drawSurfer = (p: SurferPlayer, t: number) => {
      const hopArc = p.hopTimer > 0 ? Math.sin((p.hopTimer / 0.34) * Math.PI) : 0;
      const hopScale = 1 + hopArc * 0.42;
      const hoverBob = Math.sin(t * 7 + p.id) * 3.5;
      const flash = p.scorchTimer > 0 && Math.floor(t * 18) % 2 === 0;
      const tilt = Math.max(-0.42, Math.min(0.42, p.vx / 480));

      // Tapered fiery surf-wake ribbon behind the board
      if (p.trail.length >= 2) {
        ctx.save();
        ctx.strokeStyle = p.hopTimer > 0 ? '#FEF08A' : '#FB923C';
        ctx.lineCap = 'round';
        for (let i = 1; i < p.trail.length; i++) {
          const prev = p.trail[i - 1];
          const cur = p.trail[i];
          const frac = i / p.trail.length;
          ctx.globalAlpha = frac * 0.55;
          ctx.lineWidth = 4 + frac * 22;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y + 18);
          ctx.lineTo(cur.x, cur.y + 18);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.save();
      ctx.translate(p.x, p.y + hoverBob - hopArc * 34);
      ctx.scale(hopScale * 2.22, hopScale * 2.22);
      if (flash) ctx.globalAlpha = 0.48;

      // Hexagonal Heat Shield Aura when active
      if (p.shieldTimer > 0) {
        ctx.save();
        ctx.rotate(t * 1.4);
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 3.2;
        ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const r = 45;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      ctx.rotate(tilt);

      // Molten Wave Spray & Spark Arcs under Surfboard
      ctx.strokeStyle = p.hopTimer > 0 ? '#FEF08A' : 'rgba(253, 186, 116, 0.78)';
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      for (let sp = 0; sp < 3; sp++) {
        const sy = 25 + sp * 2.6 + Math.sin(t * 24 + sp * 2 + p.id) * 1.8;
        ctx.beginPath();
        ctx.moveTo(-28 + sp * 9, sy);
        ctx.quadraticCurveTo(-10 + sp * 11, sy + 5, 16 + sp * 8, sy - 1);
        ctx.stroke();
      }

      // Dual Rear Jet Thruster Flame Plumes
      const flameLen = 24 + Math.sin(t * 32 + p.id) * 7 + (p.hopTimer > 0 ? 20 : 0);
      const outerFlame = ctx.createLinearGradient(-34, 14, -34 - flameLen, 18);
      outerFlame.addColorStop(0, '#FFFFFF');
      outerFlame.addColorStop(0.42, '#FEF08A');
      outerFlame.addColorStop(0.75, '#F97316');
      outerFlame.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = outerFlame;
      ctx.beginPath();
      ctx.moveTo(-34, 7);
      ctx.lineTo(-34 - flameLen, 13);
      ctx.lineTo(-32, 18);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-34, 16);
      ctx.lineTo(-34 - flameLen * 0.9, 22);
      ctx.lineTo(-32, 26);
      ctx.closePath();
      ctx.fill();

      // Rear Sculpted Thruster Pod
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-36, 9);
      ctx.lineTo(-26, 7);
      ctx.lineTo(-24, 21);
      ctx.lineTo(-35, 22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Hydrofoil Surfboard Fin
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.moveTo(-18, 20);
      ctx.lineTo(-26, 30);
      ctx.lineTo(-10, 23);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Sculpted Flame-Tipped Hydrofoil Surfboard
      const boardGrad = ctx.createLinearGradient(-34, 4, 42, 24);
      boardGrad.addColorStop(0, '#1E1B2E');
      boardGrad.addColorStop(0.35, p.color);
      boardGrad.addColorStop(0.85, '#FEF08A');
      boardGrad.addColorStop(1, '#FFFFFF');
      ctx.fillStyle = boardGrad;
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(-34, 15);
      ctx.quadraticCurveTo(-12, 3, 28, 6);
      ctx.lineTo(44, 12);
      ctx.quadraticCurveTo(30, 24, -14, 25);
      ctx.quadraticCurveTo(-28, 24, -34, 15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Deck Racing Stripe
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-22, 16);
      ctx.quadraticCurveTo(8, 12, 32, 13);
      ctx.stroke();

      // Windswept Hero Scarf / Cape
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3;
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.moveTo(-4, -9);
      ctx.quadraticCurveTo(-24 - Math.sin(t * 15) * 5, -18, -36, -5);
      ctx.quadraticCurveTo(-24, 2, -6, -1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Crouched Surfer Legs & Armored Surf Boots on Deck Pads
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.moveTo(-11, 2);
      ctx.lineTo(-16, 13);
      ctx.lineTo(-7, 15);
      ctx.lineTo(-3, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(5, 2);
      ctx.lineTo(14, 12);
      ctx.lineTo(22, 13);
      ctx.lineTo(12, 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Sculpted Athletic Wetsuit Torso + Shoulder Guards
      const torsoGrad = ctx.createLinearGradient(-12, -16, 14, 6);
      torsoGrad.addColorStop(0, '#FFFFFF');
      torsoGrad.addColorStop(0.35, p.color);
      torsoGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = torsoGrad;
      ctx.beginPath();
      ctx.moveTo(-12, -11);
      ctx.lineTo(0, -16);
      ctx.lineTo(13, -10);
      ctx.lineTo(9, 4);
      ctx.lineTo(-9, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Outstretched Balancing Arm
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(8, -11);
      ctx.lineTo(23, -6);
      ctx.lineTo(20, 0);
      ctx.lineTo(7, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Angular Aerodynamic Surf Helmet (Non-Circular!)
      const helmGrad = ctx.createLinearGradient(-10, -34, 14, -14);
      helmGrad.addColorStop(0, '#FFFFFF');
      helmGrad.addColorStop(0.45, p.color);
      helmGrad.addColorStop(1, '#1E1B4B');
      ctx.fillStyle = helmGrad;
      ctx.beginPath();
      ctx.moveTo(-12, -19);
      ctx.lineTo(-15, -28);
      ctx.lineTo(-3, -34);
      ctx.lineTo(11, -30);
      ctx.lineTo(15, -20);
      ctx.lineTo(8, -13);
      ctx.lineTo(-7, -13);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Unique Per-Player Helmet Crest / Spoiler Fin
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      if (p.id === 1) {
        // Twin swept flame horns
        ctx.moveTo(-9, -31);
        ctx.lineTo(-17, -40);
        ctx.lineTo(-3, -34);
      } else if (p.id === 2) {
        // Swept jet dorsal fin
        ctx.moveTo(-11, -29);
        ctx.lineTo(-18, -37);
        ctx.lineTo(2, -33);
      } else if (p.id === 3) {
        // Sharp shark ridge
        ctx.moveTo(-4, -33);
        ctx.lineTo(1, -42);
        ctx.lineTo(7, -32);
      } else {
        // Lightning crown crest
        ctx.moveTo(-5, -33);
        ctx.lineTo(-2, -41);
        ctx.lineTo(4, -37);
        ctx.lineTo(9, -41);
        ctx.lineTo(10, -31);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Mirrored Wrap-Around Flame Visor
      const visorGrad = ctx.createLinearGradient(0, -28, 14, -18);
      visorGrad.addColorStop(0, '#E0F2FE');
      visorGrad.addColorStop(0.55, '#38BDF8');
      visorGrad.addColorStop(1, '#0284C7');
      ctx.fillStyle = visorGrad;
      ctx.beginPath();
      ctx.moveTo(0, -27);
      ctx.lineTo(13, -26);
      ctx.lineTo(15, -20);
      ctx.lineTo(5, -18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();

      ctx.save();
      ctx.font = '900 17px Outfit, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 5;
      const tag = p.isAi ? 'AI' : `P${p.id}`;
      ctx.strokeText(tag, p.x, p.y - 90);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(tag, p.x, p.y - 90);
      ctx.restore();
    };

    const renderScene = () => {
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const t = performance.now() / 1000;
      const { scaleView, offsetX, offsetY } = computeSafeStage(cssW, cssH, playerCount);

      const visLeft = -offsetX / scaleView;
      const visTop = -offsetY / scaleView;
      const visRight = (cssW - offsetX) / scaleView;

      // Smooth gradual 3-Stage Caldera Theme Shift via themeBlend (0 -> 1)
      const s1 = Math.min(1, themeBlend * 2);
      const s2 = Math.max(0, Math.min(1, (themeBlend - 0.5) * 2));
      const cCenter =
        themeBlend < 0.5
          ? lerpHex('#EA580C', '#F97316', s1)
          : lerpHex('#F97316', '#FDE047', s2);
      const cMid =
        themeBlend < 0.5
          ? lerpHex('#991B1B', '#C2410C', s1)
          : lerpHex('#C2410C', '#EA580C', s2);
      const cEdge =
        themeBlend < 0.5
          ? lerpHex('#22060A', '#3B080A', s1)
          : lerpHex('#3B080A', '#5C1108', s2);

      ctx.save();
      tracePolygonPath(ctx, 0, 0, cssW, cssH);
      const lavaFullBg = ctx.createRadialGradient(
        cssW * 0.5,
        cssH * 0.5,
        Math.min(cssW, cssH) * 0.08,
        cssW * 0.5,
        cssH * 0.5,
        Math.max(cssW, cssH) * 0.72
      );
      lavaFullBg.addColorStop(0, cCenter);
      lavaFullBg.addColorStop(0.5, cMid);
      lavaFullBg.addColorStop(1, cEdge);
      ctx.fillStyle = lavaFullBg;
      ctx.fill();
      ctx.restore();

      const shakeX = screenShake > 0 ? (Math.random() - 0.5) * 12 * screenShake : 0;
      const shakeY = screenShake > 0 ? (Math.random() - 0.5) * 12 * screenShake : 0;

      ctx.save();
      ctx.translate(offsetX + shakeX, offsetY + shakeY);
      ctx.scale(scaleView, scaleView);

      // Rising molten lava river waves across full visible width
      for (let lane = 0; lane < 6; lane++) {
        const yMid = visTop + ((lane + 0.6) / 6.2) * (ARENA_H - visTop * 2);
        ctx.strokeStyle =
          lane % 2 === 0
            ? `rgba(253, 224, 71, ${0.24 + themeBlend * 0.14})`
            : `rgba(251, 146, 60, ${0.26 + themeBlend * 0.14})`;
        ctx.lineWidth = 38;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let x = visLeft - 40; x <= visRight + 40; x += 48) {
          const y = yMid + Math.sin(x * 0.015 - t * (3.0 + themeBlend * 1.6) + lane * 1.4) * 26;
          if (x === visLeft - 40) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Volcanic top ridge silhouette
      ctx.fillStyle = '#1B0709';
      ctx.beginPath();
      ctx.moveTo(visLeft - 20, visTop - 20);
      ctx.lineTo(visRight + 20, visTop - 20);
      for (let x = visRight + 20; x >= visLeft - 20; x -= 65) {
        const ridge = visTop + 26 + Math.abs(Math.sin(x * 0.011)) * 22;
        ctx.lineTo(x, ridge);
      }
      ctx.closePath();
      ctx.fill();

      // Big Drifting Basalt Islands with 3D cliff lip
      for (const isl of islands) {
        ctx.save();
        ctx.translate(isl.x, isl.y);

        ctx.fillStyle = isl.cracked ? 'rgba(251, 146, 60, 0.48)' : 'rgba(250, 204, 21, 0.3)';
        ctx.beginPath();
        isl.points.forEach((pt, idx) => {
          const px = pt.ax * (isl.rx + 16);
          const py = pt.ay * (isl.ry + 14);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.fill();

        const rockGrad = ctx.createRadialGradient(-20, -18, 14, 0, 0, isl.rx);
        rockGrad.addColorStop(0, '#57534E');
        rockGrad.addColorStop(0.65, '#292524');
        rockGrad.addColorStop(1, '#141110');
        ctx.fillStyle = rockGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5.5;
        ctx.beginPath();
        isl.points.forEach((pt, idx) => {
          const px = pt.ax * isl.rx;
          const py = pt.ay * isl.ry;
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = isl.cracked ? '#FB923C' : '#38BDF8';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-isl.rx * 0.44, -4);
        ctx.lineTo(-isl.rx * 0.1, -18);
        ctx.lineTo(isl.rx * 0.28, 8);
        ctx.stroke();
        ctx.restore();
      }

      // Lava Plume Geysers
      for (const pl of plumes) {
        ctx.save();
        ctx.translate(pl.x, pl.y);
        if (pl.warnTimer > 0) {
          const pulse = 0.55 + Math.sin(t * 22) * 0.35;
          ctx.fillStyle = `rgba(250, 204, 21, ${0.26 * pulse})`;
          ctx.strokeStyle = '#FDE047';
          ctx.lineWidth = 4.5;
          ctx.beginPath();
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2;
            const r = pl.r * (i % 2 === 0 ? 1.05 : 0.85);
            if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
            else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          const eruptGrad = ctx.createRadialGradient(0, 0, 10, 0, 0, pl.r * 1.25);
          eruptGrad.addColorStop(0, '#FEF9C3');
          eruptGrad.addColorStop(0.45, '#F97316');
          eruptGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
          ctx.fillStyle = eruptGrad;
          ctx.beginPath();
          ctx.arc(0, 0, pl.r * 1.25, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 5;
          ctx.beginPath();
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2 + t * 5;
            const r = pl.r * (i % 2 === 0 ? 1.02 : 0.72);
            if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
            else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          }
          ctx.closePath();
          ctx.stroke();
        }
        ctx.restore();
      }

      // Big Shaded Gems & Crowns
      for (const g of gems) {
        ctx.save();
        const bob = Math.sin(t * 4.5 + g.phase) * 7;
        ctx.translate(g.x, g.y + bob);
        ctx.rotate(Math.sin(t * 2.8 + g.phase) * 0.16);

        ctx.fillStyle =
          g.kind === 'crown'
            ? 'rgba(250, 204, 21, 0.36)'
            : g.kind === 'shield'
              ? 'rgba(56, 189, 248, 0.36)'
              : 'rgba(244, 63, 94, 0.36)';
        ctx.beginPath();
        ctx.arc(0, 0, g.radius + 14, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4.8;
        if (g.kind === 'crown') {
          const cGrad = ctx.createLinearGradient(0, -25, 0, 20);
          cGrad.addColorStop(0, '#FEF9C3');
          cGrad.addColorStop(0.6, '#FACC15');
          cGrad.addColorStop(1, '#B45309');
          ctx.fillStyle = cGrad;
          ctx.beginPath();
          ctx.moveTo(-28, 18);
          ctx.lineTo(-30, -15);
          ctx.lineTo(-10, 0);
          ctx.lineTo(0, -25);
          ctx.lineTo(10, 0);
          ctx.lineTo(30, -15);
          ctx.lineTo(28, 18);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (g.kind === 'shield') {
          const sGrad = ctx.createLinearGradient(-18, -24, 18, 26);
          sGrad.addColorStop(0, '#E0F2FE');
          sGrad.addColorStop(0.55, '#38BDF8');
          sGrad.addColorStop(1, '#0369A1');
          ctx.fillStyle = sGrad;
          ctx.beginPath();
          ctx.moveTo(0, -27);
          ctx.lineTo(24, -12);
          ctx.quadraticCurveTo(21, 18, 0, 28);
          ctx.quadraticCurveTo(-21, 18, -24, -12);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          const rGrad = ctx.createRadialGradient(-6, -7, 3, 0, 0, 28);
          rGrad.addColorStop(0, '#FECDD3');
          rGrad.addColorStop(0.5, '#FB7185');
          rGrad.addColorStop(1, '#BE123C');
          ctx.fillStyle = rGrad;
          ctx.beginPath();
          ctx.moveTo(0, -27);
          ctx.lineTo(25, -3);
          ctx.lineTo(16, 25);
          ctx.lineTo(-16, 25);
          ctx.lineTo(-25, -3);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      // Diamond-shaped ember sparks
      for (const emb of embers) {
        ctx.save();
        ctx.translate(emb.x, emb.y);
        ctx.rotate(emb.rot + t * 2);
        ctx.fillStyle = 'rgba(253, 224, 71, 0.72)';
        ctx.beginPath();
        ctx.moveTo(0, -emb.size);
        ctx.lineTo(emb.size * 0.65, 0);
        ctx.lineTo(0, emb.size);
        ctx.lineTo(-emb.size * 0.65, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      for (const rg of rings) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, rg.life / 0.44);
        ctx.strokeStyle = rg.color;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Diamond burst sparks
      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.moveTo(0, -pt.r);
        ctx.lineTo(pt.r * 0.6, 0);
        ctx.lineTo(0, pt.r);
        ctx.lineTo(-pt.r * 0.6, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      for (const p of players) drawSurfer(p, t);

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.6);
        ctx.font = `900 ${Math.round(20 * c.scale)}px Outfit, sans-serif`;
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5.5;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      ctx.restore();
    };

    const tick = (now: number) => {
      const rawDt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const dt = isPausedRef.current ? 0 : rawDt;

      if (dt > 0 && !finished) {
        elapsed += dt;
        screenShake = Math.max(0, screenShake - dt * 1.9);

        for (const emb of embers) {
          emb.x -= emb.speed * dt;
          emb.y += Math.sin(elapsed * 2 + emb.phase) * 14 * dt;
          if (emb.x < -160) emb.x = ARENA_W + 160;
        }

        if (phase === 'COUNTDOWN') {
          const nextCount = Math.ceil(3 - elapsed);
          if (nextCount > 0 && nextCount !== countdownStep) {
            countdownStep = nextCount;
            setCountdownText(String(nextCount));
            soundEngine.playCountdownTick(false);
          } else if (elapsed >= 3) {
            phase = 'PLAYING';
            elapsed = 0;
            setCountdownText('SURF!');
            soundEngine.playStartGame();
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 580);
          }
        } else if (phase === 'PLAYING') {
          const remaining = Math.max(0, MATCH_DURATION - elapsed);
          themeBlend = Math.min(1, elapsed / MATCH_DURATION);
          const inFever = remaining <= FEVER_THRESHOLD;
          const feverMult = inFever ? 2 : 1;

          if (remaining <= 28 && stageLevel === 1) {
            stageLevel = 2;
            soundEngine.playPowerUp();
            callouts.push({
              x: ARENA_W * 0.5,
              y: ARENA_H * 0.35,
              text: 'STAGE 2: MOLTEN TIDE!',
              color: '#FDE047',
              life: 1.25,
              scale: 1.45,
            });
          }

          if (inFever && !feverTriggered) {
            feverTriggered = true;
            stageLevel = 3;
            setIsFeverHud(true);
            soundEngine.playFrenzyAlert();
            screenShake = 0.55;
            callouts.push({
              x: ARENA_W * 0.5,
              y: ARENA_H * 0.35,
              text: 'MAGMA SURGE 2X!',
              color: '#FEF08A',
              life: 1.35,
              scale: 1.6,
            });
          }

          for (const isl of islands) {
            isl.x += isl.vx * (1 + themeBlend * 0.32) * dt;
            if (isl.x < -isl.rx - 40) isl.x = ARENA_W + isl.rx + 35;
            if (isl.x > ARENA_W + isl.rx + 40) isl.x = -isl.rx - 35;
          }

          gemSpawnTimer -= dt;
          if (gemSpawnTimer <= 0) {
            gemSpawnTimer = inFever ? 0.5 : 0.85;
            spawnGem(inFever && Math.random() > 0.55);
          }

          plumeSpawnTimer -= dt;
          if (plumeSpawnTimer <= 0 && plumes.length < (inFever ? 5 : 3)) {
            plumeSpawnTimer = inFever ? 1.15 : 1.75;
            plumes.push({
              id: nextEntityId++,
              x: 105 + Math.random() * (ARENA_W - 210),
              y: 105 + Math.random() * (ARENA_H - 210),
              r: 54 + Math.random() * 14,
              warnTimer: 0.95,
              eruptTimer: 0.9,
            });
          }

          for (let i = plumes.length - 1; i >= 0; i--) {
            const pl = plumes[i];
            if (pl.warnTimer > 0) {
              pl.warnTimer -= dt;
              if (pl.warnTimer <= 0) {
                soundEngine.playBombHit();
                spawnBurst(pl.x, pl.y, '#FB923C', 20);
                spawnRing(pl.x, pl.y, '#FDE047', pl.r * 1.7);
              }
            } else {
              pl.eruptTimer -= dt;
              if (pl.eruptTimer <= 0) plumes.splice(i, 1);
            }
          }

          const held = keysHeldRef.current;

          for (const p of players) {
            p.hopTimer = Math.max(0, p.hopTimer - dt);
            p.hopCooldown = Math.max(0, p.hopCooldown - dt);
            p.shieldTimer = Math.max(0, p.shieldTimer - dt);
            p.scorchTimer = Math.max(0, p.scorchTimer - dt);

            let dirX = 0;
            let dirY = 0;

            if (p.isAi) {
              p.aiPhase += dt * 1.4;
              let bestGem: MagmaGem | null = null;
              let bestScore = -9999;
              for (const g of gems) {
                const dist = Math.hypot(g.x - p.x, g.y - p.y);
                const val = (g.kind === 'crown' ? 240 : 120) - dist * 0.48;
                if (val > bestScore) {
                  bestScore = val;
                  bestGem = g;
                }
              }
              if (bestGem) {
                const dx = bestGem.x - p.x;
                const dy = bestGem.y - p.y;
                const d = Math.max(1, Math.hypot(dx, dy));
                dirX = dx / d;
                dirY = dy / d;
              } else {
                dirX = Math.cos(p.aiPhase);
                dirY = Math.sin(p.aiPhase * 0.8);
              }
              for (const pl of plumes) {
                const d = Math.hypot(p.x - pl.x, p.y - pl.y);
                if (d < pl.r + 75) {
                  dirX += ((p.x - pl.x) / Math.max(1, d)) * 1.8;
                  dirY += ((p.y - pl.y) / Math.max(1, d)) * 1.8;
                  if (pl.warnTimer <= 0.2 && p.hopCooldown <= 0) {
                    hopQueueRef.current[p.id] = true;
                  }
                }
              }
            } else {
              const pad = padVecRef.current[p.id] ?? { x: 0, y: 0 };
              dirX = pad.x;
              dirY = pad.y;
              if (p.id === 1) {
                if (held.has('a')) dirX -= 1;
                if (held.has('d')) dirX += 1;
                if (held.has('w')) dirY -= 1;
                if (held.has('s')) dirY += 1;
              } else if (p.id === 2) {
                if (held.has('arrowleft')) dirX -= 1;
                if (held.has('arrowright')) dirX += 1;
                if (held.has('arrowup')) dirY -= 1;
                if (held.has('arrowdown')) dirY += 1;
              } else if (p.id === 3) {
                if (held.has('j')) dirX -= 1;
                if (held.has('l')) dirX += 1;
                if (held.has('i')) dirY -= 1;
                if (held.has('k')) dirY += 1;
              } else if (p.id === 4) {
                if (held.has('f')) dirX -= 1;
                if (held.has('h')) dirX += 1;
                if (held.has('t')) dirY -= 1;
                if (held.has('g')) dirY += 1;
              }
            }

            const mag = Math.hypot(dirX, dirY);
            if (mag > 1) {
              dirX /= mag;
              dirY /= mag;
            }

            if (hopQueueRef.current[p.id]) {
              hopQueueRef.current[p.id] = false;
              if (p.hopCooldown <= 0 && p.scorchTimer <= 0) {
                p.hopTimer = 0.34;
                p.hopCooldown = 0.62;
                const boostX = mag > 0.1 ? dirX : Math.cos(p.facing);
                const boostY = mag > 0.1 ? dirY : Math.sin(p.facing);
                p.vx += boostX * 280;
                p.vy += boostY * 280;
                soundEngine.playJump();
                spawnBurst(p.x, p.y + 18, '#FDBA74', 12);
                spawnRing(p.x, p.y + 10, p.color, 90);
              }
            }

            const onIsland = islands.some(
              (isl) => Math.hypot((p.x - isl.x) / isl.rx, (p.y - isl.y) / isl.ry) <= 1.05
            );
            const speedCap = (onIsland ? 420 : 350) * (p.hopTimer > 0 ? 1.25 : 1) * (p.scorchTimer > 0 ? 0.55 : 1);
            p.vx += (dirX * speedCap - p.vx) * Math.min(1, dt * 8.5);
            p.vy += (dirY * speedCap - p.vy) * Math.min(1, dt * 8.5);

            if (Math.hypot(p.vx, p.vy) > 18) p.facing = Math.atan2(p.vy, p.vx);

            p.x = Math.max(66, Math.min(ARENA_W - 66, p.x + p.vx * dt));
            p.y = Math.max(72, Math.min(ARENA_H - 64, p.y + p.vy * dt));

            p.trail.push({ x: p.x, y: p.y });
            if (p.trail.length > 9) p.trail.shift();

            if (p.hopTimer <= 0 && p.scorchTimer <= 0) {
              for (const pl of plumes) {
                if (pl.warnTimer <= 0 && Math.hypot(p.x - pl.x, p.y - pl.y) < pl.r * 0.88) {
                  if (p.shieldTimer > 0) {
                    p.shieldTimer = 0;
                    p.hopTimer = 0.25;
                    spawnRing(p.x, p.y, '#38BDF8', 86);
                    soundEngine.playPowerUp();
                  } else {
                    p.scorchTimer = 0.85;
                    p.combo = 0;
                    p.score = Math.max(0, p.score - 6);
                    screenShake = Math.max(screenShake, 0.35);
                    soundEngine.playMeteorHit();
                    spawnBurst(p.x, p.y, '#F97316', 18);
                    callouts.push({
                      x: p.x,
                      y: p.y - 44,
                      text: 'SCORCHED!',
                      color: '#FDA4AF',
                      life: 0.75,
                      scale: 1.05,
                    });
                  }
                  break;
                }
              }
            }
          }

          for (let i = gems.length - 1; i >= 0; i--) {
            const g = gems[i];
            g.y += g.vy * dt;
            if (g.y < 76 || g.y > ARENA_H - 76) g.vy *= -1;

            let taken = false;
            for (const p of players) {
              if (Math.hypot(p.x - g.x, p.y - g.y) <= g.radius + 46) {
                taken = true;
                if (g.kind === 'shield') {
                  p.shieldTimer = 5.5;
                  p.score += 12 * feverMult;
                  soundEngine.playPowerUp();
                  spawnRing(g.x, g.y, '#38BDF8', 98);
                  callouts.push({
                    x: g.x,
                    y: g.y - 30,
                    text: 'HEAT SHIELD!',
                    color: '#BAE6FD',
                    life: 0.85,
                    scale: 1.15,
                  });
                } else {
                  p.gemsCollected += 1;
                  p.combo += 1;
                  const mult = Math.min(4, p.combo);
                  if (mult > p.maxCombo) p.maxCombo = mult;
                  const base = g.kind === 'crown' ? 28 : 12;
                  const pts = base * mult * feverMult;
                  p.score += pts;
                  soundEngine.playStarCatch(g.kind === 'crown');
                  if (mult >= 2) soundEngine.playStreakChime(mult);
                  spawnBurst(g.x, g.y, g.kind === 'crown' ? '#FACC15' : '#FB7185', 22);
                  spawnRing(g.x, g.y, g.kind === 'crown' ? '#FEF08A' : '#FDA4AF', 96);
                  callouts.push({
                    x: g.x,
                    y: g.y - 30,
                    text: mult >= 2 ? `+${pts} x${mult}!` : `+${pts}`,
                    color: g.kind === 'crown' ? '#FEF08A' : '#FECDD3',
                    life: 0.8,
                    scale: g.kind === 'crown' ? 1.25 : 1.08,
                  });
                }
                syncHud();
                break;
              }
            }
            if (taken) gems.splice(i, 1);
          }

          for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            pt.vx *= 0.94;
            pt.vy *= 0.94;
            pt.life -= dt;
            if (pt.life <= 0) particles.splice(i, 1);
          }
          for (let i = rings.length - 1; i >= 0; i--) {
            const rg = rings[i];
            rg.r += (rg.maxR - rg.r) * Math.min(1, dt * 10);
            rg.life -= dt;
            if (rg.life <= 0) rings.splice(i, 1);
          }
          for (let i = callouts.length - 1; i >= 0; i--) {
            const c = callouts[i];
            c.y -= 36 * dt;
            c.life -= dt;
            if (c.life <= 0) callouts.splice(i, 1);
          }

          hudSyncTimer += dt;
          if (hudSyncTimer >= 0.14) {
            hudSyncTimer = 0;
            setTimeLeft(Math.ceil(remaining));
            syncHud();
          }

          if (remaining <= 0) {
            setTimeLeft(0);
            finalizeMatch();
          }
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
  }, [matchSeed, onMatchComplete, playerCount, selectedMode, togglePause]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    padVecRef.current[slotId] = { x: 0, y: 0 };
    hopQueueRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) {
      padVecRef.current[slotId] = { x: 0, y: 0 };
      return;
    }
    const scale = Math.min(1, dist / 28);
    padVecRef.current[slotId] = { x: (dx / dist) * scale, y: (dy / dist) * scale };
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padOriginRef.current[slotId] = null;
    padVecRef.current[slotId] = { x: 0, y: 0 };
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
        aria-label={`${slot.label} surf steer and magma hop`}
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
          <Flame className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
          {mult >= 2 && (
            <span className="rounded-full bg-amber-300 px-1.5 text-[10px] font-black text-slate-950">
              x{mult}
            </span>
          )}
        </div>
        <span className="mt-0.5 inline-flex items-center gap-0.5 text-[11px] sm:text-xs font-bold opacity-95">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${hud.score} pts`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Lava Surfers"
        subtitle="Drag pad / keys to carve magma islands · Tap / Space to Magma Hop over plumes!"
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
                  : 'border-orange-400/50 bg-[#141824] text-orange-200'
              }`}
            >
              <Timer className="h-3 w-3 text-orange-300" />
              {timeLeft}s
            </span>
            {isFeverHud && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-500/20 px-2 py-0.5 font-display text-[11px] font-extrabold text-amber-200 animate-pulse">
                <Zap className="h-3 w-3 text-amber-300" />
                SURGE 2X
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
                  <span>{p.score}</span>
                  {mult >= 2 && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-300">
                      <Gem className="h-3 w-3" />x{mult}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        }
      />

      <div className="relative flex flex-1 h-full w-full overflow-hidden">
        <canvas ref={canvasRef} className="block h-full w-full" />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(249,115,22,0.85)]">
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
          gameTitle="Lava Surfers"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Lava Surfers"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
