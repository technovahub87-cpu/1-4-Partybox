import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Award, Flame, Hand, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface RatRunner {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  yOffset: number;
  laneY: number;
  speed: number;
  stridePhase: number;
  stunTimer: number;
  boostTimer: number;
  heatsWon: number;
  score: number;
  wedgesEaten: number;
  combo: number;
  maxCombo: number;
  aiTapTimer: number;
  trail: Array<{ x: number; y: number }>;
}

interface LaneItem {
  id: number;
  kind: 'wedge' | 'trap';
  laneIdx: number;
  x: number;
  yOffset: number;
  triggered: boolean;
}

interface CellarParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  life: number;
  maxLife: number;
}

interface RatCallout {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
}

const ARENA_W = 860;
const ARENA_H = 550;
const MATCH_DURATION = 45;
const FEVER_THRESHOLD = 10;
const START_X = 72;
const FINISH_X = 734;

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

function traceCurvedLanePath(
  ctx: CanvasRenderingContext2D,
  l: number,
  t: number,
  w: number,
  h: number
) {
  const r = h * 0.45;
  ctx.beginPath();
  ctx.moveTo(l + r, t);
  ctx.lineTo(l + w - r, t);
  ctx.quadraticCurveTo(l + w + 10, t + h * 0.5, l + w - r, t + h);
  ctx.lineTo(l + r, t + h);
  ctx.quadraticCurveTo(l - 10, t + h * 0.5, l + r, t);
  ctx.closePath();
}

