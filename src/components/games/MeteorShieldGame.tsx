import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Hand, Shield, Sparkles, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface ShieldPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  angle: number;
  angVel: number;
  orbitR: number;
  bashTimer: number;
  bashCooldown: number;
  score: number;
  deflects: number;
  combo: number;
  maxCombo: number;
}

interface CosmicRock {
  id: number;
  kind: 'meteor' | 'comet' | 'star';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  rot: number;
  vRot: number;
  deflected: boolean;
  trail: Array<{ x: number; y: number }>;
}

interface ShatterShard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

const ARENA_W = 900;
const ARENA_H = 560;
const CORE_X = ARENA_W * 0.5;
const CORE_Y = ARENA_H * 0.5;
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

function wrapAngle(a: number): number {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
}

export const MeteorShieldGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<ShieldPlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerXRef = useRef<Record<number, number>>({});
  const padOriginRef = useRef<Record<number, { x: number; pointerId: number } | null>>({});
  const bashQueueRef = useRef<Record<number, boolean>>({});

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
    const players: ShieldPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const angle = (idx / total) * Math.PI * 2 - Math.PI * 0.5;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        angle,
        angVel: 0,
        orbitR: idx % 2 === 0 ? 168 : 214,
        bashTimer: 0,
        bashCooldown: 0,
        score: 0,
        deflects: 0,
        combo: 0,
        maxCombo: 1,
      };
    });

    const rocks: CosmicRock[] = [];
    const shards: ShatterShard[] = [];
    let nextRockId = 1;
    let spawnTimer = 0.25;
    let corePulse = 0;
    let stageLevel = 1;
    let themeBlend = 0;
    let feverTriggered = false;
    let screenShake = 0;

    const bgStars = Array.from({ length: 120 }, (_, i) => ({
      x: ((i * 211) % (ARENA_W + 720)) - 360,
      y: ((i * 97) % (ARENA_H + 560)) - 280,
      size: 2.2 + (i % 3) * 1.4,
      phase: i * 0.65,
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
        const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
        const spd = 95 + Math.random() * 225;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          r: 4.5 + Math.random() * 5.5,
          rot: a,
          life: 0.45 + Math.random() * 0.25,
          maxLife: 0.7,
          color,
        });
      }
    };

    const spawnShatterShards = (x: number, y: number, color: string, outAngle: number) => {
      for (let i = 0; i < 6; i++) {
        if (shards.length > 48) shards.shift();
        const a = outAngle + (Math.random() - 0.5) * 1.5;
        const spd = 140 + Math.random() * 190;
        shards.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 10,
          size: 10 + Math.random() * 8,
          color,
          life: 0.55,
          maxLife: 0.55,
        });
      }
    };

    const spawnRingFx = (x: number, y: number, color: string, maxR = 118) => {
      if (rings.length > 28) rings.shift();
      rings.push({ x, y, r: 16, maxR, life: 0.42, color });
    };

    const spawnRock = (inFever: boolean) => {
      if (rocks.length >= (inFever ? 16 : 11)) return;
      const edgeAngle = Math.random() * Math.PI * 2;
      const spawnDist = 505;
      const x = CORE_X + Math.cos(edgeAngle) * spawnDist;
      const y = CORE_Y + Math.sin(edgeAngle) * spawnDist;
      const roll = Math.random();
      const kind: CosmicRock['kind'] =
        roll > 0.78 ? 'comet' : roll < 0.24 ? 'star' : 'meteor';
      const speed = (kind === 'comet' ? 215 : kind === 'star' ? 175 : 165) * (1 + themeBlend * 0.28);
      const aimOffset = (Math.random() - 0.5) * 0.14;
      const dir = edgeAngle + Math.PI + aimOffset;
      rocks.push({
        id: nextRockId++,
        kind,
        x,
        y,
        vx: Math.cos(dir) * speed,
        vy: Math.sin(dir) * speed,
        radius: kind === 'comet' ? 37 : kind === 'star' ? 30 : 34,
        rot: 0,
        vRot: (Math.random() - 0.5) * 4,
        deflected: false,
        trail: [],
      });
    };

    for (let i = 0; i < 4; i++) spawnRock(false);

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
      if (k === ' ') bashQueueRef.current[1] = true;
      if (k === 'enter') bashQueueRef.current[2] = true;
      if (k === 'u') bashQueueRef.current[3] = true;
      if (k === 'r') bashQueueRef.current[4] = true;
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
      let headline = 'Star Core Defended!';
      let subline = 'Orbital shield squad shattered the meteor storm!';

      if (is2v2) {
        const teamA = players[0].score + players[2].score;
        const teamB = players[1].score + players[3].score;
        if (teamA > teamB) {
          winningHumanIds = [1, 3];
          headline = 'Team Red & Green Defended the Core!';
          subline = `Team A deflected ${teamA} vs ${teamB} pts.`;
        } else if (teamB > teamA) {
          winningHumanIds = [2, 4];
          headline = 'Team Blue & Yellow Defended the Core!';
          subline = `Team B deflected ${teamB} vs ${teamA} pts.`;
        } else {
          winningHumanIds = [1, 2, 3, 4];
          headline = 'Orbital Tie!';
          subline = `Both shield wings tied at ${teamA} pts!`;
        }
      } else {
        const bestScore = Math.max(...players.map((p) => p.score));
        const winners = players.filter((p) => p.score === bestScore);
        winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
        if (winners.length > 1) {
          headline = 'Cosmic Shield Tie!';
          subline = `Defenders tied at ${bestScore} pts!`;
        } else if (winners[0].isAi) {
          headline = `${winners[0].name} Protected the Core!`;
          subline = `Shattered comets for ${bestScore} pts.`;
        } else {
          headline = `${winners[0].name} Is Star Guardian!`;
          subline = `Blocked ${winners[0].deflects} impacts for ${bestScore} pts!`;
        }
      }

      soundEngine.playVictory();
      const matchRes: MatchResult = {
        headline,
        subline,
        highlights: [
          `Peak shield streak: x${Math.max(...players.map((p) => p.maxCombo))}`,
          `Total meteors shattered: ${players.reduce((s, p) => s + p.deflects, 0)}`,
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

    const drawShieldGuardian = (p: ShieldPlayer, t: number) => {
      const span = p.bashTimer > 0 ? 0.86 : 0.66;
      const r = p.orbitR + (p.bashTimer > 0 ? 22 : 0);

      ctx.save();
      ctx.translate(CORE_X, CORE_Y);

      if (p.bashTimer > 0) {
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 52;
        ctx.lineCap = 'round';
        ctx.globalAlpha = 0.48;
        ctx.beginPath();
        ctx.arc(0, 0, r + 10, p.angle - span, p.angle + span);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Layered Beveled Energy Barrier
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 42;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, r, p.angle - span, p.angle + span);
      ctx.stroke();

      ctx.strokeStyle = p.color;
      ctx.lineWidth = 28;
      ctx.beginPath();
      ctx.arc(0, 0, r, p.angle - span, p.angle + span);
      ctx.stroke();

      // Segmented Hex-Plate Barrier Chevrons along the shield
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(0, 0, r + 4, p.angle - span * 0.82, p.angle + span * 0.82);
      ctx.stroke();

      // Sculpted Diamond Emitter Pylons on Shield Tips
      for (const endA of [p.angle - span, p.angle + span]) {
        const ex = Math.cos(endA) * r;
        const ey = Math.sin(endA) * r;
        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate(endA);
        ctx.fillStyle = '#FEF08A';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 3.8;
        ctx.beginPath();
        ctx.moveTo(16, 0);
        ctx.lineTo(0, 14);
        ctx.lineTo(-14, 0);
        ctx.lineTo(0, -14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Sculpted Orbital Guardian Craft piloting the Shield Center!
      ctx.save();
      ctx.rotate(p.angle);
      ctx.translate(r - 4, 0);
      ctx.scale(1.85, 1.85);

      // Rear Thruster Flame
      const flame = 12 + Math.sin(t * 28 + p.id) * 4 + (p.bashTimer > 0 ? 10 : 0);
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.moveTo(-10, -5);
      ctx.lineTo(-10 - flame, 0);
      ctx.lineTo(-10, 5);
      ctx.closePath();
      ctx.fill();

      // Guardian Swept Wings & Hull
      const hullGrad = ctx.createLinearGradient(-12, -16, 16, 16);
      hullGrad.addColorStop(0, '#FFFFFF');
      hullGrad.addColorStop(0.45, p.color);
      hullGrad.addColorStop(1, '#1E1B4B');
      ctx.fillStyle = hullGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(18, 0);
      ctx.lineTo(2, -17);
      ctx.lineTo(-12, -13);
      ctx.lineTo(-7, 0);
      ctx.lineTo(-12, 13);
      ctx.lineTo(2, 17);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Cockpit Canopy Jewel
      ctx.fillStyle = '#67E8F9';
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(1, -6);
      ctx.lineTo(-4, 0);
      ctx.lineTo(1, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();

      const badgeX = Math.cos(p.angle) * (r + 52);
      const badgeY = Math.sin(p.angle) * (r + 52);
      ctx.font = '900 17px Outfit, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 5;
      const tag = p.isAi ? 'AI' : `P${p.id}`;
      ctx.strokeText(tag, badgeX, badgeY);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(tag, badgeX, badgeY);

      ctx.restore();
    };

    const renderScene = () => {
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const t = performance.now() / 1000;
      const { scaleView, offsetX, offsetY } = computeSafeStage(cssW, cssH, playerCount);

      // Smooth 3-Stage Cosmic Theme Shift: Deep Nebula -> Crimson Ion Storm -> Supernova Gold 2X
      const s1 = Math.min(1, themeBlend * 2);
      const s2 = Math.max(0, Math.min(1, (themeBlend - 0.5) * 2));
      const cCenter =
        themeBlend < 0.5
          ? lerpHex('#1E2952', '#7F1D1D', s1)
          : lerpHex('#7F1D1D', '#78350F', s2);
      const cMid =
        themeBlend < 0.5
          ? lerpHex('#0F172A', '#1E1B4B', s1)
          : lerpHex('#1E1B4B', '#4C1D95', s2);
      const cEdge =
        themeBlend < 0.5
          ? lerpHex('#050712', '#050712', s1)
          : lerpHex('#050712', '#090414', s2);

      ctx.save();
      tracePolygonPath(ctx, 0, 0, cssW, cssH);
      const bg = ctx.createRadialGradient(
        cssW * 0.5,
        cssH * 0.5,
        40,
        cssW * 0.5,
        cssH * 0.5,
        Math.max(cssW, cssH) * 0.72
      );
      bg.addColorStop(0, cCenter);
      bg.addColorStop(0.54, cMid);
      bg.addColorStop(1, cEdge);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.restore();

      const shakeX = screenShake > 0 ? (Math.random() - 0.5) * 12 * screenShake : 0;
      const shakeY = screenShake > 0 ? (Math.random() - 0.5) * 12 * screenShake : 0;

      ctx.save();
      ctx.translate(offsetX + shakeX, offsetY + shakeY);
      ctx.scale(scaleView, scaleView);

      // Diamond twinkle stars across full viewport
      for (const s of bgStars) {
        const tw = s.size * (0.75 + Math.sin(t * 3 + s.phase) * 0.35);
        ctx.fillStyle = `rgba(255,255,255,${0.45 + Math.sin(t * 3 + s.phase) * 0.35})`;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y - tw);
        ctx.lineTo(s.x + tw * 0.5, s.y);
        ctx.lineTo(s.x, s.y + tw);
        ctx.lineTo(s.x - tw * 0.5, s.y);
        ctx.closePath();
        ctx.fill();
      }

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(CORE_X, CORE_Y, 168, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(CORE_X, CORE_Y, 214, 0, Math.PI * 2);
      ctx.stroke();

      // Massive Glowing Star Planet Core
      const coreR = 86 + Math.sin(t * 5) * 4 + corePulse * 11;
      const coreGlow = ctx.createRadialGradient(CORE_X, CORE_Y, 16, CORE_X, CORE_Y, coreR + 62);
      coreGlow.addColorStop(0, '#FFFFFF');
      coreGlow.addColorStop(0.45, isFeverHud ? '#FACC15' : stageLevel === 2 ? '#FB923C' : '#38BDF8');
      coreGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = coreGlow;
      ctx.beginPath();
      ctx.arc(CORE_X, CORE_Y, coreR + 62, 0, Math.PI * 2);
      ctx.fill();

      const coreGrad = ctx.createRadialGradient(CORE_X - 18, CORE_Y - 18, 10, CORE_X, CORE_Y, coreR);
      coreGrad.addColorStop(0, '#FFFFFF');
      coreGrad.addColorStop(0.55, isFeverHud ? '#F59E0B' : stageLevel === 2 ? '#EA580C' : '#0EA5E9');
      coreGrad.addColorStop(1, '#1E1B4B');
      ctx.fillStyle = coreGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(CORE_X, CORE_Y, coreR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Animated Solar Swirls & Equatorial Plasma Belt on Star Core
      ctx.save();
      ctx.translate(CORE_X, CORE_Y);
      ctx.rotate(t * 0.4);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, coreR * 0.65, 0.3, 2.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, coreR * 0.45, 3.3, 5.4);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(CORE_X, CORE_Y);
      ctx.rotate(-0.24);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.62)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.ellipse(0, 0, coreR * 1.22, coreR * 0.28, 0, 0, Math.PI);
      ctx.stroke();
      ctx.restore();

      // Huge Rocks, Comets & Stars with Smooth Tapered Ribbon Wakes
      for (const rk of rocks) {
        if (rk.trail.length >= 2) {
          ctx.save();
          ctx.strokeStyle = rk.kind === 'comet' ? '#38BDF8' : rk.kind === 'star' ? '#FACC15' : '#FB923C';
          ctx.lineCap = 'round';
          for (let i = 1; i < rk.trail.length; i++) {
            const prev = rk.trail[i - 1];
            const cur = rk.trail[i];
            const frac = i / rk.trail.length;
            ctx.globalAlpha = frac * 0.55;
            ctx.lineWidth = 4 + frac * 20;
            ctx.beginPath();
            ctx.moveTo(prev.x, prev.y);
            ctx.lineTo(cur.x, cur.y);
            ctx.stroke();
          }
          ctx.restore();
        }

        ctx.save();
        ctx.translate(rk.x, rk.y);
        ctx.rotate(rk.rot);
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5;

        if (rk.kind === 'star') {
          const sGrad = ctx.createRadialGradient(-4, -4, 3, 0, 0, rk.radius);
          sGrad.addColorStop(0, '#FEF9C3');
          sGrad.addColorStop(0.65, '#FACC15');
          sGrad.addColorStop(1, '#D97706');
          ctx.fillStyle = sGrad;
          ctx.beginPath();
          for (let i = 0; i < 10; i++) {
            const rad = i % 2 === 0 ? rk.radius : rk.radius * 0.45;
            const a = (i * Math.PI) / 5 - Math.PI / 2;
            if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
            else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          const rockGrad = ctx.createRadialGradient(-8, -8, 4, 0, 0, rk.radius);
          if (rk.kind === 'comet') {
            rockGrad.addColorStop(0, '#E0F2FE');
            rockGrad.addColorStop(0.6, '#38BDF8');
            rockGrad.addColorStop(1, '#1D4ED8');
          } else {
            rockGrad.addColorStop(0, '#FDBA74');
            rockGrad.addColorStop(0.55, '#EA580C');
            rockGrad.addColorStop(1, '#7C2D12');
          }
          ctx.fillStyle = rockGrad;
          ctx.beginPath();
          for (let i = 0; i < 7; i++) {
            const a = (i / 7) * Math.PI * 2;
            const rad = rk.radius * (0.84 + Math.sin(i * 2.5) * 0.16);
            if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
            else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      // Dramatic Tumbling Shatter Shards
      for (const sh of shards) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sh.life / sh.maxLife);
        ctx.translate(sh.x, sh.y);
        ctx.rotate(sh.rot);
        ctx.fillStyle = sh.color;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, -sh.size);
        ctx.lineTo(sh.size * 0.9, sh.size * 0.6);
        ctx.lineTo(-sh.size * 0.8, sh.size * 0.8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      for (const rg of rings) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, rg.life / 0.42);
        ctx.strokeStyle = rg.color;
        ctx.lineWidth = 5.5;
        ctx.beginPath();
        ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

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

      for (const p of players) drawShieldGuardian(p, t);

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
        corePulse = Math.max(0, corePulse - dt * 2.5);
        screenShake = Math.max(0, screenShake - dt * 1.9);

        if (phase === 'COUNTDOWN') {
          const nextCount = Math.ceil(3 - elapsed);
          if (nextCount > 0 && nextCount !== countdownStep) {
            countdownStep = nextCount;
            setCountdownText(String(nextCount));
            soundEngine.playCountdownTick(false);
          } else if (elapsed >= 3) {
            phase = 'PLAYING';
            elapsed = 0;
            setCountdownText('SHIELD!');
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
              x: CORE_X,
              y: CORE_Y - 120,
              text: 'ION METEOR STORM!',
              color: '#FDBA74',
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
              x: CORE_X,
              y: CORE_Y - 120,
              text: 'SUPERNOVA OVERDRIVE 2X!',
              color: '#FEF08A',
              life: 1.35,
              scale: 1.55,
            });
          }

          spawnTimer -= dt;
          if (spawnTimer <= 0) {
            spawnTimer = inFever ? 0.42 : 0.72;
            spawnRock(inFever);
          }

          const held = keysHeldRef.current;

          for (const p of players) {
            p.bashTimer = Math.max(0, p.bashTimer - dt);
            p.bashCooldown = Math.max(0, p.bashCooldown - dt);

            let steer = 0;
            if (p.isAi) {
              let closestRock: CosmicRock | null = null;
              let bestDist = 9999;
              for (const rk of rocks) {
                if (rk.deflected) continue;
                const d = Math.hypot(rk.x - CORE_X, rk.y - CORE_Y);
                if (d < bestDist) {
                  bestDist = d;
                  closestRock = rk;
                }
              }
              if (closestRock) {
                const desiredAngle = Math.atan2(closestRock.y - CORE_Y, closestRock.x - CORE_X);
                const diff = wrapAngle(desiredAngle - p.angle);
                steer = Math.max(-1, Math.min(1, diff * 4));
                if (bestDist < p.orbitR + 48 && Math.abs(diff) < 0.38 && p.bashCooldown <= 0) {
                  bashQueueRef.current[p.id] = true;
                }
              }
            } else {
              steer = padSteerXRef.current[p.id] ?? 0;
              if (p.id === 1) {
                if (held.has('a') || held.has('w')) steer -= 1;
                if (held.has('d') || held.has('s')) steer += 1;
              } else if (p.id === 2) {
                if (held.has('arrowleft') || held.has('arrowup')) steer -= 1;
                if (held.has('arrowright') || held.has('arrowdown')) steer += 1;
              } else if (p.id === 3) {
                if (held.has('j') || held.has('i')) steer -= 1;
                if (held.has('l') || held.has('k')) steer += 1;
              } else if (p.id === 4) {
                if (held.has('f') || held.has('t')) steer -= 1;
                if (held.has('h') || held.has('g')) steer += 1;
              }
            }

            steer = Math.max(-1, Math.min(1, steer));
            p.angVel += (steer * 4.5 - p.angVel) * Math.min(1, dt * 11);
            p.angle = wrapAngle(p.angle + p.angVel * dt);

            if (bashQueueRef.current[p.id]) {
              bashQueueRef.current[p.id] = false;
              if (p.bashCooldown <= 0) {
                p.bashTimer = 0.28;
                p.bashCooldown = 0.54;
                soundEngine.playBumperSmash();
                const bx = CORE_X + Math.cos(p.angle) * p.orbitR;
                const by = CORE_Y + Math.sin(p.angle) * p.orbitR;
                spawnRingFx(bx, by, '#FEF08A', 98);
              }
            }
          }

          for (let i = rocks.length - 1; i >= 0; i--) {
            const rk = rocks[i];
            rk.x += rk.vx * dt;
            rk.y += rk.vy * dt;
            rk.rot += rk.vRot * dt;
            rk.trail.push({ x: rk.x, y: rk.y });
            if (rk.trail.length > 9) rk.trail.shift();

            const dx = rk.x - CORE_X;
            const dy = rk.y - CORE_Y;
            const distFromCore = Math.hypot(dx, dy);
            const rockAngle = Math.atan2(dy, dx);

            if (!rk.deflected) {
              for (const p of players) {
                const span = p.bashTimer > 0 ? 0.86 : 0.66;
                const radialMatch = Math.abs(distFromCore - p.orbitR) <= rk.radius + 28;
                const angleDiff = Math.abs(wrapAngle(rockAngle - p.angle));
                if (radialMatch && angleDiff <= span) {
                  rk.deflected = true;
                  const outSpd = Math.hypot(rk.vx, rk.vy) * (p.bashTimer > 0 ? 1.9 : 1.45);
                  rk.vx = Math.cos(rockAngle) * outSpd;
                  rk.vy = Math.sin(rockAngle) * outSpd;

                  p.deflects += 1;
                  p.combo += 1;
                  const mult = Math.min(4, p.combo);
                  if (mult > p.maxCombo) p.maxCombo = mult;
                  const base = rk.kind === 'comet' ? 24 : rk.kind === 'star' ? 20 : 12;
                  const bashBonus = p.bashTimer > 0 ? 1.5 : 1;
                  const pts = Math.round(base * bashBonus) * mult * feverMult;
                  p.score += pts;

                  soundEngine.playPuckHit();
                  if (mult >= 2) soundEngine.playStreakChime(mult);
                  if (p.bashTimer > 0 || rk.kind === 'comet') screenShake = Math.max(screenShake, 0.28);

                  const impactColor = rk.kind === 'comet' ? '#38BDF8' : rk.kind === 'star' ? '#FACC15' : '#FB923C';
                  spawnShatterShards(rk.x, rk.y, impactColor, rockAngle);
                  spawnBurst(rk.x, rk.y, p.bashTimer > 0 ? '#FEF08A' : p.color, 20);
                  spawnRingFx(rk.x, rk.y, p.color, 108);
                  callouts.push({
                    x: rk.x,
                    y: rk.y - 24,
                    text: p.bashTimer > 0 ? `SHATTER +${pts}!` : `+${pts}`,
                    color: p.bashTimer > 0 ? '#FEF08A' : '#E0F2FE',
                    life: 0.78,
                    scale: p.bashTimer > 0 ? 1.24 : 1.08,
                  });
                  syncHud();
                  break;
                }
              }
            }

            if (!rk.deflected && distFromCore <= 86 + rk.radius) {
              corePulse = 1;
              screenShake = Math.max(screenShake, 0.35);
              soundEngine.playMeteorHit();
              spawnShatterShards(rk.x, rk.y, '#FB923C', rockAngle + Math.PI);
              spawnBurst(rk.x, rk.y, '#F97316', 20);
              rocks.splice(i, 1);
              continue;
            }

            if (distFromCore > 590) {
              rocks.splice(i, 1);
            }
          }

          for (let i = shards.length - 1; i >= 0; i--) {
            const sh = shards[i];
            sh.x += sh.vx * dt;
            sh.y += sh.vy * dt;
            sh.rot += sh.vRot * dt;
            sh.life -= dt;
            if (sh.life <= 0) shards.splice(i, 1);
          }
          for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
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
            c.y -= 32 * dt;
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
    padOriginRef.current[slotId] = { x: e.clientX, pointerId: e.pointerId };
    padSteerXRef.current[slotId] = 0;
    bashQueueRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    padSteerXRef.current[slotId] = Math.max(-1, Math.min(1, (e.clientX - origin.x) / 26));
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padOriginRef.current[slotId] = null;
    padSteerXRef.current[slotId] = 0;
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
        aria-label={`${slot.label} orbit shield and pulse bash`}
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
          <Shield className="h-4 w-4" aria-hidden="true" />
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
        title="Meteor Shield"
        subtitle="Drag Left/Right to orbit shield · Tap / Space for Pulse Smash on incoming meteors!"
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
                  ? 'border-amber-300 bg-purple-950 text-amber-200 animate-pulse'
                  : 'border-sky-400/50 bg-[#141824] text-sky-200'
              }`}
            >
              <Timer className="h-3 w-3 text-sky-300" />
              {timeLeft}s
            </span>
            {isFeverHud && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-500/20 px-2 py-0.5 font-display text-[11px] font-extrabold text-amber-200 animate-pulse">
                <Zap className="h-3 w-3 text-amber-300" />
                SUPERNOVA 2X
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
                      <Sparkles className="h-3 w-3" />x{mult}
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-sky-300 drop-shadow-[0_6px_28px_rgba(56,189,248,0.85)]">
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
          gameTitle="Meteor Shield"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Meteor Shield"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
