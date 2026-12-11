import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Layers, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

type MemeCritterKind = 'croissant-cat' | 'frog-duck' | 'banana-shark' | 'disco-capy' | 'crown-toast';

interface MemeLayer {
  kind: MemeCritterKind;
  offsetX: number;
  w: number;
  h: number;
  squash: number;
  winkTimer: number;
}

interface FallingMeme {
  kind: MemeCritterKind;
  x: number;
  y: number;
  vy: number;
  w: number;
  h: number;
}

interface TumbledMeme {
  kind: MemeCritterKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  w: number;
  h: number;
  life: number;
}

interface BrainrotPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  laneX: number;
  tower: MemeLayer[];
  cameraY: number;
  swayPhase: number;
  swayAmp: number;
  cranePhase: number;
  craneSpeed: number;
  nextKind: MemeCritterKind;
  falling: FallingMeme | null;
  score: number;
  combo: number;
  bestHeight: number;
  cooldown: number;
  aiTargetOffset: number;
}

interface NeonSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  size: number;
}

interface GateBanner {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 45;
const GROUND_Y = 524;
const LAYER_H = 44;
const LASER_GATES = [4, 8, 12, 16, 20, 24];
const MEME_KINDS: MemeCritterKind[] = [
  'croissant-cat',
  'frog-duck',
  'banana-shark',
  'disco-capy',
  'crown-toast',
];

function drawMemeCritter(
  ctx: CanvasRenderingContext2D,
  kind: MemeCritterKind,
  cx: number,
  cy: number,
  w: number,
  h: number,
  squash = 0,
  rot = 0
) {
  ctx.save();
  ctx.translate(cx, cy);
  if (rot !== 0) ctx.rotate(rot);

  const sx = 1 + squash * 0.22;
  const sy = 1 - squash * 0.18;
  ctx.scale(sx, sy);

  const hw = w / 2;
  const hh = h / 2;

  // Ground shadow
  ctx.fillStyle = 'rgba(10, 4, 24, 0.34)';
  ctx.beginPath();
  ctx.ellipse(0, hh + 2, hw * 0.88, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  const pal: Record<MemeCritterKind, { top: string; bot: string; stroke: string }> = {
    'croissant-cat': { top: '#FDA4AF', bot: '#DB2777', stroke: '#FFF1F2' },
    'frog-duck': { top: '#86EFAC', bot: '#16A34A', stroke: '#F0FDF4' },
    'banana-shark': { top: '#FEF08A', bot: '#CA8A04', stroke: '#FEFCE8' },
    'disco-capy': { top: '#93C5FD', bot: '#2563EB', stroke: '#EFF6FF' },
    'crown-toast': { top: '#FDBA74', bot: '#C2410C', stroke: '#FFF7ED' },
  };
  const c = pal[kind];

  const grad = ctx.createLinearGradient(0, -hh, 0, hh);
  grad.addColorStop(0, c.top);
  grad.addColorStop(1, c.bot);

  // Distinct Silhouettes & Accessories per Meme Critter
  if (kind === 'croissant-cat') {
    ctx.fillStyle = c.top;
    ctx.strokeStyle = c.stroke;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.68, -hh + 6);
    ctx.lineTo(-hw * 0.45, -hh - 12);
    ctx.lineTo(-hw * 0.16, -hh + 2);
    ctx.moveTo(hw * 0.68, -hh + 6);
    ctx.lineTo(hw * 0.45, -hh - 12);
    ctx.lineTo(hw * 0.16, -hh + 2);
    ctx.fill();
    ctx.stroke();
  } else if (kind === 'banana-shark') {
    // Dorsal Shark Fin
    ctx.fillStyle = '#38BDF8';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-8, -hh + 2);
    ctx.quadraticCurveTo(2, -hh - 16, 14, -hh + 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (kind === 'crown-toast') {
    // Golden Tiny Crown
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-14, -hh + 2);
    ctx.lineTo(-10, -hh - 10);
    ctx.lineTo(-2, -hh - 3);
    ctx.lineTo(4, -hh - 12);
    ctx.lineTo(14, -hh + 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Main Plush Rounded Body
  ctx.fillStyle = grad;
  ctx.strokeStyle = c.stroke;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(-hw, -hh, w, h, 14);
  ctx.fill();
  ctx.stroke();

  // Top glossy jelly sheen
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.roundRect(-hw + 8, -hh + 4, w - 16, h * 0.34, 8);
  ctx.fill();

  // Rosy Cheeks
  ctx.fillStyle = 'rgba(251, 113, 133, 0.55)';
  ctx.beginPath();
  ctx.ellipse(-hw * 0.56, 4, 6, 3.8, 0, 0, Math.PI * 2);
  ctx.ellipse(hw * 0.56, 4, 6, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Googly Uneven Meme Eyes
  const eyeY = -3;
  const rL = 7.2;
  const rR = 6.0;
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(-hw * 0.34, eyeY, rL, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(hw * 0.34, eyeY - 1, rR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Derpy pupils
  ctx.fillStyle = '#090514';
  ctx.beginPath();
  ctx.arc(-hw * 0.31, eyeY + 1.5, 3.2, 0, Math.PI * 2);
  ctx.arc(hw * 0.37, eyeY - 2, 2.8, 0, Math.PI * 2);
  ctx.fill();

  // Eye sparkles
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(-hw * 0.35, eyeY - 1, 1.3, 0, Math.PI * 2);
  ctx.arc(hw * 0.33, eyeY - 3, 1.1, 0, Math.PI * 2);
  ctx.fill();

  // Expressive Mouth / Duck Beak / Blep Tongue
  if (kind === 'frog-duck') {
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 8, 12, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (kind === 'disco-capy') {
    ctx.strokeStyle = '#090514';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-10, 7);
    ctx.lineTo(10, 7);
    ctx.stroke();
  } else {
    ctx.strokeStyle = '#090514';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 6, 8, 0.15, Math.PI - 0.15);
    ctx.stroke();
    // Silly pink blep tongue
    ctx.fillStyle = '#FB7185';
    ctx.beginPath();
    ctx.arc(3, 12, 4, 0, Math.PI);
    ctx.fill();
  }

  ctx.restore();
}

export const BrainrotStackGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<BrainrotPlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const padDropQueueRef = useRef<Record<number, boolean>>({});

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
    const laneSpacing = ARENA_W / total;

    const players: BrainrotPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        laneX: laneSpacing * (idx + 0.5),
        tower: [
          {
            kind: MEME_KINDS[idx % MEME_KINDS.length],
            offsetX: 0,
            w: total >= 3 ? 98 : 122,
            h: LAYER_H,
            squash: 0,
            winkTimer: 0,
          },
        ],
        cameraY: 0,
        swayPhase: Math.random() * Math.PI * 2,
        swayAmp: 0,
        cranePhase: idx * 1.1,
        craneSpeed: 2.3,
        nextKind: MEME_KINDS[(idx + 2) % MEME_KINDS.length],
        falling: null,
        score: 0,
        combo: 0,
        bestHeight: 1,
        cooldown: 0,
        aiTargetOffset: (Math.random() - 0.5) * 14,
      };
    });

    const tumbled: TumbledMeme[] = [];
    const sparks: NeonSpark[] = [];
    const banners: GateBanner[] = [];

    let countdownTimer = 1.65;
    let lastCountMark = 3;
    let remaining = MATCH_DURATION;
    let finished = false;
    let hudSync = 0;
    let skyPhase = 0;
    let countdownClearTimer: number | null = null;

    setHudPlayers([...players]);
    setTimeLeft(MATCH_DURATION);

    const spawnSparks = (x: number, y: number, color: string, count = 14) => {
      for (let i = 0; i < count; i++) {
        if (sparks.length >= 90) sparks.shift();
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const spd = 70 + Math.random() * 190;
        sparks.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 40,
          color,
          life: 0.5 + Math.random() * 0.25,
          size: 3 + Math.random() * 3.5,
        });
      }
    };

    const spawnBanner = (x: number, y: number, text: string, color: string) => {
      if (banners.length >= 14) banners.shift();
      banners.push({ x, y, text, color, life: 0.95 });
    };

    const getLayerDims = (p: BrainrotPlayer) => {
      const baseW = total >= 3 ? 98 : 122;
      const shrink = Math.min(26, p.tower.length * 1.1);
      return { w: Math.max(66, baseW - shrink), h: LAYER_H };
    };

    const getCraneX = (p: BrainrotPlayer) => {
      const swingW = total >= 3 ? 76 : 104;
      return p.laneX + Math.sin(p.cranePhase) * swingW;
    };

    const dropForPlayer = (p: BrainrotPlayer) => {
      if (p.falling || p.cooldown > 0) return;
      const dims = getLayerDims(p);
      const topWorldY = GROUND_Y - p.tower.length * LAYER_H + p.cameraY;
      const dropY = Math.max(76, topWorldY - 120);
      p.falling = {
        kind: p.nextKind,
        x: getCraneX(p),
        y: dropY,
        vy: 640,
        w: dims.w,
        h: dims.h,
      };
      p.nextKind = MEME_KINDS[Math.floor(Math.random() * MEME_KINDS.length)];
      p.cooldown = 0.22;
      soundEngine.playClick();
    };

    const keyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (e.key === ' ' || k === 'w' || k === 's') {
        e.preventDefault();
        padDropQueueRef.current[1] = true;
      } else if (e.key === 'Enter' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        padDropQueueRef.current[2] = true;
      } else if (k === 'u' || k === 'i' || k === 'k') {
        padDropQueueRef.current[3] = true;
      } else if (e.code === 'Numpad0' || k === 'r') {
        padDropQueueRef.current[4] = true;
      }
    };

    window.addEventListener('keydown', keyDown);

    const finalizeMatch = () => {
      if (finished) return;
      finished = true;

      let winningHumanIds: (1 | 2 | 3 | 4)[] = [];
      let headline = '';
      let subline = 'Meme Tower Showdown Complete!';

      if (selectedMode === '2v2') {
        const teamA = (players[0]?.score ?? 0) + (players[2]?.score ?? 0);
        const teamB = (players[1]?.score ?? 0) + (players[3]?.score ?? 0);
        const aWins = teamA >= teamB;
        headline = aWins ? 'Team Red (P1 + P3) Wins!' : 'Team Blue (P2 + P4) Wins!';
        winningHumanIds = aWins ? [1, 3] : [2, 4];
        subline = `Team Tower Score: ${teamA} vs ${teamB}`;
      } else {
        const ranked = [...players].sort((a, b) => b.score - a.score);
        const top = ranked[0];
        headline = `${top.name} Wins!`;
        winningHumanIds = players
          .filter((p) => !p.isAi && p.score === top.score)
          .map((p) => p.id);
        subline = `Peak stack ${top.bestHeight} critters · ${top.score} pts!`;
      }

      const ranked = [...players].sort((a, b) => b.score - a.score);
      const topScore = ranked[0]?.score ?? 0;
      const entries = ranked.map((p) => ({
        slotId: p.id,
        name: p.name,
        isAi: p.isAi,
        colorHex: p.color,
        scoreLabel: `${p.score} pts (${p.bestHeight}F)`,
        numericScore: p.score,
        isWinner:
          selectedMode === '2v2'
            ? winningHumanIds.includes(p.id)
            : p.score === topScore,
      }));

      const highest = [...players].sort((a, b) => b.bestHeight - a.bestHeight)[0];
      const highlights = [
        `Tallest Tower: ${highest?.name ?? 'P1'} (${highest?.bestHeight ?? 1} floors)`,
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
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, '#1A143A');

      // Surreal Arcade Toy Studio Sky
      const sky = ctx.createLinearGradient(0, stage.visibleTop, 0, stage.visibleBottom);
      sky.addColorStop(0, '#2B0848');
      sky.addColorStop(0.55, '#431259');
      sky.addColorStop(1, '#1A143A');
      ctx.fillStyle = sky;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, stage.visibleH);

      // Drifting Stylized Arcade Clouds
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      const cloudSpan = stage.visibleW + 180;
      for (let i = 0; i < 6; i++) {
        const cx = stage.visibleLeft - 90 + ((i * 250 + skyPhase * (18 + i * 3)) % cloudSpan);
        const cy = 78 + (i % 3) * 58;
        ctx.beginPath();
        ctx.arc(cx, cy, 28, 0, Math.PI * 2);
        ctx.arc(cx + 26, cy - 8, 34, 0, Math.PI * 2);
        ctx.arc(cx + 54, cy, 26, 0, Math.PI * 2);
        ctx.fill();
      }

      // Lane dividers
      for (let i = 1; i < total; i++) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.moveTo(laneSpacing * i, stage.visibleTop + 20);
        ctx.lineTo(laneSpacing * i, stage.visibleBottom - 16);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      for (const p of players) {
        const laneW = laneSpacing;
        const left = p.laneX - laneW / 2 + 12;
        const right = p.laneX + laneW / 2 - 12;

        // Golden Laser Bonus Gates across this lane
        for (const gH of LASER_GATES) {
          const gy = GROUND_Y - gH * LAYER_H + p.cameraY;
          if (gy > 45 && gy < stage.visibleBottom - 30) {
            ctx.save();
            ctx.strokeStyle = p.tower.length >= gH ? '#4ADE80' : '#FACC15';
            ctx.lineWidth = 2.2;
            ctx.setLineDash([7, 5]);
            ctx.beginPath();
            ctx.moveTo(left + 10, gy);
            ctx.lineTo(right - 10, gy);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.fillStyle = p.tower.length >= gH ? '#4ADE80' : '#FDE047';
            ctx.font = '800 10px Outfit, sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText(`GATE ${gH}`, left + 12, gy - 6);
            ctx.restore();
          }
        }

        // Sculpted Metallic Toy Pedestal
        const pedY = GROUND_Y + p.cameraY;
        if (pedY < stage.visibleBottom + 60) {
          const pedGrad = ctx.createLinearGradient(0, pedY, 0, pedY + 36);
          pedGrad.addColorStop(0, p.color);
          pedGrad.addColorStop(1, '#1E1B4B');
          ctx.fillStyle = pedGrad;
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.roundRect(p.laneX - 76, pedY, 152, 34, 12);
          ctx.fill();
          ctx.stroke();
        }

        // Stacked Meme Critter Tower
        p.tower.forEach((layer, idx) => {
          const sway = Math.sin(p.swayPhase + idx * 0.25) * p.swayAmp * (idx * 0.42);
          const lx = p.laneX + layer.offsetX + sway;
          const ly = GROUND_Y - idx * LAYER_H - LAYER_H / 2 + p.cameraY;
          if (ly > stage.visibleTop - 60 && ly < stage.visibleBottom + 60) {
            drawMemeCritter(ctx, layer.kind, lx, ly, layer.w, layer.h, layer.squash, 0);
          }
        });

        // Swinging Claw Crane Overhead (if no block currently falling)
        const topWorldY = GROUND_Y - p.tower.length * LAYER_H + p.cameraY;
        const craneY = Math.max(76, topWorldY - 120);
        if (!p.falling) {
          const cx = getCraneX(p);
          const dims = getLayerDims(p);
          // Crane wire
          ctx.strokeStyle = '#E2E8F0';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(cx, stage.visibleTop);
          ctx.lineTo(cx, craneY - dims.h / 2 - 4);
          ctx.stroke();

          // Claw prongs
          ctx.strokeStyle = '#FACC15';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.moveTo(cx - 18, craneY - dims.h / 2 + 4);
          ctx.lineTo(cx, craneY - dims.h / 2 - 8);
          ctx.lineTo(cx + 18, craneY - dims.h / 2 + 4);
          ctx.stroke();

          drawMemeCritter(ctx, p.nextKind, cx, craneY, dims.w, dims.h, 0, Math.sin(p.cranePhase) * 0.08);
        } else {
          drawMemeCritter(ctx, p.falling.kind, p.falling.x, p.falling.y, p.falling.w, p.falling.h, 0, 0);
        }

        // Player Lane Pill
        ctx.save();
        ctx.fillStyle = 'rgba(15, 10, 32, 0.85)';
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(p.laneX - 76, 14, 152, 34, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '900 13px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${p.isAi ? 'AI' : `P${p.id}`} · ${p.score} (${p.tower.length}F)`, p.laneX, 36);
        ctx.restore();
      }

      // Tumbled Critters
      for (const t of tumbled) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, t.life));
        drawMemeCritter(ctx, t.kind, t.x, t.y, t.w, t.h, 0, t.rot);
        ctx.restore();
      }

      // Sparks & Gate Banners
      for (const sp of sparks) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, sp.life * 1.5));
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const b of banners) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, b.life * 1.3));
        ctx.font = '900 18px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4;
        ctx.strokeText(b.text, b.x, b.y);
        ctx.fillStyle = b.color;
        ctx.fillText(b.text, b.x, b.y);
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
        skyPhase += dt;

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
            setCountdownText('STACK!');
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 500);
          }
        } else {
          remaining = Math.max(0, remaining - dt);
          if (remaining <= 0) {
            finalizeMatch();
          }

          for (const p of players) {
            p.cooldown = Math.max(0, p.cooldown - dt);
            p.swayPhase += dt * 2.1;
            p.cranePhase += dt * (p.craneSpeed + Math.min(1.6, p.tower.length * 0.08));

            const targetCamY = Math.max(0, (p.tower.length - 5) * LAYER_H);
            p.cameraY += (targetCamY - p.cameraY) * Math.min(1, dt * 6);

            for (const layer of p.tower) {
              layer.squash = Math.max(0, layer.squash - dt * 3.5);
            }

            if (p.isAi && !p.falling && p.cooldown <= 0) {
              const top = p.tower[p.tower.length - 1];
              const topX = p.laneX + top.offsetX;
              const craneX = getCraneX(p);
              if (Math.abs(craneX - (topX + p.aiTargetOffset)) < 8) {
                dropForPlayer(p);
                p.aiTargetOffset = (Math.random() - 0.5) * 18;
              }
            } else if (!p.isAi && padDropQueueRef.current[p.id]) {
              padDropQueueRef.current[p.id] = false;
              dropForPlayer(p);
            }

            if (p.falling) {
              p.falling.y += p.falling.vy * dt;
              p.falling.vy += 420 * dt;
              const top = p.tower[p.tower.length - 1];
              const targetY = GROUND_Y - p.tower.length * LAYER_H - LAYER_H / 2 + p.cameraY;

              if (p.falling.y >= targetY) {
                const sway = Math.sin(p.swayPhase + (p.tower.length - 1) * 0.25) * p.swayAmp * ((p.tower.length - 1) * 0.42);
                const topX = p.laneX + top.offsetX + sway;
                const diff = p.falling.x - topX;
                const maxDiff = top.w * 0.68;

                if (Math.abs(diff) <= maxDiff) {
                  const perfect = Math.abs(diff) <= 13;
                  p.combo = perfect ? p.combo + 1 : 0;
                  p.tower.push({
                    kind: p.falling.kind,
                    offsetX: top.offsetX + (perfect ? 0 : diff * 0.85),
                    w: p.falling.w,
                    h: p.falling.h,
                    squash: 1,
                    winkTimer: 0.4,
                  });
                  p.bestHeight = Math.max(p.bestHeight, p.tower.length);
                  p.swayAmp = Math.min(4.2, p.swayAmp + (perfect ? -0.35 : Math.abs(diff) * 0.02));
                  p.swayAmp = Math.max(0, p.swayAmp);

                  let gain = perfect ? 30 + p.combo * 8 : 15;
                  if (LASER_GATES.includes(p.tower.length)) {
                    gain += 45;
                    spawnBanner(p.laneX, targetY - 46, `LASER GATE +45!`, '#FACC15');
                  }
                  p.score += gain;
                  soundEngine.playWackyDrop(perfect);
                  spawnSparks(p.falling.x, targetY, perfect ? '#FDE047' : p.color, perfect ? 18 : 10);
                  spawnBanner(p.falling.x, targetY - 24, perfect ? `PERFECT! +${gain}` : `+${gain}`, perfect ? '#FDE047' : '#FFFFFF');
                } else {
                  // Missed & tumbled!
                  p.combo = 0;
                  p.score = Math.max(0, p.score - 10);
                  if (tumbled.length >= 20) tumbled.shift();
                  tumbled.push({
                    kind: p.falling.kind,
                    x: p.falling.x,
                    y: targetY,
                    vx: diff > 0 ? 130 : -130,
                    vy: -140,
                    rot: 0,
                    vRot: diff > 0 ? 5 : -5,
                    w: p.falling.w,
                    h: p.falling.h,
                    life: 1.0,
                  });
                  soundEngine.playTowerTopple();
                  spawnBanner(p.falling.x, targetY - 20, 'BONK! -10', '#FB7185');
                }
                p.falling = null;
              }
            }
          }
        }

        for (let i = tumbled.length - 1; i >= 0; i--) {
          const t = tumbled[i];
          t.x += t.vx * dt;
          t.y += t.vy * dt;
          t.vy += 650 * dt;
          t.rot += t.vRot * dt;
          t.life -= dt * 1.1;
          if (t.life <= 0) tumbled.splice(i, 1);
        }

        for (let i = sparks.length - 1; i >= 0; i--) {
          const sp = sparks[i];
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          sp.vy += 240 * dt;
          sp.life -= dt;
          if (sp.life <= 0) sparks.splice(i, 1);
        }

        for (let i = banners.length - 1; i >= 0; i--) {
          const b = banners[i];
          b.y -= 32 * dt;
          b.life -= dt;
          if (b.life <= 0) banners.splice(i, 1);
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
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode]);

  const handlePadPress = (slotId: 1 | 2 | 3 | 4) => {
    padDropQueueRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const handlePadRelease = (slotId: 1 | 2 | 3 | 4) => {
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
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          handlePadPress(slotId);
        }}
        onPointerUp={() => handlePadRelease(slotId)}
        onPointerCancel={() => handlePadRelease(slotId)}
        aria-label={`${slot.label} drop critter`}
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
          <Layers className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-0.5 tabular-nums">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${hud.score} pts`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Brainrot Stack"
        subtitle="Tap corner / Space / Enter to drop goofy meme critters cleanly & cross golden laser gates!"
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
                  : 'border-pink-400/50 bg-[#141824] text-pink-200'
              }`}
            >
              <Timer className="h-3 w-3 text-pink-300" />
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
                <span>{p.score}</span>
                {p.combo >= 2 && <Flame className="h-3 w-3 text-amber-300" />}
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-pink-300 drop-shadow-[0_6px_28px_rgba(244,114,182,0.85)]">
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
          gameTitle="Brainrot Stack"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Brainrot Stack"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
