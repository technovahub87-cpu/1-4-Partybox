import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Fish, Flame, Hand, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface PiranhaEntity {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  tailPhase: number;
  chompTimer: number;
  dashTimer: number;
  dashCooldown: number;
  frenzyTimer: number;
  stunTimer: number;
  invulnTimer: number;
  score: number;
  combo: number;
  maxCombo: number;
  chomps: number;
  pearls: number;
  trail: Array<{ x: number; y: number }>;
}

interface RiverLoot {
  id: number;
  kind: 'bait' | 'pearl';
  x: number;
  y: number;
  vx: number;
  vy: number;
  wobble: number;
  radius: number;
  points: number;
}

interface Whirlpool {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  rot: number;
}

interface WaterParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
  kind: 'bubble' | 'spark' | 'ring';
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  scale: number;
}

const ARENA_W = 880;
const ARENA_H = 560;
const MATCH_DURATION = 45;
const FEVER_THRESHOLD = 10;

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

export const PiranhaRushGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<PiranhaEntity[]>([]);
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
  const canvasTargetRef = useRef<{ active: boolean; x: number; y: number; dash: boolean }>({
    active: false,
    x: ARENA_W / 2,
    y: ARENA_H / 2,
    dash: false,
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
      { x: 205, y: 390, angle: -0.35 },
      { x: 675, y: 390, angle: -2.75 },
      { x: 205, y: 170, angle: 0.35 },
      { x: 675, y: 170, angle: 2.75 },
    ];

    const isTeammate = (aId: number, bId: number) =>
      selectedMode === '2v2' && aId % 2 === bId % 2;

    const players: PiranhaEntity[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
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
        angle: sp.angle,
        tailPhase: idx * 1.4,
        chompTimer: 0,
        dashTimer: 0,
        dashCooldown: 0,
        frenzyTimer: 0,
        stunTimer: 0,
        invulnTimer: 0,
        score: 0,
        combo: 0,
        maxCombo: 1,
        chomps: 0,
        pearls: 0,
        trail: [],
      };
    });

    let lootIdCounter = 1;
    const loots: RiverLoot[] = [];
    const whirlpools: Whirlpool[] = [
      { x: 315, y: 215, vx: 34, vy: 24, radius: 46, rot: 0 },
      { x: 565, y: 345, vx: -30, vy: -26, radius: 46, rot: 1.7 },
    ];
    const particles: WaterParticle[] = [];
    const floatingTexts: FloatingText[] = [];
    const ambientBubbles = Array.from({ length: 30 }, (_, i) => ({
      x: ((i * 89) % (ARENA_W - 60)) + 30,
      y: ((i * 59) % (ARENA_H - 60)) + 30,
      r: 2.2 + (i % 4) * 1.5,
      spd: 18 + (i % 5) * 9,
      phase: i * 0.7,
    }));

    const spawnLoot = (forcePearl = false) => {
      if (loots.length >= 16) loots.shift();
      const isPearl = forcePearl || Math.random() < 0.18;
      const padX = 82;
      const padY = 78;
      loots.push({
        id: lootIdCounter++,
        kind: isPearl ? 'pearl' : 'bait',
        x: padX + Math.random() * (ARENA_W - padX * 2),
        y: padY + Math.random() * (ARENA_H - padY * 2),
        vx: (Math.random() - 0.5) * (isPearl ? 48 : 92),
        vy: (Math.random() - 0.5) * (isPearl ? 36 : 60),
        wobble: Math.random() * Math.PI * 2,
        radius: isPearl ? 23 : 19,
        points: isPearl ? 32 : 12,
      });
    };

    for (let i = 0; i < 8; i++) spawnLoot(i === 0);

    const addBurst = (x: number, y: number, color: string, count = 14, ring = false) => {
      if (ring) {
        if (particles.length >= 100) particles.shift();
        particles.push({
          x,
          y,
          vx: 0,
          vy: 0,
          radius: 18,
          color,
          life: 0.42,
          maxLife: 0.42,
          kind: 'ring',
        });
      }
      for (let i = 0; i < count; i++) {
        if (particles.length >= 100) particles.shift();
        const a = (Math.PI * 2 * i) / count + Math.random() * 0.35;
        const spd = 70 + Math.random() * 175;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          radius: 3 + Math.random() * 4.4,
          color,
          life: 0.38 + Math.random() * 0.28,
          maxLife: 0.66,
          kind: i % 2 === 0 ? 'bubble' : 'spark',
        });
      }
    };

    const triggerDash = (p: PiranhaEntity) => {
      if (p.dashCooldown > 0 || p.stunTimer > 0) return;
      p.dashTimer = 0.25;
      p.dashCooldown = 0.82;
      p.chompTimer = 0.28;
      const spd = p.frenzyTimer > 0 ? 645 : 545;
      p.vx = Math.cos(p.angle) * spd;
      p.vy = Math.sin(p.angle) * spd;
      soundEngine.playPiranhaChomp();
      addBurst(
        p.x - Math.cos(p.angle) * 26,
        p.y - Math.sin(p.angle) * 26,
        '#BAE6FD',
        12,
        true
      );
    };

    const syncHud = () => {
      setHudPlayers(players.map((p) => ({ ...p })));
    };
    syncHud();
    soundEngine.playCountdownTick(false);

    let lastCountdown = 3;
    let countdownRemaining = 2.6;
    let timeRemaining = MATCH_DURATION;
    let lootSpawnTimer = 0.55;
    let hudTimer = 0;
    let frenzyAnnounced = false;
    let screenShake = 0;
    let finished = false;
    let rafId = 0;
    let prevTime = performance.now();

    const finalizeMatch = () => {
      if (finished) return;
      finished = true;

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

        const peakMult = Math.max(...players.map((p) => p.maxCombo), 1);
        const matchRes: MatchResult = {
          headline: tie ? 'River Current Tie!' : teamAWins ? 'Team P1 & P3 Rule the Reef!' : 'Team P2 & P4 Rule the Reef!',
          subline: `Team A: ${teamA} pts · Team B: ${teamB} pts`,
          highlights: [
            ...players.map((p) => `${p.name}: ${p.chomps} chomps, ${p.pearls} pearls`),
            `Peak Multiplier: x${peakMult}`,
          ],
          winningHumanIds,
          entries: players.map((p) => ({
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
      const peakMult = Math.max(...players.map((p) => p.maxCombo), 1);

      const matchRes: MatchResult = {
        headline: tie ? 'Photo Finish Tie!' : `${winners[0].name} Rules the River!`,
        subline: tie
          ? `${winners.map((w) => w.name).join(' & ')} tied at ${topScore} pts!`
          : `Chomped ${winners[0].chomps} catches for ${topScore} pts!`,
        highlights: [
          ...sorted.map((p) => `${p.name}: ${p.score} pts (${p.pearls} pearls)`),
          `Peak Multiplier: x${peakMult}`,
        ],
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

    const keyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Escape' || e.code === 'KeyP') {
        togglePause();
        return;
      }
      keysHeldRef.current.add(e.code);
      if (e.code === 'Space') {
        e.preventDefault();
        padDashQueueRef.current[1] = true;
      } else if (e.code === 'Enter') {
        if (playerCount === 1) padDashQueueRef.current[1] = true;
        else padDashQueueRef.current[2] = true;
      } else if (e.code === 'KeyU') {
        padDashQueueRef.current[3] = true;
      } else if (e.code === 'KeyR') {
        padDashQueueRef.current[4] = true;
      }
    };

    const keyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
    };

    const toArenaPos = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const { scaleView, offsetX, offsetY } = computeSafeStage(rect.width, rect.height, playerCount);
      return {
        x: (clientX - rect.left - offsetX) / scaleView,
        y: (clientY - rect.top - offsetY) / scaleView,
      };
    };

    const onCanvasDown = (e: PointerEvent) => {
      soundEngine.unlockNow();
      if (playerCount !== 1 || isPausedRef.current || resultRef.current) return;
      const pt = toArenaPos(e.clientX, e.clientY);
      canvasTargetRef.current = { active: true, x: pt.x, y: pt.y, dash: true };
    };
    const onCanvasMove = (e: PointerEvent) => {
      if (playerCount !== 1 || !canvasTargetRef.current.active) return;
      const pt = toArenaPos(e.clientX, e.clientY);
      canvasTargetRef.current.x = pt.x;
      canvasTargetRef.current.y = pt.y;
    };
    const onCanvasUp = () => {
      canvasTargetRef.current.active = false;
    };

    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    canvas.addEventListener('pointerdown', onCanvasDown);
    window.addEventListener('pointermove', onCanvasMove);
    window.addEventListener('pointerup', onCanvasUp);
    window.addEventListener('pointercancel', onCanvasUp);

    const drawBaitFish = (l: RiverLoot, nowSec: number) => {
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.scale(1.38, 1.38);
      const bob = Math.sin(nowSec * 5 + l.wobble) * 3;
      ctx.translate(0, bob);

      if (l.kind === 'pearl') {
        const pulse = 1 + Math.sin(nowSec * 7 + l.wobble) * 0.12;
        ctx.scale(pulse, pulse);
        const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, 32);
        halo.addColorStop(0, 'rgba(244,114,182,0.62)');
        halo.addColorStop(0.5, 'rgba(56,189,248,0.3)');
        halo.addColorStop(1, 'rgba(56,189,248,0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, 0, 32, 0, Math.PI * 2);
        ctx.fill();

        const pearlGrad = ctx.createRadialGradient(-5, -6, 2, 0, 0, 17);
        pearlGrad.addColorStop(0, '#FFFFFF');
        pearlGrad.addColorStop(0.35, '#FDE68A');
        pearlGrad.addColorStop(0.7, '#F472B6');
        pearlGrad.addColorStop(1, '#7C3AED');
        ctx.fillStyle = pearlGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(-5, -5, 3.8, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const facing = Math.atan2(l.vy, l.vx || 1);
        ctx.rotate(facing);

        // Tail fin
        const wag = Math.sin(nowSec * 12 + l.wobble) * 0.35;
        ctx.save();
        ctx.translate(-12, 0);
        ctx.rotate(wag);
        ctx.fillStyle = '#F59E0B';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-10, -7);
        ctx.lineTo(-8, 0);
        ctx.lineTo(-10, 7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Shimmering baitfish body with #090514 outline
        const bodyGrad = ctx.createLinearGradient(-12, -8, 14, 8);
        bodyGrad.addColorStop(0, '#FEF08A');
        bodyGrad.addColorStop(0.55, '#F59E0B');
        bodyGrad.addColorStop(1, '#B45309');
        ctx.fillStyle = bodyGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(0, 0, 13.5, 8.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Belly highlight
        ctx.fillStyle = 'rgba(255,255,255,0.48)';
        ctx.beginPath();
        ctx.ellipse(1, -2.5, 8, 3, 0, 0, Math.PI * 2);
        ctx.fill();

        // Eye
        ctx.fillStyle = '#090514';
        ctx.beginPath();
        ctx.arc(7, -2, 2.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(7.6, -2.6, 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    const drawPiranha = (p: PiranhaEntity, nowSec: number) => {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(1.82, 1.82);

      if (p.invulnTimer > 0 && Math.floor(nowSec * 18) % 2 === 0) {
        ctx.globalAlpha = 0.55;
      }

      // Frenzy aura
      if (p.frenzyTimer > 0) {
        const aura = ctx.createRadialGradient(0, 0, 18, 0, 0, 48);
        aura.addColorStop(0, 'rgba(250,204,21,0.58)');
        aura.addColorStop(1, 'rgba(250,204,21,0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, 48, 0, Math.PI * 2);
        ctx.fill();
      }

      // Soft water shadow
      ctx.fillStyle = 'rgba(2, 12, 28, 0.44)';
      ctx.beginPath();
      ctx.ellipse(3, 12, 30, 16, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.rotate(p.angle);
      if (Math.cos(p.angle) < 0) {
        ctx.scale(1, -1);
      }

      const scaleBoost = p.dashTimer > 0 ? 1.12 : 1;
      ctx.scale(scaleBoost, scaleBoost);

      // Tail fin wag
      const tailSwing = Math.sin(p.tailPhase) * 0.42;
      ctx.save();
      ctx.translate(-25, 0);
      ctx.rotate(tailSwing);
      const tailGrad = ctx.createLinearGradient(0, 0, -18, 0);
      tailGrad.addColorStop(0, p.color);
      tailGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = tailGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(2, 0);
      ctx.quadraticCurveTo(-10, -16, -20, -14);
      ctx.lineTo(-13, 0);
      ctx.lineTo(-20, 14);
      ctx.quadraticCurveTo(-10, 16, 2, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Spiky dorsal fin
      ctx.fillStyle = p.color;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-14, -18);
      ctx.lineTo(-6, -30);
      ctx.lineTo(1, -24);
      ctx.lineTo(8, -28);
      ctx.lineTo(12, -16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Lower fin
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(-10, 16);
      ctx.lineTo(-16, 26);
      ctx.lineTo(-2, 20);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Main sculpted piranha body with bold #090514 ink outline
      const bodyGrad = ctx.createRadialGradient(-4, -8, 4, 0, 0, 32);
      bodyGrad.addColorStop(0, '#FFFFFF');
      bodyGrad.addColorStop(0.28, p.color);
      bodyGrad.addColorStop(0.82, p.color);
      bodyGrad.addColorStop(1, '#0B1325');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.moveTo(28, -2);
      ctx.bezierCurveTo(24, -22, -6, -26, -26, -6);
      ctx.lineTo(-26, 7);
      ctx.bezierCurveTo(-8, 25, 22, 22, 28, 4);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Silver-rose belly sheen
      ctx.fillStyle = 'rgba(255,245,235,0.38)';
      ctx.beginPath();
      ctx.ellipse(0, 9, 18, 9, 0.08, 0, Math.PI * 2);
      ctx.fill();

      // Chomp jaw + sharp teeth
      const jawOpen = p.chompTimer > 0 ? 0.44 + Math.sin(nowSec * 38) * 0.25 : 0.09;
      ctx.save();
      ctx.translate(18, 5);
      ctx.rotate(jawOpen);
      ctx.fillStyle = '#090514';
      ctx.beginPath();
      ctx.moveTo(-6, -4);
      ctx.lineTo(11, -1);
      ctx.lineTo(7, 8);
      ctx.lineTo(-7, 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#F8FAFC';
      for (let t = -3; t <= 7; t += 4) {
        ctx.beginPath();
        ctx.moveTo(t, -2);
        ctx.lineTo(t + 2, 3.2);
        ctx.lineTo(t + 4, -2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Pectoral fluttering fin
      const pec = Math.sin(p.tailPhase * 1.3) * 0.25;
      ctx.save();
      ctx.translate(-2, 7);
      ctx.rotate(pec);
      ctx.fillStyle = 'rgba(255,255,255,0.44)';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(-4, 4, 8, 4.5, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Expressive fierce eye
      ctx.fillStyle = '#FFFBEB';
      ctx.beginPath();
      ctx.arc(12, -7, 6.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.fillStyle = '#090514';
      ctx.beginPath();
      ctx.arc(13.8, -6.8, 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(15, -8.2, 1.3, 0, Math.PI * 2);
      ctx.fill();

      // Angry brow accent
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(6, -13);
      ctx.lineTo(18, -10.5);
      ctx.stroke();

      ctx.restore();

      // Crisp Curved Player Crest above fish (zero roundRect!)
      const mult = Math.min(4, Math.max(1, p.combo + (p.combo > 0 ? 1 : 0)));
      const badgeLabel = mult >= 2 ? `${p.isAi ? 'AI' : `P${p.id}`} x${mult}` : p.isAi ? 'AI' : `P${p.id}`;
      const bw = mult >= 2 ? 27 : 18;
      ctx.fillStyle = p.color;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-bw, -42);
      ctx.quadraticCurveTo(0, -46, bw, -42);
      ctx.quadraticCurveTo(bw + 4, -35, bw, -28);
      ctx.quadraticCurveTo(0, -25, -bw, -28);
      ctx.quadraticCurveTo(-bw - 4, -35, -bw, -42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = p.id === 4 ? '#422006' : p.id === 3 ? '#052E16' : '#FFFFFF';
      ctx.font = '900 10px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeLabel, 0, -35);

      ctx.restore();
    };

    const renderScene = (nowSec: number) => {
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      const { scaleView, offsetX, offsetY } = computeSafeStage(cssW, cssH, playerCount);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#042540';
      tracePolygonPath(ctx, 0, 0, cssW, cssH);
      ctx.fill();

      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scaleView, scaleView);
      if (screenShake > 0) {
        const mag = screenShake * 11;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      const vl = -offsetX / scaleView - 40;
      const vt = -offsetY / scaleView - 40;
      const vr = (cssW - offsetX) / scaleView + 40;
      const vb = (cssH - offsetY) / scaleView + 40;
      const vw = vr - vl;
      const vh = vb - vt;
      const isFinalTen = timeRemaining <= FEVER_THRESHOLD && countdownRemaining <= 0;

      // Riverbed Lagoon Gradient edge-to-edge (zero fillRect!)
      const bg = ctx.createLinearGradient(0, vt, 0, vb);
      bg.addColorStop(0, isFinalTen ? '#083344' : '#052946');
      bg.addColorStop(0.5, isFinalTen ? '#0E7490' : '#0B5176');
      bg.addColorStop(1, '#042540');
      ctx.fillStyle = bg;
      tracePolygonPath(ctx, vl, vt, vr, vb);
      ctx.fill();

      // Sunlit River Current Ribbons
      ctx.save();
      for (let i = 0; i < 6; i++) {
        const yBase = 78 + i * 82;
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(125,211,252,0.12)' : 'rgba(56,189,248,0.08)';
        ctx.lineWidth = 18;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let x = vl; x <= vr; x += 40) {
          const y = yBase + Math.sin(x * 0.012 + nowSec * (isFinalTen ? 3.0 : 2.2) + i) * 18;
          if (x === vl) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.restore();

      // Mossy Stone Riverbanks (top & bottom edges)
      const drawBank = (isTop: boolean) => {
        ctx.save();
        const yEdge = isTop ? vt : vb;
        const dir = isTop ? 1 : -1;
        const bankGrad = ctx.createLinearGradient(0, yEdge, 0, yEdge + dir * 48);
        bankGrad.addColorStop(0, '#14532D');
        bankGrad.addColorStop(1, '#1E3A2F');
        ctx.fillStyle = bankGrad;
        ctx.beginPath();
        ctx.moveTo(vl, yEdge);
        for (let x = vl; x <= vr + 52; x += 52) {
          const wave = Math.sin(x * 0.04 + (isTop ? 0 : 2.1)) * 7;
          ctx.lineTo(x, yEdge + dir * (40 + wave));
        }
        ctx.lineTo(vr, yEdge);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();
      };
      drawBank(true);
      drawBank(false);

      if (isFinalTen) {
        ctx.save();
        ctx.font = '900 18px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5;
        const fText = 'FRENZY CURRENT · 2X POINTS!';
        ctx.strokeText(fText, ARENA_W * 0.5, 42);
        ctx.fillStyle = '#FDE047';
        ctx.fillText(fText, ARENA_W * 0.5, 42);
        ctx.restore();
      }

      // Ambient Rising Bubbles
      ambientBubbles.forEach((b) => {
        const bx = vl + (((b.x + Math.sin(nowSec * 2 + b.phase) * 8) % vw + vw) % vw);
        const by = vt + (((b.y - nowSec * b.spd) % vh + vh) % vh);
        ctx.strokeStyle = 'rgba(224,242,254,0.35)';
        ctx.fillStyle = 'rgba(186,230,253,0.12)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(bx, by, b.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });

      // Swirling Whirlpools
      whirlpools.forEach((w) => {
        ctx.save();
        ctx.translate(w.x, w.y);
        const wGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, w.radius + 16);
        wGrad.addColorStop(0, '#020617');
        wGrad.addColorStop(0.55, 'rgba(30,64,175,0.58)');
        wGrad.addColorStop(1, 'rgba(56,189,248,0)');
        ctx.fillStyle = wGrad;
        ctx.beginPath();
        ctx.arc(0, 0, w.radius + 16, 0, Math.PI * 2);
        ctx.fill();

        ctx.rotate(w.rot);
        for (let arm = 0; arm < 3; arm++) {
          ctx.save();
          ctx.rotate((Math.PI * 2 * arm) / 3);
          ctx.strokeStyle = 'rgba(186,230,253,0.72)';
          ctx.lineWidth = 3.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          for (let t = 0.2; t <= 1; t += 0.1) {
            const ang = t * 2.8;
            const r = t * w.radius;
            const px = Math.cos(ang) * r;
            const py = Math.sin(ang) * r;
            if (t === 0.2) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      });

      // Loot
      loots.forEach((l) => drawBaitFish(l, nowSec));

      // Dash wake trails
      players.forEach((p) => {
        if (p.trail.length >= 2) {
          ctx.save();
          for (let i = 1; i < p.trail.length; i++) {
            const pt = p.trail[i];
            const prev = p.trail[i - 1];
            ctx.strokeStyle = p.dashTimer > 0 ? '#BAE6FD' : p.color;
            ctx.globalAlpha = (i / p.trail.length) * (p.dashTimer > 0 ? 0.36 : 0.18);
            ctx.lineWidth = 7 + (i / p.trail.length) * 14;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(prev.x, prev.y);
            ctx.lineTo(pt.x, pt.y);
            ctx.stroke();
          }
          ctx.restore();
        }
      });

      // Players
      players.forEach((p) => drawPiranha(p, nowSec));

      // Particles
      particles.forEach((pt) => {
        const alpha = Math.max(0, pt.life / pt.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        if (pt.kind === 'ring') {
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = 3.6;
          const r = pt.radius + (1 - alpha) * 42;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = pt.color;
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      });

      // Floating Texts
      floatingTexts.forEach((ft) => {
        ctx.save();
        ctx.globalAlpha = Math.min(1, ft.life * 1.5);
        ctx.translate(ft.x, ft.y);
        ctx.scale(ft.scale, ft.scale);
        ctx.font = '900 19px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5;
        ctx.strokeText(ft.text, 0, 0);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, 0, 0);
        ctx.restore();
      });

      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - prevTime) / 1000);
      prevTime = now;
      const nowSec = now / 1000;

      if (!isPausedRef.current && !finished) {
        if (screenShake > 0) screenShake = Math.max(0, screenShake - dt * 2.4);

        if (countdownRemaining > 0) {
          countdownRemaining -= dt;
          const step = Math.ceil(countdownRemaining / 0.85);
          const nextText = step > 0 ? String(step) : 'CHOMP!';
          if (step !== lastCountdown && step > 0) {
            lastCountdown = step;
            soundEngine.playCountdownTick(false);
          }
          setCountdownText(countdownRemaining <= 0.4 ? 'CHOMP!' : nextText);
          if (countdownRemaining <= 0) {
            setCountdownText('');
            soundEngine.playCountdownTick(true);
          }
        } else {
          timeRemaining = Math.max(0, timeRemaining - dt);
          const isFinalTen = timeRemaining <= FEVER_THRESHOLD;
          const feverMult = isFinalTen ? 2 : 1;

          if (isFinalTen && !frenzyAnnounced) {
            frenzyAnnounced = true;
            setIsFeverHud(true);
            screenShake = 0.55;
            soundEngine.playFrenzyAlert();
            addBurst(ARENA_W / 2, ARENA_H / 2, '#FACC15', 22, true);
            if (floatingTexts.length >= 16) floatingTexts.shift();
            floatingTexts.push({
              x: ARENA_W / 2,
              y: ARENA_H / 2 - 20,
              vy: -26,
              text: 'FRENZY CURRENT · 2X!',
              color: '#FDE047',
              life: 1.8,
              scale: 1.38,
            });
          }

          // Whirlpools drift & spin
          whirlpools.forEach((w) => {
            w.rot += dt * 3.1;
            w.x += w.vx * dt;
            w.y += w.vy * dt;
            if (w.x < 140 || w.x > ARENA_W - 140) w.vx *= -1;
            if (w.y < 110 || w.y > ARENA_H - 110) w.vy *= -1;
          });

          // Loot update & respawn
          lootSpawnTimer -= dt;
          if (lootSpawnTimer <= 0 && loots.length < 11) {
            spawnLoot(false);
            lootSpawnTimer = isFinalTen ? 0.55 : 0.9;
          }
          loots.forEach((l) => {
            l.x += l.vx * dt;
            l.y += l.vy * dt;
            if (l.x < 56 || l.x > ARENA_W - 56) l.vx *= -1;
            if (l.y < 58 || l.y > ARENA_H - 58) l.vy *= -1;
          });

          const keys = keysHeldRef.current;

          players.forEach((p) => {
            p.chompTimer = Math.max(0, p.chompTimer - dt);
            p.dashTimer = Math.max(0, p.dashTimer - dt);
            p.dashCooldown = Math.max(0, p.dashCooldown - dt);
            p.frenzyTimer = Math.max(0, p.frenzyTimer - dt);
            p.stunTimer = Math.max(0, p.stunTimer - dt);
            p.invulnTimer = Math.max(0, p.invulnTimer - dt);
            p.tailPhase += dt * (p.dashTimer > 0 ? 22 : 10 + Math.hypot(p.vx, p.vy) * 0.025);

            if (p.stunTimer > 0) {
              p.vx *= 0.92;
              p.vy *= 0.92;
              p.angle += dt * 11;
            } else {
              let ix = 0;
              let iy = 0;

              if (p.isAi) {
                let bestScore = -Infinity;
                let targetX = ARENA_W / 2;
                let targetY = ARENA_H / 2;
                for (const l of loots) {
                  const d = Math.hypot(l.x - p.x, l.y - p.y);
                  const val = (l.kind === 'pearl' ? 140 : 45) - d * 0.25;
                  if (val > bestScore) {
                    bestScore = val;
                    targetX = l.x;
                    targetY = l.y;
                  }
                }
                ix = targetX - p.x;
                iy = targetY - p.y;
                const dT = Math.hypot(ix, iy) || 1;
                ix /= dT;
                iy /= dT;

                for (const w of whirlpools) {
                  const dw = Math.hypot(p.x - w.x, p.y - w.y);
                  if (dw < w.radius + 78 && dw > 1) {
                    ix += ((p.x - w.x) / dw) * 1.9;
                    iy += ((p.y - w.y) / dw) * 1.9;
                  }
                }
                if (dT > 65 && dT < 210 && p.dashCooldown <= 0 && Math.random() < 0.08) {
                  p.angle = Math.atan2(iy, ix);
                  triggerDash(p);
                }
              } else {
                if (padDashQueueRef.current[p.id]) {
                  padDashQueueRef.current[p.id] = false;
                  triggerDash(p);
                }

                if (p.id === 1 && playerCount === 1 && canvasTargetRef.current.active) {
                  const dx = canvasTargetRef.current.x - p.x;
                  const dy = canvasTargetRef.current.y - p.y;
                  const dist = Math.hypot(dx, dy);
                  if (dist > 14) {
                    ix = dx / dist;
                    iy = dy / dist;
                  }
                  if (canvasTargetRef.current.dash) {
                    canvasTargetRef.current.dash = false;
                    if (dist > 18) p.angle = Math.atan2(dy, dx);
                    triggerDash(p);
                  }
                } else {
                  const pad = padSteerRef.current[p.id] ?? { x: 0, y: 0 };
                  ix += pad.x;
                  iy += pad.y;
                  if (p.id === 1) {
                    if (keys.has('KeyA') || (playerCount === 1 && keys.has('ArrowLeft'))) ix -= 1;
                    if (keys.has('KeyD') || (playerCount === 1 && keys.has('ArrowRight'))) ix += 1;
                    if (keys.has('KeyW') || (playerCount === 1 && keys.has('ArrowUp'))) iy -= 1;
                    if (keys.has('KeyS') || (playerCount === 1 && keys.has('ArrowDown'))) iy += 1;
                  } else if (p.id === 2) {
                    if (keys.has('ArrowLeft')) ix -= 1;
                    if (keys.has('ArrowRight')) ix += 1;
                    if (keys.has('ArrowUp')) iy -= 1;
                    if (keys.has('ArrowDown')) iy += 1;
                  } else if (p.id === 3) {
                    if (keys.has('KeyJ')) ix -= 1;
                    if (keys.has('KeyL')) ix += 1;
                    if (keys.has('KeyI')) iy -= 1;
                    if (keys.has('KeyK')) iy += 1;
                  } else if (p.id === 4) {
                    if (keys.has('KeyF')) ix -= 1;
                    if (keys.has('KeyH')) ix += 1;
                    if (keys.has('KeyT')) iy -= 1;
                    if (keys.has('KeyG')) iy += 1;
                  }
                }
              }

              const mag = Math.hypot(ix, iy);
              if (p.dashTimer <= 0) {
                if (mag > 0.1) {
                  const maxSpd = p.frenzyTimer > 0 ? 380 : 315;
                  const targetVx = (ix / mag) * maxSpd;
                  const targetVy = (iy / mag) * maxSpd;
                  p.vx += (targetVx - p.vx) * Math.min(1, dt * 10);
                  p.vy += (targetVy - p.vy) * Math.min(1, dt * 10);
                  p.angle = Math.atan2(p.vy, p.vx);
                } else {
                  p.vx *= 0.9;
                  p.vy *= 0.9;
                }
              }
            }

            // Whirlpool subtle pull & hazard hit
            whirlpools.forEach((w) => {
              const dx = w.x - p.x;
              const dy = w.y - p.y;
              const d = Math.hypot(dx, dy) || 1;
              if (d < w.radius + 95) {
                p.vx += (dx / d) * 145 * dt;
                p.vy += (dy / d) * 145 * dt;
              }
              if (d < w.radius + 14 && p.invulnTimer <= 0 && p.dashTimer <= 0) {
                p.stunTimer = 0.65;
                p.invulnTimer = 1.4;
                p.combo = 0;
                p.score = Math.max(0, p.score - 15);
                p.vx = -(dx / d) * 290;
                p.vy = -(dy / d) * 290;
                screenShake = Math.max(screenShake, 0.36);
                soundEngine.playMeteorHit();
                addBurst(p.x, p.y, '#38BDF8', 16, true);
                if (floatingTexts.length >= 16) floatingTexts.shift();
                floatingTexts.push({
                  x: p.x,
                  y: p.y - 30,
                  vy: -38,
                  text: '-15 SPIN!',
                  color: '#FB7185',
                  life: 0.95,
                  scale: 1.12,
                });
              }
            });

            p.x = Math.max(48, Math.min(ARENA_W - 48, p.x + p.vx * dt));
            p.y = Math.max(54, Math.min(ARENA_H - 54, p.y + p.vy * dt));
            p.trail.push({ x: p.x, y: p.y });
            if (p.trail.length > 8) p.trail.shift();

            // Eat loot with streak multiplier
            const biteR = p.dashTimer > 0 ? 48 : 38;
            for (let i = loots.length - 1; i >= 0; i--) {
              const l = loots[i];
              if (Math.hypot(l.x - p.x, l.y - p.y) <= biteR + l.radius) {
                p.combo += 1;
                const streakMult = Math.min(4, Math.max(1, p.combo + (p.combo > 0 ? 1 : 0)));
                if (streakMult > p.maxCombo) p.maxCombo = streakMult;
                const pts = l.points * streakMult * feverMult;
                p.score += pts;
                p.chomps += 1;
                p.chompTimer = 0.28;
                if (l.kind === 'pearl') {
                  p.pearls += 1;
                  p.frenzyTimer = 3.2;
                  screenShake = Math.max(screenShake, 0.24);
                  soundEngine.playStarCatch(true);
                  if (streakMult >= 2) soundEngine.playStreakChime(streakMult);
                  addBurst(l.x, l.y, '#F472B6', 20, true);
                  if (floatingTexts.length >= 16) floatingTexts.shift();
                  floatingTexts.push({
                    x: l.x,
                    y: l.y - 20,
                    vy: -42,
                    text: `+${pts} PEARL x${streakMult}!`,
                    color: '#FDE047',
                    life: 1.05,
                    scale: 1.18,
                  });
                } else {
                  soundEngine.playPiranhaChomp();
                  if (streakMult >= 2) soundEngine.playStreakChime(streakMult);
                  addBurst(l.x, l.y, '#FBBF24', 11, false);
                  if (floatingTexts.length >= 16) floatingTexts.shift();
                  floatingTexts.push({
                    x: l.x,
                    y: l.y - 16,
                    vy: -36,
                    text: streakMult >= 2 ? `x${streakMult} +${pts}` : `+${pts}`,
                    color: '#FEF08A',
                    life: 0.78,
                    scale: streakMult >= 2 ? 1.1 : 1.0,
                  });
                }
                loots.splice(i, 1);
              }
            }
          });

          // Piranha-to-piranha bump (soft push for 2v2 teammates, heavy clash for rivals)
          for (let i = 0; i < players.length; i++) {
            for (let j = i + 1; j < players.length; j++) {
              const a = players[i];
              const b = players[j];
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const dist = Math.hypot(dx, dy) || 1;
              if (dist < 62) {
                const nx = dx / dist;
                const ny = dy / dist;
                const push = (62 - dist) * 0.55;
                a.x -= nx * push;
                a.y -= ny * push;
                b.x += nx * push;
                b.y += ny * push;
                if (!isTeammate(a.id, b.id)) {
                  const dashA = a.dashTimer > 0 ? 350 : 185;
                  const dashB = b.dashTimer > 0 ? 350 : 185;
                  a.vx -= nx * dashB;
                  a.vy -= ny * dashB;
                  b.vx += nx * dashA;
                  b.vy += ny * dashA;
                  if (a.dashTimer > 0 || b.dashTimer > 0) screenShake = Math.max(screenShake, 0.22);
                  soundEngine.playClash(1);
                  addBurst((a.x + b.x) / 2, (a.y + b.y) / 2, '#E0F2FE', 8, false);
                }
              }
            }
          }

          for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            pt.life -= dt;
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            if (pt.life <= 0) particles.splice(i, 1);
          }
          for (let i = floatingTexts.length - 1; i >= 0; i--) {
            const ft = floatingTexts[i];
            ft.life -= dt;
            ft.y += ft.vy * dt;
            if (ft.life <= 0) floatingTexts.splice(i, 1);
          }

          hudTimer += dt;
          if (hudTimer >= 0.14) {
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
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      canvas.removeEventListener('pointerdown', onCanvasDown);
      window.removeEventListener('pointermove', onCanvasMove);
      window.removeEventListener('pointerup', onCanvasUp);
      window.removeEventListener('pointercancel', onCanvasUp);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode, togglePause]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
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
    const mult = Math.min(4, Math.max(1, hud.combo + (hud.combo > 0 ? 1 : 0)));

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} swim and snap dash`}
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
          <Fish className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
          {mult >= 2 && (
            <span className="rounded-full bg-amber-300 px-1.5 text-[10px] font-black text-slate-950">
              x{mult}
            </span>
          )}
        </div>
        <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] sm:text-xs font-bold opacity-95 tabular-nums">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${hud.score} pts`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Piranha Rush"
        subtitle="Drag pad / keys to swim · Tap corner / Space to Snap Dash for golden bait & pearls!"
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
                  : 'border-cyan-400/50 bg-[#141824] text-cyan-200'
              }`}
            >
              <Timer className="h-3 w-3 text-cyan-300" />
              {timeLeft}s
            </span>
            {isFeverHud && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-500/20 px-2 py-0.5 font-display text-[11px] font-extrabold text-amber-200 animate-pulse">
                <Zap className="h-3 w-3 text-amber-300" />
                FRENZY 2X
              </span>
            )}
            {hudPlayers.map((p) => {
              const mult = Math.min(4, Math.max(1, p.combo + (p.combo > 0 ? 1 : 0)));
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
        <canvas ref={canvasRef} className="block h-full w-full touch-none" />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-cyan-200 drop-shadow-[0_6px_28px_rgba(34,211,238,0.85)]">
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
          gameTitle="Piranha Rush"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Piranha Rush"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