export const RatRaceGame: React.FC<ActiveGameProps> = ({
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
  const [countdownText, setCountdownText] = useState('3');
  const [timeLeft, setTimeLeft] = useState(MATCH_DURATION);
  const [isFeverHud, setIsFeverHud] = useState(false);
  const [heatNumber, setHeatNumber] = useState(1);
  const [hudPlayers, setHudPlayers] = useState<RatRunner[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerYRef = useRef<Record<number, number>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const tapQueueRef = useRef<Record<number, number>>({});
  const canvasDragYRef = useRef<{ active: boolean; startY: number; curY: number }>({
    active: false,
    startY: 0,
    curY: 0,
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
    setHeatNumber(1);
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const total = playerCount === 1 ? 2 : playerCount;
    const laneSpacing = total === 2 ? 216 : total === 3 ? 152 : 116;
    const topStart = ARENA_H / 2 - ((total - 1) * laneSpacing) / 2 + 4;

    const players: RatRunner[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: START_X,
        yOffset: 0,
        laneY: topStart + idx * laneSpacing,
        speed: 0,
        stridePhase: idx * 1.2,
        stunTimer: 0,
        boostTimer: 0,
        heatsWon: 0,
        score: 0,
        wedgesEaten: 0,
        combo: 0,
        maxCombo: 1,
        aiTapTimer: 0.16,
        trail: [],
      };
    });

    let itemId = 1;
    let screenShake = 0;
    const items: LaneItem[] = [];
    const particles: CellarParticle[] = [];
    const shockwaves: Array<{ x: number; y: number; r: number; maxR: number; color: string; life: number }> = [];
    const callouts: RatCallout[] = [];
    let currentHeat = 1;

    const laneMaxOffset = total === 2 ? 38 : total === 3 ? 28 : 22;

    const populateHeatItems = () => {
      items.length = 0;
      for (let laneIdx = 0; laneIdx < players.length; laneIdx++) {
        for (let k = 0; k < 5; k++) {
          const x = 185 + k * 116 + (Math.random() - 0.5) * 24;
          const isTrap = k % 2 === 1;
          items.push({
            id: itemId++,
            kind: isTrap ? 'trap' : 'wedge',
            laneIdx,
            x,
            yOffset: (Math.random() < 0.5 ? -1 : 1) * (laneMaxOffset * 0.45 + Math.random() * laneMaxOffset * 0.45),
            triggered: false,
          });
        }
      }
    };
    populateHeatItems();

    const addBurst = (x: number, y: number, color: string, count = 12) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 110) particles.shift();
        const a = (Math.PI * 2 * i) / count + Math.random() * 0.3;
        const s = 65 + Math.random() * 185;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          r: 3.2 + Math.random() * 4.2,
          color: i % 4 === 0 ? '#FFFFFF' : color,
          life: 0.4 + Math.random() * 0.25,
          maxLife: 0.65,
        });
      }
    };

    const spawnRing = (x: number, y: number, color: string, maxR = 96) => {
      if (shockwaves.length >= 18) shockwaves.shift();
      shockwaves.push({ x, y, r: 12, maxR, color, life: 0.36 });
    };

    const syncHud = () => {
      setHudPlayers(players.map((p) => ({ ...p, trail: [] })));
      setHeatNumber(currentHeat);
    };
    syncHud();
    soundEngine.playCountdownTick(false);

    let lastCountdown = 3;
    let countdownRemaining = 2.0;
    let timeRemaining = MATCH_DURATION;
    let hudTimer = 0;
    let frenzyAnnounced = false;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let prevTime = performance.now();

    const finalizeMatch = () => {
      if (finished) return;
      finished = true;

      players.forEach((p) => {
        const pct = Math.max(0, Math.round(((p.x - START_X) / (FINISH_X - START_X)) * 45));
        p.score += pct;
      });

      if (selectedMode === '2v2') {
        const teamA = players
          .filter((p) => p.id === 1 || p.id === 3)
          .reduce((acc, p) => acc + p.score, 0);
        const teamB = players
          .filter((p) => p.id === 2 || p.id === 4)
          .reduce((acc, p) => acc + p.score, 0);
        const teamAWins = teamA > teamB;
        const tie = teamA === teamB;
        const winningHumanIds = tie
          ? players.filter((p) => !p.isAi).map((p) => p.id)
          : players
              .filter((p) => !p.isAi && (teamAWins ? p.id === 1 || p.id === 3 : p.id === 2 || p.id === 4))
              .map((p) => p.id);

        const matchRes: MatchResult = {
          headline: tie ? 'Cellar Sprint Tie!' : teamAWins ? 'Team P1 & P3 Claim the Cheese!' : 'Team P2 & P4 Claim the Cheese!',
          subline: `Team A: ${teamA} pts · Team B: ${teamB} pts`,
          highlights: players.map((p) => `${p.name}: ${p.heatsWon} heats won, ${p.wedgesEaten} wedges`),
          winningHumanIds,
          entries: players
            .slice()
            .sort((a, b) => b.score - a.score)
            .map((p) => ({
              slotId: p.id,
              name: p.name,
              isAi: p.isAi,
              colorHex: p.color,
              scoreLabel: `${p.score} pts`,
              numericScore: p.score,
              isWinner: tie ? true : teamAWins ? p.id === 1 || p.id === 3 : p.id === 2 || p.id === 4,
            })),
        };
        soundEngine.playVictory();
        setResult(matchRes);
        onMatchComplete(matchRes);
        return;
      }

      const sorted = [...players].sort((a, b) => b.score - a.score);
      const topScore = sorted[0]?.score ?? 0;
      const winners = sorted.filter((p) => p.score === topScore);
      const tie = winners.length > 1;
      const winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);

      const matchRes: MatchResult = {
        headline: tie ? 'Photo Finish Cheese Tie!' : `${winners[0].name} Wins the Cheese Wheel!`,
        subline: tie
          ? `${winners.map((w) => w.name).join(' & ')} tied at ${topScore} pts!`
          : `Won ${winners[0].heatsWon} cheese sprints for ${topScore} pts!`,
        highlights: sorted.map((p) => `${p.name}: ${p.score} pts (${p.heatsWon} heats, x${p.maxCombo} streak)`),
        winningHumanIds,
        entries: sorted.map((p) => ({
          slotId: p.id,
          name: p.name,
          isAi: p.isAi,
          colorHex: p.color,
          scoreLabel: `${p.score} pts`,
          numericScore: p.score,
          isWinner: p.score === topScore,
        })),
      };
      soundEngine.playVictory();
      setResult(matchRes);
      onMatchComplete(matchRes);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Escape' || e.code === 'KeyP') {
        togglePause();
        return;
      }
      keysHeldRef.current.add(e.code);
      if (e.code === 'Space') {
        e.preventDefault();
        tapQueueRef.current[1] = (tapQueueRef.current[1] ?? 0) + 1;
      } else if (e.code === 'Enter') {
        if (playerCount === 1) tapQueueRef.current[1] = (tapQueueRef.current[1] ?? 0) + 1;
        else tapQueueRef.current[2] = (tapQueueRef.current[2] ?? 0) + 1;
      } else if (e.code === 'KeyU') {
        tapQueueRef.current[3] = (tapQueueRef.current[3] ?? 0) + 1;
      } else if (e.code === 'KeyR') {
        tapQueueRef.current[4] = (tapQueueRef.current[4] ?? 0) + 1;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keysHeldRef.current.delete(e.code);

    const onCanvasDown = (e: PointerEvent) => {
      soundEngine.unlockNow();
      if (playerCount === 1 && !isPausedRef.current && !finished) {
        tapQueueRef.current[1] = (tapQueueRef.current[1] ?? 0) + 1;
        canvasDragYRef.current = { active: true, startY: e.clientY, curY: e.clientY };
      }
    };
    const onCanvasMove = (e: PointerEvent) => {
      if (canvasDragYRef.current.active) {
        canvasDragYRef.current.curY = e.clientY;
      }
    };
    const onCanvasUp = () => {
      canvasDragYRef.current.active = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('pointerdown', onCanvasDown);
    window.addEventListener('pointermove', onCanvasMove);
    window.addEventListener('pointerup', onCanvasUp);

    const drawGiantCheeseWheel = (nowSec: number, isFever: boolean) => {
      const cx = FINISH_X + 64;
      const cy = ARENA_H / 2 + 2;
      const pulse = 1.32 + Math.sin(nowSec * 3.8) * 0.05;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(pulse, pulse);

      const aura = ctx.createRadialGradient(0, 0, 20, 0, 0, 130);
      aura.addColorStop(0, isFever ? 'rgba(250,204,21,0.65)' : 'rgba(250,204,21,0.48)');
      aura.addColorStop(1, 'rgba(250,204,21,0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, 130, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#B45309';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.ellipse(0, 13, 56, 70, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const cGrad = ctx.createRadialGradient(-16, -24, 8, 0, 0, 72);
      cGrad.addColorStop(0, '#FEF9C3');
      cGrad.addColorStop(0.55, '#FACC15');
      cGrad.addColorStop(1, '#CA8A04');
      ctx.fillStyle = cGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, 56, 68, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      [
        { x: -18, y: -26, r: 10 },
        { x: 16, y: -12, r: 13 },
        { x: -12, y: 18, r: 12 },
        { x: 18, y: 28, r: 8 },
        { x: -28, y: 2, r: 7 },
      ].forEach((h) => {
        ctx.fillStyle = '#A16207';
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#EAB308';
        ctx.beginPath();
        ctx.arc(h.x + 1.5, h.y + 1.5, h.r * 0.72, 0, Math.PI * 2);
        ctx.fill();
      });

      ctx.restore();
    };

    const drawRat = (p: RatRunner, nowSec: number) => {
      const py = p.laneY + p.yOffset;

      for (let i = 0; i < p.trail.length; i++) {
        ctx.save();
        ctx.globalAlpha = ((i + 1) / p.trail.length) * 0.3;
        ctx.fillStyle = p.boostTimer > 0 ? '#FDE047' : p.color;
        ctx.beginPath();
        ctx.arc(p.trail[i].x, p.trail[i].y, 7 + (i / p.trail.length) * 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(p.x, py);
      ctx.scale(1.78, 1.78);

      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.beginPath();
      ctx.ellipse(0, 14, 25, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      if (p.boostTimer > 0) {
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.88)';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.ellipse(0, 0, 31, 20, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      const wag = Math.sin(p.stridePhase * 1.4 + nowSec * 6) * 7;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-20, 2);
      ctx.quadraticCurveTo(-34, wag, -46, -wag * 0.6);
      ctx.stroke();

      ctx.strokeStyle = '#FDA4AF';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-20, 2);
      ctx.quadraticCurveTo(-34, wag, -46, -wag * 0.6);
      ctx.stroke();

      const stride = Math.sin(p.stridePhase) * 6;
      ctx.fillStyle = '#FECDD3';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(-10 - stride, 13, 6.5, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(10 + stride, 13, 6.5, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const furGrad = ctx.createRadialGradient(-4, -8, 4, 0, 0, 26);
      furGrad.addColorStop(0, '#F8FAFC');
      furGrad.addColorStop(0.55, '#CBD5E1');
      furGrad.addColorStop(1, '#64748B');
      ctx.fillStyle = furGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, 24, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = p.color;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(-2, 0, 7.5, 14.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      [0, 1].forEach((i) => {
        const ex = 8 + i * 3;
        const ey = -12 + (i === 0 ? -2 : 2);
        ctx.fillStyle = '#94A3B8';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ex, ey, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FDA4AF';
        ctx.beginPath();
        ctx.arc(ex, ey, 5, 0, Math.PI * 2);
        ctx.fill();
      });

      ctx.fillStyle = '#090514';
      ctx.beginPath();
      ctx.arc(16, -4, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(17, -5, 1.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FB7185';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(25, 1, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 1.2;
      [-4, 4].forEach((wy) => {
        ctx.beginPath();
        ctx.moveTo(22, 1);
        ctx.lineTo(31, wy);
        ctx.stroke();
      });

      ctx.fillStyle = p.color;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, -31, 16, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = p.id === 4 ? '#422006' : p.id === 3 ? '#052E16' : '#FFFFFF';
      ctx.font = '900 10px Outfit, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.isAi ? 'AI' : `P${p.id}`, 0, -30.5);

      ctx.restore();
    };

    const renderScene = (nowSec: number) => {
      const isFinalTen = timeRemaining <= FEVER_THRESHOLD && countdownRemaining <= 0;
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const bg = ctx.createLinearGradient(0, 0, 0, cssH);
      bg.addColorStop(0, isFinalTen ? '#4C2012' : '#3D2212');
      bg.addColorStop(0.5, '#59331B');
      bg.addColorStop(1, '#241108');
      ctx.fillStyle = bg;
      tracePolygonPath(ctx, 0, 0, cssW, cssH);
      ctx.fill();

      ctx.strokeStyle = 'rgba(18, 8, 3, 0.45)';
      ctx.lineWidth = 2.2;
      for (let y = 52; y < cssH; y += 54) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(cssW, y);
        ctx.stroke();
      }

      const safe = computeSafeStage(cssW, cssH, playerCount);
      const shakeX = screenShake > 0 ? (Math.random() - 0.5) * screenShake * 18 : 0;
      const shakeY = screenShake > 0 ? (Math.random() - 0.5) * screenShake * 18 : 0;

      ctx.save();
      ctx.translate(safe.offsetX + shakeX, safe.offsetY + shakeY);
      ctx.scale(safe.scaleView, safe.scaleView);

      const laneH = total === 2 ? 156 : total === 3 ? 120 : 98;
      players.forEach((p) => {
        const laneGrad = ctx.createLinearGradient(22, p.laneY - laneH * 0.5, 22, p.laneY + laneH * 0.5);
        laneGrad.addColorStop(0, 'rgba(255, 247, 237, 0.16)');
        laneGrad.addColorStop(0.5, 'rgba(255, 247, 237, 0.06)');
        laneGrad.addColorStop(1, 'rgba(0, 0, 0, 0.22)');
        ctx.fillStyle = laneGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4;
        traceCurvedLanePath(ctx, 22, p.laneY - laneH * 0.5, FINISH_X - 10, laneH);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.5;
        traceCurvedLanePath(ctx, 26, p.laneY - laneH * 0.5 + 4, FINISH_X - 18, laneH - 8);
        ctx.stroke();
      });

      for (let row = 0; row < 24; row++) {
        const cy = 24 + row * 21;
        ctx.fillStyle = row % 2 === 0 ? '#FFFFFF' : '#090514';
        ctx.beginPath();
        ctx.moveTo(FINISH_X - 7, cy);
        ctx.lineTo(FINISH_X + 9, cy);
        ctx.lineTo(FINISH_X + 9, cy + 21);
        ctx.lineTo(FINISH_X - 7, cy + 21);
        ctx.closePath();
        ctx.fill();
      }

      drawGiantCheeseWheel(nowSec, isFinalTen);

      items.forEach((it) => {
        if (it.triggered) return;
        const runner = players[it.laneIdx];
        if (!runner) return;
        const iy = runner.laneY + it.yOffset;
        ctx.save();
        ctx.translate(it.x, iy);
        ctx.scale(1.42, 1.42);
        if (it.kind === 'wedge') {
          const wg = ctx.createLinearGradient(-14, -14, 14, 12);
          wg.addColorStop(0, '#FEF9C3');
          wg.addColorStop(0.6, '#FACC15');
          wg.addColorStop(1, '#CA8A04');
          ctx.fillStyle = wg;
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(-15, 10);
          ctx.quadraticCurveTo(0, 13, 15, 10);
          ctx.lineTo(0, -14);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#A16207';
          ctx.beginPath();
          ctx.arc(-2, 3, 3, 0, Math.PI * 2);
          ctx.arc(5, 5, 2.2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = '#92400E';
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.ellipse(0, 0, 17, 11, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.strokeStyle = '#E2E8F0';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(0, 0, 11, -Math.PI * 0.85, Math.PI * 0.85);
          ctx.stroke();

          ctx.fillStyle = '#EF4444';
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      });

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

      players.forEach((p) => drawRat(p, nowSec));

      particles.forEach((pt) => {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      });

      callouts.forEach((c) => {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.font = '900 20px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5.5;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      });

      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - prevTime) / 1000);
      prevTime = now;
      const nowSec = now / 1000;

      if (!isPausedRef.current && !finished) {
        screenShake = Math.max(0, screenShake - dt * 2.4);

        if (countdownRemaining > 0) {
          countdownRemaining -= dt;
          const step = Math.ceil(countdownRemaining / 0.65);
          if (step !== lastCountdown && step > 0) {
            lastCountdown = step;
            soundEngine.playCountdownTick(false);
          }
          setCountdownText(countdownRemaining <= 0.3 ? 'SCURRY!' : step > 0 ? String(step) : 'SCURRY!');
          if (countdownRemaining <= 0) {
            setCountdownText('');
            soundEngine.playCountdownTick(true);
            if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 400);
          }
        } else {
          timeRemaining = Math.max(0, timeRemaining - dt);
          const isFinalTen = timeRemaining <= FEVER_THRESHOLD;
          const feverMult = isFinalTen ? 2 : 1;

          if (isFinalTen && !frenzyAnnounced) {
            frenzyAnnounced = true;
            setIsFeverHud(true);
            soundEngine.playFrenzyAlert();
            if (callouts.length >= 14) callouts.shift();
            callouts.push({
              x: ARENA_W / 2,
              y: ARENA_H / 2 - 20,
              vy: -24,
              text: 'CHEESE FRENZY · 2X WIN!',
              color: '#FDE047',
              life: 1.8,
            });
          }

          const keys = keysHeldRef.current;
          let heatWinnerIdx = -1;

          players.forEach((p, laneIdx) => {
            p.stunTimer = Math.max(0, p.stunTimer - dt);
            p.boostTimer = Math.max(0, p.boostTimer - dt);

            let steerY = 0;
            if (p.isAi) {
              p.aiTapTimer -= dt;
              if (p.aiTapTimer <= 0 && p.stunTimer <= 0) {
                p.aiTapTimer = (isFinalTen ? 0.125 : 0.14) + Math.random() * 0.06;
                p.speed = Math.min(350, p.speed + 76);
              }
              const ahead = items.find(
                (it) => it.laneIdx === laneIdx && !it.triggered && it.x > p.x && it.x < p.x + 165
              );
              if (ahead) {
                if (ahead.kind === 'trap') {
                  steerY = ahead.yOffset > 0 ? -1 : 1;
                } else {
                  steerY = Math.sign(ahead.yOffset - p.yOffset);
                }
              }
            } else {
              const taps = tapQueueRef.current[p.id] ?? 0;
              if (taps > 0 && p.stunTimer <= 0) {
                tapQueueRef.current[p.id] = 0;
                p.speed = Math.min(400, p.speed + taps * 82);
                soundEngine.playRatScurry();
                addBurst(p.x - 20, p.laneY + p.yOffset + 12, '#FDE68A', 6);
              } else {
                tapQueueRef.current[p.id] = 0;
              }

              steerY += padSteerYRef.current[p.id] ?? 0;
              if (p.id === 1 && canvasDragYRef.current.active) {
                steerY += Math.max(-1, Math.min(1, (canvasDragYRef.current.curY - canvasDragYRef.current.startY) / 36));
              }
              if (p.id === 1) {
                if (keys.has('KeyW') || (playerCount === 1 && keys.has('ArrowUp'))) steerY -= 1;
                if (keys.has('KeyS') || (playerCount === 1 && keys.has('ArrowDown'))) steerY += 1;
              } else if (p.id === 2) {
                if (keys.has('ArrowUp')) steerY -= 1;
                if (keys.has('ArrowDown')) steerY += 1;
              } else if (p.id === 3) {
                if (keys.has('KeyI')) steerY -= 1;
                if (keys.has('KeyK')) steerY += 1;
              } else if (p.id === 4) {
                if (keys.has('KeyT')) steerY -= 1;
                if (keys.has('KeyG')) steerY += 1;
              }
            }

            if (p.stunTimer > 0) {
              p.speed = 0;
            } else {
              const boostBonus = p.boostTimer > 0 ? 145 : 0;
              p.x += (p.speed + boostBonus) * dt;
              p.speed = Math.max(0, p.speed - 250 * dt);
              p.yOffset = Math.max(-laneMaxOffset, Math.min(laneMaxOffset, p.yOffset + steerY * 165 * dt));
              p.stridePhase += dt * (4 + p.speed * 0.06);
            }

            p.trail.push({ x: p.x, y: p.laneY + p.yOffset });
            if (p.trail.length > 7) p.trail.shift();

            for (const it of items) {
              if (it.laneIdx !== laneIdx || it.triggered) continue;
              if (Math.abs(it.x - p.x) < 34 && Math.abs(it.yOffset - p.yOffset) < 28) {
                it.triggered = true;
                if (it.kind === 'wedge') {
                  p.combo += 1;
                  const streakMult = Math.min(4, Math.max(1, p.combo));
                  if (streakMult > p.maxCombo) p.maxCombo = streakMult;
                  const gain = 15 * streakMult * feverMult;
                  p.boostTimer = 1.45;
                  p.wedgesEaten += 1;
                  p.score += gain;
                  soundEngine.playCheeseCrunch();
                  if (streakMult >= 2) soundEngine.playStreakChime(streakMult);
                  addBurst(it.x, p.laneY + it.yOffset, '#FACC15', 14);
                  spawnRing(it.x, p.laneY + it.yOffset, '#FACC15', 84);
                  if (callouts.length >= 14) callouts.shift();
                  callouts.push({
                    x: p.x,
                    y: p.laneY + it.yOffset - 24,
                    vy: -32,
                    text: `+${gain}${streakMult >= 2 ? ` x${streakMult}` : ' TURBO!'}`,
                    color: '#FEF08A',
                    life: 0.9,
                  });
                } else {
                  p.combo = 0;
                  p.stunTimer = 0.62;
                  p.x = Math.max(START_X, p.x - 44);
                  screenShake = Math.max(screenShake, 0.28);
                  soundEngine.playRimBounce();
                  addBurst(it.x, p.laneY + it.yOffset, '#FB7185', 14);
                  spawnRing(it.x, p.laneY + it.yOffset, '#FB7185', 86);
                  if (callouts.length >= 14) callouts.shift();
                  callouts.push({
                    x: p.x,
                    y: p.laneY + it.yOffset - 24,
                    vy: -32,
                    text: 'SNAP!',
                    color: '#FB7185',
                    life: 0.9,
                  });
                }
              }
            }

            if (p.x >= FINISH_X && heatWinnerIdx === -1) {
              heatWinnerIdx = laneIdx;
            }
          });

          const heatWinner = heatWinnerIdx >= 0 ? players[heatWinnerIdx] : null;
          if (heatWinner) {
            const winPts = 100 * feverMult;
            heatWinner.score += winPts;
            heatWinner.heatsWon += 1;
            screenShake = Math.max(screenShake, 0.32);
            soundEngine.playCheeseCrunch();
            soundEngine.playStreakChime(3);
            addBurst(FINISH_X, heatWinner.laneY, '#FDE047', 28);
            spawnRing(FINISH_X, heatWinner.laneY, '#FDE047', 118);
            if (callouts.length >= 14) callouts.shift();
            callouts.push({
              x: ARENA_W / 2,
              y: ARENA_H / 2 - 24,
              vy: -26,
              text: `${heatWinner.name} WINS HEAT ${currentHeat}! +${winPts}`,
              color: '#FDE047',
              life: 1.5,
            });
            currentHeat += 1;
            players.forEach((pl) => {
              pl.x = START_X;
              pl.yOffset = 0;
              pl.speed = 0;
              pl.stunTimer = 0;
              pl.trail = [];
            });
            populateHeatItems();
          }

          for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            pt.life -= dt;
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            if (pt.life <= 0) particles.splice(i, 1);
          }
          for (let i = shockwaves.length - 1; i >= 0; i--) {
            const sw = shockwaves[i];
            sw.life -= dt;
            sw.r += (sw.maxR - sw.r) * Math.min(1, dt * 12);
            if (sw.life <= 0) shockwaves.splice(i, 1);
          }
          for (let i = callouts.length - 1; i >= 0; i--) {
            const c = callouts[i];
            c.life -= dt;
            c.y += c.vy * dt;
            if (c.life <= 0) callouts.splice(i, 1);
          }

          hudTimer += dt;
          if (hudTimer >= 0.12) {
            hudTimer = 0;
            setTimeLeft(Math.ceil(timeRemaining));
            syncHud();
          }

          if (timeRemaining <= 0) {
            setTimeLeft(0);
            finalizeMatch();
          }
        }
      }

      renderScene(nowSec);
      if (!finished) rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('pointerdown', onCanvasDown);
      window.removeEventListener('pointermove', onCanvasMove);
      window.removeEventListener('pointerup', onCanvasUp);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode, togglePause]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    padSteerYRef.current[slotId] = 0;
    tapQueueRef.current[slotId] = (tapQueueRef.current[slotId] ?? 0) + 1;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    padSteerYRef.current[slotId] = Math.max(-1, Math.min(1, (e.clientY - origin.y) / 36));
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padOriginRef.current[slotId] = null;
    padSteerYRef.current[slotId] = 0;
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
        aria-label={`${slot.label} scurry and weave`}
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
          <Award className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
          {mult >= 2 && (
            <span className="rounded-full bg-amber-300 px-1.5 text-[10px] font-black text-slate-950">
              x{mult}
            </span>
          )}
        </div>
        <span className="mt-0.5 inline-flex items-center gap-0.5 text-[11px] sm:text-xs font-bold opacity-95 tabular-nums">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${hud.score} pts`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Rat Race"
        subtitle="Rapid-tap corner / Space to scurry · Tilt up/down to scoop cheese wedges & dodge traps!"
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
              H{heatNumber} · {timeLeft}s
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
                  <span>{p.score}</span>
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
          gameTitle="Rat Race"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Rat Race"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
